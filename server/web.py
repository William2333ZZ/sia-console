"""HTTP on this computer's own address, and nothing about SIA: who may ask, how much, and how an answer goes out. An answer is made without a socket,
so a test needs none."""
import hmac
import json
import re
import secrets
import select
import socket
import socketserver
import sys
import traceback
from dataclasses import dataclass, field
from http.server import BaseHTTPRequestHandler
from typing import Callable

from server.shape import as_json, read_json, whole
from tools.serve import BASE_HEADERS, CONTENT_TYPES

HOST = "127.0.0.1"
BODY_MAX = 64 * 1024
DISCARDED_MAX = 4 * 1024 * 1024  # of a body that is too long; who sends more is cut off
IDLE = 75  # seconds that a connection is kept for the next request
KEY_HEADER = "x-sia-key"
HEADERS = {**BASE_HEADERS, "Content-Security-Policy": "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"}
TYPES = {**CONTENT_TYPES, ".ndjson": "application/x-ndjson; charset=utf-8"}


@dataclass(frozen=True)
class Asked:
    method: str
    path: str  # without what comes after "?"
    headers: dict  # the names in lower case
    body: "bytes | None" = b""  # None: longer than BODY_MAX
    gone: Callable = lambda: False  # whether who asked is not there any more

    def json(self):
        """The JSON in the body, with whole characters. ValueError when there is none."""
        try:
            said = read_json((self.body or b"").decode("utf-8", "replace"))
            return read_json(whole(json.dumps(said, ensure_ascii=False)))
        except RecursionError:
            raise ValueError("too deep") from None


@dataclass(frozen=True)
class Answer:
    status: int
    body: object = b""  # bytes, or something that gives one piece after the other
    headers: dict = field(default_factory=dict)


def say(status, said):
    """An answer in JSON."""
    return Answer(status, as_json(said), {"Content-Type": TYPES[".json"]})


def is_own(method, host, origin, port):
    """Whether the request comes from this computer's own page. A browser leaves Origin out only when it reads."""
    if host != f"{HOST}:{port}":
        return False
    return method in ("GET", "HEAD") if origin is None else origin == f"http://{host}"


def same_key(given, key):
    return hmac.compare_digest((given or "").encode("utf-8", "replace"), key.encode())


# ---------- the port ----------

PORTS = range(49152, 65536)  # nobody registers a service here
TRIES = 20


class NoPort(Exception):
    pass


def _answers(port):
    """Whether something answers on this port already. A program that listens on every address of this computer does not keep the server from
    listening beside it."""
    try:
        with socket.create_connection((HOST, port), timeout=2):
            return True
    except OSError:
        return False


class Server(socketserver.ThreadingTCPServer):
    """Not Python's own HTTPServer, which looks up the computer's name in the network when it starts."""

    daemon_threads = allow_reuse_address = True
    request_queue_size = 128

    def handle_error(self, request, client_address):
        """A connection that broke is no news. Anything else is a fault of this program: where it is, and nothing of what it was about."""
        if not isinstance(sys.exc_info()[1], OSError):
            log_fault()


def log_fault():
    """Where this program failed, for a bug report. What the fault says can hold words of the home, so it is left out."""
    kind, _, trace = sys.exc_info()
    places = "".join(f"\n  {frame.filename}:{frame.lineno} {frame.name}" for frame in traceback.extract_tb(trace))
    print(f"{kind.__name__} in the page's server{places}", file=sys.stderr, flush=True)


def listen(answer, port, ports):
    """A server on `port`. Without one it takes the first of `ports` that is free: no agent can listen on those. When none is, it takes a random free
    one, so that each start has an address of its own. A page that an agent put on an earlier address stays there in the browser, and would get the
    next link. The system's own choice of a free port can be steered by taking many; for the same reason this one gives up after a few tries."""
    for at in [port] if port else [*ports, *(secrets.choice(PORTS) for _ in range(TRIES))]:
        if _answers(at):
            continue
        try:
            return Server((HOST, at), type("Handler", (_Handler,), {"answer": staticmethod(answer)}))
        except OSError as e:
            if e.errno != socket.errno.EADDRINUSE:
                raise NoPort(e.strerror) from None
    raise NoPort(f"Port {port} is already in use. Leave out --port, and the page gets a free one." if port else f"No free port was found in {TRIES} tries. See what listens on so many: lsof -iTCP -sTCP:LISTEN")


# ---------- one connection ----------

class _Handler(BaseHTTPRequestHandler):
    """One thread for each connection, which can have many requests one after the other."""

    protocol_version = "HTTP/1.1"
    timeout = IDLE
    disable_nagle_algorithm = True
    wbufsize = -1  # what belongs together goes out together

    def log_message(self, *_):
        pass

    def send_error(self, code, message=None, explain=None):
        """What the base class says of a request that is none."""
        self.close_connection = True
        self._send(say(code, {"error": "This is not a request that the page sends."}))

    def _gone(self):
        ready = select.poll()
        ready.register(self.connection, select.POLLIN)
        try:
            return bool(ready.poll(0)) and self.connection.recv(1, socket.MSG_PEEK) == b""
        except OSError:
            return True

    def _body(self):
        """The body; None when it is too long."""
        given = self.headers.get("Content-Length", "0")
        length = int(given) if re.fullmatch(r"[0-9]{1,15}", given) else None
        if length is None or "Transfer-Encoding" in self.headers or length > DISCARDED_MAX:
            self.close_connection = True
            return None
        if length <= BODY_MAX:
            return self.rfile.read(length)
        while length > 0:
            length -= len(self.rfile.read(min(length, 1 << 16)) or b"x" * length)
        return None

    def _do(self):
        asked = Asked(self.command, self.path.split("?")[0], {k.lower(): v for k, v in reversed(self.headers.items())}, self._body(), self._gone)
        try:
            answer = self.answer(asked)
        except Exception:
            log_fault()
            answer = say(500, {"error": "Server error."})
        self._send(answer)

    do_GET = do_HEAD = do_POST = do_PUT = do_PATCH = do_DELETE = do_OPTIONS = _do

    def _send(self, answer):
        whole = isinstance(answer.body, bytes)
        self.send_response_only(answer.status)
        for name, value in {**HEADERS, **answer.headers, **({"Content-Length": len(answer.body)} if whole else {"Transfer-Encoding": "chunked"}), **({"Connection": "close"} if self.close_connection else {})}.items():
            self.send_header(name, value)
        self.end_headers()
        if self.command == "HEAD":
            pass
        elif whole:
            self.wfile.write(answer.body)
        else:
            for piece in answer.body:
                self.wfile.write(b"%x\r\n%s\r\n" % (len(piece), piece))
                self.wfile.flush()
            self.wfile.write(b"0\r\n\r\n")
        self.wfile.flush()
