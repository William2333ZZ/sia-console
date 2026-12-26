// What goes on at a station, in words (src/now.js). Where these words stand is in views.test.js.
import { test } from "node:test";
import assert from "node:assert/strict";
import { DOES, patternOf, said, shortPath } from "../src/now.js";

const step = (does, ...about) => ({ does, about, at: null });
const both = (does, ...about) => [said(step(does, ...about)), said(step(does, ...about), { over: true })];

test("a step while it goes on, and once it is over", () => {
  assert.deepEqual(both("reads", "src/app.js"), ["Reading src/app.js", "Read src/app.js"]);
  assert.deepEqual(both("changes", "src/app.js"), ["Changing src/app.js", "Changed src/app.js"]);
  assert.deepEqual(both("runs", "Run the tests"), ["Running: Run the tests", "Ran: Run the tests"]);
  assert.deepEqual(both("searches", "sort by date"), ["Looking for “sort by date”", "Looked for “sort by date”"]);
});

test("without a subject, and with one that means nothing to a reader, the kind of step is all it says", () => {
  assert.deepEqual(Object.keys(DOES).map((does) => said(step(does))), ["Reading a file", "Changing a file", "Looking through the files", "Running a command", "Waiting for a command", "Reading the instructions", "Working on it"]);
  assert.deepEqual([...both("other", "TaskUpdate"), ...both("guide", "unslop")], ["Working on it", "Worked on it", "Reading the instructions", "Read the instructions"]);
});

test("several subjects: as many by name as there is room for, each once", () => {
  const files = step("reads", "a.js", "b.js", "a.js", "c.js", "d.js");
  assert.deepEqual([1, 2, 3, 4].map((most) => said(files, { most })), ["Reading a.js and 3 more", "Reading a.js, b.js and 2 more", "Reading a.js, b.js, c.js and 1 more", "Reading a.js, b.js, c.js and d.js"]);
});

test("a long path keeps the name of the file and loses its first folders", () => {
  assert.equal(shortPath("src/app.js"), "src/app.js");
  assert.equal(shortPath("packages/server/src/components/list/app.js"), "…/server/src/components/list/app.js");
  const name = `${"n".repeat(80)}.js`;
  assert.deepEqual([shortPath(`src/list/${name}`), shortPath(name)], [`…/${name}`, name]);
});

test("a search for files by their names", () => {
  const says = { "**/*.test.js": "files like *.test.js", "test/*.js": "files like *.js", "src/**/*": "files in src", "**/README.md": "README.md" };
  for (const [glob, words] of Object.entries(says)) assert.equal(said(step("searches", glob)), `Looking for ${words}`, glob);
});

test("a regular expression: the words that it looks for, and nothing of how it looks", () => {
  const says = {
    "roundsAt\\(|usualFor": "“roundsAt” and “usualFor”", "^\\s*(export )?function doing\\b": "“function doing”", "app\\.js": "“app.js”", "TODO|FIXME": "“TODO” and “FIXME”",
    "class \\w+Error": "“class” and “Error”", "foo[^\\]]+bar": "“foo” and “bar”", "(?i)sort": "“sort”", "at_work.*json": "“at_work” and “json”", "\\u202eabc": "“abc”", "foo[abc…": "“foo”", "排序": "“排序”",
  };
  for (const [pattern, words] of Object.entries(says)) assert.equal(said(step("searches", pattern), { most: 3 }), `Looking for ${words}`, pattern);
  for (const none of ["\\d+", ".*", "[a-z]+", "$", "", "a|b", "*", "[looks like a key, wiped]"]) assert.equal(said(step("searches", none)), "Looking through the files", none);
});

test("the pattern of a search is there as it was written, unless the words say all of it", () => {
  assert.deepEqual(["roundsAt\\(|usualFor", "\\d+", "src/**"].map((p) => patternOf(step("searches", p))), ["roundsAt\\(|usualFor", "\\d+", "src/**"]);
  assert.deepEqual(["sort by date", "**/*.test.js"].map((p) => patternOf(step("searches", p))), ["", ""]);
  assert.equal(patternOf(step("reads", "src/(app).js")), "");
});
