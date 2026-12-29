"""SIA is updated while its page is open, and each version of SIA names the page that belongs to it. A page that a click opened stays up for days, and
nobody has a terminal where they would start it anew. So it asks SIA to put the newer page in its place, at the same address and with the same key.
Each tab then goes on with that one, and loads itself again (src/main.js)."""
import threading

from server.source import in_background
from server.terminal import log_fault

TICK = 5  # seconds
AGAIN = 120  # ticks until SIA is asked again when it could not do it, as without a network
CALM = 60  # seconds in which nobody did anything
OPEN = 120  # and in which a tab asked for something: one that nobody sees does so about once a minute
SAME, READY = 0, 3  # how `sia open --renew` ends: this is the page of that SIA; the newer one is on this computer now, and the next time takes a second


class Acts:
    """What the person has the server do. One request can take long, as while a folder is chosen."""

    def __init__(self, clock):
        self._clock, self._lock = clock, threading.Lock()
        self._going, self._last = 0, clock()

    def __enter__(self):
        with self._lock:
            self._going += 1

    def __exit__(self, *_):
        with self._lock:
            self._going -= 1
            self._last = self._clock()

    def rest(self):
        """For how many seconds there was nothing of it."""
        with self._lock:
            return 0 if self._going else self._clock() - self._last


class Renewal:
    """`version()` stands for the SIA that answers for the home, or is None. `is_calm()` says whether the server can end now and cut nothing off, and
    `ask()` runs the command and gives its exit code. Where SIA puts another page here, this server is over before the command is."""

    def __init__(self, version, is_calm, ask):
        self._version, self._is_calm, self._ask = version, is_calm, ask
        self._asked = object()  # the version that said that this is its page. None did yet: SIA can have been updated while the page started
        self._rests = 0

    def start(self):
        in_background(self._go_on)

    def _go_on(self):
        wait = threading.Event().wait
        while True:
            wait(TICK)
            self.tick()

    def tick(self):
        try:
            self._look()
        except Exception:
            log_fault()

    def _look(self):
        if self._rests:
            self._rests -= 1
            return
        if not self._is_calm():
            return
        version = self._version()
        if version in (None, self._asked):
            return
        code = self._ask()
        if code == SAME:
            self._asked = version
        elif code != READY:
            self._rests = AGAIN
