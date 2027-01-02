"""The parts that the page makes its state of, and that nobody waits for them. What the page makes of them is in test/state.test.js."""
import json
import os
import queue
import time

from server.app import Known
from server.desk import Desk, told
from server.for_tests import InFolder, SaysSia, put
from server.home import read_home
from server.issues import Issues
from server.records import Records
from server.source import Heard, Source

LIVE = {"generated_at": "2026-12-14T10:00:00+08:00", "window": {"start": "x"}, "seats": [{"id": 1, "state": "busy", "segments": [1], "current": {"a": 1}}], "runs": [{"id": "a-0002", "state": "waiting"}]}
INBOX = {"items": [], "handed_up": []}


class NoFolders:
    def __init__(self):
        self.hurried, self.looked = 0, 0

    def sooner(self):
        self.hurried += 1

    def look(self, projects, live, unseen=False):
        self.looked += not unseen
        return {"my-app": Heard({"runs": [], "own": None}, 5.5)}


class Queues(Issues):
    """`looked`: how often it was asked for a page that somebody sees."""
    looked = 0

    def of(self, queue, unseen=False):
        self.looked += not unseen
        return super().of(queue, unseen)

    def pulls(self, live, unseen=False):
        self.looked += not unseen
        return super().pulls(live, unseen)


class Doing:
    """What goes on, which is never heard."""

    def __init__(self):
        self.waited, self.hurried, self.asked = [], 0, []

    def look(self, sia, live=None):
        self.asked.append("look" if sia else "heard")
        return Heard({"runs": {}, "closed": None})

    def wait(self, seconds):
        self.waited.append(seconds)
        self.asked.append("wait")

    def sooner(self):
        self.hurried += 1
        self.asked.append("sooner")


class Orders:
    def able(self, sia):
        return True


class Meters:
    heard = Heard({"at": 5000}, 5.0)


class DeskTest(InFolder):
    def setUp(self):
        self.root = self.temp()
        self.home = self.home_with({"github": {"kind": "local"}, "projects": {"my-app": {"repo": "local/my-app"}}}, os.path.join(self.root, "home"))
        self.live = put(os.path.join(self.root, "live.json"), LIVE)
        self.sia = SaysSia(self.home)
        self.sia.says = INBOX
        self.doing, self.folders = Doing(), NoFolders()
        self.desk = self.made()

    def made(self, **how):
        self.issues = Queues({})
        return Desk(records=Records(self.live), issues=self.issues, orders=Orders(), folders=self.folders, doing=self.doing, meters=Meters(), **how)

    def known(self, sia="there"):
        return Known(read_home(self.home), self.sia if sia else None, "sia --home h", None, [], None if sia else {"text": "It lacks SIA."})

    def parts(self, sia="there", **how):
        return self.desk.parts(self.known(sia), chooser=False, opens=True, trying=[], **how)

    def test_each_part_is_there_as_it_was_read_and_a_page_gets_only_the_ones_that_it_does_not_have(self):
        parts = self.parts()
        self.assertEqual(list(parts), ["home", "live", "issues:sia", "approvals:sia", "inbox", "pulls", "folders:my-app", "doing", "meters"])
        self.assertEqual({name: heard.error for name, heard in parts.items() if heard.error}, {})
        self.assertEqual((parts["home"].value["able"], parts["home"].value["pause"], parts["home"].value["chooser"]), ({"ask": True, "open": True, "answer": True, "order": True, "connect": True}, None, False))
        first = told(parts, {})
        self.assertTrue(all({"tag", "at", "value", "error"} == set(part) for part in first.values()))
        self.assertEqual(first["folders:my-app"]["at"], 5500)
        again = told(self.parts(), {name: part["tag"] for name, part in first.items()})
        self.assertEqual({name: set(part) for name, part in again.items()}, {name: {"tag", "at"} for name in first})
        put(os.path.join(self.home, "kernel/state/paused.json"), {"since": "2026-12-14T10:00:00+08:00", "why": ""})
        news = told(self.parts(), {name: part["tag"] for name, part in first.items()})
        self.assertEqual([name for name, part in news.items() if "value" in part], ["home"])
        self.assertEqual(news["home"]["value"]["pause"], {"since": "2026-12-14T10:00:00+08:00", "why": None})

    def test_a_round_of_the_export_that_found_nothing_new_is_no_news(self):
        before = self.parts()["live"]
        self.assertEqual((before.value["seats"], "window" in before.value), ([{"id": 1, "state": "busy"}], False))
        put(self.live, {**LIVE, "generated_at": "2026-12-14T10:00:10+08:00", "window": {"start": "y"}, "seats": [{**LIVE["seats"][0], "segments": [1, 2], "current": None}]})
        after = self.parts()["live"]
        self.assertEqual((after.tag, after.at), (before.tag, "2026-12-14T10:00:10+08:00"))

    def test_records_that_are_not_there_or_cannot_be_read_are_said(self):
        os.remove(self.live)
        self.assertEqual(self.parts()["live"].error, "The data about SIA's Runs is not there yet.")
        for broken in ("{oops", "[]", "[" * 100_000, *({**LIVE, key: said} for key in ("runs", "older_runs", "orders") for said in ([None], [LIVE["runs"][0], 5], {}))):
            put(self.live, broken)
            live = self.parts()["live"]
            self.assertRegex(live.error or "", "^The data about SIA's Runs could not be read: ", broken)
            self.assertIsNone(live.value)
        put(self.live, {**LIVE, "runs": None, "orders": []})
        self.assertIsNone(self.parts()["live"].error, "none yet is no trouble")

    def test_a_number_that_no_page_can_read_is_not_known_and_takes_nothing_else_with_it(self):
        put(self.live, json.dumps(LIVE).replace('"id": 1', '"id": 1e999'))
        self.assertEqual(told(self.parts(), {})["live"]["value"]["seats"], [{"id": None, "state": "busy"}])

    def test_what_a_person_has_just_answered_does_not_show_again(self):
        answers = queue.Queue()
        self.sia.says = lambda *asked: answers.get(timeout=10)
        answers.put(INBOX)
        self.parts()
        self.parts()
        self.assertEqual(len(self.sia.asked), 1, "it is asked at most every ten seconds")
        self.desk.sooner()
        answers.put({"items": [], "handed_up": [{"number": 1, "at": "", "by": "kernel", "text": "New."}]})
        self.assertEqual(self.parts()["inbox"].value["handedUp"][0]["text"], "New.")

    def test_only_the_first_answer_waits_for_what_goes_on(self):
        for _ in range(3):
            self.parts()
        self.assertEqual(self.doing.waited, [3])

    def test_who_comes_back_to_the_page_gets_what_this_computer_says_now(self):
        self.parts()
        self.parts()
        self.sia.says = {"items": [], "handed_up": [{"number": 1, "at": "", "by": "kernel", "text": "New."}]}
        self.desk.back(self.known())
        self.assertEqual((self.doing.hurried, self.folders.hurried), (1, 1))
        self.assertEqual(self.doing.asked[-1], "look", "it is asked at once, so there is an answer to wait for")
        self.assertEqual(self.parts()["inbox"].value["handedUp"][0]["text"], "New.")
        self.parts()
        self.assertEqual(self.doing.waited, [3, 3], "the first answer after that waits too")

    def test_a_page_that_nobody_sees_is_told_from_one_that_somebody_sees_wherever_github_or_a_folder_is_asked(self):
        looked = lambda: (self.issues.looked, self.folders.looked)
        self.parts()
        before = looked()
        self.assertEqual(before, (2, 1), "the issues of its one queue and the pull requests, and the folders")
        self.parts(unseen=True)
        self.assertEqual(looked(), before)

    def test_a_page_that_nobody_sees_has_sia_asked_only_when_sia_wrote_something_and_gets_what_is_known(self):
        self.desk = self.made(inbox=Source())  # for a page that is seen it takes no rest
        seen = self.parts()
        asked = lambda: (self.sia.asked.count("inbox --json"), self.doing.asked.count("look"), self.folders.looked)
        self.assertEqual(asked(), (1, 1, 1))
        for _ in range(3):
            unseen = self.parts(unseen=True)
        self.assertEqual(asked(), (2, 1, 1), "once, because nobody knows what SIA wrote before the first of them")
        self.assertEqual({name: heard.tag for name, heard in unseen.items()}, {name: heard.tag for name, heard in seen.items()})
        self.sia.says = {"items": [], "handed_up": [{"number": 1, "at": "", "by": "kernel", "text": "New."}]}
        for k, wrote in enumerate(("kernel/records/events.jsonl", "kernel/channel/inbox.json")):
            put(os.path.join(self.home, wrote), "{}")
            for _ in range(2):
                self.assertEqual(self.parts(unseen=True)["inbox"].value["handedUp"][0]["text"], "New.")
            self.assertEqual(asked(), (3 + k, 1, 1), wrote)

    def test_without_sia_the_inbox_says_why_and_a_home_that_cannot_be_read_has_nothing_but_that(self):
        parts = self.parts(sia=None)
        self.assertRegex(parts["inbox"].error, "^The console does not know where SIA's own program is")
        self.assertEqual((parts["home"].value["able"], self.sia.asked), ({"ask": True, "open": True}, []))
        put(os.path.join(self.home, "kernel/config.json"), "{oops")
        parts = self.parts()
        self.assertEqual(list(parts), ["home"])
        self.assertIn("is not valid JSON", parts["home"].value["error"])

    def test_a_home_with_nothing_new_costs_next_to_nothing(self):
        runs = [{"id": f"a-{k}", "state": "succeeded", "title": "x" * 400} for k in range(750)]
        put(self.live, {**LIVE, "runs": runs})
        put(os.path.join(self.home, "kernel/state/local-queue.json"), {"issues": {str(k): {"number": k, "title": "x", "body": "y" * 4000, "labels": [], "state": "open", "blocked_by": []} for k in range(1, 501)}})
        have = {name: part["tag"] for name, part in told(self.parts(), {}).items()}
        took = []
        for _ in range(10):
            began = time.perf_counter()
            self.assertFalse([name for name, part in told(self.parts(), have).items() if "value" in part])
            took.append(time.perf_counter() - began)
        self.assertLess(sorted(took)[5], 0.02)
