import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildConsole, buildLine, buildCapacities, harnessLabel, inkFor, tokenText, STATION_LABELS, LINE_LABELS } from "../src/model.js";
import { renderConsole, renderHeader, renderLineBoard } from "../src/render.js";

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

test("没给 line：页面和以前一样（没有 line 视图模型，旧图例，旧面板）", () => {
  const vm = buildConsole(live);
  assert.equal(vm.line, null);
  const html = renderConsole(vm);
  assert.match(html.timeline, /class="swatch st-implement"/);
  assert.doesNotMatch(html.timeline, /Kernel chores/);
  assert.doesNotMatch(html.pipelines, /line-row/);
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
  assert.equal(l.stations[2].paint.cls, "st-unknown");
  assert.deepEqual(l.chores.map((c) => c.id), ["pick", "triage", "wait"]);
});

test("时间线的段：Line 里的站用 Line 的颜色和名字，杂务用固定类，没见过的站灰色", () => {
  const html = renderConsole(buildConsole(base({ line: LINE }))).timeline;
  const segs = [...html.matchAll(/<li class="seg ([^"]*)"[^>]*style="([^"]*)"/g)];
  assert.equal(segs.length, 3);
  assert.match(segs[0][1], /st-line/);
  assert.match(segs[0][2], /background-color:#aa66cc/);
  assert.match(html, /<span class="seg-text">转写/);
  assert.match(segs[1][1], /st-pick/);
  assert.match(segs[2][1], /st-unknown/);
  assert.doesNotMatch(segs[2][2], /background-color/);
});

test("图例：Line 的站在前，Kernel 的杂务单独一组", () => {
  const html = renderConsole(buildConsole(base({ line: LINE }))).timeline;
  const legend = html.slice(html.indexOf('<ul class="legend">'));
  assert.ok(legend.indexOf("转写") < legend.indexOf("Kernel chores"));
  for (const w of [STATION_LABELS.pick, STATION_LABELS.triage, STATION_LABELS.wait]) assert.ok(legend.indexOf("Kernel chores") < legend.indexOf(w), w);
  assert.ok(!legend.includes(STATION_LABELS.implement) && !legend.includes(STATION_LABELS.review));
});

test("色块上的字色按底色取黑或白，对比度 >= 4.5", () => {
  const lum = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i], 0);
  for (const c of ["#000000", "#ffffff", "#aa66cc", "#336699", "#f0c36d", "#777777", "#808080"]) {
    const ink = inkFor(c);
    const [a, b] = [lum(c), lum(ink)].sort((x, y) => y - x);
    assert.ok((a + 0.05) / (b + 0.05) >= 4.5, `${c} ${ink}`);
  }
});

test("产线面板：一行画各站，在跑的亮着，blocked 的发灰并写 why（已转义），替换原来的面板", () => {
  const html = renderConsole(buildConsole(base({ line: LINE, pipelines: { harmony: { stages: [] } } })));
  assert.doesNotMatch(html.pipelines, /Stations of this Line|Setup/);
  const row = renderLineBoard(buildLine(LINE, base().seats));
  assert.match(row, /<h2>Line<\/h2>/);
  assert.ok(row.includes(LINE_LABELS["android-to-harmony"]));
  const items = [...row.matchAll(/<li class="line-st ([^"]*)" data-station="([^"]*)"/g)].map((m) => [m[2], m[1]]);
  assert.deepEqual(items, [["translate", "is-running"], ["verify", "is-blocked"], ["pack", "is-idle"]]);
  assert.match(row, /缺真机 &lt;b&gt;/);
  assert.doesNotMatch(row, /<b>/);
  assert.match(row, /<span class="line-state">Blocked<\/span>/);
  assert.match(row, /<span class="line-state">Running<\/span>/);
  assert.equal(renderLineBoard(null), "");
});

test("blocked 的站即使有 Agent 在上面也是灰的，不算在跑", () => {
  const l = buildLine({ stations: [{ id: "translate", state: "blocked", why: "x" }] }, base().seats);
  assert.match(renderLineBoard(l), /line-st is-blocked/);
  assert.doesNotMatch(renderLineBoard(l), /is-running/);
});

test("Run 详情的各站也用 Line 的颜色", () => {
  const data = base({ line: LINE, runs: [{ id: "a-1", state: "running", started: WIN.start, stations: [{ station: "translate", start: WIN.start, end: WIN.end }] }] });
  const html = renderConsole(buildConsole(data, { runId: "a-1" })).detail;
  assert.match(html, /st-line" style="background-color:#aa66cc/);
  assert.match(html, /转写/);
});

test("程序名单：opencode 显示 OpenCode", () => {
  assert.equal(harnessLabel("opencode"), "OpenCode");
  const html = renderConsole(buildConsole({ ...base(), seats: [{ id: 1, harness: "opencode", state: "idle" }] }));
  assert.match(html.timeline, /Seat 1 · OpenCode/);
});

test("套餐用量：词元数 / 上限，不显示百分比；旧的百分比照旧", () => {
  const c = buildCapacities([{ harness: "opencode", tokens_today: 1200000, tokens_limit: 5000000 }, { harness: "claude-code", percent: 55 }], Date.now());
  assert.equal(c[0].percent, null);
  assert.deepEqual([c[0].tokens.usedText, c[0].tokens.limitText], ["1.2M", "5M"]);
  const html = renderHeader(buildConsole(base({ capacity: [{ harness: "opencode", tokens_today: 1200000, tokens_limit: 5000000 }] })));
  assert.match(html, /1\.2M \/ 5M/);
  assert.match(html, /tokens today \/ limit/);
  assert.doesNotMatch(html, /%|progressbar/);
  assert.match(renderHeader(buildConsole(base({ capacity: [{ harness: "claude-code", percent: 55 }] }))), /55%/);
});

test("套餐用量：词元数缺了、上限为 0、不是数字时当没有", () => {
  for (const c of [{ harness: "x", tokens_today: 5 }, { harness: "x", tokens_today: 5, tokens_limit: 0 }, { harness: "x", tokens_today: "5", tokens_limit: "9" }, { harness: "x", tokens_today: -1, tokens_limit: 9 }]) {
    assert.deepEqual(buildCapacities([c], Date.now()), [], JSON.stringify(c));
  }
});

test("词元数短写", () => {
  assert.deepEqual([0, 999, 12345, 1200000, 5e9].map(tokenText), ["0", "999", "12.3K", "1.2M", "5B"]);
});
