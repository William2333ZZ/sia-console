// Looks at the worktrees of a project with tools/worktrees.py. Agents write in those folders: the script says how it reads them, and
// nothing else here may read or run anything in them.
import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import { buildConsole } from "../src/model.js";
import { WORKTREES_MAX, openRuns } from "../src/projects.js";

const SCRIPT = fileURLToPath(new URL("../tools/worktrees.py", import.meta.url));
const LOOK_TIMEOUT_MS = 20 * 1000; // the script stops itself long before
const ANSWER_MAX = 16 * 1024 * 1024;
const REST = 5; // a look is not repeated before this many times as long as it took: a big project must not keep the computer busy
const LEAST_MS = 1000;
const RUN = /^[A-Za-z0-9][A-Za-z0-9-]*$/;

const run = (python, args, env) =>
  new Promise((ok, fail) => {
    execFile(python, ["-I", "-B", SCRIPT, ...args], { env, cwd: "/", timeout: LOOK_TIMEOUT_MS, maxBuffer: ANSWER_MAX }, (e, stdout, stderr) => {
      if (e) return fail(new Error(e.killed ? "the look at its folders took too long" : e.code === "ENOENT" ? `the ${python} program is not on this computer` : stderr.trim().split("\n").at(-1) || e.message));
      ok(JSON.parse(stdout));
    });
  });

/** Returns look(project, live): what the script prints for the unfinished Runs that `live`, the data file, lists. Pages that ask at the same time share one look. */
export function worktreeLooks({ home, env, python = "python3", now = Date.now }) {
  const looks = new Map(); // project -> { answer: a promise, until: when the next look may start, null while this one runs }
  return function look(project, live) {
    const last = looks.get(project);
    if (last && (last.until === null || now() < last.until)) return last.answer;
    const runs = live ? openRuns(buildConsole(live).runs, project).map((r) => r.id).filter((id) => RUN.test(id)).slice(0, WORKTREES_MAX) : [];
    const start = now();
    const next = { answer: run(python, [home, project, ...runs], env), until: null };
    next.answer.catch(() => {}).then(() => (next.until = now() + Math.max(LEAST_MS, REST * (now() - start))));
    looks.set(project, next);
    return next.answer;
  };
}
