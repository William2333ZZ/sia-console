// POST /api/worktrees on a small home made here: who may ask, what it answers, and that a big project does not keep the computer busy.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { chmodSync, cpSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { worktreeLooks } from "../server/worktrees.js";
import { request } from "./request.js";
import { put, start, tempDir } from "./start.js";

const closing = [];
after(() => Promise.all(closing.map((close) => close())));

const run = (id, over = {}) => ({ id, agency: "my-app", category: "default", state: "running", title: "t", started: "2026-12-14T09:00:00+08:00", stations: [], ...over });
const liveOf = (...runs) => ({ generated_at: "2026-12-14T10:00:00+08:00", window: { start: "2026-12-14T09:00:00+08:00", end: "2026-12-14T10:00:00+08:00" }, agencies: ["sia", "my-app"], seats: [], runs });

/** A home with one Run at work, as the Kernel makes it, and the data file that names it. */
async function boot({ live = liveOf(run("a-0001"), run("a-0002", { state: "succeeded" })) } = {}) {
  const root = tempDir();
  const home = join(root, "sia-home");
  const copy = join(home, "work/a-0001/impl");
  put(join(copy, "app.py"), "a = 1\n");
  cpSync(copy, join(home, "kernel/state/baselines/a-0001"), { recursive: true, preserveTimestamps: true });
  put(join(copy, "app.py"), "a = 22\n");
  put(join(copy, ".git/HEAD"), "ref: refs/heads/main\n");
  put(join(home, "kernel/state/attempts/a-0001.json"), { id: "a-0001", workspace: join(home, "work/a-0001"), project: { name: "my-app", branch: "main", base_commit: null, checked_out: true } });
  put(join(root, "live.json"), live);
  const s = await start({ root, config: { github: { kind: "local" }, projects: { "my-app": { repo: "local/my-app" }, "--odd": {} } }, settings: { liveJson: join(root, "live.json"), exportSeconds: 0 } });
  closing.push(s.close);
  const ask = (body, headers = {}) => request(s.port, { method: "POST", path: "/api/worktrees", body, headers: { Origin: `http://127.0.0.1:${s.port}`, "Content-Type": "application/json", ...headers } });
  return { ...s, copy, ask };
}

test("the page gets the unfinished Runs of the project with their folder and files, and none that is over", async () => {
  const s = await boot();
  const r = await s.ask({ project: "my-app" });
  assert.deepEqual([r.status, r.json()], [200, { runs: [{ run: "a-0001", folder: s.copy, from: { branch: "main", commit: null }, files: { count: 1, whole: true, list: [["M", "app.py"]] }, problem: null }], own: null }]);
  assert.deepEqual((await s.ask({ project: "sia" })).json(), { runs: [], own: null });
});

test("only the page itself may ask, and only for a project of this home", async () => {
  const s = await boot();
  assert.equal((await s.ask({ project: "my-app" }, { Origin: null })).status, 403, "a page elsewhere, or a program without an Origin");
  assert.equal((await s.ask({ project: "my-app" }, { Origin: "http://example.com" })).status, 403);
  assert.equal((await s.ask({ project: "my-app" }, { "X-SIA-Key": null })).status, 401);
  assert.equal((await s.ask({ project: "my-app" }, { "Content-Type": "text/plain" })).status, 415);
  assert.equal((await request(s.port, { path: "/api/worktrees" })).status, 405);
  for (const project of ["other", "../my-app", "--odd", "__proto__", "", null, ["my-app"], { a: 1 }]) assert.equal((await s.ask({ project })).status, 404, JSON.stringify(project));
  for (const body of ["null", "[]", '"my-app"']) assert.equal((await s.ask(body)).status, 404, body);
});

test("while SIA's settings are damaged the answer says that, not that there is no such project", async () => {
  const s = await boot();
  const settings = join(s.home, "kernel/config.json");
  writeFileSync(settings, "{oops");
  const r = await s.ask({ project: "my-app" });
  assert.deepEqual([r.status, r.json()], [404, { error: `${settings} is not valid JSON` }]);
});

test("data that cannot be read, or a Run id that is none, does not break the answer", async () => {
  const broken = await boot({ live: "{oops" });
  assert.deepEqual((await broken.ask({ project: "my-app" })).json(), { runs: [], own: null });
  const odd = await boot({ live: liveOf(run("--help"), run("../../a-0001"), run("a-0001")) });
  assert.deepEqual((await odd.ask({ project: "my-app" })).json().runs.map((r) => r.run), ["a-0001"]);
});

/** A program in the place of python3 that notes its call and prints `says`. */
function fake(says, code = 0) {
  const dir = tempDir();
  const bin = join(dir, "python");
  put(bin, `#!/bin/sh\necho "$*" >> "${dir}/calls"\n${code ? `echo "Traceback" >&2\necho "${says}" >&2` : `echo '${says}'`}\nexit ${code}\n`);
  chmodSync(bin, 0o755);
  return { bin, calls: () => (existsSync(join(dir, "calls")) ? readFileSync(join(dir, "calls"), "utf8").trim().split("\n") : []) };
}

test("pages that ask at the same time share one look, and the next one waits in proportion to what the last one took", async () => {
  const python = fake('{"runs":[],"own":null}');
  let clock = 0;
  const { look } = worktreeLooks({ home: "/h", env: process.env, python: python.bin, now: () => clock });
  const over = Array.from({ length: 700 }, (_, i) => run(`b-${i}`, { state: "succeeded" }));
  const live = { ...liveOf(run("a-0001"), ...over.slice(0, 500)), older_runs: over.slice(500) };
  const both = [look("my-app", live), look("my-app", live)];
  clock = 4000; // it took 4 s
  await Promise.all(both);
  assert.equal(python.calls().length, 1);
  assert.match(python.calls()[0], /^-I -B \S*tools\/worktrees\.py \/h my-app a-0001$/, "of 700 Runs that are over none is looked at");
  await new Promise((ok) => setImmediate(ok));
  clock = 23_999;
  await look("my-app", live);
  assert.equal(python.calls().length, 1, "not yet");
  clock = 24_000;
  await look("my-app", live);
  assert.equal(python.calls().length, 2);
  await look("other", live);
  assert.match(python.calls()[2], /\/h other$/);
});

test("a look that fails says why, and is tried again", async () => {
  const python = fake("PermissionError: no", 1);
  let clock = 0;
  const { look } = worktreeLooks({ home: "/h", env: process.env, python: python.bin, now: () => clock });
  await assert.rejects(look("my-app", null), /^Error: PermissionError: no$/);
  await new Promise((ok) => setImmediate(ok));
  clock = 1000;
  await assert.rejects(look("my-app", null));
  assert.equal(python.calls().length, 2);
  await assert.rejects(worktreeLooks({ home: "/h", env: {}, python: "/nowhere/python3" }).look("my-app", null), /the \/nowhere\/python3 program is not on this computer/);
});

test("a look that never ends is answered in time, does not start again while it is there, and leaves the project free once it is gone", async () => {
  const dir = tempDir();
  const bin = join(dir, "python");
  put(bin, `#!/bin/sh\necho $$ >> "${dir}/pids"\n[ -e "${dir}/well" ] && echo '{"runs":[],"own":null}' && exit\ntrap '' TERM\nsleep 60 & echo $! >> "${dir}/pids"\nwhile :; do wait; done\n`);
  chmodSync(bin, 0o755);
  const pids = () => readFileSync(join(dir, "pids"), "utf8").trim().split("\n").map(Number);
  const lives = (pid) => {
    try {
      return process.kill(pid, 0);
    } catch {
      return false;
    }
  };
  let clock = 0;
  const { look } = worktreeLooks({ home: "/h", env: process.env, python: bin, now: () => clock, timeoutMs: 3000, graceMs: 300 }); // macOS takes its time to start a new program
  await assert.rejects(look("my-app", null), /took too long/);
  clock = 1_000_000;
  await assert.rejects(look("my-app", null), /took too long/, "the first one does not end at the first word, and there is no second beside it");
  assert.equal(pids().length, 2, "one look, and the program that it started");
  while (pids().some(lives)) await new Promise((ok) => setTimeout(ok, 20));
  put(join(dir, "well"), "");
  clock = 100_000_000;
  let said = null;
  for (let i = 0; i < 50 && !said; i++) said = await look("my-app", null).catch(() => new Promise((ok) => setTimeout(ok, 20, null)));
  assert.deepEqual(said, { runs: [], own: null });
});

test("a look ends with the server", async () => {
  const dir = tempDir();
  const bin = join(dir, "python");
  put(bin, `#!/bin/sh\nexec sleep 60\n`);
  chmodSync(bin, 0o755);
  const looks = worktreeLooks({ home: "/h", env: process.env, python: bin });
  const answer = looks.look("my-app", null);
  looks.stop();
  await assert.rejects(answer, /ended with SIGTERM/);
});
