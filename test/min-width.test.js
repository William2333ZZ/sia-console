import { test } from "node:test";
import assert from "node:assert/strict";
import { applyMinWidth, buildConsole, validateData, resolveSource, MIN_SEG_PCT } from "../src/model.js";
import { renderLane, renderSourceBanner } from "../src/render.js";

const M = MIN_SEG_PCT;
const run = (boxes, cap) => applyMinWidth(boxes.map(([left, width]) => ({ left, width })), cap);
const right = (b) => Math.round((b.left + b.width) * 1e6) / 1e6;
const noOverlap = (out) => out.slice(1).forEach((b, i) => assert.ok(right(out[i]) <= b.left + 1e-9, `第 ${i} 段盖住了第 ${i + 1} 段：${JSON.stringify(out)}`));

test("连续三个短段都撑到最小宽度，且互不重叠", () => {
  const out = run([[10, 0.1], [10.1, 0.1], [10.2, 0.1], [10.3, 5]]);
  out.slice(0, 3).forEach((b) => assert.ok(b.width >= M - 1e-9));
  noOverlap(out);
  assert.equal(right(out[3]), 15.3);
});

test("数据里本来就重叠的段不被当成要避让的邻居", () => {
  const out = run([[10, 5], [11, 0.1], [12, 3]]);
  assert.deepEqual(out[0], { left: 10, width: 5 });
  assert.equal(out[1].left, 11);
  assert.equal(out[1].width, M);
  assert.deepEqual(out[2], { left: 12, width: 3 });
});

test("前一段不短就不被削：短段向右撑，后一段让出", () => {
  const out = run([[10, 1], [11, 0.1], [11.1, 5]]);
  assert.deepEqual(out[0], { left: 10, width: 1 });
  assert.ok(out[1].width >= M - 1e-9);
  noOverlap(out);
  assert.equal(right(out[2]), 16.1);
});

test("贴着现在线：最后一段也撑到最小宽度，不越过现在线", () => {
  const out = run([[20, 10], [30, 0.1], [30.1, 0.2]], 30.3);
  assert.ok(out[1].width >= M - 1e-9 && out[2].width >= M - 1e-9);
  assert.ok(right(out[2]) <= 30.3 + 1e-9);
  noOverlap(out);
});

test("窗口起点的短段：向右撑，后一段让出，左端不为负", () => {
  const out = run([[0, 0.1], [0.1, 5]]);
  assert.deepEqual(out[0], { left: 0, width: M });
  noOverlap(out);
  assert.equal(right(out[1]), 5.1);
  assert.ok(out.every((b) => b.left >= 0));
});

test("孤立的短段只加宽；不短的段原样；空列表", () => {
  assert.deepEqual(run([[10, 0.1], [20, 3]]), [{ left: 10, width: M }, { left: 20, width: 3 }]);
  assert.deepEqual(run([]), []);
});

test("横轴右端的短段不越过 100", () => {
  const out = run([[99.95, 0.05]]);
  assert.ok(right(out[0]) <= 100 + 1e-9);
  assert.ok(out[0].width >= M - 1e-9);
});

test("被挪动的框不跑出同一个 Run 的底带", () => {
  const w = { start: "2026-12-10T10:00:00+08:00", end: "2026-12-10T11:00:00+08:00" };
  const s = (a, b, st) => ({ run: "r1", item: 1, title: "t", station: st, start: a, end: b, live: false });
  const vm = buildConsole({ window: w, generated_at: w.end, seats: [{ id: 1, segments: [s("2026-12-10T10:20:00+08:00", "2026-12-10T10:29:50+08:00", "implement"), s("2026-12-10T10:29:50+08:00", "2026-12-10T10:30:00+08:00", "check")] }] }).seats[0];
  const span = vm.runSpans[0];
  for (const g of vm.segments) {
    assert.ok(g.left >= span.left - 1e-9);
    assert.ok(g.left + g.width <= span.left + span.width + 1e-9);
  }
});

test("窄段在页面上带 seg-thin（去掉左右内边距），宽段不带", () => {
  const w = { start: "2026-12-10T10:00:00+08:00", end: "2026-12-10T11:00:00+08:00" };
  const s = (a, b) => ({ run: "r1", item: 1, title: "t", station: "implement", start: a, end: b, live: false });
  const vm = buildConsole({ window: w, generated_at: w.end, seats: [{ id: 1, segments: [s("2026-12-10T10:10:00+08:00", "2026-12-10T10:10:10+08:00"), s("2026-12-10T10:20:00+08:00", "2026-12-10T10:40:00+08:00")] }] }).seats[0];
  const html = renderLane(vm);
  const lis = [...html.matchAll(/<li class="seg [^"]*"/g)].map((m) => m[0]);
  assert.match(lis[0], /seg-thin/);
  assert.doesNotMatch(lis[1], /seg-thin/);
});

test("validateData：warnings 总是返回；live 且 start 不早于 generated_at 也报", () => {
  const w = { start: "2026-12-10T10:00:00+08:00", end: "2026-12-10T11:00:00+08:00" };
  const base = { window: w, generated_at: "2026-12-10T10:30:00+08:00" };
  assert.deepEqual(validateData({ ...base, seats: [] }).warnings, []);
  assert.deepEqual(validateData(null).warnings, []);
  assert.deepEqual(validateData({ window: null }).warnings, []);
  const v = validateData({ ...base, seats: [{ id: 1, segments: [
    { start: "2026-12-10T10:00:00+08:00" },
    { start: "2026-12-10T10:40:00+08:00", live: true },
    { start: "2026-12-10T10:10:00+08:00", live: true },
  ] }] });
  assert.equal(v.ok, true);
  assert.equal(v.warnings.length, 2);
  assert.match(v.warnings[0], /没有 end 且不是 live/);
  assert.match(v.warnings[1], /generated_at/);
});

test("resolveSource 把 warnings 带到来源提示，页面上读得到", () => {
  const w = { start: "2026-12-10T10:00:00+08:00", end: "2026-12-10T11:00:00+08:00" };
  const live = { window: w, seats: [{ id: 1, segments: [{ start: "2026-12-10T10:00:00+08:00" }] }] };
  const r = resolveSource({ live, sample: null });
  assert.equal(r.source.kind, "live");
  assert.equal(r.source.warnings.length, 1);
  assert.match(renderSourceBanner(r.source), /数据校验提示[\s\S]*seats\[0\]\.segments\[0\]/);
  assert.equal(renderSourceBanner({ kind: "live", reason: "", warnings: [] }), "");
  const s = resolveSource({ live: null, liveError: "x", sample: live });
  assert.equal(s.source.warnings.length, 1);
  assert.match(renderSourceBanner(s.source), /样例数据[\s\S]*数据有 1 处问题/);
});
