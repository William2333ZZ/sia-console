// What a page asks of the state, and what a move makes of it (src/work.js). The state is what src/desk.js makes; here only the parts asked for.
import { test } from "node:test";
import assert from "node:assert/strict";
import { LEVELS, after, agentOf, clear, doingNow, done, draft, find, goalOf, levelOf, nameOf, needsYou, news, progress, queued, search, since, suggested, workOf, working } from "../src/work.js";

const NOW = 100 * 3600_000;
const LINE = { id: "default", steps: [{ id: "implement", does: "Writes the change.", role: "writer" }, { id: "review", does: "Reads it.", role: "reviewer" }, { id: "land", does: null, role: "sia" }] };
const issue = (n, state, over = {}) => ({ key: `#${n}`, label: `#${n}`, n, project: "app", title: `T${n}`, ask: "", state, since: n, doneAt: null, step: 0, stepSince: null, line: "default", need: null, waitsFor: null, held: null, first: null, partWay: null, digest: `d${n}`, serves: null, touches: null, doing: null, from: { who: "you" }, can: ["x"], ...over });
const stateOf = (issues = [], over = {}) => ({ now: NOW, projects: [{ id: "app", name: "app", what: null, lines: ["default"], goal: { text: null, conditions: [] } }], lines: [LINE], agents: [{ id: "a1", name: "Agent 1" }], work: null, decided: [], trouble: [], issues, settings: { paused: false, lastVisit: null }, ...over });
const keys = (issues) => issues.map((i) => i.key);

test("the lists of a page: each in its own order, for one project or for all", () => {
  const s = stateOf([
    issue(1, "needs", { need: { kind: "failed" } }), issue(2, "needs", { need: { kind: "question" }, since: 9 }), issue(3, "needs", { need: { kind: "question" }, since: null }), issue(4, "needs", { need: { kind: "review" }, project: "other" }),
    issue(5, "working"), issue(6, "working", { step: 1 }), issue(7, "queued", { rank: 2 }), issue(8, "queued", { rank: 1 }), issue(9, "suggested"), issue(10, "suggested", { since: 1, serves: "c1" }), issue(11, "done", { doneAt: 5 }), issue(12, "done", { doneAt: 7 }),
  ]);
  assert.deepEqual([needsYou, working, queued, suggested, done].map((list) => keys(list(s))), [["#3", "#2", "#4", "#1"], ["#6", "#5"], ["#8", "#7"], ["#10", "#9"], ["#12", "#11"]]);
  assert.deepEqual([keys(needsYou(s, "other")), keys(queued(s, "other"))], [["#4"], []]);
});

test("an issue is found by its number or its key, and one without a number by its key alone", () => {
  const s = stateOf([issue(4, "queued"), issue(4, "queued", { key: "other#4", project: "other" }), issue(null, "needs", { key: "item:16", label: "", title: "Which plan comes first, the one for phones or the other?" })]);
  assert.deepEqual([find(s, { project: "other", n: 4 }).key, find(s, { key: "#4" }).project, find(s, { key: "item:16" }).n, find(s, { project: "app", n: "item:16" }).n], ["other#4", "app", null, null]);
  assert.deepEqual([find(s, { project: "app", n: null }), find(s, { project: "app" }), find(s, { key: "#9" })], [null, null, null]);
  assert.deepEqual([nameOf(s.issues[0]), nameOf(s.issues[2])], ["#4", "“Which plan comes first, the one for phon…”"]);
});

test("what is not known is never taken for good news", () => {
  const change = (over = {}) => ({ need: { kind: "review" }, touches: null, review: { by: "a1" }, result: { care: "", tests: { passed: 3, failed: 0 } }, ...over });
  assert.equal(clear(change()), true);
  for (const over of [{ review: null }, { result: null }, { touches: "SIA's own Kernel" }, { need: { kind: "failed" } }, { result: { care: null, tests: { failed: 0 } } }, { result: { care: "No phone was tried.", tests: { failed: 0 } } }, { result: { care: "", tests: { failed: null } } }, { result: { care: "", tests: null } }]) assert.equal(clear(change(over)), false, JSON.stringify(over));
  const s = stateOf([issue(1, "done", { doneAt: NOW })]);
  assert.deepEqual([since(s, null), workOf(s, "a1"), levelOf({ autopilot: null, merges: null }), news(s).finished, doingNow(s, issue(5, "working", { step: 2 }))], [null, null, null, [], null]);
  assert.equal(levelOf({ autopilot: false, merges: "sia" }), null, "SIA's own Line delivers alone, and none of the three levels says that");
  assert.equal(levelOf({ autopilot: true, merges: "ask" }), LEVELS[1]);
});

test("how long ago, who was at what in the last hour, and what is new since the last look", () => {
  const ago = (min) => NOW - min * 60_000;
  const s = stateOf([issue(1, "done", { doneAt: ago(10) }), issue(2, "done", { doneAt: ago(90) }), issue(3, "suggested", { since: ago(5), from: { who: "sia" } }), issue(4, "suggested", { since: ago(5) }), issue(5, "needs", { since: ago(1), need: { kind: "failed" } })], {
    work: [{ by: "a1", from: ago(20), to: null }, { by: "a1", from: ago(100), to: ago(50) }, { by: "a1", from: ago(100), to: ago(61) }, { by: "a2", from: ago(9), to: ago(8) }], decided: [{ project: "app", at: ago(3) }, { project: "app", at: null }], settings: { lastVisit: ago(60) },
  });
  assert.deepEqual([0, 4, 125, 47 * 60, 49 * 60].map((min) => since(s, ago(min))), ["now", "4 min", "2 h", "47 h", "2 d"]);
  assert.deepEqual(workOf(s, "a1").map((w) => w.from), [ago(100), ago(20)]);
  const { finished, failed, decided, suggested: found } = news(s);
  assert.deepEqual([keys(finished), keys(failed), decided.length, keys(found)], [["#1"], ["#5"], 1, ["#3"]]);
});

test("where an issue is on its Line, and what its agent does there", () => {
  const s = stateOf();
  const steps = (i) => progress(s, i).map((step) => step.state).join(" ");
  assert.deepEqual([issue(1, "working", { step: 1 }), issue(1, "done", { step: 3 }), issue(1, "queued"), issue(1, "dropped", { step: 1 }), ...["question", "review", "failed"].map((kind) => issue(1, "needs", { step: 1, need: { kind } }))].map(steps),
    ["done now todo", "done done done", "todo todo todo", "done todo todo", "done wait todo", "done done todo", "done failed todo"]);
  assert.equal(doingNow(s, issue(1, "working", { step: 1 })), "Reads it.");
  assert.equal(doingNow(s, issue(1, "working", { doing: { 0: ["one", "two"] }, stepSince: NOW - 15_000 })), "two");
  assert.deepEqual([agentOf(s, "a1").name, agentOf(s, "sia").name, agentOf(s, null)], ["Agent 1", "SIA", null]);
});

test("words find projects and issues, and what somebody typed becomes an issue that serves the goal", () => {
  const goal = { text: "Lists for everybody.", conditions: [{ id: "c1", text: "Lists open quickly", met: true }, { id: "c2", text: "Lists can be printed", met: false }] };
  const s = stateOf([issue(1, "done", { title: "Print a list", serves: "c2" }), issue(2, "needs", { title: "Print in colour", need: { kind: "question" } }), issue(3, "dropped", { serves: "c2" })]);
  s.projects[0].goal = goal;
  assert.deepEqual([keys(search(s, " print  ").issues), search(s, "APP").projects.length, search(s, "nowhere").issues], [["#2", "#1"], 1, []]);
  assert.deepEqual([goalOf(s, "app").met, goalOf(s, "app").total, goalOf(s, "app").conditions.map((c) => keys(c.issues))], [1, 2, [[], ["#1"]]]);
  const typed = draft(s, "app", "make lists that can be printed. On paper, please.");
  assert.deepEqual([typed.title, typed.ask, typed.serves], ["Make lists that can be printed", "make lists that can be printed. On paper, please.", "c2"]);
  assert.equal(draft(stateOf(), "app", "x").serves, null, "SIA's records name no conditions");
});

// ---------- after() ----------

const move = (name, key, over = {}) => ({ id: 1, name, key, project: "app", at: NOW, phase: "waiting", body: {}, url: "", made: null, ...over });
const one = (s, key) => s.issues.find((i) => i.key === key);
const pick = (o, ...names) => Object.fromEntries(names.map((n) => [n, o[n]]));

test("what each move makes of an issue, until SIA's records show it", () => {
  const item = (takes, starts = false) => ({ need: { kind: "question", item: { n: 14, digest: "d", takes, starts } }, step: 1 });
  const cases = [
    ["accept", issue(1, "suggested"), "queued"], ["accept", issue(1, "suggested", { held: 5, partWay: 3 }), "working"],
    ["retry", issue(1, "needs", { need: { kind: "failed" } }), "queued"], ["retry", issue(1, "needs", { need: { kind: "failed" }, partWay: 3 }), "working"],
    ["dismiss", issue(1, "suggested"), "dropped"], ["drop", issue(1, "working"), "dropped"], ["drop", issue(1, "needs", { need: { kind: "failed" } }), "dropped"],
    ["hold", issue(1, "queued"), "suggested"], ["hold", issue(1, "working"), "suggested"], ["restore", issue(1, "dropped"), "suggested"], ["first", issue(1, "queued"), "queued"],
    ["answer", issue(1, "needs", item(["answer"])), "working"], ["answer", issue(1, "needs", item(["accept", "reject"], true)), "queued", "/api/waiting/accept"], ["answer", issue(1, "needs", item(["accept", "reject"], true)), "dropped", "/api/waiting/reject"], ["answer", issue(1, "needs", item(["accept", "reject"])), "working", "/api/waiting/accept"],
  ];
  for (const [name, before, state, url = ""] of cases) {
    const m = move(name, "#1", { url, body: { digest: "d" }, was: before });
    const now = one(after(stateOf([before]), [m]), "#1");
    assert.deepEqual(pick(now, "state", "need", "can", "move"), { state, need: null, can: [], move: m }, `${name} ${url} on one that is ${before.state}`);
    assert.equal(before.can.length, 1, "what the server said is not changed");
  }
  const [mine] = after(stateOf(), [move("ask", "ask:1", { title: "Print a list", body: { title: "Print a list", body: "On paper." } })]).issues;
  assert.deepEqual(pick(mine, "key", "n", "title", "ask", "state", "line", "can"), { key: "ask:1", n: null, title: "Print a list", ask: "On paper.", state: "suggested", line: "default", can: [] });
  const held = one(after(stateOf([issue(1, "working")]), [move("hold", "#1")]), "#1");
  assert.deepEqual([held.held, held.since], [NOW, NOW]);
});

test("the records that show a move win over it", () => {
  const taken = after(stateOf([issue(1, "working", { by: "a1", since: 50 })]), [move("accept", "#1", { phase: "sent", was: issue(1, "suggested") })]);
  assert.deepEqual(pick(one(taken, "#1"), "state", "by", "since", "can", "move"), { state: "working", by: "a1", since: 50, can: ["x"], move: null });
  assert.equal(one(after(stateOf([issue(1, "done")]), [move("drop", "#1")]), "#1").state, "done");
});

test("a yes to go on stays shown until the records of that Run follow", () => {
  const was = issue(1, "suggested", { held: 5, partWay: 3 });
  const now = (state, partWay) => pick(one(after(stateOf([issue(1, state, { partWay })]), [move("accept", "#1", { id: 7, phase: "sent", was })]), "#1"), "state", "move");
  assert.deepEqual([now("needs", 3).state, now("needs", 3).move.id], ["working", 7], "SIA took the yes, and the Run still reads as stopped");
  assert.deepEqual([now("working", null), now("needs", 4)], [{ state: "working", move: null }, { state: "needs", move: null }]);
});

test("the line after a move: to the front, out of it, and into it", () => {
  const s = stateOf([issue(1, "queued"), issue(2, "queued", { first: 5 }), issue(3, "queued"), issue(4, "queued", { waitsFor: "Waits for #3" }), issue(5, "suggested")]);
  const line = (...moves) => keys(queued(after(s, moves)));
  assert.deepEqual([line(), line(move("first", "#3", { was: s.issues[2] })), line(move("drop", "#2")), line(move("accept", "#5", { was: s.issues[4] }))], [["#2", "#1", "#3", "#4"], ["#3", "#2", "#1", "#4"], ["#1", "#3", "#4"], ["#2", "#1", "#3", "#5", "#4"]]);
});

test("a question that belongs to no issue is gone once it is answered", () => {
  const alone = issue(null, "needs", { key: "item:16", label: "", need: { kind: "question", item: { n: 16, digest: "d", takes: ["answer"], starts: false } } });
  assert.deepEqual(after(stateOf([alone]), [move("answer", "item:16", { body: { digest: "d" }, was: alone })]).issues, []);
});

test("a move that did not reach SIA changes nothing and stays with the issue", () => {
  const m = move("drop", "#1", { phase: "failed", why: "SIA said no.", text: "too big" });
  const s = after(stateOf([issue(1, "queued")]), [m]);
  assert.deepEqual([one(s, "#1").state, one(s, "#1").can, one(s, "#1").move, s.moves], ["queued", ["x"], m, [m]]);
});
