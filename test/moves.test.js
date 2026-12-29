// The life of a move (src/store.js, src/moves.js): what a person clicks, what the server gets, and what the page says meanwhile. The server
// here is made up, and so is the time. The same store on the real server is in orders-server.test.js.
import { test } from "node:test";
import assert from "node:assert/strict";
import { requestOf } from "../src/moves.js";
import { UNDO_MS, createStore } from "../src/store.js";
import { find, sawOf } from "../src/work.js";

const issue = (n, state, can, over = {}) => ({ key: `#${n}`, label: `#${n}`, n, project: "app", title: `T${n}`, url: null, ask: "", state, since: 0, doneAt: null, step: 0, line: "default", need: null, waitsFor: null, held: null, first: null, rank: null, partWay: null, digest: `d${n}`, serves: null, doing: null, from: { who: "you" }, can, ...over });
const question = { kind: "question", text: "Which day?", options: ["Monday", "Sunday"], starts: false, item: { n: 14, digest: "i14", takes: ["answer"] } };
const approval = { kind: "question", text: "May SIA start this?", options: ["Start it", "Do not start it"], starts: true, item: { n: 15, digest: "i15", takes: ["accept", "reject"] } };
const LINE = ["drop", "hold", "first"];
const ISSUES = [
  issue(1, "queued", LINE), issue(2, "queued", LINE), issue(3, "suggested", ["dismiss"]), issue(4, "needs", ["answer", "drop"], { need: question }), issue(5, "dropped", ["restore"]),
  issue(null, "needs", ["answer"], { key: "item:15", label: "", title: "Which plan comes first?", digest: null, need: { ...approval, starts: false } }),
];
const APP = { id: "app", name: "app", place: { id: "app", where: null }, lines: ["default"], goal: { text: null, conditions: [] }, can: ["ask", "pause", "unpause"] };
const settled = () => new Promise((ok) => setImmediate(ok));

/** A page with its store, on a server that takes every move and shows nothing of it until the test says so. */
async function open({ issues = ISSUES, projects = [APP], seen = true, kept = [] } = {}) {
  let clock = 1_000_000;
  let timers = [];
  let version = 1;
  const page = { got: [], names: [], became: {}, arrived: [], reads: 0, backs: [], unseens: [], endsUnused: undefined, files: "first", down: false, reply: () => ({ result: "Done." }), sia: { projects, issues, here: {}, lines: [], work: [], decided: [], found: [], trouble: [], settings: { atOnce: 1, paused: false, stopped: null, lastVisit: null, plan: null } } };
  const answer = (status, body) => ({ ok: status < 400, status, json: async () => structuredClone(body) });
  async function ask(url, { body, ...how } = {}) {
    if (page.down) throw new TypeError("fetch failed");
    if (url === "/api/desk") {
      page.reads++;
      page.backs.push(body.back === true);
      page.unseens.push(body.unseen === true);
      if (page.error) return answer(500, { error: page.error });
      const tag = `v${version}`;
      const became = body.moves && { became: Object.fromEntries(body.moves.filter((name) => name in page.became).map((name) => [name, page.became[name]])) };
      const said = answer(200, { ...(body.have === tag ? { same: true, now: clock, here: page.sia.here } : { ...page.sia, now: clock, tag }), ...became, endsUnused: page.endsUnused, page: page.files });
      await page.slow;
      return said;
    }
    const { move, ...asked } = structuredClone(body);
    page.names.push(move);
    page.got.push({ url: url.slice("/api/".length), body: asked, how });
    const { status = 200, ...said } = await page.reply(url, asked);
    return answer(status, said);
  }
  const later = (f, ms) => {
    const timer = { at: clock + ms, f };
    timers.push(timer);
    return () => (timers = timers.filter((t) => t !== timer));
  };
  const store = createStore({ ask, now: () => clock, later, visit: () => 7, kept, arrived: (m) => page.arrived.push(m.wrote) });
  /** Lets that much time go by, with everything that happens in it. */
  async function pass(ms) {
    const end = clock + ms;
    for (;;) {
      await settled();
      const next = timers.filter((t) => t.at <= end).sort((a, b) => a.at - b.at)[0];
      if (!next) break;
      timers = timers.filter((t) => t !== next);
      clock = Math.max(clock, next.at);
      next.f();
    }
    clock = end;
  }
  /** SIA's records say something else from now on. */
  const records = (more) => {
    page.sia = { ...page.sia, ...more };
    version++;
  };
  const change = (key, more) => records({ issues: page.sia.issues.map((i) => (i.key === key ? { ...i, ...more } : i)) });
  if (seen) await store.seen(true);
  const show = (key) => {
    const i = find(store.state, { key });
    return i && [i.state, i.move?.phase ?? null];
  };
  return Object.assign(page, { store, state: store.state, pass, records, change, show, urls: () => page.got.map((g) => g.url) });
}

test("a click shows at once, goes to SIA after nine seconds, and is over when the records show it", async () => {
  const p = await open();
  const { said, issue: now } = p.store.act("drop", { project: "app", n: 1, text: "Too big" });
  assert.deepEqual([said, now.state, now.can, p.show("#1")], ["Dropped #1", "dropped", [], ["dropped", "waiting"]]);
  await p.pass(UNDO_MS - 1);
  assert.deepEqual([p.got, p.show("#1")], [[], ["dropped", "waiting"]]);
  await p.pass(1);
  assert.deepEqual(p.got, [{ url: "order/drop", body: { order: "#1", digest: "d1", reason: "Too big" }, how: { keepalive: false } }]);
  assert.deepEqual([p.show("#1"), p.state.moves[0].result], [["dropped", "sent"], "Done."]);
  p.change("#1", { state: "dropped", can: ["restore"] });
  await p.pass(5000);
  assert.deepEqual([p.show("#1"), find(p.state, { key: "#1" }).can, p.state.moves], [["dropped", null], ["restore"], []]);
});

test("who loads the page, or comes back to it, has its server look anew, once", async () => {
  const p = await open();
  await p.pass(5000);
  assert.deepEqual(p.backs, [true, false]);
  p.store.back();
  await p.pass(5000);
  assert.deepEqual(p.backs.splice(0), [true, false, true, false]);
  let answer;
  p.slow = new Promise((done) => (answer = done));
  await p.pass(5000);
  p.store.back(); // the read that is under way began before that
  answer();
  await p.pass(0);
  assert.deepEqual(p.backs, [false, true]);
});

test("a page that nobody sees says it with its next read", async () => {
  const p = await open({ seen: false });
  p.store.back();
  await p.pass(5000);
  assert.deepEqual(p.backs, []);
  await p.store.seen(true);
  assert.deepEqual(p.backs, [true]);
});

test("what was sent and never shows in the records is left to them after a minute", async () => {
  const p = await open();
  p.store.act("hold", { key: "#1" });
  await p.pass(UNDO_MS + 55_000);
  assert.deepEqual(p.show("#1"), ["suggested", "sent"]);
  await p.pass(10_000);
  assert.deepEqual([p.show("#1"), p.got.length], [["queued", null], 1]);
});

test("undone in time, nothing is sent; too late, undo says so", async () => {
  const p = await open();
  const first = p.store.act("hold", { key: "#1" });
  await p.pass(8000);
  assert.deepEqual([first.undo(), p.show("#1"), p.state.moves], [true, ["queued", null], []]);
  await p.pass(60_000);
  assert.deepEqual(p.got, []);
  const second = p.store.act("hold", { key: "#1" });
  await p.pass(UNDO_MS);
  assert.deepEqual([second.undo(), p.urls(), first.undo()], [false, ["order/hold"], false]);
});

test("the page closes before a move is sent: it goes out at once, and only once", async () => {
  const p = await open();
  p.store.act("drop", { key: "#1" });
  p.store.act("answer", { key: "#4", text: "Monday" });
  p.store.flush();
  assert.deepEqual(p.got.map((g) => [g.url, g.how]), [["order/drop", { keepalive: true }], ["waiting/answer", { keepalive: true }]]);
  p.store.flush();
  await p.pass(60_000);
  assert.equal(p.got.length, 2);
});

test("two quick moves go one after the other, in the order of the clicks", async () => {
  const p = await open();
  const answers = [];
  p.reply = () => new Promise((ok) => answers.push(ok));
  p.store.act("first", { key: "#2" });
  p.store.act("drop", { key: "#1" });
  assert.deepEqual([p.show("#2"), p.show("#1"), find(p.state, { key: "#2" }).rank], [["queued", "waiting"], ["dropped", "waiting"], 1]);
  await p.pass(UNDO_MS + 1000);
  p.store.act("pause");
  await p.pass(0);
  assert.deepEqual([p.urls(), p.show("#1")], [["order/first"], ["dropped", "waiting"]], "SIA has not answered the first one yet");
  answers[0]({ result: "" });
  await p.pass(0);
  assert.deepEqual(p.urls(), ["order/first", "order/drop"]);
  answers[1]({ result: "" });
  await p.pass(0);
  assert.deepEqual(p.urls(), ["order/first", "order/drop", "pause"]);
});

test("a refusal brings the issue back with SIA's reason, and the words are kept", async () => {
  const p = await open();
  p.reply = () => ({ status: 409, error: "Item 14 is not what this page showed. Nothing was sent; read it again." });
  p.store.act("answer", { key: "#4", text: "Monday, as in the calendar" });
  assert.deepEqual(p.show("#4"), ["working", "waiting"]);
  await p.pass(UNDO_MS);
  const { state, need, can, move } = find(p.state, { key: "#4" });
  assert.deepEqual([state, need, can, move.phase, move.why, move.text], ["needs", question, ["answer", "drop"], "failed", "Item 14 is not what this page showed. Nothing was sent; read it again.", "Monday, as in the calendar"]);
  await p.pass(120_000);
  assert.deepEqual([p.show("#4"), p.got.length], [["needs", "failed"], 1], "it stays until the person saw it, and is not sent again by itself");
  p.reply = () => ({ result: "Answered." });
  p.store.act("answer", { key: "#4", text: move.text });
  assert.deepEqual([p.show("#4"), p.state.moves.length], [["working", "waiting"], 1], "the next try takes its place");
  p.store.act("drop", { key: "#1" });
  p.reply = () => ({ status: 502, error: "no" });
  await p.pass(UNDO_MS);
  p.state.moves.filter((m) => m.phase === "failed").forEach((m) => p.store.forget(m.id));
  assert.deepEqual([p.show("#4"), p.show("#1"), p.state.moves], [["needs", null], ["queued", null], []]);
});

test("the server away and back: the last state stays with since when, and a move that could not go says so", async () => {
  const p = await open();
  const seen = p.state.asOf;
  p.down = true;
  await p.pass(6999);
  assert.deepEqual(p.state.trouble, [], "it is asked once more first");
  await p.pass(1);
  assert.deepEqual([p.state.issues.length, p.state.trouble], [6, [{ what: "server", project: null, text: "The page's server does not answer.", since: seen }]]);
  p.store.act("drop", { key: "#1" });
  await p.pass(UNDO_MS);
  assert.deepEqual([p.show("#1"), p.state.moves[0].why], [["queued", "failed"], "The page's server does not answer. Nothing was sent."]);
  p.down = false;
  p.change("#2", { title: "Another" });
  await p.pass(7000);
  assert.deepEqual([p.state.trouble, find(p.state, { key: "#2" }).title, p.state.asOf > seen, p.got], [[], "Another", true, []]);
  p.error = "The home's folder is gone.";
  await p.pass(5000);
  assert.deepEqual([p.state.trouble[0].text, p.state.issues.length], ["The home's folder is gone.", 6]);
});

test("an answer that SIA took while the page was not told counts as taken once the records show it", async () => {
  const p = await open();
  p.reply = () => {
    p.change("#4", { state: "working", need: null });
    p.down = true;
    throw new TypeError("fetch failed");
  };
  p.store.act("answer", { key: "#4", text: "Monday" });
  await p.pass(UNDO_MS);
  assert.deepEqual([p.show("#4"), p.state.moves[0].why], [["working", "unsure"], "The page's server went away while this was sent. Whether SIA has it shows once the server is back."]);
  await p.pass(120_000);
  assert.deepEqual(p.show("#4"), ["working", "unsure"], "nothing new is known while the server is away");
  p.down = false;
  await p.pass(7000);
  assert.deepEqual([p.show("#4"), p.state.moves, p.got.length], [["working", null], [], 1]);
});

test("a move that got lost on the way is told, and not sent a second time by itself", async () => {
  const p = await open();
  p.reply = () => {
    throw new TypeError("fetch failed");
  };
  p.store.act("answer", { key: "#4", text: "Monday" });
  await p.pass(UNDO_MS + 15_000);
  assert.deepEqual(p.show("#4"), ["working", "unsure"]);
  await p.pass(10_000);
  const { state, move } = find(p.state, { key: "#4" });
  assert.deepEqual([state, move.phase, move.text, p.got.length], ["needs", "failed", "Monday", 1]);
  assert.match(move.why, /SIA's records do not show it\. Look whether it is there before you do it again/);
});

test("while the inbox cannot be read, nobody knows that a question is answered", async () => {
  const p = await open();
  p.reply = () => {
    throw new TypeError("fetch failed");
  };
  p.store.act("answer", { key: "#4", text: "Monday" });
  p.records({ issues: [issue(4, "needs", [], { need: { ...question, item: null } })], trouble: [{ what: "inbox", project: null, text: "sia does not answer", since: 1 }] });
  await p.pass(UNDO_MS + 10_000);
  assert.deepEqual(p.show("#4")[1], "unsure");
});

test("a state that comes in between a click and its sending keeps the click, which counts for what was shown then", async () => {
  const p = await open();
  p.store.act("drop", { key: "#1" });
  p.records({ issues: [issue(1, "working", ["drop", "hold"], { title: "T1, and more", digest: "new" }), issue(8, "queued", LINE)] });
  await p.pass(5000);
  assert.deepEqual([p.show("#1"), p.show("#8"), find(p.state, { key: "#1" }).title], [["dropped", "waiting"], ["queued", null], "T1, and more"]);
  await p.pass(4000);
  assert.deepEqual(p.got[0].body, { order: "#1", digest: "d1" }, "so the server can tell that the text is another one by now");
});

test("an issue takes one move at a time", async () => {
  const p = await open();
  const first = p.store.act("hold", { key: "#1" });
  assert.throws(() => p.store.act("drop", { key: "#1" }), /^Error: #1 is on its way already\. Undo that first, or wait a moment\.$/);
  first.undo();
  p.store.act("drop", { key: "#1" });
  await p.pass(UNDO_MS);
  assert.throws(() => p.store.act("restore", { key: "#1" }), /on its way already/, "it is sent, and the records do not show it yet");
  assert.deepEqual(p.urls(), ["order/drop"]);
});

test("an issue without a number is answered by its key, and leaves the list", async () => {
  const p = await open();
  const { said, issue: gone } = p.store.act("answer", { key: "item:15", text: "Do not start it", reason: "Not this month" });
  assert.deepEqual([said, gone, p.show("item:15")], ["Answered “Which plan comes first?”", null, null]);
  await p.pass(UNDO_MS);
  assert.deepEqual(p.got[0], { url: "waiting/reject", body: { n: 15, digest: "i15", reason: "Not this month" }, how: { keepalive: false } });
});

test("the pause is sent at once, and nothing takes it back but its end", async () => {
  const p = await open();
  const { said, undo } = p.store.act("pause", { text: "Holidays" });
  assert.deepEqual([said, p.state.settings.paused], ["Paused", { by: "you", since: 1_000_000, why: "Holidays" }]);
  await p.pass(0);
  assert.deepEqual(p.got.map((g) => [g.url, g.body]), [["pause", { paused: true, why: "Holidays" }]]);
  p.records({ settings: { ...p.sia.settings, paused: { by: "you", since: 1_000_001, why: "Holidays" } } });
  await p.pass(5000);
  assert.deepEqual([p.state.moves, p.state.settings.paused.since], [[], 1_000_001]);
  assert.deepEqual([undo(), p.state.settings.paused.by], [false, "you"], "it is sent, so Undo has nothing to undo");
  p.store.act("unpause");
  assert.equal(p.state.settings.paused, false);
  await p.pass(0);
  assert.deepEqual(p.got[1].body, { paused: false });
});

const other = { ...question, text: "Shall SIA delete the old list?", options: ["Delete it", "Keep it"], item: { ...question.item, n: 14, digest: "other" } };

test("an answer counts only for the question that the person saw: another one by now, and nothing is sent", async () => {
  const p = await open(), saw = sawOf(find(p.state, { key: "#4" }));
  p.change("#4", { need: other });
  await p.pass(5000);
  for (const [name, args] of [["answer", { text: "Monday" }], ["drop", {}]]) assert.throws(() => p.store.act(name, { key: "#4", saw, ...args }), (e) => e.changed === true && /Nothing was sent/.test(e.message), name);
  p.change("#4", { need: null, state: "working", can: ["drop"] });
  await p.pass(5000);
  assert.throws(() => p.store.act("answer", { key: "#4", saw, text: "Monday" }), (e) => e.changed === true, "it is not asked any more");
  await p.pass(UNDO_MS);
  assert.deepEqual([p.got, p.state.moves], [[], []]);
});

test("a try that failed is another one than the next that fails, and a text of an Order another one than the next", async () => {
  const p = await open({ issues: [issue(6, "needs", ["retry", "drop"], { need: { kind: "failed", item: null }, begun: 100 }), issue(3, "suggested", ["dismiss"])] });
  const [six, three] = ["#6", "#3"].map((key) => sawOf(find(p.state, { key })));
  p.change("#6", { begun: 200 });
  p.change("#3", { digest: "another" });
  await p.pass(5000);
  assert.throws(() => p.store.act("retry", { key: "#6", saw: six }), (e) => e.changed === true);
  assert.throws(() => p.store.act("dismiss", { key: "#3", saw: three }), (e) => e.changed === true);
  p.store.act("retry", { key: "#6", saw: sawOf(find(p.state, { key: "#6" })) });
  assert.deepEqual(p.show("#6"), ["queued", "waiting"]);
});

test("an issue that SIA left to the person takes a yes, a no or later as a suggestion does, also when it was one at the click", async () => {
  const asks = { kind: "question", starts: true, text: "May SIA start this?", options: ["Start it", "Do not start it"], item: null }, can = ["accept", "dismiss", "hold"], left = issue(9, "needs", can, { need: asks }), idea = issue(9, "suggested", can);
  const order = { order: "#9", digest: "d9" }, sent = (p) => p.got.map(({ url, body }) => [url, body]);
  for (const [name, now, request] of [["accept", "queued", ["order/approve", order]], ["dismiss", "dropped", ["order/drop", order]], ["hold", "suggested", ["order/hold", order]]]) {
    const p = await open({ issues: [left] });
    p.store.act(name, { key: "#9" });
    assert.deepEqual([p.show("#9"), find(p.state, { key: "#9" }).need], [[now, "waiting"], null], name);
    await p.pass(UNDO_MS);
    assert.deepEqual(sent(p), [request]);
    p.change("#9", { state: now, need: null, can: [] });
    await p.pass(5000);
    assert.deepEqual([p.show("#9"), p.state.moves], [[now, null], []]);
  }
  const p = await open({ issues: [idea] });
  p.store.act("accept", { key: "#9" });
  p.change("#9", { state: "needs", need: asks }); // SIA leaves it to the person while the nine seconds run
  await p.pass(UNDO_MS);
  assert.deepEqual(sent(p), [["order/approve", order]], "it is the same text, and they said yes to that");
  assert.equal(sawOf(left), sawOf(idea));
});

test("a question keeps its answer when SIA gives it to another issue", async () => {
  const p = await open(), alone = find(p.state, { key: "item:15" }), saw = sawOf(alone);
  p.store.act("answer", { key: "item:15", text: "Start it" });
  const moved = [...ISSUES.slice(0, 5), issue(8, "needs", ["answer", "drop"], { need: alone.need })];
  p.records({ issues: moved });
  await p.pass(5000);
  assert.deepEqual(p.show("#8"), ["working", "waiting"], "nobody is asked a second time");
  const q = await open({ issues: moved });
  q.store.act("answer", { key: "item:15", saw, text: "Start it" });
  assert.deepEqual(q.show("#8"), ["working", "waiting"], "a click on the old name still finds it");
});

test("a failed answer stands with its question alone, and another answer does not take its place", async () => {
  const p = await open();
  p.reply = () => ({ status: 409, error: "Item 14 is not what this page showed." });
  p.store.act("answer", { key: "#4", text: "Monday", wrote: "Monday" });
  p.change("#4", { need: other });
  await p.pass(UNDO_MS);
  assert.deepEqual([find(p.state, { key: "#4" }).move, p.state.moves.map((m) => [m.phase, m.wrote])], [null, [["failed", "Monday"]]]);
  p.reply = () => ({ result: "Answered." });
  p.store.act("answer", { key: "#4", text: "Keep it" });
  await p.pass(UNDO_MS);
  assert.deepEqual([p.state.moves.map((m) => m.text), p.arrived], [["Monday", "Keep it"], [null]]);
});

test("what the server says of a move that the page did not hear of: the reason of a refusal, or that SIA has it", async () => {
  const p = await open(), lost = () => { throw new TypeError("fetch failed"); };
  p.reply = lost;
  p.store.act("answer", { key: "#4", text: "Monday", wrote: "Monday" });
  await p.pass(UNDO_MS);
  const [name] = p.names;
  assert.ok(name.length > 8);
  p.became[name] = null;
  await p.pass(60_000);
  assert.deepEqual(p.show("#4"), ["working", "unsure"], "the server is still at it, so nobody says that it is lost");
  p.became[name] = { status: 502, error: "SIA is updating itself." };
  await p.pass(5000);
  assert.deepEqual([find(p.state, { key: "#4" }).move.why, p.arrived], ["SIA is updating itself.", []]);
  p.store.act("answer", { key: "#4", text: "Sunday", wrote: "Sunday" });
  await p.pass(UNDO_MS);
  p.became[p.names[1]] = { status: 200, result: "Answered.", order: null };
  await p.pass(5000);
  assert.deepEqual([p.show("#4"), p.arrived, p.got.length], [["working", "sent"], ["Sunday"], 2]);
});

test("a page that is loaded again goes on with what the one before it did, and sends nothing twice", async () => {
  const p = await open();
  p.reply = () => new Promise(() => {});
  p.store.act("answer", { key: "#4", text: "Monday", wrote: "Monday" });
  p.store.act("drop", { key: "#1" });
  p.store.act("hold", { key: "#2" });
  p.store.flush();
  const kept = JSON.parse(JSON.stringify(p.state.moves)), [answer, drop, hold] = p.names;
  const q = await open({ kept, seen: false });
  assert.deepEqual([q.state.moves.map((m) => m.phase), q.got], [["sending", "sending", "sending"], []], "nothing is said of them before the server was asked");
  q.became = { [answer]: { status: 409, error: "Item 14 no longer waits for you. Nothing was sent." }, [drop]: null };
  await q.store.seen(true);
  await q.pass(0);
  assert.deepEqual([q.show("#4"), q.show("#1"), q.show("#2")], [["needs", "failed"], ["dropped", "sending"], ["suggested", "unsure"]]);
  assert.equal(find(q.state, { key: "#4" }).move.why, "Item 14 no longer waits for you. Nothing was sent.");
  q.became[drop] = { status: 200, result: "Dropped." };
  q.change("#2", { state: "suggested", can: ["dismiss"] });
  await q.pass(5000);
  assert.deepEqual([q.show("#1"), q.show("#2"), q.got], [["dropped", "sent"], ["suggested", null], []]);
  q.store.act("dismiss", { key: "#3" });
  assert.equal(new Set(q.state.moves.map((m) => m.id)).size, q.state.moves.length);
});

test("a wait of a minute is no failure: SIA has not answered yet, and its records say what became of it", async () => {
  const p = await open();
  p.reply = () => ({ status: 504, error: "sia answer did not finish in 60 seconds", unsure: true });
  p.store.act("answer", { key: "#4", text: "Monday" });
  p.store.act("drop", { key: "#1" });
  await p.pass(UNDO_MS);
  assert.deepEqual([p.show("#4"), p.state.moves[0].why], [["working", "unsure"], "SIA has not answered yet. This page shows what became of it."]);
  p.change("#4", { state: "working", need: null });
  await p.pass(5000);
  assert.deepEqual(p.show("#4"), ["working", null]);
  await p.pass(30_000);
  const { move } = find(p.state, { key: "#1" });
  assert.deepEqual([move.phase, move.unknown], ["failed", true]);
  assert.match(move.why, /^SIA did not answer in time, and SIA's records do not show it\. Look whether it is there before you do it again/);
});

test("something asked for is there at once, and becomes the issue that SIA made of it", async () => {
  const p = await open();
  const { said, issue: mine } = p.store.act("ask", { project: "app", title: "Print a list", ask: "Print a list. On paper.", doneWhen: ["It prints.", "A test proves it."] });
  assert.deepEqual([said, mine.key, mine.n, mine.state, mine.move.phase], ["“Print a list” is saved among the suggestions", "ask:1", null, "suggested", "waiting"]);
  p.reply = () => ({ result: "Opened: #9.", order: "#9" });
  await p.pass(UNDO_MS);
  assert.deepEqual(p.got[0].body, { repo: "app", where: null, title: "Print a list", body: "Print a list. On paper.\n\nDone when:\n- It prints.\n- A test proves it." });
  assert.deepEqual(find(p.state, { key: "ask:1" }).label, "#9");
  p.records({ issues: [...ISSUES, issue(9, "suggested", ["dismiss"], { title: "Print a list" })] });
  await p.pass(5000);
  assert.deepEqual([p.show("ask:1"), p.show("#9"), p.state.moves], [null, ["suggested", null], []]);

  p.reply = () => ({ status: 502, error: "the queue is locked" });
  p.store.act("ask", { project: "app", title: "Another", ask: "" });
  await p.pass(UNDO_MS);
  assert.deepEqual([p.show("ask:2"), p.state.moves.map((m) => [m.name, m.title, m.why])], [null, [["ask", "Another", "the queue is locked"]]]);
});

test("something asked for that SIA took while the page was not told is found by its text, and is not there twice", async () => {
  const p = await open();
  p.reply = () => {
    p.records({ issues: [...ISSUES, issue(9, "suggested", ["dismiss"], { title: "Print a list", ask: "On paper." })] });
    throw new TypeError("fetch failed");
  };
  p.store.act("ask", { project: "app", title: " Print a list ", ask: "On paper.\n" });
  await p.pass(UNDO_MS);
  assert.deepEqual([p.state.issues.filter((i) => i.title === "Print a list").map((i) => i.key), p.state.moves], [["#9"], []]);
});

test("where the page may approve, what is asked for starts, unless it is kept for later", async () => {
  const p = await open({ projects: [{ ...APP, can: ["ask", "later"] }] });
  const states = [p.store.act("ask", { project: "app", title: "Now", ask: "x" }), p.store.act("ask", { project: "app", title: "Later", ask: "x", later: true })].map((r) => [r.said, r.issue.state]);
  assert.deepEqual(states, [["“Now” is up next", "queued"], ["“Later” is saved among the suggestions", "suggested"]]);
  p.store.flush();
  assert.deepEqual(p.got.map((g) => g.body.approve), [true, undefined]);
});

test("what cannot be done, or would be refused for its words, is said at the click and nothing waits", async () => {
  const p = await open();
  for (const [name, args, why] of [
    ["accept", { key: "#3" }, /SIA cannot do that now/], ["restore", { key: "#1" }, /SIA cannot do that now/], ["drop", { key: "#99" }, /no such issue any more/], ["ask", { project: "gone", title: "x" }, /no such project/], ["connect", {}, /No move is called connect/], ["toString", {}, /No move is called/],
    ["answer", { key: "#4", text: " " }, /The answer is empty/], ["answer", { key: "item:15", text: "Do not start it" }, /Write the reason/], ["answer", { key: "item:15", text: "No", reason: "" }, /reason for rejecting is empty/], ["ask", { project: "app", title: "" }, /needs a title/],
  ])
    assert.throws(() => p.store.act(name, args), why, name);
  await p.pass(UNDO_MS);
  assert.deepEqual([p.state.moves, p.got], [[], []]);
});

test("the state is read while the page is seen, and what is new is told", async () => {
  const p = await open({ seen: false });
  let told = 0;
  const off = p.store.on(() => told++);
  assert.deepEqual([p.state.asOf, p.state.issues, p.state.settings.paused, p.reads], [null, [], null, 0], "nothing was read, so nothing is known");
  await p.store.seen(true);
  await p.pass(0);
  assert.deepEqual([p.state.issues.length, p.reads, told], [6, 1, 1]);
  await p.pass(15_000);
  assert.deepEqual([p.reads, p.state.now], [4, 1_015_000], "the same state, and the time of it goes on");
  p.store.seen(false);
  await p.pass(60_000);
  assert.equal(p.reads, 6, "the one that was due, and then one about each minute");
  p.store.act("drop", { key: "#1" });
  await p.pass(UNDO_MS + 10_000);
  assert.ok(p.reads > 7, "a move that was sent is followed all the same");
  off();
});

test("a page that nobody sees reads about once a minute, says that, and is no look of the person", async () => {
  const p = await open();
  await p.pass(5000);
  p.store.seen(false);
  await p.pass(5000);
  assert.deepEqual(p.unseens.splice(0), [false, false, true]);
  p.store.back(); // it is told with the read of a page that is seen
  await p.pass(30 * 60_000);
  assert.ok(p.unseens.length >= 30 && p.unseens.length <= 33 && p.unseens.every(Boolean), String(p.unseens));
  assert.deepEqual(p.backs.splice(0).filter(Boolean), [true], "only the first one, when the page was loaded");
  p.change("#1", { state: "needs", need: question });
  await p.pass(60_000);
  assert.equal(p.show("#1")[0], "needs");
  p.down = true;
  await p.pass(10 * 60_000);
  p.down = false;
  await p.pass(60_000);
  assert.deepEqual(p.state.trouble, [], "a time without an answer does not end it");
  await p.store.look();
  assert.deepEqual([p.unseens.at(-1), p.backs.at(-1)], [true, false], "what the page looks up by itself is no look of theirs either");
  await p.store.seen(true);
  assert.deepEqual([p.unseens.at(-1), p.backs.at(-1)], [false, true]);
});

test("while something is on its way to SIA, a page that nobody sees reads as one that is seen", async () => {
  const p = await open();
  p.store.act("drop", { key: "#1" });
  p.store.seen(false);
  await p.pass(UNDO_MS);
  p.unseens.length = 0;
  await p.pass(20_000);
  assert.deepEqual(p.unseens, [false, false, false, false]);
});

test("a page whose server has ended knows whether a click opened it", async () => {
  const p = await open();
  const clicked = async () => (p.down = true, await p.pass(7000), p.state.trouble.map((t) => t.clicked));
  assert.deepEqual(await clicked(), [undefined]);
  p.down = false;
  p.endsUnused = true;
  await p.pass(7000);
  assert.deepEqual(await clicked(), [true]);
});

test("another server that takes the place of this one is no trouble, and the page knows when it has other files", async () => {
  const p = await open();
  assert.equal(p.state.isOutdated, false);
  p.files = "newer";
  p.down = true;
  await p.pass(5000);
  p.down = false;
  await p.pass(2000);
  assert.deepEqual([p.state.trouble, p.state.isOutdated], [[], true]);
  p.files = "first";
  await p.pass(5000);
  assert.equal(p.state.isOutdated, true, "it was made of more than one of them perhaps");
  p.down = true;
  await p.pass(7000);
  assert.equal(p.state.isOutdated, false, "a tab that loaded itself again now would find no page");
  p.down = false;
  await p.pass(7000);
  assert.equal(p.state.isOutdated, true);
  const same = await open();
  same.down = true;
  await same.pass(60_000);
  same.down = false;
  await same.pass(7000);
  assert.deepEqual([same.state.trouble, same.state.isOutdated], [[], false], "the same page was started again");
  same.files = undefined;
  await same.pass(5000);
  assert.equal(same.state.isOutdated, true, "an older page, which does not say it");
});

test("a read that began before SIA answered is followed by another at once", async () => {
  const p = await open();
  p.store.act("drop", { key: "#1" });
  await p.pass(UNDO_MS - 1);
  let arrive;
  p.slow = new Promise((ok) => (arrive = ok));
  p.store.seen(true);
  p.reply = () => (p.change("#1", { state: "dropped", can: ["restore"] }), { result: "" });
  await p.pass(1);
  assert.deepEqual(p.show("#1"), ["dropped", "sent"]);
  arrive();
  await p.pass(0);
  assert.deepEqual([p.show("#1"), p.state.moves], [["dropped", null], []]);
});

test("each move sends one request, from what the page shows of the issue", () => {
  const request = (name, of, args = {}) => {
    const { url, body } = requestOf(name, of, args);
    return [url.slice("/api/".length), body];
  };
  const [plain, partWay] = [issue(3, "suggested", []), issue(3, "suggested", [], { partWay: 315 })];
  const order = { order: "#3", digest: "d3" };
  assert.deepEqual(
    [request("accept", plain), request("accept", plain, { text: "Only on phones" }), request("accept", partWay), request("retry", plain), request("retry", partWay), request("dismiss", plain), request("drop", plain, { text: "Too big" }), request("hold", plain), request("restore", plain), request("first", plain)],
    [["order/approve", order], ["order/approve", { ...order, note: "Only on phones" }], ["waiting/resume", { n: 315 }], ["order/approve", order], ["waiting/resume", { n: 315 }], ["order/drop", order], ["order/drop", { ...order, reason: "Too big" }], ["order/hold", order], ["order/back", order], ["order/first", order]],
  );
  assert.throws(() => request("retry", partWay, { text: "Try it with SQLite" }), /SIA takes no words when a Run goes on/, "the words would be lost");
  const asked = issue(6, "needs", [], { need: approval });
  assert.deepEqual([request("answer", asked, { text: "Start it" }), request("answer", asked, { text: "Do not start it", reason: "Too early" }), request("answer", issue(4, "needs", [], { need: question }), { text: "Monday" })], [["waiting/accept", { n: 15, digest: "i15" }], ["waiting/reject", { n: 15, digest: "i15", reason: "Too early" }], ["waiting/answer", { n: 14, digest: "i14", text: "Monday" }]]);
});
