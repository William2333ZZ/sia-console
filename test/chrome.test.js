// The tool that gives the tests their browser. A Chrome that hangs at its start must not become a test that hangs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { chmod, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { CHROME } from "./chrome.js";
import { tempDir } from "./start.js";

test("a Chrome that hangs at its start is ended with its child, and the next one is taken", { skip: !CHROME && "there is no Chrome here" }, async () => {
  const program = join(tempDir("sia-chrome-hangs-"), "chrome");
  await writeFile(program, `#!/bin/sh\n[ -e "$0.child" ] && exec "${CHROME}" "$@"\nsleep 600 &\necho $! > "$0.child"\nwait\n`);
  await chmod(program, 0o755);
  process.env.CHROME = program;
  const { chrome } = await import("./chrome.js?one-that-hangs");
  const browser = await chrome(3000), page = await browser.page();
  assert.equal(await page.evaluate("1 + 1"), 2);
  await browser.close();
  const child = Number(await readFile(`${program}.child`, "utf8"));
  assert.throws(() => process.kill(child, 0), { code: "ESRCH" });
});
