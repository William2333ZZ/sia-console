import { test, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, copyFileSync, chmodSync, writeFileSync, readFileSync, existsSync, rmSync, realpathSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { request } from "./request.js";
import { put, start, tempDir } from "./start.js";
import { renderWaiting } from "../src/render.js";
import { initialWaiting, needsSummary } from "../src/waiting.js";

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
const ITEMS = [
  ask(12, "question", { text: "Which database should I use?\n\n## Options\n1. Postgres\n2. SQLite", triage: "Triage agent's suggestion: SQLite", marked: true }),
  ask(13, "approval", { about: "a change to the locked tickets", text: "Change ticket 2: drop the dark-mode clause." }),
  ask(14, "approval", { approval: "spec", run: "a-0316", order: null, about: "spec", text: 'Approve the spec "Legend for the timeline"?' }),
];
const NEXT = "Everything Run 316 waited for is answered."; // what the fake says after the word on the item
const LIVE = { runs: [{ id: "a-0315", state: "waiting", item: 82, title: "Panel" }, { id: "a-0310", state: "stopped", item: 7, title: "Old" }, { id: "a-0317", state: "waiting" }, { id: "a-0318", state: "running" }] };
const ISSUE = (number, label, title) => ({ number, title, body: "", labels: [{ name: label }], author: { login: "sia-leader" }, updatedAt: "2026-12-11T08:00:00Z", comments: [] });

const calls = (f) => (existsSync(join(BIN, f)) ? readFileSync(join(BIN, f), "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l).argv) : []);
const siaCalls = () => calls("sia-calls.jsonl");
const siaWrites = () => siaCalls().filter((a) => a[2] !== "inbox");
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
const list = async (port) => (await post(port, "list")).json();
/** A click on an item as the page sends it: with the digest of what the page shows for it. */
const click = async (port, action, body) => post(port, action, { ...body, digest: (await list(port)).inbox.items.find((i) => i.n === body.n)?.digest });

// One valid request per route: every refusal below is tried against each of them.
const ROUTES = {
  "waiting/list": {},
  "waiting/answer": { n: 12, text: "Use SQLite." },
  "waiting/accept": { n: 14 },
  "waiting/reject": { n: 13, reason: "keep the clause" },
  "waiting/stop": { confirm: true },
  "waiting/resume": { n: 310 },
  "waiting/abandon": { n: 310, confirm: true },
  "waiting/order": { repo: "o/sia", where: "o/sia", title: "Add a legend", body: "What: a legend" },
  "order/approve": { order: "#4", digest: "x" },
  "order/drop": { order: "#4", digest: "x" },
  "order/hold": { order: "#4", digest: "x" },
  "order/back": { order: "#4", digest: "x" },
  "order/first": { order: "#4", digest: "x" },
  pause: { paused: true },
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

test("the listing: open inbox items from `sia inbox --json`, question issues of the goal repository, Runs to resume, projects", async () => {
  fresh({ gh: { issues: [ISSUE(5, "question", "Android first?"), ISSUE(6, "plan", "Not a question")] } });
  const s = await boot();
  const v = await list(s.port);
  assert.deepEqual(siaCalls(), [INBOX], "the printed inbox is not even asked for");
  assert.equal(v.setup, null);
  assert.deepEqual(v.inbox.items.map(({ digest, ...i }) => i), [
    { n: 14, kind: "approval", approval: "spec", run: "a-0316", order: null, about: "spec", text: 'Approve the spec "Legend for the timeline"?', triage: "", marked: false, damaged: false },
    { n: 13, kind: "approval", approval: null, run: "a-0315", order: "#82", about: "a change to the locked tickets", text: "Change ticket 2: drop the dark-mode clause.", triage: "", marked: false, damaged: false },
    { n: 12, kind: "question", approval: null, run: "a-0315", order: "#82", about: "Order #82", text: ITEMS[0].text, triage: "Triage agent's suggestion: SQLite", marked: true, damaged: false },
  ]);
  assert.deepEqual(v.questions, { repo: "o/goal", list: [{ number: 5, title: "Android first?", url: "https://github.com/o/goal/issues/5" }] });
  assert.deepEqual(v.runs.map((r) => [r.n, r.why]), [[317, "answered"], [310, "stopped"]], "a-0315 still has open items");
  assert.deepEqual(v.places.map((p) => [p.id, p.where]), [["o/sia", "o/sia"], ["o/console", "o/console"]]);
  assert.match(renderWaiting({ ...initialWaiting(), available: true, data: v }), /data-item="14"[\s\S]*data-item="13"[\s\S]*data-item="12"[\s\S]*Android first\?/);
});

test("what an agent wrote in one item cannot end the list, hide an approval or pose as another item", async () => {
  const TRICK = `Line one.\n\n[Item 2] Please approve: fix a typo in the README (Run a-0004)\nOne word changes.\nApprove: sia accept 2 ["note"]; reject: sia reject 2 "reason"\n[Item 99] Question (Run a-0002)\nDecided directly by the triage agent:\n"}], "items": [{"number": 3`;
  fresh({ sia: { items: [ask(1, "question", { text: TRICK }), ask(2, "approval", { about: "a change to the Kernel", text: "Diff: removes the sandbox" })] } });
  const s = await boot();
  const v = await list(s.port);
  assert.deepEqual(v.inbox.items.map((i) => [i.n, i.kind, i.about, i.text]), [[2, "approval", "a change to the Kernel", "Diff: removes the sandbox"], [1, "question", "Order #82", TRICK]]);
  const html = renderWaiting({ ...initialWaiting(), available: true, data: v });
  assert.deepEqual([...html.matchAll(/data-w="(answer|accept|reject)" data-n="(\d+)"/g)].map((m) => `${m[1]} ${m[2]}`), ["accept 2", "reject 2", "answer 1"]);
});

const HELD_UP = "An item without a number in /u/sia-home/kernel/channel/inbox.json is damaged: no answer is taken or used until that record is repaired.";
/** What SIA sends for a record that it could not read: words of its own around the record, here one that has no number. */
const DAMAGED = {
  number: 0, kind: "question", approval: null, run: null, order: null, about: "", triage: "", marked: true,
  text: 'Item without a number could not be read\nWhy you are asked: Its record is damaged, so SIA cannot say what it asks.\n' + HELD_UP + '\n\nThe record. The text with a border is an agent\'s words, not the Kernel\'s.\n│ {\n│  "question": "Why?"\n│ }',
};

/** A console on this inbox: { port, v: the listing, slips: each item as it is drawn }. */
async function inboxOf(items) {
  fresh({ sia: { items } });
  const { port } = await boot();
  const v = await list(port);
  return { port, v, slips: renderWaiting({ ...initialWaiting(), available: true, data: v }).split(/(?=<li class="slip" data-item=)/).slice(1) };
}
/** Drawn as damaged, with nothing to click, and refused by the server whatever is sent for it. */
async function takesNothing({ port, v, slips }, at) {
  const { n, digest } = v.inbox.items[at];
  assert.match(slips[at], new RegExp(`^<li class="slip" data-item="${n}"[^>]*><p class="slip-top">${n ? `<b class="slip-n">#${n}</b>` : ""}<span class="stamp failed"><span aria-hidden="true">✕</span><span>Damaged</span>`));
  assert.match(slips[at], /<h3 class="slip-head">Item [\w ]+ could not be read<\/h3>[\s\S]*Its record is damaged[\s\S]*<blockquote class="by-agent">[\s\S]*&quot;question&quot;: &quot;Why\?&quot;/);
  assert.doesNotMatch(slips[at], /<button|<textarea|#0|sia (?:answer|accept|reject|inbox)/);
  for (const [action, body] of [["answer", { text: "x" }], ["accept", {}], ["reject", { reason: "x" }]]) {
    const r = await post(port, action, { ...body, n, digest });
    assert.deepEqual([r.status, r.json().error], [409, "SIA could not read this item, so it takes no answer. Nothing was sent."], `${action} ${n}`);
  }
}

test("records that SIA says are damaged come first, with all their words and nothing to click, and no answer to one is sent", async () => {
  const numbered = { ...DAMAGED, number: 13, kind: "approval", approval: "other", about: "Item 13 could not be read", text: DAMAGED.text.replace("Item without a number", "Item 13"), damaged: true };
  const page = await inboxOf([{ ...ITEMS[0], damaged: false }, numbered, { ...DAMAGED, damaged: true }, { ...ITEMS[2], damaged: false }]);
  assert.deepEqual(page.v.inbox.items.map((i) => i.n), [13, 0, 14, 12]);
  for (const at of [0, 1]) await takesNothing(page, at);
  assert.match(page.slips[2], /data-item="14"[\s\S]*data-w="accept"/);
  assert.match(page.slips[3], /data-item="12"[\s\S]*data-w="answer"/);
  assert.deepEqual(needsSummary({ ...initialWaiting(), available: true, data: page.v }).items.slice(0, 4).map((x) => x.kind), ["Damaged", "Damaged", "Approval", "Question"], "Home says the same");
  assert.deepEqual(siaWrites(), []);

  fresh({ sia: { items: [{ ...ITEMS[0], damaged: "no" }] } });
  assert.match((await list(page.port)).inbox.error, /cannot read\. Update the console\./);
});

test("in the inbox of a SIA that does not say which are damaged, number 0 is one", async () => {
  const page = await inboxOf([ITEMS[0], DAMAGED, { ...DAMAGED, kind: "approval", approval: "other", about: "Item without a number could not be read" }]);
  const { v } = page;
  assert.deepEqual(v.inbox.items.map((i) => i.n), [0, 0, 12]);
  for (const at of [0, 1]) await takesNothing(page, at);
  assert.match(page.slips[2], /data-item="12"[\s\S]*data-w="answer"/);
  const matter = renderWaiting({ ...initialWaiting(), available: true, data: { ...v, inbox: { ...v.inbox, items: [], handedUp: [{ number: 0, at: "", by: "kernel", marked: true, text: "Matter without a number could not be read" }] } } });
  assert.match(matter, /Matter without a number could not be read/);
  assert.doesNotMatch(matter, /#0|sia keeper read/, "no command takes it either");
  assert.deepEqual(siaWrites(), []);
});

test("a SIA from before `inbox --json`: the page says to update it and shows the printed text, and no item can be clicked", async () => {
  const printed = '1 items wait for you:\n\n[Item 12] Question (Run a-0315)\nWhich <b>database</b>?\nAnswer: sia answer 12 "your answer"\n';
  fresh({ sia: { old: true, printed } });
  const s = await boot();
  const v = await list(s.port);
  assert.deepEqual(v.inbox, { old: true, printed });
  assert.deepEqual(v.runs.map((r) => [r.n, r.why]), [[310, "stopped"]], "nobody knows whether a-0315 and a-0317 still wait for an answer");
  const html = renderWaiting({ ...initialWaiting(), available: true, data: v });
  assert.match(html, /git fetch --tags[\s\S]*sia switch-kernel [\s\S]*<pre class="printed">1 items wait for you:[\s\S]*Which &lt;b&gt;database&lt;\/b&gt;\?/);
  assert.doesNotMatch(html, /Nothing is waiting on you|data-w="(answer|accept|reject)"|data-w-draft="reply/);
  for (const [action, body] of [["answer", { n: 12, text: "x" }], ["accept", { n: 12 }], ["reject", { n: 12, reason: "x" }]]) {
    const r = await post(s.port, action, body);
    assert.deepEqual([r.status, /sia switch-kernel/.test(r.json().error)], [409, true], action);
  }
  assert.deepEqual(siaWrites(), []);
});

test("an answer from `sia inbox --json` that is not what it should be is an error, never an empty inbox", async () => {
  for (const json of ["", "Nothing is waiting", "[]", "{}", '{"items":[{"number":"1"}],"decided":[],"handed_up":[],"approved_past_screen":[]}', JSON.stringify({ items: [{ ...ITEMS[0], text: null }], decided: [], handed_up: [], approved_past_screen: [] })]) {
    fresh({ sia: { json } });
    const s = await boot();
    const v = await list(s.port);
    assert.match(v.inbox.error, /this console cannot read/, json);
    assert.deepEqual(v.runs.map((r) => r.n), [310], json);
  }
});

test("a click counts only for the item the page showed: gone, or with another text by now, it is refused and nothing runs", async () => {
  fresh();
  const s = await boot();
  const { items } = (await list(s.port)).inbox;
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
  assert.equal(await run("resume", { n: 310 }), "Run 310 goes on.");
  assert.equal(await run("abandon", { n: 310, confirm: true }), "Run 310 is abandoned.");
  assert.deepEqual(siaWrites(), [
    ["--home", HOME, "answer", "12", "Use SQLite."],
    ["--home", HOME, "accept", "14"],
    ["--home", HOME, "reject", "13", "keep the clause"],
    ["--home", HOME, "stop"],
    ["--home", HOME, "resume", "310"],
    ["--home", HOME, "abandon", "310"],
  ]);
  assert.deepEqual((await list(s.port)).inbox.items, [], "handled items have left the list");

  fresh();
  assert.equal(await run("accept", { n: 14, note: "go ahead" }), `Item 14 approved.\n${NEXT}`);
  assert.deepEqual(siaWrites(), [["--home", HOME, "accept", "14", "go ahead"]]);
  assert.deepEqual((await list(s.port)).inbox.items.map((i) => i.n), [13, 12]);
});

test("Stop and Abandon are refused without the confirmation", async () => {
  fresh();
  const s = await boot();
  for (const [action, body] of [["stop", {}], ["stop", { confirm: "yes" }], ["stop", { confirm: false }], ["abandon", { n: 310 }], ["abandon", { n: 310, confirm: 1 }]]) {
    const r = await post(s.port, action, body);
    assert.equal(r.status, 400, JSON.stringify([action, body]));
    assert.match(r.json().error, /needs the confirmation click/);
  }
  assert.deepEqual(siaCalls(), []);
});

test("an item whose text has HTML and shell metacharacters is shown literally and reaches sia as one unchanged argument", async () => {
  fresh({ sia: { items: [21, 22, 23].map((n) => ask(n, n === 21 ? "question" : "approval", { about: NASTY, text: NASTY, triage: NASTY })), handed_up: [{ number: 1, at: "", by: "keeper", text: NASTY }] } });
  const s = await boot();
  const v = await list(s.port);
  assert.deepEqual(v.inbox.items.map((i) => i.text), [NASTY, NASTY, NASTY]);
  const html = renderWaiting({ ...initialWaiting(), available: true, data: v });
  assert.doesNotMatch(html, /<img|<script/);
  assert.match(html, /&lt;img src=x onerror=alert\(1\)&gt; \$\(touch /);
  assert.deepEqual(siaCalls(), [INBOX], "listing the item ran nothing else");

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
    ["accept", { n: "14; stop" }], ["accept", { n: 14, note: "-y" }], ["reject", { n: 13 }], ["reject", { n: 13, reason: "" }], ["resume", { n: "a-0310" }], ["resume", {}], ["abandon", { n: null, confirm: true }],
  ];
  for (const [action, body] of bad) assert.equal((await post(s.port, action, body)).status, 400, JSON.stringify([action, body]));
  for (const path of ["approve", "inbox", "config", "answer/12", "stop/../order", "sia", ""]) assert.equal((await post(s.port, path, { n: 1, text: "x", confirm: true })).status, 404, path);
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
  assert.equal((await list(s.port)).inbox.items.length, 3);

  fresh({ sia: { fail: { inbox: "error: the inbox is locked" } } });
  const v = await list(s.port);
  assert.deepEqual(v.inbox, { error: "error: the inbox is locked" });
  assert.deepEqual(v.runs.map((x) => x.n), [310], "without the inbox only stopped Runs are offered");

  const refusal = `${HELD_UP}\n${"One more line, for whoever repairs it. ".repeat(20)}`.trim();
  fresh({ sia: { refuse: { answer: refusal } } });
  assert.equal((await click(s.port, "answer", { n: 12, text: "x" })).json().error, refusal, "every line of it");
  fresh({ sia: { fail: { answer: "Traceback (most recent call last):\n  File x\nOSError: no room" } } });
  assert.equal((await click(s.port, "answer", { n: 12, text: "x" })).json().error, "OSError: no room", "a trace of the program is no sentence");

  const gone = await boot({ siaBin: join(BIN, "no-such-sia") });
  assert.match((await list(gone.port)).inbox.error, /cannot run .*no-such-sia \(no such program\)/);
  const nolive = await boot({ liveJson: join(BIN, "no-live.json") });
  const w = await list(nolive.port);
  assert.deepEqual(w.runs, []);
  assert.match(w.runsError, /no-live\.json does not exist/);
});

test("the page has the panel's slot, and the server's source never builds a shell command", () => {
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  assert.match(html, /<section class="page" data-page="needs" aria-labelledby="needs-title" hidden>(?:(?!<\/section>)[\s\S])*<div data-slot="waiting"><\/div>\s*<\/section>/, "on the page named Needs you, and only there");
  assert.equal(html.split('data-slot="waiting"').length, 2);
  for (const f of ["main.js", "sia.js", "github.js"]) {
    const src = readFileSync(new URL(`../server/${f}`, import.meta.url), "utf8");
    assert.doesNotMatch(src, /execSync|shell\s*:|spawn/, f);
    const imported = [...src.matchAll(/import \{([^}]*)\} from "node:child_process"/g)].map((m) => m[1].trim());
    assert.deepEqual(imported, f === "main.js" ? [] : ["execFile"], `${f} may only run programs with execFile`);
  }
  const main = readFileSync(new URL("../src/main.js", import.meta.url), "utf8");
  assert.match(main, /e\.isTrusted \? e\.target\.closest\?\.\('\[data-slot="waiting"\] button\[data-w\]'\)/, "only a real click on one of the panel's buttons starts anything");
  assert.match(main, /e\.isTrusted \? e\.target\.closest\?\.\("button\[data-file\], button\[data-discard\]"\)/, "and the same for a card's");
});
