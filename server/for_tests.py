"""What the tests beside the server's modules share: a throwaway folder, and files in it."""
import contextlib
import json
import os
import tempfile
import time
import unittest

from server.sia import Sia


def put(path, content, mode=0o644):
    """Writes a file with its folders; what is no text as JSON. Gives the path."""
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        f.write(content if isinstance(content, str) else json.dumps(content))
    os.chmod(path, mode)
    return path


@contextlib.contextmanager
def nobody_reads():
    """What the server says on its standard error has no reader any more, as after its terminal was closed."""
    reads, writes = os.pipe()
    os.close(reads)
    with contextlib.redirect_stderr(open(writes, "w", encoding="utf-8")) as gone:
        try:
            yield
        finally:
            with contextlib.suppress(OSError):
                gone.close()


class InFolder(unittest.TestCase):
    def until(self, true, what="it"):
        """Waits for what another thread or program does."""
        end = time.monotonic() + 20
        while not (said := true()):
            self.assertLess(time.monotonic(), end, f"timed out waiting for {what}")
            time.sleep(0.01)
        return said

    def temp(self):
        folder = tempfile.TemporaryDirectory(prefix="sia-test-")
        self.addCleanup(folder.cleanup)
        return os.path.realpath(folder.name)

    def home_with(self, config, folder=None):
        folder = folder or os.path.join(self.temp(), "sia-home")
        put(os.path.join(folder, "kernel/config.json"), config)
        return folder

    def program(self, script, name="program"):
        """A program that is this shell script, in a folder of its own. Gives its path."""
        return put(os.path.join(self.temp(), name), f"#!/bin/sh\n{script}\n", 0o755)


class SaysSia:
    """SIA, answering what the test says: `says` is what it prints next, or how it fails. What it was asked is in `asked`."""

    def __init__(self, home):
        self.bin, self.home, self.asked, self.says = os.path.join(home, "bin/sia"), home, [], ""

    kernel = Sia.kernel

    def another_kernel(self):
        put(os.path.join(self.home, "kernel/kernels/current.json"), {"version": "k2"})

    def run(self, *args, seconds=60, held=None):
        self.asked.append(" ".join(args))
        said = self.says(*args) if callable(self.says) else self.says
        if isinstance(said, Exception):
            raise said
        return said if isinstance(said, str) else json.dumps(said)


class Hand(list):
    """In the place of a thread for each question: the questions, which the test has asked and answered when it says so."""

    def __call__(self, question):
        self.append(question)

    def answer(self, *which):
        """The last one, or these."""
        for k in which or [-1]:
            self[k]()
