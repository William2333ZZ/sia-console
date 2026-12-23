// "Not live right now", "could not be read" and "never existed" are three different things, and Home, the badge,
// the guide, the banners and the pages say which one it is.
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildConsole, resolveSource } from "../src/model.js";
import { factoryNow, figures, firstSteps } from "../src/home.js";
import { renderHomeNeeds, renderNav, renderNow, renderRuns } from "../src/pages.js";
import { renderConsole, renderNotices, renderWaiting } from "../src/render.js";
import { listRuns } from "../src/runs.js";
import { applyWaitingResult, initialWaiting, needsSummary } from "../src/waiting.js";

const HOME = { dir: "/u/sia-home", local: false, serial: false, sia: "/u/sia/bin/sia --home /u/sia-home" };
const AT = "2026-12-14T10:00:00+08:00";
const NOW = Date.parse(AT);
const DATA = (over = {}) => ({ generated_at: AT, window: { start: "2026-12-14T09:00:00+08:00", end: AT }, agencies: ["sia"], records: "read", run_stats: { total: 4 }, runs: [], seats: [{ id: 1, harness: "claude-code", state: "idle", segments: [] }], warnings: [], ...over });
const INBOX = (items = []) => ({ items, decided: [], handedUp: [], pastScreen: [] });
const READY = (over = {}) => ({ ...initialWaiting(), available: true, data: { setup: null, home: HOME, gh: true, inbox: INBOX(), questions: null, runs: [], runsError: null, places: [], ...over } });
const CHAT = { available: true, messages: [] };
const seen = (what, clock = NOW) => {
  const { data, source } = resolveSource({ live: null, liveError: "", liveParseError: "", last: null, ...what });
  return buildConsole(data, { source, clock });
};
const text = (html) => html.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ");
const NOTHING = { state: "ok", count: 0, items: [], resumable: 0, problem: "" };
/** What the menu says beside "Needs you". */
const menu = (needs) => /href="#\/needs"[\s\S]*?(?:<span class="nav-c">([^<]*)<\/span>)?<\/a>/.exec(renderNav({ page: "home" }, { needs, figs: figures(null, needs), vm: null }))[1] ?? "";
const steps = (vm, waiting = READY()) => firstSteps({ vm, waiting, chat: CHAT });
const SERVER_GONE = { ok: false, error: "The local server did not answer: Failed to fetch" };

// ---------- the factory ----------

test("a factory that was read once and then the server stops: the server is lost, the last data stays, and there is no guide", () => {
  const vm = seen({ liveError: "Failed to fetch", last: DATA() });
  assert.equal(vm.source.kind, "live", "the pages keep the factory's own data");
  assert.equal(vm.source.contact, "lost");
  assert.equal(vm.runsTotal, 4);
  const now = factoryNow(vm);
  assert.equal(now.tone, "off");
  assert.equal(now.text, "The console lost its local server");
  assert.match(now.why, /npm start/);
  assert.match(now.why, /read last, from Dec 14 10:00/);
  assert.equal(steps(vm), null);
  const { banner } = renderConsole(vm);
  assert.match(banner, /role="alert"[\s\S]*The local server does not answer[\s\S]*Dec 14 10:00/);
});

test("a factory that was read once and then its file turns malformed: the data is lost, not the server, and there is no guide", () => {
  for (const what of [{ liveParseError: "Unexpected end" }, { live: { seats: 1 } }, { liveError: "HTTP 404" }, { liveError: "HTTP 500" }]) {
    const vm = seen({ ...what, last: DATA({ run_stats: { total: 0 } }) });
    assert.equal(vm.source.contact, "lost", JSON.stringify(what));
    assert.equal(factoryNow(vm).text, "The console cannot read the factory's data");
    assert.match(factoryNow(vm).why, /live\.json/);
    assert.match(renderConsole(vm).banner, /cannot be read now[\s\S]*Dec 14 10:00/);
    assert.doesNotMatch(renderConsole(vm).banner, /live\.json/, "the bar on every page is in plain words");
    assert.equal(steps(vm), null, "not even when no Run had started: the present is not known");
  }
});

test("data that is there but was never readable is not a missing factory; only a missing file is", () => {
  for (const what of [{ liveParseError: "Unexpected end" }, { live: { seats: 1 } }, { liveError: "HTTP 500" }]) {
    const vm = seen(what);
    assert.equal(vm.source.contact, "unread", JSON.stringify(what));
    assert.equal(factoryNow(vm).text, "The factory's data cannot be read");
    assert.match(factoryNow(vm).why, /There is no data to show/);
    assert.equal(steps(vm), null);
  }
  const down = seen({ liveError: "Failed to fetch" });
  assert.equal(factoryNow(down).text, "The local server does not answer");
  assert.equal(steps(down), null);
  const absent = seen({ liveError: "HTTP 404" });
  assert.equal(absent.source.contact, "absent");
  assert.equal(factoryNow(absent).text, "No factory connected yet");
  assert.equal(steps(absent).length, 5);
});

test("readable data again ends the loss", () => {
  const vm = seen({ live: DATA(), last: DATA({ run_stats: { total: 1 } }) });
  assert.deepEqual([vm.source.contact, vm.runsTotal], ["live", 4]);
  assert.equal(factoryNow(vm).text, "Idle");
});

test("lost data keeps no claim about the present in the numbers' plan readings: a reset that passed since makes them old", () => {
  const last = DATA({ capacity: [{ harness: "claude-code", percent: 85, resets_at: "2026-12-14T10:30:00+08:00" }] });
  assert.equal(seen({ live: last }).capacities[0].old, false);
  assert.equal(seen({ liveError: "Failed to fetch", last }, NOW + 3600e3).capacities[0].old, true);
});

// ---------- SIA's records ----------

test("records that cannot be read: what SIA does and how many Runs there were are unknown, and every page says why", () => {
  for (const over of [{ records: "unreadable", run_stats: { total: null } }, { records: undefined, run_stats: { total: 0 } }]) {
    const vm = seen({ live: DATA({ ...over, warnings: ["Cannot read events.jsonl"] }) });
    assert.equal(vm.runsTotal, null);
    const now = factoryNow(vm);
    assert.equal(now.text, "What SIA is doing is unknown");
    assert.doesNotMatch(now.why, /No Run has started/);
    assert.equal(steps(vm), null);
    for (const page of ["home", "factory", "runs", "needs", "results", "lines"]) assert.match(renderNotices(vm.notices, page), /records could not be read[\s\S]*<details[\s\S]*Cannot read events\.jsonl/, page);
    const list = renderRuns(vm, listRuns(vm.runs));
    assert.doesNotMatch(list, /No Runs here yet/);
    assert.match(list, /Runs are unknown/);
    assert.match(text(renderNow(vm, now, figures(vm, NOTHING))), /Seats busy — not known Runs in flight — not known/, "busy Seats come from the records too");
  }
});

test("an idle Factory says only what is known: no hour without work when the records are unread, no next Run while something holds it back", () => {
  const standing = (what, clock) => text(renderConsole(seen(what, clock))["factory-state"]);
  const promise = /next Run shows up/;
  assert.match(standing({ live: DATA() }), /no work in the last hour[\s\S]*The next Run shows up here by itself/);
  const unread = renderConsole(seen({ live: DATA({ records: "unreadable", run_stats: { total: null }, warnings: ["Cannot read events.jsonl"] }) }));
  assert.match(text(unread["factory-state"]), /What SIA is doing is unknown[\s\S]*Its records could not be read/);
  assert.match(unread.timeline, /<em>Unknown<\/em>/);
  assert.match(unread.seats, /<span>Unknown<\/span>/);
  for (const block of [unread["factory-state"], unread.timeline, unread.seats]) assert.doesNotMatch(block, /no work in|Idle|next Run shows up/);
  const picking = standing({ live: DATA({ paused: ["picking"] }) });
  assert.match(picking, /no work in the last hour[\s\S]*Picking is paused, so SIA does not choose new work by itself\./);
  assert.doesNotMatch(picking, promise);
  const harness = standing({ live: DATA({ paused: ["picking", "claude-code"] }) });
  assert.match(harness, /Picking is paused[\s\S]*Claude Code is paused, so it takes no new work\./);
  assert.doesNotMatch(harness, promise);
  assert.doesNotMatch(standing({ liveError: "Failed to fetch", last: DATA() }), promise, "the page hears nothing any more");
  assert.doesNotMatch(standing({ live: DATA() }, NOW + 3600e3), promise, "the data is an hour old");
});

test("before the first Run the list says so, and data from an older exporter still says what it covers", () => {
  const none = seen({ live: DATA({ run_stats: { total: 0 }, older_runs: [] }) });
  assert.match(renderRuns(none, listRuns(none.runs)), /No Runs here yet[\s\S]*SIA has started no Run yet\./);
  const older = seen({ live: DATA() });
  assert.match(renderRuns(older, listRuns(older.runs)), /Runs seen in the last 1 h\. SIA has started 4 in all\./);
});

test("a new home without records is not a broken one: SIA answers, so the guide goes on to the first project", () => {
  const vm = seen({ live: DATA({ records: "none", run_stats: { total: null }, warnings: ["There is no events.jsonl yet"] }) });
  assert.equal(factoryNow(vm).text, "SIA has no records yet");
  assert.deepEqual(steps(vm).map((s) => s.state).slice(0, 3), ["done", "done", "next"]);
});

test("an unknown Run count is not zero: no guide beside a busy Seat, and Home does not say that no Run has started", () => {
  const busy = seen({ live: DATA({ run_stats: undefined, runs: undefined, seats: [{ id: 1, state: "busy", segments: [] }] }) });
  assert.equal(busy.runsTotal, null);
  assert.equal(steps(busy), null);
  const idle = seen({ live: DATA({ run_stats: undefined, runs: undefined }) });
  assert.doesNotMatch(factoryNow(idle).why, /No Run has started/);
  assert.equal(steps(idle), null);
  assert.equal(steps(seen({ live: DATA({ run_stats: { total: 0 } }) })).length, 5, "a count that says zero is a first use");
});

test("settings that could not be read: the Seats are unknown, not none", () => {
  const vm = seen({ live: DATA({ seats: [], warnings: ["config.json is not valid JSON"] }) });
  assert.equal(factoryNow(vm).text, "SIA's Seats are unknown");
  assert.equal(factoryNow(seen({ live: DATA({ seats: [] }) })).text, "Idle: SIA has no Seats");
});

test("a Seat whose Run waits for a decision is not called idle", () => {
  const wait = { run: "a-1", station: "wait", start: "2026-12-14T09:30:00+08:00", end: AT, live: true };
  const html = renderConsole(seen({ live: DATA({ seats: [{ id: 1, state: "waiting", segments: [wait] }] }) }));
  assert.match(html.timeline, /class="frow is-waiting"[\s\S]*<em>Waiting<\/em>/);
  assert.match(html.seats, /<span>Waiting<\/span>[\s\S]*<p class="seat-title">Waiting for a decision<\/p>/);
  for (const block of [html["factory-state"], html.timeline, html.seats]) assert.doesNotMatch(block, /Idle/);
});

test("the connect step does not say that old records are read now", () => {
  const vm = seen({ live: DATA({ run_stats: { total: 0 } }) }, NOW + 20 * 60000);
  const connect = steps(vm).find((s) => s.id === "connect");
  assert.equal(connect.state, "next");
  assert.match(connect.text, /20 min old/);
});

// ---------- notices ----------

test("a problem is told in plain words, only where it matters, with the raw text behind a disclosure", () => {
  const zero = { run: "a-1", station: "check", start: AT, end: AT };
  const vm = seen({ live: DATA({ seats: [{ id: 1, state: "idle", segments: [zero, zero] }], warnings: ["Cannot read plan.json", "inbox.json: skipped 2 unreadable items", "Cannot read Line package /x/console.json"] }) });
  const on = (page) => renderNotices(vm.notices, page);
  assert.match(on("factory"), /2 blocks of work are missing from the timeline/);
  const [plain, raw] = on("factory").split("<details");
  assert.doesNotMatch(plain, /segments\[/);
  assert.match(raw, /seats\[0\]\.segments\[1\]: end is not after start, dropped/);
  assert.doesNotMatch(on("factory"), /plan usage/i);
  assert.match(on("lines"), /plan usage/i, "the plan readings are on the Lines page");
  assert.match(on("results"), /Decisions/);
  assert.match(on("lines"), /Line/);
  for (const page of ["home", "runs", "needs"]) assert.equal(on(page), "", page);
  assert.doesNotMatch(renderConsole(vm).banner, /segments\[/);
});

test("lost lines of the records and a problem the page does not know show on every page, escaped", () => {
  const evil = "<img src=x onerror=alert(1)>";
  const vm = seen({ live: DATA({ warnings: ["events.jsonl: skipped 3 unreadable lines", evil, 7, null] }) });
  for (const page of ["home", "needs"]) {
    const html = renderNotices(vm.notices, page);
    assert.match(html, /records could not be read/);
    assert.match(html, /&lt;img/);
    assert.ok(!html.includes("<img"));
  }
  assert.equal(renderNotices(seen({ live: DATA() }).notices, "home"), "");
  assert.deepEqual(seen({ live: DATA({ warnings: "x" }) }).notices, []);
});

// ---------- what needs you ----------

test("the server stops after a good list: what needs you is unknown, not nothing, on Home, the badge and the panel", () => {
  for (const [data, count] of [[{ questions: { repo: "o/g", list: [] } }, 0], [{ inbox: INBOX([{ n: 1, kind: "question", about: "", text: "Which?" }]) }, 1]]) {
    const st = applyWaitingResult(READY(data), { action: "list" }, SERVER_GONE);
    const needs = needsSummary(st);
    assert.equal(needs.state, "lost");
    const home = renderHomeNeeds(needs);
    assert.doesNotMatch(home, /Nothing needs you/);
    assert.match(home, /unknown[\s\S]*did not answer/);
    if (count) assert.match(home, /1 thing waited/);
    assert.equal(menu(needs), "unknown");
    const panel = renderWaiting(st);
    assert.match(panel, /did not answer/);
    assert.doesNotMatch(panel, /Nothing is waiting on you|No Run is stopped or waiting|No open question issues|\d<\/span> open/);
    assert.match(panel, /Stop and resume[\s\S]*Not known until the server answers/);
  }
  const back = applyWaitingResult(applyWaitingResult(READY(), { action: "list" }, SERVER_GONE), { action: "list" }, { ok: true, data: READY().data });
  assert.equal(needsSummary(back).state, "ok");
  assert.match(renderHomeNeeds(needsSummary(back)), /Nothing needs you right now/);
});

test("the data file cannot be reached because the server is gone: the list is unknown before its own next poll fails", () => {
  assert.equal(needsSummary(READY(), true).state, "lost");
  assert.equal(needsSummary({ ...initialWaiting(), available: false }, true).state, "offline", "there never was a server for the list");
});

test("Runs that could not be read are a problem: nothing says that nothing needs you", () => {
  const needs = needsSummary(READY({ runsError: "live.json does not exist" }));
  assert.match(needs.problem, /live\.json does not exist/);
  assert.doesNotMatch(renderHomeNeeds(needs), /Nothing needs you/);
  assert.equal(menu(needs), "unknown");
});

test("a count beside a part that could not be read is at least that many", () => {
  const needs = needsSummary(READY({ inbox: INBOX([{ n: 1, kind: "question", about: "", text: "Q" }]), questions: { repo: "o/g", error: "HTTP 502" } }));
  assert.equal(menu(needs), "1+ open");
});
