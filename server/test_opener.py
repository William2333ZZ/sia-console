"""The person's folder in the file manager of a Mac and of Linux, with stand-ins that open nothing."""
import os
import signal
from types import SimpleNamespace

from server.for_tests import InFolder, put
from server.opener import Opener

SCREEN = {"DISPLAY": ":7", "SECRET": "x"}


class OpenerTest(InFolder):
    def setUp(self):
        super().setUp()
        self.bin, self.folder = self.temp(), self.temp()
        self.does("exit 0")
        self.known = SimpleNamespace(home={"about": {"shop": {"folder": self.folder}}})

    def opener(self, names, *, platform="darwin", screen=SCREEN, seconds=5):
        """One that finds these programs and no others. `self.does` is what they do then, in the shell."""
        for name in names:
            put(os.path.join(self.bin, name), f'#!/bin/sh\nprintf "%s|" $$ {name} "$DISPLAY$SECRET" "$@" > "{self.bin}/call"\n. "{self.bin}/does"\n', 0o755)
        return Opener({"PATH": self.bin}, screen=screen, platform=platform, seconds=seconds)

    def does(self, script):
        put(os.path.join(self.bin, "does"), script)

    def call(self):
        """What was started last, as [pid, name, screen, …], or None. It is forgotten then."""
        try:
            with open(os.path.join(self.bin, "call")) as f:
                said = f.read().split("|")[:-1]
        except FileNotFoundError:
            return None
        os.remove(os.path.join(self.bin, "call"))
        return said

    def test_a_mac_shows_it_in_the_finder_and_never_starts_it_as_a_program(self):
        one = self.opener(["open", "xdg-open"])
        self.assertEqual((one.can(), one.open(self.known, {"name": "shop"})), (True, {"status": 200}))
        self.assertEqual(self.call()[1:], ["open", ":7", "-a", "Finder", self.folder])
        for name in ("Tea.app", "TEA.APP/"):
            app = os.path.join(self.folder, name)
            os.makedirs(app)
            self.known.home["about"]["tea"] = {"folder": app}
            self.assertEqual(one.open(self.known, {"name": "tea"}), {"status": 200})
            self.assertEqual(self.call()[3:], ["-R", app])
            os.rmdir(app)

    def test_linux_shows_it_only_where_there_is_a_screen_and_a_program_for_it(self):
        self.assertEqual([self.opener([], platform="linux").can(), self.opener(["open", "zenity"], platform="linux").can(), self.opener(["xdg-open"], platform="linux", screen={}).can(), self.opener([], platform="linux", screen={"WAYLAND_DISPLAY": "w"}).can()],
                         [False, False, False, True])
        self.assertEqual(self.opener([], platform="linux").open(self.known, {"name": "shop"}), {"status": 200})
        self.assertEqual(self.call()[1:], ["xdg-open", ":7", self.folder], "it gets the screen, and nothing else of the server's own")

    def test_only_the_folder_that_the_home_has_for_the_project_and_only_while_it_is_there(self):
        one, file = self.opener(["open"]), put(os.path.join(self.folder, "a.html"), "x")
        self.known.home["about"] |= {"none": {"folder": None}, "gone": {"folder": "/nowhere/My App"}, "file": {"folder": file}, "near": {"folder": "."}}
        for given in ({}, {"name": "other"}, {"name": ["shop"]}, {"name": self.folder}, {"folder": self.folder}, None, "shop"):
            self.assertEqual(one.open(self.known, given), {"status": 409, "error": "SIA has no project of this name."}, given)
        self.assertEqual(one.open(self.known, {"name": "none"}), {"status": 409, "error": "SIA does not know your folder of this project."})
        for name, folder in (("gone", "/nowhere/My App"), ("file", file), ("near", ".")):
            self.assertEqual(one.open(self.known, {"name": name, "folder": self.folder}), {"status": 409, "error": f"There is no folder at {folder} any more."})
        self.assertIsNone(self.call(), "nothing was started")

    def test_what_did_not_open_is_said_with_where_the_folder_is_and_can_be_tried_again(self):
        one, no = self.opener(["open"]), {"status": 502, "error": f"Your folder did not open. It is at {self.folder}."}
        self.does("exit 1")
        self.assertEqual((one.open(self.known, {"name": "shop"}), one.can()), (no, True))
        self.does("exit 0")
        self.assertEqual(one.open(self.known, {"name": "shop"}), {"status": 200})
        put(os.path.join(self.bin, "open"), "no program", 0o755)
        self.assertEqual(one.open(self.known, {"name": "shop"}), no)
        os.remove(os.path.join(self.bin, "open"))
        self.assertEqual((one.open(self.known, {"name": "shop"}), one.can()), (no, False))

    def test_a_program_that_runs_as_long_as_its_window_is_open_did_open_it_and_goes_on(self):
        one = self.opener(["xdg-open"], platform="linux", seconds=0.5)
        self.does("exec /bin/sleep 30")
        self.assertEqual(one.open(self.known, {"name": "shop"}), {"status": 200})
        self.until(lambda: os.path.exists(os.path.join(self.bin, "call")) and os.path.getsize(os.path.join(self.bin, "call")), "the program")  # a busy computer starts it late
        os.kill(int(self.call()[0]), signal.SIGKILL)  # raises when it is gone
