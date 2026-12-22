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
  assert.deepEqual(dataAge(AT, T0 + 30001), { level: "old", text: "30 s", asOf: "Dec 14 10:00" });
  assert.match(banner(45000), /class="age"[^>]*>.*Data is 45 s old/);
  assert.match(banner(2 * 60000 + 5000), /Data is 2 min old/);
  assert.doesNotMatch(banner(2 * 60000), /Stale data|role="alert"/);
});

test("刚好 5 分钟还只是写新旧；过了 5 分钟是警告", () => {
  assert.equal(AGE_WARN_MS, 300000);
  assert.equal(dataAge(AT, T0 + 300000).level, "old");
  assert.doesNotMatch(banner(300000), /Stale data/);
  assert.equal(dataAge(AT, T0 + 300001).level, "stale");
  const html = banner(300001);
  assert.match(html, /class="banner banner-stale" role="alert"/);
  assert.match(html, /<strong>Stale data<\/strong>/);
  assert.match(html, /The data is 5 min old \(Dec 14 10:00\)/);
  assert.match(html, /<svg/, "警告不只靠颜色：有图标和文字");
  assert.match(banner(2 * 24 * 3600000 + 3 * 3600000), /The data is 2 d 3 h old/);
});

test("算不出来就不写：没有 generated_at、没有时钟、数据的时间在将来", () => {
  assert.equal(dataAge(undefined, T0 + 999999), null);
  assert.equal(dataAge("不是时间", T0 + 999999), null);
  assert.equal(dataAge(AT, undefined), null);
  assert.equal(dataAge(AT, T0 - 60000), null);
  assert.equal(renderAge(null), "");
  assert.equal(renderConsole(buildConsole(DATA)).banner, "");
});

test("样例数据不写新旧（提示条已经写明不是实时数据）；数据的校验问题不进这条提示", () => {
  const sample = banner(999999, { kind: "sample", reason: "读不到" });
  assert.match(sample, /Sample data/);
  assert.doesNotMatch(sample, /Stale data| old\b/);
  const both = banner(999999, { kind: "live", contact: "live", reason: "", warnings: ["x"] });
  assert.match(both, /Stale data/);
  assert.doesNotMatch(both, />x</);
});
