#!/usr/bin/env node
// Stands in for `claude` in tests. Reads claude-script.json next to itself, records each call in claude-calls.jsonl,
// and prints stream-json the way `claude -p --output-format stream-json --include-partial-messages` does.
const fs = require("node:fs");
const path = require("node:path");

const here = (f) => path.join(__dirname, f);
const s = JSON.parse(fs.readFileSync(here("claude-script.json"), "utf8"));
fs.appendFileSync(here("claude-calls.jsonl"), JSON.stringify({ argv: process.argv.slice(2), cwd: process.cwd(), env: Object.keys(process.env) }) + "\n");

const out = (o) => process.stdout.write(JSON.stringify(o) + "\n");
const sid = s.sessionId;
out({ type: "system", subtype: "init", session_id: sid, tools: ["Read", "Glob", "Grep"] });
const chunks = s.reply.match(/[\s\S]{1,7}/g) || [];
let i = 0;
(function next() {
  if (i < chunks.length) {
    out({ type: "stream_event", event: { type: "content_block_delta", index: 0, delta: { type: "text_delta", text: chunks[i++] } }, parent_tool_use_id: null, session_id: sid });
    setTimeout(next, s.delayMs || 0);
    return;
  }
  if (s.reply) out({ type: "assistant", message: { role: "assistant", content: [{ type: "text", text: s.reply }] }, parent_tool_use_id: null, session_id: sid });
  if (s.stderr) process.stderr.write(s.stderr);
  out({ type: "result", subtype: s.exitCode ? "error_during_execution" : "success", is_error: Boolean(s.exitCode), result: s.exitCode ? s.errorText : s.reply, session_id: sid });
  process.exitCode = s.exitCode || 0;
})();
