#!/usr/bin/env node
// Stands in for the programs that show a folder in the computer's file manager: `open` on macOS and `xdg-open` on Linux. It opens nothing on the screen.
// test/start.js puts it before the real ones for every server that a test starts. It records each call in opener-calls.jsonl. Where opener-script.json next
// to it says { fails: "why", takes: <ms> }, it cannot show the folder, and says so after that long.
const fs = require("node:fs");
const path = require("node:path");

const here = (f) => path.join(__dirname, f);
fs.appendFileSync(here("opener-calls.jsonl"), JSON.stringify({ name: path.basename(process.argv[1]), argv: process.argv.slice(2) }) + "\n");
const said = fs.existsSync(here("opener-script.json")) ? JSON.parse(fs.readFileSync(here("opener-script.json"), "utf8") || "{}") : {};
if (said.fails) setTimeout(() => { process.stderr.write(`${said.fails}\n`); process.exitCode = 1; }, said.takes ?? 0);
