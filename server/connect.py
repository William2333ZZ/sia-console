"""Connects a project that the person named, with `sia project onboard … --json`. In no other way does the console have SIA change its config."""
import os

from server.commands import Refused, onboard
from server.shape import Maybe, fits, list_of, one_of, read_json, text, text_or_null, yes_or_no
from server.sia import SECONDS, UNKNOWN, SiaFailed

# SIA makes its own copy of the project first. One that is stopped half-way leaves more to put right than one that takes long
CONNECT_SECONDS = 5 * 60
TRY_SECONDS = 5 * 60
TAKES_LONG = f"The tests take longer than {TRY_SECONDS // 60} minutes. The first issue will show whether they pass."
# What the page can ask the person for. SIA's own words for a thing that it does not know are shown as a reason why not
NEEDS = {"check", "name", "same", "public", "commit"}
SAID = {"name": text_or_null, "repo": text_or_null, "connected": yes_or_no, "steps": list_of({"text": text, "change": yes_or_no, "undo": text, "note": yes_or_no}), "needs": text_or_null, "says": text, "command": Maybe(text)}
TRIED = {"passed": one_of(True, False, None), "says": text}
# `needs: "terminal"` is the console's own word: this SIA says nothing in data, so the person types the command
TOO_OLD = {"name": "", "repo": "", "connected": False, "steps": [], "needs": "terminal", "says": "This SIA is too old to connect a project from this page.", "command": ""}
OTHER_STEPS = "What SIA would do is not what this page showed any more. Nothing was changed; read it again."
NO_REASON = "SIA cannot connect this project, and did not say why."
NO_ANSWER = "SIA answered with something that this page does not know"


def _object_in(printed, shape):
    """The object that SIA printed, or None when it printed something else."""
    try:
        said = read_json(printed)
    except (ValueError, RecursionError):
        return None
    return said if fits(said, shape) else None


def _heard_from(printed):
    """SIA's answer as docs/design.md has it, or None."""
    said = _object_in(printed, SAID)
    if said is None:
        return None
    return {
        "name": said["name"] or "", "repo": said["repo"] or "", "connected": said["connected"], "steps": [{k: s[k] for k in ("text", "change", "undo", "note")} for s in said["steps"]],
        "needs": said["needs"] if said["needs"] in NEEDS else "", "says": said["says"], "command": said.get("command", ""),
    }


def _in_full(given, user_home):
    """A path that begins with ~/ goes on in the person's own folder. No shell is there to know that."""
    target = given.get("target") if isinstance(given, dict) else None
    return {**given, "target": os.path.join(user_home, target[2:])} if text(target) and target.startswith("~/") else given


def _why(e):
    return "SIA did not answer in time." if e.late else f"{str(e).removesuffix('.')}."


def _not_ready(setup):
    return {"status": 409, "error": f"{setup['text']} {setup['command']}"}


class Connector:
    """Each takes what the server knows of its home and what the page sent. look() and connect() get what the person gave, { target, name, check, same },
    and give { status, said }, { status, error } or all three. `said` is SIA's answer. look() changes nothing. connect() takes the `steps` that the page
    showed too, and connects only when SIA would still do just these. With `unsure` nobody knows whether it did. With `tries` SIA has a command that
    tries the tests. try_tests() runs it for the project `name` and gives { status, passed, says } or { status, error }. `passed` is None when nobody
    knows. `seconds`, how long each of SIA's commands may take, is for tests."""

    def __init__(self, user_home, seconds=None):
        self._user_home, self._seconds = user_home, seconds

    def _answer(self, sia, args, seconds):
        """What SIA printed, and how it failed when it did."""
        try:
            return sia.run(*args, seconds=self._seconds or seconds), SiaFailed(NO_ANSWER)
        except SiaFailed as e:
            return e.printed, e

    def _ask(self, known, given, dry):
        if known.setup:
            return _not_ready(known.setup)
        try:
            args = onboard(_in_full(given, self._user_home), known.home["local"])
        except Refused as e:
            return {"status": 400, "error": str(e)}
        printed, e = self._answer(known.sia, [*args, "--json", *(["--dry-run"] if dry else [])], SECONDS if dry else CONNECT_SECONDS)
        failed = {"error": _why(e), **({} if dry else {"unsure": True})}
        if e.late:
            return {"status": 504, **failed}
        said = _heard_from(printed)
        if said is None:
            return {"status": 200, "said": TOO_OLD} if e.code == UNKNOWN else {"status": 502, **failed}
        said["says"] = said["says"] or NO_REASON if said["needs"] or e.code else ""  # so without `needs`, `says` is always why not
        return {"status": 200, "said": said} if dry or not e.code else {"status": 502, "said": said, "error": said["says"]}

    def look(self, known, given):
        return self._ask(known, given, dry=True)

    def connect(self, known, given):
        now = self.look(known, given)
        said = now.get("said")
        if not said:
            return now
        if not said["steps"] or said["steps"] != given.get("steps"):
            return {"status": 409, "said": said, "error": OTHER_STEPS}
        done = self._ask(known, given, dry=False)
        if "error" in done:
            return done
        try:
            known.sia.run("project", "try", "--help")
        except SiaFailed:
            return {**done, "tries": False}
        return {**done, "tries": True}

    def try_tests(self, known, given):
        if known.setup:
            return _not_ready(known.setup)
        name = given.get("name") if isinstance(given, dict) else None
        if not text(name) or name not in known.home["about"]:
            return {"status": 409, "error": "SIA has no project of this name."}
        printed, e = self._answer(known.sia, ["project", "try", name, "--json"], TRY_SECONDS)
        if e.late:
            return {"status": 200, "passed": None, "says": TAKES_LONG}
        said = _object_in(printed, TRIED)
        return {"status": 200, "passed": said["passed"], "says": said["says"]} if said else {"status": 502, "error": _why(e)}
