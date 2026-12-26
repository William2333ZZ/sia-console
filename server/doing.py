"""What goes on at the stations right now, and the projects of which SIA takes no issues, from `sia status --json`. SIA takes the first out of
what its programs print, and that takes a while. So it is asked when the server starts, and then beside the answer to a page, which gets what was
heard last."""
import math
import re
import time

from server.shape import Maybe, fits, is_real, list_of, number, read_json, text, texts
from server.sia import UNKNOWN, OncePerKernel, SiaFailed
from server.source import Heard, Source, Unread, in_background

# How long it rests from one question to the next, while a Run is at work and while none is. Each one costs SIA about a second of a processor
REST = 10
IDLE_REST = 60
HOLDS = 30  # What was heard longer ago is not what goes on now. Nobody asks while no page is looked at. That a project is closed stands until SIA says otherwise


def _seconds(v):
    return is_real(v) and math.isfinite(v)


def _seconds_or_null(v):
    return v is None or _seconds(v)


STEPS = list_of({"does": text, "about": texts, "at": _seconds_or_null})
NOW = {"steps": number, "going": STEPS, "last": STEPS, "since": _seconds_or_null, "todo": list_of({"text": text, "state": text})}
CLOSED = {"name": text, "repo": text, "since": _seconds, "why": text, "settled_by": lambda v: v == "" or (text(v) and re.match(r"sia \S", v) is not None)}
STATUS = {"at_work": list_of({"run": text, "now": lambda v: v is None or fits(v, NOW)}), "closed_projects": Maybe(list_of(CLOSED))}


def _ms(seconds):
    return None if seconds is None else round(seconds * 1000)


def _steps(steps):
    return [{"does": s["does"], "about": s["about"], "at": _ms(s["at"])} for s in steps]


def _reason(why, settled_by):
    """SIA's reason without the sentence that tells the command, which the page shows by itself, as this home types it."""
    return " ".join(sentence for sentence in re.split(r"(?<=\.) ", why) if settled_by not in sentence) if settled_by else why


def heard_from(printed):
    """{ runs, closed }, as docs/design.md has them. `runs` by Run: { steps, going, last, since, todo }, without the Runs of which nothing is known.
    `closed`: [{ name, repo, since, why, settledBy }], empty for a SIA that has no such list."""
    said = read_json(printed)
    if not fits(said, STATUS):
        raise Unread("sia status --json answered with something this console cannot read.")
    return {
        "runs": {x["run"]: {
            "steps": x["now"]["steps"], "going": _steps(x["now"]["going"]), "last": _steps(x["now"]["last"]), "since": _ms(x["now"]["since"]),
            "todo": [{"text": t["text"], "state": t["state"] if t["state"] in ("done", "now") else "later"} for t in x["now"]["todo"]],
        } for x in said["at_work"] if x["now"]},
        "closed": [{"name": c["name"], "repo": c["repo"], "since": _ms(c["since"]), "why": _reason(c["why"], c["settled_by"]), "settledBy": c["settled_by"].removeprefix("sia ")} for c in said.get("closed_projects", [])],
    }


class Doing:
    def __init__(self, *, now=time.time, start=in_background):
        self._clock = now
        self._source = Source(now=now, start=start)
        self._can = OncePerKernel()

    def look(self, sia, live=None):
        """{ runs, closed }, what was heard last, `closed` being None while that is not known. Beside that it asks again after its rest. While no Run is
        at work it asks too, because a closed project can be why none is. `sia` is None while none can be asked."""
        def ask():
            try:
                return heard_from(sia.run("status", "--json"))
            except SiaFailed as e:
                if e.code != UNKNOWN:
                    raise
                self._can.lacks(sia)
                return {"runs": {}, "closed": []}

        runs = live.get("runs") if isinstance(live, dict) else None
        works = isinstance(runs, list) and any(isinstance(r, dict) and r.get("state") == "running" for r in runs)
        if sia and self._can.knows(sia):
            self._source.look(ask, REST if works else IDLE_REST)
        heard = self._source.heard
        now = heard.at is not None and not heard.error and self._clock() - heard.at < HOLDS
        return Heard({"runs": heard.value["runs"] if now else {}, "closed": heard.value and heard.value["closed"]}, heard.at if now else None)

    def wait(self, seconds):
        self._source.wait(seconds)
