"""What the tests beside the server's modules share: a throwaway folder, and files in it."""
import json
import os
import tempfile
import unittest


def put(path, content, mode=0o644):
    """Writes a file with its folders; what is no text as JSON. Gives the path."""
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        f.write(content if isinstance(content, str) else json.dumps(content))
    os.chmod(path, mode)
    return path


class InFolder(unittest.TestCase):
    def temp(self):
        folder = tempfile.TemporaryDirectory(prefix="sia-test-")
        self.addCleanup(folder.cleanup)
        return os.path.realpath(folder.name)

    def home_with(self, config, folder=None):
        folder = folder or os.path.join(self.temp(), "sia-home")
        put(os.path.join(folder, "kernel/config.json"), config)
        return folder
