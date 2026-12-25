#!/usr/bin/env python3
"""Look at the worktrees of one project of a SIA home and print what is in them as JSON. It only reads.

Usage: worktrees.py <sia-home> <project> [RUN ...]
  RUN: the unfinished Runs to look at, the most important first. The project "sia" is SIA itself.

{"runs": [{"run", "folder", "from": {"branch", "commit"} or {"version"}, "files": {"count", "whole", "list": [["M", path], ...]}, "problem"}],
 "own": null or {"folder", "problem", "more", "trees": [{"folder", "branch", "commit", "subject", "at", "unsaved", "gone", "locked"}]}}
"files" is null when they could not be compared, and "problem" says why. "own" is null when the home does not record the person's folder.

SIA's own copies, <home>/work/<Run>/impl, are written by agents, so nothing in them is trusted. No program runs there and none reads
their .git: the files are compared with the baseline, the copy that the Kernel kept before any agent began, and no link is followed.
git answers one question about them, which new files the project's .gitignore leaves out, in a temporary folder of this script.
The person's own folder is asked with git, which writes nothing there, not even its index, and starts none of the programs that a
repository can name.
"""
import errno
import json
import os
import re
import signal
import stat
import subprocess
import sys
import tempfile
import time
import unicodedata
from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager
from fnmatch import fnmatch

LOOK_SECONDS = 8  # for all of SIA's copies together
COPY_SECONDS = 3  # for one of them
ENTRIES = 200_000  # files and folders in one copy and its baseline
DEPTH = 64
BYTES = 256 << 20  # read to compare the files of one copy that have the same size
RULES = 1 << 20  # the largest .gitignore
NAMES = 200  # file names told; the count goes on
NAME_LENGTH = 400  # of a path; a longer one loses its middle
FRESH_SECONDS = 120  # how long the Kernel may take from the baseline to the copy's own .git
OWN_SECONDS = 4
OWN_TREES = 30

PROJECT = re.compile(r"[a-z0-9][a-z0-9-]*")
RUN = re.compile(r"[A-Za-z0-9][A-Za-z0-9-]*")
COMMIT = re.compile(r"[0-9a-f]{40}([0-9a-f]{24})?")
# What the Kernel leaves out of a change: these for every project (project_tree.is_own), and for SIA itself more (ownership.NOISE)
OWN_NAMES = (".git", ".sia")
SIA_NOISE = ("__pycache__", "*.pyc", "fake-calls.jsonl", ".DS_Store")
QUIET = ("-c", "core.fsmonitor=false", "-c", "core.hooksPath=/dev/null", "-c", "maintenance.auto=false", "-c", "gc.auto=0")
FOLDER = os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW


class Problem(Exception):
    """Why something cannot be told, in words for the page."""


class Over(Exception):
    """A limit is reached. What was found so far is true, but it is not all."""


def shown(name):
    """A path as text for a page: no control or direction marks, and bytes that are not UTF-8 as \\xNN."""
    text = os.fsencode(name).decode("utf-8", "backslashreplace")
    text = "".join(c if c.isprintable() else c.encode("unicode_escape").decode() for c in text)
    return text if len(text) <= NAME_LENGTH else f"{text[: NAME_LENGTH // 2]}…{text[-NAME_LENGTH // 2 + 1 :]}"


def run_git(args, env, end, stdin=b"", ok=(0,)):
    """What git prints. It has until `end`, which may be over already."""
    try:
        p = subprocess.run(["git", *QUIET, *args], input=stdin, capture_output=True, env=env, timeout=max(0.001, end - time.monotonic()), cwd="/")
    except subprocess.TimeoutExpired:
        raise Over from None
    except OSError:
        raise Problem("The git program could not be started.") from None
    if p.returncode not in ok:
        raise Problem(f"git said: {shown(p.stderr.decode(errors='replace').strip()[-200:])}")
    return p.stdout


# ---------- SIA's copies, written by agents ----------


@contextmanager
def folder_at(root, rel, there=True):
    """The folder `rel` below the open folder `root`, opened part by part so that no link is followed. None: it is not there, or no longer."""
    at = os.dup(root) if there else None
    try:
        for part in rel.split("/") if there and rel else []:
            try:
                deeper = os.open(part, FOLDER, dir_fd=at)
            except OSError as e:
                if e.errno not in (errno.ENOENT, errno.ENOTDIR, errno.ELOOP):
                    raise
                deeper = None
            os.close(at)
            at = deeper
            if at is None:
                break
        yield at
    finally:
        if at is not None:
            os.close(at)


@contextmanager
def file_at(folder, name):
    fd = os.open(name, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK, dir_fd=folder)
    with os.fdopen(fd, "rb", buffering=0) as f:
        if not stat.S_ISREG(os.fstat(fd).st_mode):
            raise FileNotFoundError(name)  # something else has its name now
        yield f


def is_folder(s):
    return s is not None and stat.S_ISDIR(s.st_mode)


class Rules:
    """The .gitignore files of a copy, in a folder of our own, where git says which new names they leave out."""

    ENV = {"PATH": os.environ.get("PATH", os.defpath), "HOME": "/var/empty", "LC_ALL": "C", "GIT_CONFIG_NOSYSTEM": "1", "GIT_CONFIG_GLOBAL": "/dev/null", "GIT_ATTR_NOSYSTEM": "1"}
    EXACT = ("-c", "core.excludesFile=/dev/null", "-c", "core.attributesFile=/dev/null", "-c", "core.ignorecase=false", "-c", "core.precomposeUnicode=false")

    def __init__(self, tmp, end):
        self.repo, self.tree, self.end, self.any = os.path.join(tmp, "rules.git"), os.path.join(tmp, "tree"), end, False

    def add(self, rel, folder):
        """The .gitignore in this open folder counts from here on down."""
        with file_at(folder, ".gitignore") as f:
            text = f.read(RULES + 1)
        if len(text) > RULES:
            raise Over
        if not self.any:
            run_git(["init", "-q", "--bare", "--template=", self.repo], self.ENV, self.end)
            self.any = True
        os.makedirs(os.path.join(self.tree, rel), exist_ok=True)
        with open(os.path.join(self.tree, rel, ".gitignore"), "wb") as f:
            f.write(text)

    def kept(self, names):
        """The ones of `names`, {path: whether it is a folder}, that no rule leaves out."""
        if not self.any or not names:
            return names
        for path in (p for p, folder in names.items() if folder):
            os.makedirs(os.path.join(self.tree, path), exist_ok=True)  # a rule can be for folders only, and git looks which it is
        ask = b"".join(b"./" + os.fsencode(p) + b"\0" for p in names)  # "./": a name with a colon first would be git's own syntax
        said = run_git([*self.EXACT, "-C", self.tree, "--git-dir", self.repo, "--work-tree", self.tree, "check-ignore", "--no-index", "-z", "--stdin"], self.ENV, self.end, ask, ok=(0, 1))
        ignored = {os.fsdecode(p[2:]) for p in said.split(b"\0") if p}
        return {p: folder for p, folder in names.items() if p not in ignored}


class Comparison:
    """A copy beside its baseline, both open folders. `found` is {path: "M", "A" or "D"}, and `whole` whether that is all.
    It goes level by level, so a new folder is looked into only when no rule leaves it out. A file of the baseline counts whatever the
    rules say. Both are as in the change that SIA delivers (project_tree.stage)."""

    def __init__(self, baseline, copy, skip, tmp, end):
        self.baseline, self.copy, self.skip = baseline, copy, skip
        self.end = min(time.monotonic() + COPY_SECONDS, end)
        self.entries, self.bytes = ENTRIES, BYTES
        self.rules = Rules(tmp, self.end)
        self.found, self.whole = {}, True

    def spend(self, entries=0, size=0):
        self.entries -= entries
        self.bytes -= size
        if self.entries < 0 or self.bytes < 0 or time.monotonic() > self.end:
            raise Over

    def run(self):
        level = [("", True, True)]
        try:
            for _ in range(DEPTH):
                level = self.next_level(level)
                if not level:
                    return self
            raise Over
        except Over:
            self.whole = False
        return self

    def next_level(self, level):
        """Compares these folders, (path, whether it is in the baseline, whether it is in the copy), and returns the ones below them."""
        deeper, new = [], {}
        for rel, in_baseline, in_copy in level:
            try:
                with folder_at(self.baseline, rel, in_baseline) as old, folder_at(self.copy, rel, in_copy) as now:
                    self.compare(rel, old, now, deeper, new)
            except OSError:
                self.whole = False  # it cannot be read
        try:
            kept = self.rules.kept(new)
        except OSError:
            raise Over from None  # such as a path that is too long for the temporary folder
        self.found.update((path, "A") for path, folder in kept.items() if not folder)
        return deeper + [(path, False, True) for path, folder in kept.items() if folder]

    def compare(self, rel, old, now, deeper, new):
        before, after = self.listing(old), self.listing(now)
        if ".gitignore" in after and stat.S_ISREG(after[".gitignore"].st_mode):
            self.rules.add(rel, now)
        for name in sorted(before.keys() | after.keys()):
            was, is_now, path = before.get(name), after.get(name), f"{rel}/{name}" if rel else name
            if is_folder(was):
                deeper.append((path, True, is_folder(is_now)))
            elif was is not None and (is_now is None or is_folder(is_now)):
                self.found[path] = "D"
            elif was is not None:
                if self.differs(name, old, was, now, is_now):
                    self.found[path] = "M"
                continue
            if is_now is not None and not (is_folder(was) and is_folder(is_now)):
                new[path] = is_folder(is_now)

    def listing(self, folder):
        """{name: its stat} of an open folder, without pipes, sockets and devices."""
        names = {}
        if folder is None:
            return names
        with os.scandir(folder) as entries:
            for e in entries:
                self.spend(entries=1)
                try:
                    s = e.stat(follow_symlinks=False)
                except FileNotFoundError:
                    continue
                if not self.skip(e.name) and (stat.S_ISREG(s.st_mode) or stat.S_ISDIR(s.st_mode) or stat.S_ISLNK(s.st_mode)):
                    names[e.name] = s
        return names

    def differs(self, name, old, was, new, now):
        """Whether what has this name in both open folders is something else now. Neither is a folder."""
        if stat.S_IFMT(was.st_mode) != stat.S_IFMT(now.st_mode):
            return True
        if stat.S_ISREG(was.st_mode):
            if was.st_size != now.st_size or bool(was.st_mode & 0o111) != bool(now.st_mode & 0o111):
                return True
            # The baseline is a copy of this file, made with its time. A program that writes to the file later can set the time back, but not the ctime
            if was.st_mtime_ns == now.st_mtime_ns and now.st_ctime_ns <= was.st_ctime_ns:
                return False
        try:
            if stat.S_ISLNK(was.st_mode):
                return os.readlink(name, dir_fd=old) != os.readlink(name, dir_fd=new)
            with file_at(old, name) as a, file_at(new, name) as b:
                while True:
                    x, y = a.read(1 << 20), b.read(1 << 20)
                    self.spend(size=len(x))
                    if x != y or not x:
                        return x != y
        except OSError:
            self.whole = False  # it cannot be read, or is gone since
            return False


def is_own(name):
    """The names that are no part of a project. A disk may take another spelling for the same name, so case and form do not count."""
    return unicodedata.normalize("NFC", unicodedata.normalize("NFD", name).casefold()) in OWN_NAMES


def is_sia_noise(name):
    return is_own(name) or any(fnmatch(name, pattern) for pattern in SIA_NOISE)


def read_json(path):
    try:
        with open(path, encoding="utf-8") as f:
            value = json.load(f)
    except (OSError, ValueError):
        return {}
    return value if isinstance(value, dict) else {}


def started_from(record):
    p = record.get("project")
    if not isinstance(p, dict):
        version = record.get("base_version")
        return {"version": version} if isinstance(version, int) else None
    commit = p.get("base_commit")
    return {"branch": shown(p["branch"]) if isinstance(p.get("branch"), str) else None, "commit": commit if isinstance(commit, str) and COMMIT.fullmatch(commit) else None}


def compare_copy(home, name, skip, tmp, end):
    """The files of <home>/work/<name>/impl that are not as they were when the Kernel made it."""
    work, base = os.path.join(home, "work"), os.path.join(home, "kernel", "state", "baselines", name)
    not_yet = Problem("SIA has not finished making this folder.")
    try:
        roots = [os.open(work, os.O_RDONLY | os.O_DIRECTORY)]
    except OSError:
        raise not_yet from None
    try:
        with folder_at(roots[0], f"{name}/impl") as copy:
            try:
                roots.append(os.open(base, FOLDER))
            except FileNotFoundError:
                raise not_yet from None
            if copy is None:
                raise Problem("This folder is no longer there.")
            if ".git" not in os.listdir(copy) and time.time() - os.fstat(roots[1]).st_ctime < FRESH_SECONDS:
                raise not_yet
            done = Comparison(roots[1], copy, skip, tmp, end).run()
    except OSError as e:
        raise Problem(f"This folder could not be read: {e.strerror}.") from None
    finally:
        for fd in roots:
            os.close(fd)
    paths = sorted(done.found)
    return {"count": len(paths), "whole": done.whole, "list": [[done.found[p], shown(p)] for p in paths[:NAMES]]}


def look_at_run(home, project, run, end):
    told = {"run": run, "folder": None, "from": None, "files": None, "problem": None}
    record = read_json(os.path.join(home, "kernel", "state", "attempts", f"{run}.json"))
    p = record.get("project")
    name = os.path.basename(str(record.get("workspace") or ""))
    # A second folder is made when the change is merged with what came to the branch meanwhile
    if (p.get("name") if isinstance(p, dict) else "sia") != project or not re.fullmatch(re.escape(run) + r"(-merge\d+)?", name):
        return {**told, "problem": "Its record does not name a folder of this project."}
    told.update(folder=os.path.join(home, "work", name, "impl"), **{"from": started_from(record)})
    try:
        if time.monotonic() > end:
            raise Problem("There was no time left to compare its files.")
        with tempfile.TemporaryDirectory(prefix="sia-worktrees-") as tmp:
            told["files"] = compare_copy(home, name, is_own if isinstance(p, dict) else is_sia_noise, tmp, end)
    except Problem as e:
        told["problem"] = str(e)
    return told


# ---------- the person's own folder ----------


def own_env():
    """The person's own settings, as their git has them, without a lock or anything from the network."""
    env = {k: v for k, v in os.environ.items() if not k.startswith("GIT_")}
    return {**env, "GIT_OPTIONAL_LOCKS": "0", "GIT_NO_LAZY_FETCH": "1", "GIT_ALLOW_PROTOCOL": "", "GIT_TERMINAL_PROMPT": "0", "LC_ALL": "C"}


def recorded_folder(home, project, env, end):
    """The person's folder of this project: for one on the home's own queue the Kernel keeps where its copy started from (sia.source);
    for SIA itself it is the clone that the home's Kernel came from."""
    if project == "sia":
        folder = read_json(os.path.join(home, "kernel", "kernels", "current.json")).get("repo")
    else:
        config = os.path.join(home, "kernel", "state", "projects", project, "local.git", "config")
        folder = os.path.isfile(config) and os.fsdecode(run_git(["config", "--file", config, "--no-includes", "--get", "sia.source"], env, end, ok=(0, 1))).rstrip("\n")
    return folder if isinstance(folder, str) and os.path.isabs(folder) else None


def git_dirs(common):
    """{the folder of a linked worktree: the folder where its repository keeps it}, read here because the link in the worktree itself
    can be changed by whoever writes there."""
    found = {}
    try:
        names = os.listdir(os.path.join(common, "worktrees"))
    except OSError:
        return found
    for name in names:
        at = os.path.join(common, "worktrees", name)
        try:
            with open(os.path.join(at, "gitdir"), "rb") as f:
                link = os.fsdecode(f.read(1 << 16)).rstrip("\n")
        except OSError:
            continue
        found[os.path.realpath(os.path.dirname(os.path.join(at, link)))] = at
    return found


def count_unsaved(git_dir, tree, env, end):
    """How many files `git status` lists there: changed, or new and not ignored. None when it cannot be told.
    A filter that a repository names is a program that git would start, so each is set to nothing."""
    at = ["--git-dir", git_dir, "--work-tree", tree]
    try:
        names = os.fsdecode(run_git([*at, "config", "-z", "--name-only", "--get-regexp", r"^filter\..*\."], env, end, ok=(0, 1))).split("\0")
        filters = {name.rpartition(".")[0] for name in names if name}
        if any("=" in f for f in filters):
            return None  # it cannot be switched off on the command line
        off = [w for f in sorted(filters) for w in ("-c", f"{f}.clean=", "-c", f"{f}.process=", "-c", f"{f}.required=false")]
        said = run_git([*off, *at, "status", "--porcelain", "-z", "--untracked-files=normal", "--no-renames", "--ignore-submodules=dirty"], env, end)
        return said.count(b"\0")
    except (Over, Problem):
        return None


def look_at_own(home, project):
    """The git worktrees of the person's folder: that folder first, then the ones with the newest commit."""
    env, end = own_env(), time.monotonic() + OWN_SECONDS
    try:
        folder = recorded_folder(home, project, env, end)
    except (Problem, Over):
        folder = None
    if folder is None:
        return None
    told = {"folder": folder, "problem": None, "trees": [], "more": 0}
    if not os.path.isdir(folder):
        return {**told, "problem": "This folder is no longer there."}
    try:
        listed = os.fsdecode(run_git(["-C", folder, "worktree", "list", "--porcelain"], env, end))
        common = os.fsdecode(run_git(["-C", folder, "rev-parse", "--git-common-dir"], env, end)).rstrip("\n")
        facts = [dict(line.partition(" ")[::2] for line in block.split("\n")) for block in listed.strip("\n").split("\n\n")]
        heads = "".join(f"{f['HEAD']}\n" for f in facts if f.get("HEAD", "").strip("0"))
        logged = run_git(["-C", folder, "log", "--no-walk=unsorted", "--no-show-signature", "--encoding=UTF-8", "--format=%H%x00%cI%x00%s", "--ignore-missing", "--stdin"], env, end, heads.encode()) if heads else b""
    except Problem as e:
        return {**told, "problem": str(e)}
    except Over:
        return {**told, "problem": "git did not answer in time."}
    common = os.path.realpath(os.path.join(folder, common))
    commits = {sha: (at, subject) for sha, at, subject in (line.split("\0", 2) for line in logged.decode("utf-8", "replace").split("\n") if line)}
    admin = git_dirs(common)
    trees = []
    for i, f in enumerate(facts):
        if "bare" in f or not f.get("worktree"):
            continue
        at, subject = commits.get(f.get("HEAD"), (None, None))
        tree = {"folder": f["worktree"], "branch": shown(re.sub("^refs/heads/", "", f["branch"])) if f.get("branch") else None, "commit": f["HEAD"] if at else None, "subject": subject and shown(subject), "at": at}
        gone = not os.path.isdir(f["worktree"])
        trees.append(({**tree, "unsaved": None, "gone": gone, "locked": "locked" in f}, common if i == 0 else admin.get(os.path.realpath(f["worktree"]))))
    trees.sort(key=lambda t: (os.path.realpath(t[0]["folder"]) == os.path.realpath(folder), t[0]["at"] or ""), reverse=True)
    more, trees = len(trees) - OWN_TREES, trees[:OWN_TREES]
    with ThreadPoolExecutor(4) as pool:
        counts = pool.map(lambda t: None if t[0]["gone"] or not t[1] else count_unsaved(t[1], t[0]["folder"], env, end), trees)
        for (tree, _), count in zip(trees, counts):
            tree["unsaved"] = count
    return {**told, "trees": [t for t, _ in trees], "more": max(0, more)}


def look(home, project, runs):
    end = time.monotonic() + LOOK_SECONDS
    with ThreadPoolExecutor(1) as pool:
        own = pool.submit(look_at_own, home, project)
        return {"runs": [look_at_run(home, project, run, end) for run in runs], "own": own.result()}


def main(argv):
    if len(argv) < 3 or not PROJECT.fullmatch(argv[2]) or not all(RUN.fullmatch(run) for run in argv[3:]):
        print(__doc__, file=sys.stderr)
        return 2
    signal.signal(signal.SIGTERM, lambda *_: sys.exit(1))  # so that the temporary folder goes too
    print(json.dumps(look(os.path.abspath(argv[1]), argv[2], argv[3:])))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
