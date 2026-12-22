import { test } from "node:test";
import assert from "node:assert/strict";
import { applyMinWidth, buildConsole, validateData, resolveSource, MIN_SEG_PCT } from "../src/model.js";
import { renderLane, renderNotices } from "../src/render.js";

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
  assert.match(v.warnings[0], /has no end and is not live/);
  assert.match(v.warnings[1], /generated_at/);
});

// 数据里不相交的两段，画出来也不能相交。
const orig = (boxes) => boxes.map(([left, width]) => ({ left, right: left + width }));
const disjointKept = (boxes, out) => {
  const o = orig(boxes);
  for (let i = 0; i < o.length; i++)
    for (let j = i + 1; j < o.length; j++) {
      if (o[i].right <= o[j].left + 1e-9) assert.ok(right(out[i]) <= out[j].left + 1e-9, `${i} 盖住了 ${j}：${JSON.stringify(out)}`);
      else if (o[j].right <= o[i].left + 1e-9) assert.ok(right(out[j]) <= out[i].left + 1e-9, `${j} 盖住了 ${i}：${JSON.stringify(out)}`);
    }
};

test("重叠判断看之前所有段：第三段与第一段重叠，不被推开", () => {
  const boxes = [[10, 5], [11, 0.1], [11.2, 3]];
  const out = run(boxes);
  assert.deepEqual(out[2], { left: 11.2, width: 3 });
  assert.deepEqual(out[0], { left: 10, width: 5 });
  assert.ok(out[1].width >= M - 1e-9);
  disjointKept(boxes, out);
});

test("第一段撑宽后不盖住原本不相交的第三段", () => {
  const boxes = [[14.19, 0.08], [14.29, 0.43], [14.34, 0.47]];
  const out = run(boxes);
  disjointKept(boxes, out);
  assert.ok(out[0].width >= M - 1e-9);
});

test("数据里重叠的短段不向左撑，也不被完全盖住", () => {
  const boxes = [[10, 0.3], [10.2, 0.1], [10.3, 2]];
  const out = run(boxes);
  out.forEach((b, i) => assert.ok(b.left >= boxes[i][0] - 1e-9, `第 ${i} 段早于真实开始：${JSON.stringify(out)}`));
  assert.notDeepEqual(out[0], out[1]);
  assert.ok(out[0].left < out[1].left);
  assert.ok(right(out[1]) <= out[2].left + 1e-9);
  assert.ok(out.every((b) => b.width >= M - 1e-9));
});

const GAP = M / 4;
test("贴现在线：两个重叠短段不完全重合，前一段露出至少一个间隔", () => {
  const boxes = [[10, 0.1], [10.05, 0.1]];
  const out = run(boxes, 10.5);
  assert.ok(out[1].left - out[0].left >= GAP - 1e-9, JSON.stringify(out));
  assert.ok(out.every((b) => b.width >= M - 1e-9 && right(b) <= 10.5 + 1e-9));
});

test("重叠短段左端只差一点也要露出一个间隔", () => {
  const boxes = [[10, 0.3], [10.25, 0.05], [10.62, 2]];
  const out = run(boxes);
  assert.ok(out[1].left - out[0].left >= GAP - 1e-9, JSON.stringify(out));
  disjointKept(boxes, out);
});

test("只与前面的段重叠的短段：向左撑不早于前一段的真实开始", () => {
  const boxes = [[10, 1], [10.6, 0.1], [10.7, 2]];
  const out = run(boxes);
  assert.ok(out[1].left >= 10 - 1e-9);
  assert.ok(out[1].left - out[0].left >= GAP - 1e-9);
  disjointKept(boxes, out);
});

test("上限离得远时重叠短段不早于真实开始，也不压小最小宽度", () => {
  const a = run([[10, 0.1], [10.05, 2]]);
  assert.equal(a[0].left, 10);
  const boxes = [[0, 0.1], [0.1, 0.1], [0.12, 2]];
  const b = run(boxes);
  assert.ok(b[0].width >= M - 1e-9 && b[1].width >= M - 1e-9, JSON.stringify(b));
  disjointKept(boxes, b);
  const c = run([[10, 0.1], [10.1, 0.1], [10.12, 2]]);
  assert.ok(c[1].left >= 10.1 - 1e-9, JSON.stringify(c));
});

test("真实开始相差不到间隔的重叠短段：后一段画得晚于真实开始，前一段露出一个间隔", () => {
  const boxes = [[10, 0.3], [10.05, 0.05], [12, 1]];
  const out = run(boxes);
  assert.ok(out[1].left - out[0].left >= GAP - 1e-9, JSON.stringify(out));
  assert.ok(out[1].left >= 10.05 - 1e-9);
  assert.ok(out[1].width >= M - 1e-9);
  disjointKept(boxes, out);
});

test("横轴起点的两个重叠短段：后一段晚于真实开始，不完全重合", () => {
  const out = run([[0, 0.1], [0.05, 0.1]], 5);
  assert.equal(out[0].left, 0);
  assert.ok(out[1].left - out[0].left >= GAP - 1e-9, JSON.stringify(out));
  assert.ok(out.every((b) => b.width >= M - 1e-9));
  // 现在线更近、最小宽度要压小时，后一段仍不早于真实开始、不越过现在线
  const tight = run([[0, 0.1], [0.05, 0.1]], 0.7);
  assert.ok(tight[1].left >= 0.05 - 1e-9 && right(tight[1]) <= 0.7 + 1e-9, JSON.stringify(tight));
});

test("压缩最小宽度时间隔随最小宽度变小：要么不比基线（0.42）更窄，要么换来所有重叠段左端互不相同", () => {
  const boxes = [[0.06, 0.31], [0.09, 0.27], [0.21, 0.3], [0.37, 0.19], [0.45, 0.15]];
  const out = run(boxes, 0.84);
  disjointKept(boxes, out);
  assert.ok(out.every((b) => right(b) <= 0.84 + 1e-9));
  assert.ok(out.every((b, i) => i === 0 || b.left > out[i - 1].left + 0.01), JSON.stringify(out));
});

test("横轴起点并压缩（上限 0.5）：后一段晚于真实开始，两段左端错开", () => {
  const out = run([[0, 0.1], [0.05, 0.1]], 0.5);
  assert.ok(out[1].left - out[0].left >= 0.05, JSON.stringify(out));
  assert.ok(out[1].left >= 0.05 - 1e-9 && out.every((b) => right(b) <= 0.5 + 1e-9));
});

test("短段后面是长段：长段被顶开后左端也要与短段错开一个间隔", () => {
  const out = run([[0, 0.1], [0.1, 0.1], [0.12, 2]]);
  assert.ok(out[2].left - out[1].left >= GAP - 1e-9, JSON.stringify(out));
  assert.ok(out[2].left >= 0.12 - 1e-9);
  assert.ok(right(out[2]) >= 2.12 - 1e-9);
});

test("放不下：现在线太近时按比例压小最小宽度，不越过现在线、互不叠", () => {
  const boxes = [[0, 0.1], [0.1, 0.1], [0.2, 0.1]];
  const out = run(boxes, 0.3);
  disjointKept(boxes, out);
  out.forEach((b) => assert.ok(b.left >= 0 && right(b) <= 0.3 + 1e-9 && b.width > 0));
  assert.equal(new Set(out.map((b) => b.left)).size, 3);
});

test("相邻两个 Run 的底带不叠在一起", () => {
  const w = { start: "2026-12-10T10:00:00+08:00", end: "2026-12-10T12:00:00+08:00" };
  const s = (r, a, b) => ({ run: r, item: 1, title: "t", station: "implement", start: a, end: b, live: false });
  const vm = buildConsole({ window: w, generated_at: w.end, seats: [{ id: 1, segments: [s("A", "2026-12-10T10:12:00+08:00", "2026-12-10T10:12:07+08:00"), s("B", "2026-12-10T10:12:07+08:00", "2026-12-10T10:50:00+08:00")] }] }).seats[0];
  const [a, b] = vm.runSpans;
  assert.ok(a.left + a.width <= b.left + 1e-9, JSON.stringify(vm.runSpans));
  for (const g of vm.segments) {
    const sp = vm.runSpans.find((x) => x.run === g.run);
    assert.ok(g.left >= sp.left - 1e-9 && g.left + g.width <= sp.left + sp.width + 1e-9);
  }
});

test("连续短段把后面的段推开的距离有上界：n 个短段最多推 n×最小宽度", () => {
  const boxes = [[10, 0.1], [10.1, 0.1], [10.2, 0.1], [10.3, 0.1], [10.4, 0.1], [10.5, 1]];
  const out = run(boxes);
  disjointKept(boxes, out);
  assert.ok(out[5].left - 10.5 <= 5 * M + 1e-9);
});

test("只有会被内边距撑宽的段才 seg-thin；2%–3% 以上保留内边距", () => {
  const w = { start: "2026-12-10T10:00:00+08:00", end: "2026-12-10T11:00:00+08:00" };
  const s = (a, b) => ({ run: "r1", item: 1, title: "t", station: "implement", start: a, end: b, live: false });
  // 1 分钟 = 1.67%（thin），3 分钟 = 5%（不 thin，6% 以下无文字但保留内边距和左对齐）
  const vm = buildConsole({ window: w, generated_at: w.end, seats: [{ id: 1, segments: [s("2026-12-10T10:10:00+08:00", "2026-12-10T10:11:00+08:00"), s("2026-12-10T10:20:00+08:00", "2026-12-10T10:23:00+08:00")] }] }).seats[0];
  assert.equal(vm.segments[0].thin, true);
  assert.equal(vm.segments[1].thin, false);
  assert.equal(vm.segments[1].showText, false);
});

test("validateData：live 的 start 无法解析、end 不晚于 start、start/end 无法解析、非对象都报；窗口外的不报", () => {
  const w = { start: "2026-12-10T10:00:00+08:00", end: "2026-12-10T11:00:00+08:00" };
  const T = (m) => `2026-12-10T10:${m}:00+08:00`;
  const v = validateData({ window: w, generated_at: T("30"), seats: [{ id: 1, segments: [
    { start: "不是时间", live: true },
    { start: T("10"), end: T("10") },
    { start: T("20"), end: T("10") },
    { start: "坏", end: T("10") },
    { start: T("10"), end: "坏" },
    "不是对象",
    { start: "2026-12-09T10:00:00+08:00", end: "2026-12-09T11:00:00+08:00" },
    { start: T("10"), end: T("20") },
  ] }] });
  assert.equal(v.ok, true);
  assert.equal(v.warnings.length, 6);
  assert.match(v.warnings[0], /segments\[0\].*live.*start cannot be read/);
  assert.match(v.warnings[1], /segments\[1\].*end is not after start/);
  assert.match(v.warnings[2], /segments\[2\].*end is not after start/);
  assert.match(v.warnings[3], /segments\[3\].*cannot be read/);
  assert.match(v.warnings[4], /segments\[4\].*cannot be read/);
  assert.match(v.warnings[5], /segments\[5\].*is not an object/);
});

test("resolveSource 把 warnings 带到提示，时间线所在的页面上读得到原文", () => {
  const w = { start: "2026-12-10T10:00:00+08:00", end: "2026-12-10T11:00:00+08:00" };
  const live = { window: w, seats: [{ id: 1, segments: [{ start: "2026-12-10T10:00:00+08:00" }] }] };
  const r = resolveSource({ live, sample: null });
  assert.equal(r.source.kind, "live");
  assert.equal(r.source.warnings.length, 1);
  const factory = ({ data, source }) => renderNotices(buildConsole(data, { source }).notices, "factory");
  assert.match(factory(r), /1 block of work is missing[\s\S]*<details[\s\S]*seats\[0\]\.segments\[0\]/);
  assert.equal(renderNotices([], "factory"), "");
  const s = resolveSource({ live: null, liveError: "x", sample: live });
  assert.equal(s.source.warnings.length, 1);
  assert.match(factory(s), /1 block of work is missing/);
});
