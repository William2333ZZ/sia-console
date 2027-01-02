"""export_live.py top-level runs array, from hand-written events. Run: python3 -B -m unittest discover -s test -p "test_*.py" (-B leaves no __pycache__)."""
import importlib.util
import json
import sys
import tempfile
import unittest
from datetime import datetime, timedelta
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parent.parent
spec = importlib.util.spec_from_file_location("export_live", ROOT / "tools" / "export_live.py")
export_live = importlib.util.module_from_spec(spec)
sys.dont_write_bytecode = True
spec.loader.exec_module(export_live)


_KEEP = []  # temp dirs, removed after the module so no fake sia-home is left behind


def tearDownModule():
    while _KEEP:
        _KEEP.pop().cleanup()


def make_home(events, projects=None):
    tmp = tempfile.TemporaryDirectory()
    _KEEP.append(tmp)
    home = Path(tmp.name)
    (home / "kernel/records").mkdir(parents=True)
    (home / "kernel/config.json").write_text(
        json.dumps({"agent": {"slots": [{"implementer": "claude-code", "reviewer": "claude-code"}]},
                    "projects": projects or {"console": {"repo": "owner/console"}}}), encoding="utf-8")
    with open(home / "kernel/records/events.jsonl", "w", encoding="utf-8") as f:
        for e in events:
            f.write(json.dumps(e, ensure_ascii=False) + "\n")
    return home


class RunsExport(unittest.TestCase):
    def setUp(self):
        now = datetime.now().astimezone().replace(microsecond=0)
        self.t = lambda minutes: (now - timedelta(minutes=minutes)).isoformat(timespec="seconds")
        t = self.t
        ev = [
            # a-0001: ended before the window, must not appear
            {"time": t(500), "event": "attempt_started", "attempt": "a-0001", "request": "#1 很早以前"},
            {"time": t(499), "event": "attempt_ended", "attempt": "a-0001", "status": "succeeded"},
            # a-0002: done in the window (implement / review / check / land), merged a PR, Installed v7
            {"time": t(50), "event": "attempt_started", "attempt": "a-0002", "request": "#26 点开一次 Run 看详情", "project": "console"},
            {"time": t(50), "event": "programs_assigned", "attempt": "a-0002", "slot": 0, "programs": {}},
            {"time": t(49), "event": "call_started", "attempt": "a-0002", "role": "implementer", "adapter": "claude-code"},
            {"time": t(30), "event": "call_started", "attempt": "a-0002", "role": "reviewer", "adapter": "claude-code"},
            {"time": t(20), "event": "candidate_checks_started", "attempt": "a-0002"},
            {"time": t(15), "event": "landing_queued", "attempt": "a-0002"},
            {"time": t(12), "event": "project_pr_merged", "attempt": "a-0002", "pr_url": "https://github.com/owner/console/pull/9"},
            {"time": t(11), "event": "version_installed", "attempt": "a-0002", "version": 7, "change_note": "# 改了什么\n详情栏"},
            {"time": t(10), "event": "attempt_ended", "attempt": "a-0002", "status": "succeeded"},
            # a-0003: still running
            {"time": t(5), "event": "attempt_started", "attempt": "a-0003", "request": "#27 另一件事", "project": "console"},
            {"time": t(5), "event": "programs_assigned", "attempt": "a-0003", "slot": 0, "programs": {}},
            {"time": t(4), "event": "call_started", "attempt": "a-0003", "role": "implementer", "adapter": "claude-code"},
        ]
        self.data = export_live.build(make_home(ev), 60)
        self.runs = {r["id"]: r for r in self.data["runs"]}

    def test_runs_is_a_list_with_only_window_runs(self):
        self.assertIsInstance(self.data["runs"], list)
        self.assertEqual(sorted(self.runs), ["a-0002", "a-0003"])

    def test_counts_moved_to_run_stats(self):
        self.assertEqual(self.data["run_stats"]["total"], 3)
        self.assertEqual(self.data["run_stats"]["active"], 1)

    def test_finished_run_fields(self):
        r = self.runs["a-0002"]
        self.assertEqual(set(r), {"id", "category", "line", "line_copy", "item", "order", "ref", "title", "agency", "seat", "state", "kernel_waiting", "carries_on", "started", "ended", "stations", "no_delivery", "to_merge", "result", "link"})
        self.assertEqual((r["item"], r["title"], r["agency"], r["seat"], r["state"]), (26, "点开一次 Run 看详情", "console", 1, "succeeded"))
        self.assertEqual(r["ref"], "https://github.com/owner/console/issues/26")
        self.assertEqual(r["link"], "https://github.com/owner/console/pull/9")
        self.assertIn("Installed v7", r["result"])
        self.assertEqual([s["station"] for s in r["stations"]], ["implement", "review", "check", "land"])
        for s in r["stations"]:
            self.assertTrue(s["start"] and s["end"])

    def test_running_run(self):
        r = self.runs["a-0003"]
        self.assertEqual(r["state"], "running")
        self.assertIsNone(r["ended"])
        self.assertIsNone(r["link"])
        self.assertEqual(r["result"], "")
        self.assertEqual(r["stations"][-1]["station"], "implement")

    def test_no_repo_means_no_ticket_url(self):
        ev = [{"time": self.t(5), "event": "attempt_started", "attempt": "a-0009", "request": "#5 x"}]
        data = export_live.build(make_home(ev, projects={}), 60)
        self.assertIsNone(data["runs"][0]["ref"])

    def test_sia_run_ticket_url_from_sia_repo(self):
        ev = [{"time": self.t(5), "event": "attempt_started", "attempt": "a-0009", "request": "#5 x"}]
        data = export_live.build(make_home(ev, projects={}), 60, sia_repo="owner/sia")
        self.assertEqual(data["runs"][0]["ref"], "https://github.com/owner/sia/issues/5")

    def _one_run(self, extra, own=False):
        t = self.t
        ev = [{"time": t(10), "event": "attempt_started", "attempt": "a-0020", "request": "#20 x", "project": "console"},
              {"time": t(10), "event": "programs_assigned", "attempt": "a-0020", "slot": 0, "programs": {}},
              {"time": t(9), "event": "call_started", "attempt": "a-0020", "role": "implementer", "adapter": "claude-code"}] + extra
        return {r["id"]: r for r in export_live.build(make_home(ev), 60, desk=own)["runs"]}["a-0020"]

    def test_short_open_station_is_not_merged_and_end_is_null(self):
        now = datetime.now().astimezone().replace(microsecond=0)
        start = (now - timedelta(seconds=5)).isoformat(timespec="seconds")
        r = self._one_run([{"time": start, "event": "call_started", "attempt": "a-0020", "role": "reviewer", "adapter": "claude-code"}])
        self.assertEqual([s["station"] for s in r["stations"]], ["implement", "review"])
        self.assertIsNotNone(r["stations"][0]["end"])
        self.assertIsNone(r["stations"][1]["end"])

    def test_a_check_that_fails_in_seconds_is_listed_and_is_what_sent_the_work_back(self):
        t = self.t
        after = lambda m, s: (datetime.fromisoformat(t(m)) + timedelta(seconds=s)).isoformat(timespec="seconds")
        r = self._one_run([{"time": t(5), "event": "call_started", "attempt": "a-0020", "role": "reviewer", "adapter": "claude-code"},
                           {"time": t(3), "event": "candidate_checks_started", "attempt": "a-0020"},
                           {"time": after(3, 6), "event": "call_started", "attempt": "a-0020", "role": "implementer",
                            "adapter": "claude-code", "prompt": "The Kernel's checks failed: ..."}])
        self.assertEqual([s["station"] for s in r["stations"]], ["implement", "review", "check", "implement"])

    def test_the_builders_wrap_up_after_a_pass_is_not_work_sent_back(self):
        t = self.t
        for prompt in export_live.PASSED:  # what SIA tells the builder then, today's words and the ones in older records
            with self.subTest(prompt=prompt):
                r = self._one_run([
                    {"time": t(8), "event": "call_started", "attempt": "a-0020", "role": "reviewer", "adapter": "claude-code"},
                    {"time": t(5), "event": "call_started", "attempt": "a-0020", "role": "implementer", "adapter": "claude-code",
                     "prompt": prompt + ' Write {"done": "..."}.'},
                    # the same wrap-up goes on: the builder asked for something and gets the Kernel's answer
                    {"time": t(4), "event": "call_started", "attempt": "a-0020", "role": "implementer", "adapter": "claude-code",
                     "prompt": "Kernel reply: the Kernel opens the pull request"},
                    {"time": t(3), "event": "call_started", "attempt": "a-0020", "role": "reviewer", "adapter": "claude-code"},
                    {"time": t(1), "event": "candidate_checks_started", "attempt": "a-0020"}])
                self.assertEqual([s["station"] for s in r["stations"]], ["implement", "review", "check"])

    def test_the_agents_of_the_kernels_self_check_are_part_of_check(self):
        t = self.t
        call = lambda m, role: {"time": t(m), "event": "call_started", "attempt": "a-0020", "role": role, "adapter": "claude-code"}
        ev = [call(8, "reviewer"), {"time": t(6), "event": "self_check_started", "attempt": "a-0020"},
              call(6, "implementer"), call(5, "reviewer")]
        r = self._one_run(ev)
        self.assertEqual([s["station"] for s in r["stations"]], ["implement", "review", "check"])
        # what sends the work back ends the self-check: it goes on at Implement
        for event in ("merge_conflict", "merged_checks_failed"):
            r = self._one_run(ev + [{"time": t(3), "event": event, "attempt": "a-0020", "reason": "One test did not pass."}, call(3, "implementer")])
            self.assertEqual([s["station"] for s in r["stations"] if s["station"] != "land"], ["implement", "review", "check", "implement"], event)

    def test_finished_work_that_went_back_says_from_where_and_why_and_no_review_did_it(self):
        t = self.t
        call = lambda m, role, **more: {"time": t(m), "event": "call_started", "attempt": "a-0020", "role": role, "adapter": "claude-code", **more}
        passed = [call(8, "reviewer"), call(6, "implementer", prompt=export_live.PASSED[0])]  # the last call before it is the builder's, for its wrap-up
        meanwhile, both = "Another change went in meanwhile, in the same place.", "It would have taken back a part of another change that went in meanwhile."
        checks = [{"time": t(5), "event": "candidate_checks_started", "attempt": "a-0020"}]
        for event, station, others, says, mine in (  # what a page for others tells; what SIA wrote down, if anything; and what the person's own page tells
                ("merge_conflict", "land", meanwhile, None, meanwhile), ("project_merge_conflict", "land", meanwhile, None, meanwhile), ("overwrite_handed_back", "land", both, None, both),
                ("kernel_files_handed_back", "land", "It changed files of SIA's Kernel.", "It changed\n/home/me/a.py.", "It changed /home/me/a.py."),
                ("project_shape_handed_back", "land", "It holds something that SIA does not deliver.", "has submodules (/home/me/lib)", "It has submodules (/home/me/lib)"),
                ("merged_checks_failed", "check", "A check did not pass once it was together with what went in meanwhile.", "The candidate's own checks failed: /home/me/a.py", "The candidate's own checks failed: /home/me/a.py"),
                ("project_check_handed_back", "check", "A check of the project did not pass.", "Remote check build failed: /home/me", "Remote check build failed: /home/me"),
                ("project_check_handed_back", "check", "A check of the project did not pass.", None, "A check of the project did not pass.")):
            went = {"time": t(4), "event": event, "attempt": "a-0020", "paths": ["a.py"], **({"reason": says} if says else {})}
            for own, why in ((False, others), (True, mine)):
                r = self._one_run(passed + (checks if station == "check" else []) + [went, call(4, "implementer")], own)
                self.assertEqual([(s["station"], s.get("why")) for s in r["stations"]], [("implement", None), ("review", None), (station, why), ("implement", None)], (event, own))
                if station == "land":
                    self.assertEqual((r["stations"][2]["start"], r["stations"][2]["end"]), (t(4), t(4)))

    def test_a_failed_review_sends_the_work_back(self):
        t = self.t
        r = self._one_run([{"time": t(8), "event": "call_started", "attempt": "a-0020", "role": "reviewer", "adapter": "claude-code"},
                           {"time": t(5), "event": "call_started", "attempt": "a-0020", "role": "implementer",
                            "adapter": "claude-code", "prompt": "The reviewer failed the change. Report: ..."}])
        self.assertEqual([s["station"] for s in r["stations"]], ["implement", "review", "implement"])

    def test_the_last_step_is_kept_however_short(self):
        # a Run that ends 5 s into its review ended there, not in implement
        end = (datetime.fromisoformat(self.t(5)) + timedelta(seconds=5)).isoformat(timespec="seconds")
        r = self._one_run([{"time": self.t(5), "event": "call_started", "attempt": "a-0020", "role": "reviewer", "adapter": "claude-code"},
                           {"time": end, "event": "attempt_ended", "attempt": "a-0020", "status": "failed"}])
        self.assertEqual([(s["station"], s["end"]) for s in r["stations"]], [("implement", self.t(5)), ("review", end)])

    def test_stopped_run_ends_at_pause_time(self):
        r = self._one_run([{"time": self.t(4), "event": "attempt_paused", "attempt": "a-0020", "status": "stopped", "reason": "x"}])
        self.assertEqual(r["state"], "stopped")
        self.assertEqual(r["ended"], self.t(4))

    def test_unknown_end_status_is_exported_as_is(self):
        r = self._one_run([{"time": self.t(4), "event": "attempt_ended", "attempt": "a-0020", "status": "cancelled"}])
        self.assertEqual(r["state"], "cancelled")
        r = self._one_run([{"time": self.t(4), "event": "attempt_ended", "attempt": "a-0020"}])
        self.assertEqual(r["state"], "ended")

    def _dv(self, ev, projects=None, cfg_extra=None):
        home = make_home(ev, projects=projects)
        if cfg_extra:
            p = home / "kernel/config.json"
            c = json.loads(p.read_text(encoding="utf-8"))
            c.update(cfg_extra)
            p.write_text(json.dumps(c), encoding="utf-8")
        return export_live.build(home, 60)["deliverables"]

    def test_pr_without_project_uses_sole_configured_project(self):
        ev = [{"time": self.t(5), "event": "attempt_started", "attempt": "a-1", "request": "#5 x"},
              {"time": self.t(4), "event": "project_pr_merged", "attempt": "a-1", "pr_url": "https://github.com/owner/console/pull/3"}]
        d = self._dv(ev)
        self.assertEqual([(x["kind"], x["agency"]) for x in d], [("pr", "console")])

    def test_pr_with_ambiguous_project_is_unknown_not_sia(self):
        ev = [{"time": self.t(5), "event": "attempt_started", "attempt": "a-1", "request": "#5 x"},
              {"time": self.t(4), "event": "project_pr_merged", "attempt": "a-1", "pr_url": "https://github.com/o/x/pull/3"}]
        d = self._dv(ev, projects={"console": {"repo": "o/console"}, "other": {"repo": "o/other"}})
        self.assertEqual(d[0]["agency"], "")

    def test_version_link_sources(self):
        base = [{"time": self.t(5), "event": "attempt_started", "attempt": "a-1", "request": "#5 x"}]
        explicit = base + [{"time": self.t(4), "event": "version_installed", "attempt": "a-1", "version": 1, "link": "https://e/x"}]
        self.assertEqual(self._dv(explicit)[0]["link"], "https://e/x")
        commit = base + [{"time": self.t(4), "event": "version_installed", "attempt": "a-1", "version": 1, "commit": "abc"}]
        self.assertEqual(self._dv(commit, projects={"console": {"repo": "o/console"}, "sia": {"repo": "o/sia"}})[0]["link"],
                         "https://github.com/o/sia/commit/abc")
        # the top-level repo is not used for links
        self.assertEqual(self._dv(commit, cfg_extra={"repo": "o/sia"})[0]["link"], "")
        bare = base + [{"time": self.t(4), "event": "version_installed", "attempt": "a-1", "version": 1}]
        self.assertEqual(self._dv(bare)[0]["link"], "")

    def test_version_never_borrows_project_pr_link(self):
        d = {x["kind"]: x for x in self.data["deliverables"]}
        self.assertEqual(d["version"]["link"], "")


class OlderRuns(unittest.TestCase):
    """Runs that ended before the window: what the Runs page lists beyond the timeline's hour."""

    def setUp(self):
        self.now = datetime.now().astimezone().replace(microsecond=0)

    def ago(self, hours, minutes=0):
        return (self.now - timedelta(hours=hours, minutes=minutes)).isoformat(timespec="seconds")

    def a_run(self, n, hours, status="succeeded"):
        a = f"a-{n:04d}"
        return [{"time": self.ago(hours, 20), "event": "attempt_started", "attempt": a, "request": f"#{n} Order {n}", "project": "console"},
                {"time": self.ago(hours, 20), "event": "programs_assigned", "attempt": a, "slot": 0, "programs": {}},
                {"time": self.ago(hours, 20), "event": "call_started", "attempt": a, "role": "implementer"},
                {"time": self.ago(hours, 10), "event": "call_started", "attempt": a, "role": "reviewer"},
                {"time": self.ago(hours), "event": "call_finished", "attempt": a, "output": "All good."},
                {"time": self.ago(hours), "event": "attempt_ended", "attempt": a, "status": status}]

    def build(self, events, window=60):
        return export_live.build(make_home(events), window)

    def test_same_fields_as_a_run_in_the_window_newest_first_and_never_both(self):
        d = self.build(self.a_run(1, 30, "abandoned") + self.a_run(2, 20) + self.a_run(3, 0))
        self.assertEqual([r["id"] for r in d["runs"]], ["a-0003"])
        self.assertEqual([r["id"] for r in d["older_runs"]], ["a-0002", "a-0001"])
        old = d["older_runs"][1]
        self.assertEqual(set(old), set(d["runs"][0]))
        self.assertEqual((old["item"], old["title"], old["agency"], old["state"], old["seat"]), (1, "Order 1", "console", "abandoned", 1))
        self.assertEqual((old["started"], old["ended"]), (self.ago(30, 20), self.ago(30)))
        self.assertEqual([s["station"] for s in old["stations"]], ["implement", "review"])
        self.assertEqual(old["result"], "Given up: All good.")
        self.assertEqual(old["ref"], "https://github.com/owner/console/issues/1")

    def test_only_the_last_ones_to_end_and_the_timeline_stays_as_it_was(self):
        ev = [e for n in range(1, 9) for e in self.a_run(n, 100 - n)]
        with mock.patch.object(export_live, "OLDER_RUNS", 5):
            d = self.build(ev)
        self.assertEqual([r["id"] for r in d["older_runs"]], ["a-0008", "a-0007", "a-0006", "a-0005", "a-0004"])
        self.assertEqual(d["run_stats"]["total"], 8)
        self.assertEqual((d["runs"], d["seats"][0]["segments"], d["window"]["minutes"]), ([], [], 60))

    def test_a_stopped_run_is_not_over_so_it_stays_in_runs_however_old(self):
        # it can still be resumed, and the page and the server look for that in runs
        d = self.build(self.a_run(1, 30)[:-1] + [{"time": self.ago(29), "event": "attempt_paused", "attempt": "a-0001", "status": "stopped", "reason": "x"}])
        self.assertEqual([(r["id"], r["state"], r["ended"]) for r in d["runs"]], [("a-0001", "stopped", self.ago(29))])
        self.assertEqual(d["older_runs"], [])


if __name__ == "__main__":
    unittest.main()
