// A diff as the page takes it apart, line by line, and what it says of a whole change (src/files.js). What of that is drawn is in views.test.js.
import { test } from "node:test";
import assert from "node:assert/strict";
import { blocksOf, changeSays, whyNone } from "../src/files.js";

/** "out 2 _ text": what became of the line, its place before and its place now. */
const told = (diff) => blocksOf(diff).flatMap(({ how, lines }) => (lines.length ? lines.map((l) => [how, ...(how === "says" ? [] : [l.was ?? "_", l.now ?? "_"]), l.text].join(" ")) : [how]));

test("each line has its place before and now, and where lines are left out one can see it", () => {
  assert.deepEqual(told("@@ -2,3 +2,4 @@ def first():\n a\n-b\n+c\n+d\n e\n@@ -40 +41,2 @@\n-x\n+y\n+z"), ["stays 2 2 a", "out 3 _ b", "in _ 3 c", "in _ 4 d", "stays 4 5 e", "further", "out 40 _ x", "in _ 41 y", "in _ 42 z"]);
});

test("a line that looks like a part of a diff is still a line", () => {
  assert.deepEqual(told("@@ -1,2 +1,5 @@\n---- a/x\n+++ b/x\n+@@ -9 +9 @@\n+new file mode 100755\n+\\ No newline at end of file\n+\n  "), ["out 1 _ --- a/x", "in _ 1 ++ b/x", "in _ 2 @@ -9 +9 @@", "in _ 3 new file mode 100755", "in _ 4 \\ No newline at end of file", "in _ 5 ", "stays 2 6  "]);
});

test("what became of the kind of a file, and of its end, is said in words", () => {
  assert.deepEqual(told("old mode 100644\nnew mode 100755"), ["says It can be run as a program now."]);
  assert.deepEqual(told("old mode 100755\nnew mode 100644\n@@ -1 +1 @@\n-a\n+b"), ["says It cannot be run as a program any more.", "out 1 _ a", "in _ 1 b"]);
  assert.deepEqual(told("deleted file mode 100755\n@@ -1 +0,0 @@\n-a"), ["out 1 _ a"]);
  assert.deepEqual(told("@@ -1 +0,0 @@\n-a\nnew file mode 120000\n@@ -0,0 +1 @@\n+app.txt\n\\ No newline at end of file"), ["out 1 _ a", "says It is a link. The line says where it leads.", "in _ 1 app.txt", "says No line break at the end."]);
});

test("a file that is empty, or has no text, has no lines", () => {
  for (const none of ["", null]) assert.deepEqual(blocksOf(none), []);
});

test("a change in one line: what there is of it, and of files that are only counted nothing made up", () => {
  const file = (plus, minus) => ({ plus, minus }), says = (files, more = 0) => changeSays({ files, more });
  assert.equal(says([file(40, 7), file(1, 0), file(null, null)]), "3 files, 41 lines added and 7 removed");
  assert.equal(says([file(1, 0)]), "1 file, 1 line added");
  assert.equal(says([file(0, 1)]), "1 file, 1 line removed");
  assert.equal(says([file(null, null)]), "1 file");
  assert.equal(says([file(89_069, 26_033), file(1000, 0)]), "2 files, 90,069 lines added and 26,033 removed");
  assert.equal(says([file(2, 0), file(0, 3)], 5), "7 files. In the first 2 of them, 2 lines added and 3 removed");
});

test("why there is no change, without the issue that the page is about", () => {
  assert.equal(whyNone({ why: "#12 “Say “no”: loudly”: Run 34 ended without a change." }), "Run 34 ended without a change.");
  assert.equal(whyNone({ why: "my-app#3 “T”: `git` <b>failed</b>." }), "<code>git</code> &#60;b&#62;failed&#60;/b&#62;.");
  assert.equal(whyNone({ why: "What changed could not be read." }), "What changed could not be read.");
  assert.equal(whyNone({ why: null }), "No file was changed.");
});
