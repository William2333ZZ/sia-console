"""Every program that the server runs is started here: with a list of arguments and never through a shell, and it is read for so long and so much."""
import codecs
import os
import selectors
import signal
import subprocess
import tempfile
import threading
import time
from contextlib import nullcontext
from dataclasses import dataclass

from server.shape import whole

GRACE = 2  # seconds for a program to clean up when it is told to end
LAST_GRACE = 4  # and when the server ends: SIA gives what it started two seconds itself, and ends this server after five
HOLDS = 0.2  # a program is over once it has ended and nothing more came for so long: something that it left behind can hold its output
MB = 1024 * 1024


@dataclass(frozen=True)
class Ended:
    code: int  # below 0: the signal that ended it
    out: str
    err: str
    late: bool = False  # it was stopped because its time was over
    long: bool = False  # it was stopped because it printed too much


def _argument(words):
    """As the system takes it. A path that is no text stays that path: Python writes each byte that is no UTF-8 as half a character."""
    words = words.replace("\0", "\ufffd")
    try:
        return os.fsencode(words)
    except UnicodeEncodeError:
        return whole(words).encode()


def _file_with(given):
    """A file that has no name, with these bytes to read. A pipe takes only so many before somebody reads them."""
    file = tempfile.TemporaryFile()
    file.write(given)
    file.seek(0)
    return file


class Program:
    """A program that runs. One thread reads it to its end; any other may stop() it. Raises OSError when it does not start."""

    def __init__(self, args, *, env, cwd=None, group=False, given=None):
        """With a `group` of its own, what it started ends with it. `given`: the bytes on its standard input."""
        self._group = group
        with nullcontext(subprocess.DEVNULL) if given is None else _file_with(given) as stdin:
            self._child = subprocess.Popen([_argument(a) for a in args], env=env, cwd=cwd, stdin=stdin, stdout=subprocess.PIPE, stderr=subprocess.PIPE, start_new_session=group)

    def _signal(self, which):
        try:
            os.killpg(self._child.pid, which) if self._group else self._child.send_signal(which)
        except (ProcessLookupError, PermissionError):  # it is gone; of a group on a Mac, that says the second
            pass

    def stop(self, grace=GRACE):
        """Tells it to end, and makes it end when it does not. Comes back once it is gone, unless a disk that does not answer holds it."""
        self._signal(signal.SIGTERM)
        try:
            self._child.wait(grace)
        except subprocess.TimeoutExpired:
            self._signal(signal.SIGKILL)
            try:
                self._child.wait(grace)
            except subprocess.TimeoutExpired:
                pass

    def is_gone(self):
        return self._child.poll() is not None

    def read(self, seconds=None, most=8 * MB, heard=None, grace=GRACE):
        """What it printed, once it is over. `heard` gets each piece of its output when it comes."""
        until = time.monotonic() + (float("inf") if seconds is None else seconds)
        texts = {self._child.stdout: [], self._child.stderr: []}
        decoders = {pipe: codecs.getincrementaldecoder("utf-8")("replace") for pipe in texts}
        size, late, long = 0, False, False
        with selectors.DefaultSelector() as pipes:
            for pipe in texts:
                pipes.register(pipe, selectors.EVENT_READ)
            while pipes.get_map() and not late and not long:
                over = self._child.poll() is not None  # asked before the look: what it says between the two would be lost
                ready = pipes.select(min(HOLDS, max(0, until - time.monotonic())))
                if not ready and over:
                    break
                late = time.monotonic() >= until
                for key, _ in ready:
                    pipe = key.fileobj
                    data = os.read(pipe.fileno(), 1 << 16)
                    piece = decoders[pipe].decode(data, final=not data)
                    size += len(data)
                    long = size > most
                    texts[pipe].append(piece)
                    if heard and piece and pipe is self._child.stdout:
                        heard(piece)
                    if not data:
                        pipes.unregister(pipe)
        if not late and not long:
            try:
                self._child.wait(max(0, until - time.monotonic()) if seconds is not None else None)
            except subprocess.TimeoutExpired:
                late = True
        if late or long:
            self.stop(grace)
        for pipe in texts:
            pipe.close()
        out, err = ("".join(pieces) for pieces in texts.values())
        return Ended(self._child.returncode if self._child.returncode is not None else -signal.SIGKILL, out, err, late, long)


def run(args, *, env, seconds, most=8 * MB, **how):
    return Program(args, env=env, **how).read(seconds, most)


def outlives(args, *, env, seconds=None):
    """The exit code of a program that may end this server and go on, or None while it still runs after so long. So it has a session of its own, and what
    it prints goes nowhere."""
    child = subprocess.Popen([_argument(a) for a in args], env=env, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True)
    try:
        return child.wait(seconds)
    except subprocess.TimeoutExpired:
        threading.Thread(target=child.wait, daemon=True).start()  # nothing is left of it once it ends
        return None


def why_not_started(e, name):
    return f"the {name} program is not on this computer" if isinstance(e, FileNotFoundError) else e.strerror or type(e).__name__


def last_line(text):
    return ([line.strip() for line in text.split("\n") if line.strip()] or [""])[-1]


def has_program(name, env):
    """Whether this computer has it, so the page can say what it lacks before anyone clicks."""
    return any(os.path.isfile(os.path.join(place, name)) and os.access(os.path.join(place, name), os.X_OK) for place in (env.get("PATH") or "").split(os.pathsep) if place)


# SIA and gh get a clean environment: login, locale and proxy only. Nothing from a parent Claude Code session (bare mode, base URL, session ids)
# leaks in
PASS = {"HOME", "USER", "LOGNAME", "SHELL", "PATH", "TMPDIR", "LANG", "TERM", "TZ", "CLAUDE_CONFIG_DIR", "CLAUDE_CODE_OAUTH_TOKEN", "GH_TOKEN", "GITHUB_TOKEN", "GH_HOST", "GH_CONFIG_DIR",
        "http_proxy", "https_proxy", "HTTP_PROXY", "HTTPS_PROXY", "all_proxy", "ALL_PROXY", "no_proxy", "NO_PROXY"}
AT_HOME = "127.0.0.1,localhost,::1"


def child_env(env, proxy):
    out = {k: v for k, v in env.items() if k in PASS or k.startswith("LC_")}
    return {**out, **dict.fromkeys(["HTTPS_PROXY", "HTTP_PROXY", "https_proxy", "http_proxy"], proxy), "NO_PROXY": AT_HOME, "no_proxy": AT_HOME} if proxy else out


class Held:
    """The programs that must not outlive the server. Any thread starts one here, and end() stops them all; after it none starts."""

    def __init__(self):
        self._lock = threading.Lock()
        self._programs = set()
        self._over = False

    def start(self, args, **how):
        with self._lock:
            if self._over:
                raise OSError(0, "the server ends")
            program = Program(args, **how)
            self._programs.add(program)
            return program

    def run(self, args, *, env, seconds, most=8 * MB, **how):
        """As run() above, and it ends with the server."""
        program = self.start(args, env=env, **how)
        try:
            return program.read(seconds, most)
        finally:
            self.forget(program)

    def forget(self, program):
        with self._lock:
            self._programs.discard(program)

    def end(self, grace=LAST_GRACE):
        with self._lock:
            self._over = True
            programs = list(self._programs)
        stops = [threading.Thread(target=p.stop, args=(grace,)) for p in programs]
        for stop in stops:
            stop.start()
        for stop in stops:
            stop.join()
