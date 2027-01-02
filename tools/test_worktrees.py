"""Tests for tools/worktrees.py on small homes made here, as the Kernel makes them. No agent and no SIA is needed.
Run from the repo root: python3 -B -m unittest discover -s tools -p "test_*.py"   (-B leaves no __pycache__; `npm test` runs it too)
Standard library only."""
import importlib.util
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
import unittest
from pathlib import Path
from unittest import mock

SCRIPT = Path(__file__).resolve().parent / "worktrees.py"
sys.dont_write_bytecode = True
spec = importlib.util.spec_from_file_location("worktrees", SCRIPT)
worktrees = importlib.util.module_from_spec(spec)
spec.loader.exec_module(worktrees)

BASE = "3fa9c2e1" * 5


def put(folder, files):
    """Writes files: text, bytes, or a Path for a link that points there."""
    for name, content in files.items():
        path = Path(folder, name)
        path.parent.mkdir(parents=True, exist_ok=True)
        if isinstance(content, Path):
            path.unlink(missing_ok=True)
            path.symlink_to(content)
        else:
            path.write_bytes(content if isinstance(content, bytes) else content.encode())


class Case(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp(prefix="sia-worktrees-test-")).resolve()
        self.addCleanup(shutil.rmtree, self.tmp, ignore_errors=True)
        self.home = self.tmp / "sia home"
        self.ran = self.tmp / "ran"  # a planted program leaves this file
        self.home.mkdir()
        env = {**{k: v for k, v in os.environ.items() if not k.startswith("GIT_")}, "HOME": str(self.tmp / "person")}
        patched = mock.patch.dict(os.environ, env, clear=True)
        patched.start()
        self.addCleanup(patched.stop)

    def program(self, name="planted"):
        """A program that leaves a mark when anything starts it."""
        path = self.tmp / name
        path.write_text(f"#!/bin/sh\ntouch '{self.ran}'\ncat\n")
        path.chmod(0o755)
        return path

    def scratch(self):
        """An empty place for the script's temporary folder."""
        path = self.tmp / "scratch"
        path.mkdir(exist_ok=True)
        return path

    def command(self, first, *runs):
        """The command as a program of its own, after the statements `first`, which can put something else in a place of it."""
        code = f"import importlib.util, os, signal, sys, tempfile, time\nspec = importlib.util.spec_from_file_location('w', {str(SCRIPT)!r})\nw = importlib.util.module_from_spec(spec)\nspec.loader.exec_module(w)\n{first}\nw.main(['', {str(self.home)!r}, 'my-app', *{runs!r}])"
        p = subprocess.Popen([sys.executable, "-B", "-c", code], stdout=subprocess.PIPE, text=True, env={**os.environ, "TMPDIR": str(self.scratch())})
        self.addCleanup(p.stdout.close)
        self.addCleanup(p.wait)
        self.addCleanup(p.kill)
        return p

    def look(self, *runs, project="my-app"):
        return worktrees.look(str(self.home), project, runs)


class SiasCopies(Case):
    def run_at(self, run, files, project="my-app", folder=None, commit=BASE):
        """A Run whose copy the Kernel has just made: the record, the files, the baseline, then the copy's own .git. Returns the copy."""
        name = folder or run
        copy, baseline = self.home / "work" / name / "impl", self.home / "kernel/state/baselines" / name
        copy.mkdir(parents=True)
        put(copy, files)
        baseline.parent.mkdir(parents=True, exist_ok=True)
        shutil.copytree(copy, baseline, symlinks=True)
        # What a test writes from here on is later than the baseline. The times of files on Linux move on only every few milliseconds, and no Run is as fast
        clock = self.tmp / "clock"
        clock.touch()
        while clock.stat().st_ctime_ns <= baseline.stat().st_ctime_ns:
            time.sleep(0.001)
            clock.touch()
        put(copy, {".git/HEAD": "ref: refs/heads/main\n", ".sia/note": "x"})
        record = {"id": run, "status": "running", "workspace": str(copy.parent), "base_version": 12}
        if project != "sia":
            record.update(kind="project", project={"name": project, "repo": "me/my-app", "branch": "main", "base_commit": commit, "checked_out": True})
        put(self.home, {f"kernel/state/attempts/{run}.json": json.dumps(record)})
        return copy

    def files(self, run="a-0001", **kw):
        told = self.look(run, **kw)["runs"][0]
        self.assertIsNone(told["problem"])
        return told["files"]

    def test_what_changed_is_told_with_where_it_started(self):
        copy = self.run_at("a-0001", {"README.md": "one", "src/a.py": "a = 1\n", "src/b.py": "b", "old/x": "x", "old/deep/y": "y", "run.sh": "#!/bin/sh\n", "now-a-folder": "f", "folder/in": "i", "link": Path("README.md"), "same": "same"})
        self.assertEqual(self.files(), {"count": 0, "whole": True, "list": []}, "nothing was written yet")
        put(copy, {"src/a.py": "a = 2\n", "new/deep/file.py": "n", "link": Path("src/a.py")})
        shutil.rmtree(copy / "old")
        shutil.rmtree(copy / "folder")
        (copy / "now-a-folder").unlink()
        put(copy, {"folder": "a file now", "now-a-folder/in": "i"})
        (copy / "run.sh").chmod(0o755)
        told = self.look("a-0001")
        self.assertIsNone(told["own"])
        self.assertEqual(told["runs"], [{"run": "a-0001", "folder": str(copy), "from": {"branch": "main", "commit": BASE}, "to": "sia/a-0001", "problem": None, "files": {"count": 10, "whole": True, "list": [
            ["A", "folder"], ["D", "folder/in"], ["M", "link"], ["A", "new/deep/file.py"], ["D", "now-a-folder"], ["A", "now-a-folder/in"], ["D", "old/deep/y"], ["D", "old/x"], ["M", "run.sh"], ["M", "src/a.py"]]}}])

    def test_a_change_that_hides_behind_the_same_size_and_time_is_found(self):
        copy = self.run_at("a-0001", {"a.py": "a = 1\n", "touched": "t"})
        was = (copy / "a.py").stat()
        put(copy, {"a.py": "a = 2\n"})
        os.utime(copy / "a.py", ns=(was.st_atime_ns, was.st_mtime_ns))
        os.utime(copy / "touched")
        self.assertEqual(self.files()["list"], [["M", "a.py"]])

    def test_new_files_that_the_projects_gitignore_leaves_out_do_not_count(self):
        copy = self.run_at("a-0001", {".gitignore": "node_modules/\n*.log\n!keep.log\n", "kept/tracked.log": "t", "sub/.gitignore": "/only-here\n"})
        put(copy, {"node_modules/lib/index.js": "x", "a.log": "x", "keep.log": "x", ":(top)odd": "x", "sub/only-here": "x", "only-here": "x", "kept/tracked.log": "changed", "logs/b.log": "x", "fresh/.gitignore": "*\n", "fresh/x": "x", "file/node_modules": "a file, and the rule is for folders"})
        self.assertEqual([p for _, p in self.files()["list"]], [":(top)odd", "file/node_modules", "keep.log", "kept/tracked.log", "only-here"])

    def test_a_folder_that_is_left_out_is_not_looked_into(self):
        copy = self.run_at("a-0001", {".gitignore": "node_modules\n", "a": "a"})
        put(copy, {f"node_modules/{i}/x": "x" for i in range(60)})
        with mock.patch.object(worktrees, "ENTRIES", 30):
            self.assertEqual(self.files(), {"count": 0, "whole": True, "list": []})

    def test_nothing_an_agent_plants_is_started_or_followed(self):
        outside = self.tmp / "outside"
        put(outside, {"secret-name": "s", "deep/other-secret": "s"})
        planted = self.program()
        copy = self.run_at("a-0001", {"src/a.py": "a", "lib/b.py": "b", "c.txt": "c"})
        put(copy, {
            ".git/config": f"[core]\n\tfsmonitor = {planted}\n\thooksPath = {self.tmp}\n\tworktree = {outside}\n[filter \"x\"]\n\tclean = {planted}\n\tprocess = {planted}\n\trequired = true\n[include]\n\tpath = {outside}/config\n[alias]\n\tcheck-ignore = !{planted}\n",
            ".gitattributes": "* filter=x diff=x\n", ".gitignore": "ignored\n", "c.txt": "C"})
        for name in ("post-index-change", "fsmonitor-watchman"):
            shutil.copy(planted, self.tmp / name)
        shutil.rmtree(copy / "lib")
        (copy / "lib").symlink_to(outside)
        (copy / "up").symlink_to("../../../..")
        os.mkfifo(copy / "pipe")
        self.assertEqual(self.files()["list"], [["A", ".gitattributes"], ["A", ".gitignore"], ["M", "c.txt"], ["A", "lib"], ["D", "lib/b.py"], ["A", "up"]])
        self.assertFalse(self.ran.exists(), "a planted program ran")

    def test_a_copy_that_became_a_link_is_not_read(self):
        copy = self.run_at("a-0001", {"a": "a"})
        other = self.tmp / "elsewhere"
        shutil.move(copy, other)
        put(other, {"secret-name": "s"})
        copy.symlink_to(other)
        told = self.look("a-0001")["runs"][0]
        self.assertEqual([told["files"], told["problem"]], [None, "This folder is no longer there."])
        copy.unlink()
        shutil.move(copy.parent, self.tmp / "run")
        shutil.move(other, self.tmp / "run/impl")
        (self.home / "work/a-0001").symlink_to(self.tmp / "run")
        self.assertIsNone(self.look("a-0001")["runs"][0]["files"])

    def test_a_pipe_in_the_place_of_a_file_does_not_hold_the_look_up(self):
        copy = self.run_at("a-0001", {"a": "a", ".gitignore": "x\n"})
        for name in ("a", ".gitignore"):
            (copy / name).unlink()
            os.mkfifo(copy / name)
        self.assertEqual(self.files()["list"], [["D", ".gitignore"], ["D", "a"]])

    def test_past_a_limit_the_count_is_not_called_whole(self):
        copy = self.run_at("a-0001", {"a": "a", "d/x": "x"})
        put(copy, {f"d/{i:03}": "n" for i in range(250)})
        self.assertEqual([self.files()["count"], self.files()["whole"], len(self.files()["list"])], [250, True, worktrees.NAMES])
        put(copy, {"a": "changed", "e/f/g": "deep"})
        for limit in ({"ENTRIES": 20}, {"DEPTH": 1}):
            with mock.patch.multiple(worktrees, **limit):
                files = self.files()
                self.assertEqual([files["whole"], ["M", "a"] in files["list"]], [False, True], limit)
        put(copy, {"a": "b"})
        with mock.patch.object(worktrees, "BYTES", 0):
            self.assertFalse(self.files()["whole"])
        with mock.patch.object(worktrees, "BYTES", 500):
            self.assertFalse(self.files()["whole"], "250 paths are longer together")
        with mock.patch.object(worktrees, "LOOK_SECONDS", -1):
            self.assertEqual(self.look("a-0001")["runs"][0]["problem"], "There was no time left to compare its files.")

    def test_all_gitignore_files_together_have_a_limit(self):
        one = "x" * 9 + "\n"
        copy = self.run_at("a-0001", {"a": "a", ".gitignore": one * 10})
        for i in range(400):
            (copy / f"d{i:03}").mkdir()
            os.link(copy / ".gitignore", copy / f"d{i:03}/.gitignore")  # the text is on the disk once, and would be written 400 times
        written, compare = [], worktrees.compare_copy

        def measured(home, name, skip, tmp, end):
            files = compare(home, name, skip, tmp, end)
            written.append(sum(p.stat().st_size for p in Path(tmp).rglob(".gitignore")))
            return files

        with mock.patch.object(worktrees, "compare_copy", measured):
            self.assertEqual([self.files()["whole"], written], [True, [401 * 100]])
            for limit in ({"RULES": 1000}, {"PLACES": 20}):
                with mock.patch.multiple(worktrees, **limit):
                    self.assertFalse(self.files()["whole"], limit)
                self.assertLessEqual(written[-1], 1000, limit)
        self.assertLessEqual(worktrees.RULES, 1 << 20)

    def test_what_cannot_be_read_is_not_told_as_deleted(self):
        if os.geteuid() == 0:
            self.skipTest("root reads everything")
        copy = self.run_at("a-0001", {"shut/a": "a", "b": "b", "c": "c"})
        put(copy, {"b": "B"})
        (copy / "b").chmod(0)
        (copy / "shut").chmod(0)
        self.addCleanup((copy / "shut").chmod, 0o700)
        put(copy, {"c": "C"})
        self.assertEqual(self.files(), {"count": 1, "whole": False, "list": [["M", "c"]]})

    def test_a_copy_that_is_being_made_or_is_gone_is_not_told_as_unchanged(self):
        copy = self.run_at("a-0001", {"a": "a"})
        shutil.rmtree(copy / ".git")
        said = lambda: [self.look("a-0001")["runs"][0][k] for k in ("files", "problem")]
        self.assertEqual(said(), [None, "SIA has not finished making this folder."])
        with mock.patch.object(worktrees, "FRESH_SECONDS", 0):
            self.assertEqual(said()[1], None, "an agent may remove its .git")
        shutil.move(self.home / "kernel/state/baselines/a-0001", self.tmp / "kept")
        self.assertEqual(said(), [None, "SIA has not finished making this folder."])
        shutil.move(self.tmp / "kept", self.home / "kernel/state/baselines/a-0001")
        shutil.rmtree(copy)
        self.assertEqual(said(), [None, "This folder is no longer there."])

    def test_only_a_folder_that_the_runs_own_record_names_is_looked_at(self):
        self.run_at("a-0001", {"a": "a"})
        self.run_at("a-0002", {"a": "a"}, project="other")
        self.run_at("a-0003", {"a": "a"})
        record = self.home / "kernel/state/attempts/a-0003.json"
        record.write_text(record.read_text().replace("work/a-0003", "work/a-0001"))
        told = self.look("a-0002", "a-0003")["runs"]
        self.assertEqual([(r["folder"], r["files"], r["problem"]) for r in told], [(None, None, "Its record does not name a folder of this project.")] * 2)

    def test_a_record_that_cannot_be_read_is_not_told_as_one_that_says_nothing(self):
        for half in ("", '{"id": "a-0001", "proj', "[]"):
            put(self.home, {"kernel/state/attempts/a-0001.json": half})
            told = self.look("a-0001", "a-0004")["runs"]
            self.assertEqual([(r["folder"], r["from"], r["files"], r["problem"]) for r in told], [(None, None, None, "SIA's record of it could not be read."), (None, None, None, "SIA has no record of it.")], half)

    def test_where_a_run_starts_is_not_told_before_the_project_is_in_its_folder(self):
        self.run_at("a-0001", {"a": "a"})
        record = self.home / "kernel/state/attempts/a-0001.json"
        project = {"name": "my-app", "repo": "me/my-app", "branch": "main"}  # as project_flow.prepare writes it
        for said, start in ((project, None), ({**project, "base_commit": None}, None), ({**project, "base_commit": "?", "checked_out": True}, None),
                            ({**project, "base_commit": None, "checked_out": True}, {"branch": "main", "commit": None}), ({**project, "base_commit": BASE}, {"branch": "main", "commit": BASE})):
            record.write_text(json.dumps({"workspace": str(self.home / "work/a-0001"), "project": said}))
            self.assertEqual(self.look("a-0001")["runs"][0]["from"], start, said)

    def test_the_branch_that_the_work_gets_on_github(self):
        self.run_at("a-0001", {"a": "a"})
        record, config = self.home / "kernel/state/attempts/a-0001.json", self.home / "kernel/config.json"
        before = config.read_text() if config.exists() else None
        project, own, core = ({"project": {"name": "my-app", "repo": repo, "branch": "main"}} for repo in ("me/my-app", "local/my-app", None))
        for says, settings, name in (
                (project, {}, "sia/a-0001"), (own, {}, None), (core, {}, None), ({"project": {"name": "my-app"}}, {}, None),
                ({}, {"github": {"kind": "gh"}}, "sia/a-0001"), ({}, {"github": {"kind": "gh", "publish": {"prefix": "factory/"}}}, "factory/a-0001"),
                ({}, {"github": {"kind": "gh", "publish": False}}, None), ({}, {"github": {"kind": "gh", "publish": {"prefix": 3}}}, None), ({}, {}, None),
                ({}, {"github": {"kind": "gh", "publish": {"prefix": "my sia/"}}}, None), ({}, {"github": {"kind": "gh", "publish": {"branch": "main"}}}, None),
                ({}, {"github": {"kind": "gh", "publish": {"branch": "sia/live"}}}, None), ({"kernel_line": {"checked": None}}, {"github": {"kind": "gh", "publish": {"prefix": "my sia/"}}}, None), ({}, {"github": {"kind": "local"}}, None), ({}, None, None),
                ({"kernel_line": {"checked": None}}, {"github": {"kind": "gh"}}, "kernel/a-0001"), ({"kernel_line": {"checked": None}}, {"github": {"kind": "gh", "publish": False}}, None),
                ({"kernel_line": {"checked": None}}, {"github": {"kind": "gh"}, "kernel_line": {"publish": False}}, None)):
            record.write_text(json.dumps({"workspace": str(self.home / "work/a-0001"), **says}))
            config.write_text("{" if settings is None else json.dumps(settings))
            self.assertEqual(self.look("a-0001", project="my-app" if says.get("project") else "sia")["runs"][0]["to"], name, (says, settings))
        config.unlink() if before is None else config.write_text(before)

    def test_the_folder_where_a_change_is_merged_again(self):
        self.run_at("a-0001", {"a": "a"})
        copy = self.run_at("a-0001", {"a": "a", "b": "b"}, folder="a-0001-merge2", commit=None)
        put(copy, {"b": "B"})
        told = self.look("a-0001")["runs"][0]
        self.assertEqual([told["folder"], told["from"], told["files"]["list"]], [str(copy), {"branch": "main", "commit": None}, [["M", "b"]]])

    def test_sias_own_runs_start_from_a_version_and_leave_its_caches_out(self):
        copy = self.run_at("a-0009", {".gitignore": "docs\n", "sia/a.py": "a"}, project="sia")
        put(copy, {"sia/__pycache__/a.pyc": "x", "sia/b.pyc": "x", ".DS_Store": "x", "sia/new.py": "n"})
        told = self.look("a-0009", project="sia")["runs"][0]
        self.assertEqual([told["from"], told["files"]["list"]], [{"version": 12}, [["A", "sia/new.py"]]])

    def test_names_are_told_as_text(self):
        copy = self.run_at("a-0001", {"a": "a"})
        put(copy, {"<img src=x>": "x", "two\nlines": "x", "right\u202eleft": "x", "字": "x", "/".join(["n" * 200] * 4): "x"})
        names = [n for _, n in self.files()["list"]]
        self.assertEqual(names[0], "<img src=x>")
        self.assertIn("two\\nlines", names)
        self.assertIn("right\\u202eleft", names)
        self.assertIn("字", names)
        self.assertEqual([len(n) for n in names if "…" in n], [worktrees.NAME_LENGTH])

    def test_the_command_prints_one_answer_and_refuses_other_words(self):
        self.run_at("a-0001", {"a": "a"})
        ask = lambda *args: subprocess.run([sys.executable, "-I", "-B", str(SCRIPT), str(self.home), *args], capture_output=True, text=True, env={**os.environ, "TMPDIR": str(self.scratch())})
        self.assertEqual(json.loads(ask("my-app", "a-0001").stdout)["runs"][0]["files"], {"count": 0, "whole": True, "list": []})
        self.assertEqual(json.loads(ask("my-app").stdout), {"runs": [], "own": None})
        self.assertEqual(list(self.scratch().iterdir()), [])
        for args in ([], ["../my-app"], ["my-app", "../a-0001"], ["my-app", "--help"]):
            self.assertEqual([ask(*args).returncode, ask(*args).stdout], [2, ""], args)


class TheEnd(Case):
    def test_told_to_end_it_leaves_nothing_even_while_it_cleans_up(self):
        first = """
def look(*_):
    with tempfile.TemporaryDirectory() as tmp:
        for i in range(5): os.mkdir(f"{tmp}/{i}")
    return {}
real = os.rmdir
def rmdir(*args, **kw):
    os.rmdir = real
    os.kill(os.getpid(), signal.SIGTERM)
    real(*args, **kw)
w.look, os.rmdir = look, rmdir"""
        self.assertEqual(self.command(first).wait(10), 1)
        self.assertEqual(list(self.scratch().iterdir()), [])

    def test_told_to_end_it_does_not_wait_for_a_disk_that_does_not_answer(self):
        p = self.command("w.look_at_own = lambda *_: (print('there', flush=True), time.sleep(60))")
        self.assertEqual(p.stdout.readline(), "there\n")
        p.terminate()
        self.assertEqual(p.wait(10), 1)
        self.assertEqual(list(self.scratch().iterdir()), [])

    def test_a_disk_that_does_not_answer_does_not_hold_back_the_rest(self):
        p = self.command("w.OWN_SECONDS = -0.8\nw.look_at_own = lambda *_: time.sleep(60)", "a-0001")
        self.assertEqual(p.wait(10), 0)
        told = json.loads(p.stdout.read())
        self.assertEqual([[r["run"] for r in told["runs"]], told["own"]], [["a-0001"], {"folder": None, "branch": None, "problem": "It did not answer in time.", "gone": False, "trees": [], "more": 0}])


class ThePersonsFolder(Case):
    def git(self, folder, *args):
        # without its upkeep in the background, which can take a lock away while a test copies the folder
        env = {**os.environ, "GIT_CONFIG_GLOBAL": "/dev/null", "GIT_CONFIG_NOSYSTEM": "1", "GIT_AUTHOR_NAME": "P", "GIT_AUTHOR_EMAIL": "p@example.com", "GIT_COMMITTER_NAME": "P", "GIT_COMMITTER_EMAIL": "p@example.com"}
        return subprocess.run(["git", "-c", "maintenance.auto=false", "-C", str(folder), *args], check=True, capture_output=True, text=True, env=env).stdout

    def project_from(self, folder, project="my-app"):
        """The project's registration in the Kernel config, which says where the person's folder is."""
        put(self.home, {"kernel/config.json": json.dumps({"projects": {project: {"repo": "someone/my-app", **({"folder": str(folder)} if folder else {})}}})})

    def commit(self, folder, message, at):
        os.environ.update(GIT_AUTHOR_DATE=at, GIT_COMMITTER_DATE=at)
        put(Path(folder), {f"notes/{re.sub('[^a-z]', '-', message.lower())}": f"{message}\n"})  # a commit without a change is in every branch already
        self.git(folder, "add", "-A")
        self.git(folder, "commit", "-q", "-m", message)

    def setUp(self):
        super().setUp()
        self.mine = self.tmp / "my app"
        put(self.mine, {"a.py": "a = 1\n", ".gitignore": "*.log\n"})
        self.git(self.mine, "init", "-q", "-b", "main")
        self.commit(self.mine, "Start", "2026-12-20T10:00:00+08:00")

    def tree(self, name, *args, message=None, at="2026-12-21T10:00:00+08:00"):
        path = self.tmp / name
        self.git(self.mine, "worktree", "add", "-q", str(path), *args)
        if message:
            self.commit(path, message, at)
        return path

    def test_its_worktrees_with_what_is_not_committed(self):
        self.project_from(self.mine)
        put(self.mine, {"a.py": "a = 2\n", "new.py": "n", "x.log": "ignored"})
        old = self.tree("old", "-b", "old-idea", message="Older")
        new = self.tree("new", "-b", "feat/<b>", message="Say <b>hi</b>", at="2026-12-22T10:00:00+08:00")
        apart = self.tree("apart", "--detach", at="")
        gone = self.tree("gone", "-b", "gone")
        put(new, {"one": "1", "two/three": "3", "two/four": "4"})
        shutil.rmtree(gone)
        own = self.look()["own"]
        self.assertEqual([own["folder"], own["problem"], own["more"]], [str(self.mine), None, 0])
        head = self.git(self.mine, "rev-parse", "HEAD").strip()
        self.assertEqual(own["trees"][0], {"folder": str(self.mine), "branch": "main", "commit": head, "subject": "Start", "at": "2026-12-20T10:00:00+08:00", "ahead": 0, "unsaved": 2, "gone": False})
        self.assertEqual([(t["folder"], t["branch"], t["subject"], t["unsaved"], t["gone"]) for t in own["trees"][1:3]], [
            (str(new), "feat/<b>", "Say <b>hi</b>", 2, False),
            (str(old), "old-idea", "Older", 0, False)])
        rest = {t["folder"]: (t["branch"], t["unsaved"], t["gone"]) for t in own["trees"][3:]}
        self.assertEqual(rest, {str(apart): (None, 0, False), str(gone): ("gone", None, True)})
        with mock.patch.object(worktrees, "OWN_TREES", 2):
            own = self.look()["own"]
            self.assertEqual([len(own["trees"]), own["more"]], [2, 3])

    def test_how_many_commits_the_projects_own_branch_does_not_have(self):
        new = self.tree("new", "-b", "new", message="One")
        self.commit(new, "Two", "2026-12-22T10:00:00+08:00")
        self.tree("old", "-b", "old", message="In main by now")
        self.git(self.mine, "merge", "-q", "--ff-only", "old")
        self.tree("apart", "--detach", "new")
        self.project_from(self.mine)
        ahead = lambda: [(own := self.look()["own"])["branch"], {Path(t["folder"]).name: t["ahead"] for t in own["trees"]}]
        self.assertEqual(ahead(), ["main", {"my app": 0, "new": 2, "old": 0, "apart": 2}])
        self.git(self.mine, "update-ref", "refs/remotes/origin/main", "new~1")  # as it was fetched from GitHub, where one of them went in
        self.assertEqual(ahead()[1], {"my app": 0, "new": 1, "old": 0, "apart": 1})

    def test_a_commit_that_went_in_under_another_name_is_in(self):
        new = self.tree("new", "-b", "new", message="One")
        self.commit(new, "Two", "2026-12-22T10:00:00+08:00")
        self.commit(self.mine, "Something else", "2026-12-21T10:00:00+08:00")
        self.project_from(self.mine)
        ahead = lambda: {Path(t["folder"]).name: t["ahead"] for t in self.look()["own"]["trees"]}["new"]
        self.assertEqual(ahead(), 2)
        self.git(self.mine, "cherry-pick", "new")
        self.assertEqual(ahead(), 1, "a rebase gives each commit a new name")
        blob = self.git(self.mine, "rev-parse", "new:notes/two").strip()
        (self.mine / ".git" / "objects" / blob[:2] / blob[2:]).unlink()
        self.assertEqual(ahead(), 2, "without the files it goes by the names")

    def test_in_a_clone_without_the_older_commits_only_what_is_in_is_known(self):
        self.git(self.mine, "branch", "old")
        for day in (20, 21):
            self.commit(self.mine, f"Of day {day}", f"2026-12-{day}T10:00:00+08:00")
        self.git(self.mine, "branch", "same")
        cut = self.tmp / "cut"
        self.git(self.tmp, "clone", "-q", "--depth", "1", "--no-single-branch", f"file://{self.mine}", str(cut))
        for name in ("old", "same"):
            self.git(cut, "worktree", "add", "-q", str(self.tmp / f"cut-{name}"), name)
        self.project_from(cut)
        self.assertEqual({Path(t["folder"]).name: t["ahead"] for t in self.look()["own"]["trees"]}, {"cut": 0, "cut-same": 0, "cut-old": None}, "the old one is in main, and nothing here says so")

    def test_the_projects_own_branch_is_the_one_that_it_was_connected_with(self):
        self.git(self.mine, "branch", "next")
        self.commit(self.mine, "Only in main", "2026-12-21T10:00:00+08:00")
        for branch, ahead in {"next": 1, "main": 0, "nowhere": None}.items():
            put(self.home, {"kernel/config.json": json.dumps({"projects": {"my-app": {"repo": "someone/my-app", "branch": branch, "folder": str(self.mine)}}})})
            own = self.look()["own"]
            self.assertEqual([own["branch"], own["trees"][0]["ahead"]], [branch, ahead])

    def test_sia_itself_goes_by_the_main_branch_of_the_place_it_came_from(self):
        clone = self.tmp / "sia"
        self.git(self.tmp, "clone", "-q", str(self.mine), str(clone))
        put(self.home, {"kernel/kernels/current.json": json.dumps({"repo": str(clone)})})
        self.git(clone, "checkout", "-q", "--detach")
        self.commit(clone, "Not there yet", "2026-12-21T10:00:00+08:00")
        own = self.look(project="sia")["own"]
        self.assertEqual([own["branch"], own["trees"][0]["branch"], own["trees"][0]["ahead"]], ["main", None, 1])
        self.git(clone, "remote", "set-head", "origin", "--delete")
        own = self.look(project="sia")["own"]
        self.assertEqual([own["branch"], own["trees"][0]["ahead"]], [None, None], "nothing here says which branch that is")

    def test_the_folder_that_was_connected_comes_first_when_it_is_a_worktree_itself(self):
        side = self.tree("side", "-b", "side")
        self.project_from(side)
        self.assertEqual([t["branch"] for t in self.look()["own"]["trees"]], ["side", "main"])

    def test_nothing_is_written_there_and_no_program_of_it_runs(self):
        self.project_from(self.mine)
        side = self.tree("side", "-b", "side")
        planted = self.program()
        for name in ("post-index-change", "pre-commit", "fsmonitor-watchman"):
            put(self.mine, {f".git/hooks/{name}": planted.read_text()})
            (self.mine / ".git/hooks" / name).chmod(0o755)
        for key, value in {"core.fsmonitor": planted, "filter.x.clean": planted, "filter.x.process": planted, "filter.x.required": "true", "filter.a.b.clean": planted, "log.showSignature": "true", "gpg.program": planted, "diff.external": planted, "core.pager": planted}.items():
            self.git(self.mine, "config", key, str(value))
        for folder in (self.mine, side):
            put(folder, {".gitattributes": "* filter=x\n*.md filter=a.b\n"})
            os.utime(folder / "a.py")  # its time in the index is old now, so git reads it, and would write the index
        everything = lambda: {str(p): (p.lstat().st_mtime_ns, p.lstat().st_ctime_ns, p.lstat().st_size) for folder in (self.mine, side) for p in [folder, *folder.rglob("*")]}
        before = everything()
        self.assertEqual([t["unsaved"] for t in self.look()["own"]["trees"]], [1, 1])
        self.assertEqual(everything(), before)
        self.assertFalse(self.ran.exists(), "a program that the repository names ran")
        self.git(self.mine, "config", "filter.a=b.clean", str(planted))
        self.assertEqual([t["unsaved"] for t in self.look()["own"]["trees"]], [None, None], "a filter that cannot be switched off")
        self.assertFalse(self.ran.exists())

    def test_a_file_that_a_filter_makes_different_is_not_told_as_changed(self):
        """As with Git LFS: what is in the folder is not what is in the commit, and only the filter knows whether that is all."""
        self.git(self.mine, "config", "filter.big.clean", "tr A-Z a-z")
        self.git(self.mine, "config", "filter.big.smudge", "tr a-z A-Z")
        put(self.mine, {".gitattributes": "*.big filter=big\n*.odd filter=nobody\n", "a.big": "one\n", "b.big": "two\n", "c.odd": "c"})
        self.commit(self.mine, "Big files", "2026-12-20T11:00:00+08:00")
        self.project_from(self.mine)
        side = self.tree("side", "-b", "side")
        self.assertEqual((side / "a.big").read_text(), "ONE\n")
        unsaved = lambda: {t["branch"]: t["unsaved"] for t in self.look()["own"]["trees"]}["side"]
        for name in ("a.big", "b.big"):
            os.utime(side / name, (1.7e9, 1.7e9))  # the index has another time, so the content decides
        self.assertIsNone(unsaved())
        self.assertEqual(self.git(side, "status", "--porcelain"), "")  # git notes the time, so the content does not have to be read any more
        self.assertEqual(unsaved(), 0)
        put(side, {"a.py": "a = 2\n", "c.odd": "C", "new.big": "n"})
        self.assertEqual(unsaved(), 3, "files without a filter, one whose filter is not on this computer, and a new one are sure")

    def test_a_worktree_cannot_send_git_to_another_repository(self):
        self.project_from(self.mine)
        side = self.tree("side", "-b", "side")
        hostile = self.tmp / "hostile"
        hostile.mkdir()
        self.git(hostile, "init", "-q")
        self.git(hostile, "config", "core.fsmonitor", str(self.program()))
        self.git(hostile, "config", "core.worktree", str(self.tmp))
        (side / ".git").write_text(f"gitdir: {hostile}/.git\n")
        put(side, {"new": "n"})
        self.assertEqual([(t["branch"], t["unsaved"]) for t in self.look()["own"]["trees"]], [("main", 0), ("side", 1)])
        self.assertFalse(self.ran.exists())

    def test_git_does_not_go_by_a_repository_that_agents_write(self):
        """A person gets there by a slip: the page has a button that copies the folder of a Run."""
        for home, folder in ((self.home, "work/a-0001/impl"), (self.home, "run/a-0001/001/tmp/x"), (self.home, "commands/7/x"), (self.home, "mcode-login/x"), (self.tmp / "other home", "work/a-0001/impl")):
            put(home, {"kernel/config.json": "{}"})
            shutil.copytree(self.mine, home / folder)
        impl, link, away = self.home / "work/a-0001/impl", self.tmp / "link", self.tmp / "away"
        (impl / "src").mkdir()
        link.symlink_to(impl)
        self.git(impl, "worktree", "add", "-q", str(away))
        theirs = [impl, impl / "src", link, self.home / "run/a-0001/001/tmp/x", self.home / "commands/7/x", self.home / "mcode-login/x", self.tmp / "other home/work/a-0001/impl"]
        if (self.home / "WORK").exists():
            theirs.append(self.home / "WORK/a-0001/IMPL")
        said = {folder: ("It is where SIA works, not a folder of your own.", []) for folder in theirs}
        said[away] = ("Its repository is where SIA works, not one of your own.", [["-C", str(away), "rev-parse", "--git-common-dir"]])  # git starts nothing for this answer
        run_git = worktrees.run_git
        for folder, (problem, only) in said.items():
            asked = []
            with self.subTest(folder=folder), mock.patch.object(worktrees, "run_git", lambda args, *rest: asked.append(args) or run_git(args, *rest)):
                self.project_from(folder)
                self.assertEqual(self.look()["own"], {"folder": str(folder), "branch": None, "problem": problem, "gone": False, "trees": [], "more": 0})
                self.assertEqual(asked, only)

    def test_a_folder_that_only_looks_like_the_agents_is_the_persons(self):
        """One that they keep in the home beside SIA's own folders, and a worktree inside a project with a file of the same name."""
        kept = self.home / "my app"
        shutil.copytree(self.mine, kept)
        put(self.mine, {"kernel/config.json": "{}"})
        self.commit(self.mine, "Settings", "2026-12-21T10:00:00+08:00")
        self.tree("my app/.worktrees/idea", "-b", "idea")
        put(self.mine, {".gitignore": "*.log\n.worktrees\n"})
        for folder, trees in ((kept, [("main", 0)]), (self.mine, [("main", 1), ("idea", 0)])):
            self.project_from(folder)
            self.assertEqual([(t["branch"], t["unsaved"]) for t in self.look()["own"]["trees"]], trees)

    def test_a_worktree_of_theirs_where_agents_write_is_listed_and_not_looked_at(self):
        self.project_from(self.mine)
        put(self.tree("sia home/work/a-0002/impl", "-b", "inside"), {"new": "n"})
        self.assertEqual([(t["branch"], t["unsaved"], t["gone"]) for t in self.look()["own"]["trees"]], [("main", 0, False), ("inside", None, False)])

    def test_a_home_that_does_not_record_the_folder_says_nothing_about_it(self):
        self.assertIsNone(self.look()["own"], "no such project")
        self.project_from(None)
        self.assertIsNone(self.look()["own"], "nobody told SIA the folder")
        for odd in ({"projects": []}, {"projects": {"my-app": "x"}}, {"projects": {"my-app": {"folder": 7}}}, {"projects": {"my-app": {"folder": "src"}}}):
            put(self.home, {"kernel/config.json": json.dumps(odd)})
            self.assertIsNone(self.look()["own"], odd)

    def test_a_record_of_the_folder_that_cannot_be_read_is_not_told_as_none(self):
        unread = {"folder": None, "branch": None, "problem": "SIA's record of it could not be read.", "gone": False, "trees": [], "more": 0}
        for half in ("", '{"projects": {"my-app": {"folder": "/'):
            put(self.home, {"kernel/config.json": half})
            self.assertEqual(self.look()["own"], unread, half)
        put(self.home, {"kernel/kernels/current.json": '{"repo": "/'})
        self.assertEqual(self.look(project="sia")["own"], unread)
        self.project_from(self.mine)
        self.assertIsNone(self.look(project="other")["own"])

    def test_a_folder_whose_repository_is_elsewhere(self):
        """The .git of a submodule, and of a repository made with --separate-git-dir, is a file."""
        whole = self.tmp / "whole"
        whole.mkdir()
        self.git(whole, "init", "-q")
        self.git(whole, "-c", "protocol.file.allow=always", "submodule", "--quiet", "add", str(self.mine), "part")
        apart = self.tmp / "apart"
        apart.mkdir()
        self.git(apart, "init", "-q", f"--separate-git-dir={self.tmp}/apart.git")
        self.commit(apart, "Start", "2026-12-20T10:00:00+08:00")
        for name, folder in {"part": whole / "part", "apart": apart}.items():
            put(folder, {"new": "n"})
            self.project_from(folder, name)
            own = self.look(project=name)["own"]
            self.assertEqual([[(t["folder"], t["unsaved"]) for t in own["trees"]], own["more"], own["problem"]], [[(str(folder), 1)], 0, None])
        side = self.tmp / "apart-side"
        self.git(apart, "worktree", "add", "-q", str(side))
        self.assertEqual([t["folder"] for t in self.look(project="apart")["own"]["trees"]], [str(apart), str(side)])
        self.project_from(side, "side")
        own = self.look(project="side")["own"]
        self.assertEqual([[(t["folder"], t["unsaved"]) for t in own["trees"]], own["more"]], [[(str(side), 0)], 1], "nothing on the disk says where the other one is")

    def test_the_newest_commit_is_first_wherever_it_was_made(self):
        self.project_from(self.mine)
        self.tree("early", "-b", "early", message="Early", at="2026-12-21T09:00:00+08:00")  # 01:00 in London
        self.tree("late", "-b", "late", message="Late", at="2026-12-21T03:00:00+00:00")
        self.assertEqual([t["branch"] for t in self.look()["own"]["trees"]], ["main", "late", "early"])

    def test_a_folder_that_is_gone_or_is_no_repository_any_more(self):
        self.project_from(self.mine)
        shutil.rmtree(self.mine / ".git")
        own = self.look()["own"]
        self.assertEqual([own["trees"], own["problem"].startswith("git said: ")], [[], True])
        shutil.rmtree(self.mine)
        self.assertEqual(self.look()["own"], {"folder": str(self.mine), "branch": None, "problem": "This folder is no longer there.", "gone": True, "trees": [], "more": 0})

    def test_a_folder_without_a_commit(self):
        bare = self.tmp / "empty"
        bare.mkdir()
        self.git(bare, "init", "-q", "-b", "main")
        put(bare, {"x": "x"})
        self.project_from(bare)
        self.assertEqual(self.look()["own"]["trees"], [{"folder": str(bare), "branch": "main", "commit": None, "subject": None, "at": None, "ahead": None, "unsaved": 1, "gone": False}])

    def test_for_sia_itself_it_is_the_clone_that_the_home_came_from(self):
        put(self.home, {"kernel/kernels/current.json": json.dumps({"current": "k-1", "repo": str(self.mine)})})
        self.assertEqual([t["branch"] for t in self.look(project="sia")["own"]["trees"]], ["main"])
        put(self.home, {"kernel/kernels/current.json": json.dumps({"current": "k-1"})})
        self.assertIsNone(self.look(project="sia")["own"])

    def test_an_sia_that_was_installed_has_no_clone(self):
        """Its installer keeps no history. A person who has their whole home in git is not told of that repository here."""
        installed = self.mine / ".local" / "share" / "sia"
        put(installed, {"bin/sia": ""})
        put(self.home, {"kernel/kernels/current.json": json.dumps({"current": "k-1", "repo": str(installed)})})
        self.assertIsNone(self.look(project="sia")["own"])
        shutil.rmtree(self.mine / ".git")
        self.assertIsNone(self.look(project="sia")["own"])


if __name__ == "__main__":
    unittest.main()
