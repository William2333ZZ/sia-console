"""Who may ask, the key, the port, and how an answer goes out, without anything of SIA."""
import contextlib
import http.client
import io
import json
import socket
import threading
import unittest

from server.for_tests import nobody_reads
from server.source import in_background
from server.web import BODY_MAX, Answer, NoPort, is_own, listen, same_key, say


class RulesTest(unittest.TestCase):
    def test_only_this_computers_own_page_may_ask(self):
        own, origin = "127.0.0.1:4823", "http://127.0.0.1:4823"
        for method, host, came_from, may in [("GET", own, None, True), ("HEAD", own, None, True), ("GET", own, origin, True), ("POST", own, origin, True), ("POST", own, None, False), ("DELETE", own, None, False), ("GET", "localhost:4823", None, False),
                                             ("GET", None, None, False), ("GET", "evil.com", None, False), ("GET", "127.0.0.1:80", None, False), ("GET", own, "http://evil.com", False), ("POST", own, "http://localhost:4823", False), ("POST", own, "null", False), ("GET", own, "", False)]:
            self.assertEqual(is_own(method, host, came_from, 4823), may, (method, host, came_from))

    def test_only_the_whole_key_is_the_key(self):
        self.assertTrue(same_key("abc-1", "abc-1"))
        for other in (None, "", "abc-", "abc-12", "\u00e9bc-1", "\udce9bc-1"):
            self.assertFalse(same_key(other, "abc-1"), repr(other))


class ServerTest(unittest.TestCase):
    def start(self, answer):
        self.asked = []
        self.server = listen(lambda asked: (self.asked.append(asked), answer(asked))[1], None, [])
        self.addCleanup(self.server.server_close)
        self.addCleanup(self.server.shutdown)
        in_background(self.server.serve_forever)
        self.port = self.server.server_address[1]
        connection = http.client.HTTPConnection("127.0.0.1", self.port, timeout=10)
        self.addCleanup(connection.close)
        return connection

    def ask(self, connection, method, path, body=None, headers={}):
        connection.request(method, path, body, headers)
        got = connection.getresponse()
        return got.status, got.read(), got.headers

    def test_one_connection_has_many_requests_and_each_answer_is_whole(self):
        connection = self.start(lambda asked: say(200, [asked.method, asked.path, asked.headers.get("x-a"), len(asked.body)]))
        for method, path, body, said in [("GET", "/a?b=1", None, ["GET", "/a", "1", 0]), ("POST", "/b", "é" * 100, ["POST", "/b", "1", 200]), ("DELETE", "/c", None, ["DELETE", "/c", "1", 0])]:
            status, got, headers = self.ask(connection, method, path, body and body.encode(), {"X-A": "1"})
            self.assertEqual((status, json.loads(got), headers["X-Content-Type-Options"], headers["Cache-Control"]), (200, said, "nosniff", "no-store"))
        status, got, headers = self.ask(connection, "HEAD", "/d")
        self.assertEqual((status, got, int(headers["Content-Length"]) > 0), (200, b"", True))
        self.assertEqual(len(self.asked), 4)

    def test_a_body_that_is_too_long_is_no_body_and_the_connection_goes_on(self):
        connection = self.start(lambda asked: say(400 if asked.body is None else 200, {}))
        self.assertEqual([self.ask(connection, "POST", "/", b"x" * size)[0] for size in (BODY_MAX, BODY_MAX + 1, 1)], [200, 400, 200])
        for given in ({"Content-Length": "x"}, {"Content-Length": "-1"}, {"Transfer-Encoding": "chunked"}, {"Content-Length": str(10**12)}):
            with socket.create_connection(("127.0.0.1", self.port), timeout=10) as c:
                c.sendall(b"POST / HTTP/1.1\r\n" + b"".join(f"{k}: {v}\r\n".encode() for k, v in given.items()) + b"\r\n")
                self.assertIn(b" 400 ", c.makefile("rb").readline(), given)

    def test_an_answer_in_pieces_comes_piece_by_piece(self):
        go_on = threading.Event()

        def pieces():
            yield b"one\n"
            go_on.wait(10)
            yield b"two\n"

        connection = self.start(lambda asked: Answer(200, pieces()))
        connection.request("GET", "/")
        got = connection.getresponse()
        self.assertEqual(got.readline(), b"one\n", "it is there before the next one is made")
        go_on.set()
        self.assertEqual(got.read(), b"two\n")
        self.assertEqual(self.ask(connection, "GET", "/")[1], b"one\ntwo\n")

    def test_it_knows_when_who_asked_is_not_there_any_more(self):
        seen, ended = [], threading.Event()

        def answer(asked):
            seen.append(asked.gone())
            while not asked.gone() and not ended.wait(0.01):
                pass
            seen.append(asked.gone())
            ended.set()
            return say(200, {})

        connection = self.start(answer)
        connection.request("GET", "/")
        while not seen:
            pass
        connection.close()
        self.assertTrue(ended.wait(10))
        self.assertEqual(seen, [False, True])

    def test_what_is_no_request_gets_an_answer_and_a_fault_says_nothing_of_what_it_was_about(self):
        def answer(asked):
            raise ValueError("a word of the home")

        connection = self.start(answer)
        with contextlib.redirect_stderr(io.StringIO()) as said:
            status, got, _ = self.ask(connection, "GET", "/")
        self.assertEqual((status, json.loads(got)), (500, {"error": "Server error."}))
        self.assertIn("ValueError in the page's server", said.getvalue())
        self.assertNotIn("word of the home", said.getvalue())
        with nobody_reads():
            self.assertEqual(self.ask(connection, "GET", "/")[0], 500, "it gets the answer also when nobody reads the terminal any more")
        with socket.create_connection(("127.0.0.1", self.port), timeout=10) as c:
            c.sendall(b"nonsense\r\n\r\n")
            self.assertTrue(c.recv(1 << 16))


class PortTest(unittest.TestCase):
    def test_a_port_that_somebody_has_is_not_taken_and_of_a_range_it_takes_the_first_that_is_free(self):
        with socket.socket() as taken:
            taken.bind(("0.0.0.0", 0))  # as a program that listens on every address
            taken.listen()
            port = taken.getsockname()[1]
            with self.assertRaisesRegex(NoPort, f"^Port {port} is already in use\\. Leave out --port, and the page gets a free one\\.$"):
                listen(None, port, [])
            for ports, may in [([port], range(49152, 65536)), ([], range(49152, 65536))]:
                server = listen(None, None, ports)
                self.addCleanup(server.server_close)
                self.assertIn(server.server_address[1], may)
                self.assertEqual(server.server_address[0], "127.0.0.1")
            free = server.server_address[1]
            server.server_close()
            again = listen(None, None, [port, free])
            self.addCleanup(again.server_close)
            self.assertEqual(again.server_address[1], free)
