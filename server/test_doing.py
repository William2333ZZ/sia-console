"""What goes on at the stations: when SIA is asked for it, and what is taken from its answer. With the fake `sia` it is in test/desk-server.test.js."""
import threading
from unittest import mock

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
FAILED = {"name": "my-app", "passed": False, "says": "It did not pass: exit code 1.", "notes": ["SIA took nothing from /me/my-app: that folder is not there any more"], "at": 1798284401.17}
HOME = {"name": "my-app", "runs": ["a-0001", "a-0003"], "branch": None, "along": ["a-0002"], "stuck": [], "left_out": [], "command": "sia project bring my-app"}
LOGIN = {"name": "cursor", "label": "Cursor", "kind": "login", "why": "The login of Cursor does not work", "until": None, "settled_by": "sia cursor-login"}
NOTHING = {"at": None, "runs": {}, "closed": None, "tests": None, "held": None, "bring": None}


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
        self.heard = heard.value.pop("heard")
        return {"at": heard.at, **heard.value}

    def says(self, said):
        self.sia.says = said
        self.asked.answer()

    def fails(self, code):
        self.says(SiaFailed("it failed", code=code))

    def test_it_waits_for_nobody_what_was_heard_last_is_there_at_once_and_the_next_answer_for_the_next_look(self):
        self.assertEqual(self.read(), NOTHING, "which projects are closed is not known, and that is not none")
        self.says(answer())
        self.assertEqual(self.read(), {"at": 100, "runs": {"a-0001": {"steps": 3, "going": [{"does": "reads", "about": ["src/app.js"], "at": 1_000_250}], "last": [], "since": None, "todo": []}}, "closed": [], "tests": None, "held": None, "bring": None})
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
        self.assertEqual((self.doing.look(None, LIVE).value, self.asked), ({"runs": {}, "closed": None, "tests": None, "held": None, "bring": None, "heard": None}, []))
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

    def hears(self, said, after=60):
        """What it says once SIA answered this, so many seconds later."""
        self.now += after
        self.read()
        self.says(said)
        return self.read()

    def test_the_projects_whose_tests_did_not_pass_yet_with_what_sia_found_and_when_also_one_that_nobody_tried(self):
        tests = [{**FAILED, "at": 1798284401170}, {"name": "other", "passed": None, "says": "", "notes": [], "at": 1798284500000}]
        self.assertEqual(self.hears(answer(None, tests_to_pass=[FAILED, {"name": "other", "passed": None, "says": "", "notes": [], "at": 1798284500}]))["tests"], tests)
        self.assertEqual(self.hears(SiaFailed("it failed", code=1), after=3600)["tests"], tests, "that holds until SIA says otherwise")
        self.assertEqual(self.hears(answer(None, tests_to_pass=[]))["tests"], [])
        self.sia.another_kernel()
        self.assertIsNone(self.hears(answer(None))["tests"], "a SIA without the list says nothing")

    def test_the_projects_whose_tests_passed_and_when_beside_the_others(self):
        passed = {"name": "shop", "passed": True, "says": "", "notes": [], "at": 1798284500000}
        self.assertEqual(self.hears(answer(None, tests_to_pass=[FAILED], tests_passed=[{"name": "shop", "at": 1798284500}]))["tests"], [{**FAILED, "at": 1798284401170}, passed])
        self.assertEqual(self.hears(answer(None, tests_to_pass=[], tests_passed=[]))["tests"], [])

    def test_the_runs_whose_change_is_not_in_the_persons_folder_yet_what_does_not_fit_there_what_was_left_out_and_the_commands(self):
        def read(entry):
            stuck = [{**{k: v for k, v in x.items() if k != "builds_on"}, "buildsOn": x["builds_on"]} for x in entry["stuck"]]
            return {**{k: v for k, v in entry.items() if k != "left_out"}, "stuck": stuck, "leftOut": entry["left_out"]}
        apart = {**HOME, "name": "other", "runs": [], "command": "", "left_out": ["a-0002"],
                 "stuck": [{"run": "a-0004", "files": ["src/list.js"], "builds_on": ["a-0002"], "command": "sia project leave-out other 4"}, {"run": "a-0005", "files": [], "builds_on": [], "command": ""}]}
        self.assertEqual(self.hears(answer(None, to_bring_in=[HOME, {**apart, "why": ""}]))["bring"], [read(HOME), read(apart)])
        self.assertEqual(self.hears(SiaFailed("it failed", code=1), after=3600)["bring"], [read(HOME), read(apart)], "that holds until SIA says otherwise")
        self.assertEqual(self.hears(answer(None, to_bring_in=[]))["bring"], [])
        nobody_can_tell = {**HOME, "runs": None, "command": ""}
        self.assertEqual(self.hears(answer(None, to_bring_in=[nobody_can_tell]))["bring"], [read(nobody_can_tell)])
        elsewhere = {**HOME, "runs": [], "command": "", "branch": "main"}
        self.assertEqual(self.hears(answer(None, to_bring_in=[elsewhere]))["bring"], [read(elsewhere)], "all of it is there, on a branch that the person does not look at")
        self.assertIsNone(self.hears(answer(None))["bring"], "a SIA without the list says nothing")

    def test_since_when_all_of_it_is_so_is_said_also_when_it_was_heard_long_ago(self):
        self.read()
        self.assertIsNone(self.heard)
        self.says(answer(None))
        self.now += 45
        self.assertEqual((self.read()["at"], self.heard), (None, 100_000))

    @mock.patch("server.doing.JUST_ENDED", 0)
    def test_once_a_run_ended_it_asks_without_a_rest_because_its_change_can_be_one_to_bring_in(self):
        def over(second):
            return {"runs": [{"id": "a-0001", "state": "succeeded", "ended": f"1970-01-01T00:01:{second}Z"}, {"id": "a-0000", "state": "succeeded", "ended": None}, None]}

        def asked(second, now):
            self.now = now
            self.read(over(second))
            return len(self.asked)
        self.assertEqual(asked(38, 100), 1)
        self.says(answer())
        self.assertEqual(asked(39, 101), 1, "it ended before the question")
        self.assertEqual(asked(41, 101), 2)
        self.says(answer())
        self.assertEqual(asked(41, 101.5), 3, "it can have ended later in the second in which SIA was asked")
        self.says(answer())
        self.assertEqual(asked(41, 102), 4)
        self.says(answer())
        self.assertEqual(asked(41, 103), 4)
        self.assertEqual(asked(59, 104), 4, "a clock was set back")
        self.assertEqual(asked(43, 104), 5)
        self.fails(1)
        self.assertEqual(asked(43, 105), 5, "SIA cannot answer now, so it rests")

    def test_who_looks_just_after_a_run_ended_waits_a_moment_for_what_sia_says_now(self):
        goes, told, doing = threading.Event(), [], Doing(now=lambda: self.now)

        def says(*args):
            goes.wait(20)
            return answer(None, to_bring_in=told[-1])
        self.sia.says = says

        def waits(second, now, runs):
            told.append(runs)
            self.now = now
            bring = doing.look(self.sia, {"runs": [{"id": "a-0001", "state": "succeeded", "ended": f"1970-01-01T00:01:{second}Z"}]}).value["bring"]
            return bring and [b["runs"] for b in bring]
        self.assertIsNone(waits(39, 100, []), "nothing was heard yet, and the first answer is not waited for here")
        goes.set()
        doing.wait(20)
        self.assertEqual(waits(41, 102, [HOME]), [HOME["runs"]])
        goes.clear()
        with mock.patch("server.doing.JUST_ENDED", 0.05):
            self.assertEqual(waits(43, 104, []), [HOME["runs"]], "what was heard last, once that takes too long")
        goes.set()
        doing.wait(20)
        self.assertEqual(waits(43, 105, []), [])

    def test_the_programs_that_get_no_new_work_with_why_until_when_and_the_command_that_changes_it(self):
        held = [{"name": "cursor", "kind": "login", "why": LOGIN["why"], "until": None, "settledBy": "cursor-login"}, {"name": "codex", "kind": "quota", "why": LOGIN["why"], "until": 1798284500500, "settledBy": ""}]
        self.assertEqual(self.hears(answer(None, held_programs=[LOGIN, {**LOGIN, "name": "codex", "kind": "quota", "until": 1798284500.5, "settled_by": ""}]))["held"], held)
        self.assertEqual(self.hears(SiaFailed("it failed", code=1), after=3600)["held"], held, "that holds until SIA says otherwise")
        self.assertIsNone(self.hears(answer(None))["held"], "a SIA without the list says nothing")

    def test_after_something_was_done_it_asks_at_once_and_who_did_it_waits_for_the_answer(self):
        self.hears(answer(None, tests_to_pass=[FAILED]))
        over = threading.Event()
        threading.Thread(target=lambda: (self.doing.anew(self.sia), over.set()), daemon=True).start()
        self.until(lambda: len(self.asked) == 2, "the question without a rest")
        self.assertFalse(over.is_set())
        self.says(answer(None, tests_to_pass=[]))
        self.assertTrue(over.wait(20))
        self.assertEqual(self.read()["tests"], [])
        self.doing.anew(None)  # nobody can be asked, so nobody waits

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
        def one(of, entry, **wrong):
            return answer(None, **{of: [{k: v for k, v in {**entry, **wrong}.items() if v != "left out"}]})

        def closed(**wrong):
            return one("closed_projects", PUBLIC, **wrong)

        def tests(**wrong):
            return one("tests_to_pass", FAILED, **wrong)

        def held(**wrong):
            return one("held_programs", LOGIN, **wrong)

        def bring(**wrong):
            return one("to_bring_in", HOME, **wrong)

        def passed(**wrong):
            return one("tests_passed", {"name": "shop", "at": 1798284500}, **wrong)

        without = {k: v for k, v in NEWS.items() if k != "going"}
        for said in ["", "a-0001 implement", "null", "[]", "{}", "NaN", "[" * 100_000, {"at_work": [{"run": 1, "now": None}]}, answer(without), answer({**NEWS, "going": [{**STEP, "about": "src/app.js"}]}), answer({**NEWS, "since": "10:00"}), answer({**NEWS, "since": True}),
                     closed(since=None), closed(since="4 days"), closed(why="left out"), closed(settled_by="left out"), closed(settled_by=None), closed(settled_by="rm -r ~"), answer(None, closed_projects=None),
                     tests(passed="no"), tests(passed=0), tests(says=None), tests(notes="none"), tests(notes="left out"), tests(at=None), tests(name="left out"), passed(at=None), passed(at="left out"), passed(name=None), answer(None, tests_passed=None), held(until="18:00"), held(why=None), held(settled_by="rm -r ~"), held(settled_by="left out"),
                     bring(runs="a-0001"), bring(runs=[None]), bring(runs="left out"), bring(along=None), bring(along="left out"), bring(stuck=None), bring(stuck=["a-0001"]), bring(stuck=[{"run": "a-0001", "files": None, "builds_on": [], "command": ""}]), bring(stuck=[{"run": "a-0001", "files": [], "builds_on": None, "command": ""}]), bring(stuck=[{"run": "a-0001", "files": [], "command": ""}]), bring(stuck=[{"run": "a-0001", "files": [], "builds_on": [], "command": "rm -r ~"}]), bring(left_out=None), bring(left_out="left out"), bring(command=None), bring(command="git pull"), bring(branch=1), bring(branch="left out"), bring(name="left out"), answer(None, to_bring_in=None)]:
            self.again()
            self.read()
            self.says(said)
            self.assertEqual(self.read(), NOTHING, str(said)[:200])
