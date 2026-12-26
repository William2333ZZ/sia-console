import { test, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, copyFileSync, chmodSync, writeFileSync, readFileSync, existsSync, rmSync, realpathSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { request } from "./request.js";
import { put, start, tempDir } from "./start.js";
import { uiOf } from "./page-state.js";
import { readInbox } from "../server/inbox.js";
import { shell } from "../src/shell.js";
import { after as drawn } from "../src/work.js";

// Fake `sia`, `gh` and `claude` only. `gh` and `claude` go first on PATH; `sia` is reached through the settings file.
const BIN = realpathSync(mkdtempSync(join(tmpdir(), "sia-fakes-")));
for (const name of ["claude", "gh", "sia"]) {
  copyFileSync(new URL(`./fakes/${name}.cjs`, import.meta.url), join(BIN, name));
  chmodSync(join(BIN, name), 0o755);
}
process.env.PATH = `${BIN}:${process.env.PATH}`;
assert.equal(execFileSync("sh", ["-c", "command -v claude; command -v gh; command -v sia"], { encoding: "utf8" }), `${BIN}/claude\n${BIN}/gh\n${BIN}/sia\n`);

const ROOT = tempDir("sia-srv-");
const HOME = join(ROOT, "sia-home");
const NASTY = `<img src=x onerror=alert(1)> $(touch ${BIN}/pwned) ; \`touch ${BIN}/pwned\` && echo "hi" | cat > ${BIN}/pwned 'q' \\ & <script>fetch('/api/waiting/stop')</script>`;
const ask = (number, kind, over = {}) => ({ number, kind, run: "a-0315", order: "#82", about: "Order #82", text: "Which?", triage: "", ...over });
const EXAMPLES = JSON.parse(readFileSync(new URL("./change-examples.json", import.meta.url), "utf8")), CHANGE = EXAMPLES.usual.change;
const ITEMS = [
  ask(12, "question", { text: "Which database should I use?\n\n## Options\n1. Postgres\n2. SQLite", triage: "Triage agent's suggestion: SQLite", marked: true }),
  ask(13, "approval", { about: "a change to the locked tickets", text: "Change ticket 2: drop the dark-mode clause.", change: CHANGE }),
  ask(14, "approval", { approval: "spec", run: "a-0316", order: null, about: "spec", text: 'Approve the spec "Legend for the timeline"?' }),
];
const NEXT = "Everything Run 316 waited for is answered."; // what the fake says after the word on the item
const LIVE = { runs: [{ id: "a-0315", state: "waiting", item: 82, title: "Panel" }, { id: "a-0310", state: "stopped", item: 7, title: "Old" }, { id: "a-0317", state: "waiting" }, { id: "a-0318", state: "running" }] };
const ISSUE = (number, label, title) => ({ number, title, body: "", labels: [{ name: label }], author: { login: "sia-leader" }, updatedAt: "2026-12-11T08:00:00Z", comments: [] });

const calls = (f) => (existsSync(join(BIN, f)) ? readFileSync(join(BIN, f), "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l).argv) : []);
/** Without `status`: the state asks for it by itself, beside its answer, so one can come from the test before. */
const siaCalls = () => calls("sia-calls.jsonl").filter((a) => a[2] !== "status");
const siaWrites = () => siaCalls().filter((a) => a[2] !== "inbox" && a.at(-1) !== "--help");
const INBOX = ["--home", HOME, "inbox", "--json"];
const ghCreates = () => calls("gh-calls.jsonl").filter((a) => a[0] === "issue" && a[1] === "create");
function fresh({ sia = {}, gh = {} } = {}) {
  for (const f of ["sia-calls.jsonl", "sia-done.json", "gh-calls.jsonl", "claude-calls.jsonl", "pwned"]) rmSync(join(BIN, f), { force: true });
  writeFileSync(join(BIN, "sia-script.json"), JSON.stringify({ items: ITEMS, ...sia }));
  writeFileSync(join(BIN, "gh-script.json"), JSON.stringify({ goal: "# Goal", issues: [], ...gh }));
}

const servers = [];
after(() => Promise.all(servers.map((s) => s.close())));
async function boot(settings = {}) {
  const liveJson = put(join(ROOT, "live.json"), LIVE);
  const s = await start({ root: ROOT, settings: { goalRepo: "o/goal", orderRepos: ["o/sia", "o/console"], liveJson, siaBin: join(BIN, "sia"), exportSeconds: 0, ...settings } });
  servers.push(s);
  return s;
}

const post = (port, action, body = {}, headers = {}) => request(port, { method: "POST", path: `/api/waiting/${action}`, body, headers: { Origin: `http://127.0.0.1:${port}`, "Content-Type": "application/json", ...headers } });
/** The state of the page, and the open items as it shows them: what waits, each with { n, digest, takes }. */
const desk = async (port) => (await request(port, { method: "POST", path: "/api/desk", body: {}, headers: { Origin: `http://127.0.0.1:${port}`, "Content-Type": "application/json" } })).json();
/** The page of that state at an address, with every long text read out. */
const page = (state, hash = "#/", key = "") => shell({ ...drawn(state, []), asOf: state.now }, uiOf(hash, { open: new Set(["w", "q", "y", "k"].map((x) => x + key)) }));
const pageOf = (state, { key }) => page(state, `#/i/${key}`, key);
const itemsOf = (state) => state.issues.filter((i) => i.need?.item);
const inbox = () => readInbox({ bin: join(BIN, "sia"), home: HOME, env: process.env });
/** A click on an item as the page sends it: with the digest of what the page shows for it. */
const click = async (port, action, body) => post(port, action, { ...body, digest: (await inbox()).items.find((i) => i.n === body.n)?.digest });

// One valid request per route: every refusal below is tried against each of them.
const ROUTES = {
  changes: { run: "a-0315" },
  "waiting/answer": { n: 12, text: "Use SQLite." },
  "waiting/accept": { n: 14 },
  "waiting/reject": { n: 13, reason: "keep the clause" },
  "waiting/stop": { confirm: true },
  "waiting/start": { confirm: true },
  "waiting/resume": { n: 310 },
  "waiting/order": { repo: "o/sia", where: "o/sia", title: "Add a legend", body: "What: a legend" },
  "order/approve": { order: "#4", digest: "x" },
  "order/drop": { order: "#4", digest: "x" },
  "order/hold": { order: "#4", digest: "x" },
  "order/back": { order: "#4", digest: "x" },
  "order/first": { order: "#4", digest: "x" },
  pause: { paused: true },
  "connect/folder": {},
  "connect/repositories": {},
  "connect/look": { target: "/p/my-app", check: "true" },
  "connect/try": { name: "my-app" },
  "connect/remove": { name: "my-app" },
  connect: { target: "/p/my-app", check: "true", steps: [] },
};

for (const [route, body] of Object.entries(ROUTES)) {
  test(`${route}: a request without the page's Origin is refused and runs nothing`, async () => {
    fresh();
    const s = await boot();
    const path = `/api/${route}`;
    const raw = (headers, sent = body) => request(s.port, { method: "POST", path, body: sent, headers: { "Content-Type": "application/json", ...headers } });
    const Origin = `http://127.0.0.1:${s.port}`;
    assert.equal((await raw({})).status, 403, "no Origin");
    assert.equal((await raw({ Origin: "http://evil.com" })).status, 403, "another site");
    assert.equal((await raw({ Origin: "null" })).status, 403, "a sandboxed frame");
    assert.equal((await raw({ Origin, Host: "evil.com" })).status, 403, "another Host");
    assert.equal((await raw({ Origin, "Content-Type": "text/plain" })).status, 415, "a plain form post");
    assert.equal((await raw({ Origin }, "{oops")).status, 400, "not JSON");
    assert.equal((await request(s.port, { path, headers: { Origin } })).status, 405, "GET");
    assert.deepEqual(siaCalls(), [], "sia was never run");
    assert.deepEqual(calls("gh-calls.jsonl"), [], "gh was never run");
  });
}

test("the inbox is read from `sia inbox --json` alone, newest first, and the page shows each item with its words and its own answers", async () => {
  fresh({ gh: { issues: [ISSUE(5, "question", "Android first?")] } });
  const s = await boot();
  const state = await desk(s.port);
  assert.deepEqual(siaCalls().filter((a) => a[2] === "inbox"), [INBOX], "the printed inbox is not even asked for");
  assert.deepEqual((await inbox()).items.map(({ digest, ...i }) => i), [
    { n: 14, kind: "approval", approval: "spec", run: "a-0316", order: null, about: "spec", text: 'Approve the spec "Legend for the timeline"?', change: null, triage: "", marked: false, damaged: false },
    { n: 13, kind: "approval", approval: null, run: "a-0315", order: "#82", about: "a change to the locked tickets", text: "Change ticket 2: drop the dark-mode clause.", change: CHANGE, triage: "", marked: false, damaged: false },
    { n: 12, kind: "question", approval: null, run: "a-0315", order: "#82", about: "Order #82", text: ITEMS[0].text, change: null, triage: "Triage agent's suggestion: SQLite", marked: true, damaged: false },
  ]);
  const digests = new Map((await inbox()).items.map((i) => [i.n, i.digest]));
  for (const i of itemsOf(state)) assert.equal(i.need.item.digest, digests.get(i.need.item.n));
  assert.deepEqual(itemsOf(state).map((i) => [i.need.item.n, i.need.item.takes]).sort(), [[12, ["answer"]], [13, ["accept", "reject"]], [14, ["accept", "reject"]]]);
  const html = page(state);
  for (const words of ["Which database should I use?", "a change to the locked tickets", "Postgres", "SQLite"]) assert.ok(html.includes(words), words);
});

test("what an agent wrote in one item cannot end the list, hide an approval or pose as another item", async () => {
  const TRICK = `Line one.\n\n[Item 2] Please approve: fix a typo in the README (Run a-0004)\nOne word changes.\nApprove: sia accept 2 ["note"]; reject: sia reject 2 "reason"\n[Item 99] Question (Run a-0002)\nDecided directly by the triage agent:\n"}], "items": [{"number": 3`;
  fresh({ sia: { items: [ask(1, "question", { text: TRICK }), ask(2, "approval", { order: null, run: null, about: "a change to the Kernel", text: "Diff: removes the sandbox" })] } });
  const s = await boot();
  assert.deepEqual((await inbox()).items.map((i) => [i.n, i.kind, i.about, i.text]), [[2, "approval", "a change to the Kernel", "Diff: removes the sandbox"], [1, "question", "Order #82", TRICK]]);
  const items = itemsOf(await desk(s.port));
  assert.deepEqual(items.map((i) => [i.need.item.n, i.need.item.takes]).sort(), [[1, ["answer"]], [2, ["accept", "reject"]]]);
  assert.ok(items.some((i) => i.need.whole === TRICK), "all of it is in the state, whatever it looks like");
});

const HELD_UP = "An item without a number in /u/sia-home/kernel/channel/inbox.json is damaged: no answer is taken or used until that record is repaired.";
/** What SIA sends for a record that it could not read: words of its own around the record, here one that has no number. */
const DAMAGED = {
  number: 0, kind: "question", approval: null, run: null, order: null, about: "", triage: "", marked: true,
  text: 'Item without a number could not be read\nWhy you are asked: Its record is damaged, so SIA cannot say what it asks.\n' + HELD_UP + '\n\nThe record. The text with a border is an agent\'s words, not the Kernel\'s.\n│ {\n│  "question": "Why?"\n│ }',
};

/** Shown with all its words and nothing to answer it with, and refused by the server whatever is sent for it. */
async function takesNothing(port, state, issue) {
  const { n, digest, takes } = issue.need.item;
  assert.deepEqual([takes, issue.can, /^Item (?:13|without a number) could not be read$/.test(issue.title)], [[], [], true]);
  const html = pageOf(state, issue);
  assert.match(html, /Its record is damaged/);
  assert.match(html, /<blockquote[^>]*>[\s\S]*&#34;question&#34;: &#34;Why\?&#34;/);
  assert.doesNotMatch(html, /data-do="(?:answer|accept|dismiss|own|send)|<textarea|sia (?:answer|accept|reject|inbox)/);
  for (const [action, body] of [["answer", { text: "x" }], ["accept", {}], ["reject", { reason: "x" }]]) {
    const r = await post(port, action, { ...body, n, digest });
    assert.deepEqual([r.status, r.json().error], [409, "SIA could not read this item, so it takes no answer. Nothing was sent."], `${action} ${n}`);
  }
}

test("records that SIA says are damaged come first, with all their words and nothing to click, and no answer to one is sent", async () => {
  const numbered = { ...DAMAGED, number: 13, kind: "approval", approval: "other", about: "Item 13 could not be read", text: DAMAGED.text.replace("Item without a number", "Item 13"), damaged: true };
  fresh({ sia: { items: [{ ...ITEMS[0], damaged: false }, numbered, { ...DAMAGED, damaged: true }, { ...DAMAGED, damaged: true }, { ...ITEMS[2], damaged: false }] } });
  const { port } = await boot();
  assert.deepEqual((await inbox()).items.map((i) => i.n), [13, 0, 0, 14, 12]);
  const state = await desk(port), items = itemsOf(state), broken = items.filter((i) => i.need.item.n === 0 || i.need.item.n === 13);
  assert.equal(new Set(items.map((i) => i.key)).size, 5, "each has a page of its own, also two without a number");
  assert.equal(broken.length, 3);
  for (const issue of broken) await takesNothing(port, state, issue);
  assert.deepEqual(items.filter((i) => !broken.includes(i)).map((i) => i.need.item.takes.length).sort(), [1, 2]);
  assert.deepEqual(siaWrites(), []);

  fresh({ sia: { items: [{ ...ITEMS[0], damaged: "no" }] } });
  await assert.rejects(inbox(), /cannot read\. Update the console\./);
});

test("in the inbox of a SIA that does not say which are damaged, number 0 is one", async () => {
  fresh({ sia: { items: [ITEMS[0], DAMAGED, { ...DAMAGED, kind: "approval", approval: "other", about: "Item without a number could not be read" }], handed_up: [{ number: 0, at: "", by: "kernel", marked: true, text: "Matter without a number could not be read" }] } });
  const { port } = await boot();
  assert.deepEqual((await inbox()).items.map((i) => i.n), [0, 0, 12]);
  const state = await desk(port);
  for (const issue of itemsOf(state).filter((i) => i.need.item.n === 0)) await takesNothing(port, state, issue);
  const matter = state.issues.find((i) => i.key.startsWith("matter:"));
  assert.deepEqual([matter.title, matter.can, matter.need.item], ["Matter without a number could not be read", [], null]);
  assert.deepEqual(siaWrites(), []);
});

test("a SIA from before `inbox --json`: the page says to update it, and no item can be clicked", async () => {
  fresh({ sia: { old: true, printed: "1 items wait for you:\n\n[Item 12] Question (Run a-0315)\n" } });
  const s = await boot();
  const state = await desk(s.port);
  assert.match(state.trouble.find((t) => t.what === "inbox").text, /could not be read: This SIA is too old[\s\S]*git fetch --tags[\s\S]*sia switch-kernel /);
  assert.deepEqual(itemsOf(state), []);
  for (const [action, body] of [["answer", { n: 12, text: "x" }], ["accept", { n: 12 }], ["reject", { n: 12, reason: "x" }]]) {
    const r = await post(s.port, action, body);
    assert.deepEqual([r.status, /sia switch-kernel/.test(r.json().error)], [409, true], action);
  }
  assert.deepEqual(siaWrites(), []);
});

test("an answer from `sia inbox --json` that is not what it should be is an error, never an empty inbox", async () => {
  for (const json of ["", "Nothing is waiting", "[]", "{}", '{"items":[{"number":"1"}],"handed_up":[]}', JSON.stringify({ items: [{ ...ITEMS[0], text: null }], handed_up: [] })]) {
    fresh({ sia: { json } });
    const s = await boot();
    assert.match((await desk(s.port)).trouble.find((t) => t.what === "inbox").text, /this console cannot read/, json);
  }
});

test("what a request changes goes through as SIA says it, and a change of another shape is an error", async () => {
  const says = (change) => { fresh({ sia: { items: [{ ...ITEMS[1], change }] } }); return inbox().then((x) => x.items[0].change); };
  for (const [name, { change }] of [...Object.entries(EXAMPLES), ["none", { change: null }]]) assert.deepEqual(await says(change), change, name);
  const it = (more) => [{ ...CHANGE[0], ...more }], line = (...pieces) => it({ lines: [{ far: false, pieces }] }), stays = { how: "stays", text: "x" }, comes = { how: "in", text: "x" };
  const old = { of: "approved", says: [], whole: true, parts: [{ under: ["Done when"], how: "stays", was: null, pieces: [comes] }] };
  for (const change of [[], CHANGE[0], [old], [CHANGE[0], null], it({ of: "before" }), it({ says: null }), it({ lines: null }), it({ lines: [], says: [] }), it({ lines: [[comes]] }), it({ lines: [{ pieces: [stays] }] }), it({ lines: [{ far: true, pieces: [stays, comes] }] }), line(), line({ how: "moved", text: "x" }), line({ how: "in" }), line({ how: "in", text: "One.\nTwo." }), line(stays, { how: "in", text: "" })]) await assert.rejects(says(change), /this console cannot read/, JSON.stringify(change));
});

test("what SIA would answer comes with the inbox; a SIA that does not say it is no fault, and an advice that is not understood or has no reason costs only itself", async () => {
  const yes = { item: 14, order: null, answer: "yes", why: "It only adds a legend.", alone: "", at: "2026-12-26T18:00:00+08:00" }, no = { ...yes, item: null, order: "o/console#4", answer: "no", alone: "It changes the locked tickets." };
  const says = (advice) => { fresh({ sia: { advice } }); return inbox(); };
  const before = await says(undefined), now = await says([yes, no]);
  assert.deepEqual([before.advice, now.advice], [[], [yes, no]]);
  assert.deepEqual(now.items, before.items, "a click on an item counts whatever SIA would answer");
  const { port } = await boot();
  const state = await desk(port), spec = itemsOf(state).find((i) => i.need.item.n === 14);
  assert.deepEqual([spec.advice, state.trouble.filter((t) => t.what === "inbox")], [{ answer: "yes", why: yes.why, alone: "", at: Date.parse(yes.at) }, []]);
  const { why, ...without } = yes;
  for (const advice of [null, {}, "yes", [null], [without], [{ ...yes, item: "14" }], [{ ...yes, item: null }], [{ ...yes, answer: "later" }], [{ ...yes, why: null }], [{ ...yes, why: " \n" }], [{ ...yes, alone: true }], [{ ...yes, alone: null }], [{ ...yes, at: 5 }]]) assert.deepEqual(await says(advice), before, JSON.stringify(advice));
  assert.deepEqual((await says([{ ...yes, answer: "later" }, no, { ...no, order: 4 }])).advice, [no], "the others stay");
});

test("a request that changes a very long Order hides no other", async () => {
  const lines = Array(60_000).fill({ far: false, pieces: [{ how: "stays", text: "" }] }), change = ["approved", "now"].map((of) => ({ of, says: [], lines }));
  fresh({ sia: { items: ITEMS.map((i) => ({ ...i, change })) } });
  assert.equal((await inbox()).items.length, 3);
});

test("a click counts only for the item the page showed: gone, or with another text by now, it is refused and nothing runs", async () => {
  fresh();
  const s = await boot();
  const { items } = await inbox();
  const digest = (n) => items.find((i) => i.n === n).digest;
  assert.match(digest(14), /^[0-9a-f]{64}$/);
  assert.equal(new Set(items.map((i) => i.digest)).size, 3);
  const refused = async (action, body, why) => {
    const r = await post(s.port, action, body);
    assert.equal(r.status, 409, JSON.stringify([action, body]));
    assert.match(r.json().error, why);
  };
  await refused("accept", { n: 14 }, /not what this page showed/);
  await refused("accept", { n: 14, digest: digest(13) }, /not what this page showed/);
  await refused("answer", { n: 99, text: "x", digest: digest(12) }, /no longer waits/);
  fresh({ sia: { items: [ITEMS[0], ITEMS[1], { ...ITEMS[2], text: "Approve the spec that removes the sandbox?" }] } });
  await refused("accept", { n: 14, digest: digest(14) }, /not what this page showed/);
  await refused("reject", { n: 14, reason: "no", digest: digest(14) }, /not what this page showed/);
  fresh({ sia: { items: [{ ...ITEMS[0], triage: "Triage agent's suggestion: Postgres" }] } });
  await refused("answer", { n: 12, text: "as suggested", digest: digest(12) }, /not what this page showed/);
  await refused("accept", { n: 14, digest: digest(14) }, /no longer waits/);
  assert.deepEqual(siaWrites(), []);
});

test("each action runs sia with exactly the expected argument list, and returns all that it said", async () => {
  fresh();
  const s = await boot();
  const run = async (action, body) => {
    const r = await click(s.port, action, body);
    assert.equal(r.status, 200, `${action}: ${r.text}`);
    return r.json().result;
  };
  assert.equal(await run("answer", { n: 12, text: "Use SQLite." }), `Item 12 answered.\n${NEXT}`);
  assert.equal(await run("accept", { n: 14 }), `Item 14 approved.\n${NEXT}`);
  assert.equal(await run("reject", { n: 13, reason: "keep the clause" }), `Item 13 not approved.\n${NEXT}`);
  assert.equal(await run("stop", { confirm: true }), "Stopped.");
  assert.equal(await run("start", { confirm: true }), "SIA works in the background now.");
  assert.equal(await run("resume", { n: 310 }), "Run 310 goes on.");
  assert.deepEqual(siaWrites(), [
    ["--home", HOME, "answer", "12", "Use SQLite."],
    ["--home", HOME, "accept", "14"],
    ["--home", HOME, "reject", "13", "keep the clause"],
    ["--home", HOME, "stop"],
    ["--home", HOME, "service", "start"],
    ["--home", HOME, "resume", "310"],
  ]);
  assert.deepEqual((await inbox()).items, [], "handled items have left the list");

  fresh();
  assert.equal(await run("accept", { n: 14, note: "go ahead" }), `Item 14 approved.\n${NEXT}`);
  assert.deepEqual(siaWrites(), [["--home", HOME, "accept", "14", "go ahead"]]);
  assert.deepEqual((await inbox()).items.map((i) => i.n), [13, 12]);
});

test("Stop and Start are refused without the confirmation", async () => {
  fresh();
  const s = await boot();
  for (const action of ["stop", "start"]) for (const body of [{}, { confirm: "yes" }, { confirm: false }]) {
    const r = await post(s.port, action, body);
    assert.equal(r.status, 400, JSON.stringify([action, body]));
    assert.match(r.json().error, /needs the confirmation click/);
  }
  assert.deepEqual(siaCalls(), []);
});

test("what SIA says when it does not start is what the person reads; one that cannot be started from here says how it is started", async () => {
  fresh({ sia: { refuse: { service: "SIA did not start: it is paused.\nIts log is /x/serve.log." } } });
  const s = await boot(), start = async () => { const r = await click(s.port, "start", { confirm: true }); return [r.status, r.json().error]; };
  assert.deepEqual(await start(), [502, "SIA did not start: it is paused.\nIts log is /x/serve.log."]);
  fresh({ sia: { oldService: true } });
  const [status, error] = await start();
  assert.equal(status, 502);
  assert.match(error, /^SIA cannot be started from here\. Start it in a terminal, and leave that open: `\S+ --home \S+ serve`$/);
});

test("an item whose text has HTML and shell metacharacters is shown literally and reaches sia as one unchanged argument", async () => {
  fresh({ sia: { items: [21, 22, 23].map((n) => ask(n, n === 21 ? "question" : "approval", { about: NASTY, text: NASTY, triage: NASTY })), handed_up: [{ number: 1, at: "", by: "keeper", text: NASTY }] } });
  const s = await boot();
  const state = await desk(s.port);
  assert.deepEqual(siaCalls().filter((a) => a.at(-1) !== "--help"), [INBOX], "showing the items ran nothing else");
  assert.equal(itemsOf(state).filter((i) => i.need.whole === NASTY).length, 3);
  for (const html of [page(state), ...state.issues.filter((i) => i.need?.whole === NASTY).map((i) => pageOf(state, i))]) {
    assert.doesNotMatch(html, /<img|<script/);
    assert.ok(html.includes("&#60;img src=x onerror=alert(1)&#62; $(touch "));
  }

  for (const [action, body] of [["answer", { n: 21, text: NASTY }], ["accept", { n: 22, note: NASTY }], ["reject", { n: 23, reason: NASTY }]]) assert.equal((await click(s.port, action, body)).status, 200, action);
  assert.deepEqual(siaWrites(), [["--home", HOME, "answer", "21", NASTY], ["--home", HOME, "accept", "22", NASTY], ["--home", HOME, "reject", "23", NASTY]]);
  const order = await post(s.port, "order", { repo: "o/console", where: "o/console", title: "t; rm -rf ~", body: NASTY });
  assert.equal(order.status, 200);
  assert.deepEqual(ghCreates(), [["issue", "create", "--repo=o/console", "--title=t; rm -rf ~", `--body=${NASTY}`]]);
  assert.equal(existsSync(join(BIN, "pwned")), false, "no shell ever saw the text");
});

test("numbers must be integers, text must be there and cannot pose as an option, and nothing outside the fixed set runs", async () => {
  fresh();
  const s = await boot();
  const bad = [
    ["answer", { n: "12", text: "x" }], ["answer", { n: 1.5, text: "x" }], ["answer", { n: -1, text: "x" }], ["answer", { text: "x" }], ["answer", { n: 12 }], ["answer", { n: 12, text: "  " }],
    ["answer", { n: 12, text: "--home /tmp/elsewhere" }], ["answer", { n: 12, text: ["a", "b"] }], ["answer", { n: 12, text: "x".repeat(8001) }], ["answer", []], ["answer", "x"],
    ["accept", { n: "14; stop" }], ["accept", { n: 14, note: "-y" }], ["reject", { n: 13 }], ["reject", { n: 13, reason: "" }], ["resume", { n: "a-0310" }], ["resume", {}],
  ];
  for (const [action, body] of bad) assert.equal((await post(s.port, action, body)).status, 400, JSON.stringify([action, body]));
  for (const path of ["approve", "list", "abandon", "inbox", "config", "answer/12", "stop/../order", "sia", ""]) assert.equal((await post(s.port, path, { n: 1, text: "x", confirm: true })).status, 404, path);
  assert.deepEqual(siaCalls(), []);
});

test("an Order is filed with gh in the chosen project's repository, without labels, and is not approved", async () => {
  fresh();
  const s = await boot();
  const r = await post(s.port, "order", { repo: "o/console", where: "o/console", title: " Add a legend ", body: "What: a legend\nDone when: it shows" });
  assert.equal(r.status, 200);
  assert.deepEqual(r.json(), { result: "Filed o/console#42. It is not approved: it has to be approved before work starts.", order: null, url: "https://github.com/o/console/issues/42" });
  assert.deepEqual(ghCreates(), [["issue", "create", "--repo=o/console", "--title=Add a legend", "--body=What: a legend\nDone when: it shows"]]);
  assert.deepEqual(calls("gh-calls.jsonl").length, 1, "one gh call: nothing approves, labels or edits");
  assert.deepEqual(siaCalls(), [], "placing an Order runs no sia command");
  for (const bad of [{ repo: "evil/repo", title: "t", body: "b" }, { repo: "o/goal", title: "t", body: "b" }, { repo: "o/sia", where: "o/sia", title: "", body: "b" }, { repo: "o/sia", where: "o/sia", title: "a\nb", body: "b" }, { repo: "o/sia", where: "o/sia", title: "t" }, { repo: ["o/sia"], title: "t", body: "b" }])
    assert.equal((await post(s.port, "order", bad)).status, 400, JSON.stringify(bad));
  assert.equal(ghCreates().length, 1);

  fresh({ gh: { createError: "HTTP 502: Bad Gateway" } });
  const failed = await post(s.port, "order", { repo: "o/sia", where: "o/sia", title: "t", body: "b" });
  assert.deepEqual([failed.status, failed.json().error], [502, "HTTP 502: Bad Gateway"]);
});

test("when sia fails, the owner is told why, and the item stays", async () => {
  fresh({ sia: { fail: { answer: "error: item 12 is not open" } } });
  const s = await boot();
  const r = await click(s.port, "answer", { n: 12, text: "x" });
  assert.deepEqual([r.status, r.json().error], [502, "error: item 12 is not open"]);
  assert.equal((await inbox()).items.length, 3);

  fresh({ sia: { fail: { inbox: "error: the inbox is locked" } } });
  await assert.rejects(inbox(), /^Error: error: the inbox is locked$/);

  const refusal = `${HELD_UP}\n${"One more line, for whoever repairs it. ".repeat(20)}`.trim();
  fresh({ sia: { refuse: { answer: refusal } } });
  assert.equal((await click(s.port, "answer", { n: 12, text: "x" })).json().error, refusal, "every line of it");
  fresh({ sia: { fail: { answer: "Traceback (most recent call last):\n  File x\nOSError: no room" } } });
  assert.equal((await click(s.port, "answer", { n: 12, text: "x" })).json().error, "OSError: no room", "a trace of the program is no sentence");

  const gone = await boot({ siaBin: join(BIN, "no-such-sia") });
  assert.match((await desk(gone.port)).trouble.find((t) => t.what === "inbox").text, /cannot run .*no-such-sia \(no such program\)/);
});

test("the server's source never builds a shell command", () => {
  for (const f of ["main.js", "sia.js", "github.js", "connect.js", "chooser.js"]) {
    const src = readFileSync(new URL(`../server/${f}`, import.meta.url), "utf8");
    assert.doesNotMatch(src, /execSync|shell\s*:|spawn/, f);
    const imported = [...src.matchAll(/import \{([^}]*)\} from "node:child_process"/g)].map((m) => m[1].trim());
    assert.deepEqual(imported, ["main.js", "connect.js"].includes(f) ? [] : ["execFile"], `${f} may only run programs with execFile`);
  }
});
