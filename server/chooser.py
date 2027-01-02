"""The computer's own window for choosing a folder. A page in a browser never learns where a folder is, so the server opens it, and only for a click."""
import json
import os
import re
import sys
import threading

from server.programs import has_program, last_line, why_not_started

TITLE = "Choose the folder of your project"
# An open panel before all other windows. `osascript` prints the path, or an empty line after Cancel
PANEL = f"""
ObjC.import("AppKit");
const app = $.NSApplication.sharedApplication;
app.setActivationPolicy($.NSApplicationActivationPolicyAccessory);
const panel = $.NSOpenPanel.openPanel;
panel.canChooseFiles = false;
panel.canChooseDirectories = true;
panel.allowsMultipleSelection = false;
panel.message = {json.dumps(TITLE)};
panel.prompt = "Choose";
panel.level = $.NSModalPanelWindowLevel;
app.activateIgnoringOtherApps(true);
panel.runModal == $.NSModalResponseOK ? panel.URL.path.js : "";
"""
MAC = {"osascript": lambda home: ["-l", "JavaScript", "-e", PANEL]}
LINUX = {
    "zenity": lambda home: ["--file-selection", "--directory", f"--title={TITLE}"],
    "kdialog": lambda home: ["--title", TITLE, "--getexistingdirectory", home],
}
# What a program needs of the server's own environment to open a window on Linux. No other program gets it
SCREEN = re.compile(r"DISPLAY|WAYLAND_DISPLAY|XAUTHORITY|DBUS_SESSION_BUS_ADDRESS|XDG_\w+", re.ASCII)
NO_SCREEN = re.compile(r"\bdisplay\b", re.I)


class OnScreen:
    """What a program of this computer shows the person: the first of these that it has. `mac` and `linux` have the arguments of each, as a function of a
    folder. On Linux there is none without a screen."""

    def __init__(self, env, mac, linux, *, screen, platform):
        self._mac, shown = platform == "darwin", {k: v for k, v in screen.items() if SCREEN.fullmatch(k)}
        self._env = {**env, **shown}
        self._programs = mac if self._mac else linux if shown.get("DISPLAY") or shown.get("WAYLAND_DISPLAY") else {}

    def _program(self):
        return next((name for name in self._programs if has_program(name, self._env)), None)

    def can(self):
        return self._program() is not None


class Chooser(OnScreen):
    """One window at a time. `held` are the programs that end with the server. After one that did not open it can no more, and the page has a field for the path."""

    def __init__(self, env, held, *, screen=os.environ, platform=sys.platform):
        super().__init__(env, MAC, LINUX, screen=screen, platform=platform)
        self._held = held
        self._one = threading.Lock()  # who opens the window has it until the window is closed
        self._broken = False

    def _program(self):
        return None if self._broken else super()._program()

    def _failed(self, why):
        self._broken = True
        return {"status": 502, "error": f"The window for choosing a folder did not open ({why}). Write the path of the folder instead."}

    def choose(self, gone=lambda: False):
        """{ status, path } once the person is done, `path` being None after Cancel, or { status, error }. The window closes when `gone()` is true: the
        page that asked is not there any more, so nobody would hear what is chosen."""
        if not self._one.acquire(blocking=False):
            return {"status": 409, "error": "The window for choosing a folder is open already. It may stand behind this one."}
        try:
            name = self._program()
            return self._opened(name, gone) if name else self._failed("this computer has none")
        finally:
            self._one.release()

    def _opened(self, name, gone):
        try:
            window = self._held.start([name, *self._programs[name](self._env.get("HOME", "/"))], env=self._env)
        except OSError as e:
            return self._failed(why_not_started(e, name))
        closed = threading.Event()

        def watch():
            while not closed.wait(0.02):
                if gone():
                    return window.stop()

        threading.Thread(target=watch, daemon=True).start()
        ended = window.read()
        closed.set()
        self._held.forget(window)
        path = ended.out.removesuffix("\n")
        cancelled = not path if ended.code == 0 else ended.code == 1 and not self._mac and not path and not NO_SCREEN.search(ended.err)
        if cancelled or ended.code < 0:
            return {"status": 200, "path": None}
        if ended.code == 0 and path.startswith("/"):
            return {"status": 200, "path": path}
        return self._failed(last_line(ended.err) or (f"it ended with code {ended.code}" if ended.code else "it named no folder"))
