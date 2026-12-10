import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildOverview, buildPending, buildReleases, buildSeats, buildCapacity, buildOrders, formatDuration, elapsedSince } from "../src/model.js";
import { renderOverview, renderPending, renderSeats, renderReleases, renderCapacity, renderOrders, esc } from "../src/render.js";

const data = JSON.parse(readFileSync(new URL("../data/sample.json", import.meta.url), "utf8"));

test("package.json 没有任何依赖", () => {
  const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
  for (const k of ["dependencies", "devDependencies", "peerDependencies", "optionalDependencies"]) {
    assert.equal(pkg[k], undefined, `${k} 应不存在`);
  }
});

test("示例数据符合 README 写的形状", () => {
  assert.match(data.version, /^v\d/);
  assert.ok(data.kernel_version);
  assert.ok(!Number.isNaN(Date.parse(data.generated_at)));
  const c = data.capacity;
  assert.ok(c.used_percent >= 0 && c.used_percent <= 100);
  assert.equal(c.window_days, 7);
  assert.ok(!Number.isNaN(Date.parse(c.resets_at)));
  assert.ok(data.seats.length >= 3);
  assert.equal(data.seats.filter((s) => s.state === "busy").length, 3);
  for (const s of data.seats) {
    assert.ok(["busy", "idle"].includes(s.state));
    if (s.state === "busy") {
      assert.equal(typeof s.order.id, "number");
      assert.ok(s.order.title);
      assert.ok(["claude-code", "codex"].includes(s.program));
      assert.ok(s.station);
    }
  }
  assert.equal(data.pending.length, 4);
  for (const p of data.pending) {
    assert.ok(["approval", "question"].includes(p.kind));
    assert.ok(p.title && !Number.isNaN(Date.parse(p.since)));
  }
  assert.equal(data.releases.length, 12);
  for (const r of data.releases) {
    assert.ok(r.version && r.summary && typeof r.order === "number" && !Number.isNaN(Date.parse(r.at)));
  }
  for (const k of ["p0", "p1", "p2"]) assert.ok(Number.isInteger(data.open_orders[k]));
});

test("buildOverview：正常数据", () => {
  const vm = buildOverview(data);
  assert.equal(vm.version, "v0.14.2");
  assert.equal(vm.capacity.percent, 63);
  assert.equal(vm.capacity.level.label, "正常");
  assert.equal(vm.seats.total, 5);
  assert.equal(vm.seats.busy, 3);
  assert.equal(vm.seats.items[1].program, "Codex");
  assert.equal(vm.pending.count, 4);
  assert.equal(vm.pending.items[0].id, "p-1"); // 最早的在最前
  assert.equal(vm.pending.oldestWaited, "4 小时 20 分");
  assert.equal(vm.releases.count, 12);
  assert.equal(vm.releases.items[0].version, "v0.14.2");
  assert.equal(vm.orders.total, 15);
});

test("buildOverview：空列表", () => {
  const vm = buildOverview({ seats: [], pending: [], releases: [], open_orders: { p0: 0, p1: 0, p2: 0 } });
  assert.equal(vm.seats.total, 0);
  assert.equal(vm.pending.count, 0);
  assert.equal(vm.pending.oldestWaited, null);
  assert.equal(vm.releases.count, 0);
  const html = renderOverview(vm);
  assert.match(html.pending, /没有等你处理/);
  assert.match(html.seats, /还没有席位/);
  assert.match(html.releases, /还没有换上过版本/);
});

test("buildOverview：缺栏目 / 垃圾输入不抛错", () => {
  for (const bad of [{}, null, undefined, "x", { seats: "nope", pending: [null, 3], releases: {}, capacity: { used_percent: "a" } }]) {
    const vm = buildOverview(bad);
    assert.equal(vm.capacity, null);
    assert.equal(vm.seats.total, 0);
    assert.equal(vm.orders.known, false);
    const html = renderOverview(vm);
    assert.match(html.capacity, /暂无用量数据/);
    assert.match(html.orders, /暂无工作项数据/);
    assert.match(html.header, /版本未知/);
  }
});

test("版本发布最多取 limit 条并按时间倒序", () => {
  const rs = Array.from({ length: 30 }, (_, i) => ({ version: `v${i}`, summary: "s", order: i, at: `2026-01-${String(i + 1).padStart(2, "0")}T00:00:00Z` }));
  const out = buildReleases(rs);
  assert.equal(out.count, 12);
  assert.equal(out.items[0].version, "v29");
  assert.ok(buildReleases(rs, 10).count === 10);
});

test("时长格式化", () => {
  assert.equal(formatDuration(30_000), "不到 1 分钟");
  assert.equal(formatDuration(5 * 60_000), "5 分钟");
  assert.equal(formatDuration(3 * 3600_000), "3 小时");
  assert.equal(formatDuration(26 * 3600_000), "1 天 2 小时");
  assert.equal(formatDuration(-1), null);
  assert.equal(elapsedSince("坏", 0), null);
});

test("Capacity 等级与夹取", () => {
  assert.equal(buildCapacity({ used_percent: 95 }, 0).level.key, "critical");
  assert.equal(buildCapacity({ used_percent: 75 }, 0).level.key, "high");
  assert.equal(buildCapacity({ used_percent: 180 }, 0).percent, 100);
  assert.equal(buildCapacity({ used_percent: 10 }, 0).resetsAt, null);
});

test("空闲席位不带工作信息；未知程序原样显示", () => {
  const s = buildSeats([{ id: "a", state: "idle", order: { id: 1, title: "x" } }, { id: "b", state: "busy", program: "foo" }]);
  assert.equal(s.items[0].orderId, null);
  assert.equal(s.items[1].program, "foo");
  assert.equal(s.busy, 1);
});

test("待处理：无效时间排到最后，kind 有文字标签", () => {
  const p = buildPending([{ id: "x", kind: "question", title: "q", since: "坏" }, { id: "y", kind: "approval", title: "a", since: "2026-01-01T00:00:00Z" }], Date.parse("2026-01-01T01:00:00Z"));
  assert.equal(p.items[0].id, "y");
  assert.equal(p.oldestWaited, "1 小时");
  assert.equal(p.items[1].kindLabel, "问题");
});

test("渲染会转义，并且状态有文字", () => {
  assert.equal(esc('<a href="x">&'), "&lt;a href=&quot;x&quot;&gt;&amp;");
  const html = renderPending(buildPending([{ id: "1", kind: "approval", title: "<img onerror=x>", since: "2026-01-01T00:00:00Z" }], 0));
  assert.ok(!html.includes("<img"));
  assert.match(html, /请批准/);
  const seats = renderSeats(buildSeats(data.seats));
  assert.match(seats, /在忙/);
  assert.match(seats, /空闲/);
  assert.match(seats, /Claude Code/);
  assert.match(renderReleases(buildReleases(data.releases)), /v0\.14\.2/);
  assert.match(renderCapacity(buildCapacity(data.capacity, Date.parse(data.generated_at))), /63/);
  assert.match(renderOrders(buildOrders(data.open_orders)), /P0/);
});

test("页面内容里没有表情符号", () => {
  const all = Object.values(renderOverview(buildOverview(data))).join("");
  assert.ok(!/\p{Extended_Pictographic}/u.test(all));
});
