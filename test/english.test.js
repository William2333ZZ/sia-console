import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));

// The interface is English. Made-up data in test/ is not scanned.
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
  const files = SCANNED.flatMap((p) => (p.includes(".") ? [p] : filesUnder(p)));
  assert.ok(files.includes("src/views.js") && files.includes("server/main.js"), "the scan found the source files");
  const found = files.flatMap((f) => chineseLines(readFileSync(join(root, f), "utf8")).map((hit) => `${f}:${hit.line}  ${hit.text}`));
  assert.deepEqual(found, [], "interface text is English");
});
