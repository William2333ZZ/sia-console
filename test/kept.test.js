// What the browser keeps, and the page on a server that can only show: what the window needs besides the store.
import { test } from "node:test";
import assert from "node:assert/strict";
import { cookieIn, cookieOf, hasUnsent, keepUnsent, leave, leftIn, newSince, tellIn, themeIn, unsentIn, visitBefore } from "../src/kept.js";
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
  assert.deepEqual(["granted", "default", "denied", undefined].map((lets) => tellIn("", lets)), ["open", "open", "barred", null], "nobody said yet whether they want it");
  assert.deepEqual(["granted", "default", "denied", undefined].map((lets) => tellIn("sia-tell=off", lets)), ["off", "off", "barred", null]);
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

test("what closed tabs left is there for the next one, once, and each home has its own", () => {
  const box = Object.create({ getItem(k) { return this[k] ?? null; }, setItem(k, v) { this[k] = v; }, removeItem(k) { delete this[k]; } }), storage = () => box, [a, b, c] = ["a", "b", "c"].map((id) => ({ id, text: `Wish ${id}` })), ids = (home) => leftIn(storage, home).map((x) => x.id).sort();
  box.setItem("sia-key", "k");
  leave(storage, "one", [a, b]);
  leave(storage, "one", [{ ...b, reply: "Monday" }]);
  leave(storage, "two", [c]);
  assert.deepEqual([ids(null), ids("one"), ids("one"), ids("two"), Object.keys(box)], [[], ["a", "b"], [], ["c"], ["sia-key"]]);
  for (const other of ["{", "null", "7", "[]", `{"id":1,"text":"x"}`]) { leave(storage, "one", [a]); box[Object.keys(box).at(-1)] = other; leave(storage, "one", [b]); assert.deepEqual(ids("one"), ["b"], other); }
  const broken = () => { throw new Error("no storage here"); };
  leave(broken, "one", [a]);
  assert.deepEqual(leftIn(broken, "one"), []);
});

test("a draft of SIA's that an older page kept is still there, as the talk that it came of", () => {
  const asks = [{ id: "a", text: "Sort it now", asked: "Sort it", card: { id: "p-1", title: "Sort by date", body: "All of it", was: {} }, project: "my-app" }], { asks: [a] } = unsentIn(() => ({ getItem: () => JSON.stringify({ asks }) }), null);
  assert.deepEqual(a, { id: "a", text: "Sort it now", project: "my-app", talk: [{ text: "Sort it" }, { title: "Sort by date", body: "All of it" }] });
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
  assert.deepEqual(await Promise.all(["/api/desk", "/api/changes"].map(async (url) => (await own(url, { body: {} })).json())), [{ url: "/api/desk" }, { url: "/api/changes" }]);
});
