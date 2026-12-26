"""How the rounds of the export follow each other. What a round writes, and that the page keeps the last good data, is in test/export-server.test.js."""
import os
import threading

from server.exporter import Exporter
from server.for_tests import InFolder, nobody_reads, put
from server.programs import Held


class ExporterTest(InFolder):
    def test_a_round_that_began_before_the_click_does_not_answer_it_and_clicks_at_the_same_moment_share_the_next_one(self):
        root, log, held, written = self.temp(), [], Held(), []
        rounds_in = os.path.join(root, "rounds")
        # It notes its start, and ends when the test lets that round end, or after ten seconds
        python = self.program(f'echo x >> "{rounds_in}"\nn=$(wc -l < "{rounds_in}" | tr -d " ")\ni=0; while [ ! -e "{root}/end$n" ] && [ $i -lt 500 ]; do sleep 0.02; i=$((i+1)); done')

        def rounds():
            return os.path.exists(rounds_in) and os.path.getsize(rounds_in) // 2

        exporter = Exporter(root, os.path.join(root, "live.json"), 3600, [], dict(os.environ), held, python=python, log=log.append, written=lambda: written.append(1))
        self.addCleanup(lambda: (exporter.stop(), held.end()))
        exporter.start()
        self.until(lambda: rounds() == 1, "the first round")
        ended, begun = [], threading.Barrier(3)
        for name in ("one", "two"):
            threading.Thread(target=lambda name=name: (begun.wait(), exporter.anew(), ended.append(name)), daemon=True).start()
        begun.wait()
        put(os.path.join(root, "end1"), "")
        self.until(lambda: rounds() == 2, "the round after the clicks")
        self.assertEqual((ended, len(written)), ([], 1))
        put(os.path.join(root, "end2"), "")
        self.until(lambda: len(ended) == 2, "both clicks")
        self.assertEqual((rounds(), len(written), log), (2, 2, []))

    def test_the_terminal_hears_that_it_failed_and_that_it_works_again_once_each_and_nothing_that_the_home_holds(self):
        fails, log, held = put(os.path.join(self.temp(), "fails"), ""), [], Held()
        exporter = Exporter("/h", "/o", 0.01, [], dict(os.environ), held, python=self.program(f'[ -e "{fails}" ] && echo "KeyError: a word of the home" >&2 && exit 1\nexit 0'), log=log.append)
        self.addCleanup(lambda: (exporter.stop(), held.end()))
        exporter.start()
        self.until(lambda: exporter.status()["error"])
        self.assertEqual((exporter.status()["error"], exporter.status()["lastOkAt"]), ("KeyError: a word of the home", None))
        self.assertIsNotNone(exporter.status()["failedAt"])
        os.remove(fails)
        self.until(lambda: not exporter.status()["error"])
        self.assertIsNone(exporter.status()["failedAt"])
        self.assertEqual(len(log), 2)
        self.assertNotIn("word of the home", " ".join(log))
        self.assertRegex(log[0], r"This says why: \S+ -B \S+/tools/export_live\.py /h /o --desk$")

    def test_the_page_hears_the_same_when_nobody_reads_the_terminal_any_more(self):
        fails, held = put(os.path.join(self.temp(), "fails"), ""), Held()
        exporter = Exporter("/h", "/o", 0.01, [], dict(os.environ), held, python=self.program(f'[ -e "{fails}" ] && echo "KeyError: why" >&2 && exit 1\nexit 0'))
        with nobody_reads():
            exporter.start()
            try:
                self.until(lambda: exporter.status()["error"])
                self.assertEqual(exporter.status()["error"], "KeyError: why")
                self.assertIsNotNone(exporter.status()["failedAt"])
                os.remove(fails)
                self.until(lambda: exporter.status()["lastOkAt"], "a good round")
                self.assertEqual((exporter.status()["error"], exporter.status()["failedAt"]), (None, None))
            finally:
                exporter.stop()
                held.end()
