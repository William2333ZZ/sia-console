"""The page's server without its socket: every address of it, what each one checks, and what it answers. docs/design.md has the shapes."""
import glob
import hashlib
import os
import queue
import re
import secrets
import sys
import threading
import time
from base64 import urlsafe_b64encode
from collections import OrderedDict
from dataclasses import dataclass, replace

from server import chat as chats
from server.changes import Changes, is_run
from server.chooser import Chooser
from server.commands import ON_ITEM, ON_ORDER, ORDER_BODY_MAX, TEXT_MAX, Refused, order_request, shell_word, sia_command
from server.connect import HOLD, Connector
from server.context import status_text, system_prompt, turn_prompt
from server.desk import Desk, told
from server.doing import Doing
from server.exporter import Exporter
from server.files import UNREADABLE, private_folder, read_file
from server.github import SIGN_IN, create_issue, fetch_goal, fetch_open_issues, fetch_repositories
from server.home import read_home, setup_needed
from server.inbox import OldSia, click_problem, read_inbox
from server.issues import Issues, order_name, why_unreadable
from server.leader import leader_args, run_leader
from server.meters import Meters
from server.orders import Orders
from server.programs import Held, child_env, has_program
from server.records import Records
from server.renew import CALM, OPEN, Acts, Renewal
from server.shape import as_json, digest_of, text
from server.sia import SECONDS, UNKNOWN, Sia, SiaFailed, said_of
from server.source import Line, Unread, in_background
from server.terminal import log_fault
from server.unused import Unused
from server.web import HOST, KEY_HEADER, TYPES, Answer, is_own, same_key, say
from server.worktrees import Folders

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TURN_SECONDS = 10 * 60
TALK_MAX = 2 * TEXT_MAX + ORDER_BODY_MAX  # a wish, an answer to the leader, and its draft
ENDS_KEPT = 500

NEEDS_LINK = "This page opens only with its link. The link is in the terminal where the page was started. You can also run the same command again: it shows a link that works."
# For a page that a click started, as no terminal shows its link. The words for finding the app are those of FIND_APP in src/parts.js
FIND_APP = "press ⌘ and Space, type SIA, and press Enter" if sys.platform == "darwin" else "open the list of your apps and type SIA"
NEEDS_CLICK = f"This page opens only with its link. Click SIA among your apps, and it opens with a link that works. To find it, {FIND_APP}."
LOAD_AGAIN = "SIA's page was updated. Load it again to go on; what you wrote stays."
REFUSED = {"invalid": "This card is malformed and cannot be filed.", "discarded": "This card was discarded.", "filing": "Filing now, wait a moment."}

PAGE_FILE = re.compile(r"/src/(?:styles/)?[a-z0-9-]+\.(?:js|css)")
CARD = re.compile(r"/api/proposals/(p-[0-9a-f-]{36})/(file|discard)")
COMMAND = re.compile(r"/api/(?:waiting/(answer|accept|reject|stop|start|resume|order)|order/(approve|drop|hold|back|first)|(pause))")
CONNECT = re.compile(r"/api/(connect)(?:/(folder|repositories|look|commit|try|goal|bring|saves|remove))?")
JSON_TYPE = re.compile(r"application/json\b")


@dataclass(frozen=True)
class Known:
    """What the console works with right now. The home is read again for each request, so a project connected later is there."""

    home: dict
    sia: "Sia | None"  # None: no command can run, and `setup` says why
    typed: "str | None"  # what a person types where a text says `sia`
    goal_repo: "str | None"
    places: list
    setup: "dict | None"


class Ends:
    """What became of the commands that a page sent, by the name that it gave each: how it ended, or None while SIA is at it."""

    def __init__(self):
        self._lock = threading.Lock()
        self._ends = OrderedDict()

    def keep(self, name, end):
        if not text(name) or not name or len(name) > 80:
            return
        with self._lock:
            self._ends[name] = end
            if len(self._ends) > ENDS_KEPT:
                self._ends.popitem(last=False)

    def of(self, names):
        with self._lock:
            return {n: self._ends[n] for n in names if text(n) and n in self._ends}


@dataclass
class Turn:
    """What the leader writes just now."""

    partial: str = ""


class Chat:
    """The talk with the leader, which is on the disk after each change. Any thread may change it, one after the other."""

    def __init__(self, file):
        self._file, self._lock = file, threading.RLock()
        self._chat = chats.load_chat(file)
        chats.save_chat(file, self._chat)
        self.turn = None

    @property
    def now(self):
        return self._chat

    def _set(self, chat, *, done=False):
        """Nothing begins that the disk does not take. What is `done` by then is known all the same, and is written with the next change."""
        try:
            chats.save_chat(self._file, chat)
        except OSError:
            if not done:
                raise
            log_fault()
        self._chat = chat

    def _with(self, message):
        return {**self._chat, "messages": [*self._chat["messages"], message]}

    def begin(self, message, answer):
        """Whether a turn of the leader began: `answer(turn)` goes on beside this, to its end(). False while it still writes."""
        with self._lock:
            if self.turn:
                return False
            turn = Turn()
            self._set(self._with(message))
            in_background(lambda: answer(turn))
            self.turn = turn
            return True

    def end(self, message, session):
        """`session` is what this turn went on in, as { key of the chat: name }, or {} when Claude named none."""
        with self._lock:
            self._set({**self._with(message), **session}, done=True)
            self.turn = None

    def card(self, id):
        return next((p for m in self._chat["messages"] for p in m.get("proposals") or [] if p.get("id") == id), None)

    def step(self, id, event, **patch):
        """The card before and after this step; after it is None when the card cannot do that now, and both are when there is no such card."""
        with self._lock:
            card = self.card(id)
            after = card and chats.step(card, event, **patch)
            if after:
                self._set({**self._chat, "messages": [{**m, "proposals": [after if p is card else p for p in m["proposals"]]} if card in (m.get("proposals") or []) else m for m in self._chat["messages"]]}, done=event in ("filed", "failed"))
            return card, after


def _failed(e):
    """What went wrong with a command. One that SIA or GitHub had and did not answer in time is not known to have failed."""
    late = getattr(e, "late", False)
    return {"status": 504 if late else 502, "error": str(e), **({"unsure": True} if late else {})}


def _page_now():
    """Stands for the files that a tab is made of. A tab that hears of others than its own loads itself again (src/main.js)."""
    made = hashlib.sha256()
    for file in ["index.html", *sorted(glob.glob("src/**/*.*", root_dir=ROOT, recursive=True))]:
        with open(os.path.join(ROOT, file), "rb") as f:
            made.update(f"{file}\0".encode() + f.read() + b"\0")
    return made.hexdigest()[:16]


class App:
    """`options` are what start_options() gives. `key`: the one of the page whose place this one takes. `beside`: where a clone of SIA may be (see
    read_home). `seconds`, how long one of SIA's commands may take, `hold`, how long a request waits for a try of a project's tests, `platform`,
    `machine` (machine.py) and `clock` are for tests. `ends` is called when nobody asked for as long as `untilUnused` says."""

    def __init__(self, options, *, env, key="", beside=None, seconds=None, hold=HOLD, platform=sys.platform, machine=None, clock=time.monotonic, ends=lambda: None):
        self._options, self._beside, self._seconds = options, beside, seconds or SECONDS
        self._home, self._state = options["home"], options["stateDir"]
        self._env, self._started_with = child_env(env, options["proxy"]), env
        self._leader_dir = os.path.join(self._state, "leader")
        private_folder(self._leader_dir)
        self._chat = Chat(os.path.join(self._state, "chat.json"))
        # The server has it in memory only; AGENTS.md says who else keeps it. It begins with what stands for this home (src/key.js)
        ours = digest_of(os.path.realpath(self._home))[:12]
        self.key = key if re.fullmatch(f"{ours}-[A-Za-z0-9_-]{{43}}", key) else f"{ours}-{urlsafe_b64encode(secrets.token_bytes(32)).decode().rstrip('=')}"
        self.port = 0
        self._held = Held()
        self._records = Records(options["liveJson"])
        self._issues = Issues(self._env)
        self._orders = Orders(self._issues)
        doing = Doing(self._held)
        self._folders = Folders(self._home, self._env, self._held)
        self._meters = Meters(self._home, os.path.join(self._state, "meters.json"), self._records.at_work, machine=machine)
        self._desk = Desk(records=self._records, issues=self._issues, orders=self._orders, folders=self._folders, doing=doing, meters=self._meters)
        self._changes = Changes()
        self._chooser = Chooser(self._env, self._held, screen=env, platform=platform)
        self._connector = Connector(env.get("HOME") or os.path.expanduser("~"), self._held, doing.anew, seconds=seconds, hold=hold)
        self._in_turn = Line()  # a page that closes sends all its moves at once
        self._at_projects = Line()  # beside the commands: an answer to a question does not wait until a project is looked at
        self._ends = Ends()
        every = options["exportSeconds"]
        self._exporter = Exporter(self._home, options["liveJson"], every, options["exportArgs"], self._env, self._held, written=self._records.heard) if every > 0 else None
        self._page = _page_now()
        self._acts = Acts(clock)
        self.unused = Unused(options["untilUnused"], ends) if options["untilUnused"] else None
        self.renewal = Renewal(self._version, self._is_calm, self._renew) if self.unused else None

    def start(self):
        if self._exporter:
            self._exporter.start()
        if self.unused:
            self.unused.start()
            self.renewal.start()
        self._meters.start()
        self._desk.start(self._known())

    def stop(self):
        """Ends the programs that must not outlive the server."""
        if self._exporter:
            self._exporter.stop()
        self._meters.stop()
        self._held.end()

    def _version(self):
        sia = self._known().sia
        return sia and sia.kernel()

    def _is_calm(self):
        """The server can end now, and cuts nothing off. A tab is open, or the next page would live on for nobody."""
        return self._acts.rest() > CALM and self.unused.seconds() < OPEN and self._chat.turn is None and not self._connector.trying()

    def _renew(self):
        """With what this page was started with: the next one gets it from there."""
        sia = self._known().sia
        return sia and replace(sia, env=self._started_with).renew()

    def _known(self):
        home = read_home(self._home, self._beside)
        program = self._options["sia"] or home["sia"]
        setup = setup_needed(home, program)
        repos = self._options["orderRepos"]
        return Known(
            home=home,
            sia=None if setup else Sia(program, self._home, self._env),
            typed=f"{shell_word(program)} --home {shell_word(self._home)}" if program else None,
            goal_repo=self._options["goalRepo"] or home["goalRepo"],
            places=home["places"] if repos is None else [{"id": repo, "name": repo, "where": repo, "labels": []} for repo in repos],
            setup=setup,
        )

    # ---------- who may ask what ----------

    def answer(self, asked):
        host = asked.headers.get("host")
        if host == f"localhost:{self.port}" and asked.path == "/":
            return Answer(307, headers={"Location": f"http://{HOST}:{self.port}/"})
        if not is_own(asked.method, host, asked.headers.get("origin"), self.port):
            return say(403, {"error": "Only requests from this page on this computer are accepted."})
        # The page itself, which knows nothing of the home. Only this is served without the key
        page = "/index.html" if asked.path == "/" else asked.path if asked.path == "/index.html" or PAGE_FILE.fullmatch(asked.path) else None
        if page is None:
            if not same_key(asked.headers.get(KEY_HEADER), self.key):
                return say(401, {"error": NEEDS_CLICK if self.unused else NEEDS_LINK})
            if self.unused:
                self.unused.used()
        if asked.path.startswith("/api/"):
            return self._api(asked)
        if asked.method not in ("GET", "HEAD"):
            return say(405, {"error": "Method not allowed."})
        file = ROOT + page if page else self._options["liveJson"] if asked.path == "/data/live.json" else None
        try:
            with open(file or "", "rb") as f:
                return Answer(200, f.read(), {"Content-Type": TYPES[os.path.splitext(page or asked.path)[1]]})
        except OSError:
            return say(404, {"error": "No such file."})

    def _api(self, asked):
        path = asked.path
        if asked.method == "GET" and path == "/api/chat":
            turn = self._chat.turn
            return say(200, {"leader": has_program("claude", self._env), "messages": self._chat.now["messages"], "busy": turn is not None, "partial": turn.partial if turn else ""})
        if asked.method == "GET" and path == "/api/export":
            return say(200, {"enabled": True, **self._exporter.status()} if self._exporter else {"enabled": False})
        card, command, connect = CARD.fullmatch(path), COMMAND.fullmatch(path), CONNECT.fullmatch(path)
        if not card and not command and not connect and path not in ("/api/chat", "/api/desk", "/api/changes"):
            return say(404, {"error": "No such endpoint."})
        if asked.method != "POST":
            return say(405, {"error": "Method not allowed."})
        if not JSON_TYPE.match(asked.headers.get("content-type", "")):
            return say(415, {"error": "The request must be JSON."})
        try:
            body = asked.json()
        except ValueError:
            return say(400, {"error": "The request is not valid JSON."})
        if path == "/api/desk":
            return self._whole(body)
        if path == "/api/changes":
            run = body.get("run") if isinstance(body, dict) else None
            return say(200, self._changes.read(self._known().sia, run)) if is_run(run) else say(400, {"error": "Name a Run, such as a-0012."})
        with self._acts:
            if command:
                return self._command(command[1] or command[2] or command[3], body)
            if connect:
                return self._connect(connect[2] or connect[1], body, asked.gone)
            if card:
                return self._file(card[1]) if card[2] == "file" else self._discard(card[1])
            return self._turn(body)

    def _whole(self, body):
        """Everything that the page makes its state of (desk.py). The page says what it has of that already."""
        asked = body if isinstance(body, dict) else {}
        have, moves = asked.get("have", {}), asked.get("moves")
        if not isinstance(have, dict):  # how a page from before this server asks
            return say(409, {"error": LOAD_AGAIN})
        known = self._known()
        if asked.get("back") is True:
            self._desk.back(known)
        parts = self._desk.parts(known, chooser=self._chooser.can(), trying=self._connector.trying(), unseen=asked.get("unseen") is True)
        return say(200, {
            "now": round(time.time() * 1000), "page": self._page, "parts": told(parts, have),
            **({"became": self._ends.of(moves)} if isinstance(moves, list) else {}), **({"endsUnused": True} if self.unused else {}),
        })

    # ---------- the leader ----------

    def _turn(self, body):
        words, whole = (body[key].strip() if isinstance(body, dict) and text(body.get(key)) else "" for key in ("text", "whole"))
        if not words or max(len(words), len(whole)) > TALK_MAX:
            return say(400, {"error": f"Say something ({TALK_MAX} characters at most)."})
        project = body["project"] if text(body.get("project")) else ""
        events = queue.SimpleQueue()
        owner = {"id": chats.new_id("m"), "role": "owner", "at": chats.local_iso(), "text": words}
        events.put({"type": "owner", "message": owner})

        def answer(turn):  # to its end, whether or not somebody still listens
            def heard(piece):
                turn.partial += piece
                events.put({"type": "delta", "text": piece})

            try:
                message, session = self._reply(words, whole, project, heard)
            except Exception:
                log_fault()
                message, session = {"id": chats.new_id("m"), "role": "leader", "at": chats.local_iso(), "text": "", "proposals": [], "error": "Server error."}, {}
            self._chat.end(message, session)
            events.put({"type": "done", "message": message})

        def pieces():
            while True:
                event = events.get()
                yield as_json(event) + b"\n"
                if event["type"] == "done":
                    return

        if not self._chat.begin(owner, answer):
            return say(409, {"error": "SIA is still writing. Send this when it has finished."})
        return Answer(200, pieces(), {"Content-Type": TYPES[".ndjson"]})

    def _reply(self, words, whole, project, heard):
        """The leader's message, and the session that it is in. What stays on this computer has one of its own, in which the leader has no planning
        repository and no place on GitHub. In the other one it hears of no project on this computer. It gets the whole talk in place of the words where
        its session is not the one of the turn before, and so never heard how the talk began."""
        known = self._known()
        stays = chats.kept_here(project, known.places)
        repo, session = (None, "hereSessionId") if stays else (known.goal_repo, "sessionId")
        places = [p for p in known.places if (p["where"] is None) == bool(stays)]
        named = None if stays else [p["id"] for p in known.home["places"] if p["where"] is not None]
        goal, issues = self._both(lambda: {"text": fetch_goal(repo, self._env)}, lambda: {"list": fetch_open_issues(repo, self._env)}) if repo else (None, None)
        chat = self._chat.now
        words = words if chat.get(session) and chat.get("last") == session else whole or words
        args = leader_args(prompt=turn_prompt(at=chats.local_iso(), goal_repo=repo, goal=goal, issues=issues, status=self._status(named), words=words), system=system_prompt(repo, places),
                           session_id=chat.get(session), model=self._options["model"], read_dirs=self._options["readDirs"])
        said = run_leader(args, cwd=self._leader_dir, env=self._env, seconds=TURN_SECONDS, heard=heard)
        shown, cards = chats.parse_reply(said["text"], repo, known.places, stays)
        return {"id": chats.new_id("m"), "role": "leader", "at": chats.local_iso(), "text": shown, "proposals": [{"id": chats.new_id("p"), **card} for card in cards], **({"error": said["error"]} if said["error"] else {})}, {session: said["session_id"], "last": session} if said["session_id"] else {}

    @staticmethod
    def _both(*reads):
        """What each of them gives, or { error }, read at the same time."""
        got = [None] * len(reads)

        def read(k):
            try:
                got[k] = reads[k]()
            except Exception as e:
                got[k] = {"error": str(e) if isinstance(e, Unread) else "the answer is not what it should be"}

        threads = [threading.Thread(target=read, args=(k,), daemon=True) for k in range(len(reads))]
        for t in threads:
            t.start()
        for t in threads:
            t.join()
        return got

    def _status(self, named):
        try:
            return {"text": status_text(read_file(self._options["liveJson"]), time.time(), named)}
        except FileNotFoundError:
            return {"error": f"no {self._options['liveJson']}"}
        except UNREADABLE as e:
            return {"error": why_unreadable(e)}

    # ---------- its cards ----------

    def _file(self, id):
        card = self._chat.card(id)
        if card is None:
            return say(404, {"error": "No such card."})
        if card["status"] == "filed":
            return say(200, {"proposal": card})
        if chats.step(card, "file") is None:
            return say(409, {"error": REFUSED.get(card["status"], "This card cannot be filed now."), "proposal": card})
        known = self._known()
        target, labels = chats.KINDS.get(card.get("kind"), (None, []))
        # Filed only where the card said, and only while that is still a place to file to
        place = {"where": known.goal_repo, "labels": []} if target == "goal" else next((p for p in known.places if target and p["id"] == card.get("repo")), None)
        where = chats.card_target(card)
        if place is None or place["where"] != where:
            return say(409, {"error": f"{where or card.get('repo')} is no longer on the allowed list, so this cannot be filed.", "proposal": card})
        card, filing = self._chat.step(id, "file")
        if filing is None:  # another request was faster
            return say(409, {"error": REFUSED.get(card["status"], "This card cannot be filed now."), "proposal": card})
        try:
            filed = self._file_at(known, place, card["title"], card["body"], [*labels, *place["labels"]])
        except Exception as e:
            if not isinstance(e, Unread):
                log_fault()
            return say(502, {"proposal": self._chat.step(id, "failed", error=str(e) if isinstance(e, Unread) else "Server error.")[1]})
        return say(200, {"proposal": self._chat.step(id, "filed", **filed, filedAt=chats.local_iso())[1]})

    def _discard(self, id):
        card, after = self._chat.step(id, "discard")
        if card is None:
            return say(404, {"error": "No such card."})
        return say(200, {"proposal": after}) if after else say(409, {"error": REFUSED.get(card["status"], "This card is already filed."), "proposal": card})

    def _file_at(self, known, place, title, body, labels):
        """Files one issue or Order. In a repository: { url, number }. In the home itself: { said }, what `sia` answered."""
        if place["where"] is not None:
            try:
                return create_issue(place["where"], title, body, labels, self._env)
            finally:
                self._issues.sooner(place["where"])
        if known.setup:
            raise Unread(f"{known.setup['text']} {known.setup['command']}")
        return {"said": said_of(known.sia.add_order(self._state, place, title, body, self._seconds))}

    # ---------- the person's commands ----------

    def _command(self, action, body):
        name = body.get("move") if isinstance(body, dict) else None
        self._ends.keep(name, None)

        def run():
            return self._file_order(body) if action == "order" else self._run(action, body)

        try:
            end = run() if action == "stop" else self._in_turn.run(run)  # to stop everything waits for nothing
        except Exception:
            log_fault()
            end = {"status": 500, "error": "Server error.", "unsure": True}
        self._ends.keep(name, end)
        return say(end["status"], {k: v for k, v in end.items() if k != "status"})

    def _file_order(self, body):
        """Files an Order, and approves it when the person said that work starts: { status, result, order } or { status, error }. `order` is SIA's name for
        it, or None when that is not known."""
        known = self._known()
        try:
            asked = order_request(body, known.places)
        except Refused as e:
            return {"status": e.status, "error": str(e)}
        place, starts = asked["place"], body.get("approve") is True
        if (place["where"] is None or starts) and known.setup:
            return {"status": 409, "error": f"{known.setup['text']} {known.setup['command']}"}
        digest = digest_of([asked["title"], asked["body"]])
        try:
            filed = self._file_at(known, place, asked["title"], asked["body"], place["labels"])
        except Unread as e:
            return _failed(e)
        order, home_queue = None, next((q for q in known.home["queues"] if place["id"] in q["projects"]), None)
        if home_queue:
            try:
                order = order_name(home_queue, filed["number"]) if "number" in filed else self._issues.name_of(home_queue, digest)
            except Unread:
                pass  # it is filed, and only its name is not known
        said = {"order": order, **({"url": filed["url"]} if "url" in filed else {})}
        if not starts:
            return {"status": 200, "result": filed.get("said") or f"Filed {place['where']}#{filed['number']}. It is not approved: it has to be approved before work starts.", **said}
        approved = self._run("approve", {"order": order, "digest": digest}) if order else {"status": 502, "error": "The page could not tell its number."}
        if approved.get("unsure"):
            return {**approved, "error": f"It is filed as {order}. {approved['error']}", **said}
        if "error" in approved:
            return {"status": 502, "error": f"It is filed{f' as {order}' if order else ''}, and it waits for a yes: SIA did not start it. {approved['error']}", **said}
        return {"status": 200, "result": approved["result"], **said}

    def _run(self, action, body):
        """Runs one of SIA's commands for a click that still counts: { status, result } or { status, error }."""
        try:
            args = sia_command(action, body)
        except Refused as e:
            return {"status": e.status, "error": str(e)}
        known = self._known()
        if known.setup:
            return {"status": 409, "error": f"{known.setup['text']} {known.setup['command']}"}
        if action == "resume" and (self._records.heard().value or {}).get("running") is False:
            return {"status": 409, "error": f"SIA is not running. Start it and try again, or let only this one go on, in a terminal: {known.typed} {' '.join(args)}"}
        try:
            try:
                problem = click_problem(read_inbox(known.sia), body["n"], body.get("digest")) if action in ON_ITEM else self._orders.problem(action, body, known.sia, known.home["queues"]) if action in ON_ORDER else None
            except OldSia as e:
                problem = str(e)
            except Unread as e:
                return {"status": 502, "error": f"{str(e).removesuffix('.')}. Nothing was sent."}
            if problem:
                return {"status": 409, "error": problem}
            try:
                result = said_of(known.sia.run(*args, seconds=self._seconds))
            except SiaFailed as e:
                if action == "start" and e.code == UNKNOWN:
                    return {"status": 502, "error": f"SIA cannot be started from here. Start it in a terminal, and leave that open: `{known.typed} serve`"}
                return _failed(e)
            if action in ("start", "stop") and self._exporter:
                self._exporter.anew()  # whether SIA runs stands in the export
            return {"status": 200, "result": result}
        finally:
            self._desk.sooner()

    # ---------- connecting a project ----------

    def _connect(self, what, body, gone):
        if what == "folder":
            said = self._chooser.choose(gone)
        elif what == "repositories":
            said = self._repositories()
        elif what == "try":
            said = self._connector.try_tests(self._known(), body)  # it can take minutes, and the next project does not wait for it
        else:
            do = {"look": self._connector.look, "commit": self._connector.commit, "connect": self._connector.connect, "goal": self._connector.goal, "bring": self._connector.bring, "saves": self._connector.saves, "remove": self._connector.remove}[what]
            said = self._at_projects.run(lambda: do(self._known(), body))
        self._folders.sooner()  # the person repaired something there, or SIA knows another one now
        return say(said["status"], {k: v for k, v in said.items() if k != "status"})

    def _repositories(self):
        """The person's repositories, each with the `project` that SIA has it as, or None. One that only holds SIA's own issues is no project, and is
        left out."""
        home = self._known().home
        project_of = {p["repo"].lower(): name for name, p in home["about"].items() if p["repo"]}
        holds_issues = {q["repo"].lower() for q in home["queues"] if q["repo"]}
        try:
            every = [{**r, "project": project_of.get(r["name"].lower())} for r in fetch_repositories(self._env)]
            return {"status": 200, "repositories": [r for r in every if r["project"] or r["name"].lower() not in holds_issues]}
        except Exception as e:
            if getattr(e, "signed_out", False):
                return {"status": 502, "error": "Your repositories could not be read, because this computer is not signed in to GitHub.", "command": SIGN_IN}
            why = str(e) if isinstance(e, Unread) else "the answer is not what it should be"
            return {"status": 502, "error": f"Your repositories could not be read: {why.removesuffix('.')}."}
