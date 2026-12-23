import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildConsole, buildLine, buildCapacities, harnessLabel, tokenText, STATION_LABELS, LINE_LABELS, LINE_PATTERNS } from "../src/model.js";
import { renderConsole, renderLineBoard, renderLinesSide } from "../src/render.js";
import { renderRun } from "../src/pages.js";

const live = JSON.parse(readFileSync(new URL("../design/live-example.json", import.meta.url), "utf8"));
const WIN = { start: "2026-12-10T10:00:00+08:00", end: "2026-12-10T12:00:00+08:00", minutes: 120 };
const seg = (station) => ({ run: "a-1", item: 1, title: "t", agency: "console", station, start: "2026-12-10T10:30:00+08:00", end: "2026-12-10T11:00:00+08:00" });
const base = (extra = {}) => ({
  generated_at: WIN.end,
  window: WIN,
  seats: [{ id: 1, harness: "codex", state: "busy", current: { item: 1, title: "t", station: "translate" }, segments: [seg("translate"), seg("pick"), seg("mystery")] }],
  ...extra,
});
const LINE = { line: "android-to-harmony", stations: [
  { id: "translate", label: "转写", color: "#aa66cc" },
  { id: "verify", label: "验证", color: "#336699", state: "blocked", why: "缺真机 <b>" },
  { id: "pack", color: "不是颜色" },
  { id: "pick", label: "不该出现", color: "#ffffff" },
] };

test("without a Line pack there is no board and the legend has the built-in Stations", () => {
  const vm = buildConsole(live);
  assert.equal(vm.line, null);
  const html = renderConsole(vm);
  assert.match(html.timeline, /class="sw st-implement"/);
  assert.doesNotMatch(html.timeline, /st-line/);
  assert.doesNotMatch(html.pipelines, /data-station/);
});

test("line 不是对象、stations 缺了或没有可用的站：当作没给", () => {
  for (const line of [null, "x", [], {}, { stations: "x" }, { stations: [] }, { stations: [1, null, { id: "" }] }]) {
    assert.equal(buildLine(line), null, JSON.stringify(line));
    assert.equal(buildConsole(base({ line })).line, null);
  }
});

test("站名和颜色来自 line.stations；没写名字用内置名再用 id；坏颜色画灰；杂务不进 Line 的站", () => {
  const l = buildLine(LINE);
  assert.deepEqual(l.stations.map((s) => [s.id, s.label, s.color]), [["translate", "转写", "#aa66cc"], ["verify", "验证", "#336699"], ["pack", "pack", null]]);
  assert.deepEqual([l.stations[2].paint.cls, l.stations[2].paint.style], ["st-line st-p2", ""], "a Station without a usable colour has a plain tone and its own pattern");
  assert.deepEqual(l.chores.map((c) => c.id), ["pick", "triage", "wait"]);
});

test("on the timeline a Station of the Line has the Line's name and colour, a chore its own drawing, an unknown one the plain outline", () => {
  const html = renderConsole(buildConsole(base({ line: LINE }))).timeline;
  const bars = [...html.matchAll(/<a class="fbar ([^"]*)"[^>]*style="([^"]*)"/g)];
  assert.equal(bars.length, 3);
  assert.match(bars[0][1], /st-line/);
  assert.match(bars[0][2], /--fill:#aa66cc/);
  assert.match(html, /<b>转写 · #1<\/b>/);
  assert.match(bars[1][1], /st-pick/);
  assert.match(bars[2][1], /st-unknown/);
  assert.doesNotMatch(bars[2][2], /--fill/);
});

test("the legend: the Line's Stations first, then the Kernel's chores behind a stroke, and no Station of the default Line", () => {
  const html = renderConsole(buildConsole(base({ line: LINE }))).timeline;
  const legend = html.slice(html.indexOf('<ul class="legend">'));
  const apart = legend.indexOf('<li class="is-apart">');
  assert.ok(legend.indexOf("转写") > 0 && legend.indexOf("转写") < apart);
  for (const w of [STATION_LABELS.pick, STATION_LABELS.triage, STATION_LABELS.wait]) assert.ok(apart < legend.indexOf(w), w);
  assert.ok(!legend.includes(STATION_LABELS.implement) && !legend.includes(STATION_LABELS.review));
});

test("the Line's board takes the place of the pipelines: its Stations in order, running, idle or blocked with its why, escaped", () => {
  const html = renderConsole(buildConsole(base({ line: LINE, pipelines: { harmony: { stages: [] } } })));
  assert.doesNotMatch(html.pipelines, /data-pipeline|Stages/);
  const board = renderLineBoard(buildLine(LINE, base().seats));
  assert.ok(board.includes(LINE_LABELS["android-to-harmony"]));
  const items = [...board.matchAll(/<li([^>]*) data-station="([^"]*)"([^>]*)>[\s\S]*?<\/li>/g)];
  assert.deepEqual(items.map((m) => [m[2], /is-off/.test(m[1]), /aria-current/.test(m[3])]), [["translate", false, true], ["verify", true, false], ["pack", false, false]]);
  assert.match(items[0][0], /class="stamp solid"[\s\S]*Running/);
  assert.match(items[1][0], /class="stamp thick"[\s\S]*Blocked[\s\S]*缺真机 &lt;b&gt;/);
  assert.match(items[2][0], /Idle/);
  assert.doesNotMatch(board, /<b>/);
});

test("a blocked Station is blocked even with an Agent on it, not running", () => {
  const l = buildLine({ stations: [{ id: "translate", state: "blocked", why: "x" }] }, base().seats);
  assert.match(renderLineBoard(l), /<li class="is-off" data-station="translate">/);
  assert.doesNotMatch(renderLineBoard(l), /Running|aria-current/);
});

test("the Run page draws the Line's Stations in the Line's colours too", () => {
  const data = base({ line: LINE, runs: [{ id: "a-1", state: "running", started: WIN.start, stations: [{ station: "translate", start: WIN.start, end: WIN.end }] }] });
  const html = renderRun(buildConsole(data), "a-1");
  assert.match(html, /class="st-line st-p0" style="--fill:#aa66cc/);
  assert.match(html, /转写/);
});

test("a Line pack's Stations are told apart by a pattern too, the same one on the bars, the legend, the board and the Run's page", () => {
  const stations = ["one", "two", "three"].map((id) => ({ id, label: id, color: "#808080" }));
  const vm = buildConsole(base({
    line: { stations },
    seats: [{ id: 1, harness: "codex", state: "idle", segments: stations.map(({ id }, i) => ({ ...seg(id), start: `2026-12-10T1${i ? 1 : 0}:${i === 2 ? 40 : 10}:00+08:00`, end: `2026-12-10T1${i ? 1 : 0}:${i === 2 ? 50 : 30}:00+08:00` })) }],
    runs: [{ id: "a-1", state: "running", started: WIN.start, stations: stations.map(({ id }) => ({ station: id, start: WIN.start, end: WIN.end })) }],
  }));
  const html = renderConsole(vm);
  const patterns = (markup, re) => [...markup.matchAll(re)].map((m) => m[1]);
  const each = ["st-p0", "st-p1", "st-p2"];
  assert.deepEqual(patterns(html.timeline, /class="fbar [^"]*st-line (st-p\d+)/g), each);
  assert.deepEqual(patterns(html.timeline, /class="sw st-line (st-p\d+)"/g), each);
  assert.deepEqual(patterns(html.pipelines, /class="sw st-line (st-p\d+)"/g), each);
  assert.deepEqual(patterns(renderRun(vm, "a-1"), /<i class="st-line (st-p\d+)"/g), each);
});

test("after the last pattern the first one comes again, never one that is not drawn", () => {
  const l = buildLine({ stations: Array.from({ length: LINE_PATTERNS + 2 }, (_, i) => ({ id: `s${i}` })) });
  assert.deepEqual(l.stations.slice(-3).map((s) => s.paint.cls), [`st-line st-p${LINE_PATTERNS - 1}`, "st-line st-p0", "st-line st-p1"]);
});

test("a name that the pack gives is shown as the pack wrote it, on Seat cards and on the Run's page; the console's own names are labels", () => {
  const seat = { id: 1, harness: "codex", state: "busy", segments: [] };
  const on = (station, line) => renderConsole(buildConsole(base({ line, seats: [{ ...seat, current: { item: 1, title: "t", station } }] }))).seats;
  assert.match(on("translate", { stations: [{ id: "translate", label: "iOS transcribe" }] }), /class="stamp solid is-raw"><span aria-hidden="true">●<\/span><span>iOS transcribe</);
  assert.match(on("implement", undefined), new RegExp(`class="stamp solid"><span aria-hidden="true">●</span><span>${STATION_LABELS.implement}<`));
  const run = (station, line) => renderRun(buildConsole(base({ line, runs: [{ id: "a-1", state: "running", started: WIN.start, stations: [{ station, start: WIN.start, end: WIN.end }] }] })), "a-1");
  assert.match(run("translate", { stations: [{ id: "translate", label: "iOS transcribe" }] }), /class="stamp is-raw"><span>iOS transcribe</);
  assert.doesNotMatch(run("implement", undefined), /is-raw/);
});

test("程序名单：opencode 显示 OpenCode", () => {
  assert.equal(harnessLabel("opencode"), "OpenCode");
  const html = renderConsole(buildConsole({ ...base(), seats: [{ id: 1, harness: "opencode", state: "idle" }] }));
  assert.match(html.timeline, /Seat 1 · OpenCode/);
  assert.match(html.seats, />OpenCode</);
});

test("套餐用量：词元数 / 上限，不显示百分比；旧的百分比照旧", () => {
  const c = buildCapacities([{ harness: "opencode", tokens_today: 1200000, tokens_limit: 5000000 }, { harness: "claude-code", percent: 55 }], Date.now());
  assert.equal(c[0].percent, null);
  assert.deepEqual([c[0].tokens.usedText, c[0].tokens.limitText], ["1.2M", "5M"]);
  const html = renderLinesSide(buildConsole(base({ capacity: [{ harness: "opencode", tokens_today: 1200000, tokens_limit: 5000000 }] })));
  assert.match(html, /<b>1\.2M<\/b>of 5M tokens today/);
  assert.doesNotMatch(html, /%|progressbar/);
  assert.match(renderLinesSide(buildConsole(base({ capacity: [{ harness: "claude-code", percent: 55 }] }))), /55%/);
});

test("套餐用量：词元数缺了、上限为 0、不是数字时当没有", () => {
  for (const c of [{ harness: "x", tokens_today: 5 }, { harness: "x", tokens_today: 5, tokens_limit: 0 }, { harness: "x", tokens_today: "5", tokens_limit: "9" }, { harness: "x", tokens_today: -1, tokens_limit: 9 }]) {
    assert.deepEqual(buildCapacities([c], Date.now()), [], JSON.stringify(c));
  }
});

test("词元数短写", () => {
  assert.deepEqual([0, 999, 12345, 1200000, 5e9].map(tokenText), ["0", "999", "12.3K", "1.2M", "5B"]);
});
