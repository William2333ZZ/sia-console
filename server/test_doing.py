"""What goes on at the stations: when SIA is asked for it, and what is taken from its answer. With the fake `sia` it is in test/desk-server.test.js."""
from server.doing import Doing
from server.for_tests import Hand, InFolder, SaysSia
from server.sia import SiaFailed

STEP = {"does": "reads", "about": ["src/app.js"], "at": 1000.25}
LIVE = {"runs": [{"id": "a-0001", "state": "running"}]}
NEWS = {"steps": 3, "going": [STEP], "last": [], "since": None, "todo": []}
PUBLIC = {"name": "my-app", "repo": "someone/my-app", "since": 1798284401.17, "settled_by": "sia project public my-app yes",
          "why": "someone/my-app is a public repository, so everyone could read what SIA writes there, and SIA writes nothing. If everyone may read what SIA writes there, say so with `sia project public my-app yes`"}
SILENT = {"name": "other", "repo": "someone/other", "since": 1798284500, "why": "Cannot find out whether someone/other is private. It timed out, so SIA writes nothing there for now", "settled_by": ""}
CLOSED = [{"name": "my-app", "repo": "someone/my-app", "since": 1798284401170, "why": "someone/my-app is a public repository, so everyone could read what SIA writes there, and SIA writes nothing.", "settledBy": "project public my-app yes"}]


NOTHING = {"at": None, "runs": {}, "closed": None, "tests": None, "held": None}


def answer(now=NEWS, **more):
    return {"at_work": [{"run": "a-0001", "station": "Implement", "now": now}], **more}


class DoingTest(InFolder):
    def setUp(self):
        self.again()

    def again(self):
        """Another server, with nothing asked yet."""
        self.now, self.asked, self.sia = 100, Hand(), SaysSia(self.temp())
        self.doing = Doing(now=lambda: self.now, start=self.asked)

    def read(self, live=LIVE):
        heard = self.doing.look(self.sia, live)
        return {"at": heard.at, **heard.value}

    def says(self, said):
        self.sia.says = said
        self.asked.answer()

    def fails(self, code):
        self.says(SiaFailed("it failed", code=code))

    def test_it_waits_for_nobody_what_was_heard_last_is_there_at_once_and_the_next_answer_for_the_next_look(self):
        self.assertEqual(self.read(), NOTHING, "which projects are closed is not known, and that is not none")
        self.says(answer())
        self.assertEqual(self.read(), {"at": 100, "runs": {"a-0001": {"steps": 3, "going": [{"does": "reads", "about": ["src/app.js"], "at": 1_000_250}], "last": [], "since": None, "todo": []}}, "closed": [], "tests": None, "held": None})
        self.assertEqual(self.sia.asked, ["status --json"])

    def test_while_a_run_is_at_work_it_asks_at_most_every_ten_seconds_and_never_twice_at_once(self):
        for passed, asked in [(0, 1), (9, 1), (1, 2)]:
            self.now += passed
            self.read()
            self.assertEqual(len(self.asked), asked)
            if asked == 1 and not passed:
                self.says(answer())
        self.now += 25
        self.read()
        self.assertEqual(len(self.asked), 2, "the second one still runs")

    def test_while_none_is_or_nothing_is_known_of_the_runs_it_asks_at_once_and_then_once_a_minute(self):
        for live in (None, {}, {"runs": []}, {"runs": [{"id": "a-0001", "state": "waiting"}, {"id": "a-0002", "state": "succeeded"}]}):
            self.again()
            self.read(live)
            self.assertEqual(len(self.asked), 1)
            self.says(answer())
            for passed, asked in [(59, 1), (1, 2)]:
                self.now += passed
                self.read(live)
                self.assertEqual(len(self.asked), asked, live)

    def test_when_a_run_starts_it_asks_ten_seconds_after_the_last_time_and_not_at_the_end_of_the_minute(self):
        self.read({"runs": []})
        self.says(answer())
        self.now += 9
        self.read()
        self.assertEqual(len(self.asked), 1)
        self.now += 1
        self.read({"runs": []})
        self.assertEqual(len(self.asked), 1)
        self.read()
        self.assertEqual(len(self.asked), 2)

    def test_it_asks_nothing_while_the_home_is_not_set_up(self):
        self.assertEqual((self.doing.look(None, LIVE).value, self.asked), ({"runs": {}, "closed": None, "tests": None, "held": None}, []))
        self.doing.wait(5)

    def test_a_sia_that_does_not_know_the_command_is_asked_once_and_again_when_another_kernel_answers_for_the_home(self):
        self.read()
        self.fails(2)
        self.now += 3600
        self.assertEqual(self.read(), {**NOTHING, "closed": []})
        self.assertEqual(len(self.asked), 1)
        self.sia.another_kernel()
        self.read()
        self.says(answer())
        self.assertEqual((len(self.asked), self.read()["runs"]["a-0001"]["steps"]), (2, 3))

    def test_what_went_wrong_once_is_asked_again_after_the_rest_and_nothing_old_is_shown_for_it(self):
        self.read()
        self.says(answer())
        self.now += 10
        self.read()
        self.fails(1)
        self.assertEqual(self.read(), {**NOTHING, "closed": []})
        self.now += 10
        self.read()
        self.says(answer())
        self.assertEqual(self.read()["runs"]["a-0001"]["steps"], 3)

    def test_what_was_heard_longer_than_half_a_minute_ago_is_not_what_goes_on_now(self):
        self.read()
        self.says(answer())
        self.now += 29
        self.assertEqual(self.read()["at"], 100)
        self.now += 1
        self.assertEqual(self.read()["at"], None)

    def test_the_projects_of_which_sia_takes_no_issues_since_when_why_and_the_command_that_ends_it_which_the_reason_does_not_tell_again(self):
        self.read()
        self.says(answer(None, closed_projects=[PUBLIC, SILENT]))
        self.assertEqual(self.read()["closed"], [*CLOSED, {"name": "other", "repo": "someone/other", "since": 1798284500000, "why": SILENT["why"], "settledBy": ""}])
        self.now += 10
        self.read()
        self.says(answer(None, closed_projects=[]))
        self.assertEqual(self.read()["closed"], [])

    def test_that_a_project_is_closed_holds_until_sia_says_otherwise_not_for_a_while_alone_and_not_when_it_cannot_answer_once(self):
        self.read()
        self.says(answer(None, closed_projects=[PUBLIC]))
        self.now += 3600
        self.assertEqual(self.read(), {**NOTHING, "closed": CLOSED})
        self.fails(1)
        self.assertEqual(self.read()["closed"], CLOSED)
        self.now += 10
        self.read()
        self.fails(2)
        self.assertEqual(self.read()["closed"], [], "a SIA that does not know the command says nothing of it")

    def test_a_run_of_which_nothing_is_known_is_left_out_and_a_list_without_its_state_is_for_later(self):
        self.read()
        self.says(answer(None))
        self.assertEqual(self.read()["runs"], {})
        self.now += 10
        self.read()
        self.says(answer({"steps": 0, "going": [], "last": [], "since": 7, "todo": [{"text": "A", "state": "done"}, {"text": "B", "state": "now"}, {"text": "C", "state": "blocked"}]}))
        news = self.read()["runs"]["a-0001"]
        self.assertEqual((news["since"], [x["state"] for x in news["todo"]]), (7000, ["done", "now", "later"]))

    def test_an_answer_that_it_cannot_read_is_no_news(self):
        def closed(**wrong):
            return answer(None, closed_projects=[{k: v for k, v in {**PUBLIC, **wrong}.items() if v != "left out"}])

        without = {k: v for k, v in NEWS.items() if k != "going"}
        for said in ["", "a-0001 implement", "null", "[]", "{}", "NaN", "[" * 100_000, {"at_work": [{"run": 1, "now": None}]}, answer(without), answer({**NEWS, "going": [{**STEP, "about": "src/app.js"}]}), answer({**NEWS, "since": "10:00"}), answer({**NEWS, "since": True}),
                     closed(since=None), closed(since="4 days"), closed(why="left out"), closed(settled_by="left out"), closed(settled_by=None), closed(settled_by="rm -r ~"), answer(None, closed_projects=None)]:
            self.again()
            self.read()
            self.says(said)
            self.assertEqual(self.read(), NOTHING, str(said)[:200])
