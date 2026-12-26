// POST /api/desk: the whole state of a home in one answer, which waits for nobody (server/desk.js). What is in it is in desk.test.js.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { chmodSync, copyFileSync } from "node:fs";
import { join } from "node:path";
import { deskReader } from "../server/desk.js";
import { readHome } from "../server/home.js";
import { request } from "./request.js";
import { put, start, tempDir } from "./start.js";

const BIN = tempDir("sia-fakes-");
put(join(BIN, "node"), `#!/bin/sh\nexec "${process.execPath}" "$@"\n`);
for (const name of ["gh", "sia"]) copyFileSync(new URL(`./fakes/${name}.cjs`, import.meta.url), join(BIN, name));
for (const name of ["node", "gh", "sia"]) chmodSync(join(BIN, name), 0o755);
process.env.PATH = `${BIN}:/usr/bin:/bin`;

const closing = [];
after(() => Promise.all(closing.map((close) => close())));

const RUN = { id: "a-0002", order: "#2", title: "Add a flag", agency: "my-app", category: "line", line: "default", line_copy: null, seat: 1, state: "waiting", started: "2026-12-14T09:00:00+08:00", ended: null, stations: [{ station: "wait", start: "2026-12-14T09:30:00+08:00", end: null }] };
const LIVE = { generated_at: "2026-12-14T10:00:00+08:00", records: "read", window: { start: "2026-12-14T09:00:00+08:00", end: "2026-12-14T10:00:00+08:00" }, agencies: ["sia", "my-app"], seats: [{ id: 1, harness: "cursor", state: "busy", segments: [] }], runs: [RUN], older_runs: [], orders: [{ order: "#2", run: "a-0002", state: "waiting", ended: null }], desk: { asked: {}, alone: [], runs: [], notes: {}, whose: { "a-0002": "#2" } } };

async function boot({ config, gh = {}, sia = {}, live = LIVE }) {
  const root = tempDir();
  put(join(BIN, "gh-script.json"), gh);
  put(join(BIN, "sia-script.json"), { items: [{ number: 14, kind: "question", run: "a-0002", order: "#2", about: "", text: "Which name?", triage: "" }], ...sia });
  put(join(root, "live.json"), live);
  put(join(root, "sia-home/kernel/state/local-queue.json"), { next: 4, prs: {}, issues: { 2: { number: 2, title: "Add a flag", body: "B", labels: ["project:my-app"], state: "open", blocked_by: [] } } });
  const s = await start({ root, config: { parallel_attempts: 2, projects: { "my-app": { repo: "me/my-app", goal: "Flags for everybody." } }, ...config }, settings: { liveJson: join(root, "live.json"), exportSeconds: 0, siaBin: join(BIN, "sia") } });
  closing.push(s.close);
  const ask = (body = {}, headers = {}) => request(s.port, { method: "POST", path: "/api/desk", body, headers: { Origin: `http://127.0.0.1:${s.port}`, "Content-Type": "application/json", ...headers } });
  return { ...s, ask };
}

test("one answer has all of it: the issues, what waits for the person, the projects, and when they looked last", async () => {
  const s = await boot({ config: { github: { kind: "local" } } });
  const r = await s.ask({ visit: 5 });
  const state = r.json();
  assert.equal(r.status, 200);
  assert.deepEqual(state.issues.map((i) => [i.key, i.state, i.need.text, i.need.item.n, i.can]), [["#2", "needs", "Which name?", 14, ["answer", "drop"]]]);
  assert.deepEqual(state.projects.map((p) => [p.id, p.goal.text, p.branch, p.can]), [["my-app", "Flags for everybody.", "main", ["ask", "pause", "unpause", "connect"]], ["sia", null, null, ["ask", "pause", "unpause"]]]);
  assert.deepEqual([state.settings.lastVisit, state.settings.atOnce, Math.abs(state.now - Date.now()) < 5000], [5, 1, true]);
  assert.deepEqual([state.home.command.endsWith(` --home ${s.home}`), state.home.setup, state.home.local, state.home.viewOnly], [true, null, true, null]);
  for (const visit of ["5", null, [5], undefined]) assert.equal((await s.ask({ visit })).json().settings.lastVisit, null, JSON.stringify(visit));
  assert.equal((await s.ask("null")).status, 200);
});

test("what goes on right now comes with every answer, also with the short one that says that all the rest is the same", async () => {
  const at_work = [{ run: "a-0002", station: "Implement", now: { steps: 3, going: [{ does: "runs", about: ["Run the tests"], at: 1798271387.459 }], last: [], since: null, todo: [] } }], stations = [{ station: "implement", start: "2026-12-14T09:00:00+08:00", end: null }];
  const s = await boot({ config: { github: { kind: "local" } }, sia: { items: [], at_work }, live: { ...LIVE, runs: [{ ...LIVE.runs[0], state: "running", stations }] } });
  const first = (await s.ask({ visit: 5 })).json();
  const next = (await s.ask({ visit: 5, have: first.tag })).json();
  assert.deepEqual([first.issues[0].state, Object.keys(next).sort(), next.same], ["working", ["here", "now", "same"], true]);
  for (const { here } of [first, next]) assert.deepEqual(here, { "#2": { steps: 3, going: [{ does: "runs", about: ["Run the tests"], at: 1798271387459 }], last: [], since: null, todo: [] } });
});

test("a project of which SIA takes no issues is told with the first answer, also while no Run is at work", async () => {
  const closed_projects = [{ name: "my-app", repo: "me/my-app", since: 1798284401, why: "me/my-app is a public repository.", settled_by: "sia project public my-app yes" }];
  const s = await boot({ config: { github: { kind: "local" } }, sia: { items: [], closed_projects, delayMs: { status: 700 } } });
  assert.deepEqual((await s.ask({ visit: 5 })).json().projects.map((p) => [p.id, p.closed]), [["my-app", { since: 1798284401000, repo: "me/my-app", why: "me/my-app is a public repository.", settledBy: "project public my-app yes" }], ["sia", null]]);
});

test("only the page itself may ask", async () => {
  const s = await boot({ config: { github: { kind: "local" } } });
  assert.equal((await s.ask({}, { Origin: null })).status, 403, "a page elsewhere, or a program without an Origin");
  assert.equal((await s.ask({}, { Origin: "http://example.com" })).status, 403);
  assert.equal((await s.ask({}, { "X-SIA-Key": null })).status, 401);
  assert.equal((await s.ask({}, { "Content-Type": "text/plain" })).status, 415);
  assert.equal((await s.ask("{oops")).status, 400);
  assert.equal((await request(s.port, { path: "/api/desk" })).status, 405);
});

test("it does not wait for GitHub, and says that its issues are being read", async () => {
  const s = await boot({ config: { github: { kind: "gh", repo: "me/orders" } }, gh: { repos: { "me/orders": { delayMs: 2000 } } } });
  const state = (await s.ask()).json();
  assert.deepEqual([state.issues.map((i) => i.key), state.trouble.map((t) => [t.what, t.since, t.soon])], [["#2"], [["runs", Date.parse(LIVE.generated_at), undefined], ["issues", null, true]]]);
});

/** The reader with made-up answers. `looks` are asked one by one: answer(value) or fail(message) lets the one that waits go on. */
function reader({ ids = ["my-app", "sia"] } = {}) {
  const asked = [];
  let clock = 1000;
  let release;
  const looks = { look: (project) => new Promise((ok, fail) => (asked.push(project), (release = { ok, fail }))) };
  const project = (id) => ({ id, repo: null, issues: [], at: "2026-12-14T10:00:00+08:00", error: null, whole: true, closedSince: null, approvals: null });
  const lists = { read: async () => ({ issues: { home: null, runs: null, projects: ids.map(project) }, live: LIVE, inbox: { items: [], handedUp: [], error: null, at: 1 } }) };
  const { read } = deskReader({ lists, looks, now: () => clock, restMs: 100 });
  const settled = () => new Promise((ok) => setImmediate(ok));
  return {
    asked, ids,
    later: (ms) => (clock += ms),
    answer: (folder) => (release.ok({ runs: [], own: { folder, problem: null, more: 0, trees: [] } }), settled()),
    fail: (message) => (release.fail(new Error(message)), settled()),
    read: () => read({ home: { about: {} }, sia: null, places: [], goalRepo: null }, null),
  };
}
test("the first answer waits for what goes on, and not longer than it may; what comes after that makes the state another one", async () => {
  const about = { home: { about: {} }, sia: null, places: [], goalRepo: null }, project = { id: "my-app", repo: null, issues: [], at: "2026-12-14T10:00:00+08:00", error: null, whole: true, closedSince: null, approvals: null };
  const lists = { read: async () => ({ issues: { home: null, runs: null, projects: [project] }, live: LIVE, inbox: { items: [], handedUp: [], error: null, at: 1 } }) }, looks = { look: () => new Promise(() => {}) };
  let closed = null;
  const { start, answer } = deskReader({ lists, looks, firstMs: 60, doing: { start: () => new Promise(() => {}), read: () => ({ at: null, runs: {}, closed }) } });
  start(about);
  const times = [performance.now()], first = await answer(about, {});
  times.push(performance.now());
  assert.equal(first.projects[0].closed, null);
  assert.ok((await answer(about, { have: first.tag })).same);
  times.push(performance.now());
  assert.ok(times[1] - times[0] >= 55 && times[2] - times[1] < 55, `only the first one waits: ${times}`);
  closed = [{ name: "my-app", repo: "me/my-app", since: 5, why: "It is public.", settledBy: "" }];
  assert.deepEqual((await answer(about, { have: first.tag })).projects[0].closed, { since: 5, repo: "me/my-app", why: "It is public.", settledBy: "" });
});

const folders = (state) => state.projects.map((p) => p.folder);

test("the folders are looked at beside the answer, one project after the other, and not again before the rest is over", async () => {
  const r = reader();
  const first = await r.read();
  assert.deepEqual([folders(first), first.projects[0].worktrees, r.asked], [[null, null], null, ["my-app"]], "not looked at yet");
  await r.read();
  assert.deepEqual(r.asked, ["my-app"], "the first look is not over");
  await r.answer("/me/my-app");
  assert.deepEqual([folders(await r.read()), r.asked], [["/me/my-app", null], ["my-app", "sia"]]);
  await r.answer("/me/sia");
  r.later(99);
  assert.deepEqual([folders(await r.read()), r.asked.length], [["/me/my-app", "/me/sia"], 2]);
  r.later(1);
  await r.read();
  assert.equal(r.asked.length, 3);
});

test("a look that fails is said with since when, and what the last good one saw stays", async () => {
  const r = reader({ ids: ["my-app"] });
  await r.read();
  await r.fail("git is not there");
  const never = await r.read();
  assert.deepEqual([folders(never), never.trouble.find((t) => t.what === "folders")], [[null], { what: "folders", project: "my-app", text: "The folders of my-app could not be read: git is not there.", since: null }]);
  r.later(100);
  await r.read();
  await r.answer("/me/my-app");
  r.later(100);
  await r.read();
  await r.fail("git is not there");
  const again = await r.read();
  assert.deepEqual([folders(again), again.trouble.find((t) => t.what === "folders").since], [["/me/my-app"], 1100]);
  r.ids.pop();
  assert.deepEqual((await r.read()).trouble.filter((t) => t.what === "folders"), [], "a project that is gone is not told about");
});

test("a home that cannot be read has no projects and says why", async () => {
  const home = readHome(tempDir());
  const lists = { read: async () => ({ issues: { home: home.error, runs: null, inbox: null, projects: [] }, live: null, inbox: { items: null, handedUp: null, error: null, at: null } }) };
  const state = await deskReader({ lists, looks: {} }).read({ home, sia: null, places: [], goalRepo: null }, null);
  assert.deepEqual([state.projects, state.issues, state.trouble], [[], [], [{ what: "settings", project: null, text: `${home.error}.`, since: null }]]);
});
