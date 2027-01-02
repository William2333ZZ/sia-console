// The page's state made of the parts that the server gives: what the page makes of each, and that it asks only for what is new.
import { test } from "node:test";
import assert from "node:assert/strict";
import { stateFrom, stateOf } from "../src/state.js";

const NOW = Date.parse("2026-12-14T12:00:00+08:00"), at = "2026-12-14T11:59:58+08:00";
const RUN = { id: "a-0002", order: "#2", title: "Add a flag", agency: "my-app", category: "line", line: "default", line_copy: null, seat: 1, state: "running", started: "2026-12-14T11:00:00+08:00", ended: null, stations: [{ station: "implement", start: "2026-12-14T11:00:00+08:00", end: null }] };
const ISSUE = { number: 2, title: "Add a flag", body: "B", whole: true, digest: "d", labels: ["project:my-app"], author: null, open: true, closedAs: null, opened: null, changed: null, closed: null, blockedBy: [] };
const part = (value, more = {}) => ({ at: NOW, value, error: null, ...more });
/** What the server gives for a home with one project, SIA itself, and one issue at work. */
const PARTS = {
  home: part({ error: null, local: true, about: { "my-app": { branch: "main", check: null, line: null, goal: null } }, queues: [{ name: "sia", projects: ["my-app", "sia"], registered: ["my-app"], repo: null, file: "/h/q.json", trusted: null }], places: [], goalRepo: null, command: "sia --home /h", setup: null, chooser: true, able: { ask: true, answer: true }, pause: null }),
  live: part({ records: "read", agencies: ["sia", "my-app"], seats: [], runs: [RUN], older_runs: [], orders: [{ order: "#2", run: "a-0002", state: "running", ended: null }], desk: { asked: {}, alone: [], runs: [], notes: {}, whose: { "a-0002": "#2" } } }, { at }),
  "issues:sia": part({ issues: [ISSUE], whole: true, closedSince: null }),
  "approvals:sia": part({ items: { 2: { approved: true, lock: { project: "my-app" } } }, closing: [] }),
  inbox: part({ items: [], handedUp: [], advice: [] }),
  pulls: part({}),
  doing: part({ runs: {}, closed: [] }),
};
const of = (more = {}) => stateOf({ ...PARTS, ...more }, { visit: null, now: NOW });
const troubles = (state) => state.trouble.map((t) => [t.what, t.since]);

test("the parts of a home make its whole state", () => {
  const state = of();
  assert.deepEqual([state.now, state.issues.map((i) => [i.key, i.state, i.project]), state.projects.map((p) => p.id), state.trouble], [NOW, [["#2", "working", "my-app"]], ["my-app", "sia"], []]);
  assert.deepEqual(state.home, { command: "sia --home /h", setup: null, local: true, chooser: true, viewOnly: null });
});

test("what the work uses is a part of its own, and is not known before the first look or from a server that does not measure", () => {
  const value = { at: NOW, step: 10_000, runs: {} };
  assert.deepEqual([of({ meters: { tag: "t", ...part(value) } }).meters, of({ meters: part(null, { at: null }) }).meters], [{ at: NOW, value, error: null }, { at: null, value: null, error: null }]);
  assert.deepEqual(of().meters, { at: null, value: null, error: null });
});

test("a project that was taken off stands after the ones that SIA works on, with what is left of it", () => {
  const { queues: [queue], ...home } = PARTS.home.value, off = { ...home, about: {}, queues: [{ ...queue, projects: ["sia"], registered: [] }] };
  const state = of({ home: part(off), live: part({ ...PARTS.live.value, runs: [], orders: [] }), "approvals:sia": part({ items: {}, closing: [] }), doing: part({ runs: {}, closed: [], bring: [] }) });
  assert.deepEqual(state.projects.map((p) => [p.id, p.connected, p.bring]), [["sia", true, null], ["my-app", false, null]]);
  assert.deepEqual(state.issues.map((i) => [i.key, i.project, i.inFolder]), [["#2", "my-app", null]]);
});

test("what could not be read is said with since when, and what was known of it before stays, except for the inbox", () => {
  const tree = { runs: [], own: { folder: "/me/my-app", problem: null, more: 0, trees: [] } }, error = "git is not there";
  const never = of({ "folders:my-app": part(null, { at: null, error }) }), again = of({ "folders:my-app": part(tree, { at: NOW - 5000, error }) });
  assert.deepEqual([never.projects[0].folder, never.trouble], [null, [{ what: "folders", project: "my-app", text: "The folders of my-app could not be read: git is not there.", since: null }]]);
  assert.deepEqual([again.projects[0].folder, again.trouble[0].since], ["/me/my-app", NOW - 5000]);
  const issues = of({ "issues:sia": part(PARTS["issues:sia"].value, { at: NOW - 5000, error: "no route" }) });
  assert.deepEqual([issues.issues.length, troubles(issues)], [1, [["issues", NOW - 5000]]]);
  const pulls = of({ pulls: part({}, { at: NOW - 5000, error: "The pull requests of me/my-app could not be read: no route" }) });
  assert.deepEqual(troubles(pulls), [["pulls", NOW - 5000]]);
  const waits = { items: [{ n: 14, kind: "question", approval: null, run: "a-0002", order: "#2", about: "", text: "Which?", change: null, triage: "", marked: false, damaged: false, digest: "x" }], handedUp: [], advice: [] };
  assert.equal(of({ inbox: part(waits) }).issues[0].state, "needs");
  const inbox = of({ inbox: part(waits, { at: NOW - 5000, error: "disk full" }) });
  assert.deepEqual([inbox.issues[0].need, troubles(inbox)], [null, [["inbox", NOW - 5000]]], "it can be answered by now");
});

test("what SIA left to the person is known to the list of issues and to the page, and without the inbox each suggestion may be one of these", () => {
  const left = { number: 3, at: new Date(NOW).toISOString(), by: "keeper", text: "Approve this Order?", marked: true, order: "#2", why: "Two ways are open." };
  const free = { live: part({ ...PARTS.live.value, runs: [], orders: [] }), "approvals:sia": part({ items: {}, closing: [] }) };
  const waits = (handedUp, more) => of({ ...free, inbox: part({ items: [], handedUp, advice: [] }, more) }).issues.map((i) => [i.key, i.state, i.unsure]), maybe = "What waits for you could not be read. SIA may have left this one to you.";
  assert.deepEqual([waits([left]), waits([]), waits([left], { error: "disk full" })], [[["#2", "needs", null]], [["#2", "suggested", null]], [["#2", "suggested", maybe]]]);
});

test("a home that cannot be read has no projects and says why", () => {
  const state = stateOf({ home: part({ ...PARTS.home.value, error: "There is no SIA home at /h" }) }, { visit: null, now: NOW });
  assert.deepEqual([state.projects, state.issues, state.trouble], [[], [], [{ what: "settings", project: null, text: "There is no SIA home at /h.", since: null }]]);
});

test("what goes on is told of the issue that it is about; a word that the page does not know stands for something else", () => {
  const step = (does) => ({ does, about: [], at: NOW }), news = { steps: 2, going: [step("reads"), step("dreams"), step("toString")], last: [step("naps")], since: null, todo: [] };
  const { here } = of({ doing: part({ runs: { "a-0002": news, "a-0009": news }, closed: [] }) });
  assert.deepEqual(Object.keys(here), ["#2"]);
  assert.deepEqual([here["#2"].going.map((x) => x.does), here["#2"].last.map((x) => x.does)], [["reads", "other", "other"], ["other"]]);
});

test("the page keeps what it has and gets only what is new, and what the server has no more is gone", async () => {
  const asked = [], tagged = Object.fromEntries(Object.entries(PARTS).map(([name, p]) => [name, { tag: name, ...p }]));
  let told = tagged;
  const read = stateFrom(async (url, { body }) => (asked.push(body), Response.json({ now: NOW, parts: told, endsUnused: true })));
  const state = async (visit) => (await read("/api/desk", { body: { visit, moves: ["m-1"] } })).json();
  const first = await state(5);
  assert.deepEqual([asked, first.settings.lastVisit, first.endsUnused, first.issues.length], [[{ moves: ["m-1"], have: {} }], 5, true, 1]);
  told = Object.fromEntries(Object.entries(tagged).map(([name, { tag }]) => [name, { tag, at: name === "live" ? at : NOW }]));
  assert.deepEqual(await state(5), first);
  assert.deepEqual(asked[1].have, Object.fromEntries(Object.keys(PARTS).map((name) => [name, name])));
  told.inbox = { tag: "other", at: NOW, value: null, error: "disk full" };
  delete told.doing;
  const next = await state(5);
  assert.deepEqual([troubles(next), next.here], [[["inbox", NOW]], {}]);
  told = tagged;
  assert.deepEqual(await state(5), first);
  assert.deepEqual([asked[3].have.inbox, Object.hasOwn(asked[3].have, "doing")], ["other", false]);
});

test("what the page cannot make a state of is said, and is not taken for a server that does not answer", async (t) => {
  const noted = t.mock.method(console, "error", () => {});
  const read = stateFrom(async () => Response.json({ now: NOW, parts: { home: { tag: "h", at: NOW, value: { error: null }, error: null } } }));
  const res = await read("/api/desk", { body: { visit: null } });
  assert.deepEqual([res.ok, await res.json(), noted.mock.callCount()], [false, { error: "The page could not be made of what its server said." }, 1]);
});
