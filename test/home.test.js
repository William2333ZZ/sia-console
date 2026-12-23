import { test } from "node:test";
import assert from "node:assert/strict";
import { buildConsole } from "../src/model.js";
import { factoryNow, firstSteps } from "../src/home.js";
import { renderHomeNeeds, renderNow, renderSteps } from "../src/pages.js";
import { initialWaiting } from "../src/waiting.js";

const HOME = { dir: "/u/sia-home", local: false, serial: false, sia: "/u/sia/bin/sia --home /u/sia-home" };
const evil = `<img src=x onerror="alert(1)">`;
const AT = "2026-12-14T10:00:00+08:00";
const LIVE = { kind: "live", contact: "live", reason: "" };
const DATA = (over = {}) => ({ generated_at: AT, window: { start: "2026-12-14T09:00:00+08:00", end: AT }, agencies: ["sia"], run_stats: { total: 4 }, seats: [{ id: 1, harness: "claude-code", state: "idle", segments: [] }], ...over });
const vmOf = (over, { source = LIVE, clock = Date.parse(AT) } = {}) => buildConsole(DATA(over), { source, clock });
const seg = (end) => ({ run: "a-1", station: "check", start: "2026-12-14T09:10:00+08:00", end, title: "" });

test("working: how many Seats are busy, and what the first one does", () => {
  const now = factoryNow(vmOf({ seats: [{ id: 1, harness: "claude-code", state: "busy", current: { item: 61, title: "Dark theme", station: "check" }, segments: [] }, { id: 2, state: "idle", segments: [] }] }));
  assert.equal(now.tone, "on");
  assert.equal(now.text, "Working: 1 of 2 Seats busy");
  assert.match(now.why, /^Seat 1 .*· Check · #61 Dark theme$/);
});

test("idle: the reason comes from the records only, and a missing reason is said to be missing", () => {
  const seats = [{ id: 1, harness: "claude-code", state: "idle", segments: [seg("2026-12-14T09:42:00+08:00")] }];
  const plain = factoryNow(vmOf({ seats }));
  assert.deepEqual([plain.tone, plain.text], ["idle", "Idle for 18 min"]);
  assert.match(plain.why, /The records give no reason/);
  assert.equal(factoryNow(vmOf({ seats, paused: ["picking"] })).why, "Picking is paused, so SIA does not choose new work by itself.");
  assert.match(factoryNow(vmOf({ seats, paused: ["claude-code"] })).why, /^Claude Code is paused/);
  const full = factoryNow(vmOf({ seats, capacity: [{ harness: "claude-code", percent: 96, resets_at: "2026-12-14T17:00:00+08:00" }] }));
  assert.match(full.why, /Claude Code has used 96% of its plan \(resets Dec 14 17:00\)/);
  const reset = factoryNow(vmOf({ seats, capacity: [{ harness: "claude-code", percent: 96, resets_at: "2026-12-12T17:00:00+08:00" }] }));
  assert.match(reset.why, /The records give no reason/, "a plan that has been reset since is no reason");
  assert.equal(factoryNow(vmOf({ seats: [], run_stats: { total: 4 } })).text, "Idle: SIA has no Seats");
  assert.equal(factoryNow(vmOf({ run_stats: { total: 0 } })).why, "No Run has started yet.");
  assert.equal(factoryNow(vmOf({ seats, orders_open: 0 })).why, "No Order is open, so there is nothing to do. Place one and approve it.");
  const demo = [{ ...seats[0], harness: "fake-opencode" }];
  assert.equal(factoryNow(vmOf({ seats: demo, orders_open: 0 })).why, "No Order is open, so there is nothing to do.", "a new Order in the demo would not do what it asks");
  for (const orders_open of [2, null, "x"]) assert.match(factoryNow(vmOf({ seats, orders_open })).why, /The records give no reason/);
});

test("old and missing data are never told as the present", () => {
  const busy = { seats: [{ id: 1, state: "busy", segments: [] }] };
  const stale = factoryNow(vmOf(busy, { clock: Date.parse(AT) + 20 * 60000 }));
  assert.deepEqual([stale.tone, stale.text], ["off", "Last heard from 20 min ago"]);
  assert.match(stale.why, /1 of 1 Seat worked then/);
  assert.equal(factoryNow(buildConsole(null, { source: { kind: "none", contact: "absent", reason: "x" } })).text, "No factory connected yet");
});

test("a Run that waits needs a decision only until the panel says that all its answers are in", () => {
  const vm = vmOf({ seats: [{ id: 1, state: "waiting", segments: [] }], run_stats: { total: 2 }, runs: [{ id: "a-0001", state: "waiting", stations: [] }, { id: "a-0002", state: "waiting", stations: [] }] });
  const now = (...answered) => factoryNow(vm, { home: HOME, runs: [{ n: 7, id: "a-0007", why: "stopped" }, ...answered.map((id) => ({ id, why: "answered" }))] });
  assert.equal(now().text, "Waiting: 2 Runs need a decision");
  assert.equal(now("a-0001").text, "Waiting: 1 Run needs a decision");
  assert.deepEqual(now("a-0001", "a-0002"), { tone: "wait", text: "Answered: 2 Runs can go on", why: "All their answers are in. Needs you says how they go on." });
  assert.equal(factoryNow(vm).text, "Waiting: 2 Runs need a decision", "without the panel's list nobody knows of an answer");
});

const READY = { ...initialWaiting(), available: true, data: { setup: null, home: HOME, gh: true, inbox: { items: [], decided: [], handedUp: [], pastScreen: [] }, questions: null, runs: [], places: [] } };
const CHAT = { available: true, messages: [] };
const states = (steps) => steps.map((s) => `${s.id}:${s.state}`).join(" ");

test("first steps: each is done only when the server or the data shows it, and the first that is not done comes next", () => {
  const vm = vmOf({ run_stats: { total: 0 } });
  assert.equal(states(firstSteps({ vm, waiting: READY, chat: CHAT })), "open:done connect:done project:next order:todo approve:todo");
  const withProject = vmOf({ run_stats: { total: 0 }, agencies: ["sia", "my-app"] });
  assert.equal(states(firstSteps({ vm: withProject, waiting: READY, chat: CHAT })), "open:done connect:done project:done order:next approve:todo");
  const filed = { available: true, messages: [{ role: "leader", proposals: [{ kind: "order", status: "filed" }] }] };
  assert.equal(states(firstSteps({ vm: withProject, waiting: READY, chat: filed })), "open:done connect:done project:done order:done approve:next");
  const noted = { available: true, messages: [{ role: "leader", proposals: [{ kind: "note", status: "filed" }, { kind: "order", status: "open" }] }] };
  assert.match(states(firstSteps({ vm: withProject, waiting: READY, chat: noted })), /order:next/, "a note, or a card not filed, is not an Order");
});

test("first steps: what is missing is named; without the server the first step is to start it", () => {
  const vm = buildConsole(null, { source: { kind: "none", contact: "absent", reason: "HTTP 404" } });
  const connect = (waiting) => firstSteps({ vm, waiting, chat: CHAT }).find((s) => s.id === "connect");
  assert.match(connect({ ...READY, data: { ...READY.data, setup: { text: "Name your home:", command: "npm start -- --home ~/sia-home" }, inbox: null } }).text, /^Name your home:$/);
  assert.match(connect({ ...READY, data: { ...READY.data, inbox: { error: "no such program" } } }).text, /SIA did not answer: no such program/);
  assert.match(connect(READY).text, /not here yet \([^)]*HTTP 404\)/);
  const off = firstSteps({ vm, waiting: { ...initialWaiting(), available: false }, chat: { available: false, messages: [] } });
  assert.equal(states(off), "open:next connect:todo project:todo order:todo approve:todo");
  assert.equal(off[0].command, "npm start -- --home ~/sia-home");
});

test("first steps go away with the first Run, and are not shown while the state is not known", () => {
  assert.equal(firstSteps({ vm: vmOf({ run_stats: { total: 1 } }), waiting: READY, chat: CHAT }), null);
  assert.equal(firstSteps({ vm: vmOf({ run_stats: undefined, runs: [{ id: "a-1", stations: [] }] }), waiting: READY, chat: CHAT }), null);
  const vm = vmOf({ run_stats: { total: 0 } });
  assert.equal(firstSteps({ vm: null, waiting: READY, chat: CHAT }), null);
  assert.equal(firstSteps({ vm, waiting: initialWaiting(), chat: CHAT }), null);
  assert.equal(firstSteps({ vm, waiting: READY, chat: { available: null, messages: [] } }), null);
  assert.equal(renderSteps(null), "");
});

test("the steps say their state in words, never approve anything, and escape what came from the server", () => {
  const vm = vmOf({ run_stats: { total: 0 }, agencies: ["sia", evil] });
  const html = renderSteps(firstSteps({ vm, waiting: { ...READY, data: { ...READY.data, inbox: { error: evil } } }, chat: CHAT }));
  assert.ok(!html.includes("<img"));
  assert.equal(html.match(/&lt;img/g).length, 2);
  assert.match(html, /aria-current="step"[\s\S]*?Do this next/);
  assert.match(html, /The console never approves an Order; you do, in a terminal\./);
  assert.doesNotMatch(html, /<button|<form|<input/);
});

test("Home's list of what needs you: at most three rows, all links to the page with the controls", () => {
  const items = [1, 2, 3, 4].map((i) => ({ kind: "Question", from: `Run ${evil}`, text: `${evil} ${i}` }));
  const html = renderHomeNeeds({ state: "ok", count: 4, items, resumable: 2, problem: "" });
  assert.ok(!html.includes("<img"));
  assert.equal(html.match(/<li><a class="mini-item" href="#\/needs">/g).length, 3);
  assert.match(html, /See all 4/);
  assert.match(html, /2 Runs are stopped or ready to go on/);
  assert.doesNotMatch(html, /<button/);
  const none = { state: "ok", count: 0, items: [], resumable: 0, problem: "" };
  assert.match(renderHomeNeeds(none), /Nothing needs you right now/);
  assert.doesNotMatch(renderHomeNeeds({ ...none, problem: "The inbox could not be read: x" }), /Nothing needs you/);
  assert.match(renderHomeNeeds({ ...none, state: "setup" }), /cannot read what waits for you yet/);
  for (const state of ["loading", "offline"]) assert.equal(renderHomeNeeds({ ...none, state }), "");
});

test("the panel beside the chat: the four figures, and what the factory does in a line, escaped; Loading before the first data", () => {
  const none = { busy: null, inFlight: null, waiting: null, version: null };
  const first = renderNow(null, null, none);
  assert.match(first, /role="status">Loading…/);
  assert.equal(first.match(/<span class="sr">not known<\/span>/g).length, 4);
  const html = renderNow(vmOf({}), { tone: "on", text: evil, why: evil }, { ...none, busy: "1/2", waiting: "3" });
  assert.ok(!html.includes("<img"));
  assert.match(html, /<p class="now-say" role="status"><b>&lt;img[\s\S]*href="#\/factory"/);
  assert.match(html, /<dt>Seats busy<\/dt><dd>1\/2<\/dd>/);
  assert.match(html, /<div class="stat is-alert"><dt>Waiting on you<\/dt><dd>3<\/dd>/, "what waits on the person stands out");
  assert.doesNotMatch(renderNow(vmOf({}), null, { ...none, waiting: "0" }), /is-alert/);
  assert.match(renderNow(vmOf({}), { tone: "off", text: "Lost", why: "" }, none), /class="now-say is-off"/);
});
