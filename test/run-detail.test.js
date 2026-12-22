import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { buildConsole, buildRunDetail, pickRun, linkInfo, runOrdinal, LINE_LABELS, STATION_LABELS, RUN_STATE_LABELS } from "../src/model.js";
import { renderConsole, renderDetail } from "../src/render.js";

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

test("取数：按 id 找到那次 Run，字段和各站用时都齐", () => {
  const d = buildRunDetail([run()], "a-0315", Date.parse(NOW));
  assert.equal(d.ordinal, "Run 315");
  assert.equal(d.item, 26);
  assert.equal(d.seat, "Seat 2");
  assert.equal(buildRunDetail([run()], "a-0315", Date.parse(NOW), null, new Map([["2", "Seat 2 · Claude Code"]])).seat, "Seat 2 · Claude Code");
  assert.equal(d.line, LINE_LABELS.default);
  assert.equal(buildRunDetail([run({ line: "android-to-harmony" })], "a-0315", Date.parse(NOW)).line, LINE_LABELS["android-to-harmony"]);
  assert.equal(buildRunDetail([run({ category: "picking" })], "a-0315", Date.parse(NOW)).line, STATION_LABELS.pick);
  assert.deepEqual(d.stations.map((s) => s.durationText), ["20 min", "5 min", "4 min"]);
  assert.equal(d.stations[2].known, false);
  assert.equal(Math.round(d.stations.reduce((a, s) => a + s.pct, 0)), 100);
  assert.equal(d.link.text, "PR #9");
  assert.equal(d.totalText, "30 min");
});

test("取不到：没选是 null；runs 缺失或没有这条都如实写“没有这次 Run 的详情”", () => {
  assert.equal(buildRunDetail([run()], null, 0), null);
  for (const runs of [undefined, null, {}, [], [run({ id: "a-9" })]]) {
    const d = buildRunDetail(runs, "a-0315", 0);
    assert.equal(d.missing, true);
    assert.match(renderDetail(d), /No detail for this Run\./);
  }
  assert.equal(renderDetail(null), "");
});

test("状态文案：在做 / 等决定 / 做完 / 没做成 / 停下，未知原样", () => {
  const label = (state) => buildRunDetail([run({ state })], "a-0315", 0).stateLabel;
  assert.deepEqual(RUN_STATE_LABELS, { running: "Running", waiting: STATION_LABELS.wait, succeeded: "Succeeded", failed: "Failed", stopped: "Stopped", abandoned: "Abandoned", ended: "Ended" });
  assert.equal(label("running"), RUN_STATE_LABELS.running);
  assert.equal(label("waiting"), STATION_LABELS.wait);
  assert.equal(label("succeeded"), RUN_STATE_LABELS.succeeded);
  assert.equal(label("failed"), RUN_STATE_LABELS.failed);
  assert.equal(label("stopped"), RUN_STATE_LABELS.stopped);
  assert.equal(label("ended"), RUN_STATE_LABELS.ended);
  assert.equal(label("weird"), "weird");
  assert.equal(label(undefined), "State unknown");
});

test("进行中的站（end 缺）用 now 算时长；缺栏目不抛错", () => {
  const r = run({ state: "running", ended: null, link: null, result: "", ref: null, item: null, title: "", stations: [{ station: "implement", start: "2026-12-10T11:30:00+08:00" }] });
  const d = buildRunDetail([r], "a-0315", Date.parse(NOW));
  assert.equal(d.stations[0].durationText, "30 min");
  const html = renderDetail(d);
  assert.ok(html.includes(RUN_STATE_LABELS.running));
  assert.match(html, /Nothing delivered yet/);
  assert.match(html, /No Order/);
  assert.doesNotThrow(() => renderDetail(buildRunDetail([{ id: "a-0315" }], "a-0315", 0)));
});

test("链接：PR、版本号、不安全地址", () => {
  assert.equal(linkInfo(203).text, "v203");
  assert.equal(linkInfo("12").text, "v12");
  assert.deepEqual(linkInfo("javascript:alert(1)"), { text: "javascript:alert(1)", url: "" });
  assert.equal(linkInfo(null), null);
  assert.equal(runOrdinal("x-1"), "Run x-1");
});

test("渲染：转义，单与交付是链接，没有任何按钮/表单，不出现“席位”", () => {
  const evil = `<img src=x onerror=alert(1)>`;
  const html = renderDetail(buildRunDetail([run({ title: evil, result: "席位 3 做完", link: "javascript:alert(1)" })], "a-0315", Date.parse(NOW)));
  assert.ok(!html.includes("<img"));
  assert.doesNotMatch(html, /<(button|input|form|select|textarea)\b/i);
  // 数据原样显示（不再改写“席位 N”）；界面自己的文字里没有中文
  assert.match(html, /席位 3 做完/);
  assert.doesNotMatch(html.replaceAll("席位 3 做完", ""), /\p{Script=Han}/u);
  assert.ok(html.includes(`<dt>Line</dt><dd>${LINE_LABELS.default}</dd>`));
  assert.doesNotMatch(html, /href="javascript/);
  const ok = renderDetail(buildRunDetail([run()], "a-0315", Date.parse(NOW)));
  assert.match(ok, /href="https:\/\/github.com\/o\/r\/issues\/26"/);
  assert.match(ok, /href="https:\/\/github.com\/o\/r\/pull\/9"/);
  assert.match(ok, /class="stbar"/);
});

test("选中：点同一段收起，点别的 Run 换，没有 Run 编号的段不动", () => {
  assert.equal(pickRun(null, "a-1"), "a-1");
  assert.equal(pickRun("a-1", "a-1"), null);
  assert.equal(pickRun("a-1", "a-2"), "a-2");
  assert.equal(pickRun("a-1", ""), "a-1");
  assert.equal(pickRun(null, ""), null);
});

test("选中样式：该 Run 的段和底带带 is-selected，别的 Run 没有；详情在 detail 区块", () => {
  const d = data([run()]);
  d.seats[0].segments.push({ run: "a-0316", item: 27, title: "别的", station: "review", start: "2026-12-10T10:30:00+08:00", end: "2026-12-10T10:40:00+08:00" });
  const html = renderConsole(buildConsole(d, { runId: "a-0315" }));
  const segs = html.timeline.match(/<li class="seg [^>]*>/g);
  assert.equal(segs.filter((s) => s.includes("is-selected")).length, 1);
  assert.match(segs.find((s) => s.includes("is-selected")), /aria-current="true"[^>]*data-run="a-0315"/);
  assert.match(html.timeline, /class="run-span run-a is-selected"/);
  assert.doesNotMatch(html.timeline, /class="run-span run-b is-selected"/);
  assert.match(html.detail, /<h2>Run 315<\/h2>/);
  assert.equal(renderConsole(buildConsole(d)).detail, "");
});

test("刷新后保持选中：数据换了一份（新 generated_at、状态变了），选中的 Run 与详情仍在", () => {
  const first = buildConsole(data([run({ state: "running", ended: null })]), { runId: "a-0315" });
  assert.equal(first.detail.stateLabel, RUN_STATE_LABELS.running);
  const next = buildConsole(data([run()], { generated_at: "2026-12-10T12:00:05+08:00" }), { runId: first.selectedRun });
  assert.equal(next.selectedRun, "a-0315");
  assert.equal(next.detail.stateLabel, RUN_STATE_LABELS.succeeded);
  // 刷新后这次 Run 不在列表里了：选中不丢，详情如实说没有
  const gone = buildConsole(data([]), { runId: "a-0315" });
  assert.equal(gone.selectedRun, "a-0315");
  assert.equal(gone.detail.missing, true);
});

test("runs 是列表后，顶栏累计 Run 读 run_stats；旧数据 runs 是对象时仍认", () => {
  assert.equal(buildConsole(data([run()], { run_stats: { total: 295 } })).runsTotal, 295);
  assert.equal(buildConsole(data([run()])).runsTotal, null);
  assert.equal(buildConsole({ ...data(undefined), runs: { total: 5, active: 1 } }).runsTotal, 5);
});

test("焦点标识稳定：前面的段滑出窗口 / 窗口左端裁剪后，同一段的 data-seg 不变，别的段不会顶替它", () => {
  const segs = [
    { run: "a-1", item: 1, title: "甲", station: "implement", start: "2026-12-10T10:00:00+08:00", end: "2026-12-10T10:30:00+08:00" },
    { run: "a-2", item: 2, title: "乙", station: "review", start: "2026-12-10T10:40:00+08:00", end: "2026-12-10T11:00:00+08:00" },
    { run: "a-3", item: 3, title: "丙", station: "implement", start: "2026-12-10T11:10:00+08:00", end: "2026-12-10T11:50:00+08:00" },
  ];
  const lane = (win, list) => renderConsole(buildConsole({ generated_at: win.end, window: win, seats: [{ id: 2, state: "idle", segments: list }] })).timeline;
  const segOf = (html, run) => html.match(new RegExp(`data-run="${run}" data-seg="([^"]*)"`))?.[1];
  const before = lane({ start: "2026-12-10T10:00:00+08:00", end: "2026-12-10T12:00:00+08:00" }, segs);
  // 窗口右移 35 分钟：a-1 整段滑出，a-2 的起点仍在窗口内
  const after = lane({ start: "2026-12-10T10:35:00+08:00", end: "2026-12-10T12:35:00+08:00" }, segs);
  assert.doesNotMatch(after, /data-run="a-1"/);
  for (const r of ["a-2", "a-3"]) assert.equal(segOf(after, r), segOf(before, r));
  assert.notEqual(segOf(before, "a-2"), segOf(before, "a-3"));
  // 窗口右移到 a-2 中间：被裁剪的 a-2 标识也不变
  const clipped = lane({ start: "2026-12-10T10:50:00+08:00", end: "2026-12-10T12:50:00+08:00" }, segs);
  assert.equal(segOf(clipped, "a-2"), segOf(before, "a-2"));
  // 前面并进一段：原来的段标识不变
  const more = [{ run: "a-0", item: 9, title: "零", station: "pick", start: "2026-12-10T10:31:00+08:00", end: "2026-12-10T10:35:00+08:00" }, ...segs];
  const added = lane({ start: "2026-12-10T10:00:00+08:00", end: "2026-12-10T12:00:00+08:00" }, more);
  for (const r of ["a-1", "a-2", "a-3"]) assert.equal(segOf(added, r), segOf(before, r));
});

test("样例数据：每个 seats[].segments[].run 都能在 runs 里找到，runs 是列表、累计数在 run_stats", () => {
  for (const p of ["./fixtures/factory.json", "../design/live-example.json"]) {
    const d = JSON.parse(read(p));
    assert.ok(Array.isArray(d.runs), p);
    assert.equal(typeof d.run_stats?.total, "number", p);
    const ids = new Set(d.runs.map((r) => r.id));
    assert.equal(ids.size, d.runs.length, `${p} runs 的 id 不重复`);
    for (const s of d.seats) for (const g of s.segments ?? []) assert.ok(ids.has(g.run), `${p}: ${g.run} 不在 runs 里`);
    const seg = d.seats.flatMap((s) => s.segments ?? [])[0];
    assert.equal(buildConsole(d, { runId: seg.run }).detail.missing, false, p);
  }
});

test("页面骨架：详情区在右侧栏最前、默认隐藏、没有按钮；main.js 接了 Esc 与键盘选择", () => {
  const html = read("../index.html");
  assert.ok(html.indexOf('data-slot="detail"') < html.indexOf('data-slot="decisions"'));
  assert.match(html, /data-slot="detail"[^>]*hidden/);
  const main = read("../src/main.js");
  assert.match(main, /"Escape"/);
  assert.match(main, /"Enter"/);
  assert.match(main, /focusKeyOf\(active, CSS\.escape\)/);
  assert.match(read("../src/focus.js"), /data-seg/);
});

test("375 宽：详情只用 min-width:0 / 换行，不设固定宽度，也在 .side 里排在时间线之后", () => {
  const css = read("../src/styles/app.css");
  assert.match(css, /\.detail \{[^}]*grid-column: 1 \/ -1/);
  assert.match(css, /\.kv dd \{[^}]*overflow-wrap: anywhere/);
  assert.doesNotMatch(css.slice(css.indexOf("/* Run details")), /white-space: nowrap/);
  // 窄屏 .factory 单列：timeline 在前，.side（含详情）在后
  const idx = (s) => read("../index.html").indexOf(s);
  assert.ok(idx('data-slot="timeline"') < idx('data-slot="detail"'));
  // 详情紧接时间线，两者同在 Factory 页（窄屏 DOM 顺序即显示顺序）
  assert.ok(idx('data-slot="detail"') < idx('data-slot="pipelines"'));
});

test("导出脚本的 runs 测试（Python unittest，-B 不留 __pycache__）", () => {
  const out = execFileSync("python3", ["-B", "-m", "unittest", "discover", "-s", "test", "-p", "test_*.py"], {
    cwd: new URL("..", import.meta.url),
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
  assert.equal(out, "");
});
