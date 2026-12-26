"""What a finished Run changed, from `sia changes <Run> --json`. That takes up to a second, and a change that is delivered stays as it is. So SIA
is asked when a page wants it, and once for each Run."""
import re
import threading

from server.shape import Maybe, fits, list_of, number, read_json, text, text_or_null, yes_or_no
from server.sia import UNKNOWN, OncePerKernel, SiaFailed
from server.source import Source, Unread

KEPT = 50  # changes. One is about 300 KB at most
NOTHING = {"files": None, "more": 0, "why": None}  # the page has nothing to say then
RUN = re.compile(r"a-[0-9]{1,9}")


def _count(v):
    return v is None or number(v)


CHANGE = {"files": list_of({"path": text, "how": text, "plus": _count, "minus": _count, "diff": text_or_null, "cut": yes_or_no}), "more": number, "why": Maybe(text)}


def is_run(v):
    """Whether this is the name of a Run. An Order can get another Run, and then its change is another one."""
    return text(v) and RUN.fullmatch(v) is not None


def heard_from(printed):
    """The answer as docs/design.md has it, or None when SIA said something else."""
    try:
        said = read_json(printed)
    except (ValueError, RecursionError):
        return None
    if not fits(said, CHANGE):
        return None
    files = [{**{k: f[k] for k in ("path", "how", "plus", "minus", "diff", "cut")}, "how": f["how"] if f["how"] in ("new", "changed", "deleted") else "changed"} for f in said["files"]]
    return {"files": files, "more": said["more"], "why": said.get("why")}


class Changes:
    """Pages that want the same one while SIA is at it wait for the same answer. Only a change is kept: why there is none can be another thing later."""

    def __init__(self):
        self._lock = threading.Lock()
        self._runs = {}  # by Run its Source, the one that was wanted last at the end
        self._can = OncePerKernel()

    def _source(self, run):
        with self._lock:
            source = self._runs[run] = self._runs.pop(run, None) or Source()
            if len(self._runs) > KEPT:
                del self._runs[next(iter(self._runs))]
            return source

    def read(self, sia, run):
        """{ files, more, why }. `sia` is None while none can be asked."""
        def ask():
            try:
                printed = sia.run("changes", run, "--json")
                failed = Unread("SIA answered with something that this page does not know")
            except SiaFailed as e:
                printed, failed = e.printed, e
            said = heard_from(printed)
            if said is None and getattr(failed, "code", None) == UNKNOWN:
                self._can.lacks(sia)
                return NOTHING
            if said is None:
                raise failed
            return said

        if sia is None or not self._can.knows(sia):
            return NOTHING
        source = self._source(run)
        if not (source.heard.value or NOTHING)["files"]:
            source.look(ask)
        heard = source.wait()
        return {**NOTHING, "why": f"What changed could not be read: {heard.error.removesuffix('.')}."} if heard.error else heard.value
