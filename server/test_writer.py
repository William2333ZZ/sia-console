"""Why SIA wrote nothing, in the words that the page gets. Only a SIA that does not know the command is an older one."""
import sys
from types import SimpleNamespace

from server.for_tests import InFolder
from server.programs import Held
from server.sia import Sia
from server.writer import GONE, TOO_OLD, Writer

OLDER = """exec "{python}" -c '
import argparse
sia = argparse.ArgumentParser(prog="sia")
sia.add_argument("--home")
commands = sia.add_subparsers(required=True)
commands.add_parser("status")
{order}
sia.parse_args()' "$@"
"""
ORDER = 'order = commands.add_parser("order"); order.add_argument("action", choices=["add", "drop", "hold"]); order.add_argument("number", nargs="?")'


class NoIssue(InFolder):
    def setUp(self):
        self.held = Held()
        self.addCleanup(self.held.end)

    def write(self, script, project="my-app", **known):
        sia = Sia(self.program(script, "sia"), self.temp(), {"PATH": "/usr/bin:/bin"})
        places = [{"id": "sia"}, {"id": "my-app"}]
        known = SimpleNamespace(**{"sia": sia, "setup": None, "places": places, "home": {"places": places}, **known})
        return Writer(self.held).write(known, {"id": "a-1", "project": project, "line": None, "talk": [{"text": "Sort it"}]})

    def test_a_sia_that_does_not_know_the_command_is_an_older_one(self):
        for order in (ORDER, ""):
            self.assertEqual(self.write(OLDER.format(python=sys.executable, order=order)), {"status": 200, "why": TOO_OLD}, order)

    def test_every_other_reason_is_said_as_it_is_whatever_the_code(self):
        for why in ("SIA needs Python 3.10 or newer, and this is 3.9.", "sia: error: unrecognized arguments: --fast"):
            for code in (1, 2):
                self.assertEqual(self.write(f"echo '{why}' >&2; exit {code}"), {"status": 200, "why": f"{why.removesuffix('.')}."})
        self.assertEqual(self.write("exit 2"), {"status": 200, "why": "sia order ended with code 2."})

    def test_one_that_a_signal_ended_was_stopped_and_no_number_says_so(self):
        for signal in ("TERM", "KILL"):
            self.assertEqual(self.write(f"kill -{signal} $$"), {"status": 200, "why": "sia order was stopped."})

    def test_sia_writes_for_its_own_projects_and_not_for_a_repository_that_the_settings_name(self):
        repos = [{"id": "me/orders", "name": "me/orders", "where": "me/orders", "labels": []}]
        self.assertEqual(self.write("echo asked >&2; exit 1", project="me/orders", places=repos), {"status": 409, "error": GONE})
