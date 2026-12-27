"""JSON as the page reads it, and what a program's answer has to look like."""
import unittest

from server.shape import as_json, digest_of, fits, list_of, Maybe, number, one_of, read_json, seconds_of, text, texts


class Shape(unittest.TestCase):
    def test_a_digest_is_the_one_that_the_server_gave_while_it_was_another_program_so_what_a_tab_kept_by_it_still_counts(self):
        shown = ["a\"é\u2028\ud800\n\u0007", {"b": None, "c": [1, True]}]
        self.assertEqual(digest_of(shown), "2ff82ca081af4cbc7148e99815e5f38ed899d605841853c4524677265f05ff9b")
        self.assertEqual(digest_of("/home/me/sia-home é")[:12], "98de996d50a6")

    def test_what_no_page_can_read_is_never_taken_for_json_nor_written_as_it(self):
        for bad in ("NaN", '{"a": Infinity}', "", "{", "nul"):
            with self.assertRaises(ValueError):
                read_json(bad)
        self.assertEqual(read_json('[1e999, -1e999, 1e3, 0.5]'), [None, None, 1000, 0.5], "JSON has such a number, and nobody knows which it is")
        with self.assertRaises(ValueError):
            as_json(float("nan"))
        self.assertEqual(as_json({"a": "é\ud800"}), b'{"a":"\xc3\xa9\\ud800"}')

    def test_an_answer_has_all_that_is_named_and_each_is_what_it_has_to_be_and_it_may_have_more(self):
        shape = {"n": number, "how": one_of("in", "out", None), "of": texts, "each": list_of({"t": text}), "left": Maybe(text)}
        good = {"n": 0, "how": "in", "of": ["a"], "each": [{"t": ""}], "more": 1}
        self.assertTrue(fits(good, shape))
        self.assertTrue(fits({**good, "how": None, "left": "x"}, shape))
        for change in ({"n": True}, {"n": -1}, {"n": 1.5}, {"n": 2**53}, {"n": None}, {"how": "up"}, {"how": ["in"]}, {"of": "a"}, {"of": [1]}, {"each": [{}]}, {"each": [None]}, {"each": {}}, {"left": None}):
            self.assertFalse(fits({**good, **change}, shape), change)
        for v in (None, [], "x", {k: v for k, v in good.items() if k != "n"}):
            self.assertFalse(fits(v, shape))
        self.assertFalse(one_of(True, False)(1), "1 is no yes")

    def test_a_time_is_read_from_the_texts_that_sia_and_github_write_and_anything_else_is_none(self):
        self.assertEqual([seconds_of(t) for t in ("2026-12-11T08:00:00Z", "2026-12-11T16:00:00+08:00", "2026-12-11T16:00+08:00", "2026-12-11T08:00:00.5Z", "2026-12-11T08:00:00.123456789Z")], [1796976000, 1796976000, 1796976000, 1796976000.5, 1796976000.123456])
        for v in (None, 5, "", "soon", "2026-13-11T08:00:00Z", "2026-12-11T08:00:00Z\n", ["2026"]):
            self.assertIsNone(seconds_of(v), v)
