"""Tests for tools/export_live.py: hand-written events.jsonl / config.json / inbox.json in, exported JSON checked.
Run from the repo root: python3 -B -m unittest discover -s tools -p "test_*.py"   (-B leaves no __pycache__; `npm test` runs it too)
Standard library only."""
import fcntl
import importlib.util
import json
import sys
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest import mock

SCRIPT = Path(__file__).resolve().parent / "export_live.py"
sys.dont_write_bytecode = True
spec = importlib.util.spec_from_file_location("export_live", SCRIPT)
export_live = importlib.util.module_from_spec(spec)
spec.loader.exec_module(export_live)

TZ = timezone(timedelta(hours=8))
NOW = datetime(2026, 12, 10, 13, 0, 0, tzinfo=TZ)
NOWI = "2026-12-10T13:00:00+08:00"


def T(h, m, s=0):
    return f"2026-12-10T{h:02d}:{m:02d}:{s:02d}+08:00"


EVENTS = [
    # a-0001: SIA's own Run, Seat 1. implement -> (10 s check, merged into implement) -> review -> check -> land, Installed v7
    {"time": T(12, 10), "event": "attempt_started", "attempt": "a-0001", "request": "#5 做点事"},
    {"time": T(12, 10), "event": "programs_assigned", "attempt": "a-0001", "slot": 0, "programs": {}},
    {"time": T(12, 10), "event": "call_started", "attempt": "a-0001", "role": "implementer", "adapter": "claude-code"},
    {"time": T(12, 20), "event": "call_finished", "attempt": "a-0001", "output": "做完了"},
    {"time": T(12, 20), "event": "candidate_checks_started", "attempt": "a-0001"},
    {"time": T(12, 20, 10), "event": "call_started", "attempt": "a-0001", "role": "reviewer", "adapter": "claude-code"},
    {"time": T(12, 30), "event": "candidate_checks_started", "attempt": "a-0001"},
    {"time": T(12, 35), "event": "landing_queued", "attempt": "a-0001"},
    {"time": T(12, 39), "event": "version_installed", "attempt": "a-0001", "version": 7,
     "change_note": "## 改了什么\n把 A 改成 B。其余略。"},
    {"time": T(12, 40), "event": "attempt_ended", "attempt": "a-0001", "status": "succeeded"},
    # a-0004: triage, Seat 1
    {"time": T(12, 45), "event": "attempt_started", "attempt": "a-0004", "request": "分诊"},
    {"time": T(12, 45), "event": "programs_assigned", "attempt": "a-0004", "slot": 0, "programs": {}},
    {"time": T(12, 45), "event": "call_started", "attempt": "a-0004", "role": "triage", "adapter": "claude-code"},
    {"time": T(12, 50), "event": "attempt_ended", "attempt": "a-0004", "status": "succeeded"},
    # a-0002: console Run, Seat 2, still running
    {"time": T(12, 50), "event": "attempt_started", "attempt": "a-0002", "request": "#9 [console] 加页面", "project": "console"},
    {"time": T(12, 50), "event": "programs_assigned", "attempt": "a-0002", "slot": 1, "programs": {}},
    {"time": T(12, 50), "event": "call_started", "attempt": "a-0002", "role": "implementer", "adapter": "claude-code"},
    # a-0003: Seat 3, waiting for a decision
    {"time": T(12, 30), "event": "attempt_started", "attempt": "a-0003", "request": "#12 等人定"},
    {"time": T(12, 30), "event": "programs_assigned", "attempt": "a-0003", "slot": 2, "programs": {}},
    {"time": T(12, 30), "event": "call_started", "attempt": "a-0003", "role": "implementer", "adapter": "claude-code"},
    {"time": T(12, 45), "event": "attempt_paused", "attempt": "a-0003", "status": "waiting", "reason": "要问一句"},
]
CONFIG = {"agent": {"slots": [{}, {}, {}, {}]}, "projects": {"console": {"repo": "owner/console"}}}
INBOX = {"items": [
    {"issue": 20, "status": "pending", "asked_at": T(12, 55)},
    {"issue": 5, "status": "answered", "approved": True, "asked_at": T(12, 29), "answered_at": T(12, 30, 30)},
    {"kind": "question", "question": "用哪个？", "status": "answered", "answer": "用 A", "asked_at": T(12, 20), "answered_at": T(12, 21)},
    {"issue": 9, "status": "answered", "approved": False, "note": "不行", "asked_at": T(11, 0), "answered_at": T(11, 10)},
    {"issue": 1, "status": "answered", "approved": True, "asked_at": "2026-12-09T10:00:00+08:00",
     "answered_at": "2026-12-09T10:01:00+08:00"},  # yesterday: not listed
]}
PLAN = {"claude-code": {"windows": {"seven_day": {"used_percent": 55.4, "resets_at": 1796000000}}}}


def make_home(events=EVENTS, config=CONFIG, inbox=INBOX, plan=PLAN):
    """None = no file; str = written as-is (for broken files); anything else = written as JSON."""
    tmp = tempfile.TemporaryDirectory()
    home = Path(tmp.name)

    def put(rel, content):
        if content is None:
            return
        p = home / rel
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(content if isinstance(content, str) else json.dumps(content, ensure_ascii=False), encoding="utf-8")

    put("kernel/records/events.jsonl",
        events if isinstance(events, (str, type(None))) else "\n".join(json.dumps(e, ensure_ascii=False) for e in events) + "\n")
    put("kernel/config.json", config)
    put("kernel/channel/inbox.json", inbox)
    put("kernel/state/plan.json", plan)
    return tmp, home


class ExportCase(unittest.TestCase):
    def home(self, **kw):
        tmp, home = make_home(**kw)
        self.addCleanup(tmp.cleanup)
        return home

    def build(self, window=60, **kw):
        return export_live.build(self.home(**kw), window, now=NOW)


LOCAL_REASON = ("Done. Merged into branch main of SIA's copy of the project; your own folder is as it was. "
                "To bring the change in, run there: git pull /home/you/a-rather-long-folder-name/sia-home/kernel/projects/my-app/repo.git main")
LOCAL_EVENTS = [
    {"time": T(12, 10), "event": "attempt_started", "attempt": "a-0001", "request": "#1 Add a flag", "item": 1},
    {"time": T(12, 10), "event": "project_started", "attempt": "a-0001", "project": "my-app", "repo": "local/my-app"},
    {"time": T(12, 10), "event": "programs_assigned", "attempt": "a-0001", "slot": 0, "programs": {"implementer": "opencode"}},
    {"time": T(12, 10), "event": "call_started", "attempt": "a-0001", "role": "implementer", "adapter": "opencode"},
    {"time": T(12, 20), "event": "call_finished", "attempt": "a-0001", "output": "I am done"},
    {"time": T(12, 21), "event": "candidate_checks_started", "attempt": "a-0001", "project": "my-app"},
    {"time": T(12, 21), "event": "candidate_checks_passed", "attempt": "a-0001"},
    {"time": T(12, 21), "event": "project_pr_merged", "attempt": "a-0001", "project": "my-app", "pr": 1001},
    {"time": T(12, 22), "event": "attempt_ended", "attempt": "a-0001", "status": "succeeded", "reason": LOCAL_REASON},
    {"time": T(12, 30), "event": "attempt_started", "attempt": "a-0002", "request": "#2 Improve SIA", "item": 2},
]


class LocalHome(ExportCase):
    """A home as `sia start` makes it: Orders in the home itself, no GitHub, one program and no list of slots."""

    def setUp(self):
        self.cfg = {"github": {"kind": "local"}, "agent": {"adapter": "opencode"}, "projects": {"my-app": {"repo": "local/my-app"}}}
        self.d = self.build(config=self.cfg, events=LOCAL_EVENTS)
        self.runs = {r["id"]: r for r in self.d["runs"]}

    def test_local_orders_have_no_link(self):
        self.assertEqual({r["ref"] for r in self.runs.values()}, {None})

    def test_a_local_merge_is_not_a_pull_request(self):
        dv = self.d["deliverables"][0]
        self.assertEqual((dv["agency"], dv["kind"], dv["number"], dv["link"]), ("my-app", "merge", None, ""))
        self.assertIn("my-app: Merged", [f["text"] for f in self.d["feed"]])

    def test_the_result_is_how_sia_says_it_ended_in_full(self):
        self.assertEqual(self.runs["a-0001"]["result"], LOCAL_REASON)

    def test_a_check_and_a_merge_within_one_second_are_still_on_the_run_but_not_on_the_timeline(self):
        self.assertEqual([s["station"] for s in self.runs["a-0001"]["stations"]], ["implement", "check", "land"])
        self.assertEqual([s["station"] for s in self.d["seats"][0]["segments"]], ["implement", "land"])

    def test_a_step_that_starts_in_the_second_of_the_export_waits_for_the_next_one(self):
        a = "a-0003"
        started = [{"time": NOWI, "event": "attempt_started", "attempt": a, "request": "#3 Add a flag", "item": 3},
                   {"time": NOWI, "event": "project_started", "attempt": a, "project": "my-app", "repo": "local/my-app"},
                   {"time": NOWI, "event": "programs_assigned", "attempt": a, "slot": 0, "programs": {"implementer": "opencode"}},
                   {"time": NOWI, "event": "call_started", "attempt": a, "role": "implementer", "adapter": "opencode"}]
        d = self.build(config=self.cfg, events=[*LOCAL_EVENTS, *started])
        self.assertEqual([r["state"] for r in d["runs"] if r["id"] == a], ["running"])
        self.assertEqual([s for s in d["seats"][0]["segments"] if s["end"] <= s["start"]], [])

    def test_a_change_in_sias_own_copy_has_no_address_and_is_not_said_to_be_anywhere_else(self):
        self.assertEqual([self.runs[a]["link"] for a in ("a-0001", "a-0002")], [None, None])

    def test_open_orders_nobody_approved_are_listed(self):
        home = self.home(config=self.cfg, events=LOCAL_EVENTS)
        issues = {str(n): {"number": n, "title": t, "state": s} for n, t, s in ((1, "Done", "closed"), (2, "Approved", "open"), (3, "Waits", "open"), (10, "Failed", "open"))}
        issues["10"]["labels"] = ["project:my-app", "sia-failed"]
        (home / "kernel/state/local-queue.json").write_text(json.dumps({"next": 11, "issues": issues}), encoding="utf-8")
        (home / "kernel/state/items.json").write_text(json.dumps({"1": {"approved": False}, "2": {"approved": True}, "3": {"approved": False}}), encoding="utf-8")
        d = export_live.build(home, 60, now=NOW)
        self.assertEqual(d["unapproved"], [{"number": 3, "title": "Waits", "failed": False}, {"number": 10, "title": "Failed", "failed": True}])
        self.assertEqual(self.d["unapproved"], [])
        self.assertEqual((d["orders_open"], self.d["orders_open"]), (3, 0))
        on_github = self.build()
        self.assertEqual((on_github["unapproved"], on_github["orders_open"]), (None, None), "Orders on GitHub: the records do not say")
        (home / "kernel/state/local-queue.json").write_text("{broken", encoding="utf-8")
        d = export_live.build(home, 60, now=NOW)
        self.assertEqual((d["unapproved"], d["orders_open"]), (None, None), "a queue that cannot be read is not an empty one")

    def test_orders_filed_in_the_home_are_counted(self):
        opened = [{"time": T(12, 5), "event": "order_opened", "attempt": None, "issue": n} for n in (1, 2)]
        self.assertEqual(self.build(events=opened)["orders_opened"], 2)
        self.assertEqual(self.d["orders_opened"], 0)

    def test_one_program_is_one_seat(self):
        self.assertEqual([(s["name"], s["harness"]) for s in self.d["seats"]], [("Seat 1 · OpenCode", "opencode")])


class FolderAndRepository(ExportCase):
    """A home with one project that is a folder on this computer and one that is a repository on GitHub."""

    def its(self, n, project, repo, order, pr):
        e = {"attempt": f"a-000{n}", "project": project}
        filed = {"ref": order} if order[0] != "#" else {"issue": int(order[1:])}
        return [{**e, "time": T(12, 5), "event": "order_opened", "attempt": None, **filed},
                {**e, "time": T(12, 10), "event": "attempt_started", "request": f"{order} Add a flag", "ref": order},
                {**e, "time": T(12, 10), "event": "project_started", "repo": repo},
                {**e, "time": T(12, 20), "event": "project_pr_opened", "pr": pr},
                {**e, "time": T(12, 21), "event": "project_pr_merged", "pr": pr},
                {**e, "time": T(12, 22), "event": "attempt_ended", "status": "succeeded", "reason": LOCAL_REASON}]

    def test_what_becomes_of_a_run_is_what_its_own_project_says_wherever_sias_own_orders_are(self):
        projects = {"shop": {"repo": "local/shop", "queue": "own"}, "site": {"repo": "ann/site", "queue": "own"}}
        for github in ({"kind": "gh", "repo": "ann/orders"}, {"kind": "local"}):
            d = self.build(config={"github": github, "projects": projects}, events=[*self.its(1, "shop", "local/shop", "shop#1", 1001), *self.its(2, "site", "ann/site", "site#7", 12)])
            self.assertEqual({x["agency"]: (x["kind"], x["number"]) for x in d["deliverables"]}, {"shop": ("merge", None), "site": ("pr", 12)})
            shop, site = d["runs"]
            self.assertEqual((shop["ref"], shop["link"], shop["result"]), (None, None, LOCAL_REASON), "no address on GitHub, which it never saw")
            self.assertEqual(site["ref"], "https://github.com/ann/site/issues/7")
            self.assertEqual(d["orders"], [{"order": "shop#1", "run": "a-0001", "state": "succeeded", "opened": T(12, 5), "changed": T(12, 22)},
                                           {"order": "site#7", "run": "a-0002", "state": "succeeded"}], "nobody else knows when the first was filed")
            self.assertEqual([(x["agencies"], x["delivers"], x["copies"]) for x in d["lines"]], [(["shop", "site"], "merge", True)])

    def test_a_repository_whose_orders_the_home_keeps_has_pull_requests_on_github_and_orders_here(self):
        d = self.build(config={"github": {"kind": "local"}, "projects": {"site": {"repo": "ann/site"}}}, events=self.its(1, "site", "ann/site", "#4", 12))
        self.assertEqual(([(x["kind"], x["number"]) for x in d["deliverables"]], d["runs"][0]["ref"]), ([("pr", 12)], None))
        self.assertEqual(d["orders"], [{"order": "#4", "run": "a-0001", "state": "succeeded", "opened": T(12, 5), "changed": T(12, 22)}])


class OrderRecords(ExportCase):
    """`orders`: what the records say of each Order, and `carries_on` of a Run that stopped."""

    LATE = "2026-12-01T09:00:00+08:00"

    def test_the_newest_run_of_every_order_is_there_however_old(self):
        old = [{"time": self.LATE, "event": k, "attempt": a, **more} for a, order in (("a-0001", "#5 One"), ("a-0002", "#5 One"), ("a-0003", "#6 Two"))
               for k, more in (("attempt_started", {"request": order}), ("attempt_ended", {"status": "failed" if a == "a-0002" else "succeeded"}))]
        own = [{"time": T(12, 50), "event": "attempt_started", "attempt": "a-0004", "request": "#5 Three", "ref": "my-app#5", "project": "my-app"},
               {"time": T(12, 51), "event": "attempt_started", "attempt": "a-0005", "request": "Picking"},
               {"time": T(12, 52), "event": "item_approved", "issue": 7}]
        with mock.patch.object(export_live, "OLDER_RUNS", 1):
            d = self.build(events=[*old, *own], config={"github": {"kind": "gh", "repo": "o/r"}})
        self.assertEqual(len(d["older_runs"]), 1)
        self.assertEqual(d["orders"], [{"order": "#5", "run": "a-0002", "state": "failed"}, {"order": "#6", "run": "a-0003", "state": "succeeded"},
                                       {"order": "my-app#5", "run": "a-0004", "state": "running"}], "GitHub has the others, and the times")

    def test_a_home_that_keeps_its_orders_says_when_each_was_filed_and_last_touched(self):
        events = [{"time": T(12, 1), "event": "order_opened", "attempt": None, "issue": 1},
                  {"time": T(12, 2), "event": "item_approved", "attempt": None, "issue": 1},
                  {"time": T(12, 3), "event": "attempt_started", "attempt": "a-0001", "request": "#1 Add a flag", "item": 1},
                  {"time": T(12, 4), "event": "kernel_op", "attempt": "a-0001", "op": "file_issue", "ok": True, "data": {"issue": 2}},
                  {"time": T(12, 5), "event": "kernel_op", "attempt": "a-0001", "op": "file_issue", "ok": False, "data": {"issue": 3}},
                  {"time": T(12, 6), "event": "attempt_ended", "attempt": "a-0001", "status": "failed"},
                  {"time": T(12, 7), "event": "kernel_op", "attempt": "a-0001", "op": "note", "data": "text"},
                  {"time": T(12, 8), "event": "launched", "attempt": None, "ref": "seed-launch-7"}]
        d = self.build(events=events, config={"github": {"kind": "local"}})
        self.assertEqual(d["orders"], [{"order": "#1", "run": "a-0001", "state": "failed", "opened": T(12, 1), "changed": T(12, 6)},
                                       {"order": "#2", "run": None, "state": None, "opened": T(12, 4), "changed": T(12, 4)},
                                       {"order": "#3", "run": None, "state": None, "opened": None, "changed": T(12, 5)}])

    def carried_on(self, config, *more, **pause):
        d = self.build(config=config, events=[
            {"time": T(12, 10), "event": "attempt_started", "attempt": "a-0001", "request": "#5 One"},
            {"time": T(12, 11), "event": "attempt_paused", "attempt": "a-0001", "status": "stopped", "reason": "x", **pause}, *more])
        return d["runs"][0]["carries_on"]

    def test_a_stopped_run_says_whether_sia_carries_it_on_by_itself(self):
        for cause in ("plan", "seat", "login", "crash", "service", "github", "word", "model"):
            self.assertIs(self.carried_on({}, stop_kind=cause), True, cause)
        for cause in ("person", "guard", "model_gone", "something new", None):
            self.assertIs(self.carried_on({}, stop_kind=cause), False, cause)
        self.assertIs(self.carried_on({}, status="limit_reached"), False)
        off = {"self_resume": {"enabled": False}}
        self.assertEqual([self.carried_on(off, stop_kind=cause) for cause in ("plan", "crash")], [True, False])
        gave_up = {"time": T(12, 12), "event": "self_resume_gave_up", "attempt": "a-0001", "cause": "model"}
        self.assertIs(self.carried_on({}, gave_up, stop_kind="model"), False)

    def test_why_the_last_start_was_refused(self):
        def said(*events, desk=True):
            return export_live.build(self.home(events=list(events)), 60, now=NOW, desk=desk).get("refused", "absent")
        no, yes = ({"time": T(11, 0), "event": "start_refused", "request": "serve", "reason": "No login."}, {"time": T(12, 0), "event": "serve_started"})
        self.assertEqual([said(no), said(yes, no), said(no, yes), said(), said(no, desk=False)], ["No login.", "No login.", None, None, "absent"])
        self.assertEqual(said({**no, "reason": "SIA did not start: the config is wrong."}), "the config is wrong.", "the page says the rest itself")
        self.assertIsNone(said({**no, "request": "run"}), "another command was refused, and not the start of SIA")

    def test_sia_runs_while_it_holds_its_lock(self):
        for parallel in (1, 2):
            with self.subTest(parallel=parallel):
                home = self.home(config={"parallel_attempts": parallel})
                lock = home / "kernel/supervisor.lock"

                def says():
                    return export_live.build(home, 60, now=NOW)["running"]
                self.assertIs(says(), False, "it never ran")
                with open(lock, "w") as held:
                    self.assertIs(says(), False, "nobody holds it")
                    fcntl.flock(held, fcntl.LOCK_EX | fcntl.LOCK_NB)
                    self.assertEqual([says(), says()], [True, True])
                self.assertIs(says(), False, "it ended, or crashed: a Run that is still open in the records says nothing of it")
                with open(lock, "w") as again:
                    fcntl.flock(again, fcntl.LOCK_EX | fcntl.LOCK_NB)  # raises if looking had kept it
        lock.unlink()
        lock.mkdir()
        self.assertIsNone(says(), "the lock cannot be read")

    def test_a_stop_by_the_person_is_said_in_words_of_the_console(self):
        def result(**pause):
            return self.build(events=[{"time": T(12, 10), "event": "attempt_started", "attempt": "a-0001", "request": "#5 One"},
                                      {"time": T(12, 11), "event": "attempt_paused", "attempt": "a-0001", "status": "stopped", "reason": "x", **pause}])["runs"][0]["result"]
        for kind in ("person", "guard"):
            self.assertEqual(result(stop_kind=kind), "You stopped it. What was changed so far is kept.")
        self.assertEqual(result(stop_kind="crash"), "Stopped: x")

    def test_a_stopped_run_that_was_told_to_go_on_waits_for_no_person(self):
        told = {"time": T(12, 12), "event": "resume_requested", "attempt": "a-0001", "by": "decision_maker"}
        self.assertIs(self.carried_on({"parallel_attempts": 2}, told, stop_kind="person"), True)
        again = [{"time": T(12, 13), "event": "attempt_resumed", "attempt": "a-0001"},
                 {"time": T(12, 14), "event": "attempt_paused", "attempt": "a-0001", "status": "stopped", "reason": "x", "stop_kind": "person"}]
        self.assertIs(self.carried_on({"parallel_attempts": 2}, told, *again, stop_kind="person"), False, "it was stopped once more")

    def test_only_a_stopped_run_says_it(self):
        self.assertIsNone(self.carried_on({"parallel_attempts": 2}, {"time": T(12, 12), "event": "attempt_resumed", "attempt": "a-0001"}, stop_kind="crash"))
        self.assertIsNone(self.carried_on({"parallel_attempts": 2}, status="waiting"))


class Seats(ExportCase):
    def names(self, agent, **more):
        return [s["harness"] for s in self.build(config={"agent": agent, **more})["seats"]]

    def test_parallel_runs_take_the_slots_in_turn(self):
        two = {"slots": [{"implementer": "claude-code"}, {"implementer": "codex"}]}
        self.assertEqual(self.names(two, parallel_attempts=3), ["claude-code", "codex", "claude-code"])
        self.assertEqual(self.names(two, parallel_attempts=1), ["claude-code", "codex"])
        self.assertEqual(self.names({"adapter": "codex"}, parallel_attempts=2), ["codex", "codex"])


class OrderLinks(ExportCase):
    def test_a_project_on_the_shared_queue_links_to_the_repo_its_orders_are_in(self):
        cfg = {"github": {"kind": "gh", "repo": "me/orders"},
               "projects": {"console": {"repo": "me/console"}, "own": {"repo": "me/own", "queue": "own"}}}
        self.assertEqual(export_live.ticket_url(cfg, "console", "#9"), "https://github.com/me/orders/issues/9")
        self.assertEqual(export_live.ticket_url(cfg, "own", "own#9"), "https://github.com/me/own/issues/9")
        self.assertEqual(export_live.ticket_url(cfg, "own", "#9"), "https://github.com/me/orders/issues/9", "it was filed before the project had a queue of its own")
        self.assertEqual(export_live.ticket_url(cfg, "console", "console#9"), "https://github.com/me/console/issues/9", "and this one while it had one")
        self.assertEqual(export_live.ticket_url(cfg, "sia", "#9"), "https://github.com/me/orders/issues/9")
        self.assertEqual(export_live.ticket_url({**cfg, "_sia_repo": "me/sia"}, "sia", "#9"), "https://github.com/me/sia/issues/9")
        self.assertIsNone(export_live.ticket_url(cfg, "console", ""), "a Run that is of no Order")

    def test_where_the_home_keeps_its_own_orders_only_one_in_a_queue_of_its_own_on_github_has_a_link(self):
        cfg = {"github": {"kind": "local"}, "_sia_repo": "me/sia",
               "projects": {"app": {"repo": "me/app"}, "own": {"repo": "me/own", "queue": "own"}, "shop": {"repo": "local/shop"}, "shop-own": {"repo": "local/shop-own", "queue": "own"}, "sia": {"repo": "me/sia", "queue": "own"}}}
        self.assertIsNone(export_live.ticket_url(cfg, "own", "#9"), "it was filed before the project had a queue of its own")
        self.assertEqual({name: export_live.ticket_url(cfg, name, f"{name}#9" if "own" in name else "#9") for name in ("app", "own", "shop", "shop-own", "sia", "gone")},
                         {"app": None, "own": "https://github.com/me/own/issues/9", "shop": None, "shop-own": None, "sia": None, "gone": None})


class Lines(ExportCase):
    def setUp(self):
        self.d = self.build()
        self.seat = {s["id"]: s for s in self.d["seats"]}

    def test_seat_names_are_ordinal_plus_harness_and_field_is_seats(self):
        self.assertEqual([s["name"] for s in self.d["seats"]], ["Seat 1 · Claude Code", "Seat 2 · Claude Code", "Seat 3 · Claude Code", "Seat 4 · Claude Code"])
        self.assertNotIn("席位", json.dumps(self.d, ensure_ascii=False))

    def test_known_programs_have_proper_names(self):
        d = self.build(config={"agent": {"slots": [{"implementer": p} for p in ("cursor", "mcode", "antigravity", "newcomer")]}})
        self.assertEqual([s["name"] for s in d["seats"]], ["Seat 1 · Cursor", "Seat 2 · MiniMax Code", "Seat 3 · Antigravity", "Seat 4 · newcomer"])

    def test_run_stations_in_order(self):
        segs = [s for s in self.seat[1]["segments"] if s["run"] == "a-0001"]
        self.assertEqual([(s["station"], s["start"], s["end"]) for s in segs], [
            ("implement", T(12, 10), T(12, 20, 10)),
            ("review", T(12, 20, 10), T(12, 30)),
            ("check", T(12, 30), T(12, 35)),
            ("land", T(12, 35), T(12, 40)),
        ])
        self.assertTrue(all(s["live"] is False for s in segs))
        run = next(r for r in self.d["runs"] if r["id"] == "a-0001")
        self.assertEqual([s["station"] for s in run["stations"]], ["implement", "check", "review", "check", "land"])

    def test_short_gap_merges_into_previous_without_renaming_it(self):
        # a 10 s check after implement (under 15 s) merges into it: still implement, end extended to the check's end
        segs = [s for s in self.seat[1]["segments"] if s["run"] == "a-0001"]
        self.assertEqual(segs[0]["station"], "implement")
        self.assertEqual(segs[0]["end"], T(12, 20, 10))
        self.assertEqual(sum(1 for s in segs if s["station"] == "check"), 1)  # only the real 12:30 check is left
        run = next(r for r in self.d["runs"] if r["id"] == "a-0001")
        # the Run's own list keeps it
        self.assertEqual(run["stations"][:2], [{"station": "implement", "start": T(12, 10), "end": T(12, 20)},
                                               {"station": "check", "start": T(12, 20), "end": T(12, 20, 10)}])

    def test_gap_of_exactly_min_seg_is_not_merged(self):
        ev = [
            {"time": T(12, 10), "event": "attempt_started", "attempt": "a-0001", "request": "#5 x"},
            {"time": T(12, 10), "event": "programs_assigned", "attempt": "a-0001", "slot": 0, "programs": {}},
            {"time": T(12, 10), "event": "call_started", "attempt": "a-0001", "role": "implementer"},
            {"time": T(12, 20), "event": "candidate_checks_started", "attempt": "a-0001"},
            {"time": T(12, 20, 15), "event": "call_started", "attempt": "a-0001", "role": "reviewer"},
            {"time": T(12, 30), "event": "attempt_ended", "attempt": "a-0001", "status": "succeeded"},
        ]
        d = self.build(events=ev)
        self.assertEqual([s["station"] for s in d["seats"][0]["segments"]], ["implement", "check", "review"])

    def test_a_stop_ends_the_visit_so_the_station_did_not_work_while_it_lasted(self):
        event = lambda at, kind, **more: {"time": at, "event": kind, "attempt": "a-0009", **more}
        begun = [event(T(12, 0), "attempt_started", request="#5 x"), event(T(12, 0), "call_started", role="implementer")]
        stations = lambda *more: [(s["station"], s["start"], s["end"]) for s in self.build(events=begun + list(more))["runs"][0]["stations"]]
        again = event(T(12, 40), "call_started", role="implementer")
        self.assertEqual(stations(event(T(12, 10), "attempt_paused", status="stopped"), event(T(12, 39), "attempt_resumed"), again),
                         [("implement", T(12, 0), T(12, 10)), ("implement", T(12, 40), None)])
        self.assertEqual(stations(event(T(12, 40), "candidate_checks_started"), again), [("implement", T(12, 0), None)],
                         "a step without any length in between ends no visit")

    def test_live_segment_ends_now(self):
        segs = self.seat[2]["segments"]
        self.assertEqual(len(segs), 1)
        self.assertEqual(segs[0]["station"], "implement")
        self.assertIs(segs[0]["live"], True)
        self.assertEqual(segs[0]["end"], NOWI)
        self.assertEqual(self.seat[2]["state"], "busy")
        self.assertEqual(self.seat[2]["current"]["run"], "a-0002")
        self.assertEqual(self.seat[2]["agency"], "console")
        self.assertEqual(self.d["window"]["end"], NOWI)
        self.assertEqual(self.d["generated_at"], NOWI)

    def test_waiting_segment(self):
        segs = self.seat[3]["segments"]
        self.assertEqual([s["station"] for s in segs], ["implement", "wait"])
        self.assertIs(segs[0]["live"], False)
        self.assertEqual(segs[1]["start"], T(12, 45))
        self.assertIs(segs[1]["live"], True)
        self.assertEqual(segs[1]["end"], NOWI)
        self.assertEqual(self.seat[3]["state"], "waiting")
        self.assertEqual(self.seat[3]["current"]["station"], "wait")
        run = next(r for r in self.d["runs"] if r["id"] == "a-0003")
        self.assertEqual((run["state"], run["kernel_waiting"]), ("waiting", None))

    def test_a_kernel_change_that_waits_for_its_approval_says_what_the_kernel_wrote(self):
        why = "The candidate Kernel is frozen. Read the summary: `sia kernel-pending`; approve: `sia approve-kernel a-0003 abcdef123456`"
        pause = {"time": T(12, 45), "event": "attempt_paused", "attempt": "a-0003", "status": "waiting", "phase": "kernel_waiting", "reason": why}

        def waits(*more):
            d = self.build(events=[*EVENTS[:-1], pause, *more])
            return next((r["state"], r["kernel_waiting"]) for r in d["runs"] if r["id"] == "a-0003")
        self.assertEqual(waits(), ("waiting", why))
        verdict = {"time": T(12, 50), "event": "kernel_verdict_given", "attempt": "a-0003", "verdict": "approve"}
        self.assertEqual(waits(verdict), ("waiting", None), "approved: nothing keeps it from going on")
        self.assertEqual(waits(verdict, {"time": T(12, 51), "event": "attempt_resumed", "attempt": "a-0003"}), ("running", None))

    def test_idle_line(self):
        self.assertEqual(self.seat[4]["state"], "idle")
        self.assertIsNone(self.seat[4]["current"])
        self.assertEqual(self.seat[4]["segments"], [])
        # all Runs on Seat 1 are done: idle too
        self.assertEqual(self.seat[1]["state"], "idle")
        self.assertIsNone(self.seat[1]["current"])

    def test_triage_is_its_own_station(self):
        segs = [s for s in self.seat[1]["segments"] if s["run"] == "a-0004"]
        self.assertEqual([s["station"] for s in segs], ["triage"])
        self.assertEqual(segs[0]["end"], T(12, 50))

    def test_version_marker(self):
        self.assertEqual(self.d["version"], {"current": 7, "today": 1})
        self.assertEqual(len(self.d["releases"]), 1)
        rel = self.d["releases"][0]
        self.assertEqual((rel["version"], rel["at"], rel["seat"], rel["run"]), (7, T(12, 39), 1, "a-0001"))
        dv = self.d["deliverables"][0]
        self.assertEqual((dv["agency"], dv["kind"], dv["number"], dv["summary"]), ("sia", "version", 7, "把 A 改成 B。"))

    def test_a_notes_summary_is_its_first_real_sentence_after_any_heading(self):
        for note, want in {
            "## What changed\nThe board shows the plan. More follows.": "The board shows the plan.",
            "# v241\n\n## What changed\n\n- Titles are whole.\n- More.": "Titles are whole.",
            "## 改了什么\n把 A 改成 B。其余略。": "把 A 改成 B。",
            "## What changed\n1. The board shows the plan.\n2. More.": "The board shows the plan.",
            "## What changed\n1. **Numbers**\n   The strip wraps. More.": "The strip wraps.",
            "## What changed\n```sh\nnpm test\n```\nThe board shows the plan.": "The board shows the plan.",
            "**What changed**\nThe board.": "The board.",
            "**What changed:**\n- **Titles** are whole. More.": "Titles are whole.",
            "**The board shows the plan.**\nMore.": "The board shows the plan.",
            "##改了什么\n把 A 改成 B。": "把 A 改成 B。",
            "## 改了什么 把 A 改成 B。": "把 A 改成 B。",
            "## 改了什么\n1、把 A 改成 B。\n2、其余": "把 A 改成 B。",
            "---\n## What changed\n***\nThe board.": "The board.",
            "#12 is fixed. More.": "#12 is fixed.",
            "1.5x faster. More.": "1.5x faster.",
            "```sh\nnpm test\n```": "npm test",
            "## Only a heading\n```sh\nnpm test\n```": "Only a heading",
            "No heading, no full stop": "No heading, no full stop",
            "## Only a heading": "Only a heading",
            "": "",
            None: "",
        }.items():
            self.assertEqual(export_live.first_sentence(note), want, note)

    def test_the_run_result_and_the_deliverable_say_the_same_sentence(self):
        run = next(r for r in self.d["runs"] if r["id"] == "a-0001")
        self.assertEqual(run["result"], "Installed v7: 把 A 改成 B。")
        self.assertEqual(self.d["releases"][0]["summary"], self.d["deliverables"][0]["summary"])

    def test_a_title_is_exported_whole_wherever_it_stands(self):
        title = "a long title " * 18 + "with an end"
        self.assertLessEqual(len(title), export_live.TITLE_MAX)
        events = [dict(e, request=f"#9 {title}") if e.get("attempt") == "a-0002" and e["event"] == "attempt_started" else e for e in EVENTS]
        d = self.build(events=events, inbox={"items": [{"issue": 9, "status": "pending", "asked_at": T(12, 55)}]})
        run = next(r for r in d["runs"] if r["id"] == "a-0002")
        self.assertEqual(run["title"], title)
        self.assertEqual(d["seats"][1]["current"]["title"], title)
        self.assertEqual(d["seats"][1]["segments"][0]["title"], title)
        self.assertEqual(d["decisions"][0]["subject"], f"#9 {title}")

    def test_ticket_link_from_config_repo(self):
        run = next(r for r in self.d["runs"] if r["id"] == "a-0002")
        self.assertEqual(run["ref"], "https://github.com/owner/console/issues/9")

    def test_projects_sia_is_not_a_project(self):
        cfg = {"agent": {"slots": [{}]},
               "projects": {"console": {"repo": "o/console"}, "sia": {"repo": "o/sia"}}}
        ev = [
            {"time": T(12, 0), "event": "attempt_started", "attempt": "a-1", "request": "#1 x"},
            {"time": T(12, 5), "event": "project_pr_merged", "attempt": "a-1",
             "pr_url": "https://github.com/o/console/pull/3"},
            {"time": T(12, 6), "event": "version_installed", "attempt": "a-1", "version": 1, "commit": "abc1234"},
        ]
        d = self.build(config=cfg, events=ev)
        self.assertEqual(d["agencies"], ["sia", "console"])
        pr = next(x for x in d["deliverables"] if x["kind"] == "pr")
        self.assertEqual(pr["agency"], "console")

    def test_capacity(self):
        self.assertEqual(self.d["capacity"][0]["harness"], "claude-code")
        self.assertEqual(self.d["capacity"][0]["percent"], 55)

    def test_clean_input_has_empty_warnings(self):
        self.assertEqual(self.d["warnings"], [])


class Models(ExportCase):
    """Model names come only from records (call_started's model field); the script names none itself."""

    def seats(self, extra):
        ev = [
            {"time": T(12, 10), "event": "attempt_started", "attempt": "a-0001", "request": "#5 x"},
            {"time": T(12, 10), "event": "programs_assigned", "attempt": "a-0001", "slot": 0, "programs": {}},
        ] + extra
        return {s["id"]: s for s in self.build(events=ev, config={"agent": {"slots": [{"implementer": "codex"}, {}]}, "projects": {}})["seats"]}

    def test_models_are_what_the_records_say(self):
        seats = self.seats([
            {"time": T(12, 11), "event": "call_started", "attempt": "a-0001", "role": "implementer", "adapter": "codex", "model": "model-from-the-record"},
            {"time": T(12, 20), "event": "call_started", "attempt": "a-0001", "role": "reviewer", "adapter": "claude-code", "model": "another-recorded-model"},
        ])
        self.assertEqual(seats[1]["models"], {"implementer": "model-from-the-record", "reviewer": "another-recorded-model"})
        self.assertEqual(seats[1]["current"]["model"], "another-recorded-model")
        self.assertEqual(seats[2]["models"], {})

    def test_records_without_a_model_give_no_model(self):
        seats = self.seats([
            {"time": T(12, 11), "event": "call_started", "attempt": "a-0001", "role": "implementer", "adapter": "codex", "model": "model-from-the-record"},
            {"time": T(12, 20), "event": "call_started", "attempt": "a-0001", "role": "reviewer", "adapter": "claude-code"},
            {"time": T(12, 30), "event": "call_started", "attempt": "a-0001", "role": "triage", "model": 7},
        ])
        self.assertEqual(seats[1]["models"], {"implementer": "model-from-the-record"})
        self.assertEqual(seats[1]["current"]["model"], "", "this call's record names no model: do not borrow another call's, do not guess")

    def test_default_fixture_names_no_model(self):
        d = self.build()
        self.assertEqual([s["models"] for s in d["seats"]], [{}, {}, {}, {}])
        self.assertEqual([s["current"]["model"] for s in d["seats"] if s["current"]], ["", ""])

    def test_script_source_names_no_model(self):
        src = SCRIPT.read_text(encoding="utf-8")
        for name in ("claude-sonnet", "claude-opus", "claude-haiku", "gpt-", "gemini"):
            self.assertNotIn(name, src)


class Decisions(ExportCase):
    def test_list(self):
        ds = self.build()["decisions"]
        # pending first, then newest first; yesterday's not listed
        self.assertEqual([d["kind"] for d in ds], ["thinking", "approved", "answered", "rejected"])
        thinking, approved, answered, rejected = ds
        self.assertEqual(thinking["subject"], "#20")
        self.assertEqual(thinking["at"], T(12, 55))
        self.assertNotIn("waited_seconds", thinking)
        self.assertEqual((approved["subject"], approved["at"], approved["waited_seconds"]), ("#5 做点事", T(12, 30, 30), 90))
        self.assertEqual((answered["subject"], answered["reason"], answered["waited_seconds"]), ("用哪个？", "用 A", 60))
        self.assertEqual((rejected["subject"], rejected["reason"], rejected["waited_seconds"]),
                         ("#9 [console] 加页面", "不行", 600))
        for d in ds:
            self.assertEqual(d["by"], "decision-maker")

    def test_empty_inbox(self):
        self.assertEqual(self.build(inbox={"items": []})["decisions"], [])


class Window(ExportCase):
    def test_clip(self):
        d = self.build(window=27)  # window from 12:33
        self.assertEqual(d["window"], {"start": T(12, 33), "end": NOWI, "minutes": 27})
        segs = [s for s in d["seats"][0]["segments"] if s["run"] == "a-0001"]
        # implement and review ended before 12:30: dropped; the check is clipped to 12:33; land unchanged
        self.assertEqual([(s["station"], s["start"], s["end"]) for s in segs],
                         [("check", T(12, 33), T(12, 35)), ("land", T(12, 35), T(12, 40))])

    def test_run_out_of_window_not_listed(self):
        d = self.build(window=15)  # from 12:45: a-0001 (ended 12:40) is out
        self.assertNotIn("a-0001", [r["id"] for r in d["runs"]])
        self.assertIn("a-0004", [r["id"] for r in d["runs"]])
        self.assertEqual(d["seats"][0]["segments"][0]["station"], "triage")


class Warnings(ExportCase):
    def check(self, d, needle):
        self.assertTrue(any(needle in w for w in d["warnings"]), d["warnings"])

    def test_records_and_the_run_count_are_known_only_when_they_were_read(self):
        """Not read is not zero; a home where nothing was ever written is neither broken nor counted."""
        d = self.build()
        self.assertEqual((d["records"], d["run_stats"]["total"]), ("read", 4))
        d = self.build(events="")
        self.assertEqual((d["records"], d["run_stats"]["total"]), ("read", 0))
        d = self.build(events="not json\n")
        self.assertEqual((d["records"], d["run_stats"]["total"]), ("read", None))
        never = self.home(events=None)  # SIA makes the records folder with its first event
        d = export_live.build(never, 60, now=NOW)
        self.assertEqual((d["records"], d["run_stats"]["total"]), ("none", None))
        self.check(d, "There is no events.jsonl yet")
        self.assertFalse(any("Cannot read events" in w for w in d["warnings"]))
        (never / "kernel/records").mkdir()  # the folder is there, its file is gone
        d = export_live.build(never, 60, now=NOW)
        self.assertEqual((d["records"], d["run_stats"]["total"], d["version"]["today"]), ("unreadable", None, None))
        self.check(d, "Cannot read events.jsonl")
        d = export_live.build(never / "nowhere", 60, now=NOW)
        self.assertEqual(d["records"], "unreadable")

    def test_missing_events(self):
        d = self.build(events=None)
        self.check(d, "events.jsonl")
        self.assertEqual(len(d["seats"]), 4)
        self.assertEqual(d["seats"][0]["segments"], [])

    def test_bad_lines_skipped(self):
        text = "不是 json\n[1,2]\n" + json.dumps({"time": "坏时间", "event": "x"}) + "\n" + \
            "\n".join(json.dumps(e) for e in EVENTS) + "\n"
        d = self.build(events=text)
        self.check(d, "skipped 3 unreadable lines")
        self.assertEqual(d["version"]["current"], 7)

    def test_a_record_in_a_form_it_does_not_know_costs_that_record_only(self):
        def with_one(**e):
            return self.build(events=[*EVENTS, {"time": T(12, 11), "attempt": "a-0001", **e}])
        whole = self.build()
        for e in ({"event": "version_installed"}, {"event": "version_installed", "version": "many"}, {"event": "programs_assigned", "slot": "x"},
                  {"event": "programs_assigned", "slot": float("inf")}, {"event": "call_started", "role": ["reviewer"]},
                  {"event": "question_answered", "attempt": None}, {"event": "question_answered", "attempt": "seven"},
                  {"event": "attempt_paused", "attempt": None}):
            d = with_one(**e)
            self.assertEqual(d["warnings"], ["events.jsonl: skipped 1 records in a form this page does not know"], e)
            self.assertEqual((d["version"], d["deliverables"], d["decisions"]), (whole["version"], whole["deliverables"], whole["decisions"]), e)
        for e in ({"attempt": ["a-0001"]}, {"time": "2026-12-09T12:11:00"}):  # no text, no zone: nothing could be done with either
            d = with_one(event="attempt_ended", **e)
            self.assertEqual((d["warnings"], d["runs"]), (["events.jsonl: skipped 1 unreadable lines"], whole["runs"]), e)
        self.assertEqual(with_one(event="project_started", project=["a"])["warnings"], [])
        self.assertEqual(with_one(event="attempt_ended", status=["failed"])["warnings"], [])
        self.assertEqual(with_one(event="dispatch_paused", program=["a"])["paused"], whole["paused"])

    def test_a_setting_in_a_form_it_does_not_know_costs_that_setting_only(self):
        for slots in (3, {"a": 1}, ["claude-code"], [{"implementer": ["claude-code"]}]):
            d = self.build(config={**CONFIG, "agent": {"slots": slots}})
            self.assertEqual((d["warnings"], d["seats"], len(d["runs"])), (["config.json: agent.slots has the wrong type"], [], len(self.build()["runs"])), slots)
        d = self.build(inbox={"items": {"a": 1}})
        self.assertEqual((d["warnings"], d["decisions"]), (["inbox.json: items has the wrong type"], []))
        d = self.build(inbox={"items": [{"issue": float("inf"), "status": "pending"}]})
        self.assertEqual(d["warnings"], ["inbox.json: skipped 1 unreadable items"])
        good = {"tokens_today": 5, "tokens_limit": 10}
        for odd in (3, {"windows": [1]}, {"windows": {"seven_day": {"used_percent": 5, "resets_at": "soon"}}}):
            d = self.build(plan={"claude-code": odd, "codex": good})
            self.assertEqual((d["warnings"], d["capacity"]), (["plan.json: what it says of claude-code cannot be read"], [{"harness": "codex", **good}]), odd)
        d = self.build(plan={"claude-code": {"windows": {"seven_day": {"used_percent": 5, "resets_at": None}}}, "codex": good})
        self.assertEqual((d["warnings"], d["capacity"]), ([], [{"harness": "codex", **good}]), "SIA writes this where a program names no time")

    def test_missing_config(self):
        d = self.build(config=None)
        self.check(d, "config.json")
        self.assertEqual(d["seats"], [])

    def test_corrupt_config(self):
        d = self.build(config="{坏了")
        self.check(d, "config.json")
        self.assertEqual(d["seats"], [])

    def test_no_inbox_yet_is_not_a_problem(self):
        d = self.build(inbox=None)
        self.assertEqual(d["warnings"], [])
        self.assertEqual(d["decisions"], [])
        self.assertEqual(len(d["seats"]), 4)

    def test_corrupt_inbox(self):
        d = self.build(inbox="[[[")
        self.check(d, "inbox.json")
        self.assertEqual(d["decisions"], [])

    def test_inbox_item_with_bad_time_skipped(self):
        d = self.build(inbox={"items": [{"issue": 5, "status": "answered", "approved": True,
                                         "asked_at": "坏", "answered_at": T(12, 0)}, "不是对象"]})
        self.check(d, "inbox.json")
        self.assertEqual(d["decisions"], [])

    def test_no_plan_reading_yet_is_not_a_problem(self):
        d = self.build(plan=None)
        self.assertEqual(d["warnings"], [])
        self.assertEqual(d["capacity"], [])

    def test_corrupt_plan(self):
        self.check(self.build(plan="[[["), "plan.json")

    def test_everything_missing_still_valid_output(self):
        d = self.build(events=None, config=None, inbox=None, plan=None)
        self.assertEqual(len(d["warnings"]), 2)
        for k in ("seats", "runs", "decisions", "deliverables", "releases", "feed", "capacity"):
            self.assertEqual(d[k], [])
        json.dumps(d)


NOTE = "## What changed\nThe list opens on the day somebody opens it.\n\n## What ran\n12 tests passed, 2 of them new."


def done(n, order, project=None, day="2026-12-09", **more):
    """The events of a Run that is over, long before the window."""
    a, t = f"a-{n:04d}", f"{day}T{n // 60:02d}:{n % 60:02d}:00+08:00"
    start = {"time": t, "event": "attempt_started", "attempt": a, "request": f"#{order} T{order}", "item": order}
    return [{**start, **({"project": project} if project else {})}, {"time": t, "event": "attempt_ended", "attempt": a, "status": "succeeded", "reason": "Done.", **more}]


class Desk(ExportCase):
    """`desk`: what only the page for the person gets, with --desk."""
    def desk(self, *events, attempts=None, triage=None, warnings=(), **kw):
        home = self.home(events=[*EVENTS, *events], **kw)
        for a, record in (attempts or {}).items():
            path = home / f"kernel/state/attempts/{a}.json"
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(record if isinstance(record, str) else json.dumps(record), encoding="utf-8")
        if triage is not None:
            (home / "kernel/channel/triage.json").write_text(triage if isinstance(triage, str) else json.dumps({"items": triage}), encoding="utf-8")
        d = export_live.build(home, 60, now=NOW, desk=True)
        self.assertEqual([w for w in d["warnings"] if "triage" in w], list(warnings))
        return d["desk"]

    def test_only_who_asks_gets_it(self):
        self.assertNotIn("desk", self.build())

    def test_a_home_without_any_of_it_has_none_and_one_without_records_is_not_known(self):
        self.assertEqual(self.desk(inbox=None), {"asked": {}, "alone": [], "runs": [], "notes": {}, "sent_back": {}, "handed_on": [], "by_hand": {}, "untested": [], "goal": None, "whose": {"a-0001": "#5", "a-0002": "#9", "a-0003": "#12", "a-0004": ""}})
        new = self.home(events=None)
        self.assertEqual(export_live.build(new, 60, now=NOW, desk=True)["desk"]["whose"], {}, "SIA has done nothing yet")
        (new / "kernel/records").mkdir()
        self.assertIsNone(export_live.build(new, 60, now=NOW, desk=True)["desk"], "its records are gone")

    def test_since_when_an_open_item_waits(self):
        inbox = {"items": [{"number": 14, "status": "open", "asked_at": T(12, 55)}, {"number": 13, "status": "answered", "asked_at": T(12, 50)}, {"number": 12, "status": "open"}]}
        self.assertEqual(self.desk(inbox=inbox)["asked"], {"14": T(12, 55)})

    def test_every_run_says_what_it_was_for_and_the_picking_ones_say_that(self):
        pick = [{"time": T(9, m), "event": event, "attempt": "a-0009"} for m, event in enumerate(("attempt_started", "picking_started", "attempt_ended"))]
        whose = self.desk(*pick, *done(5, 7))["whose"]
        self.assertEqual((whose["a-0009"], whose["a-0005"], whose["a-0004"]), ("picking", "#7", ""))

    def test_the_note_is_the_record_s_own_or_what_the_reviewer_said_since_the_last_pass(self):
        said = lambda **words: {"role": "reviewer", "ok": True, "result": words}
        waits = {"time": T(12, 46), "event": "attempt_paused", "attempt": "a-0003", "status": "waiting", "phase": "kernel_waiting", "reason": "Read the summary."}
        notes = self.desk(waits, *done(5, 7), *done(6, 8), *done(7, 10), *done(8, 11), attempts={
            "a-0001": {"change_note": f"{NOTE}\n", "history": [said(verdict="pass", change_note="an older one")]},
            "a-0003": {"history": [said(verdict="pass"), said(change_note="Before."), said(verdict="fail"), said(verdict="pass"), said(change_note=NOTE), {"role": "implementer", "ok": True, "result": {"change_note": "mine"}}]},
            "a-0005": {"history": [said(verdict="pass", change_note="Old."), said(verdict="fail", change_note="No.")]},
            "a-0006": "{oops",
            "a-0007": {"change_note": "x" * 20000},
        })["notes"]
        self.assertEqual(notes, {"a-0001": NOTE, "a-0003": NOTE, "a-0007": "x" * 20000}, "whole, and a Run without one is left out")

    def test_why_the_reviewer_sent_it_back_each_time_in_order(self):
        def said(verdict, role="reviewer", **more):
            return {"step": "review", "role": role, "ok": True, "result": {"verdict": verdict, "report": "Long.", **more}}
        again = [{"event": "call_started", "attempt": "a-0001", "role": role, "time": f"2026-12-05T11:5{n}:00+08:00"} for n, role in enumerate(("implementer", "reviewer") * 2)]
        history = [said("fail", why=" Two dates\nare refused. "), said("fail"), said("fail", why=7), said("fail", role="implementer", why="No."), said("pass", why="No."), {"role": "reviewer"}, "x"]
        self.assertEqual(self.desk(*again, attempts={"a-0001": {"history": history}})["sent_back"], {"a-0001": ["Two dates are refused.", None, None]})
        for nothing in ([said("fail")], None):
            self.assertEqual(self.desk(*again, attempts={"a-0001": {"history": nothing}})["sent_back"], {})
        self.assertEqual(self.desk(attempts={"a-0002": {"history": history}})["sent_back"], {}, "it was at no station twice, so nobody reads its record")
        self.assertEqual(self.desk(*done(3, 9, status="failed"), attempts={"a-0003": {"history": [said("fail", why="Too slow.")]}})["sent_back"], {"a-0003": ["Too slow."]}, "its Line has no way back")
        long = self.desk(*again, attempts={"a-0001": {"history": [said("fail", why="Long. " * 99)]}})["sent_back"]["a-0001"][0]
        self.assertEqual((len(long), long[-3:]), (300, "g.…"))

    def test_a_failed_run_hands_its_change_on_when_the_reviewer_had_judged_it(self):
        copied = {"kernel": "review_copy", "ok": True}
        judged = {"history": [copied, {"role": "reviewer", "result": {"verdict": "fail"}}]}
        runs = [*done(5, 7, status="failed"), *done(6, 8, status="failed"), *done(7, 10), *done(8, 11, status="failed"), *done(9, 12, status="failed"), *done(10, 13, status="failed")]
        records = {"a-0009": {"history": [{**copied, "ok": False}, *judged["history"][::-1]]},  # that was of its plan
                   "a-0010": {**judged, "first_base": 4},  # another version came in while it worked
                   "a-0005": judged, "a-0006": {"history": [{"role": "implementer", "result": {}}]}, "a-0007": judged,
                   "a-0008": {"history": [copied, {"role": "reviewer", "result": {"verdict": "pass"}}, {"role": "reviewer", "result": {"done": True}}]}}
        records["a-0001"] = judged  # at each station twice, and still at work
        twice = [{"event": "call_started", "attempt": "a-0001", "role": role, "time": f"2026-12-05T11:5{n}:00+08:00"} for n, role in enumerate(("implementer", "reviewer") * 2)]
        self.assertEqual(sorted(self.desk(*twice, *runs, attempts=records)["handed_on"]), ["a-0005", "a-0008"])

    def test_in_how_many_files_somebody_changed_something_by_hand(self):
        """SIA looks before a Run begins and again before its change goes in."""
        saved = lambda run, **more: {"event": "project_saved", "attempt": run, "time": "2026-12-05T11:50:00+08:00", "commit": "c" * 40, **more}
        self.assertEqual(self.desk(saved("a-0001", files=1), saved("a-0002", files=3), saved(None, files=9), saved("a-0003"), saved("a-0777", files=2), saved("a-0002", files=2))["by_hand"], {"a-0001": 1, "a-0002": 3})

    def test_which_runs_had_no_tests_goes_by_what_each_had_for_a_command(self):
        of = lambda *check: {"project": {"name": "my-app", "check": [*check]}}
        records = {"a-0004": of("true"), "a-0005": of("true"), "a-0006": of("npm", "test"), "a-0007": {"project": "my-app"}, "a-0008": of("true")}
        runs = [*done(4, 11), *done(5, 7), *done(6, 8), *done(7, 10), *done(8, 11, status="failed"), *done(9, 12)]
        self.assertEqual(sorted(self.desk(*runs, attempts=records)["untested"]), ["a-0005", "a-0008"],
                         "one without a record is not said to have had none, and an Order goes by its newest Run")
        self.assertEqual(sorted(self.desk(*runs, attempts={**records, "a-0001": of("true"), "a-0002": of("make"), "a-0003": of("true")})["untested"]),
                         ["a-0001", "a-0003", "a-0005", "a-0008"], "and one that is not over is asked too, as its Check says so already")

    def test_a_note_and_a_reason_go_through_the_filter_for_secrets(self):
        config = {**CONFIG, "projects": {"console": {"check": ["env", "TOKEN=abc123def", "make"]}}}
        desk = self.desk({"time": T(12, 7), "event": "keeper_action", "action": "resume", "outcome": "executed", "target": "a-0003", "reason": "I saw abc123def."},
                         *done(3, 9, status="failed"), config=config, attempts={"a-0001": {"change_note": "It ran with TOKEN=abc123def set."},
                                                                                "a-0003": {"history": [{"role": "reviewer", "result": {"verdict": "fail", "why": "abc123def is refused."}}]}})
        self.assertEqual((desk["notes"]["a-0001"], desk["alone"][0]["why"], desk["sent_back"]), ("It ran with … set.", "I saw ….", {"a-0003": ["… is refused."]}))

    def test_the_runs_of_the_issues_that_the_console_lists_are_there_however_many_came_after(self):
        """The newest one of each Order, the last few of each Agency, and none that the data has already."""
        console = [e for n in range(1, 7) for e in done(100 + n, 100 + n, "console")]
        with mock.patch.multiple(export_live, OLDER_RUNS=2, CLOSED_SHOWN=4):
            desk = self.desk(*done(50, 60), *done(51, 60), *console, *done(110, 101, "console"), *done(111, 70), attempts={"a-0110": {"change_note": NOTE}, "a-0106": {"change_note": NOTE}, "a-0102": {"change_note": NOTE}})
        self.assertEqual([(r["id"], r["order"]) for r in desk["runs"]], [("a-0051", "#60"), ("a-0106", "#106"), ("a-0105", "#105"), ("a-0104", "#104")])
        self.assertEqual(sorted(desk["notes"]), ["a-0106", "a-0110"], "a note is there for the same Runs only")

    def test_what_was_decided_without_the_person_newest_first_with_the_reason(self):
        verdict = lambda **more: {"time": T(12, 1), "event": "order_verdict", "by": "keeper", "tier": "act", "outcome": "done", "target": 20, "title": "Add a flag", "reason": "It is small.", **more}
        desk = self.desk(
            verdict(verdict="approve"),
            verdict(verdict="duplicate", of=9, time=T(12, 2)),
            verdict(verdict="approve", tier="propose", time=T(12, 3)),
            verdict(verdict="approve", outcome="refused", time=T(12, 4)),
            verdict(verdict="approve", by="person", time=T(12, 5)),
            {"time": T(12, 6), "event": "keeper_action", "action": "unpause", "outcome": "executed", "target": "claude-code", "reason": "The plan is new."},
            {"time": T(12, 7), "event": "keeper_action", "action": "resume", "outcome": "executed", "target": "a-0003", "reason": "It can go on."},
            {"time": T(12, 8), "event": "keeper_action", "action": "resume", "outcome": "failed", "target": "a-0003"},
            {"time": T(12, 9), "event": "order_auto_approved", "issue": 21, "attempt": "a-0002"},
            triage=[
                {"issue": 22, "proposal": {"reason": "Nobody can reach it."}, "final": {"by": "triage", "decision": "reject", "at": T(12, 11)}, "overruled": True},
                {"attempt": "a-0003", "proposal": {"reason": "The Order says so."}, "final": {"by": "triage", "decision": "answer", "note": "Use A.", "at": T(12, 12)}},
                {"issue": 23, "proposal": {"reason": "x"}, "final": {"by": "person", "decision": "approve", "at": T(12, 13)}},
                {"issue": 24, "proposal": {"reason": "x"}}, "odd", None,
            ])
        self.assertEqual([(d["by"], d["did"], d["order"] or d["run"] or d["title"], d["why"], d["overruled"]) for d in desk["alone"]], [
            ("triage", "answered", "a-0003", "The Order says so.", False), ("triage", "declined", "#22", "Nobody can reach it.", True),
            ("picking", "approved", "#21", "", False), ("keeper", "resumed", "a-0003", "It can go on.", False), ("keeper", "unpaused", "Claude Code", "The plan is new.", False),
            ("keeper", "duplicate", "#20", "It is small.", False), ("keeper", "approved", "#20", "It is small.", False)])
        self.assertEqual((desk["alone"][0]["said"], desk["alone"][5]["of"]), ("Use A.", "#9"))

    def test_triage_records_that_cannot_be_read_are_said_and_the_rest_is_there(self):
        keeper = {"time": T(12, 7), "event": "keeper_action", "action": "resume", "outcome": "executed", "target": "a-0003", "reason": "It can go on."}
        self.assertEqual(len(self.desk(keeper, triage="{oops", warnings=["triage.json is not valid JSON"])["alone"]), 1)
        self.assertEqual(self.desk(triage='{"items": 3}')["alone"], [])


LIST = """# Acceptance list

## \u53ea\u80fd\u9760\u771f\u5b9e\u8fd0\u884c\u6ee1\u8db3\u7684\u6761\u4ef6

Only a real run can meet B1.3 and C1.

## \u4ed3\u5e93\u5185\u53ef\u6ee1\u8db3

A change to a file can meet B2.1.

## B1 It runs with nobody there
This is about the first priority.
- **B1.1 A Run that does nothing is ended.** How to check: `MAX_IDLE` in
  `sia/workflow.py`. Now: met. The tests
  pass.
- **B1.2 Void: replaced by B1.3.** It asked for less.
- **B1.3 It went on by itself.** How to check: the records of a real run. Now: not met: it has not
  happened yet.

## B2 It picks its work

Something about this group. Now: met.

- **B2.1 The rules are written down.** The file is there. Now: cannot check: TOKEN=abc123def is in it.
- **B2.2 Nobody filled in how it stands.** How to check: ask.
- not a condition
"""
GOAL = "# The factory goal\n\nThis file is the goal.\n\n## Goal\n\nSIA is a factory.\nIt builds.\n\nMore.\n\n## Not now\n\nNothing."


class Goal(ExportCase):
    """`desk.goal`: SIA's own goal, and what is to be so once it is reached."""
    def goal(self, text, version="295", read=None, **kw):
        home = self.home(**kw)
        for name, said in {"versions/current": version, "versions/v-0295/tree/docs/bootstrap-acceptance.md": text, "state/goal-last-read.json": None if read is None else json.dumps(read)}.items():
            if said is not None:
                (home / "kernel" / name).parent.mkdir(parents=True, exist_ok=True)
                (home / "kernel" / name).write_text(said, encoding="utf-8")
        d = export_live.build(home, 60, now=NOW, desk=True)
        self.assertEqual([w for w in d["warnings"] if "goal" in w], [])
        return d["desk"]["goal"]

    def test_each_condition_says_what_is_to_be_so_how_it_stands_and_why(self):
        config = {**CONFIG, "projects": {"console": {"check": ["env", "TOKEN=abc123def", "make"]}}}
        goal = self.goal(LIST, read={"repo": "o/goal", "files": {"goal.md": {"at": "x", "text": GOAL}}}, config=config)
        self.assertEqual(goal["text"], "SIA is a factory. It builds.")
        self.assertEqual(goal["groups"], [{"id": "B1", "text": "It runs with nobody there"}, {"id": "B2", "text": "It picks its work"}])
        self.assertEqual(goal["conditions"], [
            {"id": "B1.1", "group": "B1", "text": "A Run that does nothing is ended.", "met": True, "how": "`MAX_IDLE` in `sia/workflow.py`.", "now": "The tests pass.", "by_a_run": False},
            {"id": "B1.3", "group": "B1", "text": "It went on by itself.", "met": False, "how": "the records of a real run.", "now": "it has not happened yet.", "by_a_run": True},
            {"id": "B2.1", "group": "B2", "text": "The rules are written down.", "met": None, "how": "The file is there.", "now": "\u2026 is in it.", "by_a_run": False},
            {"id": "B2.2", "group": "B2", "text": "Nobody filled in how it stands.", "met": None, "how": "ask.", "now": "", "by_a_run": False}])

    def test_a_list_with_the_older_marks_reads_the_same(self):
        for word, met in (("\u6ee1\u8db3", True), ("\u4e0d\u6ee1\u8db3", False), ("\u67e5\u4e0d\u4e86", None)):
            goal = self.goal(f"- **B1.1 One.** \u600e\u4e48\u67e5\uff1aask. \u73b0\u5728\uff1a{word}\uff1aso.\n- **B1.2 \u4f5c\u5e9f\uff1aTwo.** x\n")
            self.assertEqual([(c["id"], c["met"], c["how"], c["now"]) for c in goal["conditions"]], [("B1.1", met, "ask.", "so.")])
            self.assertEqual((goal["text"], goal["groups"]), ("", [{"id": "B1", "text": ""}]))

    def test_no_list_is_not_known_and_a_goal_that_cannot_be_read_is_left_out(self):
        self.assertIsNone(self.goal(None))
        self.assertIsNone(self.goal(LIST, version=None))
        self.assertIsNone(self.goal(LIST, version="x"))
        self.assertEqual(self.goal("# Nothing here")["conditions"], [])
        for read in ({}, {"files": 3}, {"files": {"goal.md": "x"}}, {"files": {"goal.md": {"text": 3}}}, {"files": {"goal.md": {"text": "## Goals\n\nx"}}}):
            self.assertEqual(self.goal(LIST, read=read)["text"], "")


class Writing(ExportCase):
    def test_main_writes_file_with_warnings_and_no_tmp(self):
        home = self.home(inbox="[[[")
        out = home / "out" / "live.json"
        out.parent.mkdir()
        self.assertEqual(export_live.main(["x", str(home), str(out)]), 0)
        data = json.loads(out.read_text(encoding="utf-8"))
        self.assertTrue(data["warnings"])
        self.assertEqual(sorted(p.name for p in out.parent.iterdir()), ["live.json"])
        self.assertNotIn("desk", data)
        self.assertEqual(export_live.main(["x", str(home), str(out), "--desk"]), 0)
        self.assertIn("desk", json.loads(out.read_text(encoding="utf-8")))

    def test_failed_write_keeps_old_file_and_leaves_no_tmp(self):
        out = self.home() / "live.json"
        out.write_text('{"old": true}', encoding="utf-8")
        with mock.patch.object(export_live.os, "replace", side_effect=OSError("disk full")):
            with self.assertRaises(OSError):
                export_live.write_atomic({"new": 1}, out)
        self.assertEqual(out.read_text(encoding="utf-8"), '{"old": true}')
        self.assertEqual(sorted(p.name for p in out.parent.iterdir() if p.name.startswith("live")), ["live.json"])

    def test_serialization_failure_writes_nothing(self):
        out = self.home() / "live.json"
        with self.assertRaises(TypeError):
            export_live.write_atomic({"bad": object()}, out)
        self.assertFalse(out.exists())
        self.assertFalse(out.with_suffix(".json.tmp").exists())

    def test_usage_without_args(self):
        with mock.patch("builtins.print"):
            self.assertEqual(export_live.main(["x"]), 2)


class Hygiene(unittest.TestCase):
    def test_script_has_no_machine_specific_text(self):
        src = SCRIPT.read_text(encoding="utf-8")
        for bad in ("/Users/", "/home/", "C:\\", "~/"):
            self.assertNotIn(bad, src)

    def test_stdlib_only(self):
        import ast
        std = set(sys.stdlib_module_names)
        tree = ast.parse(SCRIPT.read_text(encoding="utf-8"))
        mods = set()
        for n in ast.walk(tree):
            if isinstance(n, ast.Import):
                mods |= {a.name.split(".")[0] for a in n.names}
            elif isinstance(n, ast.ImportFrom):
                mods.add((n.module or "").split(".")[0])
        self.assertTrue(mods <= std, mods - std)


PIPE = {"agency": "harmony", "title": "T", "updated": "2026-12-10",
        "stages": [{"id": "0", "name": "n", "status": "done", "who": ["repo"], "blocked_by": "", "evidence": "e", "done_when": "d"}],
        "flow": [{"id": "intake", "name": "需求材料", "status": "ready", "needs_stage": ""}],
        "owner_needs": [{"item": "x", "why": "y", "stage": "2", "status": "open"}]}


class PipelineTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.dir = Path(self.tmp.name)
        self.addCleanup(self.tmp.cleanup)

    def write(self, name, text):
        p = self.dir / name
        p.write_text(text, encoding="utf-8")
        return p

    def run_main(self, *extra):
        home = self.dir / "home"
        (home / "kernel/records").mkdir(parents=True)
        (home / "kernel/records/events.jsonl").write_text("")
        out = self.dir / "live.json"
        code = export_live.main(["x", str(home), str(out), *extra])
        return code, (json.loads(out.read_text(encoding="utf-8")) if out.exists() else None)

    def test_normal_file_is_passed_through_verbatim(self):
        p = self.write("p.json", json.dumps(PIPE, ensure_ascii=False))
        code, data = self.run_main("--pipeline", f"harmony={p}")
        self.assertEqual(code, 0)
        self.assertEqual(data["pipelines"], {"harmony": PIPE})

    def test_repeatable(self):
        p = self.write("p.json", json.dumps(PIPE))
        _, data = self.run_main("--pipeline", f"a={p}", "--pipeline", f"b={p}")
        self.assertEqual(sorted(data["pipelines"]), ["a", "b"])

    def test_no_flag_no_key(self):
        _, data = self.run_main()
        self.assertNotIn("pipelines", data)

    def test_missing_file(self):
        _, data = self.run_main("--pipeline", f"harmony={self.dir / 'nope.json'}")
        self.assertEqual(list(data["pipelines"]["harmony"]), ["error"])
        self.assertTrue(data["pipelines"]["harmony"]["error"])

    def test_bad_json(self):
        p = self.write("p.json", "{not json")
        _, data = self.run_main("--pipeline", f"harmony={p}")
        self.assertIn("error", data["pipelines"]["harmony"])

    def test_bad_fields(self):
        for body in ('[]', '{"agency": "h"}', '{"stages": {}}', '{"stages": [1]}', json.dumps({**PIPE, "flow": "x"}), json.dumps({**PIPE, "owner_needs": [3]})):
            p = self.write("p.json", body)
            self.assertEqual(list(export_live.load_pipeline(p)), ["error"], body)

    def test_bad_argument(self):
        code, _ = self.run_main("--pipeline", "no-equals")
        self.assertEqual(code, 2)


class LineField(ExportCase):
    def segs(self, d):
        return [s for st in d["seats"] for s in st["segments"]]

    def test_default_line_without_mapping(self):
        d = self.build()
        self.assertTrue(d["runs"] and all(r["line"] == "default" for r in d["runs"]))
        self.assertTrue(all(s["line"] == "default" for s in self.segs(d)))

    def test_line_follows_agency_on_runs_segments_and_current(self):
        d = export_live.build(self.home(), 60, now=NOW, lines={"console": "android-to-harmony"})
        runs = {r["id"]: r for r in d["runs"]}
        self.assertEqual(runs["a-0002"]["line"], "android-to-harmony")
        self.assertEqual(runs["a-0001"]["line"], "default")
        self.assertEqual(runs["a-0002"]["category"], "line")
        for s in self.segs(d):
            self.assertEqual(s["line"], "android-to-harmony" if s["agency"] == "console" else "default")
        cur = next(st for st in d["seats"] if st["id"] == 2)["current"]
        self.assertEqual(cur["line"], "android-to-harmony")

    def test_parse_line_args(self):
        self.assertEqual(export_live.parse_line_args(["--line", "h=a-b", "--line", "c=d"]), {"h": "a-b", "c": "d"})
        for bad in ("=x", "h="):  # a value without "=" is a Line package path (console.json), not an error
            with self.assertRaises(ValueError):
                export_live.parse_line_args(["--line", bad])
        self.assertEqual(export_live.parse_line_args(["--line", "console.json"]), {})
        self.assertEqual(export_live.parse_line_file_args(["--line", "console.json", "--line", "h=a"]), "console.json")

    def test_main_line_flag_overrides_pipeline_file_line(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        d = Path(tmp.name)
        pf = d / "p.json"
        pf.write_text(json.dumps({"stages": [], "line": "android-to-harmony"}), encoding="utf-8")
        out = d / "live.json"
        home = self.home()
        self.assertEqual(export_live.main(["x", str(home), str(out), "--pipeline", f"console={pf}"]), 0)
        data = json.loads(out.read_text(encoding="utf-8"))
        self.assertEqual({r["id"]: r["line"] for r in data["runs"]}["a-0002"], "android-to-harmony")
        self.assertEqual(export_live.main(["x", str(home), str(out), "--pipeline", f"console={pf}", "--line", "console=x"]), 0)
        data = json.loads(out.read_text(encoding="utf-8"))
        self.assertEqual({r["id"]: r["line"] for r in data["runs"]}["a-0002"], "x")

    def export(self, body, *extra):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        d = Path(tmp.name)
        pf = d / "p.json"
        pf.write_text(body, encoding="utf-8")
        out = d / "live.json"
        self.assertEqual(export_live.main(["x", str(self.home()), str(out), "--pipeline", f"console={pf}", *extra]), 0)
        data = json.loads(out.read_text(encoding="utf-8"))
        return data, {r["id"]: r["line"] for r in data["runs"]}

    def test_line_flag_fills_pipeline_line(self):
        data, _ = self.export(json.dumps({"stages": []}), "--line", "console=android-to-harmony")
        self.assertEqual(data["pipelines"]["console"]["line"], "android-to-harmony")

    def test_line_flag_does_not_override_pipeline_own_line(self):
        data, _ = self.export(json.dumps({"stages": [], "line": "own"}), "--line", "console=x")
        self.assertEqual(data["pipelines"]["console"]["line"], "own")

    def test_broken_pipeline_keeps_its_line(self):
        data, runs = self.export(json.dumps({"stages": "bad", "line": "android-to-harmony"}))
        self.assertEqual(runs["a-0002"], "android-to-harmony")
        self.assertIn("error", data["pipelines"]["console"])

    def test_broken_pipeline_without_line_warns(self):
        data, runs = self.export("{not json")
        self.assertEqual(runs["a-0002"], "default")
        self.assertTrue(any("console" in w and "line" in w for w in data["warnings"]))

    def test_broken_pipeline_with_line_flag_no_warning(self):
        data, runs = self.export("{not json", "--line", "console=x")
        self.assertEqual(runs["a-0002"], "x")
        self.assertFalse(any("no line from it" in w for w in data["warnings"]))

    def test_broken_pipeline_title_line_matches_runs(self):
        data, runs = self.export(json.dumps({"stages": "bad"}), "--line", "console=android-to-harmony")
        self.assertEqual(runs["a-0002"], "android-to-harmony")
        self.assertEqual(data["pipelines"]["console"]["line"], "android-to-harmony")
        self.assertIn("error", data["pipelines"]["console"])
        data, runs = self.export(json.dumps({"stages": "bad", "line": "own"}))
        self.assertEqual(data["pipelines"]["console"]["line"], runs["a-0002"])

    def test_known_agency_without_runs_no_name_warning(self):
        data, _ = self.export(json.dumps({"stages": []}))
        self.assertFalse(any("matches no Agency" in w for w in data["warnings"]))

    def test_pipeline_name_mismatch_warns(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        d = Path(tmp.name)
        pf = d / "p.json"
        pf.write_text(json.dumps({"stages": [], "line": "l"}), encoding="utf-8")
        out = d / "live.json"
        export_live.main(["x", str(self.home()), str(out), "--pipeline", f"other={pf}"])
        data = json.loads(out.read_text(encoding="utf-8"))
        self.assertTrue(any("other" in w for w in data["warnings"]))


DEFAULT_SOURCE = """
from sia import definition
MAX_RETURNS = 3      # how often
DEFAULT_DEFINITION = definition.parse({
    "name": "default",
    "nodes": [
        {"id": "review", "kind": "agent", "station": "review", "needs": ["review-copy"], "criteria": SOME_LIST},
        {"id": "work", "kind": "agent", "station": "implement", "brief": BRIEF[IMPLEMENTER]},
        {"id": "review-copy", "kind": "gate", "needs": ["work"], "op": "review_copy"},
    ],
    "after": ["check", "install"],
})
"""
PORT = {"name": "page-port", "purpose": "Port one page.", "nodes": [
    {"id": "review", "kind": "agent", "station": "page-review", "role": "judge", "needs": ["review-copy"], "reject_to": "build", "max_reworks": 1},
    {"id": "plan", "kind": "agent", "station": "page-plan", "role": "planner", "seat": "implementer"},
    {"id": "build", "kind": "agent", "station": "implement", "role": "builder", "needs": ["plan"]},
    {"id": "review-copy", "kind": "gate", "op": "review_copy", "role": "implementer", "needs": ["build"]}]}


class HomeLines(ExportCase):
    """`lines`: the way of an Order through this home, read from the home's own files."""

    def home_with(self, config, events=(), files=None):
        home = self.home(config=config, events=list(events), inbox=None, plan=None)
        for rel, content in (files or {}).items():
            f = home / "kernel" / rel
            f.parent.mkdir(parents=True, exist_ok=True)
            f.write_text(content if isinstance(content, str) else json.dumps(content), encoding="utf-8")
        return home

    def lines(self, config, events=(), files=None, given=None):
        self.d = export_live.build(self.home_with(config, events, files), 60, now=NOW, lines=given)
        return self.d["lines"]

    def on(self, line=None, **config):
        return {"github": {"kind": "local"}, "projects": {"my-app": {"repo": "local/my-app", "check": ["npm", "run", "a b"], **({"line": line} if line else {})}}, **config}

    def way(self, line):
        return [(s["id"], s["by"], s["back"] and (s["back"]["to"], s["back"]["most"])) for s in line["stations"]]

    def port(self, definition=PORT, **files):
        return {"lines/page-port/current": "2", "lines/page-port/2/line/definition.json": definition,
                "lines/page-port/2/line/stations/plan.json": {"name": "page-plan", "purpose": "Write the plan."},
                "lines/page-port/2/line/console.json": {"stations": [{"id": "build", "label": "Port it"}]}, **files}

    def test_a_new_home_has_the_default_line_and_does_not_make_up_its_limits(self):
        [line] = self.lines(self.on())
        self.assertEqual((line["name"], line["copy"], line["agencies"], line["delivers"]), ("default", None, ["my-app"], "copy"))
        self.assertEqual(self.way(line), [("implement", "agent", None), ("review", "reviewer", ("implement", None)), ("check", "kernel", ("implement", None)), ("land", "kernel", None)])

    def test_the_default_line_is_the_one_of_the_version_and_the_kernel_in_use(self):
        files = {"versions/current": "12", "versions/v-0012/tree/sia/workflow.py": DEFAULT_SOURCE,
                 "kernels/current.json": {"current": "seed"}, "kernels/seed/kernel/landing.py": "MAX_HAND_BACKS = 4\n"}
        [line] = self.lines(self.on(), files=files)
        self.assertEqual(self.way(line), [("implement", "agent", None), ("review", "reviewer", ("implement", 3)), ("check", "kernel", ("implement", 4)), ("land", "kernel", None)])
        extra = DEFAULT_SOURCE.replace('"nodes": [', '"nodes": [{"id": "plan", "kind": "agent", "station": "solution-design"},').replace('"brief": BRIEF', '"needs": ["plan"], "brief": BRIEF')
        [line] = self.lines(self.on(), files={**files, "versions/v-0012/tree/sia/workflow.py": extra})
        self.assertEqual(self.way(line)[:3], [("solution-design", "agent", None), ("implement", "agent", None), ("review", "reviewer", ("implement", 3))])
        [line] = self.lines(self.on(), files={**files, "versions/v-0012/tree/sia/workflow.py": "MAX_RETURNS = 2\n"})
        self.assertEqual(self.way(line)[:2], [("implement", "agent", None), ("review", "reviewer", ("implement", 2))], "an older version, without a definition")

    def test_a_version_whose_stations_cannot_be_read_is_not_drawn_from_memory(self):
        at = "versions/v-0012/tree/sia/workflow.py"
        for broken in ("def (", "MAX_RETURNS = 2\nDEFAULT_DEFINITION = definition.parse(NODES)\n", DEFAULT_SOURCE.replace('"station": "review"', '"station": NAME'),
                       DEFAULT_SOURCE.replace('"needs": ["work"]', '"needs": ["review"]'), "x = 1\n", "x = " + "[" * 5000 + "]" * 5000):
            [line] = self.lines(self.on(), files={"versions/current": "12", at: broken})
            self.assertIn("could not be read", line.get("error", ""), broken[:80])
            self.assertNotIn("stations", line)
        for files in ({"versions/current": "12"}, {"versions/current": "x", at: DEFAULT_SOURCE}):
            self.assertIn("could not be read", self.lines(self.on(), files=files)[0].get("error", ""), files)

    def test_a_home_with_its_own_line_has_that_one_and_the_kernel_after_it(self):
        [line] = self.lines(self.on("page-port"), files=self.port())
        self.assertEqual((line["name"], line["copy"], line["purpose"]), ("page-port", 2, "Port one page."))
        self.assertEqual(self.way(line), [("plan", "agent", None), ("build", "agent", None), ("review", "reviewer", ("build", 1)), ("check", "kernel", ("plan", None)), ("land", "kernel", None)])
        self.assertEqual([(s.get("station"), s.get("label"), s.get("does")) for s in line["stations"]][:3], [("page-plan", "", "Write the plan."), ("implement", "Port it", ""), ("page-review", "", "")])
        self.assertEqual(self.lines(self.on(line="page-port"), files=self.port())[0]["name"], "page-port", "a Line for every project")

    def test_the_seat_says_who_does_it_before_the_role_does(self):
        nodes = [{"id": "a", "kind": "agent", "seat": "implementer", "role": "reviewer"}, {"id": "b", "kind": "agent", "role": "reviewer"}]
        [line] = self.lines(self.on("page-port"), files=self.port({"nodes": nodes}))
        self.assertEqual([s["by"] for s in line["stations"]][:2], ["agent", "reviewer"])

    def test_a_line_that_cannot_be_read_says_so_and_is_not_drawn(self):
        [line] = self.lines(self.on("page-port"))
        self.assertIn("not installed", line["error"])
        self.assertNotIn("stations", line)
        a, b = {"id": "a", "kind": "agent"}, {"id": "b", "kind": "agent", "needs": ["a"]}
        for definition, why in (("{broken", "not valid JSON"), ([], "wrong top-level type"), ("[" * 200000, "not valid JSON"),
                                ({"nodes": "x"}, "not a Line"), ({"nodes": [3]}, "not a Line"), ({"nodes": [{**a, "needs": 3}]}, "not a Line"), ({"nodes": [{**a, "station": ["x"]}]}, "not a Line"),
                                ({"nodes": []}, "no Stations"), ({"nodes": [{**a, "kind": "gate"}]}, "no Stations"), ({"nodes": [a, a]}, "the same id"),
                                ({"nodes": [{**a, "needs": ["b"]}, b]}, "never start"), ({"nodes": [b]}, "never start"), ({"nodes": [a, {**b, "reject_to": "gone"}]}, "not there"),
                                ({"nodes": [{"id": f"n{i}", "kind": "agent", "needs": [f"n{i + 1}"]} for i in range(20000)]}, "more than 100 steps")):
            [line] = self.lines(self.on("page-port"), files=self.port(definition))
            self.assertIn(why, line.get("error", ""), str(definition)[:80])
            self.assertNotIn("stations", line)
        for files, why in (({"bad.json": "{"}, "stations/bad.json"), ({"deep.json": "[" * 200000}, "stations/deep.json"), ({f"s{i}.json": {} for i in range(101)}, "more than 100 Station files")):
            [line] = self.lines(self.on("page-port"), files=self.port(**{f"lines/page-port/2/line/stations/{f}": c for f, c in files.items()}))
            self.assertIn(why, line["error"])

    def test_a_bad_console_json_costs_only_the_labels(self):
        at = "lines/page-port/2/line/console.json"
        for bad in ("{", [], {"stations": 3}, {"stations": [3]}, {"stations": [{"id": ["a"]}]}, {"stations": [{"label": "x"}]}):
            [line] = self.lines(self.on("page-port"), files=self.port(**{at: bad}))
            self.assertEqual((line.get("error"), len(line["stations"]), [w for w in self.d["warnings"] if "console.json" in w]),
                             (None, 5, ["Line page-port: console.json has something wrong in it, so some Stations have no label of their own"]), bad)
        [line] = self.lines(self.on("page-port"), files=self.port(**{at: {"stations": [{"id": ["a"]}, {"id": "build", "label": "Port it"}, {"id": "review", "label": 3}]}}))
        self.assertEqual([s.get("label") for s in line["stations"]], ["", "Port it", "", None, None], "the good ones still count")
        files = self.port()
        del files[at]
        self.lines(self.on("page-port"), files=files)
        self.assertEqual(self.d["warnings"], [], "a package need not have one")

    def test_a_setting_of_the_wrong_type_stops_no_export(self):
        for config in (self.on(["x"]), self.on("../../etc"), {**self.on(), "projects": {"my-app": "x"}}):
            [line] = self.lines(config)
            self.assertEqual((line["agencies"], "do not say which Line" in line.get("error", "")), (["my-app"], True), config)
        for key in ("picking", "keeper", "decision_maker"):
            [line] = self.lines(self.on(**{key: True}))
            self.assertEqual((line["name"], self.d["warnings"]), ("default", [f"config.json: {key} has the wrong type"]))
        self.assertEqual(self.lines({**self.on(), "projects": ["my-app"]})[0]["agencies"], ["sia"])
        self.lines({**self.on(), "github": "local"})

    def test_what_json_cannot_hold_never_reaches_the_file(self):
        def exported(definition):
            home = self.home_with(self.on("page-port"), files=self.port(definition))
            self.assertEqual(export_live.main(["x", str(home), str(home / "live.json")]), 0)
            return json.loads((home / "live.json").read_text(encoding="utf-8"), parse_constant=self.fail)["lines"][0]
        for number in ("1e999", "NaN", "-1", "0", "true", '"2"', "1" * 400):
            line = exported(json.dumps(PORT).replace('"max_reworks": 1', f'"max_reworks": {number}'))
            self.assertEqual(line["stations"][2]["back"], {"to": "build", "most": None}, number[:9])
        self.assertEqual(exported(json.dumps({**PORT, "purpose": "X"}).replace('"X"', '"a \\ud800"'))["purpose"], "a ?")
        self.assertEqual(exported({**PORT, "purpose": ["x"]})["purpose"], "")
        self.assertEqual(len(exported({**PORT, "purpose": "x" * 9000})["purpose"]), 400)
        self.assertEqual(export_live.finite({"a": [float("nan"), 1.5], "b": float("-inf")}), {"a": [None, 1.5], "b": None})

    def checked(self, argv, *events, github=None, inbox=(), title="x", own=False):
        """The one Run of a home whose project has this check command; the Order's title is in the queue too."""
        config = self.on(github=github or {"kind": "local"}, agent={"adapter": "claude-code"})
        config["projects"]["my-app"]["check"] = argv
        home = self.home_with(config, [{"time": T(12, 10), "attempt": "a-0001", **e} for e in (
            {"event": "attempt_started", "request": f"#5 {title}"}, {"event": "programs_assigned", "slot": 0, "programs": {}}, {"event": "call_started", "role": "implementer"}, *events)],
                              {"channel/inbox.json": {"items": [{"status": "pending", "asked_at": T(12, 0), **x} for x in inbox]},
                               "state/local-queue.json": {"issues": {"7": {"number": 7, "state": "open", "title": title}}}})
        self.d = export_live.build(home, 60, now=NOW, desk=own)
        return self.d["runs"][0]

    def test_the_person_s_own_page_says_what_the_check_printed(self):
        """Somebody who uses only the page has no terminal to read it in. What may be a secret in the command stays out there too."""
        argv = ["./check.sh", "--password", "correcthorsebatterystaple"]
        told = f"The project's check (`{' '.join(argv)}`) failed with exit code 1. Its last output: correcthorsebatterystaple: Ran 3 tests FAILED (sent back to Implement 2 times, and not sent back again)"
        said = "The project's tests did not pass with this change, also after SIA went back to it 2 times.\n\nThey printed: …: Ran 3 tests FAILED"
        back = {"event": "project_check_handed_back", "reason": told}
        r = self.checked(argv, {"event": "candidate_checks_started"}, back, {"event": "attempt_ended", "status": "failed", "reason": f"{told}. So nothing was delivered; the project repo local/my-app stays as it is."}, own=True)
        self.assertEqual((r["result"], r["stations"][-1]["why"]), (said, said.replace("\n\n", " ")))
        self.assertNotIn("correcthorse", json.dumps(self.d))
        r = self.checked(argv, {"event": "candidate_checks_started"}, back)
        self.assertEqual(r["stations"][-1]["why"], "A check of the project did not pass.", "a page for others has none of it")
        for reason, says in (("The project's check (`make`) ran 600 seconds and had not finished, so the Kernel counts it as a fail", "The project's tests ran 600 seconds and had not finished, so the Kernel counts it as a fail"),
                             ("项目的检查（`make`）没通过，退出码 2，最后的输出是： x。所以没有交付", "The project's check failed with exit code 2. In a terminal, sia status a-0001 shows what it printed."),
                             ("It ran `make`: 1", "It ran `make`: 1"), ("No room on the disk.", "No room on the disk.")):
            self.assertEqual(self.checked(["make"], {"event": "attempt_ended", "status": "failed", "reason": reason}, own=True)["result"], says)

    def test_why_a_change_did_not_pass_is_said_for_a_person(self):
        """The lines that a program draws say nothing, and what becomes of the project stands elsewhere on the page. What SIA could not do for it stays."""
        says = lambda reason, **more: self.checked(["make"], {"event": "attempt_ended", "status": "failed", "reason": reason}, **more)["result"]
        kept, check = ". So nothing was delivered; the project repo local/my-app stays as it is.", "The project's check (`make`) failed with exit code 1. Its last output: "
        plain = "The project's tests did not pass with this change"
        for printed, told in ((f"{'-' * 70} Ran 4 tests in 0.000s FAILED (failures=1)", "They printed: Ran 4 tests in 0.000s FAILED (failures=1)"),
                              (f"{'=' * 9} 1 failed, 3 passed in 0.05s {'=' * 9}", "They printed: 1 failed, 3 passed in 0.05s"),
                              ("a ----- is no line -- and a---------b neither", "They printed: a is no line -- and a---------b neither"),
                              ("(no output)", "They printed nothing."), ("-" * 70, "They printed nothing.")):
            self.assertEqual(says(check + printed + kept, own=True), f"{plain}.\n\n{told}")
        once = f"{check}x (sent back to Implement 1 times, and not sent back again){kept}"
        self.assertEqual(says(once, own=True), f"{plain}, also after SIA went back to it once.\n\nThey printed: x")
        self.assertEqual(says(f"{once} SIA could not close its pull request.", own=True), f"{plain}, also after SIA went back to it once.\n\nThey printed: x\n\nSIA could not close its pull request.")
        self.assertEqual(says(f"The merge with main has conflicts{kept}", own=True), "The merge with main has conflicts.")
        self.assertEqual(says(f"The merge with main has conflicts{kept} Close it.", own=True), "The merge with main has conflicts. Close it.")
        self.assertEqual(says(f"The merge with main has conflicts{kept}"), f"The merge with main has conflicts{kept}", "others read where the project is")

    def test_a_failed_check_is_told_without_its_command_and_what_it_printed(self):
        """live.json is shown to others too (tools/serve.py), and either may hold a secret."""
        said = "The project's check failed with exit code 2. In a terminal, sia status a-0001 shows what it printed."
        for argv, out in ((["psql", "postgres://me:hunterpw@db/x", "-f", "t.sql"], "psql: error: connection to postgres://me:hunterpw@db/x refused"),
                          (["./check.sh", "--password", "correcthorsebatterystaple"], "check.sh: login with correcthorsebatterystaple refused"),
                          (["sh", "-c", "echo `date`) failed"], "x")):
            told = f"The project's check (`{' '.join(argv)}`) failed with exit code 2. Its last output: {out} (handed back to the implementer 2 times, and not handed back again)"
            for reason in (told, f"项目的检查（`{' '.join(argv)}`）没通过，退出码 2，最后的输出是： {out}。所以没有交付", told.replace(argv[0], "older-command")):
                for github in ({"kind": "local"}, {"kind": "gh", "repo": "o/r"}):
                    r = self.checked(argv, {"event": "segment_ended", "reason": reason}, {"event": "attempt_ended", "status": "failed", "reason": reason}, github=github)
                    self.assertEqual(r["result"], said)
                    self.assertNotRegex(json.dumps(self.d, ensure_ascii=False), "hunterpw|correcthorse|date`|psql|older-command")
                self.assertEqual(self.checked(argv, {"event": "attempt_paused", "status": "waiting", "phase": "kernel_waiting", "reason": reason})["kernel_waiting"], said)
            self.assertEqual(self.checked(argv, {"event": "attempt_ended", "status": "failed", "reason": told[:30]})["result"], "The project's check failed. In a terminal, sia status a-0001 shows what it printed.")

    def test_a_reason_in_other_words_that_quotes_the_command_is_not_told(self):
        argv, said = ["bash", "-c", "make test"], "The reason quotes the project's check command. In a terminal, sia status a-0001 shows it."
        for reason in ("Broken: bash -c make test gave 1: pw hunter", "It ran `bash -c 'make test'`: pw hunter", "It ran `make test`: pw hunter", "Now The project's check (`old --pw x`) failed"):
            self.assertEqual(self.checked(argv, {"event": "attempt_ended", "status": "failed", "reason": reason})["result"], said, reason)
        for argv, reason in ((["make"], "SIA could not make a copy"), (["npm", "test"], "No npm testing here"), ([], "x"), ([""], "x"), ("make", "It did make a mess"), (None, "x"), ([3], "x")):
            self.assertEqual(self.checked(argv, {"event": "attempt_ended", "status": "failed", "reason": reason})["result"], reason)
        self.assertEqual(self.checked(["make"], {"event": "attempt_ended", "status": "failed", "reason": "`make` gave 1"})["result"], said)

    def test_a_secret_is_found_beside_chinese_and_in_a_quoted_script(self):
        found = export_live.exact(export_live.check_secrets([["x", "--password", "correcthorse"], ["sh", "-c", "export TOKEN='abcdef123'; npm test"]]))
        for text in ("密码correcthorse被拒绝", "got TOKEN=abcdef123 here", "it printed abcdef123", "_correcthorse_"):
            self.assertRegex(text, found)
        for text in ("npm test", "correcthorses", "export"):
            self.assertNotRegex(text, found)

    def test_what_may_be_a_secret_in_the_command_is_taken_out_of_what_agents_say_and_nothing_else(self):
        self.assertEqual(export_live.check_secrets([["env", "API_TOKEN=abcdef1", "CI=1", "sh", "-c", "DB=postgres://me:pw@db/x npm test", "--token", "t0", "--api-key", "k-longer", "-p", "hunter22", "--password", "--fast", "-k", "slow_ones", "http://localhost:80/a"]]) - {"DB=postgres://me:pw@db/x npm test", "postgres://me:pw@db/x npm test"},
                         {"API_TOKEN=abcdef1", "abcdef1", "CI=1", "DB=postgres://me:pw@db/x", "postgres://me:pw@db/x", "--token t0", "--api-key k-longer", "k-longer", "-p hunter22", "hunter22"})
        argv = ["env", "CI=1", "./check.sh", "--password", "correcthorse", "--db", "postgres://me:hunterpw@db/x"]
        plain = "I ran ./check.sh, then npm test: correcthorses, CI=11 and check.sh --password pass now"
        said = "Ran env CI=1 ./check.sh --password correcthorse; (correcthorse) and postgres://me:hunterpw@db/x work"
        hidden = "Ran env … ./check.sh …; (…) and … work"
        self.assertEqual(self.checked(argv, {"event": "call_finished", "output": plain}) and self.d["seats"][0]["current"]["last_line"], plain)
        self.checked(argv, {"event": "call_finished", "output": said}, {"event": "version_installed", "version": 2, "change_note": said}, inbox=[{"question": said}, {"status": "answered", "answered_at": T(12, 30), "kind": "question", "question": "x", "answer": said}])
        self.assertEqual((self.d["seats"][0]["current"]["last_line"], self.d["releases"][0]["summary"], [(d["subject"], d["reason"]) for d in self.d["decisions"]]),
                         (hidden, hidden, [(hidden, ""), ("x", hidden)]))
        self.assertEqual(self.checked(argv, {"event": "call_finished", "output": said}, {"event": "attempt_ended", "status": "succeeded"}, github={"kind": "gh", "repo": "o/r"})["result"], f"Done: {hidden}")

    def test_the_title_of_an_order_is_never_rewritten(self):
        for title, argv in (("The hooks make check slower", ["make", "check"]), ("Make check pass with MODE=fast", ["make", "check", "MODE=fast"]), ("Say what --token abcdefgh does", ["x", "--token", "abcdefgh"])):
            r = self.checked(argv, inbox=[{"issue": 5, "what": "An Order"}], title=title)
            self.assertEqual([r["title"], self.d["unapproved"][0]["title"], self.d["seats"][0]["current"]["title"], self.d["decisions"][0]["subject"]], [title, title, title, f"#5 {title}"])

    def test_why_a_run_failed_is_told_in_every_home(self):
        start = {"time": T(12, 10), "event": "attempt_started", "attempt": "a-0001", "request": "#5 x"}
        for github in ({"kind": "local"}, {"kind": "gh", "repo": "o/r"}):
            for status in ("failed", "abandoned"):
                self.lines(self.on(github=github), [start, {"time": T(12, 11), "event": "call_finished", "attempt": "a-0001", "output": "I am done"},
                                                    {"time": T(12, 12), "event": "attempt_ended", "attempt": "a-0001", "status": status, "reason": "Project repo o/app: no branch main"}])
                self.assertEqual(self.d["runs"][0]["result"], "Project repo o/app: no branch main", (github, status))
        self.lines(self.on(github=github), [start, {"time": T(12, 12), "event": "attempt_ended", "attempt": "a-0001", "status": "failed", "reason": "x" * 2000}])
        self.assertEqual(len(self.d["runs"][0]["result"]), 600)

    def test_a_station_named_like_a_step_of_the_kernels_is_told_apart_from_it(self):
        nodes = [{"id": "build", "kind": "agent", "station": "implement"}, {"id": "check", "kind": "agent", "station": "visual-check", "needs": ["build"]},
                 {"id": "look", "kind": "agent", "station": "review", "needs": ["check"], "reject_to": "check", "max_reworks": 2}]
        run = [{"time": T(12, 10), "event": "attempt_started", "attempt": "a-0001", "request": "#5 x"},
               {"time": T(12, 10), "event": "project_started", "attempt": "a-0001", "project": "my-app", "line": {"name": "page-port", "number": 2}},
               {"time": T(12, 11), "event": "call_started", "attempt": "a-0001", "role": "implementer", "station": "check"},
               {"time": T(12, 15), "event": "candidate_checks_started", "attempt": "a-0001"}]
        [line] = self.lines(self.on("page-port"), run, self.port({"nodes": nodes}))
        self.assertEqual([(s["id"], s["by"]) for s in line["stations"]], [("build", "agent"), ("page-port check", "agent"), ("look", "reviewer"), ("check", "kernel"), ("land", "kernel")])
        self.assertEqual(line["stations"][2]["back"]["to"], "page-port check")
        self.assertEqual([s["station"] for s in self.d["runs"][0]["stations"]], ["page-port check", "check"])

    def test_what_happens_at_the_end_is_what_the_settings_say(self):
        gh = {"github": {"kind": "gh", "repo": "o/r"}, "projects": {"my-app": {"repo": "me/my-app"}}}
        self.assertEqual(self.lines(self.on(**gh))[0]["delivers"], "merge")
        self.assertEqual(self.lines(self.on(merge_projects=False, **gh))[0]["delivers"], "pr")
        self.assertEqual(self.lines(self.on(merge_projects=False))[0]["delivers"], "copy", "a home without GitHub always merges into its copy")
        self.assertEqual(self.lines(self.on(**{**gh, "projects": self.on()["projects"]}))[0]["delivers"], "copy", "and so does each home for a folder on this computer")
        app, here = gh["projects"], self.on()["projects"]
        for merges, delivers in ((False, "pr"), (True, "merge")):
            for projects, copies in ((app, False), ({**app, "shop": here["my-app"]}, True)):
                [line] = self.lines(self.on(merge_projects=merges, projects=projects))
                self.assertEqual((line["delivers"], line["copies"]), (delivers, copies), "a home that keeps its own Orders has pull requests too, for a project on GitHub")
        old = [{"time": T(12, 10), "event": "attempt_started", "attempt": "a-0001", "request": "#5 x"}, {"time": T(12, 10), "event": "project_started", "attempt": "a-0001", "project": "my-app", "repo": "me/my-app", "line": {"name": "page-port", "number": 1}}]
        for projects, delivers, copies in ((app, "pr", False), (here, "copy", False), ({**app, "shop": here["my-app"]}, "pr", True), ({}, "copy", False)):
            before = self.lines(self.on(merge_projects=False, projects=projects), old, self.port(**{"lines/page-port/1/line/definition.json": PORT}))[-1]
            self.assertEqual((before["name"], before["agencies"], before["delivers"], before["copies"]), ("page-port", [], delivers, copies), "a Line that no project is on any more")

    def test_sias_own_line_is_there_when_it_works_on_itself(self):
        start = {"time": T(12, 10), "event": "attempt_started", "attempt": "a-0001", "request": "#5 x"}
        own = [start, {"time": T(12, 10), "event": "call_started", "attempt": "a-0001", "role": "implementer"}]
        picking = [start, {"time": T(12, 10), "event": "picking_started", "attempt": "a-0001"}, own[1]]
        self.assertEqual([x["agencies"] for x in self.lines(self.on())], [["my-app"]])
        self.assertEqual([x["agencies"] for x in self.lines(self.on(), picking)], [["my-app"]], "picking is no Line")
        for config, events in ((self.on(), own), (self.on(picking={"enabled": True}), ()), ({"github": {"kind": "local"}}, ())):
            line = self.lines(config, events)[-1]
            self.assertEqual((line["agencies"], line["delivers"]), (["sia"], "version"))
        kernel = {"kernels/current.json": {"current": "seed"}, "kernels/seed/kernel/landing.py": "MAX_HAND_BACKS = 2\n"}
        self.assertEqual([x["stations"][2]["back"] for x in self.lines(self.on(), own, kernel)], [{"to": "implement", "most": 2}, {"to": "implement", "most": None}],
                         "SIA's own Runs have more than one such count")

    def test_who_picks_and_who_may_approve_is_what_the_settings_say(self):
        project = {"repo": "o/app", "queue": "own", "goal": "Be good."}

        def told(project=project, **config):
            lines = self.lines({"github": {"kind": "gh", "repo": "o/r"}, "projects": {"my-app": project}, "picking": {"enabled": True}, **config})
            return [(x["picks"], x["keeper_approves"], x["kernel_approves"], x["triage_approves"]) for x in lines]
        nobody = (False, False, False, [])
        self.assertEqual(told(), [nobody, (True, False, False, [])])
        self.assertEqual(told(picking={"enabled": True, "auto_approve": True}), [nobody, (True, False, True, [])])
        self.assertEqual(told(picking={"enabled": True, "auto_approve": True, "auto_approve_per_round": 0})[1], (True, False, False, []))
        self.assertEqual(told(picking={"auto_approve": True}), [nobody])
        self.assertEqual(told(keeper={"mode": "on", "orders": "act"}), [nobody, (True, True, False, [])], "a project's Order is never the keeper's")
        for keeper in ({"mode": "shadow", "orders": "act"}, {"mode": "on", "orders": "advise"}, {"mode": "on"}):
            self.assertEqual(told(keeper=keeper)[1], (True, False, False, []), keeper)
        both = {"labels": "on", "projects": "on"}
        for triage, whose in (("on", [[], ["sia"]]), (both, [["my-app"], ["sia"]]), ({"labels": "shadow", "projects": "on"}, [[], []]), (["on"], [[], []])):
            self.assertEqual([x[3] for x in told(decision_maker={"triage": triage})], whose, triage)
        self.assertEqual(told({**project, "goal": ""}, decision_maker={"triage": both})[0], nobody)
        self.assertEqual(told({**project, "queue": "sia"}, decision_maker={"triage": "on"})[0][3], ["my-app"], "in SIA's queue its follow-ups are SIA's items")
        [line] = self.lines({"github": {"kind": "gh", "repo": "o/r"}, "decision_maker": {"triage": both}, "projects": {"my-app": project, "other": {**project, "goal": ""}}})
        self.assertEqual((line["agencies"], line["triage_approves"]), (["my-app", "other"], ["my-app"]), "not for each project on the Line because it is so for one")
        self.assertEqual(line["triage_waits_for_goal"], ["other"], "only a goal is missing there")
        for triage, queue in (("on", "own"), ({"labels": "shadow", "projects": "on"}, "own"), (both, "sia")):
            [line] = self.lines({"github": {"kind": "gh", "repo": "o/r"}, "decision_maker": {"triage": triage}, "projects": {"my-app": {**project, "queue": queue, "goal": ""}}})
            self.assertEqual(line["triage_waits_for_goal"], [], (triage, queue))

    def test_a_run_is_nobodys_until_the_records_say_whose_work_it_is(self):
        start = [{"time": T(12, 10), "event": "attempt_started", "attempt": "a-0001", "request": "#5 [Kernel] x"},
                 {"time": T(12, 10), "event": "programs_assigned", "attempt": "a-0001", "slot": 0, "programs": {}}]
        refused = [*start, {"time": T(12, 11), "event": "attempt_ended", "attempt": "a-0001", "status": "failed", "reason": "Nothing started."}]
        waits = [*start, {"time": T(12, 11), "event": "attempt_paused", "attempt": "a-0001", "status": "stopped", "reason": "Cannot fetch the project"}]
        for events in (start, waits, refused):  # it may still be a project's, or a change to the Kernel that was refused
            self.assertEqual([x["agencies"] for x in self.lines(self.on(), events)], [["my-app"]])
            [r] = self.d["runs"]
            self.assertEqual((r["agency"], r["category"], self.d["seats"][0]["agency"] if self.d["seats"] else ""), ("", "line", ""))
        call = {"time": T(12, 12), "event": "call_started", "attempt": "a-0001", "role": "implementer"}
        for event, agency in ((None, "sia"), ({"event": "project_started", "project": "my-app"}, "my-app"), ({"event": "kernel_line_started"}, "sia"), ({"event": "picking_started"}, "sia")):
            self.lines(self.on(), [*start, *([{"time": T(12, 11), "attempt": "a-0001", **event}] if event else []), call])
            self.assertEqual(self.d["runs"][0]["agency"], agency, event)

    def test_an_order_of_a_projects_own_queue_says_so_from_the_start(self):
        events = [{"time": T(12, 10), "event": "attempt_started", "attempt": "a-0001", "request": "my-app#3 Fix it", "item": None, "ref": "my-app#3"},
                  {"time": T(12, 20), "event": "attempt_ended", "attempt": "a-0001", "status": "failed"}]
        config = {"github": {"kind": "gh", "repo": "o/sia"}, "projects": {"my-app": {"repo": "o/app", "queue": "own"}}}
        self.lines(config, events)
        [r] = self.d["runs"]
        self.assertEqual((r["order"], r["item"], r["agency"], r["ref"]), ("my-app#3", None, "my-app", "https://github.com/o/app/issues/3"), "#3 in SIA's own queue is another Order")
        self.assertEqual(self.d["feed"][0]["text"], "my-app#3 failed")
        self.lines(config, [{**events[0], "request": "#3 Fix it", "item": 3, "ref": None}])
        [r] = self.d["runs"]
        self.assertEqual((r["order"], r["item"], r["agency"], r["ref"]), ("#3", 3, "", "https://github.com/o/sia/issues/3"))

    def test_a_run_names_its_line_and_its_copy_which_stays_in_the_list(self):
        run = [{"time": T(12, 10), "event": "attempt_started", "attempt": "a-0001", "request": "#5 x"},
               {"time": T(12, 10), "event": "project_started", "attempt": "a-0001", "project": "my-app", "line": {"name": "page-port", "number": 1}},
               {"time": T(12, 10), "event": "programs_assigned", "attempt": "a-0001", "slot": 0, "programs": {}},
               {"time": T(12, 11), "event": "call_started", "attempt": "a-0001", "role": "implementer", "station": "build"},
               {"time": T(12, 15), "event": "call_started", "attempt": "a-0001", "role": "reviewer", "station": "look"},
               {"time": T(12, 18), "event": "call_started", "attempt": "a-0001", "role": "implementer", "station": "wrapup-ok"}]
        old = {"nodes": [{"id": "build", "kind": "agent"}, {"id": "look", "kind": "agent", "seat": "reviewer", "needs": ["build"], "reject_to": "build"}]}
        now_on, before = self.lines(self.on("page-port"), run, self.port(**{"lines/page-port/1/line/definition.json": old}))
        self.assertEqual((now_on["copy"], now_on["agencies"], before["copy"], before["agencies"]), (2, ["my-app"], 1, []))
        self.assertEqual([s["id"] for s in before["stations"]], ["build", "look", "check", "land"])
        [r] = self.d["runs"]
        self.assertEqual((r["line"], r["line_copy"]), ("page-port", 1))
        self.assertEqual([s["station"] for s in r["stations"]], ["build", "look"], "the wrap-up after a passed review belongs to it")
        gone = self.lines(self.on(), run)
        self.assertEqual([x["name"] for x in gone], ["default"], "a Line that is gone from the home is not made up for its old Runs")

    def test_a_run_is_at_deliver_from_the_moment_its_work_is_delivered(self):
        run = [{"time": T(12, 10), "event": "attempt_started", "attempt": "a-0001", "request": "#5 x"},
               {"time": T(12, 10), "event": "programs_assigned", "attempt": "a-0001", "slot": 0, "programs": {}},
               {"time": T(12, 18), "event": "candidate_checks_started", "attempt": "a-0001"}]
        for event in ({"event": "project_pr_opened", "pr": 3}, {"event": "version_installed", "version": 2, "change_note": "x"}):
            self.lines(self.on(), [*run, {"time": T(12, 20), "attempt": "a-0001", **event}, {"time": T(12, 20), "event": "attempt_ended", "attempt": "a-0001", "status": "succeeded"}])
            self.assertEqual([s["station"] for s in self.d["runs"][0]["stations"]], ["check", "land"], event["event"])

    def test_a_run_that_ends_without_a_change_says_so_and_why(self):
        reason = "The README has no such typo. " + "x" * 300
        run = [{"time": T(12, 10), "event": "attempt_started", "attempt": "a-0001", "request": "#5 x"},
               {"time": T(12, 10), "event": "project_started", "attempt": "a-0001", "project": "my-app"},
               {"time": T(12, 11), "event": "call_started", "attempt": "a-0001", "role": "implementer"}]
        end = {"time": T(12, 20), "event": "attempt_ended", "attempt": "a-0001", "status": "succeeded", "reason": reason}
        for config in (self.on(), self.on(github={"kind": "gh", "repo": "o/r"})):
            self.lines(config, [*run, {"time": T(12, 20), "event": "no_candidate", "attempt": "a-0001"}, end])
            [r] = self.d["runs"]
            self.assertEqual((r["no_delivery"], r["result"], r["link"]), ("unchanged", reason, None))
        self.lines(self.on(), [*run, end])
        self.assertIsNone(self.d["runs"][0]["no_delivery"])

    def test_a_change_that_was_already_in_place_is_not_told_as_no_change(self):
        start = {"time": T(12, 10), "event": "attempt_started", "attempt": "a-0001", "request": "#5 x"}
        none = {"time": T(12, 20), "event": "no_candidate", "attempt": "a-0001", "version": 13}
        for reason, events in (("Done. main already has this Run's changes. There is nothing to merge.", []), ("做完了。main 上已经是这次的改动，没有要合并的。", []),
                               ("This Run's changes are all in version 13 already. There is nothing to swap in. The current version stays as it is: version 13.", [none]),
                               ("这次尝试的改动已经都在第 13 版里了，没有要换上的；运行版本不变。", [none])):
            for github in ({"kind": "local"}, {"kind": "gh", "repo": "o/r"}):
                for status, told in (("succeeded", "already"), ("failed", None)):
                    self.lines(self.on(github=github), [start, *events, {"time": T(12, 20), "event": "attempt_ended", "attempt": "a-0001", "status": status, "reason": reason}])
                    self.assertEqual((self.d["runs"][0]["no_delivery"], self.d["runs"][0]["result"]), (told, reason))

    def test_a_pull_request_left_to_a_person_is_told_until_sia_merges_it(self):
        run = [{"time": T(12, 10), "event": "attempt_started", "attempt": "a-0001", "request": "#5 Say hello"},
               {"time": T(12, 10), "event": "project_started", "attempt": "a-0001", "project": "my-app", "repo": "o/app"}]
        opened, merged = ({"time": T(12, 20), "event": e, "attempt": "a-0001", "project": "my-app", "pr": 4} for e in ("project_pr_opened", "project_pr_merged"))
        done, failed = ({"time": T(12, 21), "event": "attempt_ended", "attempt": "a-0001", "status": s} for s in ("succeeded", "failed"))
        gh = self.on(github={"kind": "gh", "repo": "o/r"}, merge_projects=False)
        url = "https://github.com/o/app/pull/4"

        def told(config, *events):
            self.lines(config, [*run, *events])
            return self.d["runs"][0]["to_merge"], self.d["runs"][0]["link"], [(d["number"], d.get("left"), d["link"], d["summary"]) for d in self.d["deliverables"]]
        self.assertEqual(told(gh, opened, done), ({"number": 4, "url": url}, url, [(4, True, url, "Say hello")]))
        self.assertEqual(told(gh, opened, merged, done), (None, url, [(4, None, url, "Say hello")]), "SIA merged it itself")
        self.assertEqual(told(gh, opened, failed), (None, None, []))
        self.assertEqual(told(gh, opened), (None, None, []), "the Run goes on")
        self.assertEqual(told(self.on(merge_projects=False), opened, done), ({"number": 4, "url": url}, url, [(4, True, url, "Say hello")]), "wherever SIA's own Orders are")
        for repo in ("local/my-app", ""):
            run[1]["repo"] = repo
            self.assertEqual(told(self.on(), opened, done)[0], None, "a folder on this computer has no pull requests")
        run[1]["repo"] = "javascript:x"
        self.assertEqual(told(gh, opened, done)[0], {"number": 4, "url": ""})

    def test_a_line_named_on_the_command_line_promises_no_package(self):
        self.assertEqual(self.lines(self.on(), given={"my-app": "android-to-harmony"}), [])

    def test_a_change_to_the_kernel_has_a_way_of_its_own(self):
        ev = [{"time": T(12, 10), "event": "attempt_started", "attempt": "a-0001", "request": "#5 x"},
              {"time": T(12, 10), "event": "kernel_line_started", "attempt": "a-0001", "kernel": "k"}]
        self.assertEqual([x["agencies"] for x in self.lines(self.on(), ev)], [["my-app"]])
        self.assertEqual(self.d["runs"][0]["category"], "kernel")

    def test_settings_that_cannot_be_read_leave_the_lines_unknown(self):
        self.assertIsNone(self.lines(None))
        self.assertIsNone(self.lines("{broken"))

    def test_the_first_version_is_known_before_sia_installs_one(self):
        seed = {"time": T(12, 1), "event": "seed_version_stored", "attempt": None, "version": 1}
        self.lines(self.on(), [seed])
        self.assertEqual(self.d["version"], {"current": 1, "today": 0})
        self.lines(self.on(), [seed, {"time": T(12, 2), "event": "version_installed", "attempt": "a-0001", "version": 2, "change_note": "x"}])
        self.assertEqual(self.d["version"]["current"], 2)
        self.lines(self.on(), [seed, {**seed, "time": T(12, 2), "version": 2}])
        self.assertEqual(self.d["version"]["current"], 2, "the one that came with a newer Kernel")


class LinePackage(ExportCase):
    PKG = {"line": "android-to-harmony", "stations": [
        {"id": "implement", "label": "实现", "color": "#4fe3b0"},
        {"id": "translate", "label": "转写", "color": "#aa66cc", "state": "blocked", "why": "缺 SDK"}]}

    def run_main(self, content, *extra, events=EVENTS, plan=PLAN):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        d = Path(tmp.name)
        out = d / "live.json"
        args = ["x", str(self.home(events=events, plan=plan)), str(out), *extra]
        if content is not None:
            pf = d / "console.json"
            pf.write_text(content if isinstance(content, str) else json.dumps(content, ensure_ascii=False), encoding="utf-8")
            args += ["--line", str(pf)]
        self.assertEqual(export_live.main(args), 0)
        return json.loads(out.read_text(encoding="utf-8"))

    def test_package_goes_into_line_unchanged(self):
        data = self.run_main(self.PKG)
        self.assertEqual(data["line"], self.PKG)
        self.assertEqual(data["warnings"], [])

    def test_without_flag_no_line_key(self):
        self.assertNotIn("line", self.run_main(None))

    def test_old_agency_equals_form_still_works(self):
        data = self.run_main(None, "--line", "console=android-to-harmony")
        self.assertNotIn("line", data)
        self.assertEqual({r["line"] for r in data["runs"] if r["agency"] == "console"}, {"android-to-harmony"})

    def test_broken_package_does_not_crash_and_warns(self):
        for content in ("{坏的", [1, 2], {"stations": "x"}, {"stations": [1]}):
            data = self.run_main(content)
            self.assertNotIn("line", data)
            self.assertTrue(any("Line package" in w for w in data["warnings"]), content)

    def test_missing_package_file_warns(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        out = Path(tmp.name) / "live.json"
        self.assertEqual(export_live.main(["x", str(self.home()), str(out), "--line", str(Path(tmp.name) / "nope.json")]), 0)
        data = json.loads(out.read_text(encoding="utf-8"))
        self.assertNotIn("line", data)
        self.assertTrue(any("Cannot read" in w and "Line package" in w for w in data["warnings"]))

    def test_call_started_station_wins_else_role(self):
        ev = [
            {"time": T(12, 10), "event": "attempt_started", "attempt": "a-0001", "request": "#5 x"},
            {"time": T(12, 10), "event": "programs_assigned", "attempt": "a-0001", "slot": 0, "programs": {}},
            {"time": T(12, 10), "event": "call_started", "attempt": "a-0001", "role": "implementer", "station": "translate"},
            {"time": T(12, 20), "event": "call_started", "attempt": "a-0001", "role": "reviewer", "station": 7},
            {"time": T(12, 30), "event": "call_started", "attempt": "a-0001", "role": "implementer", "station": "  "},
            {"time": T(12, 40), "event": "attempt_ended", "attempt": "a-0001", "status": "succeeded"},
        ]
        d = self.build(events=ev)
        self.assertEqual([s["station"] for s in d["seats"][0]["segments"]], ["translate", "review", "implement"])
        self.assertEqual([s["station"] for s in d["runs"][0]["stations"]], ["translate", "review", "implement"])

    def test_token_capacity_and_opencode_name(self):
        plan = {"opencode": {"tokens_today": 1200000, "tokens_limit": 5000000},
                "claude-code": {"windows": {"seven_day": {"used_percent": 55.4, "resets_at": 1796000000}}}}
        d = export_live.build(self.home(plan=plan), 60, now=NOW)
        cap = {c["harness"]: c for c in d["capacity"]}
        self.assertEqual(cap["opencode"], {"harness": "opencode", "tokens_today": 1200000, "tokens_limit": 5000000})
        self.assertEqual(cap["claude-code"]["percent"], 55)
        cfg = {"agent": {"slots": [{"implementer": "opencode"}]}}
        d = export_live.build(self.home(config=cfg), 60, now=NOW)
        self.assertEqual(d["seats"][0]["name"], "Seat 1 · OpenCode")


if __name__ == "__main__":
    unittest.main()
