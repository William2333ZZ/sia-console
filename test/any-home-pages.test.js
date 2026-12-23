// What the pages say on somebody else's SIA home: Orders kept in the home, no goal repository, no gh, no claude.
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildConsole } from "../src/model.js";
import { factoryNow, firstSteps } from "../src/home.js";
import { renderChatLog, renderWaiting } from "../src/render.js";
import { renderRuns, renderSteps } from "../src/pages.js";
import { listRuns } from "../src/runs.js";
import { initialWaiting, needsSummary } from "../src/waiting.js";

const evil = `<img src=x onerror="alert(1)">`;
const AT = "2026-12-14T10:00:00+08:00";
const LIVE = { kind: "live", contact: "live", reason: "" };
const vmOf = (over = {}, source = LIVE) => buildConsole({ generated_at: AT, window: { start: "2026-12-14T09:00:00+08:00", end: AT }, agencies: ["sia", "my-app"], run_stats: { total: 0 }, seats: [{ id: 1, state: "idle", segments: [] }], ...over }, { source, clock: Date.parse(AT) });

const HOME = { dir: "/u/sia-home", local: true, serial: true, sia: "/u/sia/bin/sia --home /u/sia-home" };
const PLACES = [{ id: "my-app", name: "my-app", where: null, labels: [] }, { id: "sia", name: "SIA itself", where: null, labels: [] }];
const ON_GITHUB = [{ id: "my-app", name: "my-app", where: "me/orders", labels: ["project:my-app"] }];
const waiting = (data = {}, over = {}) => ({ ...initialWaiting(), available: true, data: { setup: null, home: HOME, gh: false, inbox: { items: [], decided: [], handedUp: [], pastScreen: [] }, questions: null, orders: [], runs: [], runsError: null, places: PLACES, ...data }, ...over });
const CHAT = { available: true, leader: true, messages: [] };
const step = (steps, id) => steps.find((s) => s.id === id);

test("Needs you on a home without GitHub: no goal repository section, no gh, and how to type sia", () => {
  const html = renderWaiting(waiting());
  assert.match(html, /Nothing is waiting on you\./);
  assert.doesNotMatch(html, /Open questions|<code>gh<\/code>|GitHub|repository/);
  assert.match(html, /<option value="[^"]*" selected>my-app<\/option><option value="[^"]*">SIA itself<\/option>/);
  assert.match(html, /Adds the Order to this SIA home\. It does not approve it/);
  assert.match(html, /Where this page says <code>sia<\/code>, type <code>\/u\/sia\/bin\/sia --home \/u\/sia-home<\/code>/);
  assert.ok(!renderWaiting(waiting({ home: { ...HOME, sia: evil } })).includes("<img"));
});

test("an Order for GitHub names its repository; without gh there is no form that could only fail", () => {
  const html = renderWaiting(waiting({ places: ON_GITHUB, gh: true, home: { ...HOME, local: false } }));
  assert.match(html, /<option value="[^"]*" selected>my-app \(me\/orders\)<\/option>/);
  assert.match(html, /<code>gh<\/code>/);
  const without = renderWaiting(waiting({ places: ON_GITHUB, home: { ...HOME, local: false } }));
  assert.match(without, /The <code>gh<\/code> program is not on this computer/);
  assert.doesNotMatch(without, /data-w="order"/);
});

test("without SIA's own program the panel says what to type and offers nothing that needs it", () => {
  const w = waiting({ setup: { text: "Name the folder.", command: "npm start -- --home /h --sia ~/sia" }, inbox: null, home: { ...HOME, sia: null } });
  const html = renderWaiting(w);
  assert.match(html, /<code class="command">npm start -- --home \/h --sia ~\/sia<\/code>/);
  assert.doesNotMatch(html, /data-w="(order|stop|resume)"|Where this page says/);
  assert.equal(needsSummary(w).state, "setup");
  assert.doesNotMatch(html, /\d open|>clear</, "nobody read how many things wait");
});

test("a stopped Run on a home that does one at a time shows the command to resume it, not a button that would time out", () => {
  const runs = [{ n: 3, id: "a-0003", why: "stopped", item: 1, title: "t" }];
  const html = renderWaiting(waiting({ runs }));
  assert.match(html, /<code>sia resume 3<\/code>/);
  assert.doesNotMatch(html, /data-w="resume"/);
  assert.match(html, /data-w="abandon"/);
  assert.match(renderWaiting(waiting({ runs, home: { ...HOME, serial: false } })), /data-w="resume" data-n="3"/);
});

test("nothing is said to be waiting only when the open questions could be read too", () => {
  const unread = renderWaiting(waiting({ questions: { repo: "example/goal", error: "the gh program is not on this computer" } }));
  assert.doesNotMatch(unread, /Nothing is waiting on you/);
  assert.match(unread, /The inbox is empty\.[\s\S]*Could not be read: the gh program is not on this computer/);
  assert.match(renderWaiting(waiting({ questions: { repo: "example/goal", list: [] } })), /Nothing is waiting on you/);
});

test("an Order that waits for approval is listed with the command, counted, and never approved from here", () => {
  const w = waiting({ orders: [{ n: 3, title: evil, failed: false }] });
  const html = renderWaiting(w);
  assert.match(html, /Order to approve[\s\S]*#3[\s\S]*&lt;img[\s\S]*<code><span class="cmd-path">\/u\/sia\/bin\/sia --home \/u\/sia-home<\/span> approve 3<\/code>/);
  assert.doesNotMatch(html, /<img|Nothing is waiting on you|data-w="approve"/);
  const needs = needsSummary(w);
  assert.deepEqual([needs.count, needs.items], [1, [{ kind: "Order to approve", from: "#3", text: evil }]]);
  assert.deepEqual([...html.matchAll(/<button[^>]*data-copy="3"[^>]*>([^<]*)</g)].map((m) => m[1]), ["Copy"], "the one button beside it copies the command");
  assert.match(renderWaiting(waiting({ orders: [{ n: 3, title: "t", failed: false }], home: { ...HOME, sia: null } })), /<code>sia approve 3<\/code>/, "without a known program the command is the plain one");
});

test("an Order whose Run failed is told as failed, and that approving it runs it again", () => {
  const w = waiting({ orders: [{ n: 5, title: "Rename it", failed: true }] });
  const html = renderWaiting(w);
  assert.match(html, /<span class="stamp failed"><span aria-hidden="true">✕<\/span><span>Failed Order<\/span><\/span><span class="slip-meta">#5<\/span>[\s\S]*It was not done, and SIA does not try it again by itself\.[\s\S]*This runs it again[\s\S]*<\/span> approve 5<\/code>/);
  assert.doesNotMatch(html, /Order to approve|Nothing runs before/);
  assert.deepEqual(needsSummary(w).items, [{ kind: "Failed Order", from: "#5", text: "Rename it" }]);
});

const card = (over) => ({ id: "p-1", kind: "order", repo: "my-app", where: null, labels: [], title: "t", body: "b", status: "open", ...over });
const log = (p, over = {}) => renderChatLog({ available: true, leader: true, messages: [{ id: "m-1", role: "leader", at: AT, text: "", proposals: [card(p)] }], ...over });

test("a card for the home itself says so, and shows what SIA answered once it is filed", () => {
  const open = log({});
  assert.match(open, /<span class="prop-repo">to my-app, in this SIA home<\/span>/);
  assert.match(open, />File Order<\/button>/);
  assert.doesNotMatch(open, /GitHub/);
  assert.match(log({ status: "filed", said: `Opened: #7. ${evil}` }), /<span>Filed<\/span><\/span><span class="hint">Opened: #7\. &lt;img/);
  const github = log({ where: "me/orders", labels: ["project:my-app"] });
  assert.match(github, /<span class="prop-repo">to me\/orders · labels project:my-app<\/span>[\s\S]*>File on GitHub<\/button>/);
  assert.match(log({ where: undefined, repo: "o/sia" }), /<span class="prop-repo">to o\/sia<\/span>/, "a card from before");
});

test("without claude the chat says what it needs and what works without it; what was said before stays", () => {
  const none = renderChatLog({ available: true, leader: false, messages: [] });
  assert.match(none, /The leader is Claude Code, and the <code>claude<\/code> program is not on this computer/);
  assert.match(none, /href="#\/needs"/);
  assert.match(log({}, { leader: false }), /not on this computer[\s\S]*my-app, in this SIA home|my-app, in this SIA home[\s\S]*not on this computer/);
});

test("the first steps on a new home: connected once SIA answers, then the commands that fit where its Orders live", () => {
  const fresh = vmOf({ agencies: ["sia"], records: "none", run_stats: { total: null } });
  const steps = firstSteps({ vm: fresh, waiting: waiting(), chat: CHAT });
  assert.deepEqual(steps.map((s) => s.state), ["done", "done", "next", "todo", "todo"]);
  assert.equal(step(steps, "project").command, "sia start <your project's folder>");
  assert.match(step(steps, "order").text, /click File Order/);
  assert.equal(step(steps, "approve").command, "sia approve <number> && sia serve");
  assert.match(renderSteps(steps, waiting().data.home), /Where a step says <code>sia<\/code>, type <code>\/u\/sia\/bin\/sia --home \/u\/sia-home<\/code>/);

  const github = firstSteps({ vm: fresh, waiting: waiting({ home: { ...HOME, local: false }, places: ON_GITHUB }), chat: CHAT });
  assert.match(step(github, "project").command, /^sia project onboard <owner>\/<repo> --check/);
  assert.match(step(github, "order").text, /click File on GitHub/);
});

test("the Runs page of a home where nothing happened says that no Run has started", () => {
  const vm = vmOf({ records: "none", run_stats: { total: null }, older_runs: [], runs: [] });
  assert.match(renderRuns(vm, listRuns(vm.runs)), /SIA has started no Run yet\./);
  const one = vmOf({ run_stats: { total: 1 }, older_runs: [], runs: [{ id: "a-0001", state: "succeeded", stations: [] }] });
  assert.match(renderRuns(one, listRuns(one.runs)), /The only Run SIA has started\./);
});

test("the first steps without claude, and with an Order that did not come from the chat", () => {
  const steps = firstSteps({ vm: vmOf(), waiting: waiting(), chat: { ...CHAT, leader: false } });
  assert.equal(step(steps, "order").state, "next");
  assert.match(step(steps, "order").text, /Needs you page, under Place an Order/);
  const placed = firstSteps({ vm: vmOf({ orders_opened: 1 }), waiting: waiting(), chat: { ...CHAT, leader: false } });
  assert.deepEqual([step(placed, "order").state, step(placed, "approve").state], ["done", "next"]);
});

test("the first seconds of a home that is known are not told as having no factory", () => {
  const vm = buildConsole(null, { source: { kind: "none", contact: "absent", reason: "HTTP 404" } });
  const now = factoryNow(vm, { home: HOME, runs: [] });
  assert.equal(now.text, "Reading your factory's records");
  assert.match(now.why, /the terminal npm start runs in says why/);
});

test("that no Order waits for approval is said only when the records say it", () => {
  const side = (data, over = {}, page = {}) => renderWaiting(waiting(data, over), page).split("Orders to approve")[1]?.split("Stop and resume")[0] ?? null;
  assert.match(side({}), /No Order waits for your approval\./);
  const github = side({ home: { ...HOME, local: false } });
  assert.match(github, /keeps its Orders on GitHub\. One that waits for your approval is listed there/);
  assert.doesNotMatch(github, /No Order waits/);
  assert.match(side({ runsError: "/x/live.json does not exist" }), /The Orders could not be read: \/x\/live\.json does not exist/);
  assert.match(side({}, { lost: "The local server did not answer" }), /Not known until the server answers\./);
  const { gap } = buildConsole({ warnings: ["events.jsonl: skipped 2 unreadable lines"] });
  assert.equal(gap, true);
  const unread = side({}, {}, { gap });
  assert.match(unread, /Not known: some of SIA's records could not be read\./);
  assert.doesNotMatch(unread, /No Order waits/);
  assert.doesNotMatch(renderWaiting(waiting(), { gap }), /No Run is stopped/);
  assert.match(side({}, {}, buildConsole({ warnings: ["Cannot read plan.json"] })), /No Order waits/, "a problem of another page says nothing about Orders");
  assert.equal(side({ setup: { text: "Name the folder.", command: "npm start" } }), null, "not set up: nobody read any Order");
});
