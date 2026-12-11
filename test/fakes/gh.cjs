#!/usr/bin/env node
// Stands in for `gh` in tests. Reads gh-script.json next to itself and records each call in gh-calls.jsonl.
const fs = require("node:fs");
const path = require("node:path");

const here = (f) => path.join(__dirname, f);
const s = JSON.parse(fs.readFileSync(here("gh-script.json"), "utf8"));
const args = process.argv.slice(2);
fs.appendFileSync(here("gh-calls.jsonl"), JSON.stringify({ argv: args }) + "\n");

const fail = (msg) => {
  process.stderr.write(msg + "\n");
  process.exit(1);
};
if (args[0] === "api" && /^repos\/[^/]+\/[^/]+\/contents\/GOAL\.md$/.test(args[1])) {
  if (s.goalError) fail(s.goalError);
  process.stdout.write(s.goal);
} else if (args[0] === "issue" && args[1] === "list") {
  process.stdout.write(JSON.stringify(s.issues));
} else if (args[0] === "issue" && args[1] === "create") {
  if (s.createError) fail(s.createError);
  const repo = args.find((a) => a.startsWith("--repo=")).slice("--repo=".length);
  process.stdout.write(`https://github.com/${repo}/issues/42\n`);
} else {
  fail(`fake gh: unexpected ${args.join(" ")}`);
}
