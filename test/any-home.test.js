// The console on somebody else's SIA home: started with the home alone, no settings file. Fake `sia` and `gh` only.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { copyFileSync, chmodSync, writeFileSync, readFileSync, existsSync, rmSync } from "node:fs";
import { join } from "node:path";
import { request, stateOn } from "./request.js";
import { start, tempDir } from "./start.js";

const NODE_DIR = tempDir("sia-node-");
writeFileSync(join(NODE_DIR, "node"), `#!/bin/sh\nexec "${process.execPath}" "$@"\n`, { mode: 0o755 });
const BIN = tempDir("sia-fakes-");
const SIA_DIR = tempDir("sia-clone-");
const install = (name, dir) => {
  copyFileSync(new URL(`./fakes/${name}.cjs`, import.meta.url), join(dir, name));
  chmodSync(join(dir, name), 0o755);
  return join(dir, name);
};
install("gh", BIN);
const SIA = install("sia", SIA_DIR);
/** A PATH with nothing but node, the system's own folders, and the fakes asked for: `gh` of this machine is out of reach. */
const pathWith = (...dirs) => [...dirs, NODE_DIR, "/usr/bin", "/bin"].join(":");

const lines = (file) => (existsSync(file) ? readFileSync(file, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l)) : []);
/** Without `status`: the state asks for it by itself, beside its answer, so one can come from the test before. */
const siaCalls = () => lines(join(SIA_DIR, "sia-calls.jsonl")).map((c) => c.argv.slice(2)).filter((a) => a[0] !== "status");
const siaOrders = () => lines(join(SIA_DIR, "sia-orders.jsonl"));
const ghCalls = () => lines(join(BIN, "gh-calls.jsonl")).map((c) => c.argv);
function fresh({ sia = {} } = {}) {
  for (const f of ["sia-calls.jsonl", "sia-orders.jsonl", "sia-done.json"]) rmSync(join(SIA_DIR, f), { force: true });
  rmSync(join(BIN, "gh-calls.jsonl"), { force: true });
  writeFileSync(join(SIA_DIR, "sia-script.json"), JSON.stringify(sia));
  writeFileSync(join(BIN, "gh-script.json"), "{}");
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

test("a home on GitHub: an Order goes to the repository SIA reads, with the project's label", async () => {
  fresh();
  const s = await boot(GITHUB);
  assert.equal((await desk(s)).projects.find((p) => p.id === "sia").goal.repo, "me/goal");
  assert.equal((await post(s.port, "/api/waiting/order", { repo: "my-app", where: "me/orders", title: "t", body: "b" })).status, 200);
  assert.deepEqual(ghCalls().filter((a) => a[1] === "create"), [["issue", "create", "--repo=me/orders", "--title=t", "--body=b", "--label=project:my-app"]]);
});

test("where the home keeps its own issues, an Order for a repository on GitHub stays here, and goes to GitHub only when its project has a queue of its own", async () => {
  fresh();
  const s = await boot({ github: { kind: "local" }, projects: { app: { repo: "me/app" }, site: { repo: "me/site", queue: "own" } } });
  assert.deepEqual((await desk(s)).projects.map((p) => [p.id, p.place.where]), [["app", null], ["site", "me/site"], ["sia", null]]);
  const file = async (repo, where) => (await post(s.port, "/api/waiting/order", { repo, where, title: "t", body: "b" })).status;
  assert.deepEqual([await file("app", null), siaOrders().map((o) => o.project), ghCalls().filter((a) => a[1] === "create")], [200, ["app"], []]);
  assert.deepEqual([await file("site", "me/site"), siaOrders().length, ghCalls().filter((a) => a[1] === "create")], [200, 1, [["issue", "create", "--repo=me/site", "--title=t", "--body=b"]]]);
  assert.deepEqual([await file("app", "me/app"), await file("site", null)], [409, 409], "never elsewhere than the form said");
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

test("a machine without gh: the page is told so in plain words", async () => {
  fresh();
  const bare = await boot(GITHUB, { path: pathWith() });
  let said = "";
  for (let i = 0; i < 100 && !/gh program/.test(said); i++) said = (await desk(bare)).trouble.map((t) => t.text).join("\n"); // the first answer does not wait for GitHub
  assert.match(said, /issues of SIA itself and my-app could not be read: the gh program is not on this computer|issues of my-app and SIA itself could not be read: the gh program is not on this computer/);
  const order = await post(bare.port, "/api/waiting/order", { repo: "my-app", where: "me/orders", title: "t", body: "b" });
  assert.deepEqual([order.status, order.json().error], [502, "the gh program is not on this computer"]);
  const { status, error, command } = (await post(bare.port, "/api/connect/repositories", {})).json(), onMac = process.platform === "darwin";
  assert.equal(status ?? 502, 502);
  assert.match(error, onMac ? /the gh program is not on this computer\. It comes from https:\/\/cli\.github\.com\.$/ : /Install it from https:\/\/cli\.github\.com, and then type `gh auth login` in a terminal\.$/);
  assert.equal(command, onMac ? "brew install gh && gh auth login" : "");
});

test("the data of a home named at the start is that home's own", async () => {
  fresh();
  const s = await boot(LOCAL, { path: process.env.PATH });
  for (let i = 0; i < 300 && !existsSync(join(s.state, "live.json")); i++) await new Promise((r) => setTimeout(r, 20));
  const live = (await request(s.port, { path: "/data/live.json" })).json();
  assert.deepEqual([live.agencies, live.records, live.warnings.length], [["sia", "my-app"], "none", 1]);
});
