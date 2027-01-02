#!/usr/bin/env python3
"""Export SIA's delivery records (events.jsonl) to the live.json the console page reads.

Reads records only: never touches Kernel state or any credentials. The console cannot read Kernel
storage (ADR-0006), so this script exports from outside; a future Kernel export command keeps this format.

Usage: export_live.py <sia-home> <out-file> [--window MINUTES] [--watch SECONDS] [--sia-repo owner/name]
  --pipeline NAME=PATH (repeatable): put that Agency's pipeline.json as-is into pipelines[NAME];
      if unreadable or malformed, pipelines[NAME] is {"error": "..."}.
  --line <console.json> (a value with no "=", or an existing file): put the Line package as-is into
      line (stations: name, color, state / why); if unreadable, no line key and a warning.
      Each Run step uses the station from call_started, else one inferred from the role.
  --line AGENCY=LINE (repeatable): line field for that Agency's Runs and steps (e.g. harmony=android-to-harmony);
      otherwise the line in its pipeline.json, else the one that the Run's own record names, else "default".
  --desk: add `desk`, what only the person's own page needs: agents' whole words, and what SIA decided alone. tools/serve.py, whose
      page is for others, never asks for it.
  --sia-repo: repo for links to SIA's own Orders (or "sia_repo" at the top of config.json); without it, the repo SIA's Orders share (github.repo), else null.
"""
import ast
import fcntl
import json
import math
import os
import re
import shlex
import sys
import time
from datetime import datetime, timedelta
from pathlib import Path

ROLE_STATION = {"implementer": "implement", "reviewer": "review", "triage": "triage"}
# How SIA starts the builder's wrap-up call after a passed review, now and in older records. No work went back, so that call
# is still the review. New words for it in SIA (sia/kickoff.py PASS) belong here too, or a pass reads as sent back.
PASSED = ("The reviewer passed the change.", "把关方审查通过")
MACHINE = "local"
HARNESS_NAMES = {"claude-code": "Claude Code", "codex": "Codex", "opencode": "OpenCode", "cursor": "Cursor", "mcode": "MiniMax Code", "antigravity": "Antigravity"}
DELIVERABLE_LIMIT = 60  # newest first
ALONE_LIMIT = 60  # newest first
CLOSED_SHOWN = 30  # so many closed issues of a project the console lists (src/issues.js)
OLDER_RUNS = 200  # how many Runs that ended before the window are listed, the last to end first
MIN_SEG = 15  # seconds: on the timeline, shorter finished steps merge into the previous one, which keeps its station
TITLE_MAX = 256  # the longest title a GitHub issue can have, so a title is exported whole
NO_RECORDS = "There is no events.jsonl yet"
RECORDS_UNREADABLE = "Cannot read events.jsonl"


def ts(s):
    return datetime.fromisoformat(re.sub("Z$", "+00:00", s))  # Python 3.10 does not know the Z


def short(s, n):
    s = re.sub(r"\s+", " ", str(s or "")).strip()
    return s if len(s) <= n else s[: n - 1] + "…"


def first_sentence(s, n=200):
    """The first real sentence of a note, to the first sentence end or line break, cut to n. Headings, a line that is only
    bold words, and code are no sentences. A note with nothing else: the words of its first heading, else its first code line."""
    # older notes of the Kernel start with this heading, also without a space or a line break after it
    text = re.sub(r"^#+\s*改了什么\s*", "", str(s or "").strip())
    prose, heads, code, fenced = [], [], [], False
    for line in map(str.strip, text.splitlines()):
        if re.match(r"```|~~~", line):
            fenced = not fenced
        elif fenced:
            code.append(line)
        else:
            line = re.sub(r"^(?:[-*+]\s+|\d{1,3}(?:[.)]\s+|[.)、](?=[^\x00-\x7f])))", "", line)  # a list mark: "- ", "1. ", "1、"
            # "#12 is fixed" is a sentence about an Order; "##Heading" is a heading that forgot its space
            head = re.match(r"(?:#{2,}|#(?!\d))\s*(.*)", line) or re.fullmatch(r"\*\*([^*]*[^*.。!！?？])\*\*:?", line)
            (heads if head else prose).append(head.group(1) if head else line)
    text = next((line for line in prose + heads + code if re.search(r"\w", line)), "")
    text = re.sub(r"\*\*(.+?)\*\*", r"\1", text)
    # sentence ends in notes: full-width or ASCII
    m = re.search(r"[。！？!?]|\.(?:\s|$)", text)
    if m:
        text = text[: m.end()]
    return short(text, n)


def model_name(e):
    """The model a call_started record names; "" if absent or not a string."""
    m = e.get("model")
    return m.strip() if isinstance(m, str) else ""


def first_of(e, *keys):
    for k in keys:
        if e.get(k) not in (None, ""):
            return e[k]
    return None


def read_json(path: Path, warnings, what, default, may_be_absent=False):
    """Read a JSON file; on failure add a warning and return default, never raise.
    may_be_absent: SIA writes this file only once it has something to put in it, so no file is not a problem."""
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except OSError as e:
        if may_be_absent and isinstance(e, FileNotFoundError):
            return default
        warnings.append(f"Cannot read {what}")
        return default
    except (ValueError, RecursionError):
        warnings.append(f"{what} is not valid JSON")
        return default
    if not isinstance(data, type(default)):
        warnings.append(f"{what} has the wrong top-level type")
        return default
    return data


def load(home: Path, warnings=None):
    """Read events.jsonl. Missing: empty list and a warning. Bad lines are skipped with one warning.
    SIA makes the records folder together with the file, at its first event. No folder in a home that is there: nothing was
    ever written. A folder without the file, or no such home: something is wrong, and what happened is unknown."""
    warnings = [] if warnings is None else warnings
    out, bad = [], 0
    try:
        with open(home / "kernel/records/events.jsonl", encoding="utf-8") as f:
            for line in f:
                if not line.strip():
                    continue
                try:
                    e = json.loads(line)
                    if not isinstance(e, dict):
                        raise ValueError
                    e["event"]
                    if ts(e["time"]).tzinfo is None or not isinstance(e.get("attempt"), (str, type(None))):
                        raise ValueError
                except (ValueError, KeyError, TypeError):
                    bad += 1
                    continue
                out.append(e)
    except (OSError, UnicodeDecodeError):
        new_home = (home / "kernel").is_dir() and not (home / "kernel/records").exists()
        warnings.append(NO_RECORDS if new_home else RECORDS_UNREADABLE)
    if bad:
        warnings.append(f"events.jsonl: skipped {bad} unreadable lines")
    return out


RUN_STATES = ("running", "waiting", "succeeded", "stopped")


def is_local(cfg):
    """The home keeps its own Orders, without GitHub."""
    return (cfg.get("github") or {}).get("kind") == "local"


def is_here(cfg, repo):
    """The project with this `repo` is a folder on this computer: SIA merges into its own copy of it, and no pull request goes to GitHub. Where no
    repo is named, as for a project that was taken off SIA, it is as the home's own Orders are."""
    return str(repo).lower().startswith("local/") if repo else is_local(cfg)


def ticket_url(cfg, agency, order):
    """Order link: the repo the Order is in, or None when the config names none or keeps Orders in the home.
    "shop#4" is in the own repo of the project shop, and "#4" in the queue that SIA has for all of them: github.repo.
    SIA's own: projects.sia.repo first, then --sia-repo (cfg["_sia_repo"]), then top-level sia_repo, then github.repo."""
    proj = (cfg.get("projects") or {}).get(agency)
    proj = proj if isinstance(proj, dict) else {}
    own, number = agency != "sia" and order.startswith(f"{agency}#"), re.search(r"\d+$", order)
    if number is None or is_here(cfg, proj.get("repo")) or (is_local(cfg) and not own):
        return None
    shared = (cfg.get("github") or {}).get("repo")
    if agency == "sia":
        repo = proj.get("repo") or cfg.get("_sia_repo") or cfg.get("sia_repo") or shared
    else:
        repo = (proj.get("repo") and not own and shared) or proj.get("repo")
    return f"https://github.com/{repo}/issues/{number.group()}" if repo else None


def open_orders(home: Path, cfg, warnings):
    """The open Orders of SIA's own queue, oldest first: `approved` or not; `failed` when a Run of it failed, which SIA then
    labels. None when they are not known: Orders live on GitHub, or the queue cannot be read."""
    if not is_local(cfg):
        return None
    queue = read_json(home / "kernel/state/local-queue.json", warnings, "local-queue.json", {}, may_be_absent=True).get("issues")
    if any("local-queue.json" in w for w in warnings):
        return None
    items = read_json(home / "kernel/state/items.json", warnings, "items.json", {}, may_be_absent=True)
    issues = [i for i in queue.values() if isinstance(i, dict)] if isinstance(queue, dict) else []
    still = [i for i in issues if i.get("state") == "open" and isinstance(i.get("number"), int)]
    return [{"number": i["number"], "title": short(i.get("title"), TITLE_MAX), "failed": "sia-failed" in (i.get("labels") or []),
             "approved": bool((items.get(str(i["number"])) or {}).get("approved"))} for i in sorted(still, key=lambda i: i["number"])]


# What stopped a Run, when SIA carries it on once that is gone: the first three by waiting, the others a few times only.
# A stop for any other cause, or for none that the record names, waits for a person.
WAITED_OUT = ("plan", "seat", "login")
TRIED_AGAIN = ("crash", "service", "github", "word", "model")


def carries_on(cfg, e):
    """Whether SIA carries on the Run that this attempt_paused stopped, without a person."""
    if e.get("status") != "stopped":
        return False
    by_itself = cfg.get("self_resume")
    tries = by_itself is None or (isinstance(by_itself, dict) and by_itself.get("enabled", True) is True)
    return e.get("stop_kind") in WAITED_OUT or (tries and e.get("stop_kind") in TRIED_AGAIN)


def refused(events):
    """Why SIA's last start was refused, in its own words. None: that start worked, or the records tell of none."""
    last = next((e for e in reversed(events) if e["event"] == "serve_started" or e["event"] == "start_refused" and e.get("request") == "serve"), {})
    return str(last["reason"]).removeprefix("SIA did not start: ") if last.get("reason") else None


def is_running(home):
    """Whether SIA runs: `sia serve` holds this lock until its process ends, however it ends. `sia status` looks at it in the same way.
    None: the lock cannot be read."""
    try:
        with open(home / "kernel/supervisor.lock") as lock:
            fcntl.flock(lock, fcntl.LOCK_SH | fcntl.LOCK_NB)  # closing the file lets go of it
    except BlockingIOError:
        return True
    except FileNotFoundError:
        pass  # it never ran
    except OSError:
        return None
    return False


def order_named(e):
    """The Order that an event is about, as SIA writes it: "#4", or "my-app#4" from the queue in a project's own repository. "" for none."""
    said = e["data"] if e["event"] == "kernel_op" and isinstance(e.get("data"), dict) else e
    name = str(said.get("ref") or f"#{said.get('issue')}")
    return name if re.fullmatch(r"[a-z0-9-]*#\d+", name) else ""


def order_list(cfg, ev, runs):
    """The newest Run of every Order that had one, as the Runs listed whole are only the last. Of Orders that the home keeps itself
    also those without a Run, and when each was filed and last touched: nobody else has that."""
    out = {}
    for e in ev:
        r = runs.get(e.get("attempt"))
        turn = r and r["order"] and e["event"] in ("attempt_started", "attempt_paused", "attempt_resumed", "attempt_ended")
        name = r["order"] if turn else order_named(e)
        if not name:
            continue
        o = out.setdefault(name, {"order": name, "run": None, "state": None, "opened": None, "changed": None})
        o["changed"] = e["time"]
        if e["event"] == "order_opened" or (e["event"] == "kernel_op" and e.get("op") == "file_issue" and e.get("ok")):
            o["opened"] = e["time"]
        if e["event"] == "attempt_started" and turn:
            o["run"], o["state"] = r["id"], r["state"]
    repos = {name: p.get("repo") for name, p in (cfg.get("projects") or {}).items() if isinstance(p, dict)}
    here = {name for name in out if is_here(cfg, repos.get(name.partition("#")[0]))}
    return [o if name in here else {k: o[k] for k in ("order", "run", "state")} for name, o in out.items() if o["run"] or name in here]


def seat_programs(cfg, warnings):
    """The builder's program on each Seat. `agent` lists slots, or names one program for all of SIA (an older form).
    More parallel Runs than slots take the slots in turn."""
    agent = cfg.get("agent")
    agent = agent if isinstance(agent, dict) else {}
    slots = agent.get("slots") or ([{"implementer": agent["adapter"]}] if agent.get("adapter") else [])
    if not isinstance(slots, list) or not all(isinstance(s, dict) and isinstance(s.get("implementer", ""), str) for s in slots):
        warnings.append("config.json: agent.slots has the wrong type")
        slots = []
    parallel = cfg.get("parallel_attempts")
    count = max(len(slots), parallel if isinstance(parallel, int) else 1) if slots else 0
    return [slots[i % len(slots)] for i in range(count)]


def pr_agency(e, r, projects):
    """A PR's Agency: event project > the Run's project > the only configured project > "" (unknown).
    Merged PRs belong to projects, so never fall back to sia."""
    if e.get("project"):
        return e["project"]
    if r["agency"] not in ("", "sia"):
        return r["agency"]
    return projects[0] if len(projects) == 1 else ""


def pull_of(e, r):
    """The pull request of a Run as the page shows it: its number and, when the Run's record names a GitHub repository, its address."""
    number = e["pr"] if isinstance(e.get("pr"), int) else None
    known = number is not None and re.fullmatch(r"[\w.-]+/[\w.-]+", r["repo"])
    return {"number": number, "url": f"https://github.com/{r['repo']}/pull/{number}" if known else ""}


def version_link(e, r, cfg):
    """Link for an SIA version: event link/url > commit link if projects.sia.repo is set (not the top-level repo,
    which may name another repo) > "". Never the Run's project PR: that is not this version's change."""
    link = first_of(e, "link", "url")
    if link:
        return str(link)
    sha = first_of(e, "commit", "sha", "commit_sha")
    proj = (cfg.get("projects") or {}).get("sia")
    repo = proj.get("repo") if isinstance(proj, dict) else None
    if sha and repo:
        return f"https://github.com/{repo}/commit/{sha}"
    return ""


def number_in(path: Path, name):
    """The whole number that a Python file sets `name` to. The file is read as text and never run. None: it does not say."""
    try:
        m = re.search(rf"^{name} = (\d+)\b", path.read_text(encoding="utf-8"), re.M)
    except (OSError, UnicodeDecodeError):
        return None
    return int(m.group(1)) if m else None


# The Kernel's own words, now and in older records, for a Run whose change was in the project, or in SIA's version, before it could deliver
ALREADY = re.compile(r"already has this Run's changes\. There is nothing to merge|^This Run's changes are all in version \d+ already|改动已经都在第 ?\d+ ?版里|已经是这次的改动，没有要合并")
# How the Kernel says that a project's check failed, now and in older records: the command, the exit code, then what the check printed
CHECK_FAILED = re.compile(r"(?:The project's check|项目的检查) ?[(（]`(?:.*?`[)）] ?(?:failed with exit code|没通过，退出码) ?(-?\d+))?", re.S)
CHECK_SAYS = re.compile(r"The project's check \(`.*?`\) (?:failed with exit code -?\d+\. Its last output: (.*)|(ran \d+ seconds .*))", re.S)
# What stands after that when the change is not delivered: how often the station repaired it, and what becomes of the project, which the page says in a place of its own
REPAIRED = re.compile(r" ?\(sent back to Implement (\d+) times, and not sent back again\)")
NOT_IN = re.compile(r"\. So nothing was delivered; the project repo \S+ stays as it is\.\s*")
# A line that a program draws between two parts of what it prints. The Kernel keeps the last lines of that, one behind the other
DRAWN = re.compile(r"(?<!\S)([-=_*~#.─━═])\1{4,}(?!\S)\s*")
# What sent finished work back although its review had passed it: the station that it was at, and why, in words of our own. SIA's own reason says more where
# the event has one. It can quote a path, or what a program printed, so only the person's own page has it.
MEANWHILE = "Another change went in meanwhile, in the same place."
WENT_BACK = {"merge_conflict": ("land", MEANWHILE), "project_merge_conflict": ("land", MEANWHILE),
             "overwrite_handed_back": ("land", "It would have taken back a part of another change that went in meanwhile."),
             "merged_checks_failed": ("check", "A check did not pass once it was together with what went in meanwhile."), "project_check_handed_back": ("check", "A check of the project did not pass."),
             "kernel_files_handed_back": ("land", "It changed files of SIA's Kernel."), "project_shape_handed_back": ("land", "It holds something that SIA does not deliver.")}
SECRET_NAME = re.compile(r"passw|passphrase|pwd|token|secret|credential|api_?key|(?:^|[-_])(?:p|pw|pass|key|auth)(?:$|[-_])", re.I)
SHORT_VALUE = 5  # a value up to this long may be any word or number


def exact(words):
    """Finds one of these texts where it stands as it is, never as a part of a longer word. Chinese has no space around it."""
    return re.compile(rf"(?<![A-Za-z0-9-])(?:{'|'.join(map(re.escape, sorted(words, key=len, reverse=True))) or '(?!)'})(?![A-Za-z0-9-])")


def check_secrets(commands):
    """The arguments of the check commands that may hold a secret: a setting (NAME=value), an address with a user in it, and what follows
    an option like --password, --token or -p. A short value counts only together with its name."""
    found = set()
    for argv in commands:
        # A script that is one argument has words of its own, and its quotes and semicolons are no part of them
        for words in (argv, *(arg.split() for arg in argv), *(re.sub("[\"';]", "", arg).split() for arg in argv)):
            for before, word in zip(["", *words], words):
                name, value = "", word
                if m := re.fullmatch(r"(-{0,2}\w[\w.-]*)=(.+)", word, re.S):
                    found.add(word)
                    name, value = m.groups()
                elif re.fullmatch(r"--?\w[\w-]*", before) and SECRET_NAME.search(before) and not word.startswith("-"):
                    found.add(f"{before} {word}")
                    name = before
                if re.search(r"://[^/\s]*@", value) or SECRET_NAME.search(name) and len(value) > SHORT_VALUE:
                    found.add(value)
    return found


def not_passed(check):
    """What a person reads of it when the tests of their project did not pass: the sentence first, and what the tests printed in a paragraph of its own."""
    if check[2]:
        return f"The project's tests {check[2]}"
    again, printed = REPAIRED.search(check[1]), DRAWN.sub("", REPAIRED.sub("", check[1])).strip()
    after = "" if not again else f", also after SIA went back to it {'once' if again[1] == '1' else f'{again[1]} times'}"
    return f"The project's tests did not pass with this change{after}.\n\nThey printed{f': {printed}' if printed and printed != '(no output)' else ' nothing.'}"


def tellers(cfg, own=False):
    """(hide, reason): what to do with words that may quote a project's check command. A command may hold a secret, and live.json is shown to
    others too. hide(text) takes out the arguments that may be one, and nothing else; it is for what agents and people wrote, never for
    an Order's title. reason(event) is the Kernel's reason; that a check failed is said in words of our own, without the
    command and what it printed. `sia status <Run>` prints that one's whole reason. On the person's own page (`own`) it has what the check
    printed, because somebody who uses only the page has no other way to it."""
    commands = [[a for a in ([c] if isinstance(c, str) else c if isinstance(c, list) else []) if isinstance(a, str)]
                for p in (cfg.get("projects") or {}).values() if isinstance(p, dict) for c in [p.get("check")]]
    secrets = exact(check_secrets(commands))
    quotes = exact({q if " " in q else f"`{q}`" for argv in commands for q in (" ".join(argv), shlex.join(argv), *(argv[2:] if argv[1:2] == ["-c"] else ())) if q.strip()})

    def hide(text):
        return secrets.sub("…", str(text or ""))

    def reason(e):
        text, *more = NOT_IN.split(str(e.get("reason") or ""), maxsplit=1) if own else [str(e.get("reason") or "")]
        if own and (m := CHECK_SAYS.match(text)):
            return hide("\n\n".join(filter(None, [not_passed(m), *more])))
        text = ". ".join([text, *more]).rstrip() if any(more) else f"{text}." if more else text
        in_a_terminal = f"In a terminal, sia status {e.get('attempt') or '--all'} shows"
        if m := CHECK_FAILED.match(text):
            return f"The project's check failed{f' with exit code {m[1]}' if m[1] else ''}. {in_a_terminal} what it printed."
        if not own and e.get("status") == "failed" and (CHECK_FAILED.search(text) or quotes.search(text)):
            return f"The reason quotes the project's check command. {in_a_terminal} it."
        return hide(text)
    return hide, reason


def number_file(path: Path):
    """A file that holds one number: the version or the copy in use. None when it is not there."""
    try:
        return int(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None


class NotDrawn(Exception):
    """Why a Line cannot be drawn: a sentence for the page."""


LINE_NAME = re.compile(r"[a-z0-9][a-z0-9-]{0,39}")  # SIA's own rule
LINE_MAX = 100  # steps of a Line, and Station files of its package: more is no Line that a page can draw
KERNEL_STEPS = ("check", "land", "wait", "pick", "triage")


def station_id(line, name):
    """A package may name a Station like a step of the Kernel's. It gets its Line's name with it, so that the two stay apart."""
    return f"{line} {name}" if name in KERNEL_STEPS else name


def default_nodes(source):
    """The nodes of DEFAULT_DEFINITION in SIA's workflow, read from its text and never run; [] when they cannot be made out."""
    def plain(v):
        return v.value if isinstance(v, ast.Constant) else [plain(x) for x in v.elts] if isinstance(v, ast.List) else None

    def fields(d):
        return {plain(k): v for k, v in zip(d.keys, d.values)}

    for made in ast.parse(source).body:
        if isinstance(made, ast.Assign) and getattr(made.targets[0], "id", "") == "DEFAULT_DEFINITION" and isinstance(made.value, ast.Call):
            nodes = next((fields(a).get("nodes") for a in made.value.args if isinstance(a, ast.Dict)), None)
            return [{k: plain(v) for k, v in fields(n).items()} for n in getattr(nodes, "elts", []) if isinstance(n, ast.Dict)]
    return []


def in_order(nodes):
    """The agents' Stations in the order SIA takes them: always the first in the file whose `needs` are all done. The Kernel's own
    steps between are no Stations."""
    if len(nodes) > LINE_MAX:
        raise NotDrawn(f"The Line has more than {LINE_MAX} steps, too many to draw")
    left, done, out = {n["id"]: n for n in nodes}, set(), []
    if len(left) < len(nodes):
        raise NotDrawn("Two steps of the Line have the same id")
    while left:
        n = next((n for n in left.values() if done.issuperset(n.get("needs") or [])), None)
        if n is None:
            raise NotDrawn("The Line has a step that can never start: it waits for itself, or for one that is not there")
        done.add(n["id"])
        if left.pop(n["id"]).get("kind") == "agent":
            out.append(n)
    if not out:
        raise NotDrawn("The Line has no Stations")
    return out


def in_use(kernel: Path):
    """The folder of the version of SIA's own part that this home runs."""
    return kernel / f"versions/v-{number_file(kernel / 'versions/current') or 0:04d}/tree"


def default_line(kernel: Path):
    """SIA's own Line, as the version in use has it."""
    names, most = ["implement", "review"], None  # what SIA comes with, for a home that has no version yet
    if (kernel / "versions/current").exists():
        unknown = NotDrawn("SIA's version in use could not be read, so its Stations are not known")
        try:
            workflow = in_use(kernel) / "sia/workflow.py"
            source, most = workflow.read_text(encoding="utf-8"), number_in(workflow, "MAX_RETURNS")
            if "DEFAULT_DEFINITION" in source:
                names = [n["station"] for n in in_order(default_nodes(source))]
        except (NotDrawn, OSError, ValueError, SyntaxError, KeyError, RecursionError, MemoryError):
            raise unknown from None
        # An older version has no definition: its two Stations are fixed, and it has the same limit
        if most is None or not all(isinstance(n, str) for n in names) or len(set(names)) < len(names):
            raise unknown
    back = {"to": "implement" if "implement" in names else names[0], "most": most}
    return {"purpose": "", "stations": [{"id": n, "station": n, "by": "reviewer" if n == "review" else "agent", "back": back if n == "review" else None} for n in names]}


def station_labels(name, line_dir: Path, warnings):
    """What a package's console.json calls its Stations. It holds only labels and colors, so a bad one is a warning, and the Line is
    still drawn."""
    problems = []
    shown = read_json(line_dir / "console.json", problems, "console.json", {}, may_be_absent=True).get("stations", [])
    good = [s for s in shown if isinstance(s, dict) and isinstance(s.get("id"), str)] if isinstance(shown, list) else []
    says = f"Line {name}: console.json has something wrong in it, so some Stations have no label of their own"
    if (problems or good != shown) and says not in warnings:
        warnings.append(says)
    return {s["id"]: s.get("label") for s in good}


def package_line(name, line_dir: Path, warnings, hide):
    """An installed Line package's Stations. `does` is a Station's purpose as the package wrote it."""
    def said(v, n):
        return short(hide(v), n) if isinstance(v, str) else ""

    problems, own, files = [], {}, sorted(line_dir.glob("stations/*.json"))
    if len(files) > LINE_MAX:
        raise NotDrawn(f"The Line has more than {LINE_MAX} Station files, too many to draw")
    d = read_json(line_dir / "definition.json", problems, "definition.json", {})
    for f in files:
        st = read_json(f, problems, f"stations/{f.name}", {})
        own[st.get("name")] = st
    if problems:
        raise NotDrawn(problems[0])
    steps, labels = in_order(d["nodes"]), station_labels(name, line_dir, warnings)
    stations = []
    for n in steps:
        # SIA's own rule for whose place a node is: its seat, else a role that is a seat, else the reviewer's where the Station reviews
        seat = next((s for s in (n.get("seat"), n.get("role")) if s in ("implementer", "reviewer")), "reviewer" if n.get("reject_to") else "implementer")
        to, most = n.get("reject_to"), n.get("max_reworks")
        if to and to not in [s["id"] for s in steps]:
            raise NotDrawn("A Station of the Line sends work back to one that is not there")
        stations.append({"id": station_id(name, n["id"]), "station": n.get("station"), "by": "reviewer" if seat == "reviewer" else "agent",
                         "label": said(labels.get(n["id"]), 80), "does": said(own.get(n.get("station"), {}).get("purpose"), 400),
                         "back": {"to": station_id(name, to), "most": most if type(most) is int and 0 < most < 1000 else None} if to else None})
    return {"purpose": said(d.get("purpose"), 400), "stations": stations}


def approvals(cfg, own, agencies, projects):
    """Who may approve an Order besides the person, as SIA's settings have it. The keeper: any of SIA's own. The Kernel: one that SIA
    picked. The triage agent: only a follow-up Order that a Run filed, never one that the person asks for. Orders of a project with
    a queue of its own go to it only where the settings say so for projects and that project has a goal."""
    keeper, picking = cfg.get("keeper") or {}, cfg.get("picking") or {}
    triage = (cfg.get("decision_maker") or {}).get("triage")
    triage = triage if isinstance(triage, dict) else {"labels": triage}

    def follows_up(agency, with_goal=False):
        p = projects.get(agency)
        its_own = not own and isinstance(p, dict) and p.get("queue") == "own"
        return triage.get("labels") == "on" and (not its_own or triage.get("projects") == "on" and (with_goal or bool(p.get("goal"))))

    return {"keeper_approves": own and keeper.get("mode") == "on" and keeper.get("orders") == "act",
            "kernel_approves": own and all(picking.get(k) is True for k in ("enabled", "auto_approve")) and picking.get("auto_approve_per_round") != 0,
            "triage_approves": [a for a in agencies if follows_up(a)],
            "triage_waits_for_goal": [a for a in agencies if follows_up(a, with_goal=True) and not follows_up(a)]}


def line_list(home: Path, cfg, runs, lines, warnings, hide):
    """The Lines of this home, each once: those its projects are on now, SIA's own where it works on itself, and any other that a
    Run used (`agencies` is empty then). Read from the home's settings, its installed Lines and the version and Kernel in use.
    docs/design.md has the fields. None: the settings cannot be read, so nobody can say. What is wrong with one Line is that
    Line's `error`, and never the end of the export."""
    if not cfg:
        return None
    kernel, projects = home / "kernel", {k: p for k, p in (cfg.get("projects") or {}).items() if k != "sia"}
    wanted = {}  # (Line, copy, SIA's own work) -> the Agencies on it now
    for agency, p in sorted(projects.items()):
        line = lines.get(agency) or (p.get("line") or cfg.get("line") or "default" if isinstance(p, dict) else "")
        line = line if isinstance(line, str) else ""
        copy = number_file(kernel / f"lines/{line}/current") if line != "default" and LINE_NAME.fullmatch(line) else None
        wanted.setdefault((line, copy, False), []).append(agency)
    work = [r for r in runs.values() if r["category"] == "line" and r["agency"]]  # whose work is not known is on no Line
    picks = (cfg.get("picking") or {}).get("enabled") is True
    if not projects or picks or any(r["agency"] == "sia" for r in work):
        wanted[("default", None, True)] = ["sia"]
    for r in work:
        wanted.setdefault((lines.get(r["agency"]) or r["line"], r["line_copy"], r["agency"] == "sia"), [])

    store = read_json(kernel / "kernels/current.json", [], "", {}).get("current")
    hand_backs = number_in(kernel / f"kernels/{store}/kernel/landing.py", "MAX_HAND_BACKS")
    out = []
    for (name, copy, own), agencies in wanted.items():
        whose = agencies or (list(projects) if is_local(cfg) else [])  # one that no project is on any more: it was of one of these
        here = [a for a in whose if isinstance(projects.get(a), dict) and is_here(cfg, projects[a].get("repo"))]
        entry = {"name": name, "copy": copy, "agencies": agencies, "copies": 0 < len(here) < len(whose),
                 "delivers": "version" if own else "copy" if here == whose and (whose or is_local(cfg)) else "pr" if cfg.get("merge_projects") is False else "merge",
                 "picks": own and picks, **approvals(cfg, own, agencies, projects)}
        try:
            if name == "default":
                line = default_line(kernel)
            elif not LINE_NAME.fullmatch(name):
                raise NotDrawn("SIA's settings do not say which Line it is")
            elif copy is None:
                raise NotDrawn("The Line is not installed in this home, so SIA does not start its projects' Orders")
            else:
                line = package_line(name, kernel / f"lines/{name}/{copy}/line", warnings, hide)
        except Exception as e:  # SIA checks a package only when a Run starts, so anything may be in it
            if agencies and name not in lines.values():  # a name given on the command line promises no package
                out.append({**entry, "error": str(e) if isinstance(e, NotDrawn) else "Its package has something in it that is not a Line"})
            continue
        # The Kernel adds these two to every Line, and no Line can leave them out. What it hands back starts again at the first
        # Station: at most `hand_backs` times in a Run of a project's. SIA's own Runs have several such counts, so no single number.
        first = line["stations"][0]["id"]
        line["stations"] += [{"id": "check", "station": "check", "by": "kernel", "back": {"to": first, "most": None if own else hand_backs}},
                             {"id": "land", "station": "land", "by": "kernel", "back": None}]
        out.append({**entry, **line})
    return out


def run_stations(run_segs):
    """A Run's stations by start time; a repeat of the same station merges into the previous one, unless the Run was stopped in
    between. Short steps stay, unlike on the timeline: a check that fails in seconds is what sent the work back. A station still
    open has end None."""
    out = []
    for s in sorted(run_segs, key=lambda x: x["start"]):
        p = out[-1] if out else None
        if p and p["station"] == s["station"] and p["end"] == s["start"] and "why" not in p:
            p["end"] = s["end"]
            continue
        out.append({"station": s["station"], "start": s["start"], "end": s["end"], **({"why": s["why"]} if s.get("why") else {})})
    return out


def run_list(runs, segs, releases, cfg, start, nowi, line_of):
    """(runs, older, more): one entry per Run that is not over (running, waiting, or stopped and able to go on) or was seen in the
    window (a step overlaps it, or it ended in it), by start; of all the others the last OLDER_RUNS to end, newest first; and those
    of last_of_orders() that are in neither."""
    rel = {r["run"]: r for r in releases}
    steps = {}
    for s in segs:
        steps.setdefault(s["run"], []).append(s)

    def ended_at(r):
        # a stopped Run has no attempt_ended: end it at the pause so its duration stops growing
        return r["ended"] or (r.get("paused_at") if r["state"] == "stopped" else None)

    def entry(a, r):
        mine, ended = steps.get(a, []), ended_at(r)
        state = r["state"]  # unknown statuses pass through as-is
        left, none = r["left"], "already" if ALREADY.search(r["reason"]) else "unchanged" if r["unchanged"] else None
        if state != "succeeded":
            left = none = None
        v = rel.get(a)
        if v:
            result = f"Installed v{v['version']}: {v['summary']}"
            result = short(result, 240)
        elif state in ("running", "waiting"):
            result = ""
        elif state == "stopped" and r["by_person"]:  # SIA writes its reason in Chinese, so that an older Kernel can read it
            result = "You stopped it. What was changed so far is kept."
        elif r["reason"] and is_here(cfg, r["repo"]):  # says where the change is and how to bring it in: worthless when cut
            result = r["reason"]
        elif r["reason"] and (none or state in ("failed", "abandoned")):  # why nothing came of it
            result = short(r["reason"], 600)
        else:
            word = {"succeeded": "Done", "failed": "Failed", "stopped": "Stopped", "abandoned": "Given up"}.get(state, "Ended")
            result = short(word + (f": {r['last']}" if r["last"] else ""), 240)
        return {"id": a, "category": r["category"], "line": line_of(r), "line_copy": r["line_copy"], "item": r["item"], "order": r["order"],
                "ref": ticket_url(cfg, r["agency"] or "sia", r["order"]),
                "title": short(r["title"], TITLE_MAX), "agency": r["agency"], "seat": r["seat"], "state": state,
                "kernel_waiting": r["kernel_waiting"] if state == "waiting" else None,
                "carries_on": r["carries_on"] if state == "stopped" else None,
                "started": r["started"], "ended": ended, "stations": run_stations(mine),
                "no_delivery": none, "to_merge": left,
                "result": result, "link": r.get("pr_url") or (left and left["url"]) or (v["version"] if v else None)}

    now_or_seen, older = [], []
    for a, r in runs.items():
        ended = ended_at(r)
        seen = r["state"] in ("running", "waiting", "stopped") or (ended and ts(ended) >= start) or \
            any(ts(s["end"] or nowi) >= start for s in steps.get(a, []))
        (now_or_seen if seen else older).append((a, r))
    now_or_seen.sort(key=lambda x: x[1]["started"] or "")
    older.sort(key=lambda x: ended_at(x[1]) or x[1]["started"] or "", reverse=True)
    seen, listed = [entry(a, r) for a, r in now_or_seen], [entry(a, r) for a, r in older[:OLDER_RUNS]]
    have = {r["id"] for r in seen + listed}
    return seen, listed, [entry(a, runs[a]) for a in last_of_orders(runs) if a not in have]


def last_of_orders(runs):
    """The Runs that tell what came of the issues that the console lists: the newest one of an Order, where it is over, and of these the
    last CLOSED_SHOWN of each Agency."""
    newest, mine = {r["order"]: a for a, r in runs.items() if r["order"]}, {}
    for a in sorted((a for a in newest.values() if runs[a]["ended"]), key=lambda a: runs[a]["ended"], reverse=True):
        mine.setdefault(runs[a]["agency"], []).append(a)
    return [a for ids in mine.values() for a in ids[:CLOSED_SHOWN]]


def note_of(home: Path, attempt):
    """The reviewer's change note, whole, as the Run's record has it. SIA puts it at the top once the finished change went through its
    last checks. Before that, as of a change to the Kernel that waits, it is in what the reviewer said since the last pass. "": none."""
    if not re.fullmatch(r"a-\d+", attempt):
        return ""
    a = read_json(home / f"kernel/state/attempts/{attempt}.json", [], "", {})
    if isinstance(a.get("change_note"), str) and a["change_note"].strip():
        return a["change_note"].strip()
    passed, text = False, None
    for h in a["history"] if isinstance(a.get("history"), list) else []:
        said = h.get("result") if isinstance(h, dict) and h.get("role") == "reviewer" and h.get("ok") else None
        if not isinstance(said, dict):
            continue
        if "verdict" in said:
            passed, text = said["verdict"] == "pass", None
        if passed and "change_note" in said:
            text = said["change_note"]
    return text.strip() if isinstance(text, str) else ""


def verdicts(home: Path, attempt):
    """What the reviewer said each time that it judged the work, in order, and whether SIA hands the change on when this Run failed. It does once
    the reviewer had judged that. Before SIA has made the first copy of the change for it, it judges something else, such as a plan on a project's
    own Line. And it hands on no change of a Run that another version overtook (`first_base`)."""
    record = read_json(home / f"kernel/state/attempts/{attempt}.json", [], "", {})
    history, said, copied, judged = record.get("history"), [], False, False
    for h in (h for h in history if isinstance(h, dict)) if isinstance(history, list) else ():
        copied = copied or bool(h.get("kernel") == "review_copy" and h.get("ok"))
        if h.get("role") == "reviewer" and isinstance(h.get("result"), dict) and "verdict" in h["result"]:
            said.append(h["result"])
            judged = copied
    return said, judged and "first_base" not in record


def sent_back(said, hide):
    """Why the reviewer did not pass the work, each time that it did not, in one sentence for a person: ["…", None]. None: it gave none.
    The record has them in order and not by the visit, so src/desk-lines.js puts the two together."""
    return [short(hide(r["why"]), 300) or None if isinstance(r.get("why"), str) else None for r in said if r["verdict"] == "fail"]


def had_no_tests(home: Path, attempt):
    """Whether the project had no tests when the Run began, so that its Check ran nothing. The record has the command of then."""
    project = read_json(home / f"kernel/state/attempts/{attempt}.json", [], "", {}).get("project")
    return isinstance(project, dict) and project.get("check") == ["true"]


KEEPER_DID = {"approve": "approved", "decline": "declined", "duplicate": "duplicate", "unpause": "unpaused", "resume": "resumed", "close_issue": "closed"}
TRIAGE_DID = {"approve": "approved", "reject": "declined", "answer": "answered"}


def decided_alone(home: Path, ev, hide, warnings):
    """What SIA decided without the person, newest first: the keeper, SIA's picking and the triage agent, each with the reason that it
    wrote down. What one of them only proposed, or handed to the person, is none."""
    out = []

    def add(at, by, did, order="", of="", run="", title="", why="", said="", overruled=False):
        out.append({"at": at, "by": by, "did": did, "order": order, "of": of, "run": run or "", "title": short(title, TITLE_MAX),
                    "why": hide(why).strip(), "said": hide(said).strip(), "overruled": overruled})

    for e in ev:
        k, t = e["event"], e["time"]
        did, target = KEEPER_DID.get(str(e.get("verdict") or e.get("action"))), str(e.get("target") or "")
        if k == "order_verdict" and did and (e.get("by"), e.get("tier"), e.get("outcome")) == ("keeper", "act", "done"):
            add(t, "keeper", did, f"#{target}", f"#{e['of']}" if e.get("of") else "", title=e.get("title"), why=e.get("reason"))
        elif k == "keeper_action" and did and e.get("outcome") == "executed":
            add(t, "keeper", did, f"#{target}" if did == "closed" else "", run=target if did == "resumed" else "",
                title=HARNESS_NAMES.get(target, target) if did == "unpaused" else "", why=e.get("reason"))
        elif k == "order_auto_approved":
            add(t, "picking", "approved", f"#{e.get('issue')}", run=e.get("attempt"))
    looked = read_json(home / "kernel/channel/triage.json", warnings, "triage.json", {}, may_be_absent=True).get("items")
    for r in looked if isinstance(looked, list) else []:
        final, said = ((r.get(part) if isinstance(r.get(part), dict) else {}) for part in ("final", "proposal")) if isinstance(r, dict) else ({}, {})
        did = TRIAGE_DID.get(str(final.get("decision")))
        if did and final.get("by") == "triage" and final.get("at"):
            add(str(final["at"]), "triage", did, f"#{r['issue']}" if r.get("issue") else str(r.get("ref") or ""), run=r.get("attempt"),
                why=said.get("reason"), said=final.get("note") if did == "answered" else "", overruled=bool(r.get("overruled")))
    return sorted(out, key=lambda d: d["at"], reverse=True)[:ALONE_LIMIT]


# SIA's own list of what is so once its goal is reached, docs/bootstrap-acceptance.md of the version in use. SIA reads it by the same
# marks (sia/bootstrap_check.py, sia/order.py): an older list has the Chinese ones, and one heading has them still.
CONDITION = re.compile(r"- \*\*(B\d+\.\d+) (.+?)\*\*(.*)", re.S)
GROUP = re.compile(r"## (B\d+) (.+)")
NOW = re.compile(r"(?:\bNow|\u73b0\u5728)[:\uff1a]\s*(?:(?P<met>met\b|\u6ee1\u8db3)|(?P<open>not met\b|\u4e0d\u6ee1\u8db3)|(?:cannot check\b|\u67e5\u4e0d\u4e86))[\s:\uff1a.,;]*", re.I)
HOW = re.compile(r"(?:How to check|\u600e\u4e48\u67e5)[:\uff1a]\s*")
VOID = re.compile(r"\u4f5c\u5e9f|^void(?:ed)?\s*[:\uff1a]", re.I)
ONLY_BY_A_RUN = "## \u53ea\u80fd\u9760\u771f\u5b9e\u8fd0\u884c\u6ee1\u8db3\u7684\u6761\u4ef6"


def goal_of(home: Path, hide):
    """SIA's own goal: its words as SIA read them last, and each condition that is to be so once it is reached, by the list in the version
    in use. None: that version has no such list, or it cannot be read."""
    try:
        text = (in_use(home / "kernel") / "docs/bootstrap-acceptance.md").read_text(encoding="utf-8")
    except (NotDrawn, OSError, ValueError):
        return None
    of_a_run = set(re.findall(r"\bB\d+\.\d+", text.partition(ONLY_BY_A_RUN)[2].partition("\n## ")[0]))
    groups, conditions = {}, []
    for entry in re.split(r"\n(?=- |#)|\n\s*\n", text):
        if group := GROUP.match(entry):
            groups[group[1]] = plain_line(group[2])
        elif (it := CONDITION.match(entry)) and not VOID.search(it[2]):
            about, now = it[3], NOW.search(it[3])
            how = HOW.search(about)
            conditions.append({
                "id": it[1], "group": it[1].partition(".")[0], "text": plain_line(it[2]),
                "met": None if now is None else True if now["met"] else False if now["open"] else None,
                "how": hide(plain_line(about[how.end() if how else 0:now.start() if now else None])),
                "now": hide(plain_line(about[now.end():])) if now else "",
                "by_a_run": it[1] in of_a_run,
            })
    return {"text": goal_words(home, hide), "groups": [{"id": g, "text": groups.get(g, "")} for g in dict.fromkeys(c["group"] for c in conditions)], "conditions": conditions}


def goal_words(home: Path, hide):
    """The first paragraph under "## Goal" of the owner's GOAL.md, as SIA read it last. "": the owner has none, or SIA never read it."""
    read = read_json(home / "kernel/state/goal-last-read.json", [], "", {}, may_be_absent=True).get("files")
    file = read.get("goal.md") if isinstance(read, dict) else None
    text = file.get("text") if isinstance(file, dict) else None
    said = re.search(r"^## Goal[ \t]*\n\s*(.+?)(?:\n\s*\n|\Z)", text, re.S | re.M) if isinstance(text, str) else None
    return hide(plain_line(said[1])) if said else ""


def plain_line(text):
    return " ".join(text.split())


def desk_facts(home: Path, ev, runs, listed, more, inbox, hide, warnings):
    """`desk`: see docs/design.md. The notes are of the Runs that a person can judge: the newest one of an Order that the console lists,
    where it delivered or waits for a yes. A person decides on them, so none is cut."""
    again = [r["id"] for r in listed + more if r["state"] == "failed" or len({s["station"] for s in r["stations"]}) < len(r["stations"])]  # at one station twice
    reviews = {a: verdicts(home, a) for a in again}
    back = {a: sent_back(said, hide) for a, (said, _) in reviews.items()}
    last = last_of_orders(runs)
    judged = [a for a in last if runs[a]["state"] == "succeeded"] + [a for a, r in runs.items() if r["kernel_waiting"]]
    notes = {a: note_of(home, a) for a in judged}
    return {"asked": {str(i["number"]): i["asked_at"] for i in inbox if isinstance(i, dict) and i.get("status") == "open" and i.get("number") and i.get("asked_at")},
            "alone": decided_alone(home, ev, hide, warnings),
            "runs": more,
            "notes": {a: hide(n) for a, n in notes.items() if n},
            "sent_back": {a: whys for a, whys in back.items() if any(whys)},
            "handed_on": [a for a, (_, on) in reviews.items() if on and runs[a]["state"] == "failed"],
            "by_hand": by_hand(ev, runs),
            "untested": [a for a, r in runs.items() if (a in last or not r["ended"]) and had_no_tests(home, a)],
            "goal": goal_of(home, hide),
            "whose": {a: "picking" if r["category"] == "picking" else r["order"] for a, r in runs.items()}}


def by_hand(ev, runs):
    """{Run: in how many files of the person's folder SIA found changes that were not its own}. SIA looks before a Run begins and again
    before its change goes in, and a file can be among both. So the larger number counts."""
    found = {}
    for e in ev:
        if e["event"] == "project_saved" and e.get("attempt") in runs and isinstance(e.get("files"), int):
            found[e["attempt"]] = max(e["files"], found.get(e["attempt"], 0))
    return found


def build(home: Path, window_min: int, sia_repo=None, now=None, lines=None, desk=False):
    """now is for tests: an aware datetime; defaults to the current time. desk: with what only the person's own page may show.
    lines: {Agency: Line}; Runs and steps take their Agency's Line, else the one their record names, else "default"."""
    lines = lines or {}

    def line_of(r):
        return lines.get(r["agency"]) or r["line"]

    warnings = []
    ev = load(home, warnings)
    records = "none" if NO_RECORDS in warnings else "unreadable" if RECORDS_UNREADABLE in warnings else "read"
    all_lines = not warnings
    cfg = read_json(home / "kernel/config.json", warnings, "config.json", {})
    for key in ("github", "projects", "picking", "keeper", "decision_maker"):
        if not isinstance(cfg.get(key) or {}, dict):
            warnings.append(f"config.json: {key} has the wrong type")
            del cfg[key]
    if sia_repo:
        cfg["_sia_repo"] = sia_repo
    slots = seat_programs(cfg, warnings)
    hide, reason = tellers(cfg, desk)
    projects = sorted(k for k in (cfg.get("projects") or {}).keys() if k != "sia")  # sia is SIA itself, not a project
    now = now or datetime.now().astimezone()
    start = now - timedelta(minutes=window_min)
    day0 = now.replace(hour=0, minute=0, second=0, microsecond=0)

    runs = {}  # attempt -> info
    segs = []  # dict(seat, run, station, start, end)
    open_seg = {}  # attempt -> seg
    releases, decisions, feed, deliverables = [], [], [], []
    thinking = {}  # key -> open decision
    version = None
    versions_today = 0
    paused = []

    def run(a):
        if a is None:
            raise KeyError("attempt")
        # agency: "" until the records say whose work it is
        return runs.setdefault(a, {"id": a, "seat": None, "item": None, "order": "", "title": "", "agency": "", "category": "line",
                                   "line": "default", "line_copy": None, "programs": {}, "state": "running", "last": "", "reason": "", "started": None, "ended": None,
                                   "repo": "", "left": None, "unchanged": False,
                                   "model": "", "models": {}, "kernel_waiting": None, "carries_on": None, "by_person": False, "review": "review"})

    def close(a, t):
        s = open_seg.pop(a, None)
        if s:
            s["end"] = t
            if t <= s["start"] and not s.get("done"):  # over within a second, and nothing says it did its work
                segs.remove(s)

    def begin(a, station, t, label=None):
        r = run(a)
        cur = open_seg.get(a)
        if cur and cur["station"] == station:
            return
        close(a, t)
        s = {"seat": r["seat"], "run": a, "station": station, "start": t, "end": None, "label": label}
        open_seg[a] = s
        segs.append(s)

    def take(e):
        nonlocal version, versions_today, paused
        t, k, a = e["time"], e["event"], e.get("attempt")
        if k == "attempt_started":
            r = run(a)
            r["started"] = t
            req = str(e.get("request", ""))
            m = re.match(r"#(\d+)\s*(.*)", req)
            r["item"], r["title"] = (int(m.group(1)), m.group(2)) if m else (None, req)
            r["order"] = str(e.get("ref") or (f"#{m.group(1)}" if m else ""))  # "my-app#3": from the queue in a project's own repository
            r["agency"] = str(e.get("project") or ("console" if "[console]" in req else r["order"].partition("#")[0]))
        elif k == "project_started":
            r = run(a)
            r["agency"], r["repo"] = str(e.get("project") or "console"), str(e.get("repo") or "")
            on = e.get("line")  # only when the project was on a Line of its own
            if isinstance(on, dict) and on.get("name"):
                r["line"], r["line_copy"] = str(on["name"]), on["number"] if isinstance(on.get("number"), int) else None
        elif k == "kernel_line_started":
            run(a).update(category="kernel", agency="sia")  # SIA changes its own Kernel: another way, approved half-way
        elif k == "picking_started":
            r = run(a)
            r.update(category="picking", title="Picking", agency="sia")
            begin(a, "pick", t)
        elif k == "programs_assigned":
            r = run(a)
            r["seat"] = int(e.get("slot", 0)) + 1
            r["programs"] = e.get("programs") or {}
            for s in segs:
                if s["run"] == a and s["seat"] is None:
                    s["seat"] = r["seat"]
        elif k == "call_started":
            r = run(a)
            # A project's work and a change to the Kernel say so before their first call. A Run that is refused earlier stays unknown.
            r["agency"] = r["agency"] or "sia"
            if r["category"] != "picking":
                named = e["station"].strip() if isinstance(e.get("station"), str) else ""  # the event's own station, else inferred from the role
                named = station_id(r["line"], named) if r["line"] != "default" else named
                station = named or ROLE_STATION.get(e.get("role"), "implement")
                # the builder may need more than one call for its wrap-up: the open step is then the review with the builder in it
                at = open_seg.get(a)
                goes_on = r.get("role") == "implementer" and at and at["station"] == r["review"]
                if named.startswith("wrapup-") or e.get("role") == "implementer" and (goes_on or str(e.get("prompt")).startswith(PASSED)):
                    station = r["review"]
                elif e.get("role") == "reviewer":
                    r["review"] = station
                if r.get("self_check"):  # the Kernel tries SIA's new version with agents of its own: all of it is Check
                    station = "check"
                begin(a, station, t)
            r["role"] = e.get("role")
            r["harness"] = e.get("adapter")
            # model only from this call's record; never guessed
            r["model"] = model_name(e)
            if r["model"] and isinstance(e.get("role"), str) and e["role"]:
                r["models"][e["role"]] = r["model"]
        elif k == "call_finished":
            run(a)["last"] = short(hide(e.get("output")), 120)
        elif k in ("candidate_checks_started", "self_check_started", "kernel_checks_started"):
            begin(a, "check", t)
            run(a)["self_check"] = k == "self_check_started"
            if k == "kernel_checks_started":
                run(a)["last"] = "Candidate Kernel approved; running full checks before install"
        elif k == "candidate_checks_passed":
            if a in open_seg:
                open_seg[a]["done"] = True
        elif k in WENT_BACK:
            station, why = WENT_BACK[k]
            said = desk and short(reason(e), 400)
            begin(a, station, t)
            open_seg[a].update(done=True, why=why if not said else f"It {said}" if k == "project_shape_handed_back" else said)  # that one begins with its verb
            run(a)["self_check"] = False
        elif k in ("landing_queued", "landing_turn"):
            begin(a, "land", t)
        elif k == "attempt_paused":
            close(a, t)
            r = run(a)
            r["state"] = "waiting" if e.get("status") == "waiting" else "stopped"
            r["paused_at"] = t
            r["last"] = short(reason(e), 120)
            # a change to the Kernel waits for `sia approve-kernel`, which the inbox does not list
            r["kernel_waiting"] = reason(e) if e.get("phase") == "kernel_waiting" else None
            r["carries_on"] = carries_on(cfg, e)
            r["by_person"] = e.get("stop_kind") in ("person", "guard")  # the guard stops all of SIA on a person's word only
            if r["state"] == "waiting":
                begin(a, "wait", t)
        elif k == "attempt_resumed":
            close(a, t)
            run(a)["state"] = "running"
            runs[a]["paused_at"] = None
            runs[a]["last"] = ""
            runs[a]["kernel_waiting"] = None
        elif k == "self_resume_gave_up":
            run(a)["carries_on"] = False
        elif k == "resume_requested":  # `sia resume`: it goes on as soon as a Seat is free
            run(a)["carries_on"] = True
        elif k == "kernel_verdict_given":
            run(a)["kernel_waiting"] = None
        elif k == "seed_version_stored":
            version = int(e["version"])  # also one that came with a newer Kernel
        elif k == "version_installed":
            version = int(e["version"])
            begin(a, "land", t)
            open_seg[a]["done"] = True
            summary = first_sentence(hide(e.get("change_note")))
            r = run(a)
            releases.append({"version": version, "at": t, "summary": summary, "run": a,
                             "item": r["item"], "seat": r["seat"]})
            deliverables.append({"at": t, "agency": "sia", "kind": "version", "number": version,
                                 "summary": summary, "run": a, "seat": r["seat"],
                                 "link": version_link(e, r, cfg)})
            if ts(t) >= day0:
                versions_today += 1
            feed.append({"at": t, "seat": r["seat"], "kind": "release", "text": f"Installed v{version}"})
        elif k == "no_candidate":
            run(a)["unchanged"] = True  # nothing to deliver; also when the same change was there first, which only the reason tells
        elif k == "project_pr_opened":
            begin(a, "land", t)
            open_seg[a]["done"] = True
            run(a)["left"] = None if is_here(cfg, run(a)["repo"]) else pull_of(e, run(a))  # unless SIA merges it next
        elif k == "project_pr_merged":
            r = run(a)
            local = is_here(cfg, r["repo"])
            r["left"] = None
            r["pr_url"] = e.get("pr_url") or e.get("url") or e.get("html_url") or r.get("pr_url") or pull_of(e, r)["url"] or None
            link = str(first_of(e, "pr_url", "url", "link") or "")
            number = first_of(e, "pr", "pr_number", "number")
            if number is None:
                m = re.search(r"/pull/(\d+)", link)
                number = m.group(1) if m else None
            try:
                number = int(number) if number is not None else None
            except (TypeError, ValueError):
                number = None
            begin(a, "land", t)
            open_seg[a]["done"] = True
            if local:  # SIA merged into its own copy of the project; the number it records names no pull request
                number = None
                r["pr_url"] = None
            agency = pr_agency(e, r, projects)
            deliverables.append({"at": t, "agency": agency, "kind": "merge" if local else "pr", "number": number,
                                 "summary": short(first_of(e, "title", "pr_title") or r["title"], TITLE_MAX),
                                 "run": a, "seat": r["seat"], "link": link or r["pr_url"] or ""})
            merged = "Merged" if local else f"Merged PR #{number}" if number is not None else "Merged PR"
            feed.append({"at": t, "seat": r["seat"], "kind": "deliver", "text": f"{agency}: {merged}" if agency else merged})
        elif k == "attempt_ended":
            close(a, t)
            r = run(a)
            r["state"], r["ended"], r["reason"] = str(e.get("status", "ended")), t, reason(e)
            if r["left"] and r["state"] == "succeeded":
                deliverables.append({"at": t, "agency": r["agency"], "kind": "pr", "number": r["left"]["number"], "left": True,
                                     "summary": short(r["title"], TITLE_MAX), "run": a, "seat": r["seat"], "link": r["left"]["url"]})
            if r["category"] != "picking":
                feed.append({"at": t, "seat": r["seat"], "kind": "end",
                             "text": f"{r['order'] or a} " + {"succeeded": "done", "failed": "failed", "abandoned": "given up"}.get(r["state"], "ended")})
        elif k == "segment_ended":
            r = run(a)
            feed.append({"at": t, "seat": r["seat"], "kind": "review", "text": short(reason(e), 60)})
        elif k == "item_approved":
            decisions.append({"at": t, "kind": "approved", "subject": f"#{e.get('issue')}", "reason": "", "by": "decision-maker"})
        elif k == "label_rejected":
            decisions.append({"at": t, "kind": "rejected", "subject": f"#{e.get('issue')}",
                              "reason": short(e.get("note"), 100), "by": "decision-maker"})
            thinking.pop(a, None)
        elif k == "question_answered":
            decisions.append({"at": t, "kind": "answered", "subject": f"Question from Run {int(a[2:])}",
                              "reason": short(e.get("answer"), 100), "by": "decision-maker"})
            thinking.pop(a, None)
        elif k == "order_answered":
            decisions.append({"at": t, "kind": "approved" if e.get("approved") else "rejected",
                              "subject": f"#{e.get('issue')}", "reason": "Order from picking", "by": "decision-maker"})
        elif k in ("kernel_op_waiting", "question_asked", "picking_ask"):
            thinking[a] = {"at": t, "kind": "thinking",
                           "subject": short(e.get("question") or e.get("text") or f"Run {int(a[2:])} waiting for a decision", 60),
                           "reason": "", "by": "decision-maker"}
        elif k == "decision_traced":
            thinking.pop(a, None)
        elif k == "dispatch_paused" and isinstance(e.get("program"), str):
            paused.append(e["program"])
        elif k in ("dispatch_unpaused", "dispatch_resumed"):
            paused = [p for p in paused if p != e.get("program")]

    odd = 0
    for e in ev:
        try:
            take(e)
        except (AttributeError, KeyError, OverflowError, TypeError, ValueError):
            odd += 1
    if odd:
        warnings.append(f"events.jsonl: skipped {odd} records in a form this page does not know")

    titles = {r["item"]: r["title"] for r in runs.values() if r["item"]}
    for d in decisions:
        m = re.match(r"#(\d+)$", d["subject"])
        if m and titles.get(int(m.group(1))):
            d["subject"] += " " + short(titles[int(m.group(1))], TITLE_MAX)

    nowi = now.isoformat(timespec="seconds")
    seats = []
    for i, sl in enumerate(slots):
        sid = i + 1
        harness = sl.get("implementer", "claude-code")
        # a step without length cannot be drawn on the timeline; the Run's own page still lists it
        mine = [s for s in segs if s["seat"] == sid and ts(s["end"] or nowi) >= start and (s["end"] or nowi) != s["start"]]
        live = [r for r in runs.values() if r["seat"] == sid and r["state"] in ("running", "waiting")]
        cur = max(live, key=lambda r: r["started"] or "") if live else None
        models, agency = {}, sl.get("agency", "sia")  # role -> latest recorded model on this Seat; empty when records name none
        for r in sorted((r for r in runs.values() if r["seat"] == sid), key=lambda r: r["started"] or ""):
            models.update(r["models"])
            agency = r["agency"] or agency  # whom an idle Seat worked for last
        seat = {"id": sid, "name": f"Seat {sid} · {HARNESS_NAMES.get(harness, harness)}", "harness": harness, "machine": MACHINE,
                "agency": agency,
                "models": models,
                "state": "idle" if not cur else ("waiting" if cur["state"] == "waiting" else "busy"),
                "current": None, "segments": []}
        if cur:
            seat["agency"] = cur["agency"]
            seat["current"] = {"run": cur["id"], "item": cur["item"], "title": short(cur["title"], TITLE_MAX),
                               "category": cur["category"], "line": line_of(cur), "station": (open_seg.get(cur["id"]) or {}).get("station"),
                               "model": cur["model"], "since": cur["started"],
                               "last_line": cur["last"]}
        merged = []
        for s in sorted(mine, key=lambda x: x["start"]):
            p = merged[-1] if merged else None
            dur = (ts(s["end"] or nowi) - ts(s["start"])).total_seconds()
            if p and p["run"] == s["run"] and p["end"] and (p["station"] == s["station"] or (dur < MIN_SEG and s["end"])):
                p["end"] = s["end"]  # same station again, or a short step: merge into the previous one
                continue
            merged.append(dict(s))
        for s in merged:
            r = runs[s["run"]]
            seat["segments"].append({"run": s["run"], "item": r["item"], "title": short(r["title"], TITLE_MAX),
                                     "agency": r["agency"], "category": r["category"], "line": line_of(r), "station": s["station"],
                                     "start": max(s["start"], start.isoformat(timespec="seconds")),
                                     # an open step ends "now" so the page draws it up to the now line
                                     "end": s["end"] or nowi, "live": s["end"] is None and r["state"] in ("running", "waiting")})
        seats.append(seat)

    cut = start.isoformat(timespec="seconds")
    # decisions come from the decision-maker's inbox (what was asked, the answer, and when)
    decisions, pend = [], []
    inbox = read_json(home / "kernel/channel/inbox.json", warnings, "inbox.json", {}, may_be_absent=True).get("items") or []
    if not isinstance(inbox, list):
        warnings.append("inbox.json: items has the wrong type")
        inbox = []
    bad_items = 0
    for it in inbox:
        try:
            issue = it.get("issue")
            subject = (f"#{issue} " + short(titles.get(int(issue), ""), TITLE_MAX)).strip() if issue else \
                short(hide(it.get("question")) or it.get("what") or it.get("content"), 60)
            if it.get("status") == "pending":
                pend.append({"at": it.get("asked_at"), "kind": "thinking", "subject": subject, "reason": "", "by": "decision-maker"})
            elif it.get("status") == "answered" and (it.get("answered_at") or "") >= day0.isoformat():
                kind = "answered" if it.get("kind") == "question" else ("approved" if it.get("approved") else "rejected")
                decisions.append({"at": it["answered_at"], "kind": kind, "subject": subject,
                                  "reason": short(hide(it.get("answer") or it.get("note")), 110), "by": "decision-maker",
                                  "waited_seconds": int((ts(it["answered_at"]) - ts(it["asked_at"])).total_seconds())})
        except (AttributeError, KeyError, OverflowError, TypeError, ValueError):
            bad_items += 1
    if bad_items:
        warnings.append(f"inbox.json: skipped {bad_items} unreadable items")
    decisions.sort(key=lambda d: d["at"])
    usage = []
    for prog, rec in sorted(read_json(home / "kernel/state/plan.json", warnings, "plan.json", {}, may_be_absent=True).items()):
        try:
            w = (rec.get("windows") or {}).get("seven_day") or {}
            used, cap = rec.get("tokens_today"), rec.get("tokens_limit")
            if all(isinstance(x, (int, float)) and not isinstance(x, bool) for x in (used, cap)) and cap > 0:
                # raw token counts, not a percentage
                usage.append({"harness": prog, "tokens_today": used, "tokens_limit": cap})
            elif "used_percent" in w and w.get("resets_at") is not None:  # the page says when a plan renews, and not every program tells
                usage.append({"harness": prog, "percent": round(w["used_percent"]), "window_days": 7,
                              "resets_at": datetime.fromtimestamp(w["resets_at"]).astimezone().isoformat(timespec="minutes")})
        except (AttributeError, KeyError, OSError, OverflowError, TypeError, ValueError):
            warnings.append(f"plan.json: what it says of {prog} cannot be read")
    seen, older, more = run_list(runs, segs, releases, cfg, start, nowi, line_of)
    orders = open_orders(home, cfg, warnings)
    # None: without the records nobody can say what SIA did alone
    own = {"desk": desk_facts(home, ev, runs, seen + older, more, inbox, hide, warnings) if records != "unreadable" else None,
           "refused": hide(refused(ev)) or None} if desk else {}
    return {
        "generated_at": nowi,
        "records": records,
        "window": {"start": cut, "end": nowi, "minutes": window_min},
        "agencies": ["sia"] + projects,
        "running": is_running(home),
        "version": {"current": version, "today": versions_today if records == "read" else None},
        # runs: Runs that are not over or were seen in the window; older_runs: the last ones that ended before it
        "runs": seen,
        "older_runs": older,
        "orders": order_list(cfg, ev, runs),
        "lines": line_list(home, cfg, runs, lines, warnings, hide),
        # None: not known. Zero is only said when every line was read
        "run_stats": {"total": len(runs) if records == "read" and (runs or all_lines) else None, "active": sum(1 for s in seats if s["state"] != "idle")},
        "unapproved": None if orders is None else [{k: v for k, v in o.items() if k != "approved"} for o in orders if not o["approved"]],
        "orders_open": None if orders is None else len(orders),
        "orders_opened": sum(1 for e in ev if e["event"] == "order_opened"),
        "capacity": usage,
        "paused": sorted(set(p for p in paused if p)),
        "seats": seats,
        "releases": releases[-12:][::-1],
        "deliverables": sorted(deliverables, key=lambda d: ts(d["at"]), reverse=True)[:DELIVERABLE_LIMIT],
        "decisions": (decisions[-40:] + pend)[::-1],
        "feed": [f for f in feed if f["at"] >= cut][-40:][::-1],
        "warnings": warnings,
        **own,
    }


def finite(v):
    """A copy without NaN and infinity: JSON has no such numbers, and the page would refuse the whole file for one."""
    if isinstance(v, dict):
        return {k: finite(x) for k, x in v.items()}
    if isinstance(v, list):
        return [finite(x) for x in v]
    return None if isinstance(v, float) and not math.isfinite(v) else v


def write_atomic(data, out: Path):
    """Write a temp file then rename, so readers never see half a file; on failure remove the temp, keep the old."""
    tmp = out.with_suffix(out.suffix + ".tmp")
    try:
        # half a character, which JSON can hold and a file cannot, becomes "?"
        tmp.write_text(json.dumps(finite(data), ensure_ascii=False, allow_nan=False, separators=(",", ":")), encoding="utf-8", errors="replace")
        os.replace(tmp, out)
    except BaseException:
        tmp.unlink(missing_ok=True)
        raise


def load_pipeline(path: Path):
    """Read a pipeline file (docs/design.md, Exporter) as-is; on any problem return {"error": "..."}, never raise."""
    try:
        data = json.loads(Path(path).read_text(encoding="utf-8"))
    except OSError:
        return {"error": f"Cannot read {path}"}
    except ValueError:
        return {"error": f"{path} is not valid JSON"}
    if not isinstance(data, dict):
        return {"error": "top level is not an object"}
    if not isinstance(data.get("stages"), list):
        return {"error": "missing stages list"}
    if not all(isinstance(s, dict) for s in data["stages"]):
        return {"error": "stages has items that are not objects"}
    for key in ("flow", "owner_needs"):
        if key in data and (not isinstance(data[key], list) or not all(isinstance(x, dict) for x in data[key])):
            return {"error": f"{key} is not a list of objects"}
    return data


def raw_pipeline_line(path: Path):
    """The top-level line of a pipeline file that failed checks but still parses as an object; else None."""
    try:
        data = json.loads(Path(path).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    ln = data.get("line") if isinstance(data, dict) else None
    return ln.strip() if isinstance(ln, str) and ln.strip() else None


def parse_pipeline_args(argv):
    """All --pipeline NAME=PATH; ValueError if malformed."""
    specs = []
    for i, a in enumerate(argv):
        if a == "--pipeline":
            val = argv[i + 1] if i + 1 < len(argv) else ""
            name, sep, path = val.partition("=")
            if not sep or not name.strip() or not path:
                raise ValueError(f"--pipeline takes NAME=PATH, got {val!r}")
            specs.append((name.strip(), path))
    return specs


def is_line_file_arg(val):
    """A --line value is a Line package file (console.json), not AGENCY=LINE: no "=", or an existing file."""
    return "=" not in val or Path(val).is_file()


def parse_line_file_args(argv):
    """The last --line value that is a file path; None if there is none."""
    files = [argv[i + 1] for i, a in enumerate(argv) if a == "--line" and i + 1 < len(argv) and is_line_file_arg(argv[i + 1])]
    return files[-1] if files else None


def load_line_package(path, warnings):
    """Read a Line package (console.json); on any problem return None with a warning, never raise."""
    what = f"Line package {path}"
    data = read_json(Path(path), warnings, what, {})
    if not data:
        if not any(what in w for w in warnings):
            warnings.append(f"{what} is empty")
        return None
    if "stations" in data:
        sts = data["stations"]
        if not isinstance(sts, list) or not all(isinstance(s, dict) for s in sts):
            warnings.append(f"{what}: stations is not a list of objects; package ignored")
            return None
    return data


def parse_line_args(argv):
    """All --line AGENCY=LINE as {Agency: Line} (file values skipped); ValueError if malformed."""
    out = {}
    for i, a in enumerate(argv):
        if a == "--line":
            val = argv[i + 1] if i + 1 < len(argv) else ""
            if val and is_line_file_arg(val):
                continue
            name, sep, line = val.partition("=")
            if not sep or not name.strip() or not line.strip():
                raise ValueError(f"--line takes AGENCY=LINE, got {val!r}")
            out[name.strip()] = line.strip()
    return out


def main(argv):
    if len(argv) < 3:
        print(__doc__)
        return 2
    try:
        pipelines = parse_pipeline_args(argv)
        explicit_lines = parse_line_args(argv)
        line_file = parse_line_file_args(argv)
    except ValueError as e:
        print(e, file=sys.stderr)
        return 2
    home, out = Path(argv[1]), Path(argv[2])
    window = int(argv[argv.index("--window") + 1]) if "--window" in argv else 60
    every = float(argv[argv.index("--watch") + 1]) if "--watch" in argv else 0
    sia_repo = argv[argv.index("--sia-repo") + 1] if "--sia-repo" in argv else None
    while True:
        export_round(home, out, window, sia_repo, pipelines, explicit_lines, line_file, desk="--desk" in argv)
        if not every:
            return 0
        time.sleep(every)


def export_round(home, out, window, sia_repo, pipelines, explicit_lines, line_file, desk=False):
    """One export: read inputs, build, write out atomically. Used by main --watch and tools/serve.py."""
    loaded = {name: load_pipeline(Path(p)) for name, p in pipelines}  # reread each round: pipeline files change
    # Line: --line wins; else the line in the Agency's pipeline.json (even one that failed checks)
    paths = dict(pipelines)
    lines, notes = {}, []
    for n, p in loaded.items():
        broken = set(p) == {"error"}
        own = raw_pipeline_line(Path(paths[n])) if broken else (p["line"].strip() if isinstance(p.get("line"), str) and p["line"].strip() else None)
        if own:
            lines[n] = own
        elif broken and n not in explicit_lines:
            notes.append(f"pipeline {n} is broken ({p['error']}); no line from it, so its Runs show on the default Line")
        # section titles read only pipelines[NAME].line (broken ones too): its own line, else the --line value
        shown = own or explicit_lines.get(n)
        if shown and not (isinstance(p.get("line"), str) and p["line"].strip()):
            loaded[n] = {**p, "line": shown}
    lines.update(explicit_lines)
    data = build(home, window, sia_repo, lines=lines, desk=desk)
    data["warnings"].extend(notes)
    if line_file:  # reread each round; if unreadable, no line key, as without --line
        pkg = load_line_package(line_file, data["warnings"])
        if pkg is not None:
            data["line"] = pkg
    if loaded:
        data["pipelines"] = loaded
    for n in sorted(set(paths) - set(data["agencies"])):
        data["warnings"].append(f"pipeline {n} matches no Agency, so its line is not used for Runs (the name must equal an Agency)")
    write_atomic(data, out)


if __name__ == "__main__":
    sys.exit(main(sys.argv))
