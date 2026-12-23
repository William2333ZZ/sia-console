import { test } from "node:test";
import assert from "node:assert/strict";
import { buildConsole, dataAge, AGE_SHOW_MS, AGE_WARN_MS } from "../src/model.js";
import { renderConsole } from "../src/render.js";

const AT = "2026-12-14T10:00:00+08:00";
const T0 = Date.parse(AT);
const DATA = { generated_at: AT, window: { start: "2026-12-14T09:00:00+08:00", end: AT }, seats: [] };
const at = (ageMs, source) => renderConsole(buildConsole(DATA, { clock: T0 + ageMs, ...(source ? { source } : {}) }));
const banner = (ageMs, source) => at(ageMs, source).banner;
const clock = (ageMs) => at(ageMs).clock.replace(/<[^>]*>/g, "");

test("data up to 30 seconds old says no age; just past 30 seconds it does, in the masthead", () => {
  assert.equal(AGE_SHOW_MS, 30000);
  assert.equal(dataAge(AT, T0), null);
  assert.equal(dataAge(AT, T0 + 30000), null);
  assert.equal(clock(30000), "as of 10:00:00 +08:00");
  assert.deepEqual(dataAge(AT, T0 + 30001), { level: "old", text: "30 s", asOf: "Dec 14 10:00" });
  assert.equal(clock(45000), "as of 10:00:00 · 45 s old");
  assert.equal(clock(2 * 60000 + 5000), "as of 10:00:00 · 2 min old");
  assert.equal(banner(2 * 60000), "", "no alarm yet");
});

test("at 5 minutes the page still only says the age; past 5 minutes it is a warning", () => {
  assert.equal(AGE_WARN_MS, 300000);
  assert.equal(dataAge(AT, T0 + 300000).level, "old");
  assert.equal(banner(300000), "");
  assert.equal(clock(300000), "as of 10:00:00 · 5 min old");
  assert.equal(dataAge(AT, T0 + 300001).level, "stale");
  const html = banner(300001);
  assert.match(html, /class="banner is-alert" role="alert"/);
  assert.match(html, /<span aria-hidden="true">✕<\/span><span>Stale data<\/span>/, "a mark and words, not colour alone");
  assert.match(html, /The data is 5 min old \(Dec 14 10:00\)/);
  assert.match(clock(300001), /^as of Dec 14 10:00, not current$/);
  assert.match(banner(2 * 24 * 3600000 + 3 * 3600000), /The data is 2 d 3 h old/);
});

test("an age that cannot be told is not told: no generated_at, no clock, or a time in the future", () => {
  assert.equal(dataAge(undefined, T0 + 999999), null);
  assert.equal(dataAge("不是时间", T0 + 999999), null);
  assert.equal(dataAge(AT, undefined), null);
  assert.equal(dataAge(AT, T0 - 60000), null);
  assert.equal(at(-60000).clock.includes("old"), false);
  assert.equal(renderConsole(buildConsole(DATA)).banner, "");
});

test("problems in the data are not part of the notice about its age", () => {
  const both = banner(999999, { kind: "live", contact: "live", reason: "", warnings: ["x"] });
  assert.match(both, /Stale data/);
  assert.doesNotMatch(both, />x</);
});
