// Where an issue stands, and the list of a project's issues, from facts alone (src/issues.js). What the server reads is in
// issues-server.test.js.
import { test } from "node:test";
import assert from "node:assert/strict";
import { CLOSED_MAX, OPEN_MAX, projectIssues, runsByOrder, standing } from "../src/issues.js";

/** An open issue that nobody approved, with no Run and nothing in the inbox. */
const FACTS = { open: true, closedAs: null, labels: [], seen: true, approval: "none", held: null, run: null, items: [] };
const stands = (over) => {
  const { state, why, on } = standing({ ...FACTS, ...over });
  return [state, why, ...on].filter((x) => x !== null).join(" ");
};
const running = { state: "running" };
const waiting = { state: "waiting" };
const over = (state, more = {}) => ({ state, justEnded: false, ...more });

test("needs you: a question, an approval, a change to the Kernel, and a Run that only a person carries on", () => {
  assert.equal(stands({ approval: "approved", run: waiting, items: [{ n: 14, kind: "question" }] }), "needs-you question 14");
  assert.equal(stands({ items: [{ n: 15, kind: "approval" }] }), "needs-you approval 15", "an Order that SIA asks to approve has no Run yet");
  assert.equal(stands({ approval: "approved", run: running, items: [{ n: 14, kind: "question" }] }), "needs-you question 14", "the inbox knows it first");
  assert.equal(stands({ approval: "approved", run: { ...waiting, kernelChange: true } }), "needs-you kernel-change", "the inbox has no item for it");
  assert.equal(stands({ approval: "approved", run: { state: "stopped", carriesOn: false } }), "needs-you stopped");
});

test("needs you: SIA left the yes to the person, until there is a yes, a no or a try", () => {
  assert.deepEqual([stands({ left: true }), stands({ left: true, labels: ["needs-triage"] })], ["needs-you left", "needs-you left"]);
  assert.equal(stands({ left: true, items: [{ n: 15, kind: "approval" }] }), "needs-you approval 15");
  assert.deepEqual([stands({ left: true, approval: "approved" }), stands({ left: true, onHold: true }), stands({ left: true, open: false, closedAs: "not_planned" }), stands({ left: true, run: over("failed") }), stands({ left: true, approval: null })],
    ["up-next", "on-hold", "closed not_planned", "failed", "not-known approvals"]);
});

test("whether SIA left it to the person is not known without the inbox, and matters only as long as nobody decided", () => {
  assert.deepEqual([stands({ left: null }), stands({ left: null, labels: ["needs-triage"] })], ["not-known left", "not-known left"]);
  assert.deepEqual([stands({ left: null, approval: "approved" }), stands({ left: null, onHold: true }), stands({ left: null, run: over("failed") }), stands({ left: null, approval: "approved", run: running })],
    ["up-next", "on-hold", "failed", "in-progress"]);
});

test("in progress: at work, and standing still for a while without needing anybody", () => {
  assert.equal(stands({ approval: "approved", run: running }), "in-progress");
  assert.equal(stands({ approval: "approved", run: waiting }), "in-progress answered");
  assert.equal(stands({ approval: "approved", run: { state: "stopped", carriesOn: true } }), "in-progress paused");
  assert.equal(stands({ open: false, run: running }), "in-progress", "closing the issue does not end the Run");
});

test("up next is approved with nothing in its way, whatever its labels say", () => {
  assert.equal(stands({ approval: "approved", labels: ["needs-triage", "ready-for-agent"] }), "up-next");
  assert.equal(stands({ approval: "approved", labels: ["sia-failed"], run: over("failed") }), "up-next", "approved again: SIA takes that label off first, and the list can be older");
  assert.equal(stands({ approval: "approved", run: over("abandoned") }), "up-next", "abandoning a Run leaves the approval, so SIA takes the Order again");
  assert.equal(stands({ labels: ["ready-for-agent"] }), "not-approved", "the label stays when an approval is gone");
});

test("held: approved, and SIA does not take it yet", () => {
  assert.equal(stands({ approval: "approved", held: { why: "blocked", on: ["#4"] } }), "held blocked #4");
  assert.equal(stands({ approval: "locked", labels: ["sia-spec"] }), "held spec", "a spec is approved, and the Orders split from it are what SIA takes");
});

test("on hold: the person took their yes back, and it is no failure and no question to them", () => {
  assert.equal(stands({ onHold: true }), "on-hold");
  assert.equal(stands({ onHold: true, labels: ["sia-failed"], run: over("failed") }), "on-hold");
  assert.equal(stands({ onHold: true, run: { state: "stopped", carriesOn: false } }), "on-hold", "its Run is kept part-way");
  assert.equal(stands({ onHold: true, approval: "approved", run: running }), "in-progress", "the Run is still being stopped");
  assert.equal(stands({ onHold: true, approval: "approved" }), "up-next", "they said yes again");
  assert.equal(stands({ onHold: true, items: [{ n: 14, kind: "question" }] }), "needs-you question 14");
  assert.equal(stands({ onHold: true, open: false, closedAs: "not_planned" }), "closed not_planned");
});

test("failed: the last Run did not do it, and nobody approved it again", () => {
  assert.equal(stands({ labels: ["ready-for-agent", "sia-failed"], run: over("failed") }), "failed");
  assert.equal(stands({ run: over("failed") }), "failed", "SIA could not add the label yet");
  assert.equal(stands({ run: over("failed", { justEnded: true }) }), "failed");
  assert.equal(stands({ approval: null, run: over("failed", { justEnded: true }) }), "not-known approvals", "SIA can be trying it once more");
});

test("a Run that failed is with SIA until that said whether it tries once more, and no word of failing before", () => {
  for (const justEnded of [true, false]) {
    assert.equal(stands({ approval: "approved", run: over("failed", { justEnded, unsettled: true }) }), "in-progress settles");
    assert.equal(stands({ approval: "approved", run: over("failed", { justEnded }) }), "up-next", "the approval is for another Run now");
  }
  assert.equal(stands({ approval: "approved", run: over("succeeded", { justEnded: true, unsettled: true }) }), "done");
  assert.equal(stands({ approval: "approved", run: over("abandoned", { unsettled: true }) }), "up-next");
  assert.equal(stands({ approval: "approved", items: [{ n: 14, kind: "question" }], run: over("failed", { unsettled: true }) }), "needs-you question 14");
});

test("not approved, and a follow-up that nobody has sorted", () => {
  assert.equal(stands({}), "not-approved");
  assert.equal(stands({ approval: "locked" }), "not-approved", "its approval was withdrawn");
  assert.equal(stands({ run: over("abandoned") }), "not-approved");
  assert.equal(stands({ labels: ["needs-triage"] }), "unsorted");
  for (const label of ["ready-for-agent", "needs-info", "ready-for-human", "wontfix"]) assert.equal(stands({ labels: ["needs-triage", label] }), "not-approved", `SIA leaves needs-triage there beside ${label}`);
});

test("done is what a Run of SIA's did; any other closed issue is only closed", () => {
  assert.equal(stands({ open: false, closedAs: "completed", run: over("succeeded") }), "done");
  assert.equal(stands({ approval: "approved", run: over("succeeded", { justEnded: true }) }), "done", "SIA is about to close it");
  assert.equal(stands({ run: over("succeeded") }), "not-approved", "somebody opened it again");
  assert.equal(stands({ open: false, closedAs: "completed" }), "closed completed", "a person closed it, or refused what SIA had picked");
  assert.equal(stands({ open: false, closedAs: "completed", run: over("failed") }), "closed completed");
  assert.equal(stands({ open: false, closedAs: "not_planned", run: over("succeeded") }), "closed not_planned");
  assert.equal(stands({ open: false, run: undefined }), "closed");
});

test("SIA does not see an issue of somebody it does not trust, whatever its labels", () => {
  assert.equal(stands({ seen: false, labels: ["ready-for-agent"] }), "outside");
});

test("what cannot be told is not known", () => {
  assert.equal(stands({ run: undefined }), "not-known runs");
  assert.equal(stands({ run: undefined, approval: "approved" }), "not-known runs", "it may be at work already");
  assert.equal(stands({ approval: null }), "not-known approvals");
  assert.equal(stands({ approval: null, run: running }), "in-progress", "but this is known");
  assert.equal(stands({ run: waiting, items: null }), "not-known inbox", "it waits for an answer, or has it");
  assert.equal(stands({ run: { state: "stopped" } }), "not-known runs", "data from an older exporter does not say who carries it on");
  assert.equal(stands({ run: { state: "resting" } }), "not-known runs");
  assert.equal(stands({ items: null }), "not-approved", "true without the inbox too");
});

// ---------- the list ----------

const issue = (number, more = {}) => ({ number, title: `T${number}`, body: "b", whole: true, digest: null, labels: [], author: "Me", open: true, closedAs: null, opened: null, closed: null, changed: `2026-12-02T08:00:${String(number % 60).padStart(2, "0")}Z`, blockedBy: [], ...more });
const SHARED = { name: "sia", projects: ["app", "web", "sia"], registered: ["app", "own", "web"], repo: "me/orders", trusted: ["me"] };
const OWN = { name: "own", projects: ["own"], registered: ["app", "own", "web"], repo: "me/own", trusted: ["me"] };
const LIVE = { records: "read", runs: [], older_runs: [], orders: [] };
const listOf = (issues, { queue = SHARED, items = {}, closing = [], live = LIVE, inbox = [], ...list } = {}) =>
  projectIssues({
    queue,
    list: { issues, at: "2026-12-25T10:00:00Z", error: null, whole: true, closedSince: null, ...list },
    approvals: { items, closing, error: null },
    runs: runsByOrder(live),
    inbox,
    live,
  });
const flat = (projects) => Object.fromEntries(projects.flatMap((p) => p.issues.map((i) => [i.order, `${p.id}: ${[i.stands.state, i.stands.why, ...i.stands.on].filter(Boolean).join(" ")}`])));
const approved = (project, more = {}) => ({ approved: true, lock: { version: 1, title: "t", body: "b", ...(project ? { project } : {}) }, ...more });

test("in a shared queue the label says whose an issue is, and once approved the approval does", () => {
  const got = listOf([issue(1, { labels: ["project:app"] }), issue(2), issue(3, { labels: ["project:web"] }), issue(4, { labels: ["project:own"] }), issue(5, { labels: ["project:gone"] }), issue(6, { labels: ["project:Not a name"] })], { items: { 3: approved("app"), 5: approved("gone") } });
  assert.deepEqual(got.map((p) => [p.id, p.connected]), [["app", true], ["web", true], ["sia", true], ["gone", false]]);
  assert.deepEqual(flat(got), { "#1": "app: not-approved", "#2": "sia: not-approved", "#3": "app: up-next", "#4": "sia: not-approved", "#5": "gone: held project gone", "#6": "sia: not-approved" });
  assert.deepEqual(got[1].issues, [], "none, which is known");
});

test("the issue of a project that was taken off stays with that project, also where it was the last one", () => {
  const got = listOf([issue(1, { labels: ["project:shop"] }), issue(2, { labels: ["project:shop"], open: false, closedAs: "completed" }), issue(3)], { queue: { ...SHARED, projects: ["sia"], registered: [] } });
  assert.deepEqual(got.map((p) => [p.id, p.connected, p.issues.map((i) => i.order)]), [["sia", true, ["#3"]], ["shop", false, ["#1", "#2"]]]);
});

test("the same number in two queues is two issues, each with its own Run, approval, question and link", () => {
  const live = { records: "read", runs: [{ id: "a-0002", state: "running", started: "2026-12-25T09:00:00Z", ended: null }], older_runs: [], orders: [{ order: "#3", run: "a-0001", state: "failed" }, { order: "own#3", run: "a-0002", state: "running" }] };
  const inbox = [{ n: 7, kind: "approval", run: "a-0009", order: "own#4" }];
  const [own] = listOf([issue(3), issue(4)], { queue: OWN, live, inbox });
  const shared = listOf([issue(3), issue(4)], { live, inbox });
  assert.deepEqual(flat([own]), { "own#3": "own: in-progress", "own#4": "own: needs-you approval 7" });
  assert.deepEqual(flat(shared), { "#3": "sia: failed", "#4": "sia: not-approved" });
  assert.deepEqual([own.issues[1].url, own.issues[1].run, shared[2].issues[1].url], ["https://github.com/me/own/issues/3", { id: "a-0002", state: "running" }, "https://github.com/me/orders/issues/3"]);
});

test("a question of the Run is about its Order, and an item that names no Run leaves the others open", () => {
  const live = { ...LIVE, runs: [{ id: "a-0001", state: "waiting" }, { id: "a-0002", state: "waiting" }], orders: [{ order: "#1", run: "a-0001", state: "waiting" }, { order: "#2", run: "a-0002", state: "waiting" }] };
  assert.deepEqual(flat(listOf([issue(1), issue(2)], { live, inbox: [{ n: 3, kind: "question", run: "a-0001", order: null }] })), { "#1": "sia: needs-you question 3", "#2": "sia: in-progress answered" });
  assert.equal(flat(listOf([issue(2)], { live, inbox: [{ n: 0, kind: "question", run: null, order: null }] }))["#2"], "sia: not-known inbox");
});

test("what holds an approved Order: an open one before it, one in another repository, and the Run that filed it", () => {
  const blockedBy = (...list) => ({ blockedBy: list.map(([number, closed, repo = null]) => ({ number, closed, repo })) });
  const live = { ...LIVE, runs: [{ id: "a-0005", state: "waiting" }], older_runs: [{ id: "a-0004", state: "succeeded" }] };
  const items = { 1: approved(), 2: approved(), 3: approved(), 4: approved(null, { source: "a-0005" }), 5: approved(null, { source: "a-0004" }) };
  const got = listOf([issue(1, blockedBy([8, true], [9, false])), issue(2, blockedBy([8, true])), issue(3, blockedBy([8, true, "me/other"])), issue(4), issue(5)], { queue: OWN, items, live });
  assert.deepEqual(flat(got), { "own#1": "own: held blocked own#9", "own#2": "own: up-next", "own#3": "own: held blocked me/other#8", "own#4": "own: held source a-0005", "own#5": "own: up-next" });
  assert.equal(got[0].issues.find((i) => i.number === 5).from, "a-0004");
});

test("a Run that just ended counts before the list of issues says so, and a closing that GitHub did not take is known", () => {
  const live = { ...LIVE, older_runs: [1, 2, 3].map((n) => ({ id: `a-000${n}`, state: "succeeded", ended: n === 1 ? "2026-12-25T09:59:30Z" : "2026-12-25T08:00:00Z" })), orders: [1, 2, 3].map((n) => ({ order: `#${n}`, run: `a-000${n}`, state: "succeeded" })) };
  assert.deepEqual(flat(listOf([issue(1), issue(2), issue(3)], { live, closing: [2] })), { "#1": "sia: done", "#2": "sia: done", "#3": "sia: not-approved" });
});

test("which Run an approval is for says what comes of a failed one", () => {
  const live = { ...LIVE, older_runs: [1, 2, 3, 4].map((n) => ({ id: `a-000${n}`, state: "failed", ended: "2026-12-25T09:59:30Z" })), orders: [1, 2, 3, 4].map((n) => ({ order: `#${n}`, run: `a-000${n}`, state: "failed" })) };
  const items = { 1: approved(null, { run: "a-0001" }), 2: approved(null, { run: "" }), 3: { ...approved(null, { run: "a-0003" }), approved: false }, 4: approved() };
  assert.deepEqual(flat(listOf([1, 2, 3, 4].map((n) => issue(n)), { live, items })), { "#1": "sia: in-progress settles", "#2": "sia: up-next", "#3": "sia: failed", "#4": "sia: up-next" });
});

test("only the owner of the repository and the accounts that the settings name are seen by SIA", () => {
  const trusted = ["me", "helper"];
  assert.deepEqual(flat(listOf([issue(1, { author: "ME" }), issue(2, { author: "helper" }), issue(3, { author: "stranger" }), issue(4, { author: null })], { queue: { ...SHARED, trusted } })), { "#1": "sia: not-approved", "#2": "sia: not-approved", "#3": "sia: outside", "#4": "sia: outside" });
  assert.equal(flat(listOf([issue(4, { author: null })], { queue: { ...SHARED, trusted: null } }))["#4"], "sia: not-approved", "a home's own list has no strangers");
});

test("Runs are unknown when the data does not name every Order's newest one, and none in a new home", () => {
  assert.equal(runsByOrder(null), undefined);
  assert.equal(runsByOrder({ records: "unreadable", orders: [] }), undefined);
  assert.equal(runsByOrder({ records: "read", runs: [] }), undefined, "an older exporter");
  assert.equal(runsByOrder({ records: "none", orders: [] }).size, 0);
  assert.equal(listOf([issue(1)], { live: { records: "unreadable" } })[2].issues[0].stands.state, "not-known");
});

test("the last change comes first, and it is GitHub's or that of SIA's records, whichever is later", () => {
  const live = { ...LIVE, orders: [{ order: "#1", run: null, state: null, opened: "2026-12-01T10:00:00+08:00", changed: "2026-12-03T10:00:00+08:00" }] };
  const [, , sia] = listOf([issue(1, { changed: null }), issue(2), issue(3, { opened: "2026-12-01T00:00:00Z" })], { live });
  assert.deepEqual(sia.issues.map((i) => [i.number, i.opened, i.changed]), [
    [1, "2026-12-01T10:00:00+08:00", "2026-12-03T10:00:00+08:00"],
    [3, "2026-12-01T00:00:00Z", "2026-12-02T08:00:03Z"],
    [2, null, "2026-12-02T08:00:02Z"],
  ]);
});

test("60 open and 500 closed issues: every open one is there, and the closed ones that changed last", () => {
  const closed = (n) => issue(1000 + n, { open: false, closed: new Date(Date.UTC(2026, 10, 1) + n * 60000).toISOString(), changed: null });
  const [, , sia] = listOf([...Array.from({ length: 60 }, (_, n) => issue(n + 1)), ...Array.from({ length: 500 }, (_, n) => closed(n))]);
  assert.equal(sia.issues.filter((i) => !i.closed).length, 60);
  assert.deepEqual([sia.issues.length, sia.whole, sia.issues[60].number, sia.issues.at(-1).number, sia.closedSince], [60 + CLOSED_MAX, true, 1499, 1470, sia.issues.at(-1).closed]);
  const [, , many] = listOf(Array.from({ length: OPEN_MAX + 1 }, (_, n) => issue(n + 1)));
  assert.deepEqual([many.issues.length, many.whole], [OPEN_MAX, false]);
});
