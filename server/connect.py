"""Connects a project that the person named, with `sia project onboard … --json`, saves the first version of a folder that has none and says whether SIA saves the later ones, tries its tests, gives it a goal,
brings finished work into the person's folder of it, and takes it off again. In no other way does the console have SIA change its config, or the person's folder."""
import os
import re
import threading

from server.commands import NO_TESTS, Refused, first_commit, onboard, words
from server.shape import Maybe, fits, list_of, number, one_of, read_json, text, text_or_null, texts, yes_or_no
from server.sia import SECONDS, UNKNOWN, SiaFailed, said_of
from server.source import Source, Unread, in_background

# SIA makes its own copy of the project first. One that is stopped half-way leaves more to put right than one that takes long
CONNECT_SECONDS = 5 * 60
# SIA has its own limit for the tests, and remembers what it found by then. So this one is only for a SIA that does not end
TRY_SECONDS = 60 * 60
TRY_STOPPED = "The try was stopped after an hour, and nobody knows whether they would pass."
HOLD = 20  # seconds that one request waits for the end of a try. Some browsers give up on one that says nothing for a minute
# What the page can ask the person for. SIA's own words for a thing that it does not know are shown as a reason why not
NEEDS = {"check", "name", "same", "public", "commit"}
HOLDS = {"files": number, "bytes": number, "out": list_of({"path": text, "why": text}), "more": number}
FOUND = {"check": text, "where": text}
SAID = {"name": text_or_null, "repo": text_or_null, "connected": yes_or_no, "steps": list_of({"text": text, "change": yes_or_no, "undo": text, "note": yes_or_no}), "needs": text_or_null, "says": text, "command": Maybe(text), "holds": Maybe(lambda v: fits(v, HOLDS)), "found": Maybe(lambda v: v is None or fits(v, FOUND))}
RUN = re.compile(r"a-\d{4,9}", re.ASCII)
KNOWS_SAVES = re.compile(r"[{,]saves[,}]")  # in what `sia project` can do, as its help lists that
BROUGHT = {"brought": yes_or_no, "says": text, "runs": texts, "untested": Maybe(yes_or_no)}
MADE = {"made": yes_or_no, "says": text}
TRIED = {"passed": one_of(True, False, None), "says": text, "notes": Maybe(texts)}
# `needs: "terminal"` is the console's own word: this SIA says nothing in data, so the person types the command
TOO_OLD = {"name": "", "repo": "", "connected": False, "steps": [], "needs": "terminal", "says": "This SIA is too old to connect a project from this page.", "command": ""}
OTHER_STEPS = "What SIA would do is not what this page showed any more. Nothing was changed; read it again."
OTHER_FILES = "What goes in is not what this page showed any more. Nothing was saved; read it again."
NO_REASON = "SIA cannot connect this project, and did not say why."
NO_BRING = "This SIA is too old to bring finished work into your folder from this page. Nothing was changed."
NO_SAVES = "This SIA is too old to save versions of your folder. Nothing was changed."
NO_REMOVE = "This SIA is too old to take a project off from this page. Nothing was changed."
NOT_HERE = "SIA has no project of this name."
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
        "needs": said["needs"] if said["needs"] in NEEDS else "", "says": said["says"], "command": said.get("command", ""), "holds": said.get("holds"), "found": said.get("found"),
    }


def _files_of(holds):
    """What a first version would hold, but for its size: a program that writes in the folder, such as a server, changes that all the time."""
    return {k: v for k, v in holds.items() if k != "bytes"} if isinstance(holds, dict) else None


def _in_full(given, user_home):
    """A path that begins with ~/ goes on in the person's own folder. No shell is there to know that."""
    target = given.get("target") if isinstance(given, dict) else None
    return {**given, "target": os.path.join(user_home, target[2:])} if text(target) and target.startswith("~/") else given


def _why(e):
    return "SIA did not answer in time." if e.late else f"{str(e).removesuffix('.')}."


def _not_ready(setup):
    return {"status": 409, "error": f"{setup['text']} {setup['command']}"}


class Connector:
    """All but trying() take what the server knows of its home and what the page sent.
      look, connect  get what the person gave, { target, name, check, same }, and give { status, said, tries }, { status, error } or all of it. `said`
                     is SIA's answer. look() changes nothing. connect() takes the `steps` that the page showed too, and connects only when SIA would
                     still do just these. With `unsure` nobody knows whether it did. `tries`: SIA can try the tests, and right after connecting it does. Not
                     so where the project has none. `saves`: SIA asks for a first version of the folder here, and will save the later ones by itself
      commit         gets the same with `holds`, what the page showed of the first version of the folder `target`, and saves it only while it would hold
                     just that. Else it gives { status, said, error }, as connect() does. It gives { status, made, says }, or { status, error }. `made`: false
                     when the folder has one
      try_tests      tries the tests of the project `name` and gives { status, passed, says, notes } or { status, error }. `passed` is None when nobody
                     knows, and `notes` is what SIA took from the person's folder first, or why it took nothing. There is one try at a time for a
                     project, and whoever asks meanwhile gets the end of that one. { goesOn: True } says that it takes longer than `hold` seconds. Who
                     then asks with `goesOn` gets the end of it, and never begins another
      goal           gives the project `name` this `text` as its goal, in place of the one that it had
      saves          has SIA save a version of the person's folder of the project `name` each time before it uses that, or with `on` false no more
      remove         takes the project `name` off SIA. These three give { status, result } or { status, error }, in SIA's words. With `unsure` nobody knows
      bring          has SIA bring all that is finished for the project `name` and fits the person's folder into it. With `act` "leave-out" and a `run` SIA
                     offers the change of that Run no more, and with "offer" again; then nothing comes into the folder. Gives { status, all, brought, says }
                     or { status, error }. `all`: SIA did it. Else `says` is why not. With `unsure` nobody knows whether something was changed there.
                     `tries`: nobody tested yet what is there now, so SIA tries the tests
      trying         the names of the projects whose tests are tried now
    A try and trying() may come at any time, from any thread. All others come one after the other (app.py).

    `held` are the programs that end with the server: a try is one of them. What changes something in the home or in a person's folder is not.
    `changed(sia)` is called when SIA has something new to say of its projects, and only then the page gets its answer. `seconds`, how long each of
    SIA's commands may take, and `hold` are for tests."""

    def __init__(self, user_home, held, changed, *, seconds=None, hold=HOLD):
        self._user_home, self._held, self._changed, self._seconds, self._hold = user_home, held, changed, seconds, hold
        self._lock = threading.Lock()
        self._tries = {}  # by project a Source, which asks for the end of a try. Changed only by who holds the lock
        self._asked = None, ""  # which Kernel, and what it says of `sia project`

    def _answer(self, sia, args, seconds, held=None):
        """What SIA printed, and how it failed when it did."""
        try:
            return sia.run(*args, seconds=self._seconds or seconds, held=held), SiaFailed(NO_ANSWER)
        except SiaFailed as e:
            return e.printed, e

    def _help(self, sia):
        """What SIA says of `sia project`, with all that it can do there. "" when it cannot try the tests, which is older than the rest. One Kernel is asked that once."""
        kernel = sia.kernel()
        if kernel != self._asked[0]:
            try:
                self._asked = kernel, sia.run("project", "try", "--help")
            except SiaFailed as e:
                self._asked = kernel if e.code == UNKNOWN else None, ""
        return self._asked[1]

    # ---------- connecting ----------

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
        if e.code and not dry:
            return {"status": 502, "said": said, "error": said["says"]}
        check = given.get("check") or known.home["about"].get(said["name"], {}).get("check")
        return {"status": 200, "said": said, "tries": bool(said["steps"] and check != NO_TESTS and self._help(known.sia)), "saves": bool(said["holds"] and KNOWS_SAVES.search(self._help(known.sia)))}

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
        if done.get("tries"):
            self._begin(known.sia, done["said"]["name"])  # now, so that it does not matter whether the page is still there
        self._changed(known.sia)
        return done

    def commit(self, known, given):
        if known.setup:
            return _not_ready(known.setup)
        try:
            args = first_commit(_in_full(given, self._user_home))
        except Refused as e:
            return {"status": 400, "error": str(e)}
        now = self.look(known, given)
        said = now.get("said")
        if not said:
            return now
        if said["needs"] == "commit" and _files_of(said["holds"]) != _files_of(given.get("holds")):
            return {"status": 409, "said": said, "error": OTHER_FILES}
        printed, e = self._answer(known.sia, [*args, "--json"], CONNECT_SECONDS)
        said = None if e.late else _object_in(printed, MADE)
        if said is None:
            return {"status": 504 if e.late else 502, "error": _why(e), "unsure": True}
        return {"status": 200, "made": said["made"], "says": said["says"]} if e.code is None else {"status": 502, "error": said["says"] or f"{NO_ANSWER}."}

    # ---------- a connected project ----------

    def _begin(self, sia, name, anew=False):
        """The try that goes on for this project, or else a new one, as a Source. With `anew` another one follows the one that goes on: that began too early."""
        with self._lock:
            tries = self._tries.setdefault(name, Source())
            if anew and tries.asks:
                in_background(lambda: tries.anew(lambda: self._try(sia, name)))
            else:
                tries.look(lambda: self._try(sia, name))
            return tries

    def _try(self, sia, name):
        """What came of one try. SIA is asked what it says of its projects before anybody hears of it, so the page has both at once."""
        try:
            printed, e = self._answer(sia, ["project", "try", name, "--json"], TRY_SECONDS, self._held)
            if e.late:
                return {"passed": None, "says": TRY_STOPPED, "notes": []}
            said = _object_in(printed, TRIED)
            if said is None:
                raise Unread(_why(e))
            return {"passed": said["passed"], "says": said["says"], "notes": said.get("notes", [])}
        finally:
            self._changed(sia)

    def trying(self):
        with self._lock:
            return [name for name, tries in self._tries.items() if tries.asks]

    def _refused(self, known, given):
        """Why nothing can be done with the project that the page named, or None."""
        if known.setup:
            return _not_ready(known.setup)
        name = given.get("name") if isinstance(given, dict) else None
        return None if text(name) and name in known.home["about"] else {"status": 409, "error": NOT_HERE}

    def try_tests(self, known, given):
        refused = self._refused(known, given)
        if refused:
            return refused
        name = given["name"]
        with self._lock:
            tries = self._tries.get(name) if given.get("goesOn") else None
        tries = tries or self._begin(known.sia, name)
        tries.wait(self._hold)
        if tries.asks:
            return {"status": 200, "goesOn": True}
        heard = tries.heard  # and not what wait() gave: the end can have come right after that
        return {"status": 502, "error": heard.error} if heard.error else {"status": 200, **heard.value}

    def bring(self, known, given):
        refused = self._refused(known, given)
        if refused:
            return refused
        act, runs = given.get("act", "bring"), [given["run"]] if "run" in given else []
        if act not in ("bring", "leave-out", "offer") or len(runs) != (act != "bring") or not all(text(run) and RUN.fullmatch(run) for run in runs):
            return {"status": 400, "error": "SIA has no change of this name."}
        printed, e = self._answer(known.sia, ["project", act, given["name"], *runs, "--json"], SECONDS)
        said = None if e.late else _object_in(printed, BROUGHT)
        if said is None and e.code == UNKNOWN:
            return {"status": 409, "error": NO_BRING}
        tries = said is not None and said.get("untested", False)
        if tries:
            self._begin(known.sia, given["name"], anew=True)  # as in connect()
        self._changed(known.sia)
        if said is None:
            return {"status": 504 if e.late else 502, "error": _why(e), "unsure": True}
        return {"status": 200, "all": e.code is None, "brought": said["brought"], "says": said["says"], **({"tries": True} if tries else {})}

    def _has_it(self, sia, args, too_old=""):
        """Has SIA do this, and gives what it said. `too_old` stands for the reason of a SIA that does not know the command: it prints none."""
        try:
            printed = sia.run("project", *args, seconds=self._seconds or SECONDS)
        except SiaFailed as e:
            if e.late:
                return {"status": 504, "error": _why(e), "unsure": True}
            if e.code == UNKNOWN:
                return {"status": 409, "error": e.printed.strip() or too_old or _why(e)}
            return {"status": 502, "error": _why(e)}
        self._changed(sia)
        return {"status": 200, "result": said_of(printed)}

    def goal(self, known, given):
        refused = self._refused(known, given)
        if refused:
            return refused
        try:
            return self._has_it(known.sia, ["goal", given["name"], words(given.get("text"), "The goal")])
        except Refused as e:
            return {"status": 400, "error": str(e)}

    def saves(self, known, given):
        refused = self._refused(known, given)
        if refused:
            return refused
        on = given.get("on")
        return self._has_it(known.sia, ["saves", given["name"], "yes" if on else "no"], NO_SAVES) if isinstance(on, bool) else {"status": 400, "error": "Say whether SIA saves versions of the folder."}

    def remove(self, known, given):
        refused = self._refused(known, given)
        if refused:
            return refused
        name = given["name"]
        said = self._has_it(known.sia, ["remove", name], NO_REMOVE)
        with self._lock:
            if said["status"] == 200 and name in self._tries and not self._tries[name].asks:
                del self._tries[name]
        return said
