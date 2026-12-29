// The person's moves on an Order, and the pause: what a click sends, what `sia` gets, and what the state says then. The fakes only.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { chmodSync, copyFileSync, existsSync, readFileSync, readdirSync, renameSync, rmSync } from "node:fs";
import { join } from "node:path";
import { request, stateOn } from "./request.js";
import { put, start, tempDir } from "./start.js";
import { stateFrom } from "../src/state.js";
import { createStore } from "../src/store.js";
import { find } from "../src/work.js";

const BIN = tempDir("sia-fakes-");
put(join(BIN, "node"), `#!/bin/sh\nexec "${process.execPath}" "$@"\n`);
for (const name of ["gh", "sia"]) copyFileSync(new URL(`./fakes/${name}.cjs`, import.meta.url), join(BIN, name));
for (const name of ["node", "gh", "sia"]) chmodSync(join(BIN, name), 0o755);
process.env.PATH = `${BIN}:/usr/bin:/bin`;

const closing = [];
after(() => Promise.all(closing.map((close) => close())));

const LIVE = { generated_at: "2026-12-14T10:00:00+08:00", records: "read", window: { start: "2026-12-14T09:00:00+08:00", end: "2026-12-14T10:00:00+08:00" }, agencies: ["sia", "my-app"], seats: [{ id: 1, harness: "cursor", state: "idle", segments: [] }], runs: [], older_runs: [], orders: [] };
const issue = (number, more = {}) => ({ number, title: `T${number}`, body: `B${number}`, labels: ["project:my-app"], state: "open", blocked_by: [], ...more });
const lock = { project: "my-app", locked_at: "2026-12-14T08:00:00+08:00" };
const FILES = {
  "local-queue.json": { next: 7, prs: {}, issues: { 1: issue(1, { state: "closed", state_reason: "not_planned" }), 2: issue(2), 3: issue(3), 4: issue(4) } },
  "items.json": { 2: { approved: true, lock }, 3: { approved: true, lock } },
};
const LOCAL = { github: { kind: "local" } };
const GITHUB = { github: { kind: "gh", repo: "me/orders" } };

async function boot({ config = LOCAL, sia = {}, gh = {}, files = FILES, waitMs } = {}) {
  const root = tempDir();
  const script = (next) => put(join(BIN, "sia-script.json"), next);
  script(sia);
  put(join(BIN, "gh-script.json"), gh);
  for (const f of ["sia-calls.jsonl", "sia-orders.jsonl", "gh-calls.jsonl"]) rmSync(join(BIN, f), { force: true });
  put(join(root, "live.json"), LIVE);
  for (const [file, content] of Object.entries(files)) put(join(root, "sia-home/kernel/state", file), content);
  const s = await start({ root, config: { parallel_attempts: 2, projects: { "my-app": { repo: "me/my-app" } }, ...config }, settings: { liveJson: join(root, "live.json"), exportSeconds: 0, siaBin: join(BIN, "sia") }, more: { ...(waitMs && { waitMs }) } });
  closing.push(s.close);
  const post = async (path, body = {}) => {
    const r = await request(s.port, { method: "POST", path: `/api/${path}`, body, headers: { Origin: `http://127.0.0.1:${s.port}`, "Content-Type": "application/json" } });
    return { status: r.status, ...r.json() };
  };
  const said = () => (existsSync(join(BIN, "sia-calls.jsonl")) ? readFileSync(join(BIN, "sia-calls.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l)) : []), calls = () => said().map((c) => c.argv.slice(2));
  const ran = () => calls().filter((a) => !["inbox", "status"].includes(a[0]) && a.at(-1) !== "--help");
  const state = (more) => stateOn(s.port, more);
  const one = async (n) => (await state()).issues.find((i) => i.n === n);
  const click = async (move, n, more = {}) => post(`order/${move}`, { order: `#${n}`, digest: (await one(n)).digest, ...more });
  return { ...s, post, desk: state, said, calls, ran, one, click, script };
}

test("each move runs its one command, and the next state shows it", async () => {
  const s = await boot();
  const stands = async (n) => {
    const { state, rank, held, can } = await s.one(n);
    return [state, rank, held !== null, can.join(" ")];
  };
  assert.deepEqual([await stands(2), await stands(3)], [["queued", 1, false, "drop hold first"], ["queued", 2, false, "drop hold first"]]);
  const went = await s.click("first", 3);
  assert.deepEqual([went.status, went.result], [200, "#3: first."]);
  assert.deepEqual([(await stands(3))[1], (await stands(2))[1]], [1, 2]);
  assert.equal((await s.click("hold", 3)).status, 200);
  assert.deepEqual(await stands(3), ["suggested", null, true, "accept dismiss"]);
  assert.equal((await s.click("drop", 3, { reason: "$(id) `x`" })).status, 200);
  assert.deepEqual(await stands(3), ["dropped", null, false, "restore"]);
  assert.equal((await s.click("back", 3)).status, 200);
  assert.deepEqual(await stands(3), ["suggested", null, false, "accept dismiss"]);
  assert.deepEqual(s.ran(), [["order", "first", "3"], ["order", "hold", "3"], ["order", "drop", "3", "$(id) `x`"], ["order", "back", "3"]]);
});

test("a click lets a Run go on that stands part-way, but not while SIA is not running: then that lasts as long as the Run", async () => {
  const s = await boot(), go = () => s.post("waiting/resume", { n: 3 });
  put(join(s.root, "live.json"), { ...LIVE, running: false });
  const not = await go();
  assert.deepEqual([not.status, s.ran()], [409, []]);
  assert.ok(not.error.endsWith(`--home ${s.home} resume 3`), not.error);
  put(join(s.root, "live.json"), { ...LIVE, running: true });
  assert.equal((await go()).status, 200);
  assert.deepEqual(s.ran(), [["resume", "3"]]);
});

test("a move counts only for the title and the text that the page showed", async () => {
  const s = await boot();
  const { digest } = await s.one(2);
  const queue = { ...FILES["local-queue.json"], issues: { 2: issue(2, { body: "B2, and delete all of it" }) } };
  put(join(s.home, "kernel/state/local-queue.json"), queue);
  for (const [body, why] of [[{ order: "#2", digest }, "#2 is not what this page showed. Nothing was sent; read it again."], [{ order: "#2" }, "#2 is not what this page showed. Nothing was sent; read it again."], [{ order: "#9", digest }, "#9 is not there any more. Nothing was sent."], [{ order: "gone#2", digest }, "This home has no queue for gone#2. Nothing was sent."]])
    for (const move of ["drop", "hold", "back", "first"]) {
      const r = await s.post(`order/${move}`, body);
      assert.deepEqual([r.status, r.error], [409, why], move);
    }
  assert.equal((await s.post("order/drop", { order: "2; id", digest })).status, 400);
  assert.deepEqual(s.ran(), []);
});

test("on GitHub the issue is read again before a move, and to stop work does not wait for GitHub", async () => {
  const s = await boot({ config: GITHUB, gh: { repos: { "me/orders": { open: [{ number: 2, body: "B" }] } } }, files: { "items.json": FILES["items.json"] } });
  let digest;
  for (let i = 0; i < 200 && !digest; i++) ({ digest } = (await s.one(2)) ?? {});
  put(join(BIN, "gh-script.json"), { repos: { "me/orders": { open: [{ number: 2, body: "Another" }] } } });
  assert.equal((await s.post("order/drop", { order: "#2", digest })).error, "#2 is not what this page showed. Nothing was sent; read it again.");
  put(join(BIN, "gh-script.json"), { repos: { "me/orders": { error: "HTTP 401: Bad credentials" } } });
  assert.equal((await s.post("order/first", { order: "#2", digest })).error, "#2 could not be read again: HTTP 401: Bad credentials. Nothing was sent.");
  assert.deepEqual(s.ran(), []);
  await s.post("order/hold", { order: "#2", digest });
  assert.deepEqual(s.ran(), [["order", "hold", "2"]]);
});

test("a refusal of SIA's comes back in its own words", async () => {
  const no = "#2 is in work. To stop it, write `sia order hold 2`.";
  const s = await boot({ sia: { refuse: { order: no, pause: "SIA is paused already." } } });
  assert.deepEqual(await s.click("first", 2), { status: 502, error: no });
  assert.deepEqual(await s.post("pause", { paused: true }), { status: 502, error: "SIA is paused already." });
  assert.equal((await s.one(2)).state, "queued");
});

test("a SIA from before the moves is asked once what it knows, and again when another Kernel answers for the home", async () => {
  const s = await boot({ sia: { oldOrders: true } });
  assert.deepEqual([(await s.one(2)).can, (await s.desk()).projects[0].can], [[], ["ask", "later", "unpause", "connect"]]);
  for (const [path, body] of [["order/drop", { order: "#2", digest: (await s.one(2)).digest }], ["pause", { paused: true }]]) assert.match((await s.post(path, body)).error, /^This SIA is too old for that/);
  assert.equal((await s.post("pause", { paused: false })).status, 200, "every SIA knows `sia unpause`");
  assert.deepEqual([s.ran(), s.calls().filter((a) => a[0] === "order").length], [[["unpause"]], 1]);
  s.script({});
  assert.deepEqual((await s.one(2)).can, []);
  put(join(s.home, "kernel/kernels/current.json"), { version: "k2" });
  assert.deepEqual([(await s.one(2)).can, (await s.one(2)).can], [["drop", "hold", "first"], ["drop", "hold", "first"]]);
  assert.equal(s.calls().filter((a) => a[0] === "order").length, 2);
});

test("the pause is the person's own, with the reason and since when, and ends on their word", async () => {
  const s = await boot();
  const paused = async () => (await s.desk()).settings.paused;
  assert.equal(await paused(), false);
  assert.equal((await s.post("pause", { paused: true, why: "Holidays" })).status, 200);
  const { by, since, why } = await paused();
  assert.deepEqual([by, why, Math.abs(since - Date.now()) < 5000], ["you", "Holidays", true]);
  put(join(s.home, "kernel/state/paused.json"), "{oops");
  assert.deepEqual(await paused(), { by: "you", since: null, why: null }, "the file being there is the pause");
  assert.equal((await s.post("pause", { paused: false })).status, 200);
  assert.equal(await paused(), false);
  assert.deepEqual(s.ran(), [["pause", "Holidays"], ["unpause"]]);
});

const ORDER = { repo: "my-app", where: null, title: "Add a flag", body: "What: a flag" };

test("half an emoji in what a person wrote reaches SIA as “�”, and all the rest of it as it is", async () => {
  const s = await boot(), halves = "a \ud83d b \ude00 c \udc80 😀", whole = "a \ufffd b \ufffd c \ufffd 😀";
  assert.equal((await s.post("pause", { paused: true, why: halves })).status, 200);
  assert.equal((await s.click("drop", 2, { reason: halves })).status, 200);
  assert.equal((await s.post("waiting/order", { ...ORDER, title: halves, body: halves })).order, "#7", "SIA's list has it with the same words");
  assert.deepEqual(s.ran().slice(0, 2), [["pause", whole], ["order", "drop", "2", whole]]);
  const { title, body } = JSON.parse(readFileSync(join(BIN, "sia-orders.jsonl"), "utf8"));
  assert.deepEqual([title, body], [whole, whole]);
});

test("an Order whose text cannot be written for SIA did not reach it, and the page says so at once", async () => {
  const s = await boot(), aside = `${s.state}-aside`;
  renameSync(s.state, aside);
  const { status, error, unsure } = await s.post("waiting/order", ORDER);
  assert.deepEqual([status, unsure, s.ran()], [502, undefined, []]);
  assert.match(error, /^Its text could not be written to .*\/state: No such file or directory$/);
  renameSync(aside, s.state);
  assert.equal((await s.post("waiting/order", ORDER)).order, "#7");
  assert.deepEqual(readdirSync(s.state).filter((f) => f.startsWith("order-")), [], "and SIA has the text now, so the file is gone");
});

test("a yes approves with the person's note, and what is asked for is approved as it was filed, or waits for a yes", async () => {
  const s = await boot();
  assert.deepEqual([(await s.one(4)).can, (await s.desk()).projects[0].can], [["accept", "dismiss"], ["ask", "later", "pause", "unpause", "connect"]]);
  assert.equal((await s.click("approve", 4, { note: "Only on phones." })).status, 200);
  assert.equal((await s.one(4)).state, "queued");
  assert.equal((await s.post("order/approve", { order: "#3", digest: (await s.one(4)).digest })).status, 409);
  assert.deepEqual(await s.post("waiting/order", { ...ORDER, approve: true }), { status: 200, result: "Approved: #7.", order: "#7" });
  assert.equal((await s.one(7)).state, "queued");
  assert.deepEqual(s.ran().map((a) => a.filter((x) => !x.startsWith("--body-file"))), [["approve", "4", "--note", "Only on phones."], ["order", "add", "--project=my-app", "--title=Add a flag"], ["approve", "7"]]);

  s.script({ refuse: { approve: "Order #8 has no \"Done when\"." } });
  const half = await s.post("waiting/order", { ...ORDER, approve: true });
  assert.deepEqual(half, { status: 502, order: "#8", error: "It is filed as #8, and it waits for a yes: SIA did not start it. Order #8 has no \"Done when\"." });
  assert.equal((await s.one(8)).state, "suggested");
  assert.equal((await s.post("waiting/order", ORDER)).order, "#9");
  assert.deepEqual([(await s.one(9)).state, s.ran().at(-1)[0]], ["suggested", "order"], "kept for later, it asks SIA for no yes");
});

test("in a home on GitHub nothing that is asked for a folder on this computer goes there, also when the settings name no queue for it", async () => {
  const s = await boot({ config: { ...GITHUB, projects: { shop: { repo: "local/shop", folder: "/home/ann/shop" } } }, files: {}, gh: { issues: [] } });
  assert.deepEqual(await s.post("waiting/order", { ...ORDER, repo: "shop", where: null, approve: true }), { status: 200, result: "Approved: shop#1.", order: "shop#1" });
  const [i] = (await s.desk()).issues.filter((x) => x.project === "shop");
  assert.deepEqual([i.label, i.state, i.title, i.url ?? null], ["shop#1", "queued", ORDER.title, null]);
  assert.equal((await s.post("order/hold", { order: "shop#1", digest: i.digest })).status, 200);
  assert.deepEqual(s.ran().map((a) => a.filter((x) => !x.startsWith("--body-file"))), [["order", "add", "--project=shop", `--title=${ORDER.title}`], ["approve", "shop#1"], ["order", "hold", "shop#1"]]);
  assert.doesNotMatch(readFileSync(join(BIN, "gh-calls.jsonl"), "utf8"), /"create"|shop|Add a flag/, "others may read what is there");
});

test("an older SIA approves, but knows no note: it is refused, so that no words are lost", async () => {
  const s = await boot({ sia: { oldOrders: true } });
  assert.match((await s.click("approve", 4, { note: "Only on phones." })).error, /too old/);
  assert.equal((await s.click("approve", 4)).status, 200);
  assert.deepEqual(s.ran(), [["approve", "4"]]);
});

test("moves that come at once are carried out one after the other, and one that fails does not hold up the next", async () => {
  const s = await boot({ sia: { delayMs: { order: 60 } } });
  const digest = async (n) => (await s.one(n)).digest;
  const [two, three, four] = [await digest(2), await digest(3), await digest(4)];
  const answers = await Promise.all([s.post("order/first", { order: "#3", digest: three }), s.post("order/drop", { order: "#9", digest: two }), s.post("order/hold", { order: "#2", digest: two }), s.post("order/drop", { order: "#4", digest: four })]);
  assert.deepEqual(answers.map((r) => r.status), [200, 409, 200, 200]);
  const began = s.said().filter((c) => c.argv[2] === "order" && c.argv.at(-1) !== "--help");
  assert.deepEqual(began.map((c) => c.argv[3]).sort(), ["drop", "first", "hold"]);
  assert.ok(began.every((c, k) => !k || c.at - began[k - 1].at >= 60), `each takes 60 ms, and they came at ${began.map((c) => c.at - began[0].at)}`);
  assert.deepEqual([(await s.one(2)).state, (await s.one(4)).state], ["suggested", "dropped"]);
});

test("a page gets only the parts that are not what it has, and a page from before this server is told to load again", async () => {
  const s = await boot(), ask = async (have) => { const { status, parts, error } = await s.post("desk", { have }); return parts ? Object.entries(parts) : [status, error]; };
  const first = await ask({}), have = Object.fromEntries(first.map(([name, { tag }]) => [name, tag]));
  assert.ok(first.every(([, part]) => /^[0-9a-f]{64}$/.test(part.tag) && "value" in part && "error" in part));
  const news = async () => (await ask(have)).filter(([name, part]) => "value" in part && !name.startsWith("folders:")).map(([name]) => name); // a look at the folders ends when it ends
  assert.deepEqual(await news(), []);
  await s.click("hold", 2);
  assert.deepEqual(await news(), ["approvals:sia"]);
  for (const before of [null, "x", ["x"]]) assert.deepEqual(await ask(before), [409, "SIA's page was updated. Load it again to go on; what you wrote stays."]);
});

/** The store of a page on this server. Its time goes fifty times as fast, so that an Undo lasts 180 ms. */
async function page(s) {
  const t0 = Date.now();
  const ask = async (path, { body }) => {
    const { status, ...said } = await s.post(path.slice("/api/".length), body);
    return { ok: status === 200, status, json: async () => said };
  };
  const later = (f, ms) => {
    const timer = setTimeout(f, ms / 50).unref(); // the page reads for as long as it is open
    return () => clearTimeout(timer);
  };
  const store = createStore({ ask: stateFrom(ask), later, now: () => t0 + (Date.now() - t0) * 50 });
  await store.seen(true);
  const until = async (wanted) => {
    for (let i = 0; i < 400 && !wanted(store.state); i++) await new Promise((ok) => setTimeout(ok, 10));
    assert.ok(wanted(store.state), JSON.stringify(store.state.moves));
  };
  return { store, state: store.state, until, one: (n) => find(store.state, { project: "my-app", n }) };
}

test("the server keeps what became of a move, for a page that did not hear it", async () => {
  const s = await boot({ sia: { delayMs: { pause: 700 }, refuse: { order: "SIA is updating itself." } } });
  const became = async (...moves) => (await s.desk({ moves })).became;
  await s.click("drop", 2, { move: "m-drop" });
  const pause = s.post("pause", { paused: true, move: "m-pause" });
  await new Promise((ok) => setTimeout(ok, 150));
  assert.deepEqual(await became("m-drop", "m-pause", "never", "__proto__", 7), { "m-drop": { status: 502, error: "SIA is updating itself." }, "m-pause": null });
  await pause;
  assert.deepEqual(await became("m-pause"), { "m-pause": { status: 200, result: "Paused." } });
  assert.equal((await s.desk()).became, undefined, "nobody asked");
  assert.ok(!s.ran().flat().some((a) => a.includes("m-")), "SIA does not get the name");
});

test("a command that takes too long is told apart from one that SIA refused", async () => {
  const s = await boot({ waitMs: 400, sia: { delayMs: { pause: 3000 } } });
  const { status, unsure, error } = await s.post("pause", { paused: true });
  assert.deepEqual([status, unsure, error], [504, true, "sia pause did not finish in 0.4 seconds"]);
  s.script({ delayMs: { order: 3000 } });
  const filed = await s.post("waiting/order", { repo: "my-app", where: null, title: "Print", body: "On paper" });
  assert.deepEqual([filed.status, filed.unsure], [504, true]);
});

test("the page and the server together: click, undo, click, sent, refused, asked for, paused", async () => {
  const s = await boot();
  const p = await page(s);
  p.store.act("drop", { project: "my-app", n: 2 }).undo();
  p.store.act("hold", { project: "my-app", n: 2 });
  p.store.act("first", { project: "my-app", n: 3 });
  assert.deepEqual([p.one(2).state, p.one(3).rank], ["suggested", 1]);
  await p.until((state) => !state.moves.length);
  assert.deepEqual([s.ran(), p.one(2).state, p.one(2).held !== null, p.one(2).can, p.one(3).rank], [[["order", "hold", "2"], ["order", "first", "3"]], "suggested", true, ["accept", "dismiss"], 1]);

  p.store.act("dismiss", { project: "my-app", n: 4, text: "Not this year" });
  put(join(s.home, "kernel/state/local-queue.json"), { ...FILES["local-queue.json"], issues: { ...FILES["local-queue.json"].issues, 4: issue(4, { body: "Another text" }) } });
  await p.until((state) => state.moves[0]?.phase === "failed" && p.one(4).ask === "Another text"); // the refusal comes with the next reading, or just before it
  assert.deepEqual([p.one(4).state, p.one(4).ask, p.one(4).move.text, p.one(4).move.why], ["suggested", "Another text", "Not this year", "#4 is not what this page showed. Nothing was sent; read it again."]);
  p.store.act("dismiss", { project: "my-app", n: 4, text: p.one(4).move.text });
  await p.until((state) => !state.moves.length);
  assert.deepEqual([p.one(4).state, s.ran().at(-1)], ["dropped", ["order", "drop", "4", "Not this year"]]);

  p.store.act("ask", { project: "my-app", title: "Print a list", ask: "On paper." });
  await p.until((state) => !state.moves.length);
  assert.deepEqual([p.one(7).title, p.one(7).state], ["Print a list", "queued"]);

  const { undo } = p.store.act("pause", { text: "Holidays" });
  await p.until((state) => !state.moves.length);
  assert.deepEqual([p.state.settings.paused.by, p.state.settings.paused.why], ["you", "Holidays"]);
  assert.equal(undo(), false);
  p.store.act("unpause");
  await p.until((state) => !state.moves.length);
  assert.deepEqual([p.state.settings.paused, s.ran().slice(-2)], [false, [["pause", "Holidays"], ["unpause"]]]);
});
