// What the browser keeps, the page on a server that can only show, and the talk with the leader: what the window needs besides the store.
import { test } from "node:test";
import assert from "node:assert/strict";
import { cookieIn, cookieOf, hasUnsent, keepUnsent, newSince, tellIn, themeIn, unsentIn, visitBefore } from "../src/kept.js";
import { createLeader, request } from "../src/leader.js";
import { stateFrom } from "../src/state.js";

const MIN = 60_000, NOW = Date.parse("2026-12-14T12:00:00+08:00");

test("a cookie is found by its whole name, and what is no choice counts as none", () => {
  assert.deepEqual([cookieIn("a=1; sia-side=hidden", "sia-side"), cookieIn("x-sia-side=hidden", "sia-side"), cookieIn(undefined, "a")], ["hidden", null, null]);
  assert.deepEqual(["sia-theme=dark", "sia-theme=neon", ""].map(themeIn), ["dark", "system", "system"]);
  assert.equal(cookieOf("sia-theme", "dark"), "sia-theme=dark; Path=/; Max-Age=31536000; SameSite=Strict");
  assert.match(cookieOf("sia-theme", null), /^sia-theme=; .*Max-Age=0/);
});

test("the page tells of what waits where the person chose it and the browser lets it, and says when the browser does not", () => {
  const on = "a=1; sia-tell=on";
  assert.deepEqual(["granted", "default", "denied", undefined].map((lets) => tellIn(on, lets)), ["on", "off", "barred", null]);
  assert.deepEqual(["granted", "default", "denied", undefined].map((lets) => tellIn("", lets)), ["off", "off", "barred", null]);
});

test("what was not sent comes back in the same tab, and a tab that keeps nothing or something else has none", () => {
  const box = new Map(), storage = () => ({ getItem: (k) => box.get(k) ?? null, setItem: (k, v) => box.set(k, v) }), none = { drafts: {}, goals: {}, asks: [], moves: [] };
  const unsent = { drafts: { d1: { text: "Monday", name: "#5", asks: "Which day?" } }, goals: { "my-app": { text: "For my family", had: "" } }, asks: [{ id: "a", text: "A wish" }], moves: [{ id: 3, sentAs: "m-3", phase: "sending" }] };
  assert.deepEqual(unsentIn(storage, "one"), none);
  keepUnsent(storage, "one", unsent);
  assert.deepEqual([unsentIn(storage, "one"), unsentIn(storage, "two"), unsentIn(storage, null)], [unsent, none, none], "each home has its own");
  for (const [k] of box) for (const other of ["{", "null", "7", `{"drafts":null,"asks":{},"moves":"x"}`, `{"drafts":{"d1":"Monday"},"goals":{"my-app":{"text":"For my family"},"b":null},"asks":[null,{}],"moves":[{"id":1}]}`]) { box.set(k, other); assert.deepEqual(unsentIn(storage, "one"), none, other); }
  const broken = () => { throw new Error("no storage here"); };
  keepUnsent(broken, "one", unsent);
  assert.deepEqual(unsentIn(broken, "one"), none);
});

test("what the person wrote and SIA does not have is said when the tab becomes a page of another home", () => {
  const of = (more) => hasUnsent({ drafts: {}, goals: {}, ...more });
  assert.deepEqual([{}, { drafts: { d1: { text: " " } } }, { drafts: { d1: { text: "Monday" } } }, { goals: { "my-app": { text: "For my family" } } }].map(of), [false, false, true, true]);
});

test("what is new counts from the visit before this one, and a look after half an hour is a new visit", () => {
  const first = NOW - 600 * MIN;
  assert.equal(visitBefore(`${first}.${NOW - 5 * MIN}`, NOW), first, "a reload is the same visit");
  assert.equal(visitBefore(`${first}.${NOW - 31 * MIN}`, NOW), NOW - 31 * MIN);
  for (const kept of [null, "", "x.y", "0.0"]) assert.equal(visitBefore(kept, NOW), 0, "never here");
  assert.deepEqual([newSince(first, NOW), newSince(0, NOW)], [first, NOW - 1440 * MIN]);
});

// ---------- a server that can only show ----------

const LIVE = { generated_at: "2026-12-14T12:00:00+08:00", records: "read", window: { start: "2026-12-14T11:00:00+08:00", end: "2026-12-14T12:00:00+08:00" }, agencies: ["sia", "my-app"], seats: [{ id: 1, harness: "cursor", state: "busy", segments: [] }], older_runs: [], orders: [{ order: "#5", run: "a-0005", state: "running", ended: null }], desk: { asked: {}, alone: [], runs: [], notes: {}, whose: { "a-0005": "#5" } }, runs: [{ id: "a-0005", order: "#5", title: "Sort the list", agency: "my-app", category: "line", line: "default", seat: 1, state: "running", started: "2026-12-14T11:50:00+08:00", ended: null, stations: [{ station: "implement", start: "2026-12-14T11:50:00+08:00", end: null }] }] };

test("where the server takes nothing but reading, the state is made of the data file: the work is there, and nothing can be done", async () => {
  const asked = [], ask = stateFrom(async (url) => (asked.push(url), url === "/api/desk" ? new Response("", { status: 405 }) : Response.json(LIVE)));
  const s = await (await ask("/api/desk", { body: { visit: NOW - MIN } })).json();
  assert.deepEqual(s.issues.map((i) => [i.key, i.state, i.title, i.can]), [["#5", "working", "Sort the list", []]]);
  assert.deepEqual(s.projects.map((p) => [p.id, p.can, p.whole]), [["sia", [], null], ["my-app", [], null]]);
  assert.match(s.home.viewOnly, /open SIA on the computer that it runs on/);
  assert.equal(s.settings.lastVisit, NOW - MIN);
  await ask("/api/desk", { body: {} });
  assert.deepEqual(asked, ["/api/desk", "./data/live.json", "./data/live.json"], "it is not asked again for what it refuses");
});

test("while such a server has no data yet the page says so, and every other answer passes as it is", async () => {
  const none = stateFrom(async (url) => new Response("", { status: url === "/api/desk" ? 405 : 503 }));
  const res = await none("/api/desk", { body: {} });
  assert.deepEqual([res.ok, await res.json()], [false, { error: "SIA’s records are not there yet." }]);
  const own = stateFrom(async (url) => Response.json({ url }, { status: url === "/api/desk" ? 401 : 200 }));
  assert.deepEqual(await Promise.all(["/api/desk", "/api/chat"].map(async (url) => (await own(url, { body: {} })).json())), [{ url: "/api/desk" }, { url: "/api/chat" }]);
});

// ---------- the leader ----------

const card = (more = {}) => ({ id: "p-1", kind: "order", repo: "my-app", where: null, title: "Sort it", body: "By date", status: "open", ...more });
const reply = (more = {}) => ({ id: "m-2", role: "leader", text: "Here it is.", proposals: [], ...more });
const stream = (...events) => new Response(events.map((e) => JSON.stringify(e)).join("\n") + "\n");
function talk(answers, more = {}) {
  const sent = [], raws = [], timers = [];
  const it = createLeader({ ask: async (url, o = {}) => { sent.push([url, o.body]); const a = answers[url]; if (!a) throw new Error("no server"); return typeof a === "function" ? a() : a; }, later: (f) => timers.push(f), changed: () => raws.push(it?.state.raw), ...more });
  return { ...it, sent, raws, timers };
}

test("the leader's reply comes piece by piece, and its open drafts with it", async () => {
  const t = talk({ "/api/chat": stream({ type: "owner", message: {} }, { type: "delta", text: "Here " }, { type: "delta", text: "it is." }, { type: "done", message: reply({ proposals: [card()] }) }) });
  await t.write("Sort the list", "my-app");
  assert.deepEqual(t.sent, [["/api/chat", { text: "Sort the list", project: "my-app", whole: undefined }]]);
  assert.ok(t.raws.includes("Here it is."));
  assert.deepEqual([t.state.busy, t.state.said, t.state.cards.map((c) => c.id)], [false, { text: "Here it is.", error: null }, ["p-1"]]);
});

test("the person's words reach the leader as they are", () => {
  assert.ok(request("Sort it.\n  And fast!", "my-app").endsWith("\n\nSort it.\n  And fast!"));
  assert.match(request("x", "my-app"), /^This is for the project my-app\./);
  assert.doesNotMatch(request("x", ""), /project/);
});

test("what goes wrong in the talk is said: refused, no server, broken off, a draft that cannot be used", async () => {
  const says = async (answer) => { const t = talk({ "/api/chat": answer }); await t.write("x"); assert.equal(t.state.busy, false); return t.state.said.error; };
  assert.equal(await says(Response.json({ error: "SIA is still writing." }, { status: 409 })), "SIA is still writing.");
  assert.match(await says(null), /does not answer\. Nothing was sent/);
  assert.match(await says(stream({ type: "delta", text: "Here" })), /broke off/);
  assert.equal(await says(stream({ type: "done", message: reply({ proposals: [{ status: "invalid", reason: "no title" }] }) })), "SIA wrote a draft that cannot be used: no title.");
  assert.equal(await says(stream({ type: "done", message: reply({ text: "", error: "SIA did not finish" }) })), "SIA did not finish");
});

test("a page that was opened again finds the draft that was not sent, and waits for a reply that is still being written", async () => {
  const before = talk({ "/api/chat": Response.json({ leader: true, busy: false, partial: "", messages: [reply({ proposals: [card({ status: "filed" }), card({ id: "p-2" })] })] }) });
  await before.look();
  assert.deepEqual([before.state.can, before.state.earlier.id, before.state.cards], [true, "p-2", []]);

  let n = 0;
  const busy = talk({ "/api/chat": () => Response.json(n++ ? { leader: true, busy: false, partial: "", messages: [reply({ proposals: [card()] })] } : { leader: true, busy: true, partial: "Here", messages: [] }) });
  await busy.look();
  assert.deepEqual([busy.state.busy, busy.state.raw, busy.timers.length], [true, "Here", 1]);
  await busy.timers[0]();
  assert.deepEqual([busy.state.busy, busy.state.cards.length, busy.state.said.text], [false, 1, "Here it is."]);
});

test("a page that was closed while the leader wrote gets the reply, and what broke off is offered at the next look", async () => {
  const answers = { "/api/chat": () => Response.json({ leader: true, busy: false, partial: "", messages: [reply({ proposals: [card()] })] }) };
  const again = talk(answers, { busy: true });
  await again.look();
  assert.deepEqual([again.state.busy, again.state.cards.length, again.state.earlier], [false, 1, null]);

  let first = true;
  const broken = talk({ "/api/chat": () => (first ? ((first = false), stream({ type: "delta", text: "Here" })) : answers["/api/chat"]()) });
  await broken.write("x");
  await broken.look();
  assert.equal(broken.state.earlier.id, "p-1");
});

test("an earlier draft is still offered when the person asks the leader for something else", async () => {
  let said = Response.json({ leader: true, busy: false, partial: "", messages: [reply({ proposals: [card()] })] });
  const t = talk({ "/api/chat": () => said });
  await t.look();
  said = stream({ type: "done", message: reply({ proposals: [card({ id: "p-2" })] }) });
  await t.write("Something else");
  said = Response.json({ leader: true, busy: false, partial: "", messages: [reply({ proposals: [card({ id: "p-2" })] })] });
  await t.look();
  assert.deepEqual([t.state.earlier.id, t.state.cards.map((c) => c.id)], ["p-1", ["p-2"]]);
});

test("without the leader's program, or without an answer, it is not offered", async () => {
  const none = talk({ "/api/chat": Response.json({ leader: false, busy: false, partial: "", messages: [] }) });
  await none.look();
  assert.equal(none.state.can, false);
  const away = talk({});
  await away.look();
  assert.equal(away.state.can, false);
});

test("a draft that is filed or thrown away is gone, and what the server refuses is thrown in its words", async () => {
  const t = talk({ "/api/chat": stream({ type: "done", message: reply({ proposals: [card(), card({ id: "p-2" })] }) }), "/api/proposals/p-1/discard": Response.json({}), "/api/proposals/p-2/file": Response.json({ error: "This card was discarded." }, { status: 409 }) });
  await t.write("x");
  await t.discard("p-1");
  assert.deepEqual(t.state.cards.map((c) => c.id), ["p-2"]);
  await assert.rejects(t.file("p-2"), /This card was discarded\./);
});
