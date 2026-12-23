import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { buildConsole, linkInfo, runOrdinal, LINE_LABELS, STATION_LABELS, RUN_STATE_LABELS } from "../src/model.js";
import { renderRun } from "../src/pages.js";
import { renderConsole } from "../src/render.js";

const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
const WIN = { start: "2026-12-10T10:00:00+08:00", end: "2026-12-10T12:00:00+08:00" };
const NOW = "2026-12-10T12:00:00+08:00";
const run = (over = {}) => ({
  id: "a-0315", item: 26, ref: "https://github.com/o/r/issues/26", title: "点开详情", agency: "console", seat: 2, state: "succeeded",
  started: "2026-12-10T10:00:00+08:00", ended: "2026-12-10T10:30:00+08:00",
  stations: [
    { station: "implement", start: "2026-12-10T10:00:00+08:00", end: "2026-12-10T10:20:00+08:00" },
    { station: "review", start: "2026-12-10T10:20:00+08:00", end: "2026-12-10T10:25:30+08:00" },
    { station: "mystery", start: "2026-12-10T10:25:30+08:00", end: "2026-12-10T10:30:00+08:00" },
  ],
  result: "换上第 7 版", link: "https://github.com/o/r/pull/9", ...over,
});
const data = (runs, extra = {}) => ({
  generated_at: NOW,
  window: WIN,
  runs,
  seats: [{ id: 2, state: "idle", segments: [{ run: "a-0315", item: 26, title: "点开详情", station: "implement", start: "2026-12-10T10:00:00+08:00", end: "2026-12-10T10:20:00+08:00" }] }],
  ...extra,
});

/** What the page knows of one Run. */
const known = (r, extra) => buildConsole(data([r], extra)).runs[0];
const page = (r, extra) => renderRun(buildConsole(data([r], extra)), "a-0315");

test("a Run has its number, its Order, its Seat, its Line and each Station with its time and its share of the whole", () => {
  const r = known(run());
  assert.equal(r.ordinal, "Run 315");
  assert.equal(r.item, 26);
  assert.equal(r.seat, "Seat 2");
  assert.equal(known(run(), { seats: [{ id: 2, harness: "claude-code", state: "idle" }] }).seat, "Seat 2 · Claude Code");
  assert.equal(r.line, LINE_LABELS.default);
  assert.equal(known(run({ line: "android-to-harmony" })).line, LINE_LABELS["android-to-harmony"]);
  assert.equal(known(run({ category: "picking" })).line, STATION_LABELS.pick);
  assert.deepEqual(r.stations.map((s) => s.durationText), ["20 min", "5 min", "4 min"]);
  assert.equal(r.stations[2].known, false);
  assert.equal(Math.round(r.stations.reduce((a, s) => a + s.pct, 0)), 100);
  assert.equal(r.link.text, "PR #9");
  assert.equal(r.totalText, "30 min");
});

test("a Run that is not in the data, whatever shape the list has, has a page that says so", () => {
  for (const runs of [undefined, null, {}, [], [run({ id: "a-9" })]]) assert.match(renderRun(buildConsole(data(runs)), "a-0315"), /<h1[^>]*>Run a-0315<\/h1>[\s\S]*This Run is not in the current data\./);
});

test("the words for a Run's state; one that the console does not know stays as it is", () => {
  const label = (state) => known(run({ state })).stateLabel;
  assert.deepEqual(RUN_STATE_LABELS, { running: "Running", waiting: STATION_LABELS.wait, succeeded: "Succeeded", failed: "Failed", stopped: "Stopped", abandoned: "Abandoned", ended: "Ended" });
  for (const [state, words] of Object.entries(RUN_STATE_LABELS)) assert.equal(label(state), words);
  assert.equal(label("weird"), "weird");
  assert.equal(label(undefined), "State unknown");
});

test("a Station still open is counted up to when the data was written; a Run with nothing else on record still has its page", () => {
  const r = run({ state: "running", ended: null, link: null, result: "", ref: null, item: null, title: "", stations: [{ station: "implement", start: "2026-12-10T11:30:00+08:00" }] });
  assert.equal(known(r).stations[0].durationText, "30 min");
  const html = page(r);
  assert.ok(html.includes(`<span>${RUN_STATE_LABELS.running}</span>`));
  assert.match(html, /11:30 → now/);
  assert.match(html, /<h1[^>]*>Run 315<\/h1>/);
  assert.match(html, /No result yet\./);
  assert.doesNotMatch(html, /<dt>(Order|Delivered)<\/dt>/, "a fact that is not there has no row");
  assert.match(html, /<dt>Ended<\/dt><dd>still going<\/dd>/);
  assert.match(html, /<dt>So far<\/dt><dd>2 h<\/dd>/);
  assert.doesNotThrow(() => page({ id: "a-0315" }));
});

test("what was delivered: a pull request or a version by its number; an address that is no web address is not a link", () => {
  assert.equal(linkInfo(203).text, "v203");
  assert.equal(linkInfo("12").text, "v12");
  assert.deepEqual(linkInfo("javascript:alert(1)"), { text: "javascript:alert(1)", url: "" });
  assert.equal(linkInfo(null), null);
  assert.equal(runOrdinal("x-1"), "Run x-1");
});

test("the page of a Run: escaped, the Order and what was delivered are links, and there is no button or form", () => {
  const evil = `<img src=x onerror=alert(1)>`;
  const html = page(run({ title: evil, result: "席位 3 做完", link: "javascript:alert(1)" }));
  assert.ok(!html.includes("<img"));
  assert.doesNotMatch(html, /<(button|input|form|select|textarea)\b/i);
  // Data is shown as it is; the page's own words have no Chinese
  assert.match(html, /<p class="result">席位 3 做完<\/p>/);
  assert.doesNotMatch(html.replaceAll("席位 3 做完", ""), /\p{Script=Han}/u);
  assert.ok(html.includes(`<dt>Line</dt><dd>${LINE_LABELS.default}</dd>`));
  assert.doesNotMatch(html, /href="javascript/);
  const ok = page(run());
  assert.match(ok, /<dt>Order<\/dt><dd><a href="https:\/\/github.com\/o\/r\/issues\/26"[^>]*rel="noopener noreferrer">#26</);
  assert.match(ok, /<dt>Delivered<\/dt><dd><a href="https:\/\/github.com\/o\/r\/pull\/9"/);
  const bars = [...ok.matchAll(/<span class="st-bar" aria-hidden="true"><i class="([^"]*)" style="width:([\d.]+)%">/g)];
  assert.deepEqual(bars.map((m) => m[1]), ["st-implement", "st-review", "st-unknown"]);
  assert.equal(Math.round(bars.reduce((sum, m) => sum + Number(m[2]), 0)), 100);
});

test("from the timeline to a Run: every bar leads to its own Run's page", () => {
  const d = data([run()]);
  d.seats[0].segments.push({ run: "a-0316", item: 27, title: "别的", station: "review", start: "2026-12-10T10:30:00+08:00", end: "2026-12-10T10:40:00+08:00" });
  const bars = [...renderConsole(buildConsole(d)).timeline.matchAll(/<a class="fbar [^>]*href="([^"]*)"[^>]*data-run="([^"]*)"/g)].map((m) => m.slice(1));
  assert.deepEqual(bars, [["#/runs/a-0315", "a-0315"], ["#/runs/a-0316", "a-0316"]]);
});

test("a Run's page follows the data: the same address says Running, then Succeeded, then that the Run is no longer listed", () => {
  const at = (runs) => renderRun(buildConsole(data(runs)), "a-0315");
  assert.match(at([run({ state: "running", ended: null })]), /<span>Running<\/span>/);
  assert.match(at([run()]), /<span>Succeeded<\/span>/);
  assert.match(at([]), /not in the current data/);
});

test("how many Runs there were comes from run_stats; older data that has it in runs is still read", () => {
  assert.equal(buildConsole(data([run()], { run_stats: { total: 295 } })).runsTotal, 295);
  assert.equal(buildConsole(data([run()])).runsTotal, null);
  assert.equal(buildConsole({ ...data(undefined), runs: { total: 5, active: 1 } }).runsTotal, 5);
});

test("a bar keeps its key when others slide out of the window or it is cut at the left, so the focus stays on it and no other takes its place", () => {
  const segs = [
    { run: "a-1", item: 1, title: "甲", station: "implement", start: "2026-12-10T10:00:00+08:00", end: "2026-12-10T10:30:00+08:00" },
    { run: "a-2", item: 2, title: "乙", station: "review", start: "2026-12-10T10:40:00+08:00", end: "2026-12-10T11:00:00+08:00" },
    { run: "a-3", item: 3, title: "丙", station: "implement", start: "2026-12-10T11:10:00+08:00", end: "2026-12-10T11:50:00+08:00" },
  ];
  const lane = (win, list) => renderConsole(buildConsole({ generated_at: win.end, window: win, seats: [{ id: 2, state: "idle", segments: list }] })).timeline;
  const segOf = (html, run) => html.match(new RegExp(`data-run="${run}" data-seg="([^"]*)"`))?.[1];
  const before = lane({ start: "2026-12-10T10:00:00+08:00", end: "2026-12-10T12:00:00+08:00" }, segs);
  // The window moves on by 35 minutes: a-1 is out, the start of a-2 is still in
  const after = lane({ start: "2026-12-10T10:35:00+08:00", end: "2026-12-10T12:35:00+08:00" }, segs);
  assert.doesNotMatch(after, /data-run="a-1"/);
  for (const r of ["a-2", "a-3"]) assert.equal(segOf(after, r), segOf(before, r));
  assert.notEqual(segOf(before, "a-2"), segOf(before, "a-3"));
  // The window starts in the middle of a-2: cut, it still has its key
  const clipped = lane({ start: "2026-12-10T10:50:00+08:00", end: "2026-12-10T12:50:00+08:00" }, segs);
  assert.equal(segOf(clipped, "a-2"), segOf(before, "a-2"));
  // One more before them: the others keep theirs
  const more = [{ run: "a-0", item: 9, title: "零", station: "pick", start: "2026-12-10T10:31:00+08:00", end: "2026-12-10T10:35:00+08:00" }, ...segs];
  const added = lane({ start: "2026-12-10T10:00:00+08:00", end: "2026-12-10T12:00:00+08:00" }, more);
  for (const r of ["a-1", "a-2", "a-3"]) assert.equal(segOf(added, r), segOf(before, r));
});

test("the example data: every bar's Run is in the list of Runs, and the total is in run_stats", () => {
  for (const p of ["./fixtures/factory.json", "../design/live-example.json"]) {
    const d = JSON.parse(read(p));
    assert.ok(Array.isArray(d.runs), p);
    assert.equal(typeof d.run_stats?.total, "number", p);
    const ids = new Set(d.runs.map((r) => r.id));
    assert.equal(ids.size, d.runs.length, `${p}: no Run is there twice`);
    for (const s of d.seats) for (const g of s.segments ?? []) assert.ok(ids.has(g.run), `${p}: ${g.run} is not in runs`);
    const seg = d.seats.flatMap((s) => s.segments ?? [])[0];
    assert.doesNotMatch(renderRun(buildConsole(d), seg.run), /not in the current data/, p);
  }
});

test("at 375 wide a Run's page wraps and asks for no width of its own", () => {
  const css = read("../src/styles/app.css");
  const part = css.slice(css.indexOf("one Run"), css.indexOf("04 Needs you"));
  assert.ok(part.length > 500);
  assert.doesNotMatch(part, /overflow-x|min-width: \d/);
  assert.match(css, /body \{[^}]*overflow-wrap: anywhere/);
  assert.match(css, /\.columns \{[^}]*minmax\(0, /);
});

test("the exporter's own tests pass (Python unittest; -B leaves no __pycache__)", () => {
  const out = execFileSync("python3", ["-B", "-m", "unittest", "discover", "-s", "test", "-p", "test_*.py"], {
    cwd: new URL("..", import.meta.url),
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
  assert.equal(out, "");
});

test("a result that sends the person to sia status comes with the command as it has to be typed", () => {
  const result = "The project's check failed. In a terminal, sia status shows what it printed: look for a-0315.";
  const failed = data([run({ state: "failed", result })]);
  const html = (panel) => renderRun(buildConsole(failed), "a-0315", panel);
  assert.match(html({ home: { sia: "/x/bin/sia --home /h" } }), /Where the result says <code>sia<\/code>, type <code>\/x\/bin\/sia --home \/h<\/code>/);
  assert.doesNotMatch(html(null), /Where the result says/, "a page that others see too does not know the home");
});
