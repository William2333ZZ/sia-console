"""Keeps live.json fresh: runs tools/export_live.py once per round, one round at a time. It is a program of its own, so whatever a home holds, a round
can be ended, and the server answers meanwhile. The script writes a temp file and renames it, so a failed or ended round leaves the last good
file in place."""
import os
import sys
import threading
from datetime import datetime

from server.commands import shell_word
from server.programs import last_line, why_not_started
from server.source import Source, Unread
from server.terminal import tell

SCRIPT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "tools", "export_live.py")
SECONDS = 60


def _now():
    """ISO 8601 with the computer's own offset, so the page shows the person's clock time."""
    return datetime.now().astimezone().isoformat(timespec="seconds")


class Exporter:
    """`written` is called after each good round. `held` are the programs that end with the server."""

    def __init__(self, home, out, every, args, env, held, *, python=sys.executable, log=lambda line: tell(line, sys.stderr), written=lambda: None):
        self._command = [python, "-B", SCRIPT, home, out, "--desk", *args]
        self._every, self._env, self._held, self._log, self._written = every, env, held, log, written
        self._source = Source(self._round)
        self._failed_at = None  # only a round writes it, and there is one at a time
        self._over = threading.Event()

    def start(self):
        threading.Thread(target=self._rounds, daemon=True).start()

    def _rounds(self):
        while not self._over.is_set():
            self._source.look()
            self._source.wait()
            self._over.wait(self._every)

    def _round(self):
        try:
            ended = self._held.run(self._command, env=self._env, seconds=SECONDS)
            why = None if ended.code == 0 and not ended.late else last_line(ended.err) or (f"it did not end in {SECONDS} seconds" if ended.late else f"it ended with code {ended.code}")
        except OSError as e:
            why = why_not_started(e, self._command[0])
        if self._over.is_set():
            raise Unread("the server ends")
        if why:
            if not self._failed_at:
                # The reason can hold words of the home, so whoever wants it asks for it
                self._log(f"The export failed, and the page keeps the last data. This says why: {' '.join(map(shell_word, self._command))}")
            self._failed_at = _now()
            raise Unread(why)
        if self._failed_at:
            self._log("The export works again.")
        self._failed_at = None
        self._written()
        return _now()

    def status(self):
        heard = self._source.heard
        return {"lastOkAt": heard.value, "error": heard.error, "failedAt": self._failed_at}

    def anew(self):
        """Comes back after a round that began since, for what has just changed."""
        self._source.anew()

    def stop(self):
        self._over.set()
        self._source.stop()
