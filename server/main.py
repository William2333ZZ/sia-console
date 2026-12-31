#!/usr/bin/env python3
"""The page of SIA, on this computer only: it listens on 127.0.0.1, and answers this computer's own page, opened with the link it prints.
Python 3.10 and its standard library are all it needs.

Start: python3 server/main.py --home <SIA home>      (options.py has the options)"""
import sys

sys.dont_write_bytecode = True  # `sia open` compares this folder with what it downloaded
if sys.version_info < (3, 10):
    sys.exit("Not started: the page needs Python 3.10 or newer, and this is %d.%d." % sys.version_info[:2])

import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path[0] = ROOT  # and not this folder: a module here must not stand in for one of Python's own

import signal
import socket

from server.app import App
from server.options import start_options
from server.settings import NotStarted
from server.source import in_background
from server.terminal import tell
from server.web import HOST, NoPort, listen

UNUSED = b"\0"  # and no signal has this number


def begin(app, port, ports):
    """Listens, and gives the link."""
    server = listen(app.answer, port, ports)
    app.port = server.server_address[1]
    in_background(server.serve_forever)
    app.start()
    return f"http://{HOST}:{app.port}/#key={app.key}"


def main(argv, begun=lambda app: None, **only_in_tests):
    # Why the server ends: UNUSED, or the number of a signal. The system itself writes that one here. A signal that has to wake this thread by
    # Python's own means is lost when it comes just before the thread goes to sleep
    why, says_why = socket.socketpair()
    says_why.setblocking(False)
    signal.set_wakeup_fd(says_why.fileno())
    for which in (signal.SIGINT, signal.SIGTERM):
        signal.signal(which, lambda *_: None)
    try:
        options = start_options(argv, env=os.environ, cwd=os.getcwd(), user_home=os.path.expanduser("~"))
        app = App(options, env=dict(os.environ), key=sys.stdin.readline().strip() if options["keepKey"] else "", ends=lambda: says_why.send(UNUSED), **{"beside": os.path.join(os.path.dirname(ROOT), "sia"), **only_in_tests})
        link = begin(app, options["port"], options["ports"])
    except (NotStarted, NoPort, OSError) as e:
        sys.exit(f"Not started: {e}")
    lines = [f"SIA console: {link}", "The link is the key to the page: whoever has it can do there what you can, until the console stops.", f"SIA home: {options['home']}", f"Its data is kept in {options['stateDir']}. Ctrl+C stops the console."]
    if options["unused"]:
        lines.append(options["unused"])
    if options["port"]:
        lines.append(f"Port {options['port']} is the same at every start. If a program that SIA ran ever had a page of its own there in your browser, that page would get this link. Without --port each start has a new address.")
    tell("\n".join(lines), sys.stdout)
    begun(app)
    unused = why.recv(1) == UNUSED
    app.stop()
    if unused:
        tell(f"Nobody had the page open for {options['untilUnused']:g} minutes, so the console stopped.", sys.stdout)
    os._exit(0)  # a thread that waits for GitHub does not hold up the end


if __name__ == "__main__":
    main(sys.argv[1:])
