"""The only place the server talks to GitHub, always through the `gh` program with a list of arguments and no shell."""
import re
import sys
import time

from server.programs import MB, run, why_not_started
from server.shape import digest_of, read_json, seconds_of, text
from server.source import Unread

SECONDS = 30
ISSUES_PRINTED = 64 * MB  # the longest texts GitHub takes, in every issue asked for
BROKE = re.compile(r'^\w+ "https://[^"]*": ')  # the way to GitHub broke, and `gh` names the address and then why
STUMBLED = re.compile(r"\bHTTP 50[0234]\b")  # GitHub's own servers
SIGN_IN = "gh auth login"
# What gives a computer the program: in words, and where one line does it, that line
GET_GH = (("It comes from https://cli.github.com.", f"brew install gh && {SIGN_IN}") if sys.platform == "darwin" else
          (f"Install it from https://cli.github.com, and then type `{SIGN_IN}` in a terminal.", ""))
AGAIN = (1, 3, 6)  # the waits of SIA's Kernel, before it says that GitHub could not be read
IN_ALL = 20  # no try begins later than so many seconds after the first, as a person can be waiting for it


class GitHubFailed(Unread):
    """`late`: what GitHub did is not known. `passes`: trying again soon may help. `signed_out`: this computer has no login there."""

    def __init__(self, why, *, late=False, passes=False, signed_out=False):
        super().__init__(why)
        self.late, self.passes, self.signed_out = late, passes, signed_out


def gh(*args, env, most=8 * MB):
    try:
        ended = run(["gh", *args], env=env, seconds=SECONDS, most=most)
    except OSError as e:
        raise GitHubFailed(why_not_started(e, "gh")) from None
    if ended.code == 0 and not ended.late and not ended.long:
        return ended.out
    if ended.late or (ended.code < 0 and not ended.err):
        raise GitHubFailed("GitHub did not answer in time", late=True)
    lines = [line for line in ended.err.strip().split("\n") if line]
    why = "GitHub answered with more than this page can take" if ended.long else lines[-1] if lines else f"gh ended with code {ended.code}"
    broke = BROKE.match(why)
    raise GitHubFailed((f"GitHub could not be reached ({why[broke.end():]})" if broke else why)[:300], passes=bool(broke or STUMBLED.search(why)), signed_out=SIGN_IN in ended.err)


def patiently(ask, again):
    """Asks GitHub, and once more after each wait while it fails in a way that passes. So a hiccup is no news on the page."""
    last = time.monotonic() + IN_ALL
    for wait in again:
        try:
            return ask()
        except GitHubFailed as e:
            if not e.passes or time.monotonic() + wait > last:
                raise
        time.sleep(wait)
    return ask()


def _get(v, *path):
    for key in path:
        v = v.get(key) if isinstance(v, dict) else None
    return v


def _list(v):
    return v if isinstance(v, list) else []


# ---------- the issues for the page ----------

# Anybody may have written an issue, so its size has a limit here, whatever the source allows
TITLE_MAX = 300
BODY_MAX = 65536  # the longest that GitHub takes: who starts an issue with a click has all of it before them
LABEL_MAX = 100
LABELS_MAX = 100
# How many issues of one repository are asked for: the ones that changed last. The page lists as many of one project (src/issues.js)
OPEN_MAX = 100
CLOSED_MAX = 30


def _text(v):
    return v if text(v) else ""


def _time(v):
    return v if seconds_of(v) is not None else None


def new_issue(*, number, title, body, labels, author, is_open, closed_as, opened, changed, closed, blocked_by):
    """One issue as every source of them gives it, cut to its limits. `blockedBy` is what has to be closed first: [{ number, repo, closed }], repo:
    None for this one. `digest` stands for the title and the text before they were cut."""
    whole = _text(body)
    return {
        "number": number,
        "title": _text(title)[:TITLE_MAX],
        "body": whole[:BODY_MAX],
        "whole": len(whole) <= BODY_MAX,
        "digest": digest_of([title, body]),
        "labels": [_text(label)[:LABEL_MAX] for label in labels[:LABELS_MAX]],
        "author": _text(author) or None,
        "open": is_open,
        "closedAs": _text(closed_as).lower() or None,
        "opened": _time(opened),
        "changed": _time(changed),
        "closed": _time(closed),
        "blockedBy": blocked_by,
    }


# One request for both lists: the open issues and the ones closed lately
ISSUES = f"""query($owner: String!, $name: String!) {{
  repository(owner: $owner, name: $name) {{
    open: issues(states: OPEN, first: {OPEN_MAX}, orderBy: {{field: UPDATED_AT, direction: DESC}}) {{ totalCount nodes {{ ...issue }} }}
    closed: issues(states: CLOSED, first: {CLOSED_MAX}, orderBy: {{field: UPDATED_AT, direction: DESC}}) {{ totalCount nodes {{ ...issue }} }}
  }}
}}
fragment issue on Issue {{
  number title body state stateReason createdAt updatedAt closedAt
  author {{ login }}
  labels(first: 100) {{ nodes {{ name }} }}
  blockedBy(first: 50) {{ nodes {{ number state repository {{ nameWithOwner }} }} }}
}}"""


def _graphql(repo, query, env, most=8 * MB):
    owner, name = repo.split("/")
    return read_json(gh("api", "graphql", "-f", f"query={query}", "-f", f"owner={owner}", "-f", f"name={name}", env=env, most=most))["data"]["repository"]


def _from_github(n, repo):
    def blocker(b):
        where = b["repository"]["nameWithOwner"]
        return {"number": b["number"], "repo": None if where.lower() == repo.lower() else where, "closed": b["state"] == "CLOSED"}

    return new_issue(number=n["number"], title=n["title"], body=n["body"], labels=[label["name"] for label in _list(_get(n, "labels", "nodes"))], author=_get(n, "author", "login"), is_open=n["state"] == "OPEN",
                     closed_as=n["stateReason"], opened=n["createdAt"], changed=n["updatedAt"], closed=n["closedAt"], blocked_by=[blocker(b) for b in n["blockedBy"]["nodes"]])


def fetch_issues(repo, env):
    """The issues of a repository: { issues, whole, closedSince }. whole: every open one is there. closedSince: of the closed ones only those closed
    after this are sure to be there; None when all are."""
    said = _graphql(repo, ISSUES, env, ISSUES_PRINTED)
    opened, closed = said["open"], said["closed"]

    def has_all(some):
        return some["totalCount"] <= len(some["nodes"])

    return {"issues": [_from_github(n, repo) for n in [*opened["nodes"], *closed["nodes"]]], "whole": has_all(opened), "closedSince": None if has_all(closed) else closed["nodes"][-1]["updatedAt"]}


FITS = {"MERGEABLE": True, "CONFLICTING": False}  # else GitHub has not worked it out yet
CHECKS = {None: "none", "SUCCESS": "passed", "FAILURE": "failed", "ERROR": "failed"}  # else they run, or GitHub waits for them
NOT_PASSED = ("FAILURE", "ERROR", "TIMED_OUT", "CANCELLED", "STARTUP_FAILURE", "ACTION_REQUIRED")
UNREAD = {"says": "unread", "failed": []}
# Of the newest commit, as that one is merged. A check is a run of GitHub's own or the word of another service
CHECKS_OF = """fragment checks on PullRequest { commits(last: 1) { nodes { commit { statusCheckRollup { state contexts(first: 100) { nodes {
  ... on CheckRun { name conclusion } ... on StatusContext { name: context conclusion: state }
} } } } } } }"""


def _checks(pull):
    commit = _get(next(iter(_list(_get(pull, "commits", "nodes"))), None), "commit")
    if commit is None:
        return UNREAD
    said = _get(commit, "statusCheckRollup")
    failed = list(dict.fromkeys(_text(_get(c, "name"))[:LABEL_MAX] for c in _list(_get(said, "contexts", "nodes")) if _get(c, "conclusion") in NOT_PASSED))
    says = CHECKS.get(_get(said, "state"), "running")
    says = "failed" if failed and says == "running" else says  # one of them is over, and that is enough to know
    return {"says": says, "failed": failed if says == "failed" else []}


def fetch_pulls(repo, numbers, env):
    """What became of pull requests of one repository: { number: { state: "open" | "merged" | "closed", at, fits, checks } }, `at` being when it was
    over. Whether it `fits`, so that it merges, is None while GitHub does not know. What the repository's own checks say of an open one is
    { says: "none" | "passed" | "failed" | "running" | "unread", failed: [name] }, and None of any other."""
    def ask(more="", fragment=""):
        each = " ".join(f"p{n}: pullRequest(number: {n}) {{ state mergedAt closedAt mergeable{more} }}" for n in numbers)
        said = _graphql(repo, f"query($owner: String!, $name: String!) {{ repository(owner: $owner, name: $name) {{ {each} }} }}{fragment}", env)
        return {n: said[f"p{n}"] for n in numbers}

    try:
        pulls, checks = ask(" ...checks", f"\n{CHECKS_OF}"), _checks
    except GitHubFailed as e:
        if e.late or e.passes or e.signed_out:
            raise
        pulls, checks = ask(), lambda pull: UNREAD  # a login can be allowed to read a pull request and not its checks
    return {n: {"state": p["state"].lower(), "at": p["mergedAt"] or p["closedAt"], "fits": FITS.get(p["mergeable"]), "checks": checks(p) if p["state"] == "OPEN" else None} for n, p in pulls.items()}


REPOSITORIES_MAX = 200


def fetch_repositories(env):
    """The person's own repositories that can still change, the one that changed last first: [{ name, private, changed }], `changed` in ms, or None."""
    said = read_json(gh("repo", "list", "--no-archived", f"--limit={REPOSITORIES_MAX}", "--json=nameWithOwner,isPrivate,pushedAt", env=env))
    changed = [(seconds_of(r["pushedAt"]), r) for r in said]
    return [{"name": r["nameWithOwner"], "private": r["isPrivate"], "changed": at and round(at * 1000)} for at, r in sorted(changed, key=lambda x: x[0] or 0, reverse=True)]


def fetch_digest(repo, number, env):
    """The digest of one issue as it is on GitHub now."""
    said = read_json(gh("issue", "view", str(number), f"--repo={repo}", "--json=title,body", env=env, most=ISSUES_PRINTED))
    return digest_of([said["title"], said["body"]])


def create_issue(repo, title, body, labels, env):
    """Files one issue: { url, number }. Called only when the owner clicks."""
    said = gh("issue", "create", f"--repo={repo}", f"--title={title}", f"--body={body}", *(f"--label={label}" for label in labels), env=env)
    url = re.search(r"https://github\.com/[\w.-]+/[\w.-]+/issues/(\d+)", said, re.ASCII)
    if not url:
        raise Unread(f"gh gave no issue address: {said.strip()[:200]}")
    return {"url": url[0], "number": int(url[1])}
