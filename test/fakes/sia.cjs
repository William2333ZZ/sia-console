#!/usr/bin/env node
// Stands in for `sia` in tests. Reads sia-script.json next to itself, records each call in sia-calls.jsonl,
// and remembers which inbox items were handled in sia-done.json so that they leave `inbox`.
// `inbox` prints the shape the real Kernel prints: a blank first line, then per item
//   【第 N 项】<head>
//   <text>
//   回答：sia answer N "你的回答"            (takes: "answer")
//   批准：sia accept N ["说明"]；不批准：sia reject N "原因"   (takes: "verdict")
// with a blank line between items, then the optional `decided` section verbatim.
// With `lang: "en"` it prints what the Kernel prints since 2026-12-13:
//   N waiting for you:
//   (blank)
//   [item N] <head>
//   <text>
//   Answer: sia answer N "your answer"       (takes: "answer")
//   Approve: sia accept N ["note"]; reject: sia reject N "reason"   (takes: "verdict")
// and `Nothing waits for your answer or approval.` when nothing is open.
// `order add` answers as the real one does and records the Order, with its body file's mode, in sia-orders.jsonl.
// Script: { lang: "en" | absent, items: [{ n, head, text, takes }], decided: "…", inboxText: "printed verbatim instead", fail: { <command>: "message" } }
const fs = require("node:fs");
const path = require("node:path");

const here = (f) => path.join(__dirname, f);
const s = JSON.parse(fs.readFileSync(here("sia-script.json"), "utf8"));
const argv = process.argv.slice(2);
fs.appendFileSync(here("sia-calls.jsonl"), JSON.stringify({ argv }) + "\n");

const fail = (msg) => {
  process.stderr.write(msg + "\n");
  process.exit(1);
};
if (argv[0] !== "--home" || !argv[1]) fail("fake sia: expected --home <dir> first");
const [cmd, ...rest] = argv.slice(2);
if (s.fail && s.fail[cmd]) fail(s.fail[cmd]);
const done = fs.existsSync(here("sia-done.json")) ? JSON.parse(fs.readFileSync(here("sia-done.json"), "utf8")) : [];
const handle = (line) => {
  fs.writeFileSync(here("sia-done.json"), JSON.stringify([...done, Number(rest[0])]));
  process.stdout.write(`已记下。\n${line}\n`);
};
const last = (it) =>
  it.takes === "answer" ? `\n回答：sia answer ${it.n} "你的回答"` : it.takes === "verdict" ? `\n批准：sia accept ${it.n} ["说明"]；不批准：sia reject ${it.n} "原因"` : "";

const lastEn = (it) =>
  it.takes === "answer" ? `\nAnswer: sia answer ${it.n} "your answer"` : it.takes === "verdict" ? `\nApprove: sia accept ${it.n} ["note"]; reject: sia reject ${it.n} "reason"` : "";

if (cmd === "inbox" && rest.length === 0) {
  if (typeof s.inboxText === "string") process.stdout.write(s.inboxText);
  else if (s.lang === "en") {
    const open = (s.items || []).filter((it) => !done.includes(it.n));
    const items = open.map((it) => `[item ${it.n}] ${it.head}\n${it.text}${lastEn(it)}\n`).join("\n");
    process.stdout.write(open.length ? `${open.length} waiting for you:\n\n${items}` : "Nothing waits for your answer or approval.\n");
  } else {
    const open = (s.items || []).filter((it) => !done.includes(it.n));
    const items = open.map((it) => `【第 ${it.n} 项】${it.head}\n${it.text}${last(it)}\n`).join("\n");
    process.stdout.write(open.length || s.decided ? `\n${items}${s.decided ? `\n${s.decided}\n` : ""}` : "没有等你处理的事。\n");
  }
} else if (cmd === "answer" && rest.length === 2) handle(`第 ${rest[0]} 项已回答。`);
else if (cmd === "accept" && (rest.length === 1 || rest.length === 2)) handle(`第 ${rest[0]} 项已批准。`);
else if (cmd === "reject" && rest.length === 2) handle(`第 ${rest[0]} 项没有批准。`);
else if (cmd === "stop" && rest.length === 0) process.stdout.write("已停下。\n");
else if (cmd === "resume" && rest.length === 1) process.stdout.write(`第 ${rest[0]} 次尝试接着做。\n`);
else if (cmd === "abandon" && rest.length === 1) process.stdout.write(`第 ${rest[0]} 次尝试已放弃。\n`);
else if (cmd === "order" && rest[0] === "add") {
  const of = (name) => (rest.find((a) => a.startsWith(`--${name}=`)) || "").slice(name.length + 3);
  const file = of("body-file");
  fs.appendFileSync(here("sia-orders.jsonl"), JSON.stringify({ project: of("project"), title: of("title"), body: fs.readFileSync(file, "utf8"), file, mode: fs.statSync(file).mode & 0o777 }) + "\n");
  process.stdout.write("Opened: #7. It is not approved yet; to approve it, write `sia approve 7`.\n");
}
else fail(`fake sia: unexpected ${argv.join(" ")}`);
