import { test, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, copyFileSync, chmodSync, writeFileSync, readFileSync, existsSync, rmSync, realpathSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { startServer } from "../server/main.js";
import { request, register } from "./request.js";
import { renderWaiting } from "../src/render.js";
import { initialWaiting } from "../src/waiting.js";

// Fake `sia`, `gh` and `claude` only. `gh` and `claude` go first on PATH; `sia` is reached through the settings file.
const BIN = realpathSync(mkdtempSync(join(tmpdir(), "sia-fakes-")));
for (const name of ["claude", "gh", "sia"]) {
  copyFileSync(new URL(`./fakes/${name}.cjs`, import.meta.url), join(BIN, name));
  chmodSync(join(BIN, name), 0o755);
}
process.env.PATH = `${BIN}:${process.env.PATH}`;
assert.equal(execFileSync("sh", ["-c", "command -v claude; command -v gh; command -v sia"], { encoding: "utf8" }), `${BIN}/claude\n${BIN}/gh\n${BIN}/sia\n`);

const HOME = "/srv/sia-home";
const NASTY = `<img src=x onerror=alert(1)> $(touch ${BIN}/pwned) ; \`touch ${BIN}/pwned\` && echo "hi" | cat > ${BIN}/pwned 'q' \\ & <script>fetch('/api/waiting/stop')</script>`;
const ITEMS = [
  { n: 12, head: "问题（工作项 console#82；尝试 a-0315）", takes: "answer", text: "Which database should I use?\n\n## Options\n1. Postgres\n2. SQLite\n  ▸ 分诊 Agent 的建议：SQLite" },
  { n: 14, head: "请批准：选活提出的工作项（尝试 a-0316）", takes: "verdict", text: 'Approve the spec "Legend for the timeline"?' },
  { n: 13, head: "请批准：修改已锁定的任务单（尝试 a-0315）", takes: "verdict", text: "Change ticket 2: drop the dark-mode clause." },
];
const DECIDED = "分诊 Agent 直接决定了的（不用你处理）：\n【分诊 7】问题（尝试 a-0300）：用哪个端口 → 8790";
const LIVE = { runs: [{ id: "a-0315", state: "waiting", item: 82, title: "Panel" }, { id: "a-0310", state: "stopped", item: 7, title: "Old" }, { id: "a-0317", state: "waiting" }, { id: "a-0318", state: "running" }] };
const ISSUE = (number, label, title) => ({ number, title, body: "", labels: [{ name: label }], author: { login: "sia-leader" }, updatedAt: "2026-12-11T08:00:00Z", comments: [] });

const calls = (f) => (existsSync(join(BIN, f)) ? readFileSync(join(BIN, f), "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l).argv) : []);
const siaCalls = () => calls("sia-calls.jsonl");
const siaWrites = () => siaCalls().filter((a) => a[2] !== "inbox");
const ghCreates = () => calls("gh-calls.jsonl").filter((a) => a[0] === "issue" && a[1] === "create");
function fresh({ sia = {}, gh = {} } = {}) {
  for (const f of ["sia-calls.jsonl", "sia-done.json", "gh-calls.jsonl", "claude-calls.jsonl", "pwned"]) rmSync(join(BIN, f), { force: true });
  writeFileSync(join(BIN, "sia-script.json"), JSON.stringify({ items: ITEMS, ...sia }));
  writeFileSync(join(BIN, "gh-script.json"), JSON.stringify({ goal: "# Goal", issues: [], ...gh }));
}

const servers = [];
after(() => Promise.all(servers.map((s) => s.close())));
async function boot(config = {}) {
  const root = mkdtempSync(join(tmpdir(), "sia-srv-"));
  const state = join(root, "state");
  mkdirSync(state, { recursive: true });
  const live = join(root, "live.json");
  writeFileSync(live, JSON.stringify(LIVE));
  writeFileSync(join(state, "config.json"), JSON.stringify({ goalRepo: "o/goal", orderRepos: ["o/sia", "o/console"], liveJson: live, siaHome: HOME, siaBin: join(BIN, "sia"), exportSeconds: 0, ...config }));
  const s = register(await startServer({ stateDir: state, port: 0 }));
  servers.push(s);
  return { ...s, state };
}

const post = (port, action, body = {}, headers = {}) => request(port, { method: "POST", path: `/api/waiting/${action}`, body, headers: { Origin: `http://127.0.0.1:${port}`, "Content-Type": "application/json", ...headers } });
const list = async (port) => (await post(port, "list")).json();

// One valid request per route: every refusal below is tried against each of them.
const ROUTES = {
  list: {},
  answer: { n: 12, text: "Use SQLite." },
  accept: { n: 14 },
  reject: { n: 13, reason: "keep the clause" },
  stop: { confirm: true },
  resume: { n: 310 },
  abandon: { n: 310, confirm: true },
  order: { repo: "o/sia", title: "Add a legend", body: "What: a legend" },
};

for (const [action, body] of Object.entries(ROUTES)) {
  test(`${action}: a request without the page's Origin is refused and runs nothing`, async () => {
    fresh();
    const s = await boot();
    const raw = (headers) => request(s.port, { method: "POST", path: `/api/waiting/${action}`, body, headers: { "Content-Type": "application/json", ...headers } });
    assert.equal((await raw({})).status, 403, "no Origin");
    assert.equal((await raw({ Origin: "http://evil.com" })).status, 403, "another site");
    assert.equal((await raw({ Origin: "null" })).status, 403, "a sandboxed frame");
    assert.equal((await raw({ Origin: `http://127.0.0.1:${s.port}`, Host: "evil.com" })).status, 403, "another Host");
    assert.equal((await post(s.port, action, JSON.stringify(body), { "Content-Type": "text/plain" })).status, 415, "a plain form post");
    assert.equal((await post(s.port, action, "{oops")).status, 400, "not JSON");
    assert.equal((await request(s.port, { path: `/api/waiting/${action}`, headers: { Origin: `http://127.0.0.1:${s.port}` } })).status, 405, "GET");
    assert.deepEqual(siaCalls(), [], "sia was never run");
    assert.deepEqual(calls("gh-calls.jsonl"), [], "gh was never run");
  });
}

test("the listing: open inbox items parsed from `sia --home <home> inbox`, question issues of the goal repository, Runs to resume, projects", async () => {
  fresh({ sia: { decided: DECIDED }, gh: { issues: [ISSUE(5, "question", "Android first?"), ISSUE(6, "plan", "Not a question")] } });
  const s = await boot();
  const v = await list(s.port);
  assert.deepEqual(siaCalls(), [["--home", HOME, "inbox"]]);
  assert.deepEqual(v.missing, []);
  assert.deepEqual(v.inbox.items.map((i) => [i.n, i.kind, i.act, i.run]), [[14, "approval", "verdict", "a-0316"], [13, "amendment", "verdict", "a-0315"], [12, "question", "answer", "a-0315"]]);
  assert.equal(v.inbox.items[2].title, "问题（工作项 console#82；尝试 a-0315）");
  assert.equal(v.inbox.items[2].text, "Which database should I use?\n\n## Options\n1. Postgres\n2. SQLite\n  ▸ 分诊 Agent 的建议：SQLite");
  assert.equal(v.inbox.decided, DECIDED);
  assert.match(v.inbox.raw, /^\n【第 12 项】问题（工作项 console#82；尝试 a-0315）\n/);
  assert.deepEqual(v.questions, { repo: "o/goal", list: [{ number: 5, title: "Android first?", url: "https://github.com/o/goal/issues/5" }] });
  assert.deepEqual(v.runs.map((r) => [r.n, r.why]), [[317, "answered"], [310, "stopped"]], "a-0315 still has open items");
  assert.deepEqual(v.repos, ["o/sia", "o/console"]);
  assert.equal(v.configFile, join(s.state, "config.json"));
  assert.match(renderWaiting({ ...initialWaiting(), available: true, data: v }), /data-item="14"[\s\S]*data-item="13"[\s\S]*data-item="12"[\s\S]*Android first\?/);
});

test("the listing reads the English inbox the Kernel prints now: same items, and an empty list when nothing waits", async () => {
  const EN = [
    { n: 369, head: "Question (Run 588 (picking) raised this for you to decide; ...; Run a-0315)", takes: "answer", text: "Which database should I use?\n\n## Options\n1. Postgres\n2. SQLite" },
    { n: 366, head: "Please approve: Order that picking says another Order did; please close it (Run a-0316)", takes: "verdict", text: "Close #12?" },
  ];
  fresh({ sia: { lang: "en", items: EN } });
  const s = await boot();
  const v = await list(s.port);
  assert.match(v.inbox.raw, /^2 waiting for you:\n\n\[item 369\] Question /);
  assert.deepEqual(v.inbox.items.map((i) => [i.n, i.kind, i.act, i.run, i.text]), [[369, "question", "answer", "a-0315", EN[0].text], [366, "approval", "verdict", "a-0316", "Close #12?"]]);
  assert.deepEqual([v.inbox.decided, v.inbox.unread], ["", ""]);
  assert.deepEqual(v.runs.map((r) => [r.n, r.why]), [[317, "answered"], [310, "stopped"]], "a-0315 still has an open item");
  const html = renderWaiting({ ...initialWaiting(), available: true, data: v });
  assert.match(html, /data-item="369"[\s\S]*data-w="answer" data-n="369"[\s\S]*data-item="366"[\s\S]*data-w="accept" data-n="366"[\s\S]*data-w="reject" data-n="366"/);

  assert.equal((await post(s.port, "answer", { n: 369, text: "SQLite" })).status, 200);
  assert.equal((await post(s.port, "reject", { n: 366, reason: "keep it open" })).status, 200);
  assert.deepEqual(siaWrites(), [["--home", HOME, "answer", "369", "SQLite"], ["--home", HOME, "reject", "366", "keep it open"]]);
  const empty = await list(s.port);
  assert.equal(empty.inbox.raw, "Nothing waits for your answer or approval.\n");
  assert.deepEqual([empty.inbox.items, empty.inbox.unread], [[], ""]);
  assert.match(renderWaiting({ ...initialWaiting(), available: true, data: empty }), /Nothing is waiting on you\./);
});

test("inbox text the console cannot read is passed on as it is, shown with a note, and no waiting Run is offered as answered", async () => {
  const text = "Inbox, format 3\n* 12 | question | a-0315 | Which database?\n";
  fresh({ sia: { inboxText: text } });
  const s = await boot();
  const v = await list(s.port);
  assert.deepEqual([v.inbox.items, v.inbox.unread], [[], text.trim()]);
  assert.deepEqual(v.runs.map((r) => [r.n, r.why]), [[310, "stopped"]], "nobody knows whether a-0315 and a-0317 still wait for an answer");
  const html = renderWaiting({ ...initialWaiting(), available: true, data: v });
  assert.match(html, /Part of the inbox could not be read\.[\s\S]*<pre>Inbox, format 3\n\* 12 \| question \| a-0315 \| Which database\?<\/pre>/);
  assert.doesNotMatch(html, /Nothing is waiting on you|data-w="(answer|accept|reject)"/);
});

test("each action runs sia with exactly the expected argument list, and returns the line it printed", async () => {
  fresh();
  const s = await boot();
  const run = async (action, body) => {
    const r = await post(s.port, action, body);
    assert.equal(r.status, 200, `${action}: ${r.text}`);
    return r.json().result;
  };
  assert.equal(await run("answer", { n: 12, text: "Use SQLite." }), "第 12 项已回答。");
  assert.equal(await run("accept", { n: 14 }), "第 14 项已批准。");
  assert.equal(await run("reject", { n: 13, reason: "keep the clause" }), "第 13 项没有批准。");
  assert.equal(await run("stop", { confirm: true }), "已停下。");
  assert.equal(await run("resume", { n: 310 }), "第 310 次尝试接着做。");
  assert.equal(await run("abandon", { n: 310, confirm: true }), "第 310 次尝试已放弃。");
  assert.deepEqual(siaCalls(), [
    ["--home", HOME, "answer", "12", "Use SQLite."],
    ["--home", HOME, "accept", "14"],
    ["--home", HOME, "reject", "13", "keep the clause"],
    ["--home", HOME, "stop"],
    ["--home", HOME, "resume", "310"],
    ["--home", HOME, "abandon", "310"],
  ]);
  assert.deepEqual((await list(s.port)).inbox.items, [], "handled items have left the list");

  fresh();
  assert.equal(await run("accept", { n: 14, note: "go ahead" }), "第 14 项已批准。");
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
  fresh({ sia: { items: [{ n: 21, head: `问题 ${NASTY}（尝试 a-0400）`, takes: "answer", text: NASTY }], decided: `分诊 Agent 直接决定了的：\n【分诊 1】${NASTY}` } });
  const s = await boot();
  const v = await list(s.port);
  assert.deepEqual([v.inbox.items[0].title, v.inbox.items[0].text, v.inbox.items[0].act], [`问题 ${NASTY}（尝试 a-0400）`, NASTY, "answer"]);
  const html = renderWaiting({ ...initialWaiting(), available: true, data: v });
  assert.doesNotMatch(html, /<img|<script/);
  assert.match(html, /&lt;img src=x onerror=alert\(1\)&gt; \$\(touch /);
  assert.deepEqual(siaCalls(), [["--home", HOME, "inbox"]], "listing the item ran nothing else");

  for (const [action, body] of [["answer", { n: 21, text: NASTY }], ["accept", { n: 21, note: NASTY }], ["reject", { n: 21, reason: NASTY }]]) assert.equal((await post(s.port, action, body)).status, 200, action);
  assert.deepEqual(siaWrites(), [["--home", HOME, "answer", "21", NASTY], ["--home", HOME, "accept", "21", NASTY], ["--home", HOME, "reject", "21", NASTY]]);
  const order = await post(s.port, "order", { repo: "o/console", title: "t; rm -rf ~", body: NASTY });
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
  const r = await post(s.port, "order", { repo: "o/console", title: " Add a legend ", body: "What: a legend\nDone when: it shows" });
  assert.equal(r.status, 200);
  assert.deepEqual(r.json(), { result: "Filed o/console#42. It is not approved: it has to be approved before work starts.", url: "https://github.com/o/console/issues/42" });
  assert.deepEqual(ghCreates(), [["issue", "create", "--repo=o/console", "--title=Add a legend", "--body=What: a legend\nDone when: it shows"]]);
  assert.deepEqual(calls("gh-calls.jsonl").length, 1, "one gh call: nothing approves, labels or edits");
  assert.deepEqual(siaCalls(), [], "placing an Order runs no sia command");
  for (const bad of [{ repo: "evil/repo", title: "t", body: "b" }, { repo: "o/goal", title: "t", body: "b" }, { repo: "o/sia", title: "", body: "b" }, { repo: "o/sia", title: "a\nb", body: "b" }, { repo: "o/sia", title: "t" }, { repo: ["o/sia"], title: "t", body: "b" }])
    assert.equal((await post(s.port, "order", bad)).status, 400, JSON.stringify(bad));
  assert.equal(ghCreates().length, 1);

  fresh({ gh: { createError: "HTTP 502: Bad Gateway" } });
  const failed = await post(s.port, "order", { repo: "o/sia", title: "t", body: "b" });
  assert.deepEqual([failed.status, failed.json().error], [502, "HTTP 502: Bad Gateway"]);
});

test("when sia fails, the owner is told why, and the item stays", async () => {
  fresh({ sia: { fail: { answer: "error: item 12 is not open" } } });
  const s = await boot();
  const r = await post(s.port, "answer", { n: 12, text: "x" });
  assert.deepEqual([r.status, r.json().error], [502, "error: item 12 is not open"]);
  assert.equal((await list(s.port)).inbox.items.length, 3);

  fresh({ sia: { fail: { inbox: "error: no SIA home at /srv/sia-home" } } });
  const v = await list(s.port);
  assert.deepEqual(v.inbox, { error: "error: no SIA home at /srv/sia-home" });
  assert.deepEqual(v.runs.map((x) => x.n), [310], "without the inbox only stopped Runs are offered");

  const gone = await boot({ siaBin: join(BIN, "no-such-sia") });
  assert.match((await list(gone.port)).inbox.error, /cannot run .*no-such-sia \(no such program\)/);
  const nolive = await boot({ liveJson: join(BIN, "no-live.json") });
  const w = await list(nolive.port);
  assert.deepEqual(w.runs, []);
  assert.match(w.runsError, /no-live\.json does not exist/);
});

test("without siaHome and siaBin in the settings file the panel says what to set, and no sia command runs", async () => {
  fresh({ gh: { issues: [ISSUE(5, "question", "Android first?")] } });
  const s = await boot({ siaHome: null, siaBin: null });
  const v = await list(s.port);
  assert.deepEqual([v.missing, v.inbox, v.runs], [["siaHome", "siaBin"], null, []]);
  assert.equal(v.questions.list.length, 1, "the goal repository's questions are still listed");
  assert.match(renderWaiting({ ...initialWaiting(), available: true, data: v }), /Not set up:[\s\S]*siaHome[\s\S]*siaBin/);
  const r = await post(s.port, "answer", { n: 12, text: "x" });
  assert.equal(r.status, 409);
  assert.match(r.json().error, /Set siaHome and siaBin in .*config\.json first/);
  assert.equal((await post(s.port, "order", { repo: "o/sia", title: "t", body: "b" })).status, 200, "an Order needs only gh");
  const half = await boot({ siaBin: null });
  assert.deepEqual((await list(half.port)).missing, ["siaBin"]);
  assert.deepEqual(siaCalls(), []);
});

test("the settings file: siaHome and siaBin must be absolute paths", async () => {
  fresh();
  await assert.rejects(boot({ siaHome: "relative/home" }), /siaHome must be an absolute path/);
  await assert.rejects(boot({ siaBin: "sia" }), /siaBin must be an absolute path/);
  await assert.rejects(boot({ siaBin: ["/bin/sh", "-c"] }), /siaBin must be an absolute path/);
});

test("the page has the panel's slot, and the server's source never builds a shell command", () => {
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  assert.match(html, /data-slot="waiting" lang="en" aria-label="Waiting on you"/);
  assert.ok(html.indexOf("<h2>Chat with leader</h2>") < html.indexOf('data-slot="waiting"') && html.indexOf('data-slot="waiting"') < html.indexOf('data-slot="decisions"'));
  for (const f of ["main.js", "sia.js", "github.js"]) {
    const src = readFileSync(new URL(`../server/${f}`, import.meta.url), "utf8");
    assert.doesNotMatch(src, /execSync|shell\s*:|spawn/, f);
    const imported = [...src.matchAll(/import \{([^}]*)\} from "node:child_process"/g)].map((m) => m[1].trim());
    assert.deepEqual(imported, f === "main.js" ? [] : ["execFile"], `${f} may only run programs with execFile`);
  }
  const main = readFileSync(new URL("../src/main.js", import.meta.url), "utf8");
  assert.match(main, /e\.isTrusted \? e\.target\.closest\?\.\('\[data-slot="waiting"\] button\[data-w\]'\)/, "only a real click on one of the panel's buttons starts anything");
});
