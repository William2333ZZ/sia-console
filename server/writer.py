"""SIA writes an issue from the person's words: one `sia order write` for each entry of the talk. The page has the talk and sends all of it each time.
Here is only what SIA said, by the id that the page gave the request, so that a tab which was loaded again meanwhile gets it too."""
import math
import re
import threading
import time
from concurrent.futures import Future
from dataclasses import dataclass, field

from server.shape import as_json, fits, text, text_or_null
from server.sia import UNKNOWN, SiaFailed, object_in, why_of

KEPT = 60 * 60  # seconds after the answer
# SIA has its own limit of ten minutes for a program, and may ask it twice. So this one is only for a SIA that does not end
SECONDS = 25 * 60
ITSELF = "sia"
ASKED = {"id": lambda v: text(v) and re.fullmatch(r"[A-Za-z0-9-]{1,80}", v), "project": text, "line": text_or_null, "talk": lambda v: isinstance(v, list)}
SAYS = [{"title": text, "body": text}, {"question": text}, {"why": text}]
TOO_OLD = "This SIA is older than this page, and cannot write an issue yet. An update of SIA brings that."
NO_COMMAND = re.compile("invalid choice: '(order|write)'")  # as argparse says it
NO_ANSWER = "SIA answered with something that this page does not know."
GONE = "SIA does not work on this project any more. Choose another one."
NOT_KNOWN = "What SIA wrote is not there any more. Let SIA write it again."


def _said(printed):
    return next(({k: said[k] for k in shape} for shape in SAYS if (said := object_in(printed, shape))), None)


@dataclass
class _Answer:
    said: Future = field(default_factory=Future)
    until: float = math.inf  # when it is forgotten


class Writer:
    """Each answer is { status, … }: { title, body }, { question } or { why }, or else { error }."""

    def __init__(self, held, *, seconds=None, clock=time.monotonic):
        self._held, self._seconds, self._clock = held, seconds or SECONDS, clock
        self._lock = threading.Lock()
        self._answers = {}

    def _answer(self, id, anew=None):
        with self._lock:
            self._answers = {k: a for k, a in self._answers.items() if a.until > self._clock()}
            return self._answers.setdefault(id, anew) if anew else self._answers.get(id)

    def write(self, known, body):
        """Waits until SIA has answered. A browser can send a request twice, and the second one gets the answer to the first."""
        if not fits(body, ASKED):
            return {"status": 400, "error": "This is not a request that the page sends."}
        if known.setup:
            return {"status": 409, "error": f"{known.setup['text']} {known.setup['command']}"}
        if all(p["id"] != body["project"] for p in known.home["places"]):  # `known.places` can be repositories, of which SIA has no project
            return {"status": 409, "error": GONE}
        mine = _Answer()
        answer = self._answer(body["id"], mine)
        if answer is mine:
            try:
                mine.said.set_result(self._ask(known.sia, **{k: body[k] for k in ("project", "line", "talk")}))
            except Exception as e:
                mine.said.set_exception(e)
            mine.until = self._clock() + KEPT
        return {"status": 200, **answer.said.result()}

    def written(self, id):
        """The same for a request from before, without waiting. 202: SIA still writes."""
        answer = self._answer(id)
        if answer is None:
            return {"status": 404, "error": NOT_KNOWN}
        return {"status": 200, **answer.said.result()} if answer.said.done() else {"status": 202}

    def _ask(self, sia, project, line, talk):
        of = [] if project == ITSELF else ["--project", project]
        try:
            printed = sia.run("order", "write", *of, "--json", seconds=self._seconds, held=self._held, given=as_json({"line": line, "talk": talk}))
        except SiaFailed as e:
            # SIA says why in the same shape. One that does not know the command prints no answer at all
            return _said(e.printed) or {"why": TOO_OLD if e.code == UNKNOWN and NO_COMMAND.search(str(e)) else why_of(e)}
        return _said(printed) or {"why": NO_ANSWER}
