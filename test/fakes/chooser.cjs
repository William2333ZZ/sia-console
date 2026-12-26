#!/usr/bin/env node
// Stands in for the programs that a person chooses a folder with: `osascript`, `zenity` and `kdialog`. It opens nothing on the screen.
// test/start.js puts it before the real ones for every server that a test starts. It records each call in chooser-calls.jsonl and answers with
// what chooser-script.json next to it says, as the program does whose name it has: { path: "/a/folder" }, { cancel: true } or { fails: "why" }.
// While the script says none of these, the window stands open, for 20 seconds at most. Without a script the person cancels.
const fs = require("node:fs");
const path = require("node:path");

const here = (f) => path.join(__dirname, f);
const name = path.basename(process.argv[1]);
fs.appendFileSync(here("chooser-calls.jsonl"), JSON.stringify({ name, argv: process.argv.slice(2), display: process.env.DISPLAY ?? null, pid: process.pid }) + "\n");

let said;
for (const end = Date.now() + 20_000; ; ) {
  said = Date.now() > end ? { fails: "nobody did anything in this window" } : fs.existsSync(here("chooser-script.json")) ? JSON.parse(fs.readFileSync(here("chooser-script.json"), "utf8") || "{}") : { cancel: true };
  if (said.path !== undefined || said.cancel || said.fails) break;
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20);
}
if (said.fails) {
  process.stderr.write(`${said.fails}\n`);
  process.exitCode = 1;
} else if (said.path !== undefined) process.stdout.write(`${said.path}\n`);
else if (name === "osascript") process.stdout.write("\n"); // the panel's script ends well and names nothing
else process.exitCode = 1;
