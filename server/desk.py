"""What the page makes its state of (src/state.js): the parts, each as it was read. It answers at once with what is known by now, and only the first
answer waits a moment. The parts:
  home              what the home's settings say, with the queues of its issues, and what this page can have its SIA do
  live              SIA's records (records.py)
  issues:<queue>    the issues of one queue, as GitHub or the home itself has them
  approvals:<queue> SIA's approvals there
  inbox             what waits for the person
  pulls             what became of the pull requests that SIA left to them
  folders:<project> the last look at its worktrees
  doing             what SIA says of now: what goes on, the projects of which it takes no issues, the tests to pass, and its programs without new work
  meters            what the work uses: tokens, and this computer's processor, memory and disk (meters.py)"""
import os

from server.files import UNREADABLE, read_file, which_file
from server.inbox import read_inbox
from server.source import Heard, Source

INBOX_REST = 10
FIRST = 3  # seconds that the first answer waits for what SIA says of its projects: a card on top that comes later pushes away what a person is about to click
WRITES = ("kernel/records/events.jsonl", "kernel/channel/inbox.json")  # where SIA writes each step of its work, and what it asks
NO_SIA = Heard(error="The console does not know where SIA's own program is, so it cannot read the inbox.")


def _pause(home):
    """The person's own pause, { since, why }, while it lasts. The file being there is the pause, whatever is in it."""
    try:
        said = read_file(os.path.join(home, "kernel/state/paused.json"))
    except FileNotFoundError:
        return None
    except UNREADABLE:
        said = None
    said = said if isinstance(said, dict) else {}
    return {"since": said.get("since"), "why": said.get("why") or None}


def _written(home):
    """What tells whether SIA wrote something since."""
    def which(name):
        try:
            return which_file(os.path.join(home, name))
        except OSError:
            return None

    return [which(name) for name in WRITES]


class Desk:
    """Any thread may ask."""

    def __init__(self, *, records, issues, orders, folders, doing, meters, inbox=None, first=FIRST):
        self._records, self._issues, self._orders, self._folders, self._doing, self._meters, self._first = records, issues, orders, folders, doing, meters, first
        self._inbox = inbox or Source(rest=INBOX_REST)
        self._waited = False
        self._wrote = None  # when the last page that nobody sees asked

    def start(self, known):
        """Asks what goes on before a page does."""
        self._doing.look(known.sia)

    def sooner(self):
        """Something was just done, so everything that could show it is asked without the rest."""
        self._inbox.sooner()
        self._issues.sooner()

    def back(self, known):
        """The person comes back to the page, from a terminal perhaps, where they did what it named. So the next answer waits for what this computer
        says now. GitHub keeps its rest: people come back often, and it counts the questions."""
        for source in (self._inbox, self._doing, self._folders):
            source.sooner()
        self._doing.look(known.sia)
        self._waited = False

    def _able(self, known, opens):
        return {"ask": True, "open": opens, **({"answer": True, "order": self._orders.able(known.sia), "connect": True} if known.sia else {})}

    def _waits(self, known):
        """The inbox after the question that is under way: what a person has just answered must not show again."""
        return self._inbox.wait() if known.sia else NO_SIA

    def parts(self, known, *, chooser, opens, trying, unseen=False):
        """Each part by its name, as a Heard. `chooser`: whether this computer has a window for choosing a folder. `opens`: whether it
        can show one. `trying`: the projects whose tests are tried now. `unseen`: for a page that nobody sees, which only has to know what waits. SIA and GitHub are asked for it once SIA wrote
        something, and else every ten minutes (source.py), as somebody can also do something on GitHub. What goes on and the folders are as they were."""
        home = known.home
        about = {**{k: home[k] for k in ("error", "local", "about", "queues")}, "places": known.places, "goalRepo": known.goal_repo, "command": known.typed, "setup": known.setup, "chooser": chooser, "trying": trying}
        if home["error"]:
            return {"home": Heard({**about, "able": self._able(known, opens), "pause": None})}
        if unseen:
            before, self._wrote = self._wrote, _written(home["dir"])
            if self._wrote != before:
                self.sooner()
        if known.sia:
            self._inbox.look(lambda: read_inbox(known.sia), unseen=unseen)
        if not self._waited:
            self._doing.wait(self._first)
            self._waited = True
        able, inbox, live = self._able(known, opens), self._waits(known), self._records.heard()
        folders = self._folders.look([p for q in home["queues"] for p in q["projects"]], live.value, unseen)
        return {
            "home": Heard({**about, "able": able, "pause": _pause(home["dir"])}),
            "live": live,
            **{f"issues:{q['name']}": self._issues.of(q, unseen) for q in home["queues"]},
            **{f"approvals:{q['name']}": self._issues.approvals(q) for q in home["queues"]},
            "inbox": inbox,
            "pulls": self._issues.pulls(live.value, unseen),
            **{f"folders:{name}": heard for name, heard in folders.items()},
            "doing": self._doing.look(None if unseen else known.sia, live.value),
            "meters": self._meters.heard,
        }


def told(parts, have):
    """The parts for a page that has some of them already, `have` being their tags by name: each with its tag and its time, and with its `value` and
    its `error` only when they are not what the page has. A part that is not here is there no more."""
    def one(name, heard):
        at = round(heard.at * 1000) if isinstance(heard.at, float) else heard.at
        return {"tag": heard.tag, "at": at, **({} if have.get(name) == heard.tag else {"value": heard.value, "error": heard.error})}

    return {name: one(name, heard) for name, heard in parts.items()}
