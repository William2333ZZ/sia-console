#!/usr/bin/env python3
"""Look at the worktrees of one project of a SIA home and print what is in them as JSON. It only reads.

Usage: worktrees.py <sia-home> <project> [RUN ...]
  RUN: the unfinished Runs to look at, the most important first. The project "sia" is SIA itself.

{"runs": [{"run", "folder", "from": {"branch", "commit"} or {"version"}, "to", "files": {"count", "whole", "list": [["M", path], ...]}, "problem"}],
 "own": null or {"folder", "branch", "problem", "gone", "more", "trees": [{"folder", "branch", "commit", "subject", "at", "ahead", "unsaved", "gone"}]}}
"from" is null until the project is in the folder; its "commit" is null only when the branch had none. "to" is the branch that the work gets on
GitHub once it is finished, null when it gets none there or that is not known. "files" is null when they could not be compared, and "problem" says why. "own" is null when the home does not record the person's folder; its "folder" is null when that record
could not be read, and "gone" says that no folder is there. Its "branch" is the project's own one, and "ahead" counts the commits of a
worktree that are not in it. That and "unsaved" are null when it is not known.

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
import shutil
import signal
import stat
import subprocess
import sys
import tempfile
import time
import unicodedata
from concurrent.futures import ThreadPoolExecutor
from concurrent.futures import TimeoutError as NotInTime
from contextlib import contextmanager
from fnmatch import fnmatch
from pathlib import Path

BRANCH = re.compile(r"[A-Za-z0-9][A-Za-z0-9._/-]*")  # the names that the Kernel takes (publish.py)
LOOK_SECONDS = 8  # for all of SIA's copies together
COPY_SECONDS = 3  # for one of them
ENTRIES = 200_000  # files and folders in one copy and its baseline
DEPTH = 64
BYTES = 256 << 20  # read to compare the files of one copy that have the same size, and its paths
RULES = 1 << 20  # the text of all .gitignore files of one copy together
PLACES = 4000  # files and folders that they may take in the temporary folder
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
        self.repo, self.tree, self.end = os.path.join(tmp, "rules.git"), os.path.join(tmp, "tree"), end
        self.text, self.places, self.made = RULES, PLACES, set()

    def take(self, text=0):
        """Room for one more file or folder, and this much text."""
        self.places -= 1
        self.text -= text
        if self.places < 0 or self.text < 0:
            raise Over

    def make(self, rel):
        """The folder `rel` here, with the ones above it."""
        if rel in self.made:
            return
        if rel:
            self.make(rel.rpartition("/")[0])
        else:  # what git takes for a repository. `git init` would be a program that still writes when this script is told to end
            for part in ("objects", "refs"):
                os.makedirs(os.path.join(self.repo, part))
            with open(os.path.join(self.repo, "HEAD"), "w") as f:
                f.write("ref: refs/heads/main\n")
        self.take()
        os.makedirs(os.path.join(self.tree, rel), exist_ok=True)  # it is there when the disk takes two names for one
        self.made.add(rel)

    def add(self, rel, folder):
        """The .gitignore in this open folder counts from here on down."""
        with file_at(folder, ".gitignore") as f:
            text = f.read(self.text + 1)
        self.take(len(text))
        self.make(rel)
        with open(os.path.join(self.tree, rel, ".gitignore"), "wb") as f:
            f.write(text)

    def kept(self, names):
        """The ones of `names`, {path: whether it is a folder}, that no rule leaves out."""
        if not self.made or not names:
            return names
        for path in (p for p, folder in names.items() if folder):
            self.make(path)  # a rule can be for folders only, and git looks which it is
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
            self.spend(size=len(path))  # each is kept until the end, and a path can be long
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


NO_RECORD = "SIA's record of it could not be read."


def read_json(path):
    """The object in this file; None when there is no such file, which is not the same as one that cannot be read."""
    try:
        with open(path, encoding="utf-8") as f:
            value = json.load(f)
    except FileNotFoundError:
        return None
    except (OSError, ValueError):
        value = None
    if not isinstance(value, dict):
        raise Problem(NO_RECORD)
    return value


def started_from(record):
    p = record.get("project")
    if not isinstance(p, dict):
        version = record.get("base_version")
        return {"version": version} if isinstance(version, int) else None
    commit = p.get("base_commit")
    # The Kernel notes the commit when it puts the project in the folder (checked_out). Only from then on does None say that the branch had none
    known = p.get("checked_out") is True if commit is None else isinstance(commit, str) and COMMIT.fullmatch(commit)
    if not known:
        return None
    return {"branch": shown(p["branch"]) if isinstance(p.get("branch"), str) else None, "commit": commit}


def goes_to(home, run, record):
    """The branch on GitHub for the work of this Run, named as the Kernel names it (project_flow.py, publish.py and kernel_pr.py). None for a
    project that is a folder on this computer, and for SIA itself when its home publishes nothing or names a branch that the Kernel refuses."""
    p = record.get("project")
    if isinstance(p, dict):
        return f"sia/{run}" if isinstance(p.get("repo"), str) and not p["repo"].startswith("local/") else None
    try:
        settings = read_json(os.path.join(home, "kernel", "config.json")) or {}
    except Problem:
        return None
    line, channel = (x if isinstance(x, dict) else {} for x in (settings.get("kernel_line"), settings.get("github")))
    published, of_core = channel.get("publish", {}), bool(record.get("kernel_line"))
    if channel.get("kind") != "gh" or not isinstance(published, dict) or (of_core and line.get("publish") is False):
        return None
    branch, own, core = published.get("branch", "sia-live"), published.get("prefix", "sia/"), line.get("branch_prefix", "kernel/")
    good = all(isinstance(name, str) and BRANCH.fullmatch(name) and ".." not in name for name in (branch, own, core))
    return f"{core if of_core else own}{run}" if good and branch not in ("master", "main") and not branch.startswith(own) else None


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
    told = {"run": run, "folder": None, "from": None, "to": None, "files": None, "problem": None}
    try:
        record = read_json(os.path.join(home, "kernel", "state", "attempts", f"{run}.json"))
    except Problem as e:
        return {**told, "problem": str(e)}
    if record is None:
        return {**told, "problem": "SIA has no record of it."}
    p = record.get("project")
    name = os.path.basename(str(record.get("workspace") or ""))
    # A second folder is made when the change is merged with what came to the branch meanwhile
    if (p.get("name") if isinstance(p, dict) else "sia") != project or not re.fullmatch(re.escape(run) + r"(-merge\d+)?", name):
        return {**told, "problem": "Its record does not name a folder of this project."}
    told.update(folder=os.path.join(home, "work", name, "impl"), to=goes_to(home, run, record), **{"from": started_from(record)})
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


def is_agents(path):
    """Whether it is where agents write: in one of these folders of a SIA home, this one or another. git starts programs that a
    repository names, so it is not for them to say. What has kernel/config.json is a home, and no agent can make or hide that file."""
    real = Path(os.path.realpath(path))
    # A disk of a Mac takes WORK for work, and realpath keeps the word as it was written
    return any(p.name.casefold() in ("work", "run", "commands", "mcode-login") and os.path.isfile(p.parent / "kernel" / "config.json") for p in (real, *real.parents))


def registration(home, project):
    projects = (read_json(os.path.join(home, "kernel", "config.json")) or {}).get("projects")
    found = projects.get(project) if isinstance(projects, dict) else None
    return found if isinstance(found, dict) else {}


def recorded_folder(home, project):
    """The person's folder of this project, or None when the home records none. It is in the project's registration, where
    `sia project folder` or connecting the folder puts it; for SIA itself it is the clone that the home's Kernel came from. An SIA that
    its installer put there is no clone. There git would speak of whatever repository is above it, or of none."""
    if project == "sia":
        folder = (read_json(os.path.join(home, "kernel", "kernels", "current.json")) or {}).get("repo")
        if isinstance(folder, str) and os.path.isdir(folder) and not os.path.lexists(os.path.join(folder, ".git")):
            return None
    else:
        folder = registration(home, project).get("folder")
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
    A filter that a repository names, as Git LFS is one, is a program that git would start, so each is set to nothing. git then takes
    a file that has one for changed when only the filter made it different, and nothing but the filter could tell."""
    at = ["--git-dir", git_dir, "--work-tree", tree]
    try:
        names = os.fsdecode(run_git([*at, "config", "-z", "--name-only", "--get-regexp", r"^filter\..*\."], env, end, ok=(0, 1))).split("\0")
        filters = {name.rpartition(".")[0] for name in names if name}
        if any("=" in f for f in filters):
            return None  # it cannot be switched off on the command line
        off = [w for f in sorted(filters) for w in ("-c", f"{f}.clean=", "-c", f"{f}.process=", "-c", f"{f}.required=false")]
        said = run_git([*off, *at, "status", "--porcelain", "-z", "--untracked-files=normal", "--no-renames", "--ignore-submodules=dirty"], env, end)
        listed = [entry for entry in said.split(b"\0") if entry]
        by_content = b"".join(entry[3:] + b"\0" for entry in listed if entry[:2] == b" M")
        if filters and by_content:
            has = run_git([*at, "check-attr", "-z", "--stdin", "filter"], env, end, by_content).split(b"\0")[2::3]
            if any(f"filter.{os.fsdecode(name)}" in filters for name in has):
                return None
        return len(listed)
    except (Over, Problem):
        return None


def own_branch(home, project, asked):
    """The project's own branch, and the refs that it has here: the person's, and GitHub's as it was fetched last. The registration names it. SIA
    itself has none, so there it is what its clone took for the main one of the place that it came from."""
    at_github = "refs/remotes/origin/"
    name = asked("for-each-ref", "--format=%(symref)", f"{at_github}HEAD").strip().removeprefix(at_github) if project == "sia" else registration(home, project).get("branch", "main")
    if not name or not isinstance(name, str):
        return None, []
    refs = [f"refs/heads/{name}", at_github + name]
    there = asked("for-each-ref", "--format=%(refname)", *refs).split("\n")
    return shown(name), [ref for ref in refs if ref in there]


def count_ahead(commit, refs, asked, cut=False):
    """How many commits this one has that none of these has, neither by its name nor by what it changes: a rebased one went in all the same.
    git compares without the spaces, and one that was taken back later is in the history too. None when it cannot be told: in a clone that is `cut`, where the older commits are missing, a commit
    without a way to the others can be one of theirs."""
    if not commit or not refs:
        return None
    try:
        if cut:
            return None if asked("rev-list", "--max-count=1", commit, "--not", *refs).strip() else 0
        try:
            return len(set.intersection(*(set(asked("rev-list", "--cherry-pick", "--right-only", f"{ref}...{commit}").split()) for ref in refs)))
        except Problem:  # a clone without all files cannot compare the changes
            return int(asked("rev-list", "--count", commit, "--not", *refs))
    except (Over, Problem):
        return None


def look_at_own(home, project):
    """The git worktrees of the person's folder: that folder first, then the ones with the newest commit."""
    env, end = own_env(), time.monotonic() + OWN_SECONDS
    told = {"folder": None, "branch": None, "problem": None, "gone": False, "trees": [], "more": 0}
    try:
        told["folder"] = folder = recorded_folder(home, project)
        if folder is None:
            return None
        if not os.path.isdir(folder):
            return {**told, "problem": "This folder is no longer there.", "gone": True}
        return {**told, **own_trees(folder, env, end, lambda asked: own_branch(home, project, asked))}
    except Problem as e:
        return {**told, "problem": str(e)}
    except Over:
        return {**told, "problem": NOT_IN_TIME}


NOT_IN_TIME = "It did not answer in time."


def own_trees(folder, env, end, branch_of):
    here = os.path.realpath(folder)
    if is_agents(here):
        raise Problem("It is where SIA works, not a folder of your own.")
    asked = lambda *args: os.fsdecode(run_git(["-C", here, *args], env, end))
    path = lambda *args: asked("rev-parse", *args).removesuffix("\n")
    common = os.path.realpath(os.path.join(here, path("--git-common-dir")))
    if is_agents(common):
        raise Problem("Its repository is where SIA works, not one of your own.")
    facts = [dict(line.partition(" ")[::2] for line in block.split("\n")) for block in asked("worktree", "list", "--porcelain").strip("\n").split("\n\n")]
    heads = "".join(f"{f['HEAD']}\n" for f in facts if f.get("HEAD", "").strip("0"))
    logged = run_git(["-C", here, "log", "--no-walk=unsorted", "--no-show-signature", "--encoding=UTF-8", "--format=%H%x00%ct%x00%cI%x00%s", "--ignore-missing", "--stdin"], env, end, heads.encode()) if heads else b""
    commits = {sha: (int(when), at, subject) for sha, when, at, subject in (line.split("\0", 3) for line in logged.decode("utf-8", "replace").split("\n") if line)}
    main = facts[0].get("worktree")
    if "bare" not in facts[0]:
        # git names the first one after its repository, so it is wrong when that is not the .git in the folder: a submodule, or --separate-git-dir
        if os.path.realpath(path("--absolute-git-dir")) == common:
            main = path("--show-toplevel")
        elif os.path.realpath(main) == common:
            main = None  # only the folder itself would tell where it is
    admin = git_dirs(common)
    trees, unplaced = [], 0
    for i, f in enumerate(facts):
        at_folder = main if i == 0 else f.get("worktree")
        if "bare" in f:
            continue
        if not at_folder:
            unplaced += 1
            continue
        when, at, subject = commits.get(f.get("HEAD"), (0, None, None))
        real = os.path.realpath(at_folder)
        tree = {"folder": folder if real == here else at_folder, "branch": shown(re.sub("^refs/heads/", "", f["branch"])) if f.get("branch") else None, "commit": f["HEAD"] if at else None, "subject": subject and shown(subject), "at": at}
        trees.append((real == here, when, {**tree, "ahead": None, "unsaved": None, "gone": not os.path.isdir(at_folder)}, common if i == 0 else admin.get(real)))
    trees.sort(key=lambda t: t[:2], reverse=True)
    more, trees = max(0, len(trees) - OWN_TREES) + unplaced, [t[2:] for t in trees[:OWN_TREES]]
    branch, refs = branch_of(asked)
    with ThreadPoolExecutor(4) as pool:
        apart = pool.map(lambda t: count_ahead(t[0]["commit"], refs, asked, os.path.exists(os.path.join(common, "shallow"))), trees)
        counts = pool.map(lambda t: None if t[0]["gone"] or not t[1] or is_agents(t[0]["folder"]) else count_unsaved(t[1], t[0]["folder"], env, end), trees)
        for (tree, _), ahead, count in zip(trees, apart, counts):
            tree.update(ahead=ahead, unsaved=count)
    return {"branch": branch, "trees": [t for t, _ in trees], "more": more}


def look(home, project, runs):
    start = time.monotonic()
    pool = ThreadPoolExecutor(1)
    own = pool.submit(look_at_own, home, project)
    told = [look_at_run(home, project, run, start + LOOK_SECONDS) for run in runs]
    try:
        mine = own.result(timeout=max(0, start + OWN_SECONDS + 1 - time.monotonic()))
    except NotInTime:  # a disk that does not answer, such as one of another computer, holds even a program that has a time limit
        mine = {"folder": None, "branch": None, "problem": NOT_IN_TIME, "gone": False, "trees": [], "more": 0}
    pool.shutdown(wait=False)
    return {"runs": told, "own": mine}


def main(argv):
    if len(argv) < 3 or not PROJECT.fullmatch(argv[2]) or not all(RUN.fullmatch(run) for run in argv[3:]):
        print(__doc__, file=sys.stderr)
        return 2
    with tempfile.TemporaryDirectory(prefix="sia-worktrees-") as tmp:
        def leave(*_):
            """Told to end: nothing is left behind, wherever this script is just now, and no thread is waited for."""
            shutil.rmtree(tmp, ignore_errors=True)
            os._exit(1)

        signal.signal(signal.SIGTERM, leave)
        tempfile.tempdir = tmp
        told = look(os.path.abspath(argv[1]), argv[2], argv[3:])
    print(json.dumps(told), flush=True)
    os._exit(0)  # a thread may still wait for the person's disk


if __name__ == "__main__":
    sys.exit(main(sys.argv))
