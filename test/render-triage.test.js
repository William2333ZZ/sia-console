import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildConsole, STATION_LABELS } from "../src/model.js";
import { renderTimeline } from "../src/render.js";

const sample = JSON.parse(readFileSync(new URL("./fixtures/factory.json", import.meta.url), "utf8"));

test("the sample: triage has its own drawing and a place in the legend; a step of 30 seconds is wide enough to hit, can take the focus, and says what it is", () => {
  const html = renderTimeline(buildConsole(sample));
  assert.match(html, /class="fbar st-triage/);
  assert.ok(html.includes(`<li><i class="sw st-triage" aria-hidden="true"></i>${STATION_LABELS.triage}</li>`));
  const short = new RegExp(`<a class="fbar st-implement[^>]*href="#/runs/[^>]*style="left:[\\d.]+%;width:([\\d.]+)%[^>]*aria-label="${STATION_LABELS.implement} · #569[^"]*13:04–13:04[^"]*"[\\s\\S]*?</a>`).exec(html);
  assert.ok(short, "the 30 second step is on the timeline, as a link");
  assert.ok(Number(short[1]) >= 0.6);
  assert.ok(short[0].includes(`<b>${STATION_LABELS.implement} · #569</b>`));
  assert.match(short[0], /13:04–13:04 \(under 1 min\)/);
});

test("the last step of a busy Seat, which has no end, is drawn as going on up to the Now line", () => {
  const html = renderTimeline(buildConsole(sample));
  const m = /<a class="fbar st-pick is-live"[^>]*style="left:([\d.]+)%;width:([\d.]+)%/.exec(html);
  assert.ok(m);
  const now = /<i class="is-now" style="left:([\d.]+)%"/.exec(html);
  assert.ok(now);
  assert.equal(Math.round((Number(m[1]) + Number(m[2])) * 100), Math.round(Number(now[1]) * 100));
});
