"""When the page asks SIA for a newer one, and when it lets the person be. That the server does so, and what a tab makes of it, is in test/renew.test.js."""
import contextlib
import io
import unittest

from server.renew import AGAIN, READY, SAME, Acts, Renewal


class WhatThePersonDoes(unittest.TestCase):
    def test_a_rest_begins_when_the_last_of_it_is_over(self):
        now = [100]
        acts = Acts(lambda: now[0])
        now[0] = 130
        self.assertEqual(acts.rest(), 30)
        with acts:
            now[0] = 200
            self.assertEqual(acts.rest(), 0, "a request can last long")
            with acts:
                pass
            self.assertEqual(acts.rest(), 0, "the first one is not over")
        self.assertEqual(acts.rest(), 0)
        now[0] = 260
        self.assertEqual(acts.rest(), 60)

    def test_one_that_fails_is_over_too(self):
        now = [0]
        acts = Acts(lambda: now[0])
        with contextlib.suppress(ValueError), acts:
            raise ValueError
        now[0] = 5
        self.assertEqual(acts.rest(), 5)


class AsksSia(unittest.TestCase):
    def setUp(self):
        self.version, self.calm, self.says, self.asked = "k1", True, SAME, []
        self.renewal = Renewal(lambda: self.version, lambda: self.calm, lambda: self.asked.append(self.version) or self.says)

    def after(self, ticks):
        """For which version SIA was asked in that time."""
        self.asked.clear()
        for _ in range(ticks):
            self.renewal.tick()
        return self.asked

    def test_once_for_each_version_of_sia(self):
        self.assertEqual(self.after(3), ["k1"], "SIA can have been updated while this page started")
        self.version = "k2"
        self.assertEqual(self.after(3), ["k2"])
        self.version = "k1"
        self.assertEqual(self.after(3), ["k1"], "back to the one before")

    def test_only_while_nobody_is_at_anything(self):
        self.calm = False
        self.assertEqual(self.after(100), [])
        self.calm = True
        self.assertEqual(self.after(1), ["k1"])

    def test_at_the_next_look_when_the_newer_page_is_here_now(self):
        self.says = READY
        self.assertEqual(self.after(2), ["k1", "k1"])
        self.calm = False
        self.assertEqual(self.after(1), [], "the person began something while it came")

    def test_after_a_while_when_sia_could_not(self):
        for says in (1, 2, None):  # no network; a SIA that does not know the command; and none that runs
            with self.subTest(says):
                self.setUp()
                self.says = says
                self.assertEqual(self.after(AGAIN + 1), ["k1"])
                self.assertEqual(self.after(1), ["k1"])

    def test_not_while_no_sia_answers_for_the_home(self):
        self.version = None
        self.assertEqual(self.after(3), [])

    def test_a_fault_ends_no_later_look(self):
        def fault():
            raise OSError("the home is on a disk that is gone")
        self.renewal = Renewal(fault, lambda: True, lambda: SAME)
        with contextlib.redirect_stderr(io.StringIO()) as said:
            self.renewal.tick()
        self.assertIn("OSError", said.getvalue())
