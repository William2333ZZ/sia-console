"""The window for choosing a folder on Linux, with stand-ins that open nothing. The one of a Mac is in test/connect-server.test.js."""
import os

from server.chooser import Chooser
from server.for_tests import InFolder, put
from server.programs import Held

TITLE = "Choose the folder of your project"


class LinuxTest(InFolder):
    def chooser(self, names, screen={"DISPLAY": ":7", "SECRET": "x"}):
        """A chooser that finds these programs and no others. `self.does` is what they do then, in the shell."""
        self.bin = self.temp()
        self.does('echo "it was not to open"; exit 1')
        for name in names:
            put(os.path.join(self.bin, name), f'#!/bin/sh\nprintf "%s|" {name} "$DISPLAY$SECRET" "$@" > "{self.bin}/call"\n. "{self.bin}/does"\n', 0o755)
        return Chooser({"PATH": self.bin, "HOME": "/home/ann"}, Held(), screen=screen, platform="linux")

    def does(self, script):
        put(os.path.join(self.bin, "does"), script)

    def call(self):
        with open(os.path.join(self.bin, "call")) as f:
            return f.read().split("|")[:-1]

    def test_it_is_the_one_of_zenity_else_of_kdialog_and_there_is_none_without_a_screen(self):
        self.assertEqual([self.chooser(names, screen).can() for names, screen in [([], {"DISPLAY": ":7"}), (["zenity", "kdialog"], {}), (["osascript"], {"DISPLAY": ":7"}), (["zenity", "kdialog"], {"WAYLAND_DISPLAY": "w"})]], [False, False, False, True])
        both = self.chooser(["zenity", "kdialog"])
        self.does("echo '/home/ann/app '")
        self.assertEqual(both.choose(), {"status": 200, "path": "/home/ann/app "})
        self.assertEqual(self.call(), ["zenity", ":7", "--file-selection", "--directory", f"--title={TITLE}"], "and it gets the screen, and nothing else of the server's own")

    def test_cancel_is_no_fault_and_a_window_that_does_not_open_is_not_tried_again(self):
        one = self.chooser(["kdialog"])
        self.does("exit 1")
        self.assertEqual(one.choose(), {"status": 200, "path": None})
        self.assertEqual((self.call(), one.can()), (["kdialog", ":7", "--title", TITLE, "--getexistingdirectory", "/home/ann"], True))
        self.does("echo 'cannot open display: :7' >&2; exit 1")
        self.assertEqual((one.choose()["status"], one.can(), one.choose()["error"]), (502, False, "The window for choosing a folder did not open (this computer has none). Write the path of the folder instead."))
