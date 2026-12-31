"""How the server runs a program: what it hears of it, and how it ends one."""
import os
import sys
import threading
import time
import unittest

from server.for_tests import InFolder, put
from server.programs import Held, Program, child_env, has_program, last_line, run

ENV = {"PATH": "/usr/bin:/bin"}


def python(code, **how):
    return Program([sys.executable, "-I", "-c", code], env=ENV, **how)


class Programs(InFolder):
    def test_what_it_printed_comes_whole_with_the_code_that_it_ended_with(self):
        got = python("import sys; sys.stdout.write('é' * 200_000); sys.stderr.write('why\\n'); sys.exit(3)").read(20)
        self.assertEqual((got.code, len(got.out), got.err, got.late, got.long), (3, 200_000, "why\n", False, False))

    def test_an_argument_reaches_it_as_it_is_and_no_shell_reads_it(self):
        said = "$(id) `id`; rm -rf ~ | \"x\" 'y'\n* é"
        self.assertEqual(run([sys.executable, "-I", "-c", "import sys; sys.stdout.write(sys.argv[1])", said], env=ENV, seconds=20).out, said)

    def test_what_no_argument_can_hold_is_a_sign_of_its_own_and_a_path_that_is_no_text_stays_the_path(self):
        def heard(said):
            return bytes.fromhex(run([sys.executable, "-I", "-c", "import os, sys; print(os.fsencode(sys.argv[1]).hex())", said], env=ENV, seconds=20).out)

        self.assertEqual(heard("é \ud83d and \0 😀"), "é \ufffd and \ufffd 😀".encode())
        self.assertEqual(heard("/home/jos\udce9"), b"/home/jos\xe9", "how Python writes a byte that is no UTF-8")

    def test_what_it_says_right_before_it_ends_is_heard_also_when_nobody_looks_just_then(self):
        program = python("import time; time.sleep(0.7); print('the answer')")
        poll = program._child.poll

        def slow():
            """A busy computer: between the look for output and the look whether it is over there is time enough for both."""
            time.sleep(1)
            return poll()

        program._child.poll = slow
        self.assertEqual(program.read(20).out, "the answer\n")

    def test_one_that_takes_too_long_or_prints_too_much_is_ended_also_when_it_does_not_want_to(self):
        started = time.monotonic()
        stubborn = "import signal, time; signal.signal(signal.SIGTERM, signal.SIG_IGN); print('begun', flush=True); time.sleep(60)"
        got = python(stubborn).read(1, grace=0.2)
        self.assertEqual((got.late, got.out, got.code), (True, "begun\n", -9))
        got = python("while True: print('x' * 1000)").read(20, most=100_000)
        self.assertEqual((got.long, got.late), (True, False))
        self.assertLess(time.monotonic() - started, 15)

    def test_what_it_is_given_comes_whole_and_one_that_reads_none_of_it_holds_nobody_up(self):
        said = "é" * 200_000
        self.assertEqual(run([sys.executable, "-I", "-c", "import sys; print(len(sys.stdin.buffer.read()))"], env=ENV, seconds=20, given=said.encode()).out, "400000\n")
        self.assertEqual([run(["/bin/echo", "x"], env=ENV, seconds=20, given=given).out for given in (said.encode(), b"")], ["x\n", "x\n"])
        self.assertEqual(run([sys.executable, "-I", "-c", "import sys; print(len(sys.stdin.read()))"], env=ENV, seconds=20).out, "0\n", "without anything given, it has nothing to wait for")

    def test_something_that_it_left_behind_with_its_output_open_does_not_hold_up_the_answer(self):
        started = time.monotonic()
        got = python("import subprocess, sys; p = subprocess.Popen([sys.executable, '-I', '-c', 'import time; time.sleep(8)']); print(p.pid, flush=True)").read(20)
        self.addCleanup(os.kill, int(got.out), 9)
        self.assertEqual((got.code, got.late), (0, False))
        self.assertLess(time.monotonic() - started, 6)

    def test_what_it_prints_is_heard_piece_by_piece_and_no_letter_is_cut_in_two(self):
        pieces = []
        python("import sys, time; o = sys.stdout.buffer; o.write(b'a\\xc3'); o.flush(); time.sleep(.3); o.write(b'\\xa9b'); o.flush()").read(20, heard=pieces.append)
        self.assertEqual("".join(pieces), "aéb")
        self.assertGreater(len(pieces), 1)

    def test_all_that_still_run_end_with_the_server_with_what_they_started_and_none_starts_after(self):
        held = Held()
        child = held.start([sys.executable, "-I", "-c", "import subprocess, sys, time; p = subprocess.Popen(['/bin/sleep', '60']); print(p.pid, flush=True); time.sleep(60)"], env=ENV, group=True)
        got, heard = [], threading.Event()
        reader = threading.Thread(target=lambda: got.append(child.read(30, heard=lambda _: heard.set())))
        reader.start()
        self.assertTrue(heard.wait(10))
        held.end()
        reader.join(10)
        self.assertEqual(got[0].code, -15)
        with self.assertRaises(ProcessLookupError):
            for _ in range(100):
                os.kill(int(got[0].out), 0)
                time.sleep(0.05)
        with self.assertRaises(OSError):
            held.start(["/bin/sleep", "0"], env=ENV)

    def test_what_needs_a_moment_to_end_what_it_started_itself_gets_it(self):
        held = Held()
        child = held.start([sys.executable, "-I", "-c", "import signal, sys, time; signal.signal(signal.SIGTERM, lambda *_: (time.sleep(2.5), print('ended'), sys.exit(0))); print('begun', flush=True); time.sleep(60)"], env=ENV)
        got, heard = [], threading.Event()
        reader = threading.Thread(target=lambda: got.append(child.read(30, heard=lambda _: heard.set())))
        reader.start()
        self.assertTrue(heard.wait(10))
        held.end()
        reader.join(10)
        self.assertEqual((got[0].code, got[0].out), (0, "begun\nended\n"))

    def test_a_program_is_there_when_a_folder_of_the_path_has_it_and_it_can_be_run(self):
        folder = self.temp()
        put(os.path.join(folder, "yes"), "", 0o755)
        put(os.path.join(folder, "no"), "", 0o644)
        os.makedirs(os.path.join(folder, "dir"))
        self.assertEqual([has_program(name, {"PATH": f":/nowhere:{folder}"}) for name in ("yes", "no", "dir", "none")], [True, False, False, False])
        self.assertFalse(has_program("yes", {}))

    def test_a_program_hears_of_the_login_the_language_and_the_proxy_and_of_nothing_else(self):
        env = {"HOME": "/h", "PATH": "/bin", "LC_ALL": "C", "GH_TOKEN": "t", "ANTHROPIC_BASE_URL": "x", "CLAUDE_SESSION": "y", "HTTPS_PROXY": "http://old:1"}
        self.assertEqual(child_env(env, None), {k: env[k] for k in ("HOME", "PATH", "LC_ALL", "GH_TOKEN", "HTTPS_PROXY")})
        self.assertEqual({k: v for k, v in child_env(env, "http://127.0.0.1:1").items() if "proxy" in k.lower()}, {**dict.fromkeys(("HTTPS_PROXY", "HTTP_PROXY", "https_proxy", "http_proxy"), "http://127.0.0.1:1"), "NO_PROXY": "127.0.0.1,localhost,::1", "no_proxy": "127.0.0.1,localhost,::1"})
        self.assertEqual([last_line(t) for t in ("a\n b \n\n", "", "\n")], ["b", "", ""])


class NoShellTest(unittest.TestCase):
    def test_only_one_module_starts_programs_and_it_has_no_shell(self):
        folder = os.path.dirname(os.path.abspath(__file__))
        for name in sorted(os.listdir(folder)):
            if name.endswith(".py") and not name.startswith("test_"):
                with open(os.path.join(folder, name), encoding="utf-8") as f:
                    code = f.read()
                self.assertNotRegex(code, r"shell\s*=|os\.(system|popen|exec|spawn|posix_spawn)|\bpty\b", name)
                self.assertEqual("subprocess" in code, name == "programs.py", name)
