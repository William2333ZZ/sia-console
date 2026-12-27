// POST /api/desk: everything that the page makes its state of, in one answer, which waits for nobody (server/desk.py). What is in the state is in
// desk.test.js, and what the page makes of each part in state.test.js.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { chmodSync, copyFileSync } from "node:fs";
import { join } from "node:path";
import { request, stateOn } from "./request.js";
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
  return { ...s, ask, state: (more) => stateOn(s.port, more) };
}

test("one answer has all of it: the issues, what waits for the person, the projects, and when they looked last", async () => {
  const s = await boot({ config: { github: { kind: "local" } } });
  const state = await s.state({ visit: 5 });
  assert.deepEqual(state.issues.map((i) => [i.key, i.state, i.need.text, i.need.item.n, i.can]), [["#2", "needs", "Which name?", 14, ["answer", "drop"]]]);
  assert.deepEqual(state.projects.map((p) => [p.id, p.goal.text, p.branch, p.can]), [["my-app", "Flags for everybody.", "main", ["ask", "later", "pause", "unpause", "connect"]], ["sia", null, null, ["ask", "later", "pause", "unpause"]]]);
  assert.deepEqual([state.settings.lastVisit, state.settings.atOnce, Math.abs(state.now - Date.now()) < 5000], [5, 1, true]);
  assert.deepEqual([state.home.command.endsWith(` --home ${s.home}`), state.home.setup, state.home.local, state.home.viewOnly], [true, null, true, null]);
  assert.equal((await s.state()).settings.lastVisit, null);
  for (const body of ["null", "[]", {}]) assert.equal((await s.ask(body)).status, 200);
});

test("what goes on right now is a part of its own, so all the rest is not sent again for it", async () => {
  const at_work = [{ run: "a-0002", station: "Implement", now: { steps: 3, going: [{ does: "runs", about: ["Run the tests"], at: 1798271387.459 }], last: [], since: null, todo: [] } }], stations = [{ station: "implement", start: "2026-12-14T09:00:00+08:00", end: null }];
  const s = await boot({ config: { github: { kind: "local" } }, sia: { items: [], at_work }, live: { ...LIVE, runs: [{ ...LIVE.runs[0], state: "running", stations }] } });
  const state = await s.state();
  assert.deepEqual([state.issues[0].state, state.here], ["working", { "#2": { steps: 3, going: [{ does: "runs", about: ["Run the tests"], at: 1798271387459 }], last: [], since: null, todo: [] } }]);
  const { parts } = (await s.ask()).json(), have = Object.fromEntries(Object.entries(parts).map(([name, { tag }]) => [name, tag]));
  const news = (await s.ask({ have: { ...have, doing: "of before" } })).json().parts;
  assert.deepEqual([Object.keys(news), Object.keys(news).filter((name) => "value" in news[name])], [Object.keys(parts), ["doing"]]);
});

test("a project of which SIA takes no issues is told with the first answer, also while no Run is at work", async () => {
  const closed_projects = [{ name: "my-app", repo: "me/my-app", since: 1798284401, why: "me/my-app is a public repository.", settled_by: "sia project public my-app yes" }];
  const s = await boot({ config: { github: { kind: "local" } }, sia: { items: [], closed_projects, delayMs: { status: 700 } } });
  assert.deepEqual((await s.state()).projects.map((p) => [p.id, p.closed]), [["my-app", { since: 1798284401000, repo: "me/my-app", why: "me/my-app is a public repository.", settledBy: "project public my-app yes" }], ["sia", null]]);
});

test("a program whose login does not work, and what repairs it, is told with the first answer", async () => {
  const held_programs = [{ name: "cursor", label: "Cursor", kind: "login", why: "The login of Cursor does not work", until: null, settled_by: "sia cursor-login" }];
  const s = await boot({ config: { github: { kind: "local" } }, sia: { items: [], held_programs } });
  const { settings } = await s.state();
  assert.deepEqual([settings.loggedOut, settings.paused, settings.held], [true, false, [{ name: "cursor", kind: "login", why: "The login of Cursor does not work", until: null, settledBy: "cursor-login" }]]);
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
  const state = await s.state();
  assert.deepEqual([state.issues.map((i) => i.key), state.trouble.map((t) => [t.what, t.since, t.soon])], [["#2"], [["runs", Date.parse(LIVE.generated_at), undefined], ["issues", null, true]]]);
});
