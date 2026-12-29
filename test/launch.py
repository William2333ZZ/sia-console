"""Starts the page's server for a test, as `python3 server/main.py` does. The first argument is JSON: what only a test may say (see App). After that
each line on the standard input is JSON too, and gets one in return:
  { ask: { method, path, headers, body } }  a request without a connection, for a computer that refuses every one -> { status, headers, text }
  { ticks: n }                              so many seconds in which nobody came (server/unused.py)
  { rests: n }                              so many seconds in which nobody did anything, and then the server looks which SIA the home has (server/renew.py)
The server ends with the test: when nobody holds the standard input any more."""
import json
import os
import signal
import sys
import time

sys.dont_write_bytecode = True
sys.path[0] = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

from server.main import main
from server.source import in_background
from server.web import BODY_MAX, HEADERS, Asked


class Machine:
    """A computer of which only that is known which the test says, { what: answer } as in server/machine.py. What this one does is no matter of a test."""

    def __init__(self, says):
        self._says = says

    def __getattr__(self, what):
        return lambda *_: self._says.get(what)


rested = 0


def clock():
    return time.monotonic() + rested


def begun(app):
    def ask(given):
        body = given.get("body", "").encode()
        answer = app.answer(Asked(given["method"], given["path"].split("?")[0], {k.lower(): v for k, v in given["headers"].items()}, body if len(body) <= BODY_MAX else None))
        text = answer.body if isinstance(answer.body, bytes) else b"".join(answer.body)
        return {"status": answer.status, "headers": {k.lower(): v for k, v in {**HEADERS, **answer.headers}.items()}, "text": text.decode()}

    def listen():
        global rested
        for line in sys.stdin:
            given = json.loads(line)
            if "rests" in given:
                rested += given["rests"]
                said = {"looks": app.renewal is not None}
                if app.renewal:
                    app.renewal.tick()
            elif "ticks" in given:
                said = {"counts": app.unused is not None}
                for _ in range(given["ticks"] if app.unused else 0):
                    if app.unused.tick():
                        break
            else:
                said = ask(given["ask"])
            print(json.dumps(said), flush=True)
        os.kill(os.getpid(), signal.SIGTERM)

    in_background(listen)


only = json.loads(sys.argv[1])
main(sys.argv[2:], begun, **{**only, "machine": Machine(only.get("machine", {})), "clock": clock})
