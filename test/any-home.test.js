// The console on somebody else's SIA home: started with the home alone, no settings file. Fake `sia`, `gh` and `claude` only.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, copyFileSync, chmodSync, writeFileSync, readFileSync, existsSync, rmSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { request, stateOn } from "./request.js";
import { start } from "./start.js";

const NODE_DIR = realpathSync(mkdtempSync(join(tmpdir(), "sia-node-")));
writeFileSync(join(NODE_DIR, "node"), `#!/bin/sh\nexec "${process.execPath}" "$@"\n`, { mode: 0o755 });
const BIN = realpathSync(mkdtempSync(join(tmpdir(), "sia-fakes-")));
const SIA_DIR = realpathSync(mkdtempSync(join(tmpdir(), "sia-clone-")));
const install = (name, dir) => {
  copyFileSync(new URL(`./fakes/${name}.cjs`, import.meta.url), join(dir, name));
  chmodSync(join(dir, name), 0o755);
  return join(dir, name);
};
for (const name of ["claude", "gh"]) install(name, BIN);
const SIA = install("sia", SIA_DIR);
/** A PATH with nothing but node, the system's own folders, and the fakes asked for: `gh` and `claude` of this machine are out of reach. */
const pathWith = (...dirs) => [...dirs, NODE_DIR, "/usr/bin", "/bin"].join(":");

const lines = (file) => (existsSync(file) ? readFileSync(file, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l)) : []);
/** Without `status`: the state asks for it by itself, beside its answer, so one can come from the test before. */
const siaCalls = () => lines(join(SIA_DIR, "sia-calls.jsonl")).map((c) => c.argv.slice(2)).filter((a) => a[0] !== "status");
const siaOrders = () => lines(join(SIA_DIR, "sia-orders.jsonl"));
const ghCalls = () => lines(join(BIN, "gh-calls.jsonl")).map((c) => c.argv);
const leaderCalls = () => lines(join(BIN, "claude-calls.jsonl"));
const block = (o) => "```sia-proposal\n" + JSON.stringify(o) + "\n```";
function fresh({ sia = {}, reply = "ok" } = {}) {
  for (const f of ["sia-calls.jsonl", "sia-orders.jsonl", "sia-done.json"]) rmSync(join(SIA_DIR, f), { force: true });
  for (const f of ["gh-calls.jsonl", "claude-calls.jsonl"]) rmSync(join(BIN, f), { force: true });
  writeFileSync(join(SIA_DIR, "sia-script.json"), JSON.stringify(sia));
  writeFileSync(join(BIN, "gh-script.json"), JSON.stringify({ goal: "# Goal", issues: [] }));
  writeFileSync(join(BIN, "claude-script.json"), JSON.stringify({ sessionId: "11111111-2222-4333-8444-555555555555", reply, delayMs: 0, exitCode: 0 }));
}

const LOCAL = { github: { kind: "local" }, projects: { "my-app": { repo: "local/my-app" } } };
const GITHUB = { github: { kind: "gh", repo: "me/orders" }, picking: { goal_repo: "me/goal" }, projects: { "my-app": { repo: "me/my-app" } } };

const servers = [];
after(() => Promise.all(servers.map((s) => s.close())));
async function boot(config, { path = pathWith(BIN), sia = SIA, settings = null } = {}) {
  const before = process.env.PATH;
  process.env.PATH = path;
  try {
    const s = await start({ config, settings, argv: sia ? ["--sia", sia] : [] });
    servers.push(s);
    return { ...s, set: (next) => writeFileSync(join(s.home, "kernel/config.json"), JSON.stringify(next)) };
  } finally {
    process.env.PATH = before;
  }
}
const post = (port, path, body = {}) => request(port, { method: "POST", path, body, headers: { Origin: `http://127.0.0.1:${port}`, "Content-Type": "application/json" } });
const desk = (s) => stateOn(s.port);
const say = async (s, text, project) => JSON.parse((await post(s.port, "/api/chat", { text, project })).text.trim().split("\n").at(-1)).message;

test("a home from sia start needs no settings file: its inbox and its projects are there, and GitHub is never asked", async () => {
  fresh();
  const s = await boot(LOCAL);
  const v = await desk(s);
  assert.deepEqual(v.home, { command: `${SIA} --home ${s.home}`, setup: null, local: true, chooser: true, viewOnly: null });
  assert.deepEqual([v.issues, v.trouble.filter((t) => t.what === "inbox")], [[], []]);
  assert.deepEqual(v.projects.map((p) => [p.id, p.place.where, p.goal.repo]), [["my-app", null, null], ["sia", null, null]]);
  assert.deepEqual(ghCalls(), []);
});

test("an Order on such a home is filed with sia order add; the text goes through a private file that is gone afterwards", async () => {
  fresh();
  const s = await boot(LOCAL);
  const r = await post(s.port, "/api/waiting/order", { repo: "my-app", where: null, title: "--home=/x $(id)", body: "What: `x`\nDone when: it shows" });
  assert.deepEqual([r.status, r.json()], [200, { result: "Opened: #7. It is not approved yet; to approve it, write `sia approve 7`.", order: "#7" }]);
  const [order] = siaOrders();
  assert.deepEqual([order.project, order.title, order.body, order.mode], ["my-app", "--home=/x $(id)", "What: `x`\nDone when: it shows", 0o600]);
  assert.equal(existsSync(order.file), false);
  assert.deepEqual(siaCalls(), [["order", "add", "--project=my-app", "--title=--home=/x $(id)", `--body-file=${order.file}`]]);

  await post(s.port, "/api/waiting/order", { repo: "sia", where: null, title: "t", body: "b" });
  assert.deepEqual(siaCalls()[1].slice(0, 3), ["order", "add", "--title=t"], "an Order for SIA itself names no project");
  assert.equal((await post(s.port, "/api/waiting/order", { repo: "local/my-app", title: "t", body: "b" })).status, 400);
  assert.deepEqual(ghCalls(), []);

  fresh({ sia: { fail: { order: "error: the queue is locked" } } });
  const failed = await post(s.port, "/api/waiting/order", { repo: "my-app", where: null, title: "t", body: "b" });
  assert.deepEqual([failed.status, failed.json().error], [502, "error: the queue is locked"]);
});

test("the leader on such a home is told where Orders can go, and its card is filed in the home on the click", async () => {
  fresh({ reply: `You want a flag.\n${block({ kind: "order", repo: "my-app", title: "Add a flag", body: "What: a flag" })}` });
  const s = await boot(LOCAL);
  const [card] = (await say(s, "Add a flag")).proposals;
  assert.deepEqual([card.status, card.repo, card.where, card.labels], ["open", "my-app", null, []]);
  const { argv } = leaderCalls()[0];
  const system = argv[argv.indexOf("--system-prompt") + 1];
  assert.match(system, /one of: my-app, sia/);
  assert.doesNotMatch(system, /GOAL\.md|from-owner|William2333ZZ|null/);
  assert.doesNotMatch(argv[argv.indexOf("-p") + 1], /<goal|<open-issues/);
  assert.deepEqual(siaOrders(), [], "nothing is filed before the click");
  const r = await post(s.port, `/api/proposals/${card.id}/file`);
  assert.deepEqual([r.status, r.json().proposal.status, r.json().proposal.said], [200, "filed", "Opened: #7. It is not approved yet; to approve it, write `sia approve 7`."]);
  assert.deepEqual(siaOrders().map((o) => [o.project, o.title, o.body]), [["my-app", "Add a flag", "What: a flag"]]);
  assert.deepEqual(ghCalls(), []);

  fresh({ reply: block({ kind: "note", title: "t", body: "b" }) });
  assert.match((await say(s, "note this")).proposals[0].reason, /nothing about a project on this computer goes there/);
});

test("nothing that a person wants from a folder reaches GitHub by way of the leader, and the talk about it is another one than the talk about GitHub", async () => {
  const [HERE, THERE] = ["11111111-2222-4333-8444-555555555555", "22222222-2222-4333-8444-555555555555"], now = new Date().toISOString();
  const live = join(realpathSync(mkdtempSync(join(tmpdir(), "sia-live-"))), "live.json"), runs = [["garden", "Water the tomatoes"], ["my-app", "Show the weather"]];
  writeFileSync(live, JSON.stringify({ generated_at: now, seats: runs.map(([agency, title], k) => ({ id: String(k), agency, state: "busy", current: { order: `${agency}#1`, title } })), deliverables: runs.map(([agency, title]) => ({ at: now, agency, kind: "merge", summary: `${title} is done` })) }));
  fresh();
  const s = await boot({ ...GITHUB, projects: { ...GITHUB.projects, garden: { repo: "local/garden", queue: "own" } } }, { settings: { liveJson: live, exportSeconds: 0 } });
  const says = async (sessionId, card, project) => { writeFileSync(join(BIN, "claude-script.json"), JSON.stringify({ sessionId, reply: block(card), exitCode: 0 })); return (await say(s, `Plant tomatoes, for ${project ?? "I did not say what"}`, project)).proposals[0]; };
  const note = { kind: "note", title: "Tomatoes", body: "Plant them in the garden" }, called = () => leaderCalls().at(-1).argv, after = (flag, argv = called()) => argv[argv.indexOf(flag) + 1];

  for (const [card, project] of [[note, "garden"], [{ ...note, kind: "goal" }, "garden"], [{ ...note, kind: "order", repo: "my-app" }, "garden"], [note], [{ ...note, kind: "goal" }], [note, "taken-off"]]) {
    const { id, status, reason } = await says(HERE, card, project);
    assert.deepEqual([status, /on GitHub/.test(reason)], ["invalid", true], `${card.kind} for ${project}: ${reason}`);
    assert.equal((await post(s.port, `/api/proposals/${id}/file`)).status, 409);
    assert.doesNotMatch(called().join(" "), /GOAL\.md|from-owner|<goal|<open-issues|me\/goal/);
  }
  assert.deepEqual(ghCalls().filter((a) => /goal/.test(a.join(" "))), [], "nobody read the goal and its issues for these");
  assert.equal((await says(HERE, { ...note, kind: "order", repo: "garden" }, "garden")).status, "open", "an issue of the folder's own is what it can write");
  assert.equal(after("--resume"), HERE);

  const theirs = await says(THERE, { kind: "note", title: "Weather", body: "Show it first" }, "my-app"), heard = called().join(" ");
  assert.ok(!called().includes("--resume"), "what was said about the folder is not in this talk");
  assert.match(heard, /<goal repo="me\/goal"[^]*Show the weather[^]*my-app merged: Show the weather is done/);
  assert.doesNotMatch(heard, /garden|tomatoes are|Water the/);
  assert.equal((await post(s.port, `/api/proposals/${theirs.id}/file`)).status, 200);
  await says(HERE, note, "garden");
  assert.equal(after("--resume"), HERE);
  await says(THERE, note, "my-app");
  assert.equal(after("--resume"), THERE);
  assert.match(JSON.stringify(ghCalls()), /Weather/);
  assert.doesNotMatch(JSON.stringify(ghCalls()), /garden|tomato/i);
});

test("half an emoji in a card of the leader is “�” in the Order that the home keeps", async () => {
  fresh({ reply: block({ kind: "order", repo: "my-app", title: "Moods \ud83d", body: "What: moods \ud83d" }) });
  const s = await boot(LOCAL), [card] = (await say(s, "Add moods")).proposals;
  assert.equal((await post(s.port, `/api/proposals/${card.id}/file`)).json().proposal.status, "filed");
  assert.deepEqual(siaOrders().map((o) => [o.title, o.body]), [["Moods \ufffd", "What: moods \ufffd"]]);
});

test("a home on GitHub: an Order goes to the repository SIA reads, with the project's label; nothing goes to a place the home no longer names", async () => {
  fresh({ reply: block({ kind: "order", repo: "my-app", title: "t", body: "b" }) });
  const s = await boot(GITHUB);
  assert.equal((await desk(s)).projects.find((p) => p.id === "sia").goal.repo, "me/goal");
  const [card, again] = [(await say(s, "one")).proposals[0], (await say(s, "two")).proposals[0]];
  assert.deepEqual([card.where, card.labels], ["me/orders", ["project:my-app"]]);
  assert.equal((await post(s.port, `/api/proposals/${card.id}/file`)).status, 200);
  const created = () => ghCalls().filter((a) => a[1] === "create");
  assert.deepEqual(created(), [["issue", "create", "--repo=me/orders", "--title=t", "--body=b", "--label=project:my-app"]]);

  s.set({ ...GITHUB, github: { kind: "gh", repo: "me/other" } });
  const refused = await post(s.port, `/api/proposals/${again.id}/file`);
  assert.equal(refused.status, 409);
  assert.match(refused.json().error, /me\/orders is no longer/);
  assert.equal(created().length, 1);
});

test("an Order goes only where the form said: when the home sends it elsewhere by now, nothing is filed", async () => {
  fresh();
  const s = await boot(GITHUB);
  const order = (over) => post(s.port, "/api/waiting/order", { repo: "my-app", where: "me/orders", title: "t", body: "b", ...over });
  s.set({ ...GITHUB, github: { kind: "gh", repo: "me/other" } });
  const moved = await order();
  assert.equal(moved.status, 409);
  assert.match(moved.json().error, /now go to me\/other, not to me\/orders/);
  assert.equal((await order({ where: undefined })).status, 409, "a page that does not say where");
  s.set(LOCAL);
  assert.equal((await order()).status, 409);
  assert.deepEqual([ghCalls().filter((a) => a[1] === "create"), siaOrders()], [[], []]);
  assert.equal((await order({ where: null })).status, 200);
});

test("settings that name no repository get none by default", async () => {
  fresh();
  const s = await boot({}, { settings: { exportSeconds: 0 } });
  const v = await desk(s);
  assert.deepEqual(v.projects.map((p) => [p.place, p.goal.repo]).filter(([place, goal]) => place || goal), []);
  assert.doesNotMatch(JSON.stringify(v), /William2333ZZ/);
});

test("without SIA's own program the console says how to name it, and runs nothing", async () => {
  fresh();
  const s = await boot(LOCAL, { sia: null });
  const { setup, command } = (await desk(s)).home;
  assert.match(setup.text, /where SIA's own program is/);
  assert.deepEqual([setup.command, command], [`python3 server/main.py --home ${s.home} --sia ~/sia`, null]);
  for (const [action, body] of [["answer", { n: 1, text: "x" }], ["order", { repo: "my-app", where: null, title: "t", body: "b" }]]) {
    const r = await post(s.port, `/api/waiting/${action}`, body);
    assert.equal(r.status, 409, action);
    assert.match(r.json().error, /where SIA's own program is/);
  }
  assert.deepEqual([siaCalls(), siaOrders()], [[], []]);

  const github = await boot(GITHUB, { sia: null });
  assert.match((await desk(github)).home.setup.text, /where SIA's own program is/);
  assert.equal((await post(github.port, "/api/waiting/order", { repo: "my-app", where: "me/orders", title: "t", body: "b" })).status, 200, "an Order on GitHub needs only gh");
});

test("a machine without gh or claude: the page is told so in plain words", async () => {
  fresh();
  const bare = await boot(GITHUB, { path: pathWith() });
  let said = "";
  for (let i = 0; i < 100 && !/gh program/.test(said); i++) said = (await desk(bare)).trouble.map((t) => t.text).join("\n"); // the first answer does not wait for GitHub
  assert.match(said, /issues of SIA itself and my-app could not be read: the gh program is not on this computer|issues of my-app and SIA itself could not be read: the gh program is not on this computer/);
  const order = await post(bare.port, "/api/waiting/order", { repo: "my-app", where: "me/orders", title: "t", body: "b" });
  assert.deepEqual([order.status, order.json().error], [502, "the gh program is not on this computer"]);
  assert.equal((await request(bare.port, { path: "/api/chat" })).json().leader, false);

  const full = await boot(GITHUB);
  assert.equal((await request(full.port, { path: "/api/chat" })).json().leader, true);
});

test("the data of a home named at the start is that home's own: kept with its chat", async () => {
  fresh();
  const s = await boot(LOCAL, { path: process.env.PATH });
  for (let i = 0; i < 300 && !existsSync(join(s.state, "live.json")); i++) await new Promise((r) => setTimeout(r, 20));
  const live = (await request(s.port, { path: "/data/live.json" })).json();
  assert.deepEqual([live.agencies, live.records, live.warnings.length], [["sia", "my-app"], "none", 1]);
});
