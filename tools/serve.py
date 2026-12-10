#!/usr/bin/env python3
"""给没有桌面的服务器用：一条命令把控制台开在一个端口上，只读，带口令。只用 Python 标准库。

用法：serve.py <SIA 主目录> --port N --passcode-file 文件 [--bind 地址] [--line Agency名=Line名 | --line console.json]
  --bind 默认 127.0.0.1。写别的地址时没有 HTTPS，口令在路上看得见：别和别处共用口令。
  --passcode-file：权限必须是 600，口令至少 12 个字符；否则不启动。

一个进程里做两件事：每 5 秒调 export_live 导出 live.json（写在一个私有临时目录里，不碰仓库），
和提供网页。收到 SIGTERM / Ctrl-C 干净退出。
请求处理在 handle()，是不碰套接字的纯函数，测试直接调它。
"""
import argparse
import hashlib
import hmac
import importlib.util
import os
import secrets
import shutil
import signal
import stat
import sys
import tempfile
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
sys.dont_write_bytecode = True

MIN_PASSCODE = 12
MAX_FAILS = 5            # 同一地址错这么多次
LOCK_SECONDS = 60        # 就等这么久
TOKEN_TTL = 12 * 3600    # 令牌有效期（秒）
MAX_TOKENS = 64          # 同时有效的令牌上限（最老的先丢）
MAX_FAIL_ENTRIES = 4096  # 错误计数表硬上限；满了先淘汰没被锁的，全是被锁的就拒绝新地址
MAX_BODY = 1024         # 登录 POST 的正文上限
EXPORT_EVERY = 5         # 秒
COOKIE = "sia_console"
CONTENT_TYPES = {".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8",
                 ".css": "text/css; charset=utf-8", ".json": "application/json; charset=utf-8"}
BASE_HEADERS = {
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "X-Frame-Options": "DENY",
    "Content-Security-Policy": "default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; form-action 'self'",
}

LOGIN_PAGE = """<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>SIA 控制台</title>
<style>body{font-family:system-ui,sans-serif;background:#111;color:#eee;display:grid;place-items:center;min-height:100vh;margin:0}
form{display:grid;gap:.75em;width:min(20em,90vw)}input,button{font:inherit;padding:.5em}p{margin:0;color:#f90}</style></head>
<body><form method="post" action="/login"><h1>SIA 控制台</h1>%s
<input type="password" name="passcode" autocomplete="current-password" autofocus required aria-label="口令">
<button type="submit">进入</button></form></body></html>
"""


class State:
    """服务的全部可变状态：口令、令牌、各地址的错误次数、可以给出去的文件名单。"""

    def __init__(self, passcode: bytes, files: dict, live_path=None):
        self.passcode = passcode
        self.files = files            # 写死的名单：请求路径 -> 文件路径（只有这些能被读）
        self.live_path = live_path    # /data/live.json 对应的文件
        self.tokens = {}              # 令牌 -> 过期时刻（只在内存里：重启就全部失效）
        self.fails = {}               # 地址 -> [错误次数, 锁到什么时刻]
        self.lock = threading.Lock()


def build_whitelist(root: Path, live_path):
    """页面、src/ 下的 .js / .css、live.json。不跟符号链接；名单在启动时定死。"""
    files = {}
    index = root / "index.html"
    if index.is_file() and not index.is_symlink():
        files["/"] = files["/index.html"] = index
    src = root / "src"
    if src.is_dir() and not src.is_symlink():
        for dirpath, _dirs, names in os.walk(src, followlinks=False):
            for n in names:
                p = Path(dirpath) / n
                if p.suffix in (".js", ".css") and p.is_file() and not p.is_symlink():
                    files["/" + p.relative_to(root).as_posix()] = p
    if live_path is not None:
        files["/data/live.json"] = Path(live_path)
    return files


def read_passcode(path):
    """读口令文件。权限不是 600 或口令短于 12 个字符就抛 ValueError（调用方不启动）。"""
    try:
        st = os.stat(path)
    except OSError:
        raise ValueError("读不到口令文件")
    if not stat.S_ISREG(st.st_mode):
        raise ValueError("口令文件不是普通文件")
    if stat.S_IMODE(st.st_mode) != 0o600:
        raise ValueError(f"口令文件权限必须是 600，现在是 {stat.S_IMODE(st.st_mode):o}")
    text = Path(path).read_bytes().decode("utf-8", errors="strict")
    text = text[:-1] if text.endswith("\n") else text
    text = text[:-1] if text.endswith("\r") else text
    if len(text) < MIN_PASSCODE:
        raise ValueError(f"口令至少 {MIN_PASSCODE} 个字符")
    return text.encode("utf-8")


def passcode_ok(state, given: bytes):
    """固定时间比较：先各取摘要，长度不同也不会提前返回。"""
    a = hashlib.sha256(state.passcode).digest()
    b = hashlib.sha256(given).digest()
    return hmac.compare_digest(a, b)


def _prune(state, now):
    for t in [t for t, exp in state.tokens.items() if exp <= now]:
        del state.tokens[t]
    # 锁定已到期的删；没到上限的错误计数超过 LOCK_SECONDS 没再错也删
    for a in [a for a, (_n, until, seen) in state.fails.items()
              if (until and until <= now) or (not until and seen + LOCK_SECONDS <= now)]:
        del state.fails[a]
    while len(state.tokens) > MAX_TOKENS:
        del state.tokens[min(state.tokens, key=state.tokens.get)]
    # 表的硬上限由 _login 在加新地址时保证（见 _make_room）


def _make_room(state):
    """给一个新地址腾位置。先淘汰最老的没被锁的；全是被锁的就返回 False（调用方拒绝）。
    最多扫一遍表（≤ MAX_FAIL_ENTRIES），不建列表。"""
    if len(state.fails) < MAX_FAIL_ENTRIES:
        return True
    for a, (_n, until, _s) in state.fails.items():
        if not until:
            del state.fails[a]
            return True
    return False


def token_valid(state, token, now):
    if not token:
        return False
    ok = False
    for t, exp in list(state.tokens.items()):  # 逐个固定时间比较，不用字典查找
        if hmac.compare_digest(t.encode(), token.encode()) and exp > now:
            ok = True
    return ok


def cookie_token(headers):
    for k, v in headers.items():
        if k.lower() == "cookie":
            for part in v.split(";"):
                name, _, val = part.strip().partition("=")
                if name == COOKIE:
                    return val
    return ""


def respond(status, body=b"", ctype="text/plain; charset=utf-8", extra=None):
    h = dict(BASE_HEADERS)
    h["Content-Type"] = ctype
    h.update(extra or {})
    return status, h, body


def login_page(status=200, msg="", extra=None):
    note = f"<p>{msg}</p>" if msg else ""
    return respond(status, (LOGIN_PAGE % note).encode("utf-8"), CONTENT_TYPES[".html"], extra)


def handle(state: State, method: str, path: str, headers: dict, body: bytes, addr: str, now: float):
    """处理一个请求，返回 (状态码, 头字典, 正文字节)。不碰套接字。HEAD 也返回正文，由外层丢掉。
    path 是请求行里的原样路径（带不带查询串都行）；不做任何解码或拼接，只在写死的名单里精确查找。"""
    path = path.split("?", 1)[0]
    if method == "POST" and path == "/login":
        return _login(state, headers, body, addr, now)
    if method not in ("GET", "HEAD"):
        return respond(405, "只读：只允许 GET / HEAD".encode(), extra={"Allow": "GET, HEAD"})
    with state.lock:
        authed = token_valid(state, cookie_token(headers), now)
    if not authed:
        if path in ("/", "/index.html"):
            return login_page()
        return respond(401, "需要登录".encode())
    target = state.files.get(path)
    if target is None:
        return respond(404, "没有这个文件".encode())
    try:
        st = os.lstat(target)
        if not stat.S_ISREG(st.st_mode):  # 符号链接、目录一律不给
            return respond(404, "没有这个文件".encode())
        data = Path(target).read_bytes()
    except OSError:
        return respond(503 if path == "/data/live.json" else 404, "还没有数据".encode())
    return respond(200, data, CONTENT_TYPES.get(Path(target).suffix, "application/octet-stream"))


def _login(state, headers, body, addr, now):
    with state.lock:
        _prune(state, now)
        n, until, _seen = state.fails.get(addr, [0, 0, 0])
        if until and until > now:
            wait = int(until - now) + 1
            return login_page(429, f"错得太多，请 {wait} 秒后再试", {"Retry-After": str(wait)})
        if addr not in state.fails and not _make_room(state):
            # 表里全是被锁的条目：不再接受新地址的尝试，表不会超过上限
            return login_page(429, f"错得太多，请 {LOCK_SECONDS} 秒后再试", {"Retry-After": str(LOCK_SECONDS)})
        if len(body) > MAX_BODY:
            return respond(413, "太大".encode())
        given = (parse_qs(body.decode("utf-8", "replace"), keep_blank_values=True).get("passcode") or [""])[0]
        if not passcode_ok(state, given.encode("utf-8")):
            n += 1
            if n >= MAX_FAILS:
                state.fails[addr] = [0, now + LOCK_SECONDS, now]
                wait = LOCK_SECONDS
                return login_page(429, f"错得太多，请 {wait} 秒后再试", {"Retry-After": str(wait)})
            state.fails[addr] = [n, 0, now]
            return login_page(401, "口令不对")
        state.fails.pop(addr, None)
        token = secrets.token_urlsafe(32)
        state.tokens[token] = now + TOKEN_TTL
        _prune(state, now)
    cookie = f"{COOKIE}={token}; HttpOnly; SameSite=Strict; Path=/; Max-Age={TOKEN_TTL}"
    return respond(303, b"", extra={"Location": "/", "Set-Cookie": cookie})


def make_handler(state):
    class Handler(BaseHTTPRequestHandler):
        server_version = "sia-console"
        sys_version = ""
        protocol_version = "HTTP/1.1"

        def _serve(self):
            length = self.headers.get("Content-Length", "0")
            n = int(length) if length.isdigit() else 0
            body = self.rfile.read(n) if 0 < n <= MAX_BODY else b""
            if n > MAX_BODY:
                self.close_connection = True
                body = b"x" * (MAX_BODY + 1)  # 不读：直接让 handle 拒绝
            status, headers, data = handle(state, self.command, self.path, dict(self.headers.items()), body,
                                           self.client_address[0], time.monotonic())
            self.send_response(status)
            for k, v in headers.items():
                self.send_header(k, v)
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            if self.command != "HEAD":
                self.wfile.write(data)

        do_GET = do_HEAD = do_POST = do_PUT = do_DELETE = do_PATCH = do_OPTIONS = _serve

        def log_message(self, fmt, *args):
            pass

        def log_request(self, code="-", size="-"):
            # 只记方法、路径（不含查询串）、状态码、地址：不记口令、Cookie、任何请求头
            path = self.path.split("?", 1)[0][:100]
            sys.stderr.write(f"{self.client_address[0]} {self.command} {path!r} {code}\n")

    return Handler


def export_loop(stop, home, out, window, pipelines, lines, line_file, export_live):
    while not stop.is_set():
        try:
            export_live.export_round(home, out, window, None, pipelines, lines, line_file)
        except Exception as e:  # 导出失败不拖垮网页；只记类型
            sys.stderr.write(f"导出失败：{type(e).__name__}\n")
        stop.wait(EXPORT_EVERY)


def load_export_live():
    spec = importlib.util.spec_from_file_location("export_live", HERE / "export_live.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def main(argv):
    ap = argparse.ArgumentParser(description="只读、带口令的控制台服务")
    ap.add_argument("home", help="SIA 主目录")
    ap.add_argument("--port", type=int, required=True)
    ap.add_argument("--bind", default="127.0.0.1")
    ap.add_argument("--passcode-file", required=True)
    ap.add_argument("--line", action="append", default=[])
    args = ap.parse_args(argv[1:])
    try:
        passcode = read_passcode(args.passcode_file)
    except (ValueError, UnicodeDecodeError) as e:
        print(f"不启动：{e}", file=sys.stderr)
        return 2
    export_live = load_export_live()
    line_argv = [x for v in args.line for x in ("--line", v)]
    try:
        explicit = export_live.parse_line_args(line_argv)
    except ValueError as e:
        print(e, file=sys.stderr)
        return 2
    line_file = export_live.parse_line_file_args(line_argv)
    if args.bind not in ("127.0.0.1", "::1", "localhost"):
        print(f"注意：监听 {args.bind}，没有 HTTPS，口令在路上看得见；这个口令别和别处共用。", file=sys.stderr)

    tmp = Path(tempfile.mkdtemp(prefix="sia-console-"))  # 默认权限 700
    out = tmp / "live.json"
    state = State(passcode, build_whitelist(ROOT, out), out)
    stop = threading.Event()
    try:
        export_live.export_round(Path(args.home), out, 60, None, [], explicit, line_file)
    except Exception as e:
        sys.stderr.write(f"首次导出失败：{type(e).__name__}\n")
    try:
        httpd = ThreadingHTTPServer((args.bind, args.port), make_handler(state))
    except OSError as e:
        print(f"不启动：{e.strerror}", file=sys.stderr)
        shutil.rmtree(tmp, ignore_errors=True)
        return 1
    httpd.daemon_threads = True
    signal.signal(signal.SIGTERM, lambda *_: stop.set())
    signal.signal(signal.SIGINT, lambda *_: stop.set())
    threading.Thread(target=export_loop, args=(stop, Path(args.home), out, 60, [], explicit, line_file, export_live),
                     daemon=True).start()
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    sys.stderr.write(f"控制台已开在 http://{args.bind}:{httpd.server_address[1]}/（只读）\n")
    stop.wait()
    httpd.shutdown()
    httpd.server_close()
    shutil.rmtree(tmp, ignore_errors=True)
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
