import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { STATION_LABELS, LINE_LABELS, PAUSED_LABELS, FEED_LABELS, RUN_STATE_LABELS, buildConsole } from "../src/model.js";
import { renderTimeline, renderFilters } from "../src/render.js";

const root = fileURLToPath(new URL("..", import.meta.url));

// The interface is English. Chinese may live in one file only: the markers of the Kernel's
// older Chinese output that the parsers still read. Data fixtures (data/, design/, test/) are not scanned.
const ALLOWED = ["src/legacy-zh.js"];
const SCANNED = ["src", "server", "index.html", "package.json"];
// Han characters, CJK punctuation and full-width forms.
const CHINESE = /[⺀-〿㐀-鿿豈-﫿＀-￯]/;

function filesUnder(rel) {
  const entries = readdirSync(join(root, rel), { withFileTypes: true });
  return entries.flatMap((e) => (e.isDirectory() ? filesUnder(`${rel}/${e.name}`) : [`${rel}/${e.name}`]));
}

function chineseLines(text) {
  return text.split("\n").flatMap((line, i) => (CHINESE.test(line) ? [{ line: i + 1, text: line.trim().slice(0, 80) }] : []));
}

test("the Chinese check sees Han characters and full-width punctuation, and passes plain English", () => {
  assert.deepEqual(chineseLines('const a = "Timeline";\nconst b = "时间线";\nconst c = "a，b";'), [
    { line: 2, text: 'const b = "时间线";' },
    { line: 3, text: 'const c = "a，b";' },
  ]);
});

test("no Chinese in src/, server/, index.html or package.json", () => {
  const files = SCANNED.flatMap((p) => (p.includes(".") ? [p] : filesUnder(p))).filter((f) => !ALLOWED.includes(f));
  assert.ok(files.includes("src/render.js") && files.includes("server/main.js"), "the scan found the source files");
  const found = files.flatMap((f) => chineseLines(readFileSync(join(root, f), "utf8")).map((hit) => `${f}:${hit.line}  ${hit.text}`));
  assert.deepEqual(found, [], "interface text is English; Chinese markers of old Kernel output belong in src/legacy-zh.js");
});

test("stage names come from STATION_LABELS everywhere they are shown", () => {
  assert.deepEqual(Object.keys(STATION_LABELS), ["implement", "review", "check", "land", "pick", "wait", "triage"]);
  for (const label of Object.values(STATION_LABELS)) assert.match(label, /^[A-Z][a-z]+$/);
  assert.equal(LINE_LABELS.picking, STATION_LABELS.pick);
  assert.equal(PAUSED_LABELS.picking, STATION_LABELS.pick);
  assert.equal(FEED_LABELS.review, STATION_LABELS.review);
  assert.equal(FEED_LABELS.deliver, STATION_LABELS.land);
  assert.equal(RUN_STATE_LABELS.waiting, STATION_LABELS.wait);

  const at = (m) => `2026-12-14T10:${String(m).padStart(2, "0")}:00+08:00`;
  const stations = Object.keys(STATION_LABELS);
  const segments = stations.map((station, i) => ({ run: `a-000${i}`, station, category: station === "pick" ? "picking" : "line", start: at(i * 8), end: at(i * 8 + 7) }));
  const vm = buildConsole({ generated_at: at(59), window: { start: at(0), end: "2026-12-14T11:00:00+08:00" }, seats: [{ id: 1, harness: "claude-code", segments }] });
  const timeline = renderTimeline(vm);
  for (const [station, label] of Object.entries(STATION_LABELS)) {
    assert.ok(timeline.includes(`<span class="seg-text">${label}`), `the ${station} segment reads ${label}`);
    assert.ok(timeline.includes(`title="Notch on narrow segments: ${label}"`), `the legend lists ${label}`);
  }
  assert.ok(renderFilters(vm).includes(`data-value="picking">${STATION_LABELS.pick}<`), "the picking filter uses the stage table");
});
