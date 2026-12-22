import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildConsole, STATION_LABELS } from "../src/model.js";
import { renderTimeline } from "../src/render.js";

const sample = JSON.parse(readFileSync(new URL("./fixtures/factory.json", import.meta.url), "utf8"));

test("样例渲染：分诊站有样式和图例；30 秒的短段有宽度、可聚焦、提示里有站名单号起止", () => {
  const html = renderTimeline(buildConsole(sample));
  assert.match(html, /class="seg st-triage /);
  assert.match(html, new RegExp(`<li><i class="swatch st-triage">[\\s\\S]*?${STATION_LABELS.triage}</li>`));
  const short = new RegExp(`<li class="seg st-implement [^>]*style="left:[\\d.]+%;width:([\\d.]+)%[^>]*tabindex="0"[^>]*aria-label="${STATION_LABELS.implement} #569[^"]*13:04–13:04[^"]*"[\\s\\S]*?</li>`).exec(html);
  assert.ok(short, "找不到 30 秒的短段");
  assert.ok(Number(short[1]) >= 0.6);
  assert.ok(short[0].includes(`<b>${STATION_LABELS.implement} · #569</b>`));
  assert.match(short[0], /13:04–13:04 \(under 1 min\)/);
});

test("在忙产线最后一段（没有 end）渲染成进行中，右端贴着“现在”线", () => {
  const html = renderTimeline(buildConsole(sample));
  const m = /<li class="seg st-pick [^"]*is-live[^"]*" style="left:([\d.]+)%;width:([\d.]+)%/.exec(html);
  assert.ok(m);
  const now = /<i class="now" style="left:([\d.]+)%"/.exec(html);
  assert.ok(now);
  assert.equal(Math.round((Number(m[1]) + Number(m[2])) * 100), Math.round(Number(now[1]) * 100));
});
