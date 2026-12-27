"""What every source keeps to: how often it asks, what stays when an answer does not come, and what threads see of it.
Run from the repo root: python3 -B -m unittest discover -s server -t .   (`npm test` runs it too)"""
import threading
import unittest

from server.source import Heard, Line, Source, Unread


class ByHand:
    """A source on a clock of the test's own, whose questions are answered when the test says so."""

    def __init__(self, **how):
        self.now, self.took, self.asked = 1000.0, 0, []
        self.source = Source(now=lambda: self.now, start=self.asked.append, **how)

    def look(self, value="new", **how):
        self.next = value
        return self.source.look(self.say, **how)

    def say(self):
        self.now += self.took
        if isinstance(self.next, Exception):
            raise self.next
        return self.next

    def answer(self, value="new", took=0):
        self.next, self.took = value, took
        self.asked[-1]()


class SourceTest(unittest.TestCase):
    def test_nobody_waits_the_last_answer_is_there_at_once_and_the_next_one_comes_beside_it(self):
        t = ByHand(rest=60)
        self.assertEqual(t.look(), Heard())
        t.answer("first")
        self.assertEqual(t.look(), Heard("first", 1000.0))

    def test_it_asks_at_most_every_so_many_seconds_only_when_somebody_looks_and_never_twice_at_once(self):
        t = ByHand(rest=60)
        t.look(), t.look()
        t.now += 90
        t.look()
        self.assertEqual(len(t.asked), 1, "the first question is not answered yet")
        t.answer()
        t.now += 59.9
        t.look()
        self.assertEqual(len(t.asked), 1, "it rests from the end of the last one on")
        t.now += 0.1
        t.look()
        self.assertEqual(len(t.asked), 2)

    def test_how_long_it_rests_can_depend_on_what_is_known_by_then(self):
        t = ByHand(rest=60)
        t.look()
        t.answer()
        t.now += 10
        t.look()
        self.assertEqual(len(t.asked), 1)
        t.look(rest=10)
        self.assertEqual(len(t.asked), 2)

    def test_for_a_page_that_nobody_sees_it_asks_every_ten_minutes_or_after_sooner_and_as_always_while_the_last_answer_was_none(self):
        t = ByHand(rest=60)
        t.look(unseen=True)
        t.answer()
        t.now += 599
        t.look(unseen=True)
        self.assertEqual(len(t.asked), 1)
        t.now += 1
        t.look(unseen=True)
        self.assertEqual(len(t.asked), 2)
        t.answer(Unread("no route"))
        t.now += 60
        t.look(unseen=True)
        self.assertEqual(len(t.asked), 3, "what waits is not known until then")
        t.answer()
        t.source.sooner()
        t.look(unseen=True)
        self.assertEqual(len(t.asked), 4)

    def test_after_a_question_that_took_long_it_rests_in_proportion_to_that(self):
        t = ByHand(rest=30, quiet=5)
        t.look()
        for took, rests in ((2, 30), (8, 40)):
            asked = len(t.asked)
            t.answer(took=took)
            t.now += rests - 0.1
            t.look()
            self.assertEqual(len(t.asked), asked)
            t.now += 0.2
            t.look()
            self.assertEqual(len(t.asked), asked + 1)

    def test_when_a_newer_answer_does_not_come_the_last_good_one_stays_with_its_time_and_the_reason_until_one_does(self):
        t = ByHand()
        t.look()
        t.answer("good")
        t.now += 5
        t.look()
        t.answer(Unread("no route"))
        self.assertEqual(t.look(), Heard("good", 1000.0, "no route"))
        t.now += 5
        t.answer("better")
        self.assertEqual(t.look(), Heard("better", 1010.0))

    def test_an_answer_that_nobody_foresaw_is_a_reason_too_and_the_source_goes_on(self):
        t = ByHand()
        t.look()
        t.answer(KeyError("a secret of the home"))
        self.assertEqual(t.look().error, "its answer is not what it should be (KeyError)")
        t.answer("good")
        self.assertEqual(t.look().value, "good")

    def test_a_question_that_could_not_begin_is_not_under_way_so_the_next_look_asks_it(self):
        asked = []

        def start(question):
            asked.append(question)
            if len(asked) == 1:
                raise RuntimeError("can't start new thread")

        source = Source(lambda: "good", start=start)
        with self.assertRaises(RuntimeError):
            source.look()
        self.assertFalse(source.asks)
        source.look()
        asked[1]()
        self.assertEqual(source.heard.value, "good")

    def test_after_something_was_done_there_it_asks_without_the_rest_also_when_a_question_is_under_way(self):
        t = ByHand(rest=60)
        t.look()
        t.source.sooner()
        t.look()
        self.assertEqual(len(t.asked), 1)
        t.answer()
        t.look()
        self.assertEqual(len(t.asked), 2, "the answer may be from before")
        t.answer()
        t.look()
        self.assertEqual(len(t.asked), 2)

    def test_a_clock_that_was_set_back_does_not_silence_it(self):
        t = ByHand(rest=60)
        t.look()
        t.answer()
        t.now -= 3600
        t.look()
        self.assertEqual(len(t.asked), 2)

    def test_the_tag_stands_for_what_is_known_and_not_for_when(self):
        self.assertEqual(Heard([1], 5).tag, Heard([1], 6).tag)
        self.assertEqual(len({Heard([1], 5).tag, Heard([2], 5).tag, Heard([1], 5, "no route").tag}), 3)


class Threads(unittest.TestCase):
    """The same with threads of their own, as in the server."""

    def setUp(self):
        self.ends, self.rounds = threading.Semaphore(0), []
        self.begins = threading.Semaphore(0)
        self.source = Source(self.round, 3600)
        self.addCleanup(self.ends.release, 9)
        self.addCleanup(self.source.stop)

    def round(self):
        self.rounds.append(None)
        self.begins.release()
        self.ends.acquire(timeout=10)
        return len(self.rounds)

    def beside(self, f):
        got = []
        thread = threading.Thread(target=lambda: got.append(f()), daemon=True)
        thread.start()
        return lambda: (thread.join(10), got[0])[1]

    def test_who_wants_the_answer_waits_for_the_question_under_way_and_not_longer_than_they_like(self):
        self.source.look()
        self.assertIsNone(self.source.wait(0.01).value)
        both = [self.beside(self.source.wait) for _ in range(2)]
        self.ends.release()
        self.assertEqual([end().value for end in both], [1, 1])
        self.assertEqual(self.source.wait().value, 1, "none is under way")

    def test_a_question_that_began_before_does_not_do_for_who_wants_a_new_one_and_all_who_do_share_the_next(self):
        self.source.look()
        self.begins.acquire(timeout=10)
        both = [self.beside(self.source.anew) for _ in range(2)]
        while len(self.source._lock._waiters) < 2:
            pass
        self.ends.release()
        self.begins.acquire(timeout=10)
        self.ends.release()
        self.assertEqual([end().value for end in both], [2, 2])
        self.assertEqual(len(self.rounds), 2)

    def test_nobody_waits_for_a_source_that_was_stopped_and_it_asks_no_more(self):
        self.source.look()
        waits = [self.beside(self.source.wait), self.beside(self.source.anew)]
        self.begins.acquire(timeout=10)
        self.source.stop()
        for end in waits:
            end()
        self.source.anew()
        self.source.sooner()
        self.source.look()
        self.assertEqual(len(self.rounds), 1)

    def test_a_line_takes_one_after_the_other_in_the_order_they_came_and_one_that_fails_does_not_hold_up_the_next(self):
        line, done, first = Line(), [], threading.Event()

        def fails():
            first.wait(10)
            raise ValueError("no")

        def come(f):
            before = line._given
            threading.Thread(target=lambda: self.quietly(line, f), daemon=True).start()
            while line._given == before:
                pass
        come(fails)
        for k in range(5):
            come(lambda k=k: done.append(k))
        self.assertEqual(done, [])
        first.set()
        self.assertEqual((line.run(lambda: "last"), done), ("last", [0, 1, 2, 3, 4]))

    def quietly(self, line, f):
        try:
            line.run(f)
        except ValueError:
            pass
