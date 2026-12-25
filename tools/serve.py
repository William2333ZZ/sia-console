#!/usr/bin/env python3
"""Serve the console read-only behind a passcode, for servers without a desktop. Standard library only.

Usage: serve.py <SIA home> --port N --passcode-file FILE [--bind ADDR] [--line Agency=Line | --line console.json]
  --bind defaults to 127.0.0.1. Any other address has no HTTPS, so the passcode is visible in transit:
  do not reuse it elsewhere.
  --passcode-file must have mode 600 and hold at least 12 characters, or the server will not start.

One process: every 5 seconds it runs export_live into a private temp dir (never the repo), and it serves
the page. Exits cleanly on SIGTERM / Ctrl-C. Request handling is in handle(), a pure function with no socket.
"""
import argparse
import hashlib
import hmac
import importlib.util
import os
import re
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
MAX_FAILS = 5            # wrong tries per address before a lock
LOCK_SECONDS = 60
TOKEN_TTL = 12 * 3600    # seconds
MAX_TOKENS = 64          # oldest dropped first
MAX_FAIL_ENTRIES = 4096  # hard cap; evict unlocked entries first, refuse new addresses if all are locked
MAX_BODY = 1024          # login POST body limit
EXPORT_EVERY = 5         # seconds
COOKIE = "sia_console"   # and the port, see cookie_name
CONTENT_TYPES = {".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8",
                 ".css": "text/css; charset=utf-8", ".json": "application/json; charset=utf-8"}
BASE_HEADERS = {
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "X-Frame-Options": "DENY",
    "Content-Security-Policy": "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; form-action 'self'",
}

LOGIN_PAGE = """<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="icon" href="data:,">
<title>SIA Console</title>
<style>body{font-family:system-ui,sans-serif;background:#111;color:#eee;display:grid;place-items:center;min-height:100vh;margin:0}
form{display:grid;gap:.75em;width:min(20em,90vw)}input,button{font:inherit;padding:.5em}p{margin:0;color:#f90}</style></head>
<body><form method="post" action="/login"><h1>SIA Console</h1>%s
<input type="password" name="passcode" autocomplete="current-password" autofocus required aria-label="Passcode">
<button type="submit">Enter</button></form></body></html>
"""


class State:
    """All mutable server state: passcode, tokens, per-address failures, the served-file whitelist."""

    def __init__(self, passcode: bytes, files: dict, live_path=None):
        self.passcode = passcode
        self.files = files            # fixed whitelist: request path -> file path
        self.live_path = live_path    # file behind /data/live.json
        self.secret = secrets.token_bytes(32)
        self.tokens = {}              # token -> expiry (memory only: a restart voids all)
        self.fails = {}               # address -> [fail count, locked until, last seen]
        self.lock = threading.Lock()


def build_whitelist(root: Path, live_path):
    """The page, .js / .css under src/, and live.json. No symlinks; fixed at startup."""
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
    """Raises ValueError unless the file has mode 600 and a passcode of at least 12 characters."""
    try:
        st = os.stat(path)
    except OSError:
        raise ValueError("cannot read passcode file")
    if not stat.S_ISREG(st.st_mode):
        raise ValueError("passcode file is not a regular file")
    if stat.S_IMODE(st.st_mode) != 0o600:
        raise ValueError(f"passcode file mode must be 600, is {stat.S_IMODE(st.st_mode):o}")
    text = Path(path).read_bytes().decode("utf-8", errors="strict")
    text = text[:-1] if text.endswith("\n") else text
    text = text[:-1] if text.endswith("\r") else text
    if len(text) < MIN_PASSCODE:
        raise ValueError(f"passcode must be at least {MIN_PASSCODE} characters")
    return text.encode("utf-8")


def passcode_ok(state, given: bytes):
    """Constant-time: compare digests so differing lengths do not return early."""
    a = hashlib.sha256(state.passcode).digest()
    b = hashlib.sha256(given).digest()
    return hmac.compare_digest(a, b)


def _prune(state, now):
    for t in [t for t, exp in state.tokens.items() if exp <= now]:
        del state.tokens[t]
    # drop expired locks, and unlocked counts with no new failure for LOCK_SECONDS
    for a in [a for a, (_n, until, seen) in state.fails.items()
              if (until and until <= now) or (not until and seen + LOCK_SECONDS <= now)]:
        del state.fails[a]
    while len(state.tokens) > MAX_TOKENS:
        del state.tokens[min(state.tokens, key=state.tokens.get)]
    # the table's hard cap is enforced by _login via _make_room


def _make_room(state):
    """Make room for a new address: evict the oldest unlocked entry, or return False if all are locked.
    One pass at most, no list built."""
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
    for t, exp in list(state.tokens.items()):  # constant-time compare each, no dict lookup
        if hmac.compare_digest(t.encode(), token.encode()) and exp > now:
            ok = True
    return ok


def page_key(state, token):
    """What a login gives the page besides its cookie, after "#" in the address, as server/main.js does. A browser sends
    the cookie to every program that listens on this host, whatever the port, so the cookie alone opens no data."""
    return hmac.new(state.secret, token.encode(), hashlib.sha256).hexdigest()


def has_page_key(state, headers):
    given = header(headers, "x-sia-key")
    return hmac.compare_digest(given.encode(), page_key(state, cookie_token(headers)).encode())


def header(headers, name):
    return next((v for k, v in headers.items() if k.lower() == name), "")


def cookie_name(headers):
    """Cookies take no notice of the port, so two of these pages on one host need a name each: the port the browser asks for."""
    port = re.search(r":([0-9]+)$", header(headers, "host"))
    return f"{COOKIE}_{port[1]}" if port else COOKIE


def cookie_token(headers):
    for part in header(headers, "cookie").split(";"):
        name, _, val = part.strip().partition("=")
        if name == cookie_name(headers):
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
    """Return (status, headers, body) for one request. No socket; HEAD gets a body the caller drops.
    path is raw from the request line; no decoding or joining, only an exact whitelist lookup."""
    path = path.split("?", 1)[0]
    if method == "POST" and path == "/login":
        return _login(state, headers, body, addr, now)
    if method not in ("GET", "HEAD"):
        return respond(405, b"Read-only: GET and HEAD only", extra={"Allow": "GET, HEAD"})
    if path == "/login":
        return login_page()
    with state.lock:
        authed = token_valid(state, cookie_token(headers), now)
    target = state.files.get(path)
    page = target is not None and path != "/data/live.json"  # the page itself; it knows nothing of the home
    if not authed or not (page or has_page_key(state, headers)):
        if path in ("/", "/index.html"):
            return login_page()
        # It leaves the cookie alone: another tab may have logged in since, and only this one does not know it yet
        return respond(401, b'{"error": "This page needs your login again.", "login": true}', CONTENT_TYPES[".json"])
    if target is None:
        return respond(404, b"Not found")
    try:
        st = os.lstat(target)
        if not stat.S_ISREG(st.st_mode):  # never symlinks or directories
            return respond(404, b"Not found")
        data = Path(target).read_bytes()
    except OSError:
        return respond(503 if path == "/data/live.json" else 404, b"No data yet")
    return respond(200, data, CONTENT_TYPES.get(Path(target).suffix, "application/octet-stream"))


def _login(state, headers, body, addr, now):
    with state.lock:
        _prune(state, now)
        n, until, _seen = state.fails.get(addr, [0, 0, 0])
        if until and until > now:
            wait = int(until - now) + 1
            return login_page(429, f"Too many tries. Try again in {wait} s.", {"Retry-After": str(wait)})
        if addr not in state.fails and not _make_room(state):
            # every entry is locked: refuse new addresses so the table stays capped
            return login_page(429, f"Too many tries. Try again in {LOCK_SECONDS} s.", {"Retry-After": str(LOCK_SECONDS)})
        if len(body) > MAX_BODY:
            return respond(413, b"Too large")
        given = (parse_qs(body.decode("utf-8", "replace"), keep_blank_values=True).get("passcode") or [""])[0]
        if not passcode_ok(state, given.encode("utf-8")):
            n += 1
            if n >= MAX_FAILS:
                state.fails[addr] = [0, now + LOCK_SECONDS, now]
                wait = LOCK_SECONDS
                return login_page(429, f"Too many tries. Try again in {wait} s.", {"Retry-After": str(wait)})
            state.fails[addr] = [n, 0, now]
            return login_page(401, "Wrong passcode")
        state.fails.pop(addr, None)
        token = secrets.token_urlsafe(32)
        state.tokens[token] = now + TOKEN_TTL
        _prune(state, now)
    cookie = f"{cookie_name(headers)}={token}; HttpOnly; SameSite=Strict; Path=/; Max-Age={TOKEN_TTL}"
    return respond(303, b"", extra={"Location": f"/#key={page_key(state, token)}", "Set-Cookie": cookie})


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
                body = b"x" * (MAX_BODY + 1)  # unread; handle() rejects it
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
            # method, path without query, status, address only: never passcode, cookie or headers
            path = self.path.split("?", 1)[0][:100]
            sys.stderr.write(f"{self.client_address[0]} {self.command} {path!r} {code}\n")

    return Handler


def export_loop(stop, home, out, window, pipelines, lines, line_file, export_live):
    while not stop.is_set():
        try:
            export_live.export_round(home, out, window, None, pipelines, lines, line_file)
        except Exception as e:  # a failed export must not take the page down; log the type only
            sys.stderr.write(f"export failed: {type(e).__name__}\n")
        stop.wait(EXPORT_EVERY)


def load_export_live():
    spec = importlib.util.spec_from_file_location("export_live", HERE / "export_live.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def main(argv):
    ap = argparse.ArgumentParser(description="Read-only console server behind a passcode")
    ap.add_argument("home", help="SIA home directory")
    ap.add_argument("--port", type=int, required=True)
    ap.add_argument("--bind", default="127.0.0.1")
    ap.add_argument("--passcode-file", required=True)
    ap.add_argument("--line", action="append", default=[])
    args = ap.parse_args(argv[1:])
    try:
        passcode = read_passcode(args.passcode_file)
    except (ValueError, UnicodeDecodeError) as e:
        print(f"Not starting: {e}", file=sys.stderr)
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
        print(f"Note: listening on {args.bind} without HTTPS; the passcode is visible in transit. Do not reuse it.",
              file=sys.stderr)

    tmp = Path(tempfile.mkdtemp(prefix="sia-console-"))  # mode 700
    out = tmp / "live.json"
    state = State(passcode, build_whitelist(ROOT, out), out)
    stop = threading.Event()
    try:
        export_live.export_round(Path(args.home), out, 60, None, [], explicit, line_file)
    except Exception as e:
        sys.stderr.write(f"first export failed: {type(e).__name__}\n")
    try:
        httpd = ThreadingHTTPServer((args.bind, args.port), make_handler(state))
    except OSError as e:
        print(f"Not starting: {e.strerror}", file=sys.stderr)
        shutil.rmtree(tmp, ignore_errors=True)
        return 1
    httpd.daemon_threads = True
    signal.signal(signal.SIGTERM, lambda *_: stop.set())
    signal.signal(signal.SIGINT, lambda *_: stop.set())
    threading.Thread(target=export_loop, args=(stop, Path(args.home), out, 60, [], explicit, line_file, export_live),
                     daemon=True).start()
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    sys.stderr.write(f"Console at http://{args.bind}:{httpd.server_address[1]}/ (read-only)\n")
    stop.wait()
    httpd.shutdown()
    httpd.server_close()
    shutil.rmtree(tmp, ignore_errors=True)
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
