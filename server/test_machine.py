"""What a computer says of how hard it works: this one if it is a Mac, and a made-up /proc on each.
Run from the repo root: python3 -B -m unittest server.test_machine"""
import os
import subprocess
import sys
import time
import unittest

from server.for_tests import InFolder, put
from server.machine import Linux, Mac, _with_all_below, this_machine

WORKS = "import time\nend = time.process_time() + 0.3\nwhile time.process_time() < end: pass"


@unittest.skipUnless(sys.platform in ("darwin", "linux"), "it is not known what another system says")
class ThisOne(unittest.TestCase):
    def setUp(self):
        self.machine = this_machine()

    def test_what_its_processors_did_only_grows_and_holds_what_was_busy(self):
        before = self.machine.processor()
        end = time.process_time() + 0.2
        while time.process_time() < end:
            pass
        after = self.machine.processor()
        self.assertTrue(0 < after[0] - before[0] <= after[1] - before[1], (before, after))

    def test_the_memory_and_the_disk_are_never_fuller_than_they_are_large(self):
        used, size, level = self.machine.memory()
        self.assertTrue(2**28 < used < size, (used, size))
        self.assertIn(level, (0, 1, 2))
        free, size = self.machine.disk(os.getcwd())
        self.assertTrue(0 <= free < size)

    def test_what_a_process_started_counts_with_it_also_when_that_is_over(self):
        me = os.getpid()
        before = self.machine.worked([me])[me]
        subprocess.run([sys.executable, "-c", WORKS], check=True)
        self.assertGreater(self.machine.worked([me])[me] - before, 0.29)

    def test_a_process_that_goes_on_counts_with_the_one_that_started_it_and_one_that_is_not_there_is_left_out(self):
        child = subprocess.Popen([sys.executable, "-c", f"{WORKS}\nprint('done', flush=True)\nimport sys\nsys.stdin.read()"], stdin=subprocess.PIPE, stdout=subprocess.PIPE)
        self.addCleanup(child.communicate)
        child.stdout.readline()
        me = os.getpid()
        worked = self.machine.worked([me, child.pid, 2**30])
        self.assertEqual(set(worked), {me, child.pid})
        self.assertTrue(0.29 < worked[child.pid] < worked[me], worked)
        self.assertEqual(self.machine.worked([]), {})


class MadeUpLinux(InFolder):
    """/proc as Linux writes it, with a second that is as many ticks as here."""

    def setUp(self):
        self.proc = self.temp()
        self.machine = Linux(self.proc)
        self.second = os.sysconf("SC_CLK_TCK")

    def process(self, pid, parent, name="sh", own=0, over=0):
        """One that has worked so many seconds itself, half of them in the system, and as many more in what is over below it."""
        times = [own * self.second // 2, own * self.second // 2, over * self.second, 0]
        put(os.path.join(self.proc, str(pid), "stat"), " ".join(map(str, [pid, f"({name})", "S", parent, pid, pid, 0, -1, 4194560, 1, 2, 3, 4, *times, 20, 0, 1, 0, 777, 1, 2])) + "\n")

    def test_waiting_for_a_disk_is_no_work_and_a_guest_is_not_counted_twice(self):
        put(os.path.join(self.proc, "stat"), "cpu  100 20 30 700 50 1 2 3 90 10\ncpu0 1 2 3 4\nintr 5\n")
        self.assertEqual(self.machine.processor(), (156, 906))

    def test_memory_is_short_below_a_tenth_and_very_short_below_a_twentieth(self):
        for free, level in ((500, 0), (100, 0), (99, 1), (50, 1), (49, 2), (0, 2)):
            put(os.path.join(self.proc, "meminfo"), f"MemTotal:  1000 kB\nMemFree:  7 kB\nMemAvailable:  {free} kB\nHugePages_Total:  0\n")
            self.assertEqual(self.machine.memory(), ((1000 - free) * 1024, 1000 * 1024, level), free)

    def test_the_work_of_a_process_is_that_of_all_below_it_whatever_their_names_are(self):
        self.process(1, 0, own=90)
        self.process(10, 1, own=2)
        self.process(11, 10, "a) S 1 (b", own=4, over=6)
        self.process(12, 11, "über 1 2", own=8)
        self.process(20, 1, own=30)
        put(os.path.join(self.proc, "meminfo"), "")
        self.assertEqual(self.machine.worked([10, 12, 99]), {10: 20, 12: 8})

    def test_one_that_ends_while_it_is_read_is_left_out(self):
        self.process(10, 1, own=2)
        os.makedirs(os.path.join(self.proc, "11"))
        self.assertEqual(self.machine.worked([10, 11]), {10: 2})


class AnyOne(unittest.TestCase):
    def test_processes_that_start_each_other_in_a_circle_are_counted_once(self):
        below = {1: [2], 2: [3], 3: [1]}
        self.assertEqual(_with_all_below([1, 3], below.get, {1: 1, 2: 10, 3: 100}.get), {1: 111, 3: 111})

    def test_a_system_that_is_not_known_has_none(self):
        self.assertIsNone(this_machine("win32"))
        self.assertIsInstance(this_machine("linux"), Linux)
        if sys.platform == "darwin":
            self.assertIsInstance(this_machine("darwin"), Mac)


if __name__ == "__main__":
    unittest.main()
