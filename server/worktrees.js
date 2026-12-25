// Looks at the worktrees of a project with tools/worktrees.py. Agents write in those folders: the script says how it reads them, and
// nothing else here may read or run anything in them.
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { buildConsole } from "../src/model.js";
import { WORKTREES_MAX, openRuns } from "../src/projects.js";

const SCRIPT = fileURLToPath(new URL("../tools/worktrees.py", import.meta.url));
const LOOK_TIMEOUT_MS = 20 * 1000; // the script stops itself long before
const GRACE_MS = 2000; // for it to clean up when it is told to end
const REST = 5; // a look is not repeated before this many times as long as it took: a big project must not keep the computer busy
const LEAST_MS = 1000;
const RUN = /^[A-Za-z0-9][A-Za-z0-9-]*$/;

const lastLine = (text) => text.trim().split("\n").at(-1);

/** Starts one look: `answer` is what the script prints, and never later than `timeoutMs`; `ended` comes when the program is gone, which a disk that does not answer can hold up. */
function start(python, args, { env, timeoutMs, graceMs }) {
  // In a process group of its own, so that a git it started ends with it
  const child = spawn(python, ["-I", "-B", SCRIPT, ...args], { env, cwd: "/", detached: true, stdio: ["ignore", "pipe", "pipe"] });
  const kill = (signal) => {
    try {
      process.kill(-child.pid, signal);
    } catch {} // it is gone
  };
  const ended = new Promise((done) => {
    child.once("exit", done);
    child.once("error", done);
  });
  const stop = () => {
    kill("SIGTERM");
    const last = setTimeout(kill, graceMs, "SIGKILL");
    ended.then(() => clearTimeout(last));
  };
  const answer = new Promise((ok, fail) => {
    const late = setTimeout(() => {
      stop();
      fail(new Error("the look at its folders took too long"));
    }, timeoutMs);
    let stdout = "";
    let stderr = "";
    child.stdout.setEncoding("utf8").on("data", (d) => (stdout += d));
    child.stderr.setEncoding("utf8").on("data", (d) => (stderr += d));
    child.once("error", (e) => {
      clearTimeout(late);
      fail(new Error(e.code === "ENOENT" ? `the ${python} program is not on this computer` : e.message));
    });
    child.once("close", (code, signal) => {
      clearTimeout(late);
      if (code !== 0) return fail(new Error(lastLine(stderr) || `it ended with ${signal ?? `exit code ${code}`}`));
      try {
        ok(JSON.parse(stdout));
      } catch {
        fail(new Error("its answer cannot be read"));
      }
    });
  });
  return { answer, ended, stop };
}

/**
 * Returns { look, stop }. look(project, live) is what the script prints for the unfinished Runs that `live`, the data file, lists. Pages
 * that ask at the same time share one look. While one that took too long is not gone, there is no other, and its error is the answer.
 */
export function worktreeLooks({ home, env, python = "python3", now = Date.now, timeoutMs = LOOK_TIMEOUT_MS, graceMs = GRACE_MS }) {
  const looks = new Map(); // project -> { answer: a promise, until: when the next look may start, null while the program of this one runs }
  function look(project, live) {
    const last = looks.get(project);
    if (last && (last.until === null || now() < last.until)) return last.answer;
    const runs = live ? openRuns(buildConsole(live).runs, project).map((r) => r.id).filter((id) => RUN.test(id)).slice(0, WORKTREES_MAX) : [];
    const from = now();
    const next = { ...start(python, [home, project, ...runs], { env, timeoutMs, graceMs }), until: null };
    next.answer.catch(() => {}); // the pages that asked are told
    next.ended.then(() => (next.until = now() + Math.max(LEAST_MS, REST * (now() - from))));
    looks.set(project, next);
    return next.answer;
  }
  /** Ends the looks that still run, when the server stops. */
  const stop = () => [...looks.values()].filter((l) => l.until === null).forEach((l) => l.stop());
  return { look, stop };
}
