"""What the work uses, for the meters of the page: the tokens that the model writes, and this computer's processor, memory and disk. The last hour is one
number for every ten seconds, so a Run, what it writes and what the computer does for it can stand above each other.
  tokens     from the log that SIA keeps (its docs/operator-guide.md, `kernel/state/token-log`). It is there whether a page was open or not
  the rest   is measured here (machine.py), while this server runs. SIA's part of the processor is what its Runs at work take, and this server"""
import json
import math
import os
import threading
import time
from dataclasses import dataclass, replace

from server.files import UNREADABLE, read_file, write_private
from server.machine import this_machine
from server.shape import as_json, fits, is_real, list_of, number, text
from server.source import Heard
from server.terminal import log_fault

STEP = 10  # seconds
STEPS = 360  # an hour
DAYS = 8  # today and the seven before
NOW = 3  # so many steps make what is said to be so now: an answer of the model comes in pushes
LATE = STEP  # SIA's log says so often how far an answer is, so the newest step is not whole yet
TELLS = {"cursor", "opencode", "antigravity"}  # programs that ask their model through SIA, which so hears each token. What another one wrote is known once its call is over
PAGE = ""  # stands for this server among the Runs
SAID = {"from": is_real, "to": is_real, "run": text, "role": text, "output": number}
READ = ("input", "cache_read", "cache_write")
KEPT = {"last": number, "steps": list_of(lambda row: isinstance(row, list) and len(row) == 3 and all(v is None or number(v) for v in row))}


@dataclass(frozen=True)
class Answer:
    """What one answer of the model took, spread evenly over the time in which it came."""

    run: str
    since: float
    until: float
    written: int
    read: int

    def between(self, since, until):
        """How much of it was written then."""
        whole = self.until - self.since
        if whole <= 0:
            return self.written if since <= self.since < until else 0
        return self.written * max(0, min(until, self.until) - max(since, self.since)) / whole


class Tokens:
    """SIA's log, read on from where it ended the last time. One thread reads. `known`: whether there is one that could be read."""

    def __init__(self, folder):
        self._folder, self.known = folder, False
        self._forget()

    def _forget(self):
        self._ends = {}  # how far each file was read
        self._answers = {}  # those of the last hour. A later line about the same one takes its place
        self._days = {}  # day -> [written, read]

    def read(self, now):
        self.known = False
        try:
            names = sorted(name for name in os.listdir(self._folder) if name.endswith(".jsonl"))[-DAYS:]
        except OSError:
            return  # nothing was asked yet, or this SIA keeps no log
        if any(name not in names or os.path.getsize(os.path.join(self._folder, name)) < end for name, end in self._ends.items()):
            self._forget()  # a day went, or a file is another one now
        for name in names:
            self._read_on(name)
        self._answers = {key: a for key, a in self._answers.items() if a.until > now - (STEPS + NOW) * STEP}
        self.known = True

    def _read_on(self, name):
        end = self._ends.get(name, 0)
        with open(os.path.join(self._folder, name), "rb") as f:
            f.seek(end)
            new = f.read()
        new = new[:new.rfind(b"\n") + 1]  # the last line can still be on its way
        self._ends[name] = end + len(new)
        day = self._days.setdefault(name[:-len(".jsonl")], [0, 0])
        for line in new.splitlines():
            try:
                said = json.loads(line)
            except (ValueError, RecursionError):
                continue
            if not fits(said, SAID) or not math.isfinite(said["to"] - said["from"]):
                continue
            a = Answer(said["run"], said["from"], said["to"], said["output"], sum(said[k] for k in READ if number(said.get(k))))
            key = (name, a.run, said["role"], a.since)
            before = self._answers.get(key)
            day[0] += a.written - (before.written if before else 0)
            day[1] += a.read - (before.read if before else 0)
            self._answers[key] = a

    def written(self, since, until, run=None):
        return sum(a.between(since, until) for a in self._answers.values() if run in (None, a.run))

    def steps(self, first, count):
        """How much was written in each of so many steps."""
        out = [0.0] * count
        for a in self._answers.values():
            for i in range(max(first, int(a.since // STEP)), min(first + count, int(a.until // STEP) + 1)):
                out[i - first] += a.between(i * STEP, (i + 1) * STEP)
        return [round(x) for x in out]

    def hour(self, end):
        """An answer that began before counts with its part of the hour."""
        since, written, read = end - STEPS * STEP, 0, 0
        for a in self._answers.values():
            part = (a.until - max(since, a.since)) / (a.until - a.since) if a.until > a.since else 1
            if a.until > since:
                written, read = written + a.written * part, read + a.read * part
        return {"written": round(written), "read": round(read)}

    @property
    def days(self):
        return [{"day": day, "written": w, "read": r} for day, (w, r) in sorted(self._days.items())]


class Hour:
    """What was measured in each step of the last hour, None where nobody looked. It is kept in a file, so a new server goes on with it."""

    NAMES = ("processor", "sia", "memory")

    def __init__(self, file):
        self._file = file
        self._last, self._steps = None, []  # the newest step, and a row (one number for each name) for each step up to it

    def begin(self):
        """With what the server before left."""
        try:
            kept = read_file(self._file)
        except UNREADABLE:
            return
        if fits(kept, KEPT):
            self._last, self._steps = kept["last"], kept["steps"]

    def add(self, step, *row):
        """The first look into a step counts. A clock that was set back begins the hour anew."""
        gap = step - self._last if self._last is not None else STEPS
        if gap == 0:
            return
        before = [*self._steps, *[[None] * len(self.NAMES)] * (gap - 1)] if 0 < gap < STEPS else []
        self._last, self._steps = step, [*before, [None if v is None else round(v) for v in row]][-STEPS:]

    def of(self, name):
        i = self.NAMES.index(name)
        return [None] * (STEPS - len(self._steps)) + [row[i] for row in self._steps]

    def keep(self):
        try:
            write_private(self._file, as_json({"last": self._last, "steps": self._steps}))
        except OSError:
            pass  # the next server then begins with an empty hour


class Meters:
    """`at_work()` gives the Runs at work, {id: its program or None}. A thread of its own looks once in each step. Any other may ask what is `heard`, which
    never changes."""

    def __init__(self, home, kept, at_work, *, machine=None, now=time.time):
        self._home, self._at_work, self._machine, self._clock = home, at_work, machine or this_machine(), now
        self._tokens, self._hour = Tokens(os.path.join(home, "kernel/state/token-log")), Hour(kept)
        self._before = None  # what the last look() read of the computer
        self._over = threading.Event()
        self._heard = Heard()

    @property
    def heard(self):
        return self._heard

    def start(self):
        self._hour.begin()
        threading.Thread(target=self._looks, daemon=True).start()

    def stop(self):
        self._over.set()

    def _looks(self):
        while not self._over.is_set():
            try:
                self.look()
            except Exception:
                log_fault()
                self._heard = replace(self._heard, error="Server error.")  # with what was known before, and its time
            self._over.wait(STEP - self._clock() % STEP + 0.1)

    def look(self):
        """Measures the step that has just ended, and says anew what is known."""
        now, runs = self._clock(), self._at_work()
        step = int(now // STEP) - 1
        before, seen = self._before, self._read(now, runs)
        self._before = seen
        busy, shares = _between(before, seen)
        self._hour.add(step, busy, None if busy is None else min(busy, sum(shares.values())), None if seen.memory is None else 100 * seen.memory[0] / seen.memory[1])
        self._hour.keep()
        try:
            self._tokens.read(now)
        except OSError:
            pass  # a file went in between. The next look finds what is there
        self._heard = Heard(self._said(step, seen, shares, runs), now)

    def _read(self, now, runs):
        pids = {PAGE: os.getpid()}
        for run in runs:
            try:
                record = read_file(os.path.join(self._home, "kernel/state/attempts", f"{run}.json"))
            except UNREADABLE:
                continue
            pid = record.get("supervisor_pid") if isinstance(record, dict) else None
            if number(pid) and pid > 1:
                pids[run] = pid

        def ask(what):
            try:
                return what(self._machine) if self._machine else None
            except (OSError, ValueError, KeyError, IndexError):
                return None  # it does not say this one
        worked = ask(lambda m: m.worked(list(pids.values()))) or {}
        return Seen(now, ask(lambda m: m.processor()), {run: worked[pid] for run, pid in pids.items() if pid in worked}, ask(lambda m: m.memory()), ask(lambda m: m.disk(self._home)))

    def _said(self, step, seen, shares, runs):
        end = (step + 1) * STEP
        whole = end - LATE

        def rate(run=None):
            return round(self._tokens.written(whole - NOW * STEP, whole, run) / (NOW * STEP))

        def of(run, program):
            tells = self._tokens.known and (program is None or program in TELLS)  # a Run that has no program yet asked nothing so far
            return {"tokens": rate(run) if tells else None, "processor": round(shares[run]) if run in shares else None}
        return {
            "at": end * 1000, "step": STEP * 1000,
            "processor": seen.ticks and {"all": self._hour.of("processor"), "sia": self._hour.of("sia")},
            "memory": seen.memory and {**dict(zip(("used", "size", "level"), seen.memory)), "all": self._hour.of("memory")},
            "disk": seen.disk and dict(zip(("free", "size"), seen.disk)),
            "tokens": {"now": rate(), "all": [*self._tokens.steps(step + 1 - STEPS, STEPS - 1), None], "hour": self._tokens.hour(end),
                       "days": self._tokens.days} if self._tokens.known else None,
            "runs": {run: of(run, program) for run, program in runs.items()},
        }


@dataclass(frozen=True)
class Seen:
    """What one look read of the computer. What it does not say is None."""

    at: float
    ticks: "tuple[int, int] | None"  # (busy, all) of its processors
    worked: "dict[str, float]"  # seconds of a processor, for each Run and for this server
    memory: "tuple[int, int, int] | None"  # (used, size, level)
    disk: "tuple[int, int] | None"  # (free, size)


def _between(before, seen):
    """(percent of all processors that were busy, {Run: its percent}) between two looks. The first is None when that is not known: at the first look, and after
    the computer slept or its clock was set."""
    took = seen.at - before.at if before else 0
    if not 0 < took < 2.5 * STEP or not before.ticks or not seen.ticks or seen.ticks[1] <= before.ticks[1]:
        return None, {}
    busy = min(100, 100 * (seen.ticks[0] - before.ticks[0]) / (seen.ticks[1] - before.ticks[1]))
    of_one = 100 / (took * (os.cpu_count() or 1))
    return busy, {run: min(busy, max(0, (s - before.worked[run]) * of_one)) for run, s in seen.worked.items() if run in before.worked}

