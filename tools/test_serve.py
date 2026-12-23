"""Tests for tools/serve.py. handle() touches no socket, so the tests call it directly.
Run from the repo root: python3 -B -m unittest discover -s tools -p "test_*.py"   (`npm test` runs it too)"""
import importlib.util
import json
import os
import sys
import tempfile
import unittest
from pathlib import Path

SCRIPT = Path(__file__).resolve().parent / "serve.py"
sys.dont_write_bytecode = True
spec = importlib.util.spec_from_file_location("serve", SCRIPT)
serve = importlib.util.module_from_spec(spec)
spec.loader.exec_module(serve)

PASS = "correct-horse-battery"
ADDR = "10.0.0.1"


def cookie_of(headers):
    sc = headers["Set-Cookie"]
    return sc.split(";", 1)[0]


class ServeTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        t = Path(self.tmp.name)
        self.root = t / "repo"
        (self.root / "src" / "styles").mkdir(parents=True)
        (self.root / "data").mkdir()
        (self.root / "index.html").write_text("<html>INDEX</html>")
        (self.root / "src" / "main.js").write_text("MAIN")
        (self.root / "src" / "styles" / "app.css").write_text("CSS")
        (self.root / "src" / "notes.txt").write_text("no")
        (self.root / "data" / "other.json").write_text("{}")
        (t / "secret.txt").write_text("SECRET")
        os.symlink(t / "secret.txt", self.root / "src" / "leak.js")
        os.symlink(t, self.root / "src" / "linkdir")
        self.live = t / "live.json"
        self.live.write_text('{"generated_at": "x"}')
        self.state = serve.State(PASS.encode(), serve.build_whitelist(self.root, self.live), self.live)
        self.now = 1000.0

    def tearDown(self):
        self.tmp.cleanup()

    def req(self, method, path, cookie=None, body=b"", addr=ADDR, key=None, host="console:8080"):
        """As the page asks: with the key of the last login, unless another is given."""
        headers = {"Cookie": cookie, "X-SIA-Key": self.key if key is None else key} if cookie else {}
        headers["Host"] = host
        return serve.handle(self.state, method, path, headers, body, addr, self.now)

    def login(self, passcode=PASS, addr=ADDR, **more):
        return self.req("POST", "/login", body=f"passcode={passcode}".encode(), addr=addr, **more)

    def authed(self):
        status, headers, _ = self.login()
        self.assertEqual(status, 303)
        self.key = headers["Location"].removeprefix("/#key=")
        return cookie_of(headers)

    def test_lock_survives_full_fail_table(self):
        for _ in range(serve.MAX_FAILS):
            self.login("wrong-passcode-x")
        self.assertEqual(self.login()[0], 429)
        # many other addresses fail once each, filling the table
        for i in range(serve.MAX_FAIL_ENTRIES + 500):
            self.login("wrong-passcode-x", addr=f"2001:db8::{i:x}")
        self.assertEqual(self.login()[0], 429)  # still locked, even with the right passcode
        self.assertLessEqual(len(self.state.fails), serve.MAX_FAIL_ENTRIES + 1)

    def test_all_locked_table_has_hard_cap(self):
        n = serve.MAX_FAIL_ENTRIES
        for i in range(n):  # n locked entries
            self.state.fails[f"2001:db8::{i:x}"] = [0, self.now + serve.LOCK_SECONDS, self.now]
        for i in range(n, n + 300):  # more new addresses, each failing MAX_FAILS times
            for _ in range(serve.MAX_FAILS):
                s = self.login("wrong-passcode-x", addr=f"2001:db8::{i:x}")[0]
            self.assertEqual(s, 429)
        self.assertEqual(len(self.state.fails), n)
        self.assertEqual(self.login()[0], 429)  # new address refused even with the right passcode; table unchanged
        self.assertEqual(len(self.state.fails), n)
        self.assertEqual(self.state.tokens, {})
        self.now += serve.LOCK_SECONDS + 1  # recovers after the locks expire
        self.assertEqual(self.login()[0], 303)

    def test_unlocked_entries_evicted_before_rejecting(self):
        n = serve.MAX_FAIL_ENTRIES
        for i in range(n):
            self.state.fails[f"a{i}"] = [1, 0, self.now]
        self.login("wrong-passcode-x", addr="new")
        self.assertEqual(len(self.state.fails), n)
        self.assertIn("new", self.state.fails)
        self.assertNotIn("a0", self.state.fails)

    def test_stale_fail_counts_expire(self):
        self.login("wrong-passcode-x")
        self.now += serve.LOCK_SECONDS + 1
        self.login("wrong-passcode-x", addr="10.0.0.2")
        self.assertNotIn(ADDR, self.state.fails)

    # --- not logged in ---
    def test_unauthenticated_sees_only_login_page(self):
        s, _, body = self.req("GET", "/")
        self.assertEqual(s, 200)
        self.assertIn("passcode".encode(), body)
        self.assertNotIn(b"INDEX", body)
        for p in ["/src/main.js", "/src/styles/app.css", "/data/live.json", "/nope", "/data/other.json"]:
            s, _, body = self.req("GET", p)
            self.assertEqual(s, 401, p)
            self.assertNotIn(b"MAIN", body)
        s, _, body = self.req("HEAD", "/data/live.json")
        self.assertEqual(s, 401)

    # --- logged in ---
    def test_authenticated_whitelist(self):
        c = self.authed()
        for p, want in [("/", b"INDEX"), ("/index.html", b"INDEX"), ("/src/main.js", b"MAIN"),
                        ("/src/styles/app.css", b"CSS"), ("/data/live.json", b"generated_at"), ("/src/main.js?t=123", b"MAIN")]:
            s, h, body = self.req("GET", p, c)
            self.assertEqual(s, 200, p)
            self.assertIn(want, body)
            self.assertEqual(h["Cache-Control"], "no-store")
        s, _, _ = self.req("HEAD", "/", c)
        self.assertEqual(s, 200)

    def test_live_json_missing_is_503(self):
        c = self.authed()
        self.live.unlink()
        self.assertEqual(self.req("GET", "/data/live.json", c)[0], 503)

    def test_paths_that_escape_or_are_not_listed(self):
        c = self.authed()
        bad = ["/../secret.txt", "/src/../../secret.txt", "/src/%2e%2e/%2e%2e/secret.txt", "/%2e%2e/secret.txt",
               "/src/..%2fsecret.txt", "/src%2fmain.js", "/src/main.js%00", "/src/main.js/", "//src/main.js",
               "/src\\main.js", "/src/leak.js", "/src/linkdir/secret.txt", "/src/linkdir", "/src", "/src/", "/src/styles",
               "/src/notes.txt", "/data/", "/data", "/data/other.json", "/design/live-example.json", "/.git/config",
               "/INDEX.HTML", "/Src/main.js", "/index.html/", "", "*", "http://evil/", "/data/live.json/../other.json"]
        for p in bad:
            s, _, body = self.req("GET", p, c)
            self.assertEqual(s, 404, repr(p))
            self.assertNotIn(b"SECRET", body)
            self.assertNotIn(b"MAIN", body)

    def test_symlink_swapped_in_after_start_is_not_served(self):
        c = self.authed()
        main = self.root / "src" / "main.js"
        main.unlink()
        os.symlink(self.root.parent / "secret.txt", main)
        s, _, body = self.req("GET", "/src/main.js", c)
        self.assertEqual(s, 404)
        self.assertNotIn(b"SECRET", body)

    def test_whitelist_contents(self):
        keys = set(self.state.files)
        self.assertEqual(keys, {"/", "/index.html", "/src/main.js", "/src/styles/app.css", "/data/live.json"})

    # --- methods ---
    def test_write_methods_are_405(self):
        c = self.authed()
        for m in ["POST", "PUT", "DELETE", "PATCH", "OPTIONS", "TRACE", "CONNECT", "FOO"]:
            for cookie in (None, c):
                for p in ["/", "/src/main.js", "/data/live.json", "/login2"]:
                    s, h, _ = self.req(m, p, cookie)
                    self.assertEqual(s, 405, (m, p))
                    self.assertEqual(h["Allow"], "GET, HEAD")
        # any POST other than the login POST, including near variants
        self.assertEqual(self.req("POST", "/login/", body=b"passcode=" + PASS.encode())[0], 405)

    # --- passcode ---
    def test_wrong_passcode_gets_no_cookie(self):
        for i, p in enumerate(["", "x", PASS + "x", PASS[:-1], PASS.upper()]):
            s, h, _ = self.login(p, addr=f"10.1.0.{i}")
            self.assertEqual(s, 401)
            self.assertNotIn("Set-Cookie", h)
        self.assertEqual(self.req("POST", "/login", body=b"", addr="10.2.0.1")[0], 401)
        self.assertEqual(self.req("POST", "/login", body=b"\xff\xfe", addr="10.2.0.2")[0], 401)

    def test_cookie_attributes(self):
        _, h, _ = self.login()
        sc = h["Set-Cookie"]
        self.assertIn("HttpOnly", sc)
        self.assertIn("SameSite=Strict", sc)
        tok = sc.split(";", 1)[0].split("=", 1)[1]
        self.assertRegex(h["Location"], r"^/#key=[0-9a-f]{64}$")
        self.assertNotIn(tok, h["Location"])
        self.assertGreaterEqual(len(tok), 32)
        self.assertNotEqual(tok, cookie_of(self.login()[1]).split("=", 1)[1])

    def test_lockout_and_unlock(self):
        for i in range(4):
            self.assertEqual(self.login("wrong")[0], 401)
        s, h, _ = self.login("wrong")  # 5th try
        self.assertEqual(s, 429)
        self.assertIn("Retry-After", h)
        # while locked: right passcode refused too; other addresses unaffected
        self.now += 30
        s, h, _ = self.login(PASS)
        self.assertEqual(s, 429)
        self.assertNotIn("Set-Cookie", h)
        self.assertEqual(self.login(PASS, addr="10.0.0.2")[0], 303)
        # after a minute: unlocked, count starts over
        self.now += 31
        self.assertEqual(self.login("wrong")[0], 401)
        self.assertEqual(self.login(PASS)[0], 303)

    def test_success_resets_fail_count(self):
        for _ in range(4):
            self.login("wrong")
        self.assertEqual(self.login(PASS)[0], 303)
        for _ in range(4):
            self.assertEqual(self.login("wrong")[0], 401)

    def test_oversized_login_body(self):
        self.assertEqual(self.req("POST", "/login", body=b"passcode=" + b"a" * 5000)[0], 413)

    # --- tokens ---
    def test_forged_tokens_rejected(self):
        c = self.authed()
        name, real = c.split("=", 1)
        forged = [f"{name}=", f"{name}=abc", f"{name}={real}x", f"{name}={real[:-1]}",
                  f"{name}={real[:-1]}{'A' if real[-1] != 'A' else 'B'}", f"other={real}", f"{real}",
                  f"{name}={real.upper()}" if real.upper() != real else "x=y", f"{name}=é"]
        for f in forged:
            s, _, body = self.req("GET", "/data/live.json", f)
            self.assertEqual(s, 401, f)
        self.assertEqual(self.req("GET", "/data/live.json", c)[0], 200)

    def test_the_cookie_alone_opens_no_data(self):
        """The browser sends it to every program that listens on this host, an agent's too. The key it sends to nobody."""
        other = self.authed(), self.key
        mine = self.authed(), self.key
        for cookie, key in ((mine[0], ""), (mine[0], "x"), (mine[0], other[1]), (other[0], mine[1]), (mine[0], mine[0].split("=")[1]),
                            (None, None)):
            s, h, body = self.req("GET", "/data/live.json", cookie, key=key)
            self.assertEqual(s, 401)
            self.assertNotIn(b"generated_at", body)
            self.assertNotIn("Set-Cookie", h, "the login of another tab stays")
            self.assertTrue(json.loads(body)["login"], "the page then leads to the passcode")
            self.assertEqual(self.req("GET", "/nope", cookie, key=key)[0], 401, "not even whether a file is there")
        self.assertEqual(self.req("GET", "/data/live.json", mine[0], key=mine[1])[0], 200)

    def test_the_way_back_to_the_passcode_gives_no_key_away(self):
        """With the cookie alone the page opens, locked, and its link leads to the passcode. Neither answer holds the key."""
        cookie = self.authed()
        for path, want in (("/", b"INDEX"), ("/index.html", b"INDEX"), ("/login", b'name="passcode"')):
            for given in (cookie, None):
                s, h, body = self.req("GET", path, given, key="")
                self.assertEqual(s, 200)
                self.assertIn(want if given else b'name="passcode"', body)
                self.assertNotIn(self.key, body.decode() + str(h))
                self.assertNotIn("Set-Cookie", h)
        self.now += serve.TOKEN_TTL + 1
        self.assertIn(b'name="passcode"', self.req("GET", "/", cookie)[2])

    def test_two_pages_on_one_host_have_a_cookie_each(self):
        """A browser sends both cookies to both, whatever the port."""
        first, second = self.state, serve.State(PASS.encode(), self.state.files, self.live)
        jar, keys = {}, {}
        for state, host in ((first, "console:8080"), (second, "console:8081")):
            self.state = state
            _, h, _ = self.login(host=host)
            name, value = cookie_of(h).split("=", 1)
            jar[name], keys[host] = value, h["Location"].removeprefix("/#key=")
        both = "; ".join(f"{k}={v}" for k, v in jar.items())
        for state, host in ((first, "console:8080"), (second, "console:8081")):
            self.state = state
            self.assertEqual(self.req("GET", "/data/live.json", both, key=keys[host], host=host)[0], 200, host)
        self.assertEqual(len(jar), 2)

    def test_the_cookie_is_named_after_the_port_alone(self):
        for host, name in (("a:80", "sia_console_80"), ("[::1]:8080", "sia_console_8080"), ("console", "sia_console"), ("", "sia_console"),
                           ("a:1; x=y", "sia_console"), ("a:x1", "sia_console")):
            self.assertEqual(serve.cookie_name({"host": host}), name)

    def test_token_expires_and_restart_invalidates(self):
        c = self.authed()
        self.now += serve.TOKEN_TTL + 1
        self.assertEqual(self.req("GET", "/data/live.json", c)[0], 401)
        # restart = new State: old tokens are void
        c2 = self.authed()
        self.state = serve.State(PASS.encode(), self.state.files, self.live)
        self.assertEqual(self.req("GET", "/data/live.json", c2)[0], 401)

    def test_token_count_is_capped(self):
        for _ in range(serve.MAX_TOKENS + 10):
            self.login()
        self.assertLessEqual(len(self.state.tokens), serve.MAX_TOKENS)

    # --- startup checks ---
    def test_passcode_file_checks(self):
        t = Path(self.tmp.name)
        f = t / "pass"
        f.write_text(PASS + "\n")
        os.chmod(f, 0o600)
        self.assertEqual(serve.read_passcode(f), PASS.encode())
        for mode in (0o644, 0o640, 0o400, 0o700, 0o660):
            os.chmod(f, mode)
            with self.assertRaises(ValueError, msg=oct(mode)):
                serve.read_passcode(f)
        os.chmod(f, 0o600)
        f.write_text("short-pass\n")  # 10 characters
        with self.assertRaises(ValueError):
            serve.read_passcode(f)
        f.write_text("exactly12chr")
        self.assertEqual(serve.read_passcode(f), b"exactly12chr")
        with self.assertRaises(ValueError):
            serve.read_passcode(t / "missing")

    def test_main_refuses_to_start_on_bad_passcode_file(self):
        f = Path(self.tmp.name) / "pass"
        f.write_text(PASS)
        os.chmod(f, 0o644)
        self.assertEqual(serve.main(["serve.py", self.tmp.name, "--port", "0", "--passcode-file", str(f)]), 2)

    # --- logging ---
    def test_log_does_not_contain_passcode_or_cookie(self):
        import io
        from contextlib import redirect_stderr
        buf = io.StringIO()
        handler_cls = serve.make_handler(self.state)
        h = handler_cls.__new__(handler_cls)
        h.path, h.command, h.client_address = "/login?passcode=" + PASS, "POST", (ADDR, 1)
        h.headers = {"Cookie": "sia_console=SECRETTOKEN"}
        with redirect_stderr(buf):
            h.log_request(401)
            h.log_message("%s", "Cookie: SECRETTOKEN " + PASS)
        self.assertNotIn(PASS, buf.getvalue())
        self.assertNotIn("SECRETTOKEN", buf.getvalue())
        self.assertIn("401", buf.getvalue())


if __name__ == "__main__":
    unittest.main()
