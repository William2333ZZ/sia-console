// Keeps data/live.json fresh: runs tools/export_live.py once per round, one round at a time.
// The script writes a temp file and renames it, so a failed or killed round leaves the last good file in place.
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const SCRIPT = fileURLToPath(new URL("../tools/export_live.py", import.meta.url));
const ROUND_TIMEOUT_MS = 60 * 1000;
const STDERR_MAX = 4000;

const lastLine = (text) => text.trim().split("\n").at(-1).trim();

/**
 * Starts the rounds. `status()` is what the last rounds did; `stop()` ends the loop and the running round. `anew()` ends after a round
 * that began since it was called, for what has just changed.
 */
export function startExporter({ home, out, everyMs, extraArgs = [], env, python = "python3", log = console.error }) {
  const state = { lastOkAt: null, error: null, failedAt: null };
  let child = null;
  let timer = null;
  let stopped = false;
  let running = Promise.resolve();
  let next = null;

  function settle(error) {
    if (stopped) return;
    const at = new Date().toISOString();
    if (error === null) {
      if (state.error !== null) log("The export works again.");
      Object.assign(state, { lastOkAt: at, error: null, failedAt: null });
    } else {
      if (state.error !== error) log(`The export failed; the page keeps the last data: ${error}`);
      Object.assign(state, { error, failedAt: at });
    }
    timer = setTimeout(round, everyMs);
  }

  function round() {
    running = new Promise((done) => {
      let stderr = "";
      let settled = false;
      const finish = (error) => {
        if (settled) return;
        settled = true;
        child = null;
        settle(error);
        done();
      };
      child = spawn(python, ["-B", SCRIPT, home, out, "--desk", ...extraArgs], { env, stdio: ["ignore", "ignore", "pipe"], timeout: ROUND_TIMEOUT_MS });
      child.stderr.setEncoding("utf8");
      child.stderr.on("data", (d) => {
        if (stderr.length < STDERR_MAX) stderr += d;
      });
      child.on("error", (e) => finish(e.message));
      child.on("close", (code, signal) => finish(code === 0 ? null : lastLine(stderr) || (signal ? `ended by signal ${signal} (over ${ROUND_TIMEOUT_MS / 1000} s?)` : `exit code ${code}`)));
    });
  }

  round();
  return {
    status: () => ({ ...state }),
    anew: () => (next ??= running.then(() => {
      next = null;
      clearTimeout(timer);
      if (!stopped) round();
      return running;
    })),
    stop() {
      stopped = true;
      clearTimeout(timer);
      child?.kill();
      return running;
    },
  };
}
