// The computer's own window for choosing a folder. A page in a browser never learns where a folder is, so the server opens it, and only for a click.
import { execFile } from "node:child_process";
import { hasProgram } from "./programs.js";

const TITLE = "Choose the folder of your project";
/** An open panel before all other windows. `osascript` prints the path, or an empty line after Cancel. */
const PANEL = `
ObjC.import("AppKit");
const app = $.NSApplication.sharedApplication;
app.setActivationPolicy($.NSApplicationActivationPolicyAccessory);
const panel = $.NSOpenPanel.openPanel;
panel.canChooseFiles = false;
panel.canChooseDirectories = true;
panel.allowsMultipleSelection = false;
panel.message = ${JSON.stringify(TITLE)};
panel.prompt = "Choose";
panel.level = $.NSModalPanelWindowLevel;
app.activateIgnoringOtherApps(true);
panel.runModal == $.NSModalResponseOK ? panel.URL.path.js : "";
`;
const MAC = { osascript: () => ["-l", "JavaScript", "-e", PANEL] };
const LINUX = {
  zenity: () => ["--file-selection", "--directory", `--title=${TITLE}`],
  kdialog: (home) => ["--title", TITLE, "--getexistingdirectory", home],
};
/** What a program needs of the server's own environment to open a window on Linux. No other program gets it. */
const SCREEN = /^(DISPLAY|WAYLAND_DISPLAY|XAUTHORITY|DBUS_SESSION_BUS_ADDRESS|XDG_\w+)$/;
const NO_SCREEN = /\bdisplay\b/i;

/**
 * Returns { can, choose, stop }. can() says whether this computer has such a window; after one that did not open it is false, and the page has a
 * field for the path. choose() gives { status, path } once the person is done, `path` being null after Cancel, or { status, error }. One window at
 * a time. stop() closes the one that is open.
 */
export function folderChooser({ env, screen = process.env, platform = process.platform }) {
  const shown = Object.fromEntries(Object.entries(screen).filter(([k]) => SCREEN.test(k)));
  const programs = platform === "darwin" ? MAC : shown.DISPLAY || shown.WAYLAND_DISPLAY ? LINUX : {};
  let open = null;
  let broken = false;

  const program = () => (broken ? undefined : Object.keys(programs).find((name) => hasProgram(name, env)));
  function failed(why) {
    broken = true;
    return { status: 502, error: `The window for choosing a folder did not open (${why}). Write the path of the folder instead.` };
  }

  function choose() {
    if (open) return { status: 409, error: "The window for choosing a folder is open already. It may stand behind this one." };
    const name = program();
    if (!name) return failed("this computer has none");
    return new Promise((ok) => {
      open = execFile(name, programs[name](env.HOME ?? "/"), { env: { ...env, ...shown } }, (err, stdout, stderr) => {
        open = null;
        const path = stdout.replace(/\n$/, "");
        const cancelled = err ? err.code === 1 && platform !== "darwin" && !path && !NO_SCREEN.test(stderr) : !path;
        if (cancelled || err?.signal) return ok({ status: 200, path: null });
        ok(!err && path.startsWith("/") ? { status: 200, path } : failed(String(stderr).trim().split("\n").at(-1) || err?.message || "it named no folder"));
      });
    });
  }
  return { can: () => program() !== undefined, choose, stop: () => open?.kill() };
}
