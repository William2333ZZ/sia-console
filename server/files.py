"""The files that the server reads and writes. What it writes is for its owner's eyes only."""
import os

from server.shape import read_json

UNREADABLE = (OSError, ValueError, RecursionError)  # what read_file() raises


def read_file(path):
    """The JSON in it, or one of UNREADABLE."""
    with open(path, encoding="utf-8") as f:
        return read_json(f.read())


class FileReader:
    """Reads a file again only when another one is there by now. SIA replaces each of its files as a whole, so the time, the size and the place on
    the disk tell. Any thread may ask: at worst two read the same file. What it gives never changes."""

    def __init__(self):
        self._read = {}  # path -> (which file it was, what was made of it)

    def read(self, path, make=lambda v: v):
        """What `make` makes of the JSON in it. Raises what read_file() and `make` raise."""
        found = os.stat(path)
        which = (found.st_mtime_ns, found.st_size, found.st_ino)
        before = self._read.get(path)
        if before is None or before[0] != which:
            before = self._read[path] = (which, make(read_file(path)))
        return before[1]


def private_folder(path):
    """Makes the folder, and those on the way to it that are not there."""
    if not os.path.isdir(path):
        private_folder(os.path.dirname(path))
        os.mkdir(path, 0o700)


def write_private(path, content):
    with os.fdopen(os.open(path, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), "wb") as f:
        f.write(content)
