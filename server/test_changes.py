"""What a finished Run changed: when SIA is asked for it, and what is kept of its answers. Over HTTP it is in test/changes-server.test.js."""
from server.changes import NOTHING, Changes
from server.for_tests import InFolder, SaysSia
from server.sia import SiaFailed

FILE = {"path": "src/app.py", "how": "changed", "plus": 1, "minus": 1, "diff": "@@ -1 +1 @@\n-a\n+b", "cut": False}
CHANGE = {"run": "a-0002", "order": "#2", "files": [FILE], "more": 0}


class ChangesTest(InFolder):
    def setUp(self):
        self.sia, self.changes = SaysSia(self.temp()), Changes()
        self.sia.says = CHANGE

    def read(self, run="a-0002"):
        return self.changes.read(self.sia, run)

    def test_it_keeps_the_changes_that_were_wanted_last_and_not_all_of_them(self):
        runs = [f"a-{100 + k}" for k in range(50)]
        for run in runs:
            self.read(run)
        self.read(runs[0])
        self.read("a-0999")
        self.assertEqual(len(self.sia.asked), 51)
        self.read(runs[0])
        self.assertEqual(len(self.sia.asked), 51, "it was wanted again, so another one went")
        self.read(runs[1])
        self.assertEqual(self.sia.asked[-1], f"changes {runs[1]} --json")

    def test_what_went_wrong_and_why_there_is_no_change_is_asked_again_when_a_person_looks_again(self):
        for says, why in [(SiaFailed("sia changes did not finish in 60 seconds", late=True), "sia changes did not finish in 60 seconds"), (SiaFailed("Broken.", code=1), "Broken")]:
            self.sia.says = says
            self.assertEqual(self.read(), {**NOTHING, "why": f"What changed could not be read: {why}."})
        self.sia.says = {**CHANGE, "files": [], "why": "Run 2 is not over yet."}
        self.assertEqual(self.read(), {"files": [], "more": 0, "why": "Run 2 is not over yet."})
        self.sia.says = CHANGE
        self.assertEqual(self.read()["files"], [FILE])
        self.assertEqual(len(self.sia.asked), 4)

    def test_a_kernel_that_does_not_know_the_command_is_asked_once_and_again_when_another_one_answers_for_the_home(self):
        self.sia.says = SiaFailed("invalid choice: 'changes'", code=2)
        for run in ("a-0002", "a-0003"):
            self.assertEqual(self.read(run), NOTHING)
        self.assertEqual(len(self.sia.asked), 1)
        self.sia.says = CHANGE
        self.sia.another_kernel()
        self.assertEqual(self.read()["files"], [FILE])

    def test_a_home_that_is_not_set_up_is_not_asked(self):
        self.assertEqual(self.changes.read(None, "a-0002"), NOTHING)

    def test_a_file_that_is_not_text_has_no_numbers_a_new_word_for_what_happened_stands_for_a_change_and_nothing_else_goes_to_the_page(self):
        self.sia.says = {**CHANGE, "files": [{**FILE, "plus": None, "minus": None, "diff": None, "mode": "x"}, {**FILE, "how": "renamed"}]}
        self.assertEqual(self.read()["files"], [{**FILE, "plus": None, "minus": None, "diff": None}, FILE])

    def test_an_answer_with_a_part_that_is_not_as_it_should_be_is_not_shown(self):
        bad = [{"path": 1}, {"plus": "1"}, {"minus": -1}, {"plus": True}, {"diff": 3}, {"cut": None}, {"how": None}]
        for said in ["{}", "[]", "null", "1 file changed", "[" * 100_000, {**CHANGE, "files": None}, {**CHANGE, "more": "3"}, {**CHANGE, "why": 3}, *({**CHANGE, "files": [{**FILE, **b}]} for b in bad)]:
            self.sia.says = said
            self.assertEqual(self.read()["files"], None, str(said)[:200])
