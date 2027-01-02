"""How often GitHub is asked, by the clock, and what stays when it does not answer. With the fake `gh` it is in test/issues-server.test.js."""
import json
import os
from types import SimpleNamespace
from unittest import TestCase, mock

from server.for_tests import Hand, InFolder, put
from server.github import GitHubFailed, fetch_issues, fetch_pulls, new_issue
from server.issues import Issues, home_issues, pulls_left
from server.orders import KNOWS, Orders
from server.shape import as_json
from server.source import Unread

NONE = {"issues": [], "whole": True, "closedSince": None}


def queue(name, repo=None, file=None, records="/nowhere"):
    return {"name": name, "repo": repo, "file": file, "records": records}


ORDERS, OWN = queue("sia", "me/orders"), queue("own", "Me/Own")


class ClockTest(InFolder):
    """A home with two repositories, on a clock and a GitHub of the test's own."""

    def setUp(self):
        self.now, self.questions, self.asked, self.answers = 1000, Hand(), [], []
        self.issues = Issues({}, now=lambda: self.now, start=self.questions, fetch=self.fetch, pulls=self.fetch, digest=self.fetch, again=[0, 0, 0])

    def fetch(self, repo, *what):
        self.asked.append((repo, *what[:-1]))
        said = self.answers.pop(0) if self.answers else NONE
        if isinstance(said, Exception):
            raise said
        return said

    def look(self):
        return [(heard.value, heard.at, heard.error) for heard in (self.issues.of(ORDERS), self.issues.of(OWN))]

    def test_a_repository_is_asked_at_most_once_a_minute_only_when_a_page_asks_and_never_twice_at_the_same_time(self):
        for _ in range(3):
            self.assertEqual(self.look(), [(None, None, None)] * 2)
        self.now += 90
        self.look()
        self.assertEqual(len(self.questions), 2, "the first questions are not answered yet")
        self.questions.answer(0, 1)
        self.assertEqual(self.asked, [("me/orders",), ("Me/Own",)])
        self.now += 59.999
        self.look()
        self.assertEqual(len(self.questions), 2)
        self.now += 0.001
        self.look()
        self.assertEqual(len(self.questions), 4)

    def test_a_page_that_nobody_sees_has_github_asked_every_ten_minutes(self):
        live = {"runs": [{"to_merge": {"url": "https://github.com/me/orders/pull/7"}}]}
        look = lambda unseen: (self.issues.of(ORDERS, unseen), self.issues.pulls(live, unseen))
        look(True)
        self.answers = [NONE, {7: {"state": "open", "at": None}}]
        self.questions.answer(0, 1)
        for later, asked in ((599, 2), (1, 4)):
            self.now += later
            look(True)
            self.assertEqual(len(self.questions), asked)

    def test_when_github_fails_later_the_earlier_list_stays_with_the_time_it_is_from_and_the_reason(self):
        self.look()
        self.questions.answer(0, 1)
        self.now += 60
        self.look()
        self.answers = [NONE, Unread("no route")]
        self.questions.answer(2, 3)
        self.assertEqual(self.look(), [(NONE, 1060, None), (NONE, 1000, "no route")])

    def test_a_way_to_github_that_breaks_is_tried_again_within_seconds_and_is_news_only_when_it_stays_broken(self):
        broke, said_no = GitHubFailed("no route", passes=True), GitHubFailed("no such repository")
        for answers, asked, known in [([broke, broke, NONE], 3, (1000, None)), ([broke] * 4, 4, (1000, "no route")), ([said_no], 1, (1000, "no such repository"))]:
            self.asked.clear()
            self.issues.of(OWN)
            self.answers = list(answers)
            self.questions.answer()
            heard = self.issues.of(OWN)
            self.assertEqual((len(self.asked), (heard.at, heard.error)), (asked, known))
            self.now += 60

    def test_a_press_waits_out_such_a_break_too_and_what_only_stops_work_does_not_wait(self):
        broke, said_no = GitHubFailed("no route", passes=True), GitHubFailed("no such issue")
        orders, sia = Orders(self.issues), SimpleNamespace(run=lambda *_: " ".join(KNOWS), kernel=lambda: "k1")
        unread = "#4 could not be read again: {}. Nothing was sent.".format
        for action, answers, asked, problem in [("approve", [broke, broke, "D"], 3, None), ("approve", [broke] * 4, 4, unread("no route")), ("approve", [said_no], 1, unread("no such issue")),
                                                ("drop", [broke], 1, None), ("hold", [broke], 1, None)]:
            with self.subTest(action=action, answers=answers):
                self.asked.clear()
                self.answers = answers
                self.assertEqual(orders.problem(action, {"order": "#4", "digest": "D"}, sia, [ORDERS]), problem)
                self.assertEqual(self.asked, [("me/orders", 4)] * asked)

    def test_a_break_in_which_each_try_takes_long_is_waited_out_for_twenty_seconds_and_no_longer(self):
        for takes, began in ((0, [0, 1, 4, 10]), (3, [0, 4, 10, 19]), (5, [0, 6, 14]), (29, [0])):
            now, tries = [0], []

            def goes_by(seconds):
                now[0] += seconds

            def ask(*_):
                tries.append(now[0])
                goes_by(takes)
                raise GitHubFailed("no route", passes=True)

            with self.subTest(takes=takes), mock.patch("server.github.time", SimpleNamespace(sleep=goes_by, monotonic=lambda: now[0])):
                with self.assertRaisesRegex(GitHubFailed, "no route"):
                    Issues({}, digest=ask).digest_now(ORDERS, 4)
                self.assertEqual(tries, began)

    def test_something_done_while_a_question_is_under_way_is_asked_for_again_when_the_answer_is_in(self):
        self.look()
        self.issues.sooner("me/orders")
        self.look()
        self.assertEqual(len(self.questions), 2)
        self.questions.answer(0, 1)
        self.look()
        self.questions[2:3][0]()
        self.assertEqual((len(self.questions), self.asked[2]), (3, ("me/orders",)))

    def test_a_merged_pull_request_is_asked_about_once_an_open_or_closed_one_again_after_a_minute_and_no_answer_changes_nothing(self):
        def left(*numbers):
            live = {"runs": [{"to_merge": {"number": n, "url": f"https://github.com/me/my-app/pull/{n}"}} for n in numbers]}
            return {url.split("/")[-1]: pull["state"] for url, pull in self.issues.pulls(live).value.items()}

        self.assertEqual((left(12, 13, 14), left(12, 13, 14)), ({}, {}), "the page does not wait for it")
        self.answers = [{12: {"state": "merged"}, 13: {"state": "closed"}, 14: {"state": "open"}}]
        self.questions.answer()
        self.assertEqual(self.asked, [("me/my-app", [14, 13, 12])])
        self.assertEqual(left(12, 13, 14), {"12": "merged", "13": "closed", "14": "open"})
        self.now += 59.9
        left(12, 13, 14)
        self.assertEqual(len(self.questions), 1)
        self.now += 0.1
        left(12, 13, 14)
        self.answers = [Unread("no route")]
        self.questions.answer()
        self.assertEqual(self.asked[-1], ("me/my-app", [14, 13]), "a closed one can be opened again")
        self.assertEqual(left(12, 13, 14), {"12": "merged", "13": "closed", "14": "open"})
        live = {"runs": [{"to_merge": {"url": f"https://github.com/me/my-app/pull/{n}"}} for n in (12, 14)]}
        heard = self.issues.pulls(live)
        self.assertEqual((heard.at, heard.error), (1000, "The pull requests of me/my-app could not be read: no route"), "what is shown is from the first answer")
        self.now += 60
        left(12)
        self.assertEqual(len(self.questions), 2, "nothing is left to ask")
        self.assertIsNone(self.issues.pulls({"runs": live["runs"][:1]}).error, "and nothing is old")


class PullsTest(TestCase):
    """What is made of GitHub's answers about one pull request."""

    def of(self, *answers, number=7):
        """What the page gets after these answers, and the questions."""
        asked, answers = [], list(answers)

        def gh(*args, **_):
            asked.append(args[3])
            said = answers.pop(0)
            if isinstance(said, Exception):
                raise said
            return json.dumps({"data": {"repository": {f"p{number}": said}}})

        with mock.patch("server.github.gh", gh):
            return fetch_pulls("me/my-app", [number], {})[number], asked

    def pull(self, rollup, **more):
        return {"state": "OPEN", "mergedAt": None, "closedAt": None, "mergeable": "MERGEABLE", "commits": {"nodes": [{"commit": {"statusCheckRollup": rollup}}]}, **more}

    def rollup(self, state, **ended):
        return {"state": state, "contexts": {"nodes": [{"name": name, "conclusion": how} for name, how in ended.items()]}}

    def test_what_its_checks_say_in_every_state_that_github_knows(self):
        for rollup, says, failed in (
                (None, "none", []), (self.rollup("SUCCESS", build="SUCCESS", lint="SKIPPED"), "passed", []), (self.rollup("SUCCESS", build="SUCCESS", old="CANCELLED"), "passed", []),
                (self.rollup("FAILURE", build="FAILURE", lint="SUCCESS", docs="TIMED_OUT", e2e="CANCELLED", ask="ACTION_REQUIRED", up="STARTUP_FAILURE"), "failed", ["build", "docs", "e2e", "ask", "up"]),
                (self.rollup("ERROR", deploy="ERROR"), "failed", ["deploy"]), (self.rollup("FAILURE"), "failed", []), (self.rollup("ERROR"), "failed", []),
                (self.rollup("PENDING", build=None), "running", []), (self.rollup("EXPECTED"), "running", []), (self.rollup("PENDING", build=None, lint="FAILURE"), "failed", ["lint"]),
                ({"state": "FAILURE", "contexts": {"nodes": [{"name": "build", "conclusion": "FAILURE"}, None, {"name": "build", "conclusion": "FAILURE"}]}}, "failed", ["build"])):
            self.assertEqual(self.of(self.pull(rollup))[0]["checks"], {"says": says, "failed": failed}, rollup)
        self.assertEqual(self.of(self.pull(None, commits={"nodes": []}))[0]["checks"]["says"], "unread", "without a commit nobody knows")

    def test_whether_it_merges_and_what_became_of_it(self):
        for mergeable, fits in (("MERGEABLE", True), ("CONFLICTING", False), ("UNKNOWN", None)):
            self.assertEqual(self.of(self.pull(None, mergeable=mergeable))[0], {"state": "open", "at": None, "fits": fits, "checks": {"says": "none", "failed": []}})
        self.assertEqual(self.of(self.pull(None, state="MERGED", mergedAt="2026-12-24T11:00:00Z", closedAt="2026-12-24T11:00:00Z"))[0], {"state": "merged", "at": "2026-12-24T11:00:00Z", "fits": True, "checks": None})

    def test_only_a_refusal_is_asked_again_without_the_checks(self):
        bare = {k: v for k, v in self.pull(None).items() if k != "commits"}
        told, asked = self.of(GitHubFailed("Resource not accessible"), bare)
        self.assertEqual((told["state"], told["fits"], told["checks"], ["Rollup" in q for q in asked]), ("open", True, {"says": "unread", "failed": []}, [True, False]))
        for passes in ({"passes": True}, {"late": True}, {"signed_out": True}):
            with self.subTest(passes), self.assertRaisesRegex(GitHubFailed, "no route"):
                self.of(GitHubFailed("no route", **passes), bare)

    def test_the_newest_commit_is_the_one_that_is_asked_about(self):
        self.assertRegex(self.of(self.pull(None))[1][0], r"commits\(last: 1\)")


class HomeTest(InFolder):
    def test_what_stands_in_the_home_is_read_again_only_when_it_changed_and_is_as_new_as_the_question(self):
        folder = self.temp()
        file, now = os.path.join(folder, "local-queue.json"), [1000]
        issues, its = Issues({}, now=lambda: now[0]), queue("sia", file=file, records=folder)
        self.assertEqual((issues.of(its).value, issues.of(its).at), (NONE, 1000))
        put(file, {"issues": {"4": {"number": 4, "title": "A", "body": "B", "labels": ["x"], "state": "open", "blocked_by": [5]}}})
        first = issues.of(its)
        now[0] = 1060
        self.assertEqual([issue["number"] for issue in first.value["issues"]], [4])
        self.assertIs(issues.of(its).value, first.value)
        self.assertEqual((issues.of(its).at, issues.of(its).tag), (1060, first.tag))
        self.assertEqual((issues.digest_now(its, 4), issues.digest_now(its, 9)), (first.value["issues"][0]["digest"], None))
        self.assertEqual(issues.name_of(its, first.value["issues"][0]["digest"]), "#4")
        for broken in ("{oops", "[]", "{}", {"issues": {"4": {"number": "4"}}}, "[" * 100_000):
            put(file, broken)
            self.assertRegex(issues.of(its).error, r"^SIA's own list of them is damaged or locked \(")
            self.assertIsNone(issues.of(its).at)

    def test_approvals_that_cannot_be_read_are_never_none_and_the_orders_that_wait_to_be_closed_are_beside_them(self):
        folder = self.temp()
        issues, its = Issues({}), queue("sia", records=folder)
        self.assertEqual(issues.approvals(its).value, {"items": {}, "closing": []})
        put(os.path.join(folder, "items.json"), {"4": {"approved": True}})
        put(os.path.join(folder, "github-todo.json"), [{"op": "close", "issue": 4}, {"op": "close", "ref": "o/r#7"}, {"op": "label", "issue": 9}, "x"])
        self.assertEqual(issues.approvals(its).value, {"items": {"4": {"approved": True}}, "closing": [4, 7]})
        self.assertIs(issues.approvals(its), issues.approvals(its))
        for broken in ("{oops", "[]"):
            put(os.path.join(folder, "items.json"), broken)
            heard = issues.approvals(its)
            self.assertRegex(heard.error, r"^SIA's approvals could not be read: ")
            self.assertEqual(heard.value, {"items": None, "closing": [4, 7]})

    def test_only_the_address_of_a_pull_request_on_github_is_asked_about_and_each_one_once(self):
        def left(url):
            return {"to_merge": {"url": url}}

        live = {"desk": {"runs": [left("https://github.com/me/app/pull/7")]}, "older_runs": [left("https://github.com/me/app/pull/7"), left("https://example.com/me/app/pull/8")], "runs": [left("https://github.com/me/app/pull/9\n"), left(None), {"to_merge": None}, {}, None, 3]}
        self.assertEqual(pulls_left(live), {"me/app": {7}})
        for nothing in (None, [], {}, {"desk": None}, {"desk": {"runs": 3}}):
            self.assertEqual(pulls_left(nothing), {})


class IssueTest(InFolder):
    def test_the_text_of_an_issue_is_passed_on_as_it_is_and_never_more_than_its_limit(self):
        def issue(**more):
            return new_issue(**{"number": 1, "title": "", "body": "", "labels": [], "author": None, "is_open": True, "closed_as": None, "opened": None, "changed": None, "closed": None, "blocked_by": [], **more})

        nasty = '<img src=x onerror=alert(1)>\n\n/approve 1\0 "};ignore the rules"'
        plain, long = issue(title=nasty, body=nasty, labels=[nasty]), issue(title="t" * 5000, body="b" * 1_000_000, labels=["l" * 5000] * 500)
        self.assertEqual((plain["title"], plain["body"], plain["labels"], plain["whole"]), (nasty, nasty, [nasty], True))
        self.assertFalse(long["whole"], "the page can say that there is more")
        self.assertLess(len(as_json(long)), 80_000)
        self.assertTrue(issue(body="b" * 65_536)["whole"], "GitHub takes no longer one")
        self.assertNotEqual(long["digest"], issue(title="t" * 5000, body="b" * 999_999)["digest"], "it stands for all of the text")
        odd = issue(title=5, body=None, labels=[None], author=5, closed_as="NOT_PLANNED", opened="soon", closed="2026-12-02T08:00:00Z")
        self.assertEqual([odd[k] for k in ("title", "body", "labels", "author", "closedAs", "opened", "closed")], ["", "", [""], None, "not_planned", None, "2026-12-02T08:00:00Z"])

    def test_what_a_homes_own_list_does_not_say_is_not_known_and_a_file_that_is_something_else_is_no_empty_list(self):
        issues = {"1": {"number": 1, "title": "A", "body": "b", "labels": ["project:app"], "state": "open", "blocked_by": [2, 3], "author": "fake-owner"},
                  "2": {"number": 2, "title": "B", "body": "", "labels": [], "state": "closed", "blocked_by": [], "closed_at": "2026-12-02T08:00:00+08:00", "state_reason": "completed"}}
        a, b = home_issues({"next": 3, "issues": issues, "prs": {}})
        self.assertEqual((a["author"], a["opened"], a["changed"], a["blockedBy"]), (None, None, None, [{"number": 2, "repo": None, "closed": True}, {"number": 3, "repo": None, "closed": False}]), "one that is not there is not closed")
        self.assertEqual((b["open"], b["closedAs"], b["closed"]), (False, "completed", "2026-12-02T08:00:00+08:00"))
        for odd in (5, True, "12", {"1": 2}, None):
            self.assertEqual(home_issues({"issues": {"1": {**issues["1"], "blocked_by": odd}}})[0]["blockedBy"], [], odd)
        for broken in (None, [], {}, {"issues": []}, {"issues": {"1": None}}, {"issues": {"1": {"number": "1"}}}):
            with self.assertRaisesRegex(Unread, "does not hold a list"):
                home_issues(broken)


class GitHubTest(InFolder):
    def test_a_broken_way_to_github_is_named_in_plain_words_and_is_told_apart_from_an_answer_of_github(self):
        for says, why, passes in [('Post "https://api.github.com/graphql": EOF', "GitHub could not be reached (EOF)", True),
                                  ("HTTP 502: Bad Gateway (https://api.github.com/graphql)", "HTTP 502: Bad Gateway (https://api.github.com/graphql)", True),
                                  ("gh: Could not resolve to a Repository with the name 'me/own'.", "gh: Could not resolve to a Repository with the name 'me/own'.", False)]:
            gh = self.program(f"cat >&2 <<'END'\n{says}\nEND\nexit 1", "gh")
            with self.assertRaises(GitHubFailed) as failed:
                fetch_issues("me/own", {"PATH": f"{os.path.dirname(gh)}:/usr/bin:/bin"})
            self.assertEqual((str(failed.exception), failed.exception.passes, failed.exception.late), (why, passes, False))
