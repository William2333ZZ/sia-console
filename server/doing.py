"""What goes on at the stations right now, the projects of which SIA takes no issues, what came of the tests of the others, the finished work that is not
in the person's folder yet, and the programs that get no new work, from `sia status --json`. SIA takes the first out of what its programs print, and that
takes a while. So it is asked when the server starts, and then beside the answer to a page, which gets what was heard last."""
import math
import re
import time

from server.shape import Maybe, fits, is_real, list_of, number, one_of, read_json, seconds_of, text, text_or_null, texts
from server.sia import UNKNOWN, OncePerKernel, SiaFailed
from server.source import Heard, Source, Unread, in_background

# How long it rests from one question to the next, while a Run is at work and while none is. Each one costs SIA about a second of a processor
REST = 10
IDLE_REST = 60
JUST_ENDED = 3  # seconds that a page waits for what SIA says after the end of a Run
HOLDS = 30  # What was heard longer ago is not what goes on now. Nobody asks while no page is looked at. What SIA says of a project stands until it says otherwise
UNKNOWN_YET = {"runs": {}, "closed": None, "tests": None, "held": None, "bring": None}


def _seconds(v):
    return is_real(v) and math.isfinite(v)


def _seconds_or_null(v):
    return v is None or _seconds(v)


def _texts_or_null(v):
    return v is None or texts(v)


def _command(v):
    return v == "" or (text(v) and re.match(r"sia \S", v) is not None)


STEPS = list_of({"does": text, "about": texts, "at": _seconds_or_null})
NOW = {"steps": number, "going": STEPS, "last": STEPS, "since": _seconds_or_null, "todo": list_of({"text": text, "state": text})}
STATUS = {
    "at_work": list_of({"run": text, "now": lambda v: v is None or fits(v, NOW)}),
    "closed_projects": Maybe(list_of({"name": text, "repo": text, "since": _seconds, "why": text, "settled_by": _command})),
    "tests_to_pass": Maybe(list_of({"name": text, "passed": one_of(True, False, None), "says": text, "notes": texts, "at": _seconds})),
    "tests_passed": Maybe(list_of({"name": text, "at": _seconds})),
    "to_bring_in": Maybe(list_of({"name": text, "runs": _texts_or_null, "command": _command, "branch": text_or_null, "along": texts, "stuck": list_of({"run": text, "files": texts, "builds_on": texts, "command": _command}), "left_out": texts})),
    "held_programs": Maybe(list_of({"name": text, "kind": text, "why": text, "until": _seconds_or_null, "settled_by": _command})),
}


def _ms(seconds):
    return None if seconds is None else round(seconds * 1000)


def _steps(steps):
    return [{"does": s["does"], "about": s["about"], "at": _ms(s["at"])} for s in steps]


def _reason(why, settled_by):
    """SIA's reason without the sentence that tells the command, which the page shows by itself, as this home types it."""
    return " ".join(sentence for sentence in re.split(r"(?<=\.) ", why) if settled_by not in sentence) if settled_by else why


def _typed(entry):
    """The command that settles it, without the word `sia`, for which this home has its own."""
    return entry["settled_by"].removeprefix("sia ")


def heard_from(printed):
    """{ runs, closed, tests, held, bring }, as docs/design.md has them. `runs` by Run: { steps, going, last, since, todo }, without the Runs of which nothing
    is known. `closed`: [{ name, repo, since, why, settledBy }], empty for a SIA that has no such list. `tests`: [{ name, passed, says, notes, at }], those that passed last,
    `held`: [{ name, kind, why, until, settledBy }], and `bring`: [{ name, runs, branch, along, stuck: [{ run, files, buildsOn, command }], leftOut, command }], None for a SIA
    that has no such list."""
    said = read_json(printed)
    if not fits(said, STATUS):
        raise Unread("sia status --json answered with something this console cannot read.")
    held, bring = said.get("held_programs"), said.get("to_bring_in")
    tests = [*said.get("tests_to_pass", []), *({**p, "passed": True, "says": "", "notes": []} for p in said.get("tests_passed", []))] if "tests_to_pass" in said or "tests_passed" in said else None
    return {
        "runs": {x["run"]: {
            "steps": x["now"]["steps"], "going": _steps(x["now"]["going"]), "last": _steps(x["now"]["last"]), "since": _ms(x["now"]["since"]),
            "todo": [{"text": t["text"], "state": t["state"] if t["state"] in ("done", "now") else "later"} for t in x["now"]["todo"]],
        } for x in said["at_work"] if x["now"]},
        "closed": [{"name": c["name"], "repo": c["repo"], "since": _ms(c["since"]), "why": _reason(c["why"], c["settled_by"]), "settledBy": _typed(c)} for c in said.get("closed_projects", [])],
        "tests": tests and [{"name": t["name"], "passed": t["passed"], "says": t["says"], "notes": t["notes"], "at": _ms(t["at"])} for t in tests],
        "held": held and [{"name": h["name"], "kind": h["kind"], "why": h["why"], "until": _ms(h["until"]), "settledBy": _typed(h)} for h in held],
        "bring": bring and [{"name": b["name"], "runs": b["runs"], "branch": b["branch"], "along": b["along"], "stuck": [{"run": x["run"], "files": x["files"], "buildsOn": x["builds_on"], "command": x["command"]} for x in b["stuck"]], "leftOut": b["left_out"], "command": b["command"]} for b in bring],
    }


class Doing:
    """`held` are the programs that end with the server (programs.py), and not the ones that SIA gives no new work."""

    def __init__(self, held=None, *, now=time.time, start=in_background):
        self._held, self._clock = held, now
        self._source = Source(now=now, start=start)
        self._can = OncePerKernel()

    def look(self, sia, live=None):
        """{ runs, closed, tests, held, bring, heard }, what was heard last, all but `runs` being None while that is not known. `heard` is when, in ms: what
        ended after that is in none of the lists. Beside that it asks again after its rest. While no Run is at work it asks too, because a closed
        project can be why none is. Once a Run ended it asks at once, and waits a moment for that: whether its change is in the person's folder is
        what they look for then. `sia` is None while none can be asked."""
        heard = self._source.heard
        runs = live.get("runs") if isinstance(live, dict) else None
        runs = [r for r in runs if isinstance(r, dict)] if isinstance(runs, list) else []
        # The records have the whole second in which it ended
        news = heard.at is not None and not heard.error and any(heard.at - 1 < (seconds_of(r.get("ended")) or -math.inf) <= self._clock() for r in runs)
        if sia and self._can.knows(sia):
            heard = self._source.look(lambda: self._ask(sia), 0 if news else REST if any(r.get("state") == "running" for r in runs) else IDLE_REST)
            if news:
                heard = self._source.wait(JUST_ENDED)
        now = heard.at is not None and not heard.error and self._clock() - heard.at < HOLDS
        said = heard.value or UNKNOWN_YET
        return Heard({**said, **({} if now else {"runs": {}}), "heard": _ms(heard.at)}, heard.at if now else None)

    def _ask(self, sia):
        try:
            return heard_from(sia.run("status", "--json", held=self._held))
        except SiaFailed as e:
            if e.code != UNKNOWN:
                raise
            self._can.lacks(sia)
            return {**UNKNOWN_YET, "closed": []}

    def anew(self, sia):
        """Comes back after a question that began since, for what was just done there."""
        if sia and self._can.knows(sia):
            self._source.anew(lambda: self._ask(sia))

    def sooner(self):
        """The person can have done something that SIA says otherwise by now, so the next look() asks without the rest."""
        self._source.sooner()

    def wait(self, seconds):
        self._source.wait(seconds)
