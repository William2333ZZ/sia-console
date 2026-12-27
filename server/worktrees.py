"""Looks at the worktrees of the projects with tools/worktrees.py. Agents write in those folders: the script says how it reads them, and nothing
else here may read or run anything in them. So it is a program of its own, which can be ended."""
import os
import re
import sys
import time

from server.programs import last_line, why_not_started
from server.shape import read_json, seconds_of
from server.source import Source, Unread

SCRIPT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "tools", "worktrees.py")
SECONDS = 20  # the script stops itself long before
GRACE = 2
REST = 30  # after all projects were looked at
QUIET = 5  # a look at one project is not repeated before this many times as long as it took: a big project must not keep the computer busy
WORKTREES_MAX = 20
RUN = re.compile(r"[A-Za-z0-9][A-Za-z0-9-]*")
IN_USE = ["running", "waiting", "stopped"]


def open_runs(live, project):
    """The names of the Runs of a project whose worktree is still in use: the ones at work first, then the newest."""
    seen, found = set(), []
    for r in [r for key in ("runs", "older_runs") for r in (live or {}).get(key) or [] if isinstance(r, dict)]:
        name, stations = r.get("id"), [s for s in r.get("stations") or [] if isinstance(s, dict)]
        picks = r.get("category") == "picking" or (stations and all(s.get("station") == "pick" for s in stations))
        if not isinstance(name, str) or name in seen or not RUN.fullmatch(name):
            continue
        seen.add(name)
        if r.get("agency") == project and r.get("state") in IN_USE and not picks:
            found.append((IN_USE.index(r["state"]), -(seconds_of(r.get("started")) or 0), name))
    return [name for _, _, name in sorted(found)][:WORKTREES_MAX]


class Folders:
    """The folders of all projects, one look after the other. While one that took too long is not gone, there is no other at that project, and its
    error is the answer. `held` are the programs that end with the server."""

    def __init__(self, home, env, held, *, python=sys.executable, seconds=SECONDS, grace=GRACE, now=time.time):
        self._home, self._env, self._held, self._python, self._seconds, self._grace, self._clock = home, env, held, python, seconds, grace, now
        self._round = Source(rest=REST, now=now)
        self._projects = {}  # name -> its Source
        self._stuck = {}  # name -> the look that would not end

    def look(self, projects, live, unseen=False):
        """What the last look at each saw, at once, for those that were looked at: what the script prints. Beside that it looks again after its rest,
        but not for a page that is `unseen`."""
        def ask():
            for name in projects:
                source = self._projects.setdefault(name, Source(quiet=QUIET, now=self._clock))
                source.look(lambda name=name: self._saw(name, live))
                source.wait()

        if not unseen:
            self._round.look(ask)
        seen = {name: source.heard for name, source in list(self._projects.items()) if name in projects}
        return {name: heard for name, heard in seen.items() if heard.value or heard.error}

    def sooner(self):
        """Something was just done with a folder, so the next look() looks again without its rest."""
        for source in [self._round, *list(self._projects.values())]:
            source.sooner()

    def wait(self):
        """Comes back when no look is under way."""
        self._round.wait()

    def _saw(self, project, live):
        stuck = self._stuck.get(project)
        if stuck and not stuck.is_gone():
            raise Unread("the look at its folders took too long")
        try:
            look = self._held.start([self._python, "-I", "-B", SCRIPT, self._home, project, *open_runs(live, project)], env=self._env, cwd="/", group=True)
        except OSError as e:
            raise Unread(why_not_started(e, self._python)) from None
        ended = look.read(self._seconds, grace=self._grace)
        if ended.late:
            self._stuck[project] = look
            raise Unread("the look at its folders took too long")
        self._held.forget(look)
        if ended.code != 0:
            raise Unread(last_line(ended.err) or f"it ended with code {ended.code}")
        try:
            return read_json(ended.out)
        except (ValueError, RecursionError):
            raise Unread("its answer cannot be read") from None
