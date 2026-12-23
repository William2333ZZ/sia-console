import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildConsole, STATION_LABELS, DECISION_LABELS } from "../src/model.js";
import { renderConsole, clashRange, renderRow, renderSeats, renderTimeline, renderStanding, renderFilters, renderDecisions, renderFeed, renderResultsFigures, renderLinesSide, renderBanner, renderClock, esc } from "../src/render.js";
import { renderHomeDir, renderLatest, renderNow } from "../src/pages.js";
import { factoryNow, figures } from "../src/home.js";
import { needsSummary, initialWaiting } from "../src/waiting.js";

const read = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), "utf8"));
const live = read("../design/live-example.json");
const WIN = { start: "2026-12-10T10:00:00+08:00", end: "2026-12-10T12:00:00+08:00" };
const evil = `<img src=x onerror="alert(1)">&'`;
const text = (html) => html.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ");
const rows = (html) => [...html.matchAll(/data-seat="(\d+)"/g)].map((m) => Number(m[1]));
const bars = (html) => [...html.matchAll(/<li><a class="fbar [\s\S]*?<\/a><\/li>/g)].map((m) => m[0]);
const CJK = /[⺀-〿㐀-鿿＀-￯]/;

test("esc escapes the five characters; nothing gives an empty string", () => {
  assert.equal(esc(`<a href="x">&'</a>`), "&lt;a href=&quot;x&quot;&gt;&amp;&#39;&lt;/a&gt;");
  assert.equal(esc(null), "");
  assert.equal(esc(undefined), "");
});

test("no data at all: every block still draws, and the strip above the page gives the reason, escaped", () => {
  const html = renderConsole(buildConsole(null, { source: { kind: "none", reason: evil } }));
  assert.match(html.banner, /No data to show/);
  assert.ok(!html.banner.includes("<img"));
  assert.match(html.banner, /&lt;img/);
  assert.match(html.clock, /no data/);
  assert.equal(html.timeline, "");
});

test("real data: a row for each of the 8 Seats in order, a bar for each segment, and a card for each Seat", () => {
  const vm = buildConsole(live);
  const html = renderConsole(vm);
  assert.deepEqual(rows(html.timeline), [1, 2, 3, 4, 5, 6, 7, 8]);
  const segCount = vm.seats.reduce((n, s) => n + s.segments.length, 0);
  assert.equal(bars(html.timeline).length, segCount);
  assert.ok(segCount > 50);
  assert.deepEqual([...html.seats.matchAll(/class="seat-no">Seat (\d)</g)].map((m) => Number(m[1])), [1, 2, 3, 4, 5, 6, 7, 8]);
});

test("a filter narrows the rows and the cards, and says how many of the Seats are shown", () => {
  const vm = buildConsole(live, { selection: { harness: ["codex"] } });
  const html = renderConsole(vm);
  assert.deepEqual(rows(html.timeline), [7, 8]);
  assert.match(html.filters, /aria-pressed="true"[^>]*data-group="harness" data-value="codex"/);
  assert.match(html.filters, /Showing 2 of 8 Seats/);
  assert.match(html.seats, /2 of 8/);
});

test("filters: every group with a choice has its name; one option is no choice; Clear is there only with a selection", () => {
  const vm = buildConsole(live);
  const html = renderFilters(vm);
  for (const g of vm.filters) assert.equal(html.includes(`<span class="chips-label">${g.label}</span>`), g.options.length > 1, g.label);
  assert.ok(vm.filters.some((g) => g.options.length > 1) && vm.filters.some((g) => g.options.length === 1), "the example has both kinds");
  assert.doesNotMatch(html, /data-clear/);
  assert.equal(renderFilters(buildConsole({})), "");
  const one = buildConsole({ window: WIN, seats: [{ id: 1, machine: "m1" }] }, { selection: { machine: ["m1"] } });
  assert.match(renderFilters(one), /aria-pressed="true"[^>]*data-group="machine"/, "a selected option can always be taken back");
  assert.match(renderFilters(one), /data-clear="1"/);
});

test("what the data says is only for reading: no button, form or link among decisions, and no button in the other blocks", () => {
  const vm = buildConsole(live);
  const html = renderDecisions(vm);
  assert.doesNotMatch(html, /<(button|a|input|form|select|textarea)\b/i);
  const all = renderConsole(vm);
  assert.doesNotMatch(Object.values(all).join(""), /Waiting on you|waiting for you/i);
  const at = (kind) => html.search(new RegExp(`<span aria-hidden="true">.</span><span>${DECISION_LABELS[kind]}</span>`));
  assert.ok(at("thinking") > 0, "a mark and the word");
  assert.ok(at("thinking") < at("approved"));
  assert.match(html, /Made by the decision Agent/);
  for (const k of Object.keys(all).filter((k) => !["filters", "range"].includes(k))) assert.doesNotMatch(all[k], /<button/, k);
});

test("HTML in a title, a reason, a model, a last line or a name does nothing", () => {
  const data = {
    window: WIN, generated_at: WIN.end, version: { current: evil },
    seats: [{ id: evil, name: evil, harness: evil, machine: evil, agency: evil, models: { implementer: evil }, state: "busy",
      current: { run: evil, item: 1, title: evil, station: evil, model: evil, last_line: evil },
      segments: [{ run: evil, item: 1, title: evil, agency: evil, category: evil, station: evil, start: WIN.start, end: WIN.end, live: true }] }, { id: 2, harness: "x" }],
    runs: [{ id: evil, item: 1, title: evil, seat: evil, state: evil, started: WIN.start, stations: [] }],
    decisions: [{ at: WIN.start, kind: evil, subject: evil, reason: evil, by: evil }],
    feed: [{ at: WIN.start, seat: evil, kind: evil, text: evil }],
    releases: [{ version: evil, at: WIN.start, summary: evil }],
    deliverables: [{ at: WIN.start, kind: evil, agency: evil, summary: evil, run: evil, seat: evil }],
    paused: [evil],
    capacity: [{ harness: evil, percent: 10 }],
  };
  for (const source of [{ kind: "none", reason: evil }, { kind: "live", contact: "live", reason: "" }]) {
    const vm = buildConsole(data, { source });
    const html = Object.values(renderConsole(vm)).join("") + renderLatest(vm) + renderNow(vm, { tone: "on", text: evil, why: evil }, figures(vm, needsSummary(initialWaiting()))) + renderHomeDir({ dir: evil });
    assert.doesNotMatch(html, /<img/);
    assert.doesNotMatch(html, /onerror="/);
    assert.ok(html.includes("&lt;img src=x onerror=&quot;alert(1)&quot;&gt;"));
  }
});

test("a Station, program or decision that the console does not know is shown by its own word", () => {
  const vm = buildConsole({
    window: WIN, generated_at: WIN.end,
    seats: [{ id: 1, harness: "opencode", segments: [{ run: "r", station: "teleport", start: WIN.start, end: WIN.end }] }],
    decisions: [{ at: WIN.start, kind: "vetoed", subject: "s" }],
  });
  const html = renderConsole(vm);
  assert.match(html.timeline, /<b>teleport<\/b>/);
  assert.match(html.timeline, /class="fbar st-unknown/);
  assert.match(html.timeline, /<\/i>teleport<\/li>/, "the legend names it too");
  assert.match(html.seats, /OpenCode/);
  assert.match(html.decisions, /class="stamp is-raw"[\s\S]*vetoed/);
});

test("every bar is a link to its Run, with a tooltip and the same words for a screen reader; the live one is marked", () => {
  const vm = buildConsole({
    window: WIN, generated_at: WIN.end,
    seats: [{ id: 1, state: "busy", current: { item: 3, title: "T", station: "implement", last_line: "ll" }, segments: [
      { run: "a-0003", item: 3, title: "窄的", station: "check", start: "2026-12-10T10:00:00+08:00", end: "2026-12-10T10:01:00+08:00" },
      { run: "a-0003", item: 3, title: "进行中", station: "implement", start: "2026-12-10T10:01:00+08:00", end: "2026-12-10T12:00:00+08:00", live: true },
    ] }],
  });
  const [narrow, live_] = bars(renderTimeline(vm));
  assert.match(live_, /class="fbar st-implement is-live"/);
  assert.match(live_, /live now/);
  assert.match(narrow, /href="#\/runs\/a-0003"/);
  assert.match(narrow, /aria-label="Check · #3, 窄的, 10:00–10:01 \(1 min\)"/);
  const tip = narrow.match(/<span class="ftip" role="tooltip">([\s\S]*)<\/span><\/a>/)[1];
  for (const said of ["Check · #3", "窄的", "10:00–10:01 (1 min)", "a-0003"]) assert.ok(tip.includes(said), said);
  assert.match(renderSeats(vm), /<p class="seat-last">ll<\/p>/);
});

test("a Seat without work says so in one line: how long, and since when", () => {
  const vm = buildConsole({ window: WIN, generated_at: WIN.end, seats: [
    { id: 1, state: "idle", segments: [{ run: "r", station: "review", start: WIN.start, end: "2026-12-10T11:00:00+08:00" }] },
    { id: 2, state: "idle", segments: [] },
  ] });
  const html = renderSeats(vm);
  assert.match(html, /<p class="seat-meta">Idle 1 h \(since 11:00\)<\/p>/);
  assert.match(html, /<p class="seat-meta">Idle · no work in the last 2 h<\/p>/);
  assert.doesNotMatch(html, /Idle · Idle|no work in this window/);
  const hour = buildConsole({ window: { start: "2026-12-10T11:00:00+08:00", end: "2026-12-10T12:00:00+08:00" }, seats: [{ id: 1, state: "idle" }] });
  assert.match(renderSeats(hour), /Idle · no work in the last hour/);
  const part = buildConsole({ window: WIN, generated_at: WIN.end, seats: [{ id: 1, state: "idle" }] }, { range: 30 });
  assert.match(renderSeats(part), /no work in the last 2 h/, "a shorter view of the timeline does not shorten what is known");
});

test("an idle Seat leads to its last Run; a busy one to the Run it works on, with the Order, the time so far and the model", () => {
  const run = (id, seat, state, started, over = {}) => ({ id, item: 4, title: `Work ${id}`, seat, state, started: `2026-12-10T${started}:00+08:00`, ended: state === "running" ? null : "2026-12-10T11:00:00+08:00", stations: [], ...over });
  const vm = buildConsole({ window: WIN, generated_at: WIN.end, runs: [run("a-1", 1, "succeeded", "10:00"), run("a-2", 1, "failed", "10:30"), run("a-3", 2, "running", "11:45")], seats: [
    { id: 1, state: "idle" }, { id: 2, harness: "claude-code", agency: "ag", state: "busy", current: { run: "a-3", item: 4, title: "T", station: "implement", model: "opus-x" } }, { id: 3, state: "waiting" }, { id: 4, state: "idle" },
  ] });
  const cards = renderSeats(vm).match(/<li class="seat [\s\S]*?<\/li>/g);
  assert.match(cards[0], /href="#\/runs\/a-2">Last Run/);
  assert.match(cards[1], /href="#\/runs\/a-3">Run/);
  assert.match(text(cards[1]), /Implement T Order 4 · 15 min · opus-x Claude Code · ag/);
  assert.match(cards[2], /class="seat is-waiting"[\s\S]*Waiting for a decision/);
  assert.doesNotMatch(cards[2], /Idle/);
  assert.doesNotMatch(cards[3], /<a /, "no Run on record, so nothing to open");
});

test("the names: Seat, Line, Station, Run; the interface has no Chinese of its own and shows Chinese data as it is", () => {
  for (const data of [live, read("./fixtures/factory.json")]) {
    const all = Object.values(renderConsole(buildConsole(data))).join("");
    assert.match(all, /<b>Seat 1<\/b>/);
    assert.match(all, /Claude Code/);
    assert.doesNotMatch(all, /Line timeline|Lines? busy/i);
  }
  const en = Object.values(renderConsole(buildConsole({
    window: WIN, generated_at: WIN.end, version: { current: 9, today: 2 }, run_stats: { total: 30 }, paused: ["picking"], agencies: ["sia", "console"],
    capacity: [{ harness: "claude-code", percent: 40, window_days: 7, resets_at: "2026-12-12T22:00+08:00" }, { harness: "codex", tokens_today: 10, tokens_limit: 100 }],
    seats: [
      { id: 1, harness: "claude-code", machine: "m1", agency: "sia", state: "busy", current: { item: 3, title: "T", station: "implement", last_line: "ll" },
        segments: [{ run: "a-0001", item: 3, title: "T", agency: "sia", station: "implement", start: WIN.start, end: WIN.end, live: true }] },
      { id: 2, harness: "codex", machine: "m2", agency: "console", state: "idle", segments: [{ run: "a-0002", item: 4, title: "U", station: "review", start: WIN.start, end: "2026-12-10T11:00:00+08:00" }] },
    ],
    decisions: [{ at: WIN.start, kind: "approved", subject: "s", reason: "r", waited_seconds: 12 }, { at: WIN.end, kind: "thinking", subject: "t" }],
    feed: [{ at: WIN.start, seat: 1, kind: "end", text: "done" }],
    releases: [{ version: 9, at: WIN.start, seat: 1, summary: "x" }],
    deliverables: [{ at: WIN.start, agency: "sia", kind: "version", number: 9, summary: "x", run: "a-0001", seat: 1 }, { at: WIN.start, agency: "console", kind: "pr", number: 2, summary: "y", run: "a-0002", seat: 2 }],
  }))).join("");
  assert.doesNotMatch(en, CJK);
  const shell = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  assert.match(shell, /aria-label="Timeline"/);
  assert.match(shell, /aria-label="Lines"/);
  assert.doesNotMatch(shell, /Line timeline/);
  const feed = renderFeed(buildConsole({ window: WIN, seats: [{ id: 3, harness: "codex" }], feed: [{ at: WIN.start, seat: 3, kind: "end", text: "席位 3 做完 <b>" }] }));
  assert.match(feed, />Seat 3<\/span><span>Done · 席位 3 做完 &lt;b&gt;</);
  assert.match(renderConsole(buildConsole({ window: WIN, seats: [{ id: 1 }], decisions: [{ at: WIN.start, kind: "approved", subject: "席位 1", reason: "席位原因" }] })).decisions, /席位原因/);
});

test("a filter's value is kept as the data has it, so it can be clicked back", () => {
  assert.equal(esc("席位<&>"), "席位&lt;&amp;&gt;");
  const vm = buildConsole({ window: WIN, seats: [{ id: 1, machine: "席位机", name: "席位 1" }, { id: 2, machine: "m2" }] });
  assert.match(renderFilters(vm), /data-value="席位机"/);
  assert.match(renderRow(vm.seats[0]), /<b>Seat 1<\/b>/);
});

test("a finished Run's bars stand back, except while the same Run is still at work on that Seat", () => {
  const seg = (run, station, from, to, live = false) => ({ run, station, start: `2026-12-10T${from}:00+08:00`, end: `2026-12-10T${to}:00+08:00`, live });
  const pastOf = (html) => [...html.matchAll(/<a class="fbar ([^"]*)"[^>]*data-run="([^"]*)"/g)].map((m) => [m[2], / is-past/.test(m[1])]);
  const html = renderTimeline(buildConsole({ window: WIN, generated_at: WIN.end, seats: [
    { id: 1, state: "busy", segments: [seg("a-1", "implement", "10:00", "10:30"), seg("a-2", "implement", "10:40", "11:30"), seg("a-2", "review", "11:30", "12:00", true)] },
    { id: 2, segments: [seg("a-3", "implement", "10:00", "11:00")] },
  ] }));
  assert.deepEqual(pastOf(html), [["a-1", true], ["a-2", false], ["a-2", false], ["a-3", true]]);
  // Just resumed: the Seat's current Run has no open step yet, and is still the one at work
  const resumed = renderTimeline(buildConsole({ window: WIN, generated_at: WIN.end, seats: [{ id: 1, state: "busy", current: { run: "a-2", item: 2, title: "T" }, segments: [seg("a-1", "implement", "10:00", "10:30"), seg("a-2", "implement", "10:40", "11:30")] }] }));
  assert.deepEqual(pastOf(resumed), [["a-1", true], ["a-2", false]]);
});

test("an idle factory is calm: the sentence about it stands once above the timeline, and nothing is explained that is not there", () => {
  const seats = [1, 2, 3].map((id) => ({ id, harness: "claude-code", machine: "m1", agency: "sia", state: "idle", segments: [] }));
  const at = (list) => buildConsole({ window: { start: "2026-12-10T11:00:00+08:00", end: WIN.end }, generated_at: WIN.end, seats: list });
  const said = renderStanding(at(seats));
  assert.equal(said.match(/Idle · no work in the last hour/g).length, 1);
  assert.match(said, /The next Run shows up here by itself\./);
  const html = renderTimeline(at(seats));
  assert.doesNotMatch(html, /class="legend"/, "nothing on the timeline to explain");
  assert.equal(html.match(/class="frow is-idle"/g).length, 3);
  assert.match(html, /title="Seat 1 · Claude Code · m1 · sia"/, "the machine is in the hover");
  const mixed = at([...seats, { id: 4, state: "busy", machine: "m2", segments: [{ run: "r", station: "check", start: "2026-12-10T11:30:00+08:00", end: WIN.end, live: true }] }]);
  assert.equal(renderStanding(mixed), "", "next to a busy Seat there is no such sentence");
  assert.equal(renderSeats(mixed).match(/no work in the last hour/g).length, 3, "each idle Seat says it for itself");
});

test("a row names its Seat and its state; the models and the machine are in the hover only", () => {
  const vm = buildConsole({ window: WIN, generated_at: WIN.end, seats: [{ id: 1, name: "产线 1", state: "busy", harness: "claude-code", machine: "m1", agency: "ag", models: { implementer: "opus-x", reviewer: "sonnet-y" }, current: { item: 3, title: "T", station: "implement", last_line: "ll" }, segments: [] }] });
  const label = renderRow(vm.seats[0]).match(/<p class="frow-label"[^>]*>[\s\S]*?<\/p>/)[0];
  assert.equal(text(label).trim(), "Seat 1 Busy");
  assert.match(label, /title="Seat 1 · Claude Code · m1 · ag\nimplementer: opus-x\nreviewer: sonnet-y"/);
  const waiting = buildConsole({ window: WIN, generated_at: WIN.end, seats: [{ id: 1, state: "waiting", segments: [] }] });
  assert.match(renderRow(waiting.seats[0]), /class="frow is-waiting"[\s\S]*<em>Waiting<\/em>/);
});

test("the legend: each Station on the timeline once, in the order of the way through, and what live looks like only while something is", () => {
  const seg = (station, from, to, live = false) => ({ run: "r", station, start: `2026-12-10T${from}:00+08:00`, end: `2026-12-10T${to}:00+08:00`, live });
  const at = (segments) => renderTimeline(buildConsole({ window: WIN, generated_at: WIN.end, seats: [{ id: 1, state: "busy", segments }] })).match(/<ul class="legend">[\s\S]*?<\/ul>/)[0];
  const names = (html) => [...html.matchAll(/<i class="sw ([^"]+)" aria-hidden="true"><\/i>([^<]+)</g)].map((m) => [m[1], m[2]]);
  const done = [seg("review", "10:00", "10:20"), seg("check", "10:30", "11:00"), seg("review", "11:00", "11:10"), seg("implement", "11:10", "11:30")];
  const three = ["implement", "review", "check"].map((k) => [`st-${k}`, STATION_LABELS[k]]);
  assert.deepEqual(names(at(done)), three);
  assert.deepEqual(names(at([...done, seg("implement", "11:30", "12:00", true)])), [...three, ["st-implement is-live", "Live now"]]);
});

test("the Now line is one line over all rows, with its word on the axis; outside the window there is none", () => {
  const vm = buildConsole({ window: WIN, generated_at: "2026-12-10T11:30:00+08:00", seats: [{ id: 1 }, { id: 2 }] });
  const html = renderTimeline(vm);
  assert.equal([...html.matchAll(/<i class="is-now" style="left:75%">/g)].length, 1);
  assert.match(html, /<span class="ftick is-now" style="left:75%">Now<\/span>/);
  const out = renderTimeline(buildConsole({ window: WIN, generated_at: "2026-12-11T11:30:00+08:00", seats: [{ id: 1 }] }));
  assert.doesNotMatch(out, /is-now|>Now</);
});

test("every time on the axis stands over a line of its own place", () => {
  const html = renderTimeline(buildConsole({ window: WIN, generated_at: "2026-12-10T11:07:00+08:00", seats: [{ id: 1 }] }), { axisPx: 2000, fontPx: 12 });
  const lines = [...html.match(/<div class="fgrid"[\s\S]*?<\/div>/)[0].matchAll(/left:([\d.]+)%/g)].map((m) => m[1]);
  const times = [...html.match(/<div class="faxis"[\s\S]*?<\/div>/)[0].matchAll(/left:([\d.]+)%/g)].map((m) => m[1]);
  assert.ok(times.length > 3);
  for (const t of times) assert.ok(lines.includes(t), t);
});

test("Now never lies over a time, whatever the width; near the right end it is set to the left of its line", () => {
  const css = readFileSync(new URL("../src/styles/app.css", import.meta.url), "utf8");
  assert.match(css, /\.ftick \{[^}]*white-space: nowrap/);
  assert.match(css, /\.ftick\.is-late \{ transform: translateX\(-100%\); \}/);
  const vm = buildConsole({ window: WIN, generated_at: "2026-12-10T11:58:00+08:00", seats: [{ id: 1 }] });
  const axis = (m) => renderTimeline(vm, m).match(/<div class="faxis"[^>]*>(.*?)<\/div>/s)[1];
  assert.match(axis(), /<span class="ftick is-now is-late"[^>]*>Now<\/span>/);
  const nowPct = Number(axis().match(/is-late" style="left:([\d.]+)%/)[1]);
  const labels = (m) => [...axis(m).matchAll(/<span class="ftick" style="left:([\d.]+)%">/g)].map((x) => Number(x[1]));
  for (const axisPx of [171, 254, 343, 1024, 1400]) {
    const m = { axisPx, fontPx: 11 };
    // What gives way must not be less than what the words take: Now is about 2.6 font sizes wide with its gap, a time half of 5 characters at 0.6
    const half = (5 * 0.6 * 11) / 2;
    const leftPx = 2.6 * 11 + half; // about 45px
    assert.ok(clashRange(nowPct, true, "11:30", m)[0] <= nowPct - (leftPx / axisPx) * 100 + 1e-9, `${axisPx}px gives way too little`);
    if (axisPx === 171) assert.ok(!labels(m).includes(75), "11:30 is about 40px from the line and has to go");
    for (const p of labels(m)) assert.ok(p <= nowPct - (leftPx / axisPx) * 100 || p >= nowPct + (half / axisPx) * 100, `${axisPx}px: the time at ${p}% lies under Now at ${nowPct}%`);
  }
  assert.ok(labels({ axisPx: 1400, fontPx: 11 }).length >= labels({ axisPx: 254, fontPx: 11 }).length, "a wide axis hides no more times than a narrow one");
  assert.ok(labels({ axisPx: 254, fontPx: 22 }).length <= labels({ axisPx: 254, fontPx: 11 }).length, "larger words need more room");
  const mid = buildConsole({ window: WIN, generated_at: "2026-12-10T11:00:00+08:00", seats: [{ id: 1 }] });
  const [lo, hi] = clashRange(mid.nowPct, false, "11:00", { axisPx: 300, fontPx: 11 });
  assert.ok(mid.nowPct - lo > 0 && hi - mid.nowPct > 0 && Math.abs(mid.nowPct - lo - (hi - mid.nowPct)) < 1e-9);
});

test("the last 30 minutes: the timeline shows that part of the window only, and the choice is there only when the window is longer", () => {
  const seg = (run, from, to) => ({ run, station: "implement", start: `2026-12-10T${from}:00+08:00`, end: `2026-12-10T${to}:00+08:00` });
  const data = { window: WIN, generated_at: WIN.end, seats: [{ id: 1, segments: [seg("a-1", "10:00", "10:20"), seg("a-2", "11:20", "11:45")] }] };
  const whole = renderConsole(buildConsole(data));
  assert.equal(bars(whole.timeline).length, 2);
  assert.match(whole.range, /data-range="30" aria-pressed="false">30 min<\/button><button[^>]*data-range="120" aria-pressed="true">Whole window/);
  const part = renderConsole(buildConsole(data, { range: 30 }));
  assert.equal(bars(part.timeline).length, 1);
  assert.match(bars(part.timeline)[0], /left:0%;width:50%[\s\S]*starts before the window/);
  assert.match(part.range, /data-range="30" aria-pressed="true"/);
  assert.deepEqual([whole, part].map((x) => x["factory-window"]), ["10:00 → 12:00 · 120 min", "11:30 → 12:00 · 30 min"], "the time named is the time shown");
  const short = { ...data, window: { start: "2026-12-10T11:30:00+08:00", end: WIN.end } };
  assert.equal(renderConsole(buildConsole(short)).range, "");
  assert.equal(renderConsole(buildConsole({})).range, "");
});

test("decisions: the state as mark and word, the subject, the time and the full reason; how long it waited only when that is known; thinking first", () => {
  const long = "理由很长".repeat(30);
  const vm = buildConsole({ window: WIN, generated_at: WIN.end, decisions: [
    { at: "2026-12-10T10:10:00+08:00", kind: "approved", subject: "甲", reason: long, waited_seconds: 12, by: "decision-maker" },
    { at: "2026-12-10T10:20:00+08:00", kind: "rejected", subject: "乙", reason: "r", by: "owner" },
    { at: "2026-12-10T11:58:00+08:00", kind: "thinking", subject: "丙", waited_seconds: 125 },
    { at: "2026-12-10T10:30:00+08:00", kind: "answered", subject: "丁", waited_seconds: -3 },
  ] });
  const html = renderDecisions(vm);
  assert.ok(html.indexOf("丙") < html.indexOf("甲"));
  assert.match(html, /class="stamp dash"[\s\S]*Thinking/);
  assert.match(html, /for 2 min/);
  assert.match(html, /waited 12 s/);
  assert.match(html, /waited 2 min/);
  assert.equal([...html.matchAll(/waited /g)].length, 2, "one has no time and one a negative one: neither is shown");
  const approved = html.match(/<li class="drow">(?:(?!<\/li>)[\s\S])*甲[\s\S]*?<\/li>/)[0];
  assert.ok(approved.includes(`<p class="reason">${long}</p>`));
  assert.match(approved, /<p class="d-subj">甲<\/p>/);
  assert.doesNotMatch(approved, /decision-maker/);
  assert.match(html, /owner/, "who decided, when it was not the decision Agent");
  assert.doesNotMatch(html, /<(button|a)\b/);
});

test("empty data: every block says that it is empty and none breaks", () => {
  const html = renderConsole(buildConsole({}));
  assert.match(html.timeline, /window/);
  assert.match(html["factory-window"], /Window unknown/);
  assert.equal(html.seats, "");
  assert.match(html.decisions, /No decisions yet\./);
  assert.match(html.feed, /No events yet\./);
  assert.match(html.deliverables, /No deliverables yet\./);
  assert.match(html["lines-side"], /No plan reading\./);
  assert.match(html.pipelines, /No Line to show/);
  assert.match(html.clock, /as of an unknown time/);
  assert.match(renderTimeline(buildConsole({ window: WIN, seats: [] })), /No Seats yet\./);
  const filteredOut = renderTimeline(buildConsole({ window: WIN, seats: [{ id: 1, harness: "a", machine: "m1" }, { id: 2, harness: "b", machine: "m2" }] }, { selection: { harness: ["a"], machine: ["m2"] } }));
  assert.match(filteredOut, /No Seat matches the selected filters\./);
});

test("the numbers are the same wherever they stand, and what is not known is a dash, never 0", () => {
  const needs = { state: "ok", count: 2, items: [], resumable: 0, problem: "" };
  const vm = buildConsole(live);
  const figs = figures(vm, needs);
  assert.deepEqual(figs, { busy: "0/8", inFlight: vm.runs.filter((r) => r.state === "running").length, waiting: "2", version: "v203" });
  const home = text(renderNow(vm, factoryNow(vm), figs));
  assert.match(home, /Seats busy 0\/8 Runs in flight \d+ Waiting on you 2 Version v203/);
  assert.match(text(renderResultsFigures(vm)), /v203 current — delivered today/, "an older export lists no deliverables");
  const many = (count) => text(renderResultsFigures(buildConsole({ ...live, deliverables: Array.from({ length: count }, () => ({ at: live.generated_at, agency: "sia", kind: "pr" })) })));
  assert.match(many(59), / 59 delivered today/);
  assert.match(many(60), / 60\+ delivered today/, "the export keeps the newest 60, so there may be more");
  assert.equal(figures(vm, { ...needs, problem: "x" }).waiting, "2+", "at least that many");
  assert.equal(figures(vm, { ...needs, count: 0, problem: "x" }).waiting, null);
  for (const state of ["lost", "loading", "offline"]) assert.equal(figures(vm, { ...needs, state }).waiting, null, state);
  assert.deepEqual([2, 0].map((count) => figures(vm, { ...needs, count, state: "setup" }).waiting), ["2+", null], "without SIA's program there is no saying what else waits");
  const source = (contact) => ({ kind: "live", contact, reason: "" });
  for (const [why, unknown] of [["lost", buildConsole(live, { source: source("lost") })], ["old", buildConsole(live, { clock: Date.parse(live.generated_at) + 3600e3 })], ["unreadable", buildConsole({ ...live, records: "unreadable" })], ["none", null]]) {
    assert.deepEqual([figures(unknown, needs).busy, figures(unknown, needs).inFlight], [null, null], why);
    assert.match(text(renderNow(unknown, null, figures(unknown, needs))), /Seats busy — not known Runs in flight — not known/, why);
  }
});

test("plan usage is beside the Lines, one block a plan; what is paused is there and above the timeline, with what it means", () => {
  const vm = buildConsole(live);
  const side = renderLinesSide(vm);
  assert.match(side, /Capacity[\s\S]*Claude Code[\s\S]*role="progressbar"[^>]*aria-label="Claude Code plan used"/);
  for (const html of [side, renderStanding(vm)]) assert.match(html, /Picking is paused, so SIA does not choose new work by itself\./);
  const two = renderLinesSide(buildConsole({ capacity: [{ harness: "claude-code", percent: 1 }, { harness: "codex", percent: 2 }] }));
  assert.equal([...two.matchAll(/role="progressbar"/g)].length, 2);
  assert.doesNotMatch(renderLinesSide(buildConsole({})), /Paused/);
});

test("the masthead says when the data was written, and marks it when that is not the present", () => {
  const at = Date.parse(live.generated_at);
  const clock = (opts) => renderClock(buildConsole(live, opts));
  assert.match(clock({ clock: at }), /class="dot"[\s\S]*as of \d\d:\d\d:\d\d<span class="meta-zone"> \+08:00/);
  assert.match(clock({ clock: at + 60e3 }), /class="dot"[\s\S]*1 min old/);
  for (const opts of [{ clock: at + 3600e3 }, { clock: at, source: { kind: "live", contact: "lost", reason: "" } }]) {
    assert.match(clock(opts), /class="dot is-old"[\s\S]*as of [A-Z][a-z]+ \d+ \d\d:\d\d[\s\S]*not current/);
    assert.doesNotMatch(clock(opts), /class="dot"/);
  }
});

test("the masthead names the SIA home, short for a home folder, as it is otherwise", () => {
  assert.equal(renderHomeDir({ dir: "/Users/ann/sia-home" }), " · ~/sia-home");
  assert.equal(renderHomeDir({ dir: "/home/ann" }), " · ~");
  assert.equal(renderHomeDir({ dir: "/srv/sia" }), " · /srv/sia");
  assert.equal(renderHomeDir(null), "");
});

test("dispatches: the time, the Seat and what happened", () => {
  assert.match(renderFeed(buildConsole(live)), /<li><span class="disp-time">\d\d:\d\d<\/span><span class="disp-seat">Seat \d<\/span>/);
});

const DV = [
  { at: "2026-12-10T09:00:00+08:00", agency: "sia", kind: "version", number: 203, summary: "把 A 改成 B。", run: "a-0295", seat: 1, link: "" },
  { at: "2026-12-10T11:00:00+08:00", agency: "console", kind: "pr", number: 12, summary: "加最近交付", run: "a-0300", seat: 2, link: "https://github.com/x/y/pull/12" },
  { at: "2026-12-10T10:00:00+08:00", agency: "console", kind: "pr", number: 11, summary: "旧的 PR", run: "a-0299", seat: 2, link: "javascript:alert(1)" },
  { at: "2026-12-09T10:00:00+08:00", agency: "sia", kind: "version", number: 202, summary: "昨天的", run: "a-0290", seat: 1 },
];
const dvState = (selection = {}, extra = {}) =>
  buildConsole({ window: WIN, generated_at: WIN.end, agencies: ["sia", "console"], seats: [{ id: 1, agency: "sia" }, { id: 2, agency: "console" }], deliverables: DV, ...extra }, { selection });

test("deliveries: newest first, a version and a PR by their number, with the time, the Agency, the summary, the Run, the Seat and the link", () => {
  const html = renderConsole(dvState()).deliverables;
  assert.match(html, /<h2 class="sub-title">Delivered<\/h2>/);
  const order = [">#12</h3>", ">#11</h3>", ">v203</h3>", ">v202</h3>"].map((t) => html.indexOf(t));
  assert.ok(order.every((x) => x >= 0) && order.every((x, i) => i === 0 || order[i - 1] < x));
  assert.match(html, /Dec 10 11:00 · Merged PR #12 · console · Seat 2 · a-0300 · <a href="https:\/\/github\.com\/x\/y\/pull\/12"/);
  assert.match(html, /<p class="rel-sum">把 A 改成 B。<\/p>/, "the summary is shown as the data has it");
  assert.doesNotMatch(renderConsole(dvState({}, { deliverables: DV.map((d) => ({ ...d, summary: "s" })) })).deliverables, CJK);
  assert.doesNotMatch(html, /javascript:/, "only a web address is a link");
  assert.doesNotMatch(html, /<button/);
  const merged = renderConsole(dvState({}, { deliverables: [{ at: WIN.start, agency: "x", kind: "merge", summary: "s", run: "a-1" }] })).deliverables;
  assert.match(merged, /<h3 class="rel-ver is-word">Merged<\/h3>/, "a word is set smaller than a number");
});

test("deliveries follow the Agency filter, which is the same choice on every page; how many there were today does not", () => {
  const html = renderConsole(dvState({ agency: ["console"] })).deliverables;
  assert.match(html, /#12/);
  assert.doesNotMatch(html, /v20\d/);
  assert.match(html, /only <span class="is-raw">console<\/span>/, "an Agency's name is never put in capitals");
  const sia = renderConsole(dvState({ agency: ["sia"] })).deliverables;
  assert.match(sia, />v203</);
  assert.doesNotMatch(sia, /Merged PR/);
  for (const sel of [{}, { agency: ["console"] }]) {
    const html = renderConsole(dvState(sel));
    assert.match(html.deliverables, /Today: SIA 1 · console 2/);
    assert.match(text(html["results-figures"]), /3 delivered today/);
  }
  assert.match(text(renderConsole(dvState({}, { deliverables: [] }))["results-figures"]), /0 delivered today/);
});

test("the Delivered heading gives a total only when the data can have all of them: SIA's data stops at 60", () => {
  const heading = (length, selection, extra) => {
    const deliverables = Array.from({ length }, (_, i) => ({ at: "2026-12-01T10:00:00+08:00", agency: i % 2 ? "console" : "sia", kind: "pr", number: i + 1, summary: "s" }));
    return text(/Delivered<\/h2><p class="sub-meta">([\s\S]*?)<\/p>/.exec(renderConsole(dvState(selection, { deliverables, ...extra })).deliverables)[1]).trim();
  };
  assert.equal(heading(60), "newest 30");
  assert.equal(heading(75), "newest 30");
  assert.equal(heading(59), "newest 30 of 59");
  assert.equal(heading(12), "12");
  assert.equal(heading(60, { agency: ["sia"] }), "newest 30 · only SIA", "of one Agency there may be more too");
  assert.equal(heading(12, {}, { records: "unreadable" }), "newest 12", "nor when records are missing");
});

test("deliveries: an Agency without any says so", () => {
  const html = renderConsole(dvState({ agency: ["console"] }, { deliverables: [DV[0]] })).deliverables;
  assert.match(html, /console: no deliverables \(0 today/);
  assert.doesNotMatch(html, /<li class="rel"/);
});

test("deliveries: text is escaped, and missing fields break nothing", () => {
  const html = renderConsole(dvState({}, { deliverables: [{ at: WIN.start, agency: evil, kind: "pr", number: 1, summary: evil, run: evil }, {}, "坏"] })).deliverables;
  assert.ok(!html.includes("<img"));
  assert.match(html, /&lt;img/);
  assert.match(renderConsole(dvState({}, { deliverables: "坏" })).deliverables, /No deliverables yet\./);
});

test("Home's latest delivery is the newest one whatever the filter, and leads to its Run when the data has it", () => {
  const latest = renderLatest(dvState({ agency: ["sia"] }));
  assert.match(latest, /class="latest-v">#12</);
  assert.match(latest, /href="#\/results"><span class="latest-v"/);
  const run = { id: "a-0300", item: 77, title: "t", seat: 2, state: "succeeded", started: WIN.start, ended: WIN.end, stations: [] };
  const known = renderLatest(dvState({}, { runs: [run] }));
  assert.match(known, /href="#\/runs\/a-0300"><span class="latest-v"/);
  assert.match(known, /Order 77 · Seat 2 · <span class="run-id">a-0300<\/span>/);
  assert.equal(renderLatest(dvState({}, { deliverables: [] })), "");
  assert.equal(renderLatest(null), "");
});

test("no emoji in what the page shows", () => {
  const sample = read("./fixtures/factory.json");
  for (const vm of [buildConsole(live), buildConsole(live, { selection: { harness: ["codex"] } }), buildConsole(sample), buildConsole({})]) {
    assert.doesNotMatch(Object.values(renderConsole(vm)).join(""), /\p{Extended_Pictographic}/u);
  }
});

test("no data: every page says so, with the reason; the factory's own data has no such bar", () => {
  assert.match(renderBanner({ source: { kind: "none", reason: "HTTP 404" } }), /No data to show[\s\S]*HTTP 404/);
  assert.equal(renderBanner({ source: { kind: "live", contact: "live", reason: "" } }), "");
});

test("an old plan reading is not drawn as current usage", () => {
  const at = { generated_at: "2026-12-22T09:54:07+08:00", window: { start: "2026-12-22T08:54:07+08:00", end: "2026-12-22T09:54:07+08:00" }, seats: [{ id: 1, state: "idle", segments: [] }], run_stats: { total: 4 } };
  const html = renderLinesSide(buildConsole({ ...at, capacity: [{ harness: "claude-code", percent: 85, window_days: 7, resets_at: "2026-12-19T22:00+08:00" }] }));
  assert.match(html, /Claude Code<\/p>[\s\S]*<b>—<\/b>unknown since the reset on Dec 19 22:00/);
  assert.match(html, /Last reading, before it: 85%/);
  assert.doesNotMatch(html, /role="progressbar"|Resets Dec 19|<b>85%/);
  const tokens = renderLinesSide(buildConsole({ ...at, capacity: [{ harness: "opencode", tokens_today: 90, tokens_limit: 100, resets_at: "2026-12-19T22:00+08:00" }] }));
  assert.match(tokens, /Last reading, before it: 90 of 100 tokens/);
});
