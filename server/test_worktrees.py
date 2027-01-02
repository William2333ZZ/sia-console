"""The looks at the folders of the projects, on a small home made here: what one sees, and that a big project does not keep the computer busy."""
import json
import os
import shutil
import time

from server.for_tests import InFolder, put
from server.programs import Ended, Held
from server.worktrees import Folders, open_runs

NOTHING = {"runs": [], "own": None}


def run(id, **over):
    return {"id": id, "agency": "my-app", "category": "default", "state": "running", "title": "t", "started": "2026-12-14T09:00:00+08:00", "stations": [], **over}


def live_of(*runs, **more):
    return {"runs": list(runs), **more}


class RunsTest(InFolder):
    def test_it_looks_at_the_runs_that_are_not_over_the_ones_at_work_first_and_then_the_newest(self):
        at = {"started": "2026-12-14T10:00:00+08:00"}
        live = live_of(run("a-0001", state="waiting"), run("a-0002", state="waiting", **at), run("a-0003", state="stopped"), run("a-0004"), run("a-0005", state="succeeded"), run("a-0006", agency="other"),
                       run("a-0007", category="picking"), run("a-0008", stations=[{"station": "pick"}]), older_runs=[run("a-0009", state="stopped", **at), run("a-0004", state="waiting")])
        self.assertEqual(open_runs(live, "my-app"), ["a-0004", "a-0002", "a-0001", "a-0009", "a-0003"])
        self.assertEqual(open_runs(live_of(*[run(f"a-{k}") for k in range(30)]), "my-app"), [f"a-{k}" for k in sorted(range(30), key=str)][:20])
        for nothing in (None, {}, {"runs": None}, {"runs": [None, 3, {"id": 4}]}):
            self.assertEqual(open_runs(nothing, "my-app"), [])

    def test_a_run_id_that_is_none_is_not_looked_at(self):
        self.assertEqual(open_runs(live_of(run("--help"), run("../../a-0001"), run("a-0001"), run("a-1\n")), "my-app"), ["a-0001"])


class FoldersTest(InFolder):
    def setUp(self):
        self.now, self.held = 0, Held()
        self.addCleanup(self.held.end, 0.1)

    def folders(self, home="/h", **how):
        return Folders(home, dict(os.environ), self.held, now=lambda: self.now, **how)

    def seen(self, folders, live=None, projects=("my-app",)):
        """What the look that this one begins has seen."""
        folders.look(list(projects), live)
        folders.wait()
        return folders.look(list(projects), live)

    def stand_in(self):
        """A program in the place of Python that notes each call, waits until the test lets it go on, and says what the test wants."""
        self.dir = self.temp()
        put(os.path.join(self.dir, "says"), NOTHING)
        return self.program(f'echo "$*" >> "{self.dir}/calls"\nn=$(wc -l < "{self.dir}/calls" | tr -d " ")\ni=0; while [ ! -e "{self.dir}/go$n" ] && [ $i -lt 1000 ]; do sleep 0.01; i=$((i+1)); done\n[ -e "{self.dir}/fails" ] && cat "{self.dir}/fails" >&2 && exit 1\ncat "{self.dir}/says"')

    def calls(self):
        try:
            with open(os.path.join(self.dir, "calls")) as f:
                return f.read().split("\n")[:-1]
        except FileNotFoundError:
            return []

    def go_on(self, n):
        put(os.path.join(self.dir, f"go{n}"), "")

    def test_the_look_at_a_project_has_its_unfinished_runs_with_their_folder_and_files(self):
        home = os.path.join(self.temp(), "sia-home")
        copy = os.path.join(home, "work/a-0001/impl")
        put(os.path.join(copy, "app.py"), "a = 1\n")
        shutil.copytree(copy, os.path.join(home, "kernel/state/baselines/a-0001"))
        put(os.path.join(copy, "app.py"), "a = 22\n")
        put(os.path.join(copy, ".git/HEAD"), "ref: refs/heads/main\n")
        put(os.path.join(home, "kernel/state/attempts/a-0001.json"), {"id": "a-0001", "workspace": os.path.join(home, "work/a-0001"), "project": {"name": "my-app", "repo": "me/my-app", "branch": "main", "base_commit": None, "checked_out": True}})
        seen = self.seen(self.folders(home), live_of(run("a-0001"), run("a-0002", state="succeeded")), ("my-app", "sia"))
        self.assertEqual({name: heard.value for name, heard in seen.items()}, {
            "my-app": {"runs": [{"run": "a-0001", "folder": copy, "from": {"branch": "main", "commit": None}, "to": "sia/a-0001", "files": {"count": 1, "whole": True, "list": [["M", "app.py"]]}, "problem": None}], "own": None}, "sia": NOTHING,
        })

    def test_nobody_waits_for_it_it_looks_at_one_project_after_the_other_and_not_again_before_the_rest_is_over(self):
        folders, two = self.folders(python=self.stand_in()), ["my-app", "sia"]
        over = [run(f"b-{k}", state="succeeded") for k in range(700)]
        live = live_of(run("a-0001"), *over[:500], older_runs=over[500:])
        self.assertEqual((folders.look(two, live), folders.look(two, live)), ({}, {}), "not looked at yet")
        self.until(self.calls)
        self.now = 1
        put(os.path.join(self.dir, "says"), {"runs": [], "own": {"folder": "/me/my-app"}})
        self.go_on(1)
        self.until(lambda: len(self.calls()) == 2)
        self.assertEqual({name: (heard.value["own"], heard.at) for name, heard in folders.look(two, live).items()}, {"my-app": ({"folder": "/me/my-app"}, 0)}, "the first one is there before the second is over")
        self.go_on(2)
        folders.wait()
        self.assertRegex("\n".join(self.calls()), r"^-I -B \S*tools/worktrees\.py /h my-app a-0001\n-I -B \S*tools/worktrees\.py /h sia$")
        self.assertEqual(list(folders.look(two, live)), two)
        self.now = 30.9
        folders.look(two, live)
        folders.wait()
        self.assertEqual(len(self.calls()), 2, "of 700 Runs that are over none is looked at, and it rests")
        self.go_on(3), self.go_on(4)
        self.now = 31
        self.assertEqual(list(self.seen(folders, live, ["sia"])), ["sia"], "a project that is gone is not told about")
        self.assertEqual(len(self.calls()), 3)

    def test_for_a_page_that_nobody_sees_it_looks_at_nothing_and_gives_what_it_saw(self):
        folders = self.folders(python=self.stand_in())
        self.go_on(1)
        self.assertEqual((folders.look(["my-app"], None, unseen=True), self.calls()), ({}, []))
        self.seen(folders)
        self.now = 900
        self.assertEqual(folders.look(["my-app"], None, unseen=True)["my-app"].value, NOTHING)
        folders.wait()
        self.assertEqual(len(self.calls()), 1)

    def test_once_something_was_done_with_a_folder_the_next_look_waits_for_nothing(self):
        folders = self.folders(python=self.stand_in())
        for n in range(1, 4):
            self.go_on(n)
        self.seen(folders), self.seen(folders)
        self.assertEqual(len(self.calls()), 1)
        folders.sooner()
        self.seen(folders), self.seen(folders)
        self.assertEqual(len(self.calls()), 2)

    def test_the_next_look_at_a_project_waits_in_proportion_to_what_the_last_one_took(self):
        folders = self.folders(python=self.stand_in())
        folders.look(["my-app"], None)
        self.until(self.calls)
        self.now = 10  # so long it took
        for n in range(1, 4):
            self.go_on(n)
        folders.wait()
        for now, calls in [(59, 1), (89, 2)]:
            self.now = now
            self.seen(folders)
            self.assertEqual(len(self.calls()), calls, now)

    def test_a_look_that_fails_says_why_and_is_tried_again_and_what_the_last_good_one_saw_stays(self):
        folders = self.folders(python=self.stand_in())
        for n in range(1, 4):
            self.go_on(n)
        self.assertEqual(self.seen(folders)["my-app"].value, NOTHING)
        put(os.path.join(self.dir, "fails"), "Traceback\nPermissionError: no\n")
        self.now = 100
        heard = self.seen(folders)["my-app"]
        self.assertEqual((heard.value, heard.at, heard.error), (NOTHING, 0, "PermissionError: no"))
        self.assertEqual(self.seen(self.folders(python="/nowhere/python3"))["my-app"].error, "the /nowhere/python3 program is not on this computer")
        self.now = 200
        self.seen(folders)
        self.assertEqual(len(self.calls()), 3)

    def test_a_look_that_never_ends_is_answered_in_time_does_not_start_again_while_it_is_there_and_leaves_the_project_free_once_it_is_gone(self):
        pids_in, well = os.path.join(self.temp(), "pids"), os.path.join(self.temp(), "well")
        python = self.program(f"""[ -e "{well}" ] && echo '{json.dumps(NOTHING)}' && exit\necho $$ >> "{pids_in}"\ntrap '' TERM\nsleep 60 & echo $! >> "{pids_in}"\nwhile :; do wait; done""")

        def lives(pid):
            try:
                os.kill(pid, 0)
                return True
            except ProcessLookupError:
                return False

        folders = self.folders(python=python, seconds=3, grace=0.3)  # long enough for a busy computer to start it
        began = time.monotonic()
        self.assertIn("took too long", self.seen(folders)["my-app"].error)
        self.assertLess(time.monotonic() - began, 10)
        with open(pids_in) as f:
            pids = [int(pid) for pid in f]
        self.assertEqual(len(pids), 2, "the look, and the program that it started")
        self.until(lambda: not any(map(lives, pids)), "both to be gone")
        put(well, "")
        self.now = 1_000_000
        self.assertEqual((self.seen(folders)["my-app"].value, folders.look(["my-app"], None)["my-app"].error), (NOTHING, None))

    def test_while_a_look_cannot_be_ended_there_is_no_second_beside_it(self):
        class Stuck:
            """A program that a disk holds, so not even the last word ends it."""
            here, begun = True, 0

            def start(self, *args, **how):
                self.begun += 1
                return self

            def read(self, seconds, grace):
                return Ended(-9, "", "", late=True)

            def is_gone(self):
                return not self.here

        held = Stuck()
        folders = Folders("/h", {}, held, now=lambda: self.now)
        for self.now in (0, 1_000):
            self.assertEqual(self.seen(folders)["my-app"].error, "the look at its folders took too long")
        self.assertEqual(held.begun, 1)
        held.here, self.now = False, 2_000
        self.seen(folders)
        self.assertEqual(held.begun, 2)

    def test_a_look_ends_with_the_server(self):
        folders = self.folders(python=self.program("exec sleep 60"))
        folders.look(["my-app"], None)
        self.until(lambda: self.held._programs)
        began = time.monotonic()
        self.held.end()
        folders.wait()
        self.assertLess(time.monotonic() - began, 5)
        self.assertIsNotNone(folders.look(["my-app"], None)["my-app"].error)
