"""What is known of the issues of every queue, of SIA's approvals, and of the pull requests that SIA left to the person. GitHub is asked beside
the answers, only while a page wants the list, and at most once a minute for each repository. What the home holds is read again on every ask."""
import json
import os
import re
import time

from server.files import UNREADABLE, FileReader
from server.github import AGAIN, fetch_digest, fetch_issues, fetch_pulls, new_issue, patiently
from server.shape import number
from server.source import Heard, Source, Unread, in_background

REST = 60
PULLS_MAX = 100  # in one question
NONE_LEFT_OUT = {"whole": True, "closedSince": None}
NO_REPO = Heard(error="The home's settings do not say where these issues are.")
NO_ITEMS, NONE_CLOSING = {}, []
PULL = re.compile(r"https://github\.com/([\w.-]+/[\w.-]+)/pull/(\d+)", re.ASCII)


def _objects(v):
    return [x for x in v if isinstance(x, dict)] if isinstance(v, list) else []


def why_unreadable(e):
    return e.strerror if isinstance(e, OSError) else str(e) if isinstance(e, json.JSONDecodeError) else str(e) if isinstance(e, Unread) else "it is no JSON"


def home_issues(queue):
    """The issues in a file of the home's own queue. Raises when it is not one: such a queue is never an empty one."""
    issues = queue.get("issues") if isinstance(queue, dict) else None
    if not isinstance(issues, dict) or not all(isinstance(i, dict) and number(i.get("number")) for i in issues.values()):
        raise Unread("it does not hold a list of issues")

    def is_open(i):
        return i is None or i.get("state") != "closed"

    def blocker(n):
        return {"number": n, "repo": None, "closed": not is_open(issues.get(str(n)))}

    def listed(v):
        return v if isinstance(v, list) else []

    # SIA writes the same made-up author in all of them
    return [new_issue(number=i["number"], title=i.get("title"), body=i.get("body"), labels=listed(i.get("labels")), author=None, is_open=is_open(i), closed_as=i.get("state_reason"),
                      opened=i.get("opened"), changed=i.get("changed"), closed=i.get("closed_at"), blocked_by=[blocker(n) for n in listed(i.get("blocked_by"))]) for i in issues.values()]


def order_name(queue, n):
    """SIA writes an Order of its own queue "#4", and one of a project's own queue "my-app#4"."""
    return f"{'' if queue['name'] == 'sia' else queue['name']}#{n}"


def pulls_left(live):
    """The pull requests that Runs left to the person: repository -> their numbers, once each."""
    left = {}
    data = live if isinstance(live, dict) else {}
    desk = data.get("desk")
    for run in [*_objects(desk.get("runs") if isinstance(desk, dict) else None), *_objects(data.get("older_runs")), *_objects(data.get("runs"))]:
        url = run["to_merge"].get("url") if isinstance(run.get("to_merge"), dict) else None
        pull = PULL.fullmatch(url) if isinstance(url, str) else None
        if pull:
            left.setdefault(pull[1], set()).add(int(pull[2]))
    return left


class Issues:
    """Any thread may ask. The rest that it takes is for tests."""

    def __init__(self, env, *, now=time.time, start=in_background, fetch=fetch_issues, pulls=fetch_pulls, digest=fetch_digest, again=AGAIN):
        self._env, self._clock, self._start, self._fetch, self._fetch_pulls, self._fetch_digest, self._again = env, now, start, fetch, pulls, digest, again
        self._files = FileReader()
        self._repos, self._pulls = {}, {}  # repository -> its Source
        self._approvals = {}  # folder -> (items, closing, what approvals() made of them)

    def _source(self, among, repo):
        return among.setdefault(repo, Source(rest=REST, now=self._clock, start=self._start))

    def of(self, queue, unseen=False):
        """What is known of the issues of one queue, at once: { issues, whole, closedSince }. `unseen`: for a page that nobody sees (source.py)."""
        if queue["file"]:
            try:
                heard = self._files.read(queue["file"], lambda said: Heard({**NONE_LEFT_OUT, "issues": home_issues(said)}))
            except FileNotFoundError:
                heard = Heard({**NONE_LEFT_OUT, "issues": []})
            except (*UNREADABLE, Unread) as e:
                return Heard(error=f"SIA's own list of them is damaged or locked ({why_unreadable(e)})")
            return heard.still(self._clock())
        repo = queue["repo"]
        return self._source(self._repos, repo).look(lambda: patiently(lambda: self._fetch(repo, self._env), self._again), unseen=unseen) if repo else NO_REPO

    def approvals(self, queue):
        """SIA's approvals in one queue: { items, closing }, `closing` being the Orders that are done, which SIA could not close on GitHub yet. Without
        a file there is none yet; one that cannot be read is an error, never "none"."""
        def items(said):
            if not isinstance(said, dict):
                raise Unread("the file holds something else")
            return said

        def closing(said):
            return [t["issue"] if number(t.get("issue")) else int(str(t.get("ref")).split("#")[-1]) for t in _objects(said) if t.get("op") == "close"]

        def read(name, make, empty):
            try:
                return self._files.read(os.path.join(queue["records"], name), make)
            except FileNotFoundError:
                return empty

        try:
            still = read("github-todo.json", closing, NONE_CLOSING)
        except UNREADABLE:  # SIA itself then goes on without the list
            still = NONE_CLOSING
        try:
            all_of_them = read("items.json", items, NO_ITEMS)
        except (*UNREADABLE, Unread) as e:
            return Heard({"items": None, "closing": still}, error=f"SIA's approvals could not be read: {why_unreadable(e)}")
        before = self._approvals.get(queue["records"])
        if before is None or before[0] is not all_of_them or before[1] is not still:
            before = self._approvals[queue["records"]] = all_of_them, still, Heard({"items": all_of_them, "closing": still})
        return before[2]

    def pulls(self, live, unseen=False):
        """What became of the pull requests left to the person, by their address: { state, at, fits, checks }. One that was merged stays merged, so it is
        asked about once. What GitHub does not say is not there, and the page says that it does not know. Where it does not answer any more,
        the error says so, with the time of the oldest answer that is still shown."""
        known, old = {}, []
        for repo, numbers in pulls_left(live).items():
            source = self._source(self._pulls, repo)
            told = source.heard.value or {}
            still = sorted((n for n in numbers if told.get(n, {}).get("state") != "merged"), reverse=True)[:PULLS_MAX]
            if still:
                source.look(lambda repo=repo, still=still, told=told: {**told, **patiently(lambda: self._fetch_pulls(repo, still, self._env), self._again)}, unseen=unseen)
                if source.heard.error:
                    old.append((source.heard.at, f"The pull requests of {repo} could not be read: {source.heard.error}"))
            known.update({f"https://github.com/{repo}/pull/{n}": told[n] for n in sorted(numbers) if n in told})
        return Heard(known, min((at for at, _ in old if at is not None), default=None), ". ".join(why for _, why in old) or None)

    def digest_now(self, queue, n, *, patient=True):
        """The digest of one issue, read again: None when it is not there. Raises with the reason."""
        if not queue["file"]:
            return patiently(lambda: self._fetch_digest(queue["repo"], n, self._env), self._again if patient else ())
        return next((i["digest"] for i in self._at_home(queue) if i["number"] == n), None)

    def name_of(self, queue, digest):
        """SIA's name for the newest issue with that text in the home's own list, or None."""
        n = max((i["number"] for i in self._at_home(queue) if i["digest"] == digest), default=None)
        return n and order_name(queue, n)

    def _at_home(self, queue):
        heard = self.of(queue)
        if heard.error:
            raise Unread(heard.error)
        return heard.value["issues"]

    def sooner(self, repo=None):
        """Something was just done there, or anywhere, so the next list asks again without the rest."""
        for name, source in [*self._repos.items(), *self._pulls.items()]:
            if repo is None or name == repo:
                source.sooner()
