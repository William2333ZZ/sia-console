"""One shape for everything that somebody else knows: GitHub, SIA's own program, git, the exporter."""
import threading
import time
from dataclasses import dataclass, replace
from functools import cached_property

from server.shape import digest_of

NEVER = float("-inf")
UNSEEN_REST = 600  # seconds, for a page that nobody sees


class Unread(Exception):
    """Why something could not be read, in words for the page."""


@dataclass(frozen=True)
class Heard:
    """What is known of a source. It never changes: a newer answer is another one, so whoever has this may keep it."""

    value: object = None  # the last good answer; None before the first
    at: "float | None" = None  # when that was asked for, in seconds
    error: "str | None" = None  # why there is no newer one

    @cached_property
    def tag(self):
        """Stands for what is known, and not for when: that alone is no news."""
        return digest_of([self.value, self.error])

    def still(self, at):
        """The same, known to be so at this time too."""
        later = replace(self, at=at)
        later.__dict__["tag"] = self.tag  # to work it out takes a while when much is known
        return later


def in_background(f):
    threading.Thread(target=f, daemon=True).start()


class Line:
    """One after the other, in the order they came."""

    def __init__(self):
        self._turn = threading.Condition()
        self._given = self._now = 0

    def run(self, f):
        with self._turn:
            mine = self._given
            self._given += 1
            self._turn.wait_for(lambda: self._now == mine)
        try:
            return f()
        finally:
            with self._turn:
                self._now += 1
                self._turn.notify_all()


class Source:
    """Asks for one thing and then rests for `rest` seconds, or `quiet` times as long as the answer took when that is more. It never asks twice at
    the same time. It keeps the last good answer with its time, and says why there is no newer one.

    `ask()` gives the answer or raises. It is the source's own, or comes with each look() and anew() where it depends on what is known by then.

    Each request has a thread of its own, and each question another one. All of them may call everything here. What they share is what
    has a name with `_`: it is changed only by who holds `_lock`, for a few assignments and never during a question. What look() gives
    never changes.
    """

    def __init__(self, ask=None, rest=0, *, quiet=0, now=time.time, start=in_background):
        self._ask, self._rest, self._quiet, self._clock, self._start = ask, rest, quiet, now, start
        self._lock = threading.Condition()
        self._heard = Heard()
        self._answered, self._took = NEVER, 0  # when the last question was over, and how long that one took
        self._begun = self._over = 0  # how many questions
        self._hurry = None  # the question after which there is no rest
        self._stopped = False

    def look(self, ask=None, rest=None, unseen=False):
        """What is known, at once. When the rest is over it asks again, beside that. For a page that is `unseen` it rests much longer, unless
        the last question failed: until there is an answer nobody knows what waits."""
        with self._lock:
            rest = max(self._rest if rest is None else rest, self._quiet * self._took, UNSEEN_REST if unseen and not self._heard.error else 0)
            # A clock that was set back ends the rest
            rests = 0 <= self._clock() - self._answered < rest and self._hurry != self._over
            if self._begun == self._over and not rests and not self._stopped:
                self._begin(ask or self._ask)
            return self._heard

    @property
    def heard(self):
        """What is known, without asking."""
        return self._heard

    @property
    def asks(self):
        """Whether a question is under way."""
        with self._lock:
            return self._begun != self._over

    def wait(self, seconds=None):
        """What is known once the question under way is answered, or after so many seconds."""
        with self._lock:
            mine = self._begun
            self._lock.wait_for(lambda: self._over >= mine, seconds)
            return self._heard

    def anew(self, ask=None):
        """What is known after a question that began since: the one under way may have begun too early. Who calls at the same time shares it."""
        with self._lock:
            mine = self._begun + 1
            while self._over < mine and not self._stopped:
                if self._begun == self._over:
                    self._begin(ask or self._ask)
                self._lock.wait()
            return self._heard

    def sooner(self):
        """Something was just done there, so the next look asks without the rest. A question that is under way began before that, so it
        gives no rest either."""
        with self._lock:
            self._hurry = self._begun

    def stop(self):
        """It asks nothing any more, and nobody waits for it."""
        with self._lock:
            self._stopped = True
            self._over = self._begun
            self._lock.notify_all()

    def _begin(self, ask):
        self._start(lambda: self._answer(ask))  # this can fail; the answer needs the lock, so it is counted after the next line
        self._begun += 1

    def _answer(self, ask):
        began = self._clock()
        try:
            heard = Heard(ask(), began)
        except Exception as e:
            why = str(e) if isinstance(e, Unread) else f"its answer is not what it should be ({type(e).__name__})"
            heard = replace(self._heard, error=why)
        with self._lock:
            self._heard = heard
            self._answered = self._clock()
            self._took = self._answered - began
            self._over = self._begun
            self._lock.notify_all()
