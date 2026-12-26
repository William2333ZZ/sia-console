"""The files that the server reads and writes. What it writes is for its owner's eyes only."""
import os

from server.shape import read_json

UNREADABLE = (OSError, ValueError, RecursionError)  # what read_file() raises


def read_file(path):
    """The JSON in it, or one of UNREADABLE."""
    with open(path, encoding="utf-8") as f:
        return read_json(f.read())


def private_folder(path):
    """Makes the folder, and those on the way to it that are not there."""
    if not os.path.isdir(path):
        private_folder(os.path.dirname(path))
        os.mkdir(path, 0o700)


def write_private(path, content):
    with os.fdopen(os.open(path, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), "wb") as f:
        f.write(content)
