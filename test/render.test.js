import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildConsole } from "../src/model.js";
import { renderConsole, renderTimeline, renderFilters, renderDecisions, renderFeed, renderReleases, renderHeader, renderSourceBanner, esc } from "../src/render.js";

const read = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), "utf8"));
const live = read("../design/live-example.json");
const WIN = { start: "2026-12-10T10:00:00+08:00", end: "2026-12-10T12:00:00+08:00" };
const evil = `<img src=x onerror="alert(1)">&'`;

test("esc 转义五个字符，空值得空串", () => {
  assert.equal(esc(`<a href="x">&'</a>`), "&lt;a href=&quot;x&quot;&gt;&amp;&#39;&lt;/a&gt;");
  assert.equal(esc(null), "");
  assert.equal(esc(undefined), "");
});

test("整页：真实数据渲染出 8 个席位按 1 到 8 排，段对得上", () => {
  const vm = buildConsole(live);
  const html = renderConsole(vm);
  const ids = [...html.timeline.matchAll(/data-seat="(\d+)"/g)].map((m) => Number(m[1]));
  assert.deepEqual(ids, [1, 2, 3, 4, 5, 6, 7, 8]);
  const segCount = vm.seats.reduce((n, s) => n + s.segments.length, 0);
  assert.equal([...html.timeline.matchAll(/class="seg /g)].length, segCount);
  assert.ok(segCount > 50);
});

test("选 codex 只渲染席位 7、8，标签按下状态可读", () => {
  const vm = buildConsole(live, { selection: { harness: ["codex"] } });
  const html = renderConsole(vm);
  assert.deepEqual([...html.timeline.matchAll(/data-seat="(\d+)"/g)].map((m) => m[1]), ["7", "8"]);
  assert.match(html.filters, /aria-pressed="true"[^>]*data-group="harness" data-value="codex"/);
  assert.match(html.filters, /显示 <span class="num">2<\/span> \/ <span class="num">8<\/span>/);
});

test("标签栏：每组都有分组名；没有选择时“清除”不可用", () => {
  const html = renderFilters(buildConsole(live));
  for (const g of ["Harness", "模型", "机器", "Agency", "类别"]) assert.ok(html.includes(g), g);
  assert.match(html, /data-clear="1" disabled/);
  assert.equal(renderFilters(buildConsole({})).includes("没有可选"), true);
});

test("决策栏只读：没有按钮、链接、表单，也没有“等你处理”", () => {
  const vm = buildConsole(live);
  const html = renderDecisions(vm.decisions);
  assert.doesNotMatch(html, /<(button|a|input|form|select|textarea)\b/i);
  assert.doesNotMatch(Object.values(renderConsole(vm)).join(""), /等你处理|项等你/);
  assert.match(html, /在想/);
  assert.match(html, /decision-maker/);
  assert.ok(html.indexOf("在想") < html.indexOf("已批准"));
  // 整页里唯一的按钮是标签栏的
  const all = renderConsole(vm);
  for (const k of ["timeline", "decisions", "feed", "releases", "header"]) assert.doesNotMatch(all[k], /<button/);
});

test("输出转义：标题、理由、模型、last_line、机器名里的 HTML 不会生效", () => {
  const vm = buildConsole({
    window: WIN, generated_at: WIN.end, version: { current: evil },
    seats: [{ id: 1, name: evil, harness: evil, machine: evil, agency: evil, models: { implementer: evil }, state: "busy",
      current: { item: 1, title: evil, station: evil, model: evil, last_line: evil },
      segments: [{ run: evil, item: 1, title: evil, agency: evil, category: evil, station: evil, start: WIN.start, end: WIN.end, live: true }] }],
    decisions: [{ at: WIN.start, kind: evil, subject: evil, reason: evil, by: evil }],
    feed: [{ at: WIN.start, seat: evil, kind: evil, text: evil }],
    releases: [{ version: evil, at: WIN.start, summary: evil }],
    paused: [evil],
    capacity: [{ harness: evil, percent: 10 }],
  }, { source: { kind: "sample", reason: evil } });
  const html = Object.values(renderConsole(vm)).join("");
  assert.doesNotMatch(html, /<img/);
  assert.doesNotMatch(html, /onerror="/);
  assert.ok(html.includes("&lt;img src=x onerror=&quot;alert(1)&quot;&gt;"));
});

test("未知 Station / harness / 决策种类原样显示，不崩", () => {
  const vm = buildConsole({
    window: WIN, generated_at: WIN.end,
    seats: [{ id: 1, harness: "opencode", segments: [{ run: "r", station: "teleport", start: WIN.start, end: WIN.end }] }],
    decisions: [{ at: WIN.start, kind: "vetoed", subject: "s" }],
  });
  const html = renderConsole(vm);
  assert.match(html.timeline, /teleport/);
  assert.match(html.timeline, /st-unknown/);
  assert.match(html.filters, /opencode/);
  assert.match(html.decisions, /vetoed/);
});

test("正在进行的段带 is-live；很窄的段不写字但有完整提示", () => {
  const vm = buildConsole({
    window: WIN, generated_at: WIN.end,
    seats: [{ id: 1, state: "busy", current: { item: 3, title: "T", station: "implement", last_line: "ll" }, segments: [
      { run: "r", item: 3, title: "窄的", station: "check", start: "2026-12-10T10:00:00+08:00", end: "2026-12-10T10:01:00+08:00" },
      { run: "r", item: 3, title: "进行中", station: "implement", start: "2026-12-10T10:01:00+08:00", end: "2026-12-10T12:00:00+08:00", live: true },
    ] }],
  });
  const html = renderTimeline(vm);
  assert.match(html, /seg st-implement[^"]* is-live/);
  const narrow = html.match(/<li class="seg st-check[\s\S]*?<\/li>/)[0];
  assert.doesNotMatch(narrow, /seg-text/);
  assert.match(narrow, /窄的/);
  assert.match(narrow, /tabindex="0"/);
  assert.match(html, /ll/);
});

test("空闲席位显示空闲多久；没有活动的显示窗口内没有活动", () => {
  const vm = buildConsole({ window: WIN, generated_at: WIN.end, seats: [
    { id: 1, state: "idle", segments: [{ run: "r", station: "review", start: WIN.start, end: "2026-12-10T11:00:00+08:00" }] },
    { id: 2, state: "idle", segments: [] },
  ] });
  const html = renderTimeline(vm);
  assert.match(html, /空闲了 1 小时（自 11:00）/);
  assert.match(html, /窗口内没有活动/);
});

test("发版标记出现在对应席位的道上", () => {
  const vm = buildConsole({ window: WIN, generated_at: WIN.end, seats: [{ id: 1 }, { id: 2 }], releases: [{ version: 9, at: "2026-12-10T11:00:00+08:00", seat: 2 }] });
  const html = renderTimeline(vm);
  const lane2 = html.slice(html.indexOf('data-seat="2"'));
  assert.match(lane2, /data-v="v9"/);
  assert.doesNotMatch(html.slice(html.indexOf('data-seat="1"'), html.indexOf('data-seat="2"')), /data-v=/);
});

test("空数据：每个区块都是空状态而不是报错", () => {
  const html = renderConsole(buildConsole({}));
  assert.match(html.timeline, /window/);
  assert.match(html.decisions, /还没有决策/);
  assert.match(html.feed, /暂时没有事件/);
  assert.match(html.releases, /还没有换上/);
  assert.match(html.header, /套餐用量：暂无/);
  const seatsEmpty = renderTimeline(buildConsole({ window: WIN, seats: [] }));
  assert.match(seatsEmpty, /还没有席位/);
  const filteredOut = renderTimeline(buildConsole({ window: WIN, seats: [{ id: 1, harness: "a", machine: "m1" }, { id: 2, harness: "b", machine: "m2" }] }, { selection: { harness: ["a"], machine: ["m2"] } }));
  assert.match(filteredOut, /没有符合所选标签/);
});

test("顶栏：版本、今天、累计 Run、几个在忙、多个套餐、暂停", () => {
  const html = renderHeader(buildConsole(live));
  assert.match(html, /v203/);
  assert.match(html, /今天 \+100/);
  assert.match(html, />295</);
  assert.match(html, /0<span class="of">\/8/);
  assert.match(html, /Claude Code 套餐用量/);
  assert.match(html, /已暂停：<b>选活<\/b>/);
  const two = renderHeader(buildConsole({ capacity: [{ harness: "claude-code", percent: 1 }, { harness: "codex", percent: 2 }] }));
  assert.equal([...two.matchAll(/class="quota"/g)].length, 2);
  assert.doesNotMatch(renderHeader(buildConsole({})), /已暂停/);
});

test("事件流与版本条：新的在上，最新一张突出", () => {
  const vm = buildConsole(live);
  assert.match(renderFeed(vm.feed), /ev/);
  const rel = renderReleases(vm.releases);
  assert.equal([...rel.matchAll(/class="rel is-new"/g)].length, 1);
  assert.ok(rel.indexOf("is-new") < rel.indexOf("v202"));
});

test("页面内容里没有表情符号（真实数据、样例数据、带选择的状态都查）", () => {
  const sample = read("../data/sample.json");
  const states = [
    buildConsole(live),
    buildConsole(live, { selection: { harness: ["codex"] } }),
    buildConsole(sample, { source: { kind: "sample", reason: "HTTP 404" } }),
    buildConsole({}),
  ];
  for (const vm of states) {
    const html = Object.values(renderConsole(vm)).join("");
    assert.doesNotMatch(html, /\p{Extended_Pictographic}/u);
  }
});

test("样例数据提示：样例时如实标出原因，实时数据不显示", () => {
  assert.match(renderSourceBanner({ kind: "sample", reason: "HTTP 404" }), /样例数据[\s\S]*HTTP 404/);
  assert.equal(renderSourceBanner({ kind: "live", reason: "" }), "");
});
