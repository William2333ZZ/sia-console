import { test } from "node:test";
import assert from "node:assert/strict";
import { buildConsole, dataAge, AGE_SHOW_MS, AGE_WARN_MS } from "../src/model.js";
import { renderConsole, renderAge } from "../src/render.js";

const AT = "2026-12-14T10:00:00+08:00";
const T0 = Date.parse(AT);
const DATA = { generated_at: AT, window: { start: "2026-12-14T09:00:00+08:00", end: AT }, seats: [] };
const banner = (ageMs, source) => renderConsole(buildConsole(DATA, { clock: T0 + ageMs, ...(source ? { source } : {}) })).banner;

test("30 秒以内的数据不写新旧；刚过 30 秒就写", () => {
  assert.equal(AGE_SHOW_MS, 30000);
  assert.equal(dataAge(AT, T0), null);
  assert.equal(dataAge(AT, T0 + 30000), null);
  assert.equal(banner(30000), "");
  assert.deepEqual(dataAge(AT, T0 + 30001), { level: "old", text: "30 秒", asOf: "12 月 14 日 10:00" });
  assert.match(banner(45000), /class="age"[^>]*>.*数据是 45 秒前的/);
  assert.match(banner(2 * 60000 + 5000), /数据是 2 分钟前的/);
  assert.doesNotMatch(banner(2 * 60000), /数据旧了|role="alert"/);
});

test("刚好 5 分钟还只是写新旧；过了 5 分钟是警告", () => {
  assert.equal(AGE_WARN_MS, 300000);
  assert.equal(dataAge(AT, T0 + 300000).level, "old");
  assert.doesNotMatch(banner(300000), /数据旧了/);
  assert.equal(dataAge(AT, T0 + 300001).level, "stale");
  const html = banner(300001);
  assert.match(html, /class="banner banner-stale" role="alert"/);
  assert.match(html, /<strong>数据旧了<\/strong>/);
  assert.match(html, /数据是 5 分钟前的（12 月 14 日 10:00）/);
  assert.match(html, /<svg/, "警告不只靠颜色：有图标和文字");
  assert.match(banner(2 * 24 * 3600000 + 3 * 3600000), /数据是 2 天 3 小时前的/);
});

test("算不出来就不写：没有 generated_at、没有时钟、数据的时间在将来", () => {
  assert.equal(dataAge(undefined, T0 + 999999), null);
  assert.equal(dataAge("不是时间", T0 + 999999), null);
  assert.equal(dataAge(AT, undefined), null);
  assert.equal(dataAge(AT, T0 - 60000), null);
  assert.equal(renderAge(null), "");
  assert.equal(renderConsole(buildConsole(DATA)).banner, "");
});

test("样例数据不写新旧（提示条已经写明不是实时数据）；实时数据的校验提示和新旧一起显示", () => {
  const sample = banner(999999, { kind: "sample", reason: "读不到" });
  assert.match(sample, /样例数据/);
  assert.doesNotMatch(sample, /数据旧了|前的/);
  const both = banner(999999, { kind: "live", reason: "", warnings: ["x"] });
  assert.match(both, /数据旧了[\s\S]*数据校验提示/);
});
