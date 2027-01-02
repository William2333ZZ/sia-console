"""The person's own folder of a project in the computer's file manager. A page in a browser cannot show one, so the server does it, and only for a click."""
import os
import sys

from server.chooser import OnScreen
from server.connect import NOT_HERE
from server.programs import outlives
from server.shape import text

SECONDS = 5  # for a program to say that it cannot. One that still runs then has the window


def _mac(folder):
    """Without `-a Finder` a folder with the name of a program would be started as one. The Finder gets such a one only to point at it."""
    return ["-R", folder] if folder.rstrip("/").lower().endswith(".app") else ["-a", "Finder", folder]


class Opener(OnScreen):
    def __init__(self, env, *, screen=os.environ, platform=sys.platform, seconds=SECONDS):
        super().__init__(env, {"open": _mac}, {"xdg-open": lambda folder: [folder]}, screen=screen, platform=platform)
        self._seconds = seconds

    def open(self, known, given):
        """Shows the folder that the home's settings have for the project that the page named: { status }, or { status, error }. A page never names a folder,
        and nothing in one is opened: an agent can have written it."""
        name = given.get("name") if isinstance(given, dict) else None
        about = known.home["about"].get(name) if text(name) else None
        if about is None:
            return {"status": 409, "error": NOT_HERE}
        folder = about["folder"]
        if folder is None:
            return {"status": 409, "error": "SIA does not know your folder of this project."}
        if not os.path.isabs(folder) or not os.path.isdir(folder):
            return {"status": 409, "error": f"There is no folder at {folder} any more."}
        program = self._program()
        try:
            opened = program is not None and outlives([program, *self._programs[program](folder)], env=self._env, seconds=self._seconds) in (0, None)
        except OSError:
            opened = False
        return {"status": 200} if opened else {"status": 502, "error": f"Your folder did not open. It is at {folder}."}
