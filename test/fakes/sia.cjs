#!/usr/bin/env node
// Stands in for `sia` in tests. Reads sia-script.json next to itself, records each call in sia-calls.jsonl,
// and remembers which inbox items were handled in sia-done.json so that they leave the inbox.
// `inbox --json` prints one object as SIA does (its docs/operator-guide.md): { items, decided, handed_up, approved_past_screen }.
// With `old: true` it is a SIA from before that: `inbox --json` is refused as argparse refuses it, and `inbox` prints `printed`.
// `order add` answers as the real one does and records the Order, with its body file's mode, in sia-orders.jsonl.
// Script: { items: [record], decided, handed_up, approved_past_screen, json: "printed verbatim instead", old, printed, fail: { <command>: "message" }, refuse: the same }
// `refuse` is how the real one says no: on the standard output, as it prints an answer. `fail` is a program that broke, on the error output.
const fs = require("node:fs");
const path = require("node:path");

const here = (f) => path.join(__dirname, f);
const s = JSON.parse(fs.readFileSync(here("sia-script.json"), "utf8"));
const argv = process.argv.slice(2);
fs.appendFileSync(here("sia-calls.jsonl"), JSON.stringify({ argv }) + "\n");

const fail = (msg, code = 1) => {
  process.stderr.write(msg + "\n");
  process.exit(code);
};
if (argv[0] !== "--home" || !argv[1]) fail("fake sia: expected --home <dir> first");
const [cmd, ...rest] = argv.slice(2);
if (s.fail && s.fail[cmd]) fail(s.fail[cmd]);
if (s.refuse && s.refuse[cmd]) {
  process.stdout.write(s.refuse[cmd] + "\n");
  process.exit(2);
}
const done = fs.existsSync(here("sia-done.json")) ? JSON.parse(fs.readFileSync(here("sia-done.json"), "utf8")) : [];
const handle = (said) => {
  fs.writeFileSync(here("sia-done.json"), JSON.stringify([...done, Number(rest[0])]));
  process.stdout.write(`Item ${rest[0]} ${said}.\nEverything Run 316 waited for is answered.\n`);
};

if (cmd === "inbox" && s.old && rest.length) fail(`usage: sia [-h] --home HOME ...\nsia: error: unrecognized arguments: ${rest.join(" ")}`, 2);
else if (cmd === "inbox" && s.old) process.stdout.write(s.printed);
else if (cmd === "inbox" && rest.join() === "--json") {
  const { items = [], decided = [], handed_up = [], approved_past_screen = [] } = s;
  process.stdout.write(s.json ?? JSON.stringify({ items: items.filter((it) => !done.includes(it.number)), decided, handed_up, approved_past_screen }) + "\n");
} else if (cmd === "answer" && rest.length === 2) handle("answered");
else if (cmd === "accept" && (rest.length === 1 || rest.length === 2)) handle("approved");
else if (cmd === "reject" && rest.length === 2) handle("not approved");
else if (cmd === "stop" && rest.length === 0) process.stdout.write("Stopped.\n");
else if (cmd === "resume" && rest.length === 1) process.stdout.write(`Run ${rest[0]} goes on.\n`);
else if (cmd === "abandon" && rest.length === 1) process.stdout.write(`Run ${rest[0]} is abandoned.\n`);
else if (cmd === "order" && rest[0] === "add") {
  const of = (name) => (rest.find((a) => a.startsWith(`--${name}=`)) || "").slice(name.length + 3);
  const file = of("body-file");
  fs.appendFileSync(here("sia-orders.jsonl"), JSON.stringify({ project: of("project"), title: of("title"), body: fs.readFileSync(file, "utf8"), file, mode: fs.statSync(file).mode & 0o777 }) + "\n");
  process.stdout.write("Opened: #7. It is not approved yet; to approve it, write `sia approve 7`.\n");
} else fail(`fake sia: unexpected ${argv.join(" ")}`);
