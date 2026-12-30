"""What the page's meters show: tokens from SIA's log, and what a made-up computer says of itself, on a clock of the test's own.
Run from the repo root: python3 -B -m unittest server.test_meters"""
import contextlib
import io
import json
import os

from server.for_tests import InFolder, put
from server.meters import STEP, STEPS, Meters, Tokens
from server.records import Records

T = 1_798_520_000  # a full step begins here
GB = 2**30


def line(since, until, written, *, run="a-0001", role="implementer", read=None):
    return json.dumps({"from": since, "to": until, "run": run, "role": role, "output": written, **({"input": read, "cache_read": 0, "cache_write": 0} if read is not None else {})}) + "\n"


class TokensTest(InFolder):
    def setUp(self):
        self.folder = self.temp()
        self.tokens = Tokens(self.folder)

    def says(self, *lines, day="2026-12-29", more=False):
        with open(os.path.join(self.folder, f"{day}.jsonl"), "a" if more else "w", encoding="utf-8") as f:
            f.write("".join(lines))

    def test_an_answer_is_spread_over_the_time_in_which_it_came(self):
        self.says(line(T, T + 40, 400), line(T + 30, T + 30, 5, role="reviewer"), line(T + 5, T + 15, 100, run="a-0002"))
        self.tokens.read(T + 60)
        self.assertEqual(self.tokens.steps(T // STEP - 1, 6), [0, 150, 150, 100, 105, 0])
        self.assertEqual([self.tokens.written(T + 10, T + 20), self.tokens.written(T + 10, T + 20, "a-0002"), self.tokens.written(T + 50, T + 60)], [150, 50, 0])

    def test_how_far_an_answer_is_makes_place_for_what_it_took_in_the_end(self):
        self.says(line(T, T + 10, 80), line(T, T + 20, 170))
        self.tokens.read(T + 20)
        self.assertEqual((self.tokens.hour(T + 20), self.tokens.days), ({"written": 170, "read": 0}, [{"day": "2026-12-29", "written": 170, "read": 0}]))
        self.says(line(T, T + 25, 190, read=8000), line(T, T + 25, 200, read=9000), more=True)
        self.tokens.read(T + 30)
        self.assertEqual((self.tokens.hour(T + 30), self.tokens.days), ({"written": 200, "read": 9000}, [{"day": "2026-12-29", "written": 200, "read": 9000}]))

    def test_a_line_that_is_still_on_its_way_is_read_once_it_is_whole(self):
        whole = line(T, T + 10, 80)
        self.says(whole[:20])
        self.tokens.read(T + 10)
        self.assertEqual(self.tokens.days, [{"day": "2026-12-29", "written": 0, "read": 0}])
        self.says(whole[20:], more=True)
        self.tokens.read(T + 20)
        self.assertEqual(self.tokens.days, [{"day": "2026-12-29", "written": 80, "read": 0}])

    def test_a_line_that_says_nothing_is_passed_over(self):
        self.says("{\n", "[1]\n", "[" * 100_000 + "\n", '{"from": 1e999, "to": 2, "run": "a", "role": "b", "output": 3}\n', '{"from": 1, "to": 2, "run": "a", "role": "b", "output": -3}\n', line(T, T + 10, 80))
        self.tokens.read(T + 10)
        self.assertEqual(self.tokens.days, [{"day": "2026-12-29", "written": 80, "read": 0}])

    def test_the_hour_has_of_an_older_answer_only_its_part_and_a_day_has_all(self):
        self.says(line(T - 3700, T - 3500, 200, read=1000), line(T - 7000, T - 6900, 7))
        self.tokens.read(T)
        self.assertEqual((self.tokens.hour(T), self.tokens.days[0]["written"]), ({"written": 100, "read": 500}, 207))

    def test_the_last_eight_days_count_and_a_file_that_is_another_one_now_is_read_from_its_start(self):
        for day in range(10, 20):
            self.says(line(T, T + 1, day), day=f"2026-12-{day}")
        self.tokens.read(T)
        self.assertEqual([d["written"] for d in self.tokens.days], list(range(12, 20)))
        self.says(line(T, T + 1, 20), day="2026-12-20")
        self.tokens.read(T)
        self.assertEqual([d["written"] for d in self.tokens.days], list(range(13, 21)))
        self.says("\n", day="2026-12-20")
        self.tokens.read(T)
        self.assertEqual([d["written"] for d in self.tokens.days], [*range(13, 20), 0])

    def test_what_was_written_is_known_only_where_there_is_a_log_that_can_be_read(self):
        self.assertFalse(self.tokens.known)
        self.says(line(T, T + 1, 5))
        self.tokens.read(T)
        self.assertTrue(self.tokens.known)
        os.rename(self.folder, os.path.join(self.temp(), "gone"))
        self.tokens.read(T)
        self.assertFalse(self.tokens.known)
        put(os.path.join(self.folder, "2026-12-29.jsonl", "a-folder"), "")
        with self.assertRaises(OSError):
            self.tokens.read(T)
        self.assertFalse(self.tokens.known)


class AtWork(InFolder):
    def test_each_run_at_work_is_named_with_the_program_of_its_seat(self):
        runs = [{"id": "a-0001", "seat": 1, "state": "running"}, {"id": "a-0002", "seat": 3, "state": "running"}, {"id": "a-0003", "seat": 2, "state": "waiting"}, {"seat": 1, "state": "running"}]
        live = put(os.path.join(self.temp(), "live.json"), {"seats": [{"id": 1, "harness": "cursor"}, {"id": 2, "harness": "mcode"}, {"id": 3}], "runs": runs})
        self.assertEqual(Records(live).at_work(), {"a-0001": "cursor", "a-0002": None})

    def test_records_that_are_not_there_or_say_nothing_of_it_name_none(self):
        self.assertEqual(Records(os.path.join(self.temp(), "live.json")).at_work(), {})
        self.assertEqual(Records(put(os.path.join(self.temp(), "live.json"), {"seats": None})).at_work(), {})


class Computer:
    """One with 1,000 ticks for each second, and what the test says it does until the next look."""

    def __init__(self):
        self.busy = self.all = 0
        self.spent, self.says_memory, self.says_disk = {os.getpid(): 0.0}, (8 * GB, 16 * GB, 0), (100 * GB, 500 * GB)

    def goes_on(self, seconds, busy=0, **percent):
        """`percent` is what the process of each of these names takes of all processors."""
        self.all, self.busy = self.all + 1000 * seconds, self.busy + 10 * busy * seconds
        for name, share in percent.items():
            pid = os.getpid() if name == "page" else int(name[1:])
            self.spent[pid] = self.spent.get(pid, 0) + share / 100 * seconds * os.cpu_count()

    def processor(self):
        return round(self.busy), self.all

    def memory(self):
        return self.says_memory

    def worked(self, pids):
        return {pid: self.spent[pid] for pid in pids if pid in self.spent}

    def disk(self, folder):
        return self.says_disk


class MetersTest(InFolder):
    def setUp(self):
        self.home, self.kept, self.now, self.computer = self.temp(), os.path.join(self.temp(), "meters.json"), T + 3.0, Computer()
        self.runs = {}
        self.wrote("")
        self.meters = self.made()

    def made(self):
        return Meters(self.home, self.kept, lambda: self.runs, machine=self.computer, now=lambda: self.now)

    def wrote(self, lines):
        return put(os.path.join(self.home, "kernel/state/token-log/2026-12-29.jsonl"), lines)

    def at_work(self, run, pid, program="cursor"):
        put(os.path.join(self.home, f"kernel/state/attempts/{run}.json"), {"id": run, "supervisor_pid": pid})
        self.runs[run] = program

    def look(self, seconds=STEP, busy=0, **percent):
        self.now += seconds
        self.computer.goes_on(seconds, busy, **percent)
        self.meters.look()
        return self.meters.heard.value

    def test_the_processor_is_known_from_the_second_look_on_and_sia_is_its_runs_and_this_server(self):
        self.at_work("a-0001", 71)
        first = self.look(0)
        self.assertEqual((first["processor"]["all"][-1], first["processor"]["sia"][-1], first["runs"]["a-0001"]["processor"]), (None, None, None))
        self.computer.spent[71] = 5000.0  # it was at work before
        self.look(busy=10)
        said = self.look(busy=60, p71=40, page=2)
        self.assertEqual((said["processor"]["all"][-3:], said["processor"]["sia"][-1], said["runs"]), ([None, 10, 60], 42, {"a-0001": {"tokens": 0, "processor": 40}}))
        self.assertEqual((said["at"], said["step"], len(said["processor"]["all"]), len(said["memory"]["all"])), ((T + 20) * 1000, 10_000, STEPS, STEPS))

    def test_a_run_that_is_new_or_over_takes_nothing_that_nobody_measured(self):
        self.look(0)
        self.at_work("a-0001", 71)
        self.assertEqual(self.look(busy=50, p71=30)["processor"]["sia"][-1], 0)
        self.assertEqual(self.look(busy=50, p71=30)["processor"]["sia"][-1], 30)
        self.runs.clear()
        self.assertEqual((self.look(busy=50)["processor"]["sia"][-1], self.meters.heard.value["runs"]), (0, {}))
        self.runs["a-0009"] = None  # it has no program yet, and its record is not there
        self.assertEqual(self.look(busy=50)["runs"], {"a-0009": {"tokens": 0, "processor": None}})

    def test_sia_never_takes_more_than_all_do(self):
        self.at_work("a-0001", 71)
        self.look(0)
        self.look(busy=1, p71=1)
        said = self.look(busy=20, p71=26)
        self.assertEqual((said["processor"]["all"][-1], said["processor"]["sia"][-1], said["runs"]["a-0001"]["processor"]), (20, 20, 20))
        self.assertEqual(self.look(busy=20, p71=15, page=9)["processor"]["sia"][-1], 20)

    def test_an_hour_later_the_first_step_is_gone(self):
        self.look(0), self.look(busy=30)
        for _ in range(STEPS - 1):
            self.look(busy=10)
        self.assertEqual(self.meters.heard.value["processor"]["all"], [30, *[10] * (STEPS - 1)])
        self.assertEqual(self.look(busy=20)["processor"]["all"], [*[10] * (STEPS - 1), 20])
        self.assertEqual({len(v) for v in self.meters.heard.value["processor"].values()}, {STEPS})

    def test_a_clock_that_was_set_back_begins_the_hour_anew(self):
        self.look(0), self.look(busy=30)
        self.now -= 1000
        self.assertEqual(self.look(busy=90)["processor"]["all"], [None] * STEPS)
        self.assertEqual(self.look(busy=40)["processor"]["all"][-3:], [None, None, 40])

    def test_a_look_that_fails_leaves_what_was_known_and_says_so_until_one_goes_well(self):
        self.now, fails = T + 9.99, []

        def at_work():
            return {}["none"] if fails else {}

        meters = Meters(self.home, self.kept, at_work, machine=self.computer, now=lambda: self.now)
        self.addCleanup(meters.stop)
        with contextlib.redirect_stderr(io.StringIO()) as said:
            meters.start()
            self.until(lambda: meters.heard.value)
            first = meters.heard
            fails.append(1)
            self.until(lambda: meters.heard.error)
        self.assertEqual((first.error, meters.heard.error, meters.heard.value, meters.heard.at), (None, "Server error.", first.value, first.at))
        self.assertIn("KeyError in the page's server", said.getvalue())
        fails.clear()
        self.until(lambda: not meters.heard.error)

    def test_nobody_measured_while_the_computer_slept(self):
        self.look(0), self.look(busy=30)
        said = self.look(50, busy=90)
        self.assertEqual((said["processor"]["all"][-7:], said["memory"]["all"][-7:]), ([None, 30, None, None, None, None, None], [50, 50, None, None, None, None, 50]))

    def test_a_new_server_goes_on_with_the_hour_and_not_with_one_from_the_future_or_with_what_is_no_hour(self):
        self.look(0), self.look(busy=30), self.look(busy=40)
        self.meters = self.made()
        self.meters.start(), self.meters.stop()
        self.now += 20
        self.computer.goes_on(20)
        self.until(lambda: self.meters.heard.value)
        self.assertEqual(self.look()["processor"]["all"][-6:-3], [None, 30, 40])
        for kept in ({"last": T, "steps": [[1, 1, 1]]}, {"last": 5, "steps": [[1, 1]]}, "{", {"last": T // STEP - 9, "steps": [["x", 1, 1]]}):
            put(self.kept, kept)
            self.meters = self.made()
            self.meters.start(), self.meters.stop()
            self.until(lambda: self.meters.heard.value)
            self.assertEqual(set(self.meters.heard.value["processor"]["all"]), {None}, kept)

    def test_what_the_model_writes_now_is_that_of_half_a_minute_which_the_log_has_whole(self):
        self.at_work("a-0001", 71), self.at_work("a-0002", 72, "claude-code"), self.at_work("a-0003", 73, "antigravity")
        self.wrote(line(T - 30, T - 10, 600, read=50) + line(T - 30, T, 300, run="keeper"))
        said = self.look(0)
        self.assertEqual(said["at"], T * 1000)
        self.assertEqual((said["tokens"]["now"], {run: r["tokens"] for run, r in said["runs"].items()}), (27, {"a-0001": 20, "a-0002": None, "a-0003": 0}))
        self.assertEqual((said["tokens"]["all"][-5:], said["tokens"]["hour"]), ([0, 0, 400, 400, None], {"written": 900, "read": 50}))

    def test_without_a_log_nothing_is_said_of_tokens(self):
        self.at_work("a-0001", 71)
        os.remove(self.wrote(""))
        self.assertEqual(self.look()["tokens"], {"now": 0, "all": [*[0] * (STEPS - 1), None], "hour": {"written": 0, "read": 0}, "days": []})
        os.rmdir(os.path.join(self.home, "kernel/state/token-log"))
        said = self.look()
        self.assertEqual((said["tokens"], said["runs"]["a-0001"]["tokens"], said["memory"]["used"]), (None, None, 8 * GB))

    def test_a_computer_that_does_not_say_something_is_no_hindrance_for_the_rest(self):
        self.computer.memory = lambda: {}["MemAvailable"]
        self.computer.processor = lambda: None
        said = self.look()
        self.assertEqual((said["memory"], said["processor"], said["disk"]), (None, None, {"free": 100 * GB, "size": 500 * GB}))

    def test_memory_and_disk_are_said_as_they_are(self):
        self.computer.says_memory = (15 * GB, 16 * GB, 1)
        said = self.look()
        self.assertEqual({k: v for k, v in said["memory"].items() if k != "all"}, {"used": 15 * GB, "size": 16 * GB, "level": 1})
        self.assertEqual(said["memory"]["all"][-1], 94)


if __name__ == "__main__":
    import unittest

    unittest.main()
