// The state of the page, from facts alone (src/desk.js). The data here is made up; what the server gathers is in desk-server.test.js.
import { test } from "node:test";
import assert from "node:assert/strict";
import { desk } from "../src/desk.js";
import { projectIssues, runsByOrder } from "../src/issues.js";

const NOW = Date.parse("2026-12-14T12:00:00+08:00");
const DAY = Date.parse("2026-12-14T00:00:00+08:00");
/** The time of that day, "9:05" */
const at = (clock) => {
  const [h, m] = clock.split(":");
  return `2026-12-14T${h.padStart(2, "0")}:${m}:00+08:00`;
};
const ms = (clock) => Date.parse(at(clock));

/** A Run of my-app. `visits`: "implement 9:00 9:10", without the second time while it is there. */
const run = (n, order, state, visits = [], over = {}) => {
  const stations = visits.map((v) => v.split(" ")).map(([station, start, end]) => ({ station, start: at(start), end: end ? at(end) : null }));
  const live = ["running", "waiting"].includes(state);
  return { id: `a-${String(n).padStart(4, "0")}`, order, item: null, ref: null, title: `Title ${order}`, agency: "my-app", category: "line", line: "default", line_copy: null, seat: 1, state, started: stations[0]?.start ?? at("8:00"), ended: live ? null : (stations.at(-1)?.end ?? at("8:30")), kernel_waiting: null, result: "", no_delivery: null, to_merge: null, link: null, stations, ...(state === "stopped" ? { carries_on: false } : {}), ...over };
};
const STATIONS = [["implement", "agent"], ["review", "reviewer"], ["check", "kernel"], ["land", "kernel"]].map(([id, by]) => ({ id, station: id, by, back: null }));
const line = (over = {}) => ({ name: "default", copy: null, agencies: ["my-app"], delivers: "merge", picks: false, keeper_approves: false, kernel_approves: false, triage_approves: [], purpose: "", stations: STATIONS, ...over });
const SEATS = [1, 2].map((id) => ({ id, harness: "cursor", state: "idle", segments: [] }));
const NOTHING = { asked: {}, alone: [], runs: [], notes: {}, whose: {} };
const liveOf = ({ runs = [], desk: facts = {}, ...over } = {}) => ({
  generated_at: at("12:00"), records: "read", window: { start: at("11:00"), end: at("12:00") }, agencies: ["sia", "my-app"], run_stats: { total: runs.length }, warnings: [], capacity: [], paused: [],
  lines: [line(), line({ agencies: ["sia"], delivers: "version" })], seats: SEATS, runs, older_runs: [],
  orders: runs.filter((r) => r.order).map((r) => ({ order: r.order, run: r.id, state: r.state, ended: r.ended, carries_on: r.carries_on, kernel_waiting: r.kernel_waiting })),
  desk: { ...NOTHING, whose: Object.fromEntries(runs.map((r) => [r.id, r.order])), ...facts }, ...over,
});

/** An issue as a home keeps it, and what SIA approved: approve(...numbers). */
const issue = (number, more = {}) => ({ number, title: `T${number}`, body: `B${number}`, labels: ["project:my-app"], state: "open", blocked_by: [], comments: [], closed_at: null, state_reason: null, author: null, opened: at("7:00"), ...more });
const closed = (number, more = {}) => issue(number, { state: "closed", closed_at: at("11:30"), state_reason: "completed", ...more });
const approve = (...numbers) => Object.fromEntries(numbers.map((n) => [n, { approved: true, lock: { project: "my-app", locked_at: at("8:15") } }]));
const item = (n, over = {}) => ({ n, kind: "question", approval: null, run: null, order: null, about: "", text: `Question ${n}?`, triage: "", marked: false, damaged: false, digest: `d${n}`, ...over });

/** What the console can have a SIA do that knows no moves on an Order; ALL: one that does, with a page that may approve. */
const ABLE = { ask: true, answer: true, order: false, approve: false };
const ALL = { ...ABLE, order: true };
const HOME = { places: [{ id: "my-app", name: "my-app", where: null, labels: [] }], about: { "my-app": { goal: "Lists that everybody can use.", branch: "main" } }, goalRepo: null };
const INBOX = { items: [], handedUp: [], error: null, at: NOW };

/** The issues as the server gives those that a home keeps. */
const kept = (issues, authors) => issues.map(({ number, title, body, labels, state, state_reason, blocked_by, opened, changed = null, closed_at }) => ({
  number, title, body, whole: true, digest: JSON.stringify([title, body]), labels, author: authors[number] ?? null, open: state !== "closed", closedAs: state_reason, opened, changed, closed: closed_at,
  blockedBy: blocked_by.map((n) => ({ number: n, repo: null, closed: issues.some((i) => i.number === n && i.state === "closed") })),
}));

/** The whole way from the records: the issues are listed by projectIssues(), as in src/state.js. */
function stateOf({ issues = [], approvals = {}, live = liveOf(), inbox = {}, home = {}, list = {}, queue = {}, authors = {}, said = {}, ...over } = {}) {
  const box = { ...INBOX, ...inbox };
  const all = { ...HOME, ...home };
  const projects = projectIssues({
    queue: { name: "sia", projects: ["my-app", "sia"], registered: ["my-app"], repo: null, trusted: null, ...queue },
    list: { issues: kept(issues, authors), at: at("12:00"), error: null, whole: true, closedSince: null, ...list },
    approvals: { items: approvals, closing: [], error: null }, inbox: box.items, left: (box.handedUp ?? []).map((m) => m.order).filter(Boolean), live, runs: live ? runsByOrder(live) : undefined,
  });
  // The page gets it as JSON
  return JSON.parse(JSON.stringify(desk({ issues: { at: at("12:00"), home: null, runs: live ? null : "The data is not there yet.", inbox: box.error, projects, ...said }, live, inbox: box, home: all, able: ABLE, now: NOW, ...over })));
}
const by = (state, key) => state.issues.find((i) => i.key === key);
const pick = (object, ...keys) => Object.fromEntries(keys.map((k) => [k, object[k]]));

test("each issue is in one state of the page, whatever SIA calls it", () => {
  const s = stateOf({
    issues: [issue(1), issue(2, { labels: ["project:my-app", "needs-triage"] }), issue(3), issue(4, { blocked_by: [3] }), issue(5), issue(6), closed(7), closed(8, { state_reason: "not_planned" }), closed(9)],
    approvals: approve(3, 4, 5),
    live: liveOf({ runs: [run(5, "#5", "running", ["implement 11:00"]), run(6, "#6", "failed"), run(7, "#7", "succeeded")] }),
  });
  assert.deepEqual(Object.fromEntries(s.issues.map((i) => [i.key, i.state])), { "#1": "suggested", "#2": "suggested", "#3": "queued", "#4": "queued", "#5": "working", "#6": "needs", "#7": "done", "#8": "dropped", "#9": "dropped" });
  assert.deepEqual(s.trouble, []);
  assert.deepEqual([by(s, "#8").unsure, by(s, "#9").unsure], [null, "It was closed as completed, and no Run of SIA's did it. Who closed it is not recorded."]);
  assert.deepEqual(s.issues.filter((i) => i.can.length).map((i) => [i.key, ...i.can]).sort(), [["#1", "accept"], ["#2", "accept"], ["#6", "retry"]], "a SIA without the moves on an Order takes a yes, and sorts and stops nothing from a page");
});

test("what was added with a yes stands apart from the text of an issue that had one, and the same words in any other are its text", () => {
  const text = "Mint tea.", body = `${text}\n\n## Note from the approval\n\nSmall.\n\n(The decision maker wrote this when approving the Order. Where it narrows the scope or adds facts, this section counts.)`;
  const s = stateOf({ issues: [1, 2, 3, 4].map((n) => issue(n, { body })), approvals: approve(2), live: liveOf({ runs: [run(3, "#3", "failed"), run(4, "#4", "running", ["implement 11:00"])] }) });
  const added = [{ by: "you", says: "Small." }];
  assert.deepEqual([1, 2, 3, 4].map((n) => pick(by(s, `#${n}`), "state", "ask", "added")), [{ state: "suggested", ask: body, added: [] }, { state: "queued", ask: text, added }, { state: "needs", ask: text, added }, { state: "working", ask: text, added }]);
  const guests = stateOf({ queue: { repo: "me/orders", trusted: ["me", "friend"] }, issues: [issue(2, { body }), issue(3, { body })], authors: { 2: "friend", 3: "me" }, approvals: approve(2, 3) });
  assert.deepEqual(["#2", "#3"].map((key) => pick(by(guests, key), "ask", "added")), [{ ask: body, added: [] }, { ask: text, added }], "a guest's issue has the words of the guest");
});

test("one at work: its station, since when, and what it changed so far", () => {
  const live = liveOf({ runs: [run(5, "#5", "running", ["implement 11:00 11:20", "review 11:20 11:25", "implement 11:25"])] });
  const look = { runs: [{ run: "a-0005", folder: "/w/a-0005", files: { count: 3, whole: true, list: [["M", "a.js"], ["A", "b.js"], ["D", "c.js"]] }, problem: null }], own: null };
  const one = by(stateOf({ issues: [issue(5)], approvals: approve(5), live, trees: { "my-app": { answer: look, error: null, at: NOW } } }), "#5");
  assert.deepEqual(pick(one, "label", "n", "project", "title", "ask", "askWhole", "line", "step", "stepSince", "since", "begun", "tries", "need", "result", "review"), {
    label: "#5", n: 5, project: "my-app", title: "T5", ask: "B5", askWhole: true, line: "default", step: 0, stepSince: ms("11:25"), since: ms("11:00"), begun: ms("11:00"), tries: 1, need: null, result: null, review: null,
  });
  assert.deepEqual([one.files.map((f) => `${f.kind} ${f.path}`), one.filesWhole, one.files[0].plus], [["changed a.js", "new b.js", "deleted c.js"], true, null], "how many lines is not known, and not 0");
  assert.deepEqual(one.log.map((l) => [l.who, l.text]), [["you", "Asked for this."], ["sia", "Started."], [null, "Implement: 20 min."], [null, "Review: 5 min."]]);
  assert.deepEqual([by(stateOf({ issues: [issue(5)], approvals: approve(5), live }), "#5").files, by(stateOf({ issues: [issue(5)] }), "#5").files], [null, []], "nobody looked yet, and nothing began");
});

test("what goes on now stands under the key of its issue, and only for one that is in work and was at this station when SIA was asked", () => {
  const live = liveOf({ runs: [run(1, "#1", "running", ["implement 11:00 11:40", "review 11:40"]), run(2, "#2", "waiting", ["implement 11:00 11:10", "wait 11:10"]), run(3, "#3", "running", ["implement 11:20"]), run(4, "#4", "succeeded", ["implement 9:00 9:10"])] });
  const news = (steps) => ({ steps, going: [], last: [], since: null, todo: [] }), runs = { "a-0001": news(1), "a-0002": news(2), "a-0003": news(3), "a-0004": news(4), "a-0009": news(9) };
  const here = (at) => stateOf({ issues: [issue(1), issue(2), issue(3), issue(4)], approvals: approve(1, 2, 3, 4), live, inbox: { items: [item(14, { run: "a-0002", order: "#2" })] }, doing: at && { at, runs, closed: [] } }).here;
  assert.deepEqual(here(ms("11:59")), { "#1": news(1), "#3": news(3) });
  assert.deepEqual(here(ms("11:30")), { "#3": news(3) }, "#1 was at the station before then");
  assert.deepEqual(here(undefined), {});
});

test("at a station that SIA runs itself, and one that stands still for a while without needing the person", () => {
  const one = (r) => by(stateOf({ issues: [issue(5)], approvals: approve(5), live: liveOf({ runs: [r] }) }), "#5");
  assert.deepEqual(pick(one(run(5, "#5", "running", ["implement 11:00 11:20", "check 11:20"])), "step", "doing"), { step: 2, doing: null });
  assert.deepEqual(pick(one(run(5, "#5", "waiting", ["review 11:00 11:20", "wait 11:20"])), "state", "step", "stepSince", "doing"), { state: "working", step: 1, stepSince: null, doing: { 1: ["It has all its answers, and goes on when a place is free."] } });
  assert.equal(one(run(5, "#5", "stopped", ["implement 11:00 11:20"], { carries_on: true })).state, "working");
});

test("up next in SIA's own order, with what one waits for in words", () => {
  const s = stateOf({
    issues: [issue(3), issue(1), issue(4), issue(2, { blocked_by: [3, 4] }), issue(6, { labels: ["project:my-app", "sia-spec"] }), issue(7), issue(8)],
    approvals: { ...approve(1, 2, 3, 4), 6: { approved: false, lock: { project: "my-app" } }, 7: { approved: true, source: "a-0009", lock: { project: "my-app" } }, 8: { approved: true, lock: { project: "gone" } } },
    live: liveOf({ runs: [run(9, "", "running", ["implement 11:00"])] }),
  });
  const line = s.issues.filter((i) => i.state === "queued").sort((a, b) => a.rank - b.rank);
  assert.deepEqual(line.map((i) => [i.rank, i.key, i.waitsFor]), [
    [1, "#1", null], [2, "#3", null], [3, "#4", null],
    [4, "#2", "Waits for #3, T3 and #4, T4"],
    [5, "#6", "SIA does the issues that it was split into, never this one itself"],
    [6, "#7", "Waits until the Run that suggested it is over"],
    [7, "#8", "Waits until the project gone is connected to SIA"],
  ]);
  assert.deepEqual([line[0].since, line[4].since], [ms("8:15"), null], "since it was approved, where the home says when");
});

test("a question about an issue: the question, why, the choices and what a click answers", () => {
  const text = "Answer this question?\nUntil you answer: Run 5 waits.\n\nThe whole question.\n│ Which day starts a week?\n│ \n│ Saved lists keep theirs.\n│ \n│ Choices:\n│ - Monday\n│ - Sunday";
  const s = stateOf({
    issues: [issue(5)], approvals: approve(5),
    live: liveOf({ runs: [run(5, "#5", "waiting", ["implement 11:00 11:20", "wait 11:20"])], desk: { asked: { 14: at("11:21") } } }),
    inbox: { items: [item(14, { run: "a-0005", order: "#5", text, marked: true, triage: "SIA would say: Monday. Most lists do." })] },
  });
  assert.equal(s.issues.length, 1, "it is not there a second time");
  const one = by(s, "#5");
  assert.deepEqual(pick(one, "state", "since", "can", "step", "doing"), { state: "needs", since: ms("11:21"), can: ["answer"], step: 0, doing: null });
  assert.deepEqual(one.need, {
    kind: "question", text: "Which day starts a week?", options: ["Monday", "Sunday"], tried: null, handsOn: false, byHand: null, suggest: null, change: null, parts: [], marked: false, pull: null, own: ["Until you answer: Run 5 waits."],
    whole: "Which day starts a week?\n\nSaved lists keep theirs.\n\nChoices:\n- Monday\n- Sunday",
    why: "Saved lists keep theirs.\n\nSIA would say: Monday. Most lists do.",
    starts: false, item: { n: 14, digest: "d14", takes: ["answer"] },
  });
  assert.deepEqual(one.log.at(-1), { at: ms("11:21"), who: "sia", text: "Which day starts a week?", kind: "question" });
});

test("may SIA start this: a question with two choices, all of SIA's words, and no guess of what is better", () => {
  const ask = (over) => by(stateOf({ issues: [issue(2)], inbox: { items: [item(15, { kind: "approval", approval: "order", order: "#2", about: "Order #2", text: "SIA wants to start #2.\n\nIt changes one file.", ...over })] } }), "#2");
  assert.deepEqual(pick(ask().need, "kind", "text", "options", "why"), { kind: "question", text: "May SIA start this?", options: ["Start it", "Do not start it"], why: "SIA wants to start #2.\n\nIt changes one file." });
  assert.deepEqual([ask().need.item.takes, ask().can], [["accept", "reject"], ["answer"]], "in the order of the choices");
  const marked = ask({ marked: true, triage: "Yes, it is small.", text: "Why you are asked: SIA proposed it.\n\nThe whole Order.\n│ ## Why\n│ It is slow.\n│ \n│ ## Deliverable\n│ A list." }).need;
  assert.deepEqual(pick(marked, "text", "why", "parts", "own", "marked"), { text: "May SIA start this?", why: "It is slow.\n\nYes, it is small.", parts: [{ title: "The whole Order", text: "## Deliverable\nA list." }], own: ["Why you are asked: SIA proposed it."], marked: false });
  const asks = (about, order = "#2") => ask({ approval: "change", about, order }).need.text;
  assert.deepEqual([asks("Change this approved Order? #2 “A list?”"), asks("Approve this Order, split from spec #2? #4 “A list”")], ["Change this approved Order?", "Approve this Order, split from spec #2? #4 “A list”"], "the page names the Order itself, but no other one");
  assert.deepEqual(pick(ask({ approval: "spec", about: "a spec" }).need, "text", "options"), { text: "a spec", options: ["Accept", "Reject"] });
  assert.deepEqual(pick(ask({ approval: null, about: "" }).need, "text", "options"), { text: "Item 15", options: ["Accept", "Reject"] }, "from a SIA that does not say what it is for");
  const change = [{ of: "approved", says: [], lines: [{ far: false, pieces: [{ how: "out", text: "- It prints." }] }] }];
  assert.deepEqual([ask({ approval: "change", change }).need.change, ask().need.change ?? null], [change, null], "what SIA says of a change goes through as it is");
  const damaged = ask({ damaged: true });
  assert.deepEqual([damaged.can, damaged.need.options, damaged.need.item.takes], [[], [], []], "SIA takes no answer to it");
});

test("an issue that SIA left to the person is one thing that waits, and takes the yes or the no itself", () => {
  const left = (over = {}) => ({ number: 3, at: at("9:00"), by: "keeper", text: "Approve this Order? #4 “T4”\nWhy you are asked: …", marked: true, order: "#4", why: "Two ways are open.", ...over });
  const advice = [{ item: null, order: "#4", answer: "yes", why: "It is small.", alone: "SIA looked at it before and left it to you: “Two ways are open.”.", at: at("9:05") }];
  const look = (over = {}, more = {}) => stateOf({ issues: [issue(4)], able: ALL, inbox: { handedUp: [left(over)], advice }, ...more });
  const s = look(), one = by(s, "#4");
  assert.deepEqual(s.issues.map((i) => i.key), ["#4"], "it is not there a second time");
  assert.deepEqual(pick(one, "label", "title", "project", "ask", "state", "since", "begun", "can", "digest"), { label: "#4", title: "T4", project: "my-app", ask: "B4", state: "needs", since: ms("9:00"), begun: null, can: ["accept", "dismiss", "hold"], digest: JSON.stringify(["T4", "B4"]) });
  assert.deepEqual(pick(one.need, "kind", "starts", "text", "options", "why", "marked", "own", "item"), {
    kind: "question", starts: true, text: "May SIA start this?", options: ["Start it", "Do not start it"], why: "SIA left it to you. Its reason:\n│ Two ways are open.", marked: true, own: [], item: null,
  });
  assert.deepEqual([one.advice.answer, one.advice.why, one.log.at(-1)], ["yes", "It is small.", { at: ms("9:00"), who: "sia", text: "May SIA start this?", kind: "question" }]);
  assert.deepEqual([look({ by: "kernel", why: "It changes the Kernel." }), look({ why: "" })].map((x) => by(x, "#4").need.why), ["SIA left it to you. It changes the Kernel.", "SIA left it to you."], "SIA's own words need no border");

  const state = (more, over) => { const x = look(over, more); return [by(x, "#4")?.state, x.issues.filter((i) => i.state === "needs").map((i) => i.key).join(" ")]; };
  assert.deepEqual(state({ approvals: approve(4) }), ["queued", ""], "the person said yes a moment ago, and the inbox is older");
  assert.deepEqual(state({ approvals: { 4: { held: at("10:00") } } }), ["suggested", ""], "they keep it for later");
  assert.deepEqual(state({ issues: [closed(4, { state_reason: "not_planned" })] }), ["dropped", ""]);
  assert.deepEqual(state({ approvals: approve(4), live: liveOf({ runs: [run(5, "#4", "running", ["implement 11:00"])] }) }), ["working", ""]);
  assert.deepEqual(state({ inbox: { handedUp: [left()], items: [item(15, { kind: "approval", approval: "order", order: "#4" })] } }), ["needs", "#4"], "an item of the inbox comes first");
  // Where the page does not know whether it was approved, or does not have the issue, or SIA is too old to name it, the question stands by itself.
  const matter = `matter:3:${at("9:00")}`;
  assert.deepEqual([state({ approvals: null }), state({}, { order: "#77" }), state({}, { order: null }), state({}, { order: undefined })], [["suggested", matter], ["suggested", matter], ["suggested", matter], ["suggested", matter]]);
});

test("what waits and belongs to no issue stands alone, with a name of its own", () => {
  const s = stateOf({
    live: liveOf({ runs: [run(9, "", "running", [], { agency: "sia", category: "picking" })], desk: { asked: { 16: at("10:00") } } }),
    inbox: {
      items: [item(16, { run: "a-0009", text: "Which plan comes first?\nWhy: both are open." }), item(17, { kind: "approval", approval: "order", order: "my-app#40", about: "Order my-app#40" }), item(18, { kind: "approval", order: "#77" })],
      handedUp: [{ number: 3, at: at("9:00"), by: "keeper", text: "Please look at this.\nThe list is old.", marked: true }],
    },
  });
  assert.deepEqual(s.issues.map((i) => pick(i, "key", "label", "n", "project", "title", "state", "since", "can", "unsure")), [
    { key: "item:16", label: "", n: null, project: "sia", title: "Which plan comes first?", state: "needs", since: ms("10:00"), can: ["answer"], unsure: null },
    { key: "item:17", label: "my-app#40", n: 40, project: "my-app", title: "Order my-app#40", state: "needs", since: null, can: ["answer"], unsure: null },
    { key: "item:18", label: "#77", n: 77, project: "sia", title: "Item 18", state: "needs", since: null, can: ["answer"], unsure: "Which project this belongs to is not known." },
    { key: `matter:3:${at("9:00")}`, label: "", n: null, project: "sia", title: "Please look at this.", state: "needs", since: ms("9:00"), can: [], unsure: null },
  ]);
  assert.deepEqual(s.issues.map((i) => i.added), [[], [], [], []], "nobody added anything to them");
  assert.deepEqual([s.issues[0].need.why, s.issues[3].need.why, s.issues[3].need.whole], ["Why: both are open.", "The list is old.", "Please look at this.\nThe list is old."]);
  assert.deepEqual(s.projects.map((p) => p.id), ["my-app", "sia"]);
});

test("what SIA would answer goes to the item that waits, or to the Order that waits for a yes without one, and to nothing else", () => {
  const says = (of, over = {}) => ({ item: null, order: null, answer: "yes", why: `Why ${of}.`, alone: "", at: at("11:00"), ...(typeof of === "number" ? { item: of } : { order: of }), ...over });
  const s = stateOf({
    issues: [issue(1), issue(2), issue(3), issue(4), issue(5), closed(6)], approvals: approve(2, 4, 5, 6),
    live: liveOf({ runs: [run(2, "#2", "waiting", ["implement 9:00"], { kernel_waiting: "question" }), run(3, "#3", "failed"), run(5, "#5", "running", ["implement 11:00"]), run(6, "#6", "succeeded")] }),
    inbox: {
      items: [item(15, { kind: "approval", run: "a-0002" }), item(16, { text: "Which plan comes first?" })],
      advice: [says(15, { answer: "no", alone: "It changes who may approve." }), says(16, { order: "#5" }), says(98, { order: "#3" }), says("#3"), says("#1", { answer: "no" }), says("#2"), says("#4"), says("#5"), says("#6"), says(99), says("#99")],
    },
  });
  assert.deepEqual(Object.fromEntries(s.issues.map((i) => [i.key, i.advice])), {
    "#1": { answer: "no", why: "Why #1.", alone: "", at: ms("11:00") }, // a suggestion
    "#2": { answer: "no", why: "Why 15.", alone: "It changes who may approve.", at: ms("11:00") }, // its item is what waits, so the advice is about that
    "#3": { answer: "yes", why: "Why #3.", alone: "", at: ms("11:00") }, // failed; item 98 about it waits no more
    "#4": null, "#5": null, "#6": null, // up next, in work and done: nobody waits for an answer any more
    "item:16": null, // it asks for words, and a yes is no answer to that
  });
  const older = stateOf({ issues: [issue(1)], inbox: { items: [item(16)] } });
  assert.deepEqual(older.issues.map((i) => i.advice), [null, null], "a SIA that gives none");
});

test("a finished change: what came of it from its note, and null for what no note says", () => {
  const note = "## What changed\nA list opens on the day somebody opens it.\n\n## What ran\n12 tests passed, 2 of them new.\n\n## How to try it\nOpen list.html.\n\n## What was not done\nNo phone was tried.";
  const runs = [run(6, "#7", "failed", ["implement 9:00 9:10"], { result: "The tests failed." }), run(7, "#7", "succeeded", ["implement 10:00 10:10", "review 10:10 10:15", "check 10:15 10:16"]), run(8, "#8", "succeeded", ["implement 9:00 9:30"], { no_delivery: "already", result: "It was there already." })];
  const s = stateOf({ issues: [closed(7), closed(8)], approvals: approve(7, 8), live: liveOf({ runs, desk: { notes: { "a-0007": note } } }) });
  const [one, other] = [by(s, "#7"), by(s, "#8")];
  assert.deepEqual(one.result, { says: "A list opens on the day somebody opens it.", tests: { passed: 12, added: 2, failed: null, names: null }, try: "Open list.html.", care: "No phone was tried.", note, notice: null, look: null, link: null });
  assert.deepEqual(pick(one, "state", "doneAt", "since", "step", "tries", "review", "files"), { state: "done", doneAt: ms("10:16"), since: ms("10:16"), step: 4, tries: 2, review: { says: null, rounds: 1 }, files: null });
  assert.deepEqual(one.log.map((l) => l.text), ["Asked for this.", "Started.", "Implement: 10 min.", "The tests failed.", "Started.", "Implement: 10 min.", "Review: 5 min.", "Check: 1 min.", "Delivered.", "Closed."]);
  assert.deepEqual([other.result.says, other.result.note, other.result.tests, other.review], ["It was there already.", null, null, null]);
  const untested = (desk) => by(stateOf({ issues: [closed(8)], live: liveOf({ runs: [runs[2]], desk }) }), "#8").untested;
  assert.deepEqual([untested({ untested: ["a-0008"] }), untested({ untested: [] }), untested({})], [true, false, false]);
  const rounds = (...visits) => by(stateOf({ issues: [closed(7)], live: liveOf({ runs: [run(7, "#7", "succeeded", visits)] }) }), "#7").review.rounds;
  assert.equal(rounds("implement 9:00 9:10", "review 9:10 9:15", "implement 9:15 9:20", "review 9:20 9:25", "wait 9:25 9:40", "review 9:40 9:45", "review 11:00 11:05"), 2, "a question or a stop in the middle of a review is no new one");
  const two = line({ stations: [["implement", "agent"], ["review", "reviewer"], ["taste", "reviewer"], ["land", "kernel"]].map(([id, by]) => ({ id, station: id, by, back: null })) });
  const read = (...visits) => by(stateOf({ issues: [closed(7)], live: liveOf({ lines: [two], runs: [run(7, "#7", "succeeded", visits)] }) }), "#7").review.rounds;
  assert.deepEqual([read("implement 9:00 9:10", "review 9:10 9:15", "taste 9:15 9:20", "land 9:20 9:21"), read("implement 9:00 9:10", "review 9:10 9:15", "taste 9:15 9:20", "implement 9:20 9:25", "review 9:25 9:30", "taste 9:30 9:35")], [1, 2], "two stations that judge one after the other are one round");
});

test("ready to judge: a change to the Kernel, and a pull request that SIA left to the person", () => {
  const kernel = run(5, "#5", "waiting", ["implement 9:00 9:10", "review 9:10 9:20", "wait 9:20"], { agency: "sia", category: "kernel", kernel_waiting: "Read the summary in a terminal." });
  const pull = { number: 12, url: "https://github.com/me/my-app/pull/12" };
  const left = run(6, "#6", "succeeded", ["implement 9:00 9:10", "review 9:10 9:20"], { to_merge: pull });
  const s = stateOf({ issues: [issue(5, { labels: [] }), closed(6)], approvals: approve(5, 6), live: liveOf({ runs: [kernel, left], desk: { notes: { "a-0005": "## What changed\nIt is quicker." } } }) });
  const [one, other] = [by(s, "#5"), by(s, "#6")];
  assert.deepEqual([one.state, one.need.kind, one.need.text, one.can, one.touches, one.result.says, one.line, one.step, one.since], ["needs", "review", "Read the summary in a terminal.", [], "SIA's own Kernel", "It is quicker.", "kernel", 3, ms("9:20")]);
  assert.match(s.lines.find((l) => l.id === "kernel").unsure, /does not describe this Line/);
  assert.deepEqual([other.state, other.need.kind, other.need.pull, other.can, other.unsure, other.doneAt], ["needs", "review", { name: "pull request #12", url: pull.url, fits: null, checks: null }, [], "Whether you merged it already is not known.", null]);
});

test("a pull request that SIA left to the person: it waits while it is open, and is over when it was merged or closed", () => {
  const url = "https://github.com/me/my-app/pull/12";
  const left = run(6, "#6", "succeeded", ["implement 9:00 9:10", "review 9:10 9:20"], { to_merge: { number: 12, url } });
  const told = (pulls) => stateOf({ issues: [closed(6)], approvals: approve(6), live: liveOf({ runs: [left] }), pulls: { known: { [url]: pulls }, error: null, at: null } });
  const facts = (s) => { const i = by(s, "#6"); return [i.state, i.unsure, i.since, i.doneAt, i.need?.kind ?? null, i.log.at(-1).text]; };

  assert.deepEqual(facts(told({ state: "open", at: null })), ["needs", null, ms("9:20"), null, "review", "Closed."]);
  const merged = told({ state: "merged", at: at("11:45") }), dropped = told({ state: "closed", at: at("11:45") });
  assert.deepEqual(facts(merged), ["done", null, ms("11:45"), ms("11:45"), null, "Merged pull request #12."]);
  assert.deepEqual(facts(dropped), ["dropped", "Its pull request was closed and not merged. Who closed it is not recorded.", ms("11:45"), null, null, "Closed pull request #12 without merging it."]);
  assert.deepEqual([merged, dropped].map((s) => s.work.slice(1).map((w) => [w.step, w.wait, w.from, w.to, w.out])), [
    [[1, false, ms("9:10"), ms("9:20"), "asked"], [1, true, ms("9:20"), ms("11:45"), "on"]],
    [[1, false, ms("9:10"), ms("9:20"), "asked"], [1, true, ms("9:20"), ms("11:45"), "stopped"]],
  ], "until then it waited for the person");
});

test("whose change the page can show: the Run that delivered, or left its pull request to the person, and no other", () => {
  const url = "https://github.com/me/my-app/pull/12", went = ["implement 9:00 9:10", "review 9:10 9:20"], run6 = (more) => run(6, "#6", "succeeded", went, more);
  const of = (issues, runs, more = {}) => by(stateOf({ issues, approvals: approve(6), live: liveOf({ runs }), ...more }), "#6").changedBy;
  assert.equal(of([closed(6)], [run(5, "#6", "failed", went), run6()]), "a-0006");
  assert.equal(of([closed(6)], [run6({ no_delivery: "unchanged" })]), null, "nothing was delivered");
  for (const [state, whose] of [["open", "a-0006"], ["merged", "a-0006"], ["closed", null]]) assert.equal(of([closed(6)], [run6({ to_merge: { number: 12, url } })], { pulls: { known: { [url]: { state, at: null } }, error: null, at: null } }), whose, state);
  for (const state of ["running", "failed", "stopped"]) assert.equal(of([issue(6)], [run(6, "#6", state, went)]), null, state);
  assert.equal(of([issue(6)], [run(6, "#6", "waiting", [...went, "wait 9:20"], { category: "kernel", kernel_waiting: "Read it in a terminal." })]), null, "a change to the Kernel is read where it is decided");
  assert.equal(of([issue(6)], []), null);
});

test("did not work: what the Run said last, what the ones before it said, and the move that is possible", () => {
  const runs = [run(4, "#5", "failed", [], { result: "No answer from the plan." }), run(5, "#5", "failed", ["implement 9:00 9:10"], { result: "The review failed three times." })];
  const failed = (over = {}) => by(stateOf({ issues: [issue(5)], live: liveOf({ runs, ...over }) }), "#5");
  assert.deepEqual(pick(failed().need, "kind", "text", "tried"), { kind: "failed", text: "The review failed three times.", tried: ["No answer from the plan."] });
  assert.deepEqual([failed().since, failed().can, failed().tries], [ms("9:10"), ["retry"], 2], "SIA starts it again only after a new yes");
  assert.equal(failed({ desk: { whose: { "a-0003": "#5", "a-0004": "#5", "a-0005": "#5" } } }).need.tried, null, "an older one is not in the data: some of them are not all");
  assert.deepEqual([["a-0005"], ["a-0004"], []].map((ids) => failed({ desk: { handed_on: ids } }).need.handsOn), [true, false, false], "a new try begins with the change of the last one");
  assert.deepEqual([{ "a-0004": 2 }, { "a-0004": 2, "a-0005": 1 }, { "a-0009": 3 }, undefined].map((files) => failed({ desk: { by_hand: files } }).need.byHand), [2, 1, null, null], "what somebody changed by hand before any of its tries, the newest time");

  const stopped = (more) => by(stateOf({ issues: [issue(5)], approvals: approve(5), live: liveOf({ runs: [run(5, "#5", "stopped", ["implement 9:00 9:10"], { result: "You stopped SIA." })], ...more }) }), "#5");
  assert.deepEqual([stopped().need.text, stopped().partWay, stopped().need.tried, stopped().can], ["You stopped SIA.", 5, [], ["retry"]]);
  assert.deepEqual([stopped({ running: true }).can, stopped({ running: false }).can], [["retry"], []], "without SIA `sia resume` lasts as long as the Run, so the server refuses it");
});

test("one more try of SIA's own says what the last one said, in line and in work, until the person says yes again", () => {
  const went = ["implement 9:00 9:10"], first = run(4, "#5", "failed", went, { result: "Review did not pass it." });
  const of = (runs, more = {}, facts = {}) => by(stateOf({ issues: [issue(5)], approvals: { 5: { ...approve(5)[5], ...more } }, live: liveOf({ runs, desk: { handed_on: ["a-0004"], ...facts } }) }), "#5");
  const said = { why: "Review did not pass it.", handsOn: true };
  const waits = { run: "", again: "a-0004" }, works = { run: "a-0005", again: "a-0004" };
  assert.deepEqual(pick(of([first], waits), "state", "since", "lastTry", "need"), { state: "queued", since: ms("9:10"), lastTry: said, need: null });
  assert.deepEqual(of([first], waits, { handed_on: [] }).lastTry, { ...said, handsOn: false });
  assert.deepEqual(pick(of([first, run(5, "#5", "running", ["implement 9:11"])], works), "state", "since", "lastTry", "tries"), { state: "working", since: ms("9:11"), lastTry: said, tries: 2 });
  const again = { run: "", lock: { project: "my-app", locked_at: at("10:00") } };
  assert.deepEqual(pick(of([first], again), "state", "since", "lastTry"), { state: "queued", since: ms("10:00"), lastTry: null }, "a yes of theirs, and SIA tries nothing by itself");
  assert.equal(of([first, run(5, "#5", "running", ["implement 10:01"])], { ...again, run: "a-0005" }).lastTry, null);
  assert.deepEqual(pick(of([first, run(5, "#5", "failed", ["implement 9:11 9:20"])], { ...works, approved: false }), "state", "lastTry"), { state: "needs", lastTry: null }, "it waits for the person");
  assert.equal(of([run(5, "#5", "running", ["implement 9:11"])]).lastTry, null, "the first try");
  assert.equal(of([], waits).lastTry, null, "that Run is in no list");
});

test("a Run that failed a moment ago is no matter of the person's yet", () => {
  const s = stateOf({ issues: [issue(5)], approvals: { 5: { ...approve(5)[5], run: "a-0005" } }, live: liveOf({ runs: [run(5, "#5", "failed", ["implement 11:50 11:59"])] }) });
  assert.deepEqual(pick(by(s, "#5"), "state", "need", "lastTry", "doing"), { state: "working", need: null, lastTry: null, doing: { 0: ["It did not work. SIA decides what comes next."] } });
});

/** One issue in each place where an Order can stand, and what SIA wrote down of it. */
const EVERYWHERE = {
  issues: [issue(1), issue(2, { labels: ["project:my-app", "needs-triage"] }), issue(3), issue(4), issue(5), issue(6, { blocked_by: [5] }), issue(7), issue(8), issue(9), issue(10), issue(11), closed(12), closed(13, { state_reason: "not_planned" }), closed(14)],
  approvals: { ...approve(5, 6, 7, 8, 9, 10), 3: { approved: false, held: at("10:30") }, 4: { approved: false, held: at("10:40") } },
  live: liveOf({ runs: [run(4, "#4", "stopped", ["implement 9:00 9:10"]), run(7, "#7", "running", ["implement 11:00"]), run(8, "#8", "waiting", ["wait 9:00"]), run(9, "#9", "stopped", ["implement 9:00 9:10"]), run(10, "#10", "waiting", ["implement 9:00 9:10", "wait 9:10"]), run(11, "#11", "failed", ["implement 9:00 9:10"]), run(12, "#12", "succeeded", ["land 9:00 9:10"])] }),
  inbox: { items: [item(20, { run: "a-0010", order: "#10" })] },
};
const canOf = (s) => Object.fromEntries(s.issues.map((i) => [i.n, i.can.join(" ")]));

test("the moves that SIA can take, by where the Order stands", () => {
  assert.deepEqual(canOf(stateOf({ ...EVERYWHERE, able: ALL })), {
    1: "accept dismiss", 2: "accept dismiss", 3: "accept dismiss", 4: "accept dismiss",
    5: "drop hold first", 6: "drop hold", 7: "drop hold", 8: "drop hold",
    9: "retry drop", 10: "answer drop", 11: "retry drop", 12: "", 13: "restore", 14: "",
  });
});

test("nothing is offered that this home's SIA, this page or this moment does not allow", () => {
  const can = (over) => canOf(stateOf({ ...EVERYWHERE, ...over }));
  const still = can({ able: ALL, live: { ...EVERYWHERE.live, running: false } });
  assert.deepEqual([still[4], still[9], still[11]], ["dismiss", "drop", "retry drop"], "without SIA, going on lasts as long as the Run");
  assert.deepEqual(can({ able: { ...ALL, order: false } }), { 1: "accept", 2: "accept", 3: "accept", 4: "accept", 5: "", 6: "", 7: "", 8: "", 9: "retry", 10: "answer", 11: "retry", 12: "", 13: "", 14: "" }, "a SIA from before the moves on an Order");
  assert.deepEqual(new Set(Object.values(can({ able: {} }))), new Set([""]), "a page that only shows");
  const unread = can({ able: ALL, list: { issues: null, at: null } });
  assert.deepEqual([unread[7], unread[10]], ["", "answer"], "the text of an Order is not known, so the page shows none that a move could count for");
  assert.deepEqual(by(stateOf({ issues: [closed(6)], able: ALL, live: liveOf({ runs: [run(6, "#6", "succeeded", ["review 9:10 9:20"], { to_merge: { number: 12, url: "https://github.com/me/my-app/pull/12" } })] }) }), "#6").can, [], "it is closed");
});

test("one that the person holds is a suggestion again, with since when and the Run that would go on", () => {
  const s = stateOf(EVERYWHERE);
  assert.deepEqual(["#1", "#3", "#4", "#9"].map((k) => pick(by(s, k), "state", "held", "partWay", "need")), [
    { state: "suggested", held: null, partWay: null, need: null },
    { state: "suggested", held: ms("10:30"), partWay: null, need: null },
    { state: "suggested", held: ms("10:40"), partWay: 4, need: null },
    { ...pick(by(s, "#9"), "need"), state: "needs", held: null, partWay: 9 },
  ], "SIA stopped #9 and not the person, so it waits for them");
  assert.equal(by(s, "#3").since, ms("10:30"));
});

test("the front of the line: whom the person named last, but nothing before what it waits for", () => {
  const first = (n, clock) => ({ [n]: { ...approve(n)[n], first: at(clock) } });
  const s = stateOf({ issues: [issue(1), issue(2), issue(3), issue(4, { blocked_by: [1] }), issue(5)], approvals: { ...approve(1, 2, 3, 4, 5), ...first(3, "9:00"), ...first(5, "9:30"), ...first(4, "9:40") } });
  assert.deepEqual(s.issues.sort((a, b) => a.rank - b.rank).map((i) => [i.key, i.first]), [["#5", ms("9:30")], ["#3", ms("9:00")], ["#1", null], ["#2", null], ["#4", ms("9:40")]]);
});

test("what a review found is called by its first finding, and an issue of the person keeps its title", () => {
  const body = "1. The list forgets its order.\nSeen twice.\n\n2. A test waits two seconds";
  const found = { approved: false, lock: null, source: "a-0009" };
  const s = stateOf({ issues: [issue(1, { title: "Follow-ups", body }), issue(2, { title: "Follow-ups", body: "1. Only one" }), issue(3, { title: "No list", body: "It has none." }), issue(4, { title: "Mine", body })], approvals: { 1: found, 2: found, 3: found } });
  assert.deepEqual(["#1", "#2", "#3", "#4"].map((k) => by(s, k).title), ["The list forgets its order, and 1 more", "Only one", "No list", "Mine"]);
});

test("where one repository has the issues of several projects, the project before the title is left out", () => {
  const s = stateOf({ issues: [issue(1, { title: "[my-app] Sort the list" }), issue(2, { title: "[other] Sort the list" })] });
  assert.deepEqual([by(s, "#1").title, by(s, "#2").title], ["Sort the list", "[other] Sort the list"]);
});

test("what the page has to know of the home itself: what to type for it, what it lacks, and where its Orders live", () => {
  const setup = { text: "Set it up first.", command: "sia init" };
  assert.deepEqual(stateOf({ home: { command: "/opt/sia --home /h", setup, local: true, chooser: true } }).home, { command: "/opt/sia --home /h", setup, local: true, chooser: true, viewOnly: null });
  assert.deepEqual(stateOf().home, { command: null, setup: null, local: null, chooser: false, viewOnly: null }, "not known");
});

test("whose idea it was: the person's, somebody else's, or SIA's own with the work it came from", () => {
  const picking = run(3, "", "succeeded", [], { category: "picking", agency: "sia" });
  const live = liveOf({ runs: [run(5, "#1", "succeeded"), picking], desk: { whose: { "a-0005": "#1", "a-0003": "picking", "a-0002": "" } } });
  const found = (source) => ({ approved: false, lock: null, source });
  const s = stateOf({
    issues: [issue(1), issue(2), issue(3), issue(4), issue(5, { labels: ["needs-triage"] }), issue(6, { labels: ["sia-ticket"] })], approvals: { 2: found("a-0005"), 3: found("a-0003"), 4: found("a-0002") }, live,
  });
  assert.deepEqual(["#1", "#2", "#3", "#4", "#5", "#6"].map((k) => by(s, k).from).map((f) => [f.who, f.why, f.issue]), [
    ["you", null, null], ["sia", "SIA saw it while it worked on #1, T1.", "#1"], ["sia", "SIA chose it as its next work.", null], ["sia", null, null], ["sia", null, null], ["sia", "SIA split it off from a larger issue.", null],
  ]);
  assert.deepEqual(["#1", "#2", "#3", "#4"].map((k) => by(s, k).log[0]).map((l) => [l.who, l.text]), [["you", "Asked for this."], ["sia", "Saw it while it worked on #1, T1."], ["sia", "Chose it as its next work."], ["sia", "Suggested this."]]);
  const told = (body, over = {}) => by(stateOf({ issues: [issue(3, { body, ...over })], approvals: over.labels ? {} : { 3: found("a-0003") }, live }), "#3").from.says;
  const says = "## Why\nTwo people asked for it.\n\n## Deliverable\nA list by date.";
  assert.deepEqual([told(says), told(says, { labels: ["sia-picked"] }), told("## Why\n\n## Deliverable\nx")], ["Two people asked for it.", "Two people asked for it.", null], "in its own words, where it gave some");
  const onGitHub = (author) => by(stateOf({ queue: { repo: "Me/orders", trusted: ["me", "friend"] }, issues: [issue(1)], authors: { 1: author } }), "#1")?.from;
  assert.deepEqual([onGitHub("me").who, onGitHub("friend").who, onGitHub("friend").why, onGitHub("stranger")], ["you", "other", "friend filed it on GitHub.", undefined]);
});

test("SIA itself: its own branch is the one that the look at its folder names, and its copies come from a version", () => {
  const own = { folder: "/me/sia", branch: "master", problem: null, more: 4, trees: [{ folder: "/me/sia", branch: null, commit: null, subject: null, at: null, ahead: null, unsaved: 0, gone: false }] };
  const sia = (runs) => stateOf({ trees: { sia: { answer: { runs, own }, error: null, at: NOW } } }).projects.find((p) => p.id === "sia"), copy = (from) => ({ run: "a-0009", folder: "/w/a-0009", from, files: null, problem: null });
  assert.deepEqual([sia([]).branch, sia([]).moreTrees], ["master", 4], "and how many of the person's the look left out");
  assert.deepEqual(sia([copy({ version: 384 }), copy(null)]).worktrees.map((w) => [w.from, w.last, w.ahead]), [[null, null, null], ["version 384", null, null], [null, null, null]]);
});

test("an issue of somebody whom SIA does not trust is left out and counted", () => {
  const s = stateOf({ queue: { repo: "me/orders", trusted: ["me"] }, issues: [issue(1), issue(2)], authors: { 1: "me", 2: "stranger" } });
  assert.deepEqual([s.issues.map((i) => i.key), s.projects[0].outside, s.projects[1].outside], [["#1"], 1, 0]);
});

test("where SIA could not look at all of its copy, the number is the least there are, and none found is not known", () => {
  const seen = [[3, true], [0, true], [4000, false], [0, false], null].map((x, k) => ({ run: `a-000${k + 1}`, folder: `/w/${k}`, from: null, files: x && { count: x[0], whole: x[1], list: [] }, problem: null }));
  const s = stateOf({ trees: { "my-app": { answer: { runs: seen, own: null }, error: null, at: NOW } } });
  assert.deepEqual(s.projects[0].worktrees.map((w) => [w.changed, w.atLeast]), [[3, false], [0, false], [4000, true], [null, true], [null, false]]);
});

test("a project: its goal, how far SIA goes alone in it, and the folders on this computer", () => {
  const look = {
    runs: [{ run: "a-0005", folder: "/w/a-0005", from: { branch: "main", commit: "c".repeat(40) }, to: "sia/a-0005", files: { count: 4, whole: true, list: [] }, problem: null }, { run: "a-0006", folder: null, from: null, files: null, problem: "gone" }],
    own: { folder: "/me/my-app", branch: "main", problem: null, more: 0, trees: [{ folder: "/me/my-app", branch: "main", commit: "d".repeat(40), subject: "A start", at: at("10:00"), ahead: 0, unsaved: 2, gone: false }, { folder: "/me/old", branch: "old", unsaved: null, gone: true }] },
  };
  const s = stateOf({ issues: [issue(5)], approvals: approve(5), live: liveOf({ runs: [run(5, "#5", "running", ["implement 11:00"])] }), trees: { "my-app": { answer: look, error: null, at: NOW } } });
  assert.deepEqual(s.projects[0], {
    id: "my-app", name: "my-app", connected: true, what: null, folder: "/me/my-app", folderGone: null, branch: "main", repo: null, target: null, check: null, saves: null, tests: null, bring: null, lines: ["default"], autopilot: false, autopilotWithGoal: false, merges: "sia", goal: { text: "Lists that everybody can use.", repo: null, groups: [], conditions: [] },
    worktrees: [{ branch: "main", from: null, to: null, folder: "/me/my-app", changed: 2, atLeast: false, ahead: 0, last: { at: Date.parse(at("10:00")), says: "A start" }, yours: true, issue: null },
      { branch: null, from: "main", to: "sia/a-0005", folder: "/w/a-0005", changed: 4, atLeast: false, ahead: null, last: null, yours: false, issue: "#5" }],
    moreTrees: 0, outside: 0, whole: true, closedSince: null, at: NOW, place: { id: "my-app", where: null }, closed: null, can: ["ask", "later", "unpause"],
  });
  assert.deepEqual(pick(s.projects[1], "id", "name", "folder", "branch", "goal", "worktrees", "can"), { id: "sia", name: "SIA itself", folder: null, branch: null, goal: { text: null, repo: null, groups: null, conditions: null }, worktrees: null, can: ["unpause"] });
  const levels = (over) => stateOf({ live: liveOf({ lines: over && [line(over), line({ agencies: ["sia"], delivers: "version", picks: true, kernel_approves: true })] }) }).projects.map((p) => [p.autopilot, p.merges]);
  assert.deepEqual(levels({ delivers: "pr" }), [[false, "ask"], [true, "sia"]]);
  assert.deepEqual(levels({ delivers: "pr", triage_approves: ["my-app"] })[0], [true, "ask"]);
  assert.deepEqual(levels(null), [[null, null], [null, null]], "the settings cannot be read");
  const waits = (lines) => stateOf({ live: liveOf({ lines }) }).projects.map((p) => p.autopilotWithGoal);
  assert.deepEqual([waits([line({ triage_waits_for_goal: ["my-app"] })]), waits([line()]), waits(null)], [[true, null], [false, null], [null, null]], "only a goal is missing for that");
  const can = (able) => stateOf({ able }).projects.map((p) => p.can.join(" "));
  assert.deepEqual([can(ALL), can({ ask: true }), can({})], [["ask later pause unpause", "pause unpause"], ["ask", ""], ["", ""]], "to keep something for later is a choice only where asking starts it");
});

test("the tests of a project that did not pass yet, for every page alike, and what SIA is asked with to connect it again", () => {
  const FOUND = { name: "my-app", passed: false, says: "Exit code 1.", notes: ["SIA took nothing."], at: NOW - 60_000 }, of = (more, tests = [FOUND], home = {}) => stateOf({ home: { local: true, about: { "my-app": { goal: null, branch: "main", repo: "local/my-app", folder: "/me/my-app", check: "npm test" } }, ...home }, doing: { at: NOW, runs: {}, closed: [], tests }, ...more }).projects;
  assert.deepEqual(of()[0].tests, { trying: false, passed: false, says: "Exit code 1.", notes: ["SIA took nothing."], at: NOW - 60_000 });
  assert.deepEqual([of({}, [])[0].tests, of({}, null)[0].tests, of()[1].tests], [null, null, null], "nobody tried them, this SIA does not say, and SIA itself is not connected");
  assert.deepEqual(of({}, [], { trying: ["my-app"] })[0].tests, { trying: true, passed: null, says: "", notes: [], at: null }, "SIA tries them for the first time");
  assert.equal(of({}, [FOUND], { trying: ["my-app"] })[0].tests.trying, true);
  const none = of({}, [{ ...FOUND, passed: true }], { about: { "my-app": { goal: null, branch: "main", repo: "local/my-app", folder: "/me/my-app", check: "true" } } })[0];
  assert.deepEqual([none.tests, none.check], [null, "true"], "an older SIA says that this passed, and it is no test");
  assert.deepEqual(pick(of()[0], "target", "check"), { target: "/me/my-app", check: "npm test" });
  assert.deepEqual(of({ able: { connect: true } }).map((p) => p.can), [["connect"], []]);
  assert.deepEqual(of({ able: { open: true } }).map((p) => p.can), [["open"], []], "its folder can be shown also where SIA's own program is not there, and SIA's own is not theirs");
});

test("the person's folder is gone: the project says so, until SIA works on another one", () => {
  const own = { folder: "/me/my-app", problem: "This folder is no longer there.", gone: true, more: 0, trees: [] };
  const of = (folder, look = own) => { const s = stateOf({ home: { local: true, about: { "my-app": { goal: null, branch: "main", repo: "local/my-app", folder } } }, trees: { "my-app": { answer: { runs: [], own: look }, error: null, at: NOW } } }); return [s.projects[0].folderGone, s.trouble]; }, opens = (folder, look) => stateOf({ able: { open: true }, home: { local: true, about: { "my-app": { goal: null, branch: "main", repo: "local/my-app", folder } } }, trees: { "my-app": { answer: { runs: [], own: look }, error: null, at: NOW } } }).projects[0].can;
  assert.deepEqual(of("/me/my-app"), [true, [{ what: "folders", project: "my-app", text: "my-app: This folder is no longer there.", since: null }]]);
  assert.deepEqual(of("/me/moved"), [null, []], "the look is older than the choice");
  assert.deepEqual(stateOf({ trees: { sia: { answer: { runs: [], own: { ...own, folder: "/me/sia" } }, error: null, at: NOW } } }).trouble.map((t) => t.text), ["SIA itself: This folder is no longer there."]);
  assert.deepEqual([of("/me/my-app", { ...own, problem: null, gone: false }), of(null, null), stateOf().projects[0].folderGone], [[false, []], [null, []], null]);
  assert.deepEqual([opens("/me/my-app", own), opens("/me/moved", own), opens("/me/my-app", { ...own, gone: false }), opens(null, null)], [[], ["open"], ["open"], []], "and it is not offered to be opened");
});

/** A home that keeps its own issues, with my-app connected from the folder /me/my-app. `bring`: what SIA says is not in that folder yet. */
const inFolder = ({ bring, heard = NOW, home = {}, about = {}, ...more }) => stateOf({ home: { local: true, about: { "my-app": { goal: null, branch: "main", repo: "local/my-app", folder: "/me/my-app", check: "npm test", ...about } }, ...home }, doing: { at: null, runs: {}, closed: [], tests: null, held: null, bring, heard }, ...more });

test("finished work that is only in SIA's copy: what it is, what does not fit the person's folder any more, and which issues are in that folder", () => {
  const issues = [closed(1), closed(2), closed(3), issue(4)], runs = [run(1, "#1", "succeeded", ["land 9:00 9:10"]), run(2, "#2", "succeeded", ["land 9:20 9:30"]), run(3, "#3", "succeeded", ["land 9:40 9:50"], { no_delivery: "unchanged" }), run(4, "#4", "running", ["implement 11:00"])];
  const at = (bring, more) => inFolder({ issues, approvals: approve(4), live: liveOf({ runs }), bring, ...more }), lies = (s) => s.issues.map((i) => i.inFolder), entry = (over) => ({ name: "my-app", runs: ["a-0002"], branch: null, along: [], stuck: [], leftOut: [], command: "sia project bring my-app", ...over });
  const s = at([entry()]);
  assert.deepEqual(s.projects.map((p) => p.bring), [{ changes: [{ key: "#2", title: "T2" }], along: [], stuck: [], branch: null, command: "sia project bring my-app" }, null]);
  assert.equal(at([entry({ branch: "main" })]).projects[0].bring.branch, "main", "the one that it comes into, where the folder is on another one");
  assert.deepEqual(Object.fromEntries(s.issues.map((i) => [i.key, i.inFolder])), { "#1": true, "#2": false, "#3": null, "#4": null }, "one that changed nothing, and one that is not finished, are nowhere");
  assert.ok(s.issues.every((i) => i.state !== "needs"), "it waits for no answer");
  assert.deepEqual(at([entry({ runs: ["a-0001", "a-0099", "a-0002"] })]).projects[0].bring.changes, [{ key: "#1", title: "T1" }, { key: null, title: null }, { key: "#2", title: "T2" }], "one that the page does not have is counted");
  const stuck = [{ run: "a-0001", files: ["src/list.js"], buildsOn: ["a-0002", "a-0098"], command: "sia project leave-out my-app 1" }, { run: "a-0099", files: [], buildsOn: [], command: "sia project leave-out my-app 9" }], apart = at([entry({ stuck })]);
  assert.deepEqual(apart.projects[0].bring.stuck, [{ key: "#1", title: "T1", ...stuck[0], buildsOn: [{ key: "#2", title: "T2" }, { key: null, title: null }] }, { key: null, title: null, ...stuck[1] }]);
  assert.deepEqual(["#1", "#2"].map((key) => [by(apart, key).inFolder, by(apart, key).stuck]), [[false, true], [false, false]], "it is not in the folder either");
  const same = at([entry({ along: ["a-0001"] })]);
  assert.deepEqual([same.projects[0].bring.changes, same.projects[0].bring.along, by(same, "#1").inFolder], [[{ key: "#2", title: "T2" }], [{ key: "#1", title: "T1" }], false], "nor is one that another one of them makes too");
  const left = at([entry({ runs: [], leftOut: ["a-0002"] })]);
  assert.deepEqual([left.projects[0].bring, ["#1", "#2", "#3", "#4"].map((key) => [by(left, key).inFolder, by(left, key).leftOut])], [{ changes: [], along: [], stuck: [], branch: null, command: "sia project bring my-app" }, [[true, false], [null, true], [null, false], [null, false]]]);
  assert.deepEqual([at([]).projects[0].bring, lies(at([])).filter((x) => x === false)], [null, []]);
  assert.deepEqual([at(null).projects[0].bring, new Set(lies(at(null)))], [null, new Set([null])], "a SIA that does not say");
  const asked = (heard) => Object.fromEntries(at([], { heard }).issues.map((i) => [i.key, i.inFolder]));
  assert.deepEqual(asked(ms("9:25")), { "#1": true, "#2": null, "#3": null, "#4": null }, "SIA was asked before it was finished");
  assert.deepEqual([asked(ms("9:30") + 999)["#2"], asked(ms("9:30") + 1000)["#2"]], [null, true], "the records have the second of the end, and it can have been its last moment");
  assert.deepEqual(["#1", "#2", "#3", "#4"].map((key) => [by(s, key).nothing, by(s, key).changedBy]), [[false, "a-0001"], [false, "a-0002"], [true, null], [false, null]], "what a Run without a change did is nowhere to be found");
  assert.deepEqual(new Set(lies(at([], { about: { folder: null } }))), new Set([null]), "SIA knows no folder of it");
  const github = { home: { local: false }, about: { repo: "ann/my-app" } };
  assert.deepEqual([at([entry()], github).projects[0].bring, new Set(lies(at([], github)))], [null, new Set([null])], "of a repository on GitHub nothing changes in a folder");
});

test("each project says itself where it is, in every home: the work of a folder waits to be brought in, and that of a repository goes there", () => {
  const about = { shop: { goal: null, branch: "main", repo: "local/shop", folder: "/home/ann/shop", check: "make" }, "my-app": { goal: null, branch: "main", repo: "ann/my-app", folder: "/home/ann/my-app", check: "make" } };
  const waits = (name) => ({ name, runs: ["a-0001"], branch: null, along: [], stuck: [], leftOut: [], command: "" }), pull = { number: 4, url: "https://github.com/ann/my-app/pull/4" };
  const at = (local, delivers, more = {}) => stateOf({ issues: [closed(1)], live: liveOf({ runs: [run(1, "#1", "succeeded", ["land 9:00 9:10"], more)], lines: [line({ agencies: ["my-app", "shop"], delivers }), line({ agencies: ["sia"], delivers: "version" })] }),
    queue: { projects: ["shop", "my-app", "sia"], registered: ["shop", "my-app"] }, home: { local, about }, doing: { at: null, runs: {}, closed: [], tests: null, held: null, bring: [waits("shop"), waits("my-app")], heard: NOW } });
  const of = (s, id) => { const p = s.projects.find((x) => x.id === id); return [p.target, p.merges, p.bring !== null]; };
  for (const local of [false, true]) {
    for (const [delivers, merges] of [["merge", "sia"], ["pr", "ask"], ["copy", null]]) assert.deepEqual([of(at(local, delivers), "shop"), of(at(local, delivers), "my-app")], [["/home/ann/shop", "copy", true], ["ann/my-app", merges, false]], `${local} ${delivers}`);
    const s = at(local, "pr", { to_merge: pull }), one = by(s, "#1");
    assert.deepEqual([one.state, one.need.kind, one.need.pull.url, one.inFolder], ["needs", "review", pull.url, null], "its pull request waits, and nothing of it waits for a folder");
  }
});

test("where SIA cannot tell what is in the person's folder, the project says so and no issue is in it or not in it", () => {
  const runs = [run(1, "#1", "succeeded", ["land 9:00 9:10"])], bring = [{ name: "my-app", runs: null, branch: null, along: [], stuck: [], leftOut: ["a-0001"], command: "" }];
  for (const [folder, target] of [["/me/my-app", "/me/my-app"], [null, "local/my-app"]]) {
    const s = inFolder({ issues: [closed(1)], live: liveOf({ runs }), bring, about: { folder } });
    assert.deepEqual([s.projects[0].bring, s.projects[0].target, by(s, "#1").inFolder, by(s, "#1").leftOut], [{ changes: null, along: [], stuck: [], branch: null, command: "" }, target, null, false]);
  }
});

test("an issue with two Runs that are not in the folder yet stands there once", () => {
  const s = inFolder({ issues: [closed(1)], live: liveOf({ runs: [run(1, "#1", "succeeded", ["land 9:00 9:10"]), run(2, "#1", "succeeded", ["land 9:20 9:30"])] }), bring: [{ name: "my-app", runs: ["a-0001", "a-0002"], along: [], stuck: [], leftOut: [], command: "" }] });
  assert.deepEqual(s.projects[0].bring.changes, [{ key: "#1", title: "T1" }]);
  assert.equal(by(s, "#1").inFolder, false);
});

test("a change that the records still have at work stands there, and not among the finished ones too", () => {
  const of = (issues, runs, ids) => inFolder({ issues, live: liveOf({ runs }), bring: [{ name: "my-app", runs: ids, along: [], stuck: [], leftOut: [], command: "" }] }).projects[0].bring.changes.map((c) => c.key);
  assert.deepEqual(of([closed(1), issue(2)], [run(1, "#1", "succeeded", ["land 9:00 9:10"]), run(2, "#2", "running", ["land 9:20"])], ["a-0001", "a-0002"]), ["#1"]);
  assert.deepEqual(of([issue(1)], [run(1, "#1", "succeeded", ["land 9:00 9:10"]), run(3, "#1", "running", ["implement 9:20"])], ["a-0001"]), ["#1"], "what an earlier Run of it made waits all the same");
});

test("a project that was taken off: its issues are its own, none of them starts, and SIA itself has none of them", () => {
  const s = stateOf({ issues: [issue(1), closed(2), issue(3), issue(4, { labels: [] })], approvals: approve(3), queue: { projects: ["sia"], registered: [] }, home: { places: [], about: {} }, live: liveOf({ runs: [run(2, "#2", "succeeded", ["land 9:00 9:10"])] }), able: ALL });
  assert.deepEqual(s.projects.map((p) => [p.id, p.connected]), [["sia", true], ["my-app", false]], "the ones that SIA works on come first");
  const gone = s.projects[1];
  assert.deepEqual([gone.closed, gone.lines, gone.place, gone.can.filter((m) => ["ask", "later", "connect"].includes(m))], [{ since: null, repo: null, why: null, settledBy: "" }, [], null, []], "SIA takes no issues for it");
  assert.deepEqual(s.issues.map((i) => [i.key, i.project]).sort(), [["#1", "my-app"], ["#2", "my-app"], ["#3", "my-app"], ["#4", "sia"]]);
  assert.deepEqual([by(s, "#1").can, by(s, "#4").can], [["dismiss"], ["accept", "dismiss"]]);
  assert.equal(by(s, "#3").waitsFor, "Waits until the project my-app is connected to SIA");
  const lies = (local) => by(stateOf({ issues: [closed(2)], queue: { projects: ["sia"], registered: [] }, home: { local, places: [], about: {} }, live: liveOf({ runs: [run(2, "#2", "succeeded", ["land 9:00 9:10"])] }) }), "#2");
  assert.deepEqual([true, false].map((local) => lies(local).log.some((x) => /its own copy/.test(x.text))), [true, false], "nobody knows any more where its code was, so the home says it");
});

test("a change that went out as a pull request is in no folder, also when its project is off SIA or a folder has that name now", () => {
  const pull = "https://github.com/ann/my-app/pull/7", went = (more) => liveOf({ runs: [run(1, "#1", "succeeded", ["land 9:00 9:10"], more)] }), told = (s) => by(s, "#1").log.map((x) => x.text).filter((x) => /copy|Delivered|Left/.test(x));
  const off = stateOf({ issues: [closed(1)], queue: { projects: ["sia"], registered: [] }, home: { local: true, places: [], about: {} }, live: went({ link: pull }) });
  assert.deepEqual(told(off), ["Delivered."]);
  const folder = (more, bring = { name: "my-app", runs: [], along: [], stuck: [], leftOut: [], command: "" }) => inFolder({ issues: [closed(1)], live: went(more), bring: [bring] }), where = (s) => [by(s, "#1").inFolder, by(s, "#1").leftOut, told(s)];
  assert.deepEqual(where(folder({ link: pull })), [null, false, ["Delivered."]]);
  for (const url of [pull, ""]) assert.deepEqual(where(folder({ link: url || null, to_merge: { number: 7, url } })), [null, false, ["Left pull request #7 to you to merge."]]);
  assert.deepEqual(where(folder({})), [true, false, ["Put the change into its own copy of the project."]], "one that this folder got");
});

test("where SIA puts a change that passed every station: into its own copy, for a project that is a folder of the person's", () => {
  const live = liveOf({ lines: [line({ delivers: "copy" }), line({ agencies: ["sia"], delivers: "version" })], runs: [run(1, "#1", "succeeded", ["land 9:00 9:10"])] }), s = inFolder({ issues: [closed(1)], live, bring: [] });
  assert.deepEqual(s.projects.map((p) => p.merges), ["copy", "sia"]);
  const itself = inFolder({ issues: [closed(1, { labels: [] })], live: liveOf({ lines: [line({ agencies: ["sia"], delivers: "version" })], runs: [run(1, "#1", "succeeded", ["land 9:00 9:10"], { agency: "sia" })] }), bring: [] });
  assert.deepEqual([by(itself, "#1").project, by(itself, "#1").inFolder, by(itself, "#1").log.map((l) => l.text).filter((x) => /copy|Delivered/.test(x))], ["sia", null, ["Delivered."]], "a change of SIA itself goes into no folder");
  assert.deepEqual(by(s, "#1").log.map((l) => l.text).filter((t) => /copy|Delivered/.test(t)), ["Put the change into its own copy of the project."]);
  assert.deepEqual(by(stateOf({ issues: [closed(1)], live }), "#1").log.map((l) => l.text).filter((t) => /copy|Delivered/.test(t)), ["Delivered."]);
});

test("SIA's own goal: its words, the list of what is so once it is reached, and the issues that serve one of these", () => {
  const goal = { text: "SIA builds itself.", groups: [{ id: "B1", text: "It works alone" }], conditions: [{ id: "B1.1", group: "B1", text: "It works for a day", met: false, how: "The records of a day.", now: "it stopped twice", by_a_run: true }] };
  const own = (n, body) => issue(n, { labels: ["project:sia"], body }), says = "The draft says that it serves condition B1.1 of SIA's goal.";
  const home = { goalRepo: "me/goal" }, desk = (goal) => liveOf({ desk: { goal } });
  const s = stateOf({ live: desk(goal), home, issues: [own(1, `## Why\nIt stops.\n\n## Where it comes from\n${says}`), own(2, "Serves: B1.1\n\nMake it go on."), own(3, "It serves: B1.1"), issue(4, { body: says })] });
  assert.deepEqual(s.projects[1].goal, { text: "SIA builds itself.", repo: "me/goal", groups: goal.groups, conditions: [{ id: "B1.1", group: "B1", text: "It works for a day", met: false, how: "The records of a day.", now: "it stopped twice", byRun: true }] });
  assert.deepEqual(["#1", "#2", "#3", "#4"].map((key) => by(s, key).serves), ["B1.1", "B1.1", null, null], "another project has no such list");
  assert.deepEqual(stateOf({ live: desk(null), home }).projects[1].goal, { text: null, repo: "me/goal", groups: null, conditions: null }, "there is no list that can be read");
  assert.deepEqual(stateOf({ live: desk({ text: "", groups: [], conditions: [] }) }).projects[1].goal, { text: null, repo: null, groups: [], conditions: [] }, "the owner wrote no goal");
});

test("the Lines with their stations, which of them SIA runs itself, and how long one usually takes when enough Runs tell", () => {
  const took = (n, minutes, over) => run(n, `#${n}`, "succeeded", [`implement 9:00 9:${String(minutes).padStart(2, "0")}`, `wait 9:30 9:50`], over);
  const usual = (runs) => stateOf({ live: liveOf({ runs }) }).lines[0].usual;
  const five = [took(1, 5), took(2, 9), took(3, 10), took(4, 11), took(5, 29)];
  assert.deepEqual([usual(five), usual(five.slice(1)), usual([...five.slice(1), took(6, 1, { state: "failed" }), took(7, 1, { no_delivery: "already" })])], [10, null, null]);
  const { lines } = stateOf();
  assert.deepEqual(pick(lines[0], "name", "what", "usual", "unsure"), { name: "Default Line", what: null, usual: null, unsure: null });
  assert.deepEqual(lines[0].steps.map((s) => [s.id, s.name, s.own, s.judges]), [["implement", "Implement", false, false], ["review", "Review", false, true], ["check", "Check", true, false], ["land", "Deliver", true, false]]);
  assert.equal(lines[0].steps[3].does, "Opens a pull request on GitHub and merges it.");
  assert.deepEqual(lines.map((l) => [l.id, l.name]), [["default", "Default Line"], ["default-own", "Default Line, SIA itself"]]);
});

test("how long a station usually takes: the middle one of the last times that an issue came there, five at least", () => {
  const past9 = (minutes) => `9:${String(minutes).padStart(2, "0")}`;
  const took = (n, minutes, state = "succeeded") => run(n, `#${n}`, state, [`implement 9:00 ${past9(minutes)}`, ...(state === "succeeded" ? [`review ${past9(minutes)} ${past9(minutes + 1)}`] : [])]);
  const usual = (runs) => stateOf({ live: liveOf({ runs }) }).lines[0].steps.map((s) => s.usual);
  const five = [took(1, 5), took(2, 9), took(3, 10), took(4, 11), took(5, 29)];
  assert.deepEqual(usual(five), [10, 1, null, null]);
  assert.deepEqual(usual([...five.slice(1), took(6, 1, "failed"), took(7, 1, "stopped"), took(8, 1, "running")])[0], null, "one that failed, was stopped or goes on finished nothing");
  const parts = run(9, "#9", "succeeded", ["implement 9:00 9:20", "triage 9:20 9:21", "wait 9:21 11:00", "implement 11:00 11:02", "review 11:02 11:03", "implement 11:03 11:06", "review 11:06 11:07"]);
  assert.equal(usual([...five, parts])[0], 11, "5, 9, 10, 11, 23, 29: what it worked before a question belongs to what it worked after it, and the wait does not");
  const asked = (n) => run(n, `#${n}`, "succeeded", ["implement 9:00 9:20", "wait 9:20 11:00", "implement 11:00 11:03", "review 11:03 11:04"]);
  assert.deepEqual(usual([1, 2, 3, 4, 5].map(asked)), [23, 1, null, null], "it worked 20 minutes, asked, and worked 3 more");
  const straightOn = (n) => run(n, `#${n}`, "succeeded", ["implement 9:00 9:20", "wait 9:20 11:00", "review 11:00 11:04"]);
  assert.deepEqual(usual([1, 2, 3, 4, 5].map(straightOn)), [20, 4, null, null], "also where the answer was all that was missing");
  const quick = (n) => ({ ...run(n, `#${n}`, "succeeded"), stations: [{ station: "check", start: at("9:00"), end: at("9:00").replace(":00+", ":10+") }] });
  assert.equal(usual([1, 2, 3, 4, 5].map(quick))[2], 0.2);
});

test("what is usual comes from the last 20 times, and what came back is measured apart: a repair is shorter", () => {
  const clock = (m) => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}`, usual = (runs) => { const [l] = stateOf({ live: liveOf({ runs }) }).lines; return { line: l.usual, ...pick(l.steps[0], "usual", "long", "again") }; };
  const took = (minutes) => minutes.map((m, k) => run(k + 1, `#${k + 1}`, "succeeded", [`implement ${clock(k * 25)} ${clock(k * 25 + m)}`])), upTo = (n) => Array.from({ length: n }, (_, k) => k + 1);
  assert.deepEqual(usual(took(upTo(20))), { line: 11, usual: 11, long: 18, again: null }, "nine in ten of 1 to 20 minutes did not go over 18");
  assert.deepEqual(usual(took([24, 24, 24, 24, 24, ...upTo(20)])), { line: 11, usual: 11, long: 18, again: null }, "the five before them do not count");
  assert.deepEqual(usual(took(upTo(20)).reverse()), usual(took(upTo(20))), "whatever the order in the data");
  const repaired = (n) => run(n, `#${n}`, "succeeded", [`implement 9:00 9:${20 + n}`, `review 9:${20 + n} 9:30`, `implement 9:30 9:3${n}`, `review 9:3${n} 9:40`]);
  assert.deepEqual(usual(upTo(5).map(repaired)), { line: 40, usual: 23, long: 25, again: { usual: 3, long: 5 } });
});

test("a Run that just started is on the Line of its project, before its records say whose work it is", () => {
  const begun = (state) => stateOf({ issues: [issue(5)], approvals: approve(5), live: liveOf({ runs: [run(1, "#5", state, [], { agency: "" })] }) });
  const s = begun("running");
  assert.deepEqual([pick(by(s, "#5"), "state", "line", "step"), s.lines.some((l) => l.id === "unknown")], [{ state: "working", line: "default", step: 0 }, false]);
  assert.equal(by(begun("abandoned"), "#5").line, "unknown", "one that ended like that never was on a Line");
});

test("every issue has a Line that is in the state, also where its own is not known", () => {
  const s = stateOf({ issues: [issue(1), closed(2)], live: liveOf({ lines: null, runs: [run(2, "#2", "succeeded", ["implement 9:00 9:10"])] }) });
  assert.deepEqual([s.issues.map((i) => [i.line, i.step]), s.lines.map((l) => [l.id, l.steps])], [[["unknown", 0], ["unknown", 0]], [["unknown", []]]]);
});

/** The time of day of `t`, as "9:05"; "now" for the end of what goes on. */
const clock = (t) => (t === null ? "now" : `${Math.floor((t - DAY) / 3600_000)}:${String(((t - DAY) / 60_000) % 60).padStart(2, "0")}`);
/** `work` in short, the oldest first: "Review 9:10 9:20 back", and "Review waits 9:20 9:40 on" for a time in which it waited for the person. */
const told = ({ work, lines }) => work.map((w) => [lines.find((l) => l.id === w.line).steps[w.step]?.name ?? "?", w.wait && "waits", clock(w.from), clock(w.to), w.out ?? "–"].filter(Boolean).join(" "));
const way = (state, visits, over) => told(stateOf({ live: liveOf({ runs: [run(5, "#5", state, visits, over)] }) }));

test("the way of an issue: an entry for each visit to a station, the oldest first, with all that the page needs of it", () => {
  const straight = run(5, "#5", "succeeded", ["implement 9:00 9:10", "review 9:10 9:20", "check 9:20 9:21", "land 9:21 9:21"]);
  const s = stateOf({ issues: [closed(5)], live: liveOf({ runs: [straight] }) });
  assert.deepEqual(told(s), ["Implement 9:00 9:10 on", "Review 9:10 9:20 on", "Check 9:20 9:21 on", "Deliver 9:21 9:21 on"]);
  assert.deepEqual(s.work[1], { line: "default", run: "a-0005", way: "#5", key: "#5", project: "my-app", n: 5, title: "T5", step: 1, from: ms("9:10"), to: ms("9:20"), wait: false, out: "on", why: null });
  assert.deepEqual(way("succeeded", ["implement 9:00 9:10", "review 9:10 9:20"], { no_delivery: "unchanged" }), ["Implement 9:00 9:10 on", "Review 9:10 9:20 nothing"], "it finished, and no change came of it");
});

test("the way of an issue: why Review sent it back stands at that visit, and nowhere when SIA's records do not fit to the visits", () => {
  const twice = ["implement 9:00 9:10", "review 9:10 9:20", "implement 9:20 9:25", "review 9:25 9:30", "check 9:30 9:31", "implement 9:31 9:40", "review 9:40 9:50"];
  const whys = (state, said) => stateOf({ live: liveOf({ runs: [run(5, "#5", state, twice)], desk: { sent_back: { "a-0005": said } } }) }).work.map((w) => w.why);
  assert.deepEqual(whys("succeeded", ["Two dates are refused."]), [null, "Two dates are refused.", null, null, null, null, null], "Check sent it back too, and that is not the reviewer's");
  assert.deepEqual(whys("failed", ["Two dates are refused.", "One date is."]), [null, "Two dates are refused.", null, null, null, null, "One date is."]);
  assert.deepEqual(whys("failed", ["Two dates are refused."])[1], "Two dates are refused.", "the last review broke off and said nothing");
  for (const said of [["One.", "Two."], [], undefined, "One."]) assert.deepEqual(whys("succeeded", said).filter(Boolean), [], JSON.stringify(said));
});

test("the way of an issue: what sent finished work back is said where it was then, and is no word of the review", () => {
  const meanwhile = "Another change went in meanwhile, in the same place.", visits = ["implement 9:00 9:10", "review 9:10 9:20", "implement 9:20 9:25", "review 9:25 9:30", "land 9:30 9:30", "implement 9:30 9:40", "review 9:40 9:45", "land 9:45 9:46"];
  const mine = run(5, "#5", "succeeded", visits);
  mine.stations[4].why = meanwhile;
  const s = stateOf({ issues: [closed(5)], live: liveOf({ runs: [mine], desk: { sent_back: { "a-0005": ["Two dates are refused."] } } }) });
  assert.deepEqual(told(s).filter((w) => !w.endsWith(" on")), ["Review 9:10 9:20 back", "Deliver 9:30 9:30 back"], "the second review passed it");
  assert.deepEqual(s.work.map((w) => w.why).filter(Boolean), ["Two dates are refused.", meanwhile]);
  assert.ok(s.issues[0].log.some((l) => l.text === `Deliver sent it back: ${meanwhile}`), JSON.stringify(s.issues[0].log.map((l) => l.text)));
  const last = run(5, "#5", "failed", visits.slice(0, 5));
  last.stations[4].why = meanwhile;
  const ended = stateOf({ issues: [issue(5)], approvals: approve(5), live: liveOf({ runs: [last] }) }).issues[0].log.map((l) => l.text);
  assert.ok(ended.includes(`Deliver: ${meanwhile}`) && !ended.some((x) => x.includes("sent it back")), `after the last time there is no way back: ${ended}`);
});

test("the way of an issue: a station that sent it back, and only that one", () => {
  assert.deepEqual(way("succeeded", ["implement 9:00 9:10", "review 9:10 9:20", "implement 9:20 9:25", "review 9:25 9:30", "check 9:30 9:31", "land 9:31 9:32"]),
    ["Implement 9:00 9:10 on", "Review 9:10 9:20 back", "Implement 9:20 9:25 on", "Review 9:25 9:30 on", "Check 9:30 9:31 on", "Deliver 9:31 9:32 on"]);
  assert.deepEqual(way("running", ["implement 9:00 9:10", "review 9:10 9:20", "check 9:20 9:21", "implement 9:21"]),
    ["Implement 9:00 9:10 on", "Review 9:10 9:20 on", "Check 9:20 9:21 back", "Implement 9:21 now –"]);
  const own = ["implement 9:00 9:10", "review 9:10 9:20", "land 9:20 9:30", "check 9:30 9:31"];
  assert.deepEqual(way("succeeded", [...own, "implement 9:31 9:40", "review 9:40 9:45", "land 9:45 9:50", "check 9:50 9:55", "land 9:55 9:56"], { agency: "sia" }).filter((x) => !x.endsWith(" on")), ["Check 9:30 9:31 back"],
    "a version of SIA's own stands in line to be delivered before its check, and that is not the way back");
  assert.deepEqual(way("succeeded", ["implement 9:00 9:10", "check 9:10 9:11", "review 9:11 9:20", "check 9:20 9:21", "land 9:21 9:22"]).filter((x) => !x.endsWith(" on")), [], "nor is a check before the review");
});

test("the way of an issue: it asked, waited for the person and went on, and what SIA answered itself is the station's work", () => {
  assert.deepEqual(way("running", ["implement 9:00 9:10", "triage 9:10 9:12", "wait 9:12 9:40", "implement 9:41 9:50", "review 9:50"]),
    ["Implement 9:00 9:12 asked", "Implement waits 9:12 9:40 on", "Implement 9:41 9:50 on", "Review 9:50 now –"]);
  assert.deepEqual(way("running", ["implement 9:00 9:10", "triage 9:10 9:12", "implement 9:12 9:30", "review 9:30"]), ["Implement 9:00 9:30 on", "Review 9:30 now –"]);
  assert.deepEqual(way("waiting", ["implement 9:00 9:10", "review 9:10 9:20", "wait 9:20"]), ["Implement 9:00 9:10 on", "Review 9:10 9:20 asked", "Review waits 9:20 now –"]);
  assert.deepEqual(way("running", ["implement 9:00 9:10", "review 9:10 9:20", "wait 9:20 9:40"]).at(-1), "Review waits 9:20 9:40 on", "answered, and nothing began yet");
  assert.deepEqual(way("running", ["implement 9:00 9:10", "review 9:10 9:20", "wait 9:20 9:40", "implement 9:40"]).at(-2), "Review waits 9:20 9:40 back", "the person sent it back");
  assert.deepEqual(way("waiting", ["wait 9:00"]), ["? waits 9:00 now –"], "which station asked is not known");
});

test("the way of an issue: where it failed, and where somebody or a limit stopped it", () => {
  const to = ["implement 9:00 9:10", "review 9:10 9:20"];
  assert.deepEqual(["failed", "stopped", "abandoned", "cancelled"].map((state) => way(state, to).at(-1)), ["Review 9:10 9:20 failed", "Review 9:10 9:20 stopped", "Review 9:10 9:20 stopped", "Review 9:10 9:20 –"], "an end that the page does not know is not guessed");
  assert.deepEqual(way("abandoned", [...to, "wait 9:20 9:30"]).slice(1), ["Review 9:10 9:20 asked", "Review waits 9:20 9:30 stopped"]);
  assert.deepEqual(way("running", [...to, "review 11:00 11:10", "check 11:10"]).slice(1), ["Review 9:10 9:20 stopped", "Review 11:00 11:10 on", "Check 11:10 now –"], "stopped for a while, and then it went on");
  assert.deepEqual(way("running", ["implement 9:00 9:10", "review 9:40 9:50", "implement 10:20 10:30", "review 10:30"]).slice(0, 3), ["Implement 9:00 9:10 on", "Review 9:40 9:50 back", "Implement 10:20 10:30 on"], "a stop between two stations hides neither that it passed the first one nor that it went back");
  assert.deepEqual(way("running", to).at(-1), "Review 9:10 9:20 stopped", "it was told to go on, and nothing began yet");
});

test("the work of all Runs in one list: two of one issue, the older ones too, and none that only picked work", () => {
  const picking = run(4, "", "succeeded", ["pick 9:05 9:06"], { category: "picking", agency: "sia" });
  const live = liveOf({ runs: [run(6, "#5", "running", ["implement 11:30"]), run(7, "#7", "failed", ["implement 9:10 9:30"]), picking], older_runs: [run(3, "#5", "failed", ["implement 9:00 9:20", "review 9:20 9:40"])], desk: { runs: [run(1, "#1", "succeeded", ["land 8:00 8:01"])] } });
  const { work, issues } = stateOf({ issues: [issue(5)], approvals: approve(5), live });
  assert.deepEqual(work.map((w) => [clock(w.from), w.key, w.n, w.title]), [["8:00", null, 1, "Title #1"], ["9:00", "#5", 5, "T5"], ["9:10", null, 7, "Title #7"], ["9:20", "#5", 5, "T5"], ["11:30", "#5", 5, "T5"]], "one that is in no list has the title of its Run");
  assert.deepEqual(work.filter((w) => w.key && !issues.some((i) => i.key === w.key)), []);
  assert.deepEqual(work.map((w) => w.way), ["#1", "#5", "#7", "#5", "#5"], "the same for both Runs of one issue");
  const alone = [run(8, "", "succeeded", ["implement 9:00 9:10"], { item: null }), run(9, "", "succeeded", ["implement 9:20 9:30"])];
  assert.deepEqual(stateOf({ live: liveOf({ runs: alone }) }).work.map((w) => w.way), ["run:a-0008", "run:a-0009"], "and two Runs without an issue are two");
});

test("work on a Line or at a station that the data does not describe is there, without its station", () => {
  const visits = ["implement 9:00 9:10", "review 9:10 9:20", "implement 9:20 9:30"];
  const gone = stateOf({ live: liveOf({ runs: [run(5, "#5", "succeeded", visits, { line: "web", line_copy: 1 })] }) });
  assert.deepEqual([told(gone), gone.work[0].line], [["? 9:00 9:10 on", "? 9:10 9:20 back", "? 9:20 9:30 on"], "unknown"]);
  assert.deepEqual(told(stateOf({ live: liveOf({ lines: null, runs: [run(5, "#5", "succeeded", ["land 9:00 9:10", "check 9:10 9:20", "land 9:20 9:21"])] }) })), ["? 9:00 9:10 on", "? 9:10 9:20 on", "? 9:20 9:21 on"], "Deliver is the end of every Line");
  const kernel = stateOf({ live: liveOf({ runs: [run(5, "#5", "succeeded", visits, { agency: "sia", category: "kernel" })] }) });
  assert.deepEqual([told(kernel)[1], kernel.work[0].line], ["Review 9:10 9:20 back", "kernel"]);
  assert.deepEqual(way("running", ["implement 9:00 9:10", "polish 9:10"]), ["Implement 9:00 9:10 on", "? 9:10 now –"]);
  const at5 = (visits, over = {}, lines) => pick(by(stateOf({ issues: [issue(5)], approvals: approve(5), live: liveOf({ runs: [run(5, "#5", "running", visits, over)], ...(lines ? { lines } : {}) }) }), "#5"), "line", "step");
  assert.deepEqual([at5(["implement 9:00 9:10", "polish 9:10"]), at5(["implement 9:00 9:10", "review 9:10"]), at5([])], [null, 1, 0].map((step) => ({ line: "default", step })), "a station that the Line does not have is not its first one");
  const broken = line({ name: "texts", copy: 1, stations: [], error: "A station has no file." });
  assert.deepEqual(at5(["write 9:10"], { line: "texts", line_copy: 1 }, [line(), broken]), { line: "texts-1", step: null }, "a Line that cannot be read is still the one that its work is on");
  assert.deepEqual(told(stateOf({ live: liveOf({ runs: [{ ...run(5, "#5", "running", visits), stations: [{ station: "implement", start: "soon", end: null }, { station: "review", start: at("9:10"), end: null }] }] }) })), ["Review 9:10 now –"], "one without its time is left out");
  assert.deepEqual(stateOf({ live: liveOf({ runs: [run(5, "", "running", ["implement 9:00"], { agency: "", title: "" })] }) }).work.map((w) => pick(w, "project", "n", "title")), [{ project: "sia", n: null, title: null }]);
});

test("no work is known, and is not the same as not known", () => {
  const work = (over) => stateOf({ live: over && liveOf(over) }).work;
  assert.deepEqual([work({}), work({ records: "none", warnings: ["There is no events.jsonl yet"] }), work({ warnings: ["config.json is not valid JSON"], seats: [] })], [[], [], []]);
  assert.deepEqual([work(null), work({ records: "unreadable" }), work({ warnings: ["events.jsonl: skipped 2 unreadable lines"] })], [null, null, null], "with some of the records missing, nothing seen is not nothing done");
  assert.equal(work({ warnings: ["events.jsonl: skipped 2 unreadable lines"], runs: [run(5, "#5", "running", ["implement 11:10"])] }).length, 1);
  const whole = (over) => stateOf({ live: over && liveOf({ runs: [run(5, "#5", "succeeded", ["implement 11:10 11:20"])], ...over }) }).workWhole;
  assert.deepEqual([whole({}), whole({ run_stats: { total: 201 } }), whole({ run_stats: null }), whole({ run_stats: null, warnings: ["events.jsonl: skipped 2 unreadable lines"] }), whole(null)], [true, false, true, false, null], "whether each Run on record is in it");
});

test("while GitHub has not answered the work is there, and what the last Run of an issue finished", () => {
  const live = liveOf({ runs: [run(5, "#5", "running", ["implement 11:10"]), run(6, "#6", "succeeded", ["land 11:00 11:05"])] });
  assert.deepEqual(stateOf({ live, list: { issues: null, at: null } }).work.map((w) => [w.key, w.n, w.title]), [["#6", 6, "Title #6"], ["#5", 5, "Title #5"]]);
  const over = [run(6, "#6", "succeeded", ["land 11:00 11:05"]), run(7, "#7", "failed", ["check 11:00 11:05"]), run(3, "#8", "succeeded", ["land 10:00 10:05"]), run(8, "#8", "running", ["implement 11:10"])];
  const known = (issues) => stateOf({ live: liveOf({ runs: over, orders: [["#6", 6, "succeeded"], ["#7", 7, "failed"], ["#8", 8, "running"]].map(([order, n, state]) => ({ order, run: `a-000${n}`, state })) }), list: { issues, at: null } }).issues.map((i) => [i.key, i.state]);
  assert.deepEqual(known(null).sort(), [["#6", "done"], ["#8", "working"]], "of what failed nobody knows what came of it");
  assert.deepEqual(known([]).map(([k]) => k), ["#8"], "a list that was read says itself what is finished");
});

test("what SIA decided alone, with the reason it wrote down, and no way back that it does not have", () => {
  const fact = (over) => ({ at: at("9:00"), by: "keeper", did: "approved", order: "#1", of: "", run: "", title: "", why: "It is small.", said: "", overruled: false, ...over });
  const alone = [fact(), fact({ by: "triage", did: "declined", order: "#90", why: "" }), fact({ did: "duplicate", order: "#91", title: "Again", of: "#1" }), fact({ by: "triage", did: "answered", order: "", run: "a-0005", said: "Take A.", overruled: true }), fact({ did: "resumed", order: "", run: "a-0005" }), fact({ did: "unpaused", order: "", title: "Cursor" }), fact({ by: "picking", order: "my-app#7" })];
  const { decided } = stateOf({ issues: [issue(1)], live: liveOf({ runs: [run(5, "#5", "running")], desk: { alone } }) });
  assert.deepEqual(decided.map((d) => [d.text, d.project, d.key]), [
    ["Approved #1, T1", "my-app", "#1"], ["Declined #90", null, null], ["Closed #91, Again as the same as #1, T1", null, null],
    ["Answered a question: “Take A.”", "my-app", null], ["Carried on a stopped Run, a-0005", "my-app", null], ["Let a program that had failed take new work again", "sia", null], ["Approved my-app#7", "my-app", null],
  ]);
  assert.ok(decided.every((d) => !("by" in d)), "SIA decided it, and no part of SIA has a name");
  assert.deepEqual(pick(decided[0], "at", "n", "why", "back", "taken"), { at: ms("9:00"), n: 1, why: "It is small.", back: null, taken: false });
  assert.deepEqual([decided[1].why, decided[3].taken], [null, true]);
});

test("how much of the plan is used, and that everything waits when all of it is", () => {
  const plan = (percent, more = {}) => ({ harness: "cursor", percent, window_days: 7, resets_at: at("18:00"), ...more });
  const settings = (over, visit) => stateOf({ live: liveOf(over), visit }).settings;
  assert.deepEqual(settings({ capacity: [plan(40), plan(90, { harness: "codex" })] }, ms("8:00")), { running: null, refused: null, atOnce: 2, programs: ["Cursor"], paused: false, stopped: null, loggedOut: false, held: null, lastVisit: ms("8:00"), plan: { used: 40, resets: "18:00", program: "Cursor" } }, "nothing here works with the other one");
  assert.deepEqual(settings({ capacity: [plan(100, { resets_at: "2026-12-16T18:00:00+08:00" })] }).stopped, { why: "The plan that SIA works with is used up.", until: "Dec 16 18:00" });
  assert.equal(settings({ capacity: [plan(100)], seats: [...SEATS, { id: 3, harness: "codex", segments: [] }] }).stopped, null, "the other one can go on");
  assert.deepEqual(pick(settings({ capacity: [] }), "plan", "stopped", "lastVisit"), { plan: null, stopped: null, lastVisit: null });
  assert.deepEqual([true, false, null].map((running) => settings({ running }).running), [true, false, null]);
  assert.deepEqual([[true, "No login."], [false, "No login."], [false, null], [null, "No login."]].map(([running, refused]) => settings({ running, refused }).refused), [null, "No login.", null, null], "only while it does not run");
  assert.deepEqual(settings({ paused: ["cursor"] }).paused, { by: "sia", since: null, why: null }, "SIA stopped itself after failures in a row, as far as its records tell");
  assert.deepEqual(settings({ seats: ["cursor", "claude-code", "cursor", "newcomer"].map((harness, k) => ({ id: k + 1, harness })) }).programs, ["Cursor", "Claude Code", "newcomer"], "each once, by the name that people know");
  assert.deepEqual([settings({ seats: [] }).programs, settings({ seats: [], warnings: ["config.json is not valid JSON"] }).programs], [[], null], "none, and not known");
  assert.deepEqual(pick(stateOf({ live: null }).settings, "atOnce", "programs", "paused", "plan"), { atOnce: null, programs: null, paused: null, plan: null });
  const mine = { since: at("9:00"), why: "Not today" };
  for (const live of [liveOf(), liveOf({ paused: ["cursor"] }), null]) assert.deepEqual(stateOf({ pause: mine, live }).settings.paused, { by: "you", since: ms("9:00"), why: "Not today" }, "the person's own pause is known without the data");
});

test("why SIA starts nothing new, as it says itself: its work failed, a login does not work, or a limit is reached", () => {
  const two = [...SEATS, { id: 3, harness: "codex", segments: [] }], why = (name) => `The reason of ${name}`;
  const held = (name, kind, until = null) => ({ name, kind, why: why(name), until, settledBy: "" });
  const settings = (list, more = {}) => pick(stateOf({ live: liveOf({ seats: two, paused: ["cursor", "codex"], ...more }), doing: { at: null, runs: {}, closed: [], tests: null, held: list } }).settings, "paused", "stopped", "loggedOut");
  const goes = { paused: false, stopped: null, loggedOut: false };
  assert.deepEqual(settings([]), goes, "SIA's own word stands above what its records tell");
  for (const kind of ["login", "failures", "quota"]) assert.deepEqual(settings([held("cursor", kind, kind === "quota" ? ms("18:00") : null)]), goes, `${kind}: the other one goes on`);
  assert.deepEqual(settings([held("cursor", "failures"), held("codex", "login")]), { ...goes, paused: { by: "sia", since: null, why: why("cursor") } }, "one of them can start again");
  assert.deepEqual(settings([held("cursor", "login"), held("codex", "login")]), { ...goes, loggedOut: true });
  assert.deepEqual(settings([held("cursor", "login"), held("codex", "quota", ms("18:00"))]), { ...goes, loggedOut: true }, "the one that opens by itself is no reason to wait for it");
  const late = ms("18:00") + 864e5, { stopped } = settings([held("cursor", "quota", late), held("codex", "quota", ms("18:00"))]);
  assert.deepEqual(stopped, { why: why("codex"), until: new Date(ms("18:00")).toTimeString().slice(0, 5) }, "the first of them that opens");
  assert.match(settings([held("cursor", "quota", late), held("codex", "quota", late)]).stopped.until, /^Dec \d+ \d\d:\d\d$/);
  assert.deepEqual(settings([held("cursor", "failures"), held("codex", "failures")], { warnings: ["config.json is not valid JSON"] }), { ...goes, paused: null }, "which programs there are is not known");
  assert.deepEqual(settings(null).paused, { by: "sia", since: null, why: null }, "a SIA without the list");
});

test("a new home: nothing yet, which is known and no trouble", () => {
  const live = liveOf({ records: "none", warnings: ["There is no events.jsonl yet"], run_stats: { total: 0 } });
  const s = stateOf({ live, home: { places: [], about: {} } });
  assert.deepEqual([s.issues, s.decided, s.found, s.trouble], [[], [], [], []]);
  assert.deepEqual([s.projects.map((p) => p.id), s.projects[0].goal.text, s.now], [["my-app", "sia"], null, NOW]);
});

test("what could not be read is said, with since when, and nothing is made up for it", () => {
  const issues = [issue(1), issue(5)];
  const noData = stateOf({ issues, approvals: approve(5), live: null });
  assert.deepEqual([noData.trouble, by(noData, "#1").state, by(noData, "#1").unsure], [[{ what: "runs", project: null, text: "The data is not there yet.", since: null }], "suggested", "What SIA did for it could not be read. It may be in work, or approved."]);
  assert.deepEqual(pick(by(noData, "#5"), "tries", "files", "begun", "line"), { tries: null, files: [], begun: null, line: "unknown" });

  const waits = liveOf({ runs: [run(5, "#5", "waiting", ["wait 9:00"])] });
  const noInbox = stateOf({ issues, approvals: approve(5), live: waits, inbox: { items: null, handedUp: null, error: "sia does not answer.", at: ms("11:50") } });
  assert.deepEqual(noInbox.trouble, [{ what: "inbox", project: null, text: "What waits for you could not be read: sia does not answer.", since: ms("11:50") }]);
  assert.deepEqual([by(noInbox, "#5").state, by(noInbox, "#5").need.text, by(noInbox, "#5").can, by(noInbox, "#5").unsure], ["needs", null, [], "What waits for you could not be read. It has a question of SIA's for you, or your answer already."]);

  const old = stateOf({ issues, live: liveOf({ generated_at: at("11:40") }), list: { at: at("11:30"), error: "gh does not answer." }, trees: { "my-app": { answer: null, error: "it took too long", at: null } } });
  assert.deepEqual(old.trouble.map((t) => [t.what, t.project, t.since]), [["runs", null, ms("11:40")], ["issues", null, ms("11:30")], ["folders", "my-app", null]]);
  assert.equal(old.trouble[0].text, "No news of SIA's work has come for a while.", "the page adds since when");
  assert.equal(old.trouble[1].text, "The issues of my-app and SIA itself could not be read: gh does not answer.");
  const pulls = (why) => ({ known: {}, error: `The pull requests of me/my-app could not be read: ${why}`, at: ms("11:40") });
  assert.deepEqual(stateOf({ pulls: pulls("no route") }).trouble.at(-1), { what: "pulls", project: null, text: "The pull requests of me/my-app could not be read: no route.", since: ms("11:40") }, "what the page says of them is from then");
  assert.deepEqual(stateOf({ list: { error: "no route" }, pulls: pulls("no route") }).trouble.filter((t) => t.text.includes("no route")).map((t) => t.what), ["issues"], "one reason is said once");
  assert.equal(old.issues.length, 2, "what was read before stays");
  const own = { folder: "/me/my-app", problem: "It did not answer in time.", more: 0, trees: [] };
  assert.deepEqual(stateOf({ trees: { "my-app": { answer: { runs: [], own }, error: null, at: NOW } } }).trouble, [{ what: "folders", project: "my-app", text: "my-app: It did not answer in time.", since: null }]);

  const without = stateOf({ live: { ...liveOf(), desk: undefined } });
  assert.deepEqual([without.trouble.map((t) => t.what), without.decided], [["decided"], []]);
  assert.deepEqual(stateOf({ said: { home: "the settings are damaged", projects: [] } }).trouble[0], { what: "settings", project: null, text: "the settings are damaged.", since: null });
});

test("work goes on being shown while GitHub has not answered yet", () => {
  const live = liveOf({ runs: [run(5, "#5", "running", ["implement 11:00"], { ref: "https://github.com/me/orders/issues/5" }), run(6, "#6", "failed"), run(7, "", "stopped"), run(8, "", "running", [], { category: "picking" }), run(9, "#9", "waiting", ["wait 9:00"])] });
  const s = stateOf({ live, list: { issues: null, at: null }, inbox: { items: [item(14, { run: "a-0009", order: "#9" })] } });
  assert.deepEqual(s.issues.map((i) => pick(i, "key", "label", "project", "title", "url", "state", "ask", "since")), [
    { key: "#5", label: "#5", project: "my-app", title: "Title #5", url: "https://github.com/me/orders/issues/5", state: "working", ask: null, since: ms("11:00") },
    { key: "run:a-0007", label: "", project: "my-app", title: "Title ", url: null, state: "needs", ask: null, since: ms("8:30") },
    { key: "#9", label: "#9", project: "my-app", title: "Title #9", url: null, state: "needs", ask: null, since: ms("9:00") },
  ]);
  assert.deepEqual([s.projects[0].outside, s.projects[0].whole, s.trouble.map((t) => [t.text, t.soon])], [null, null, [["Reading the issues of my-app and SIA itself…", true]]]);
});

const CLOSED = { name: "my-app", repo: "someone/my-app", since: ms("9:00"), why: "Everyone could read it.", settledBy: "project public my-app yes" };
/** What can be done while SIA takes no issues for my-app, or takes them. One approved, two suggested, one in work, one that failed, one that stopped, one dropped. */
const moves = (name, closed) => {
  const own = name === "my-app", label = (n) => `${own ? "my-app" : ""}#${n}`, runs = [run(4, label(4), "running", ["implement 11:50"]), run(5, label(5), "failed", ["implement 11:00 11:20"]), run(6, label(6), "stopped", ["implement 11:00 11:20"])];
  const s = stateOf({ able: ALL, queue: { name, projects: own ? ["my-app"] : ["my-app", "sia"] }, live: liveOf({ runs }), issues: [issue(1), issue(2), issue(3), issue(4), issue(5), issue(6), issue(7, { state: "closed", closed_at: at("9:00"), state_reason: "not_planned" })], approvals: approve(1, 2, 4, 6), doing: { at: NOW, runs: {}, closed: closed ? [CLOSED] : [] } });
  return { s, can: Object.fromEntries(s.issues.map((i) => [i.key.replace("my-app", ""), i.can.join(" ")])), waits: s.issues.filter((i) => i.waitsFor).map((i) => i.waitsFor) };
};

test("a project of which SIA takes no issues says so, and what SIA would refuse there is in no can", () => {
  const { s } = moves("sia", true);
  assert.deepEqual(s.projects.map((p) => [p.id, p.closed, p.can.includes("ask"), p.can.includes("later")]), [["my-app", { since: ms("9:00"), repo: "someone/my-app", why: "Everyone could read it.", settledBy: "project public my-app yes" }, true, false], ["sia", null, false, false]]);
  assert.equal(moves("sia", false).s.projects[0].closed, null);
  const open = { "#1": "drop hold first", "#2": "drop hold first", "#3": "accept dismiss", "#4": "drop hold", "#5": "retry drop", "#6": "retry drop", "#7": "restore" };
  assert.deepEqual(moves("sia", false).can, open);
  assert.deepEqual(moves("sia", true).can, { "#1": "drop hold", "#2": "drop hold", "#3": "dismiss", "#4": "drop hold", "#5": "drop", "#6": "drop", "#7": "restore" });
  assert.deepEqual(moves("my-app", false).can, open);
  assert.deepEqual(moves("my-app", true).can, { "#1": "hold", "#2": "hold", "#3": "", "#4": "hold", "#5": "", "#6": "", "#7": "" }, "SIA closes and opens nothing in the project's own queue then");
  assert.deepEqual([moves("sia", false).waits, moves("sia", true).waits], [[], Array(2).fill("Waits until SIA takes issues for my-app again")]);
});

test("an approved issue of a closed project comes after all that SIA can take, also when it waited for another one already", () => {
  const s = stateOf({ issues: [issue(1), issue(2, { labels: [] }), issue(3, { blocked_by: [2] })], approvals: { ...approve(1, 3), 2: { approved: true, lock: { locked_at: at("8:15") } } }, doing: { at: NOW, runs: {}, closed: [CLOSED] } });
  assert.deepEqual(["#1", "#2", "#3"].map((k) => [by(s, k).project, by(s, k).rank, by(s, k).waitsFor]), [["my-app", 2, "Waits until SIA takes issues for my-app again"], ["sia", 1, null], ["my-app", 3, "Waits until SIA takes issues for my-app again"]]);
});
