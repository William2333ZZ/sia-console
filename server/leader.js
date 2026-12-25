// Runs one leader turn: `claude -p`, resumed by session id, with read-only tools and no customizations.
import { spawn } from "node:child_process";

const SESSION_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const READ_ONLY_TOOLS = "Read,Glob,Grep";

export function leaderArgs({ prompt, system, sessionId, model, readDirs = [] }) {
  return [
    "-p", prompt,
    "--output-format", "stream-json", "--verbose", "--include-partial-messages",
    "--system-prompt", system,
    "--tools", READ_ONLY_TOOLS,
    "--permission-mode", "dontAsk",
    "--permission-prompts", "none",
    "--restricted", "--safe-mode", "--strict-mcp-config", "--disable-slash-commands",
    ...(model ? ["--model", model] : []),
    ...readDirs.flatMap((d) => ["--add-dir", d]),
    ...(sessionId ? ["--resume", sessionId] : []),
  ];
}

const top = (e) => !e.parent_tool_use_id;

function read(state, event, onDelta) {
  if (typeof event?.session_id === "string" && SESSION_ID.test(event.session_id)) state.sessionId = event.session_id;
  if (event?.type === "stream_event" && top(event) && event.event?.type === "content_block_delta" && event.event.delta?.type === "text_delta") onDelta(String(event.event.delta.text ?? ""));
  if (event?.type === "assistant" && top(event)) {
    const text = (event.message?.content ?? []).filter((b) => b?.type === "text").map((b) => b.text).join("");
    if (text) state.texts.push(text);
  }
  if (event?.type === "result") state.result = event;
}

function finish(state, code, stderr, timedOutMin) {
  const r = state.result;
  const text = state.texts.join("\n\n") || (r && !r.is_error && typeof r.result === "string" ? r.result : "");
  let error = null;
  if (timedOutMin) error = `SIA did not finish within ${timedOutMin} min and was stopped.`;
  else if (code !== 0 || !r || r.is_error) {
    const why = (r?.is_error && typeof r.result === "string" && r.result) || stderr.trim().split("\n").filter(Boolean).at(-1) || `the program ended with code ${code}`;
    error = `SIA did not reply: ${why.slice(0, 300)}`;
  }
  return { text, sessionId: state.sessionId, error };
}

/** Resolves when the process ends: { text, sessionId, error }. Never rejects. */
export function runLeader({ args, cwd, env, timeoutMs, onDelta = () => {} }) {
  return new Promise((resolve) => {
    const state = { sessionId: null, texts: [], result: null };
    let buf = "";
    let stderr = "";
    let timedOutMin = 0;
    let done = false;
    const end = (value) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve(value);
    };
    const child = spawn("claude", args, { cwd, env, stdio: ["ignore", "pipe", "pipe"] });
    const timer = setTimeout(() => {
      timedOutMin = Math.round(timeoutMs / 60000) || 1;
      child.kill("SIGTERM");
      setTimeout(() => child.kill("SIGKILL"), 5000).unref();
    }, timeoutMs);
    const line = (l) => {
      if (!l.trim()) return;
      try {
        read(state, JSON.parse(l), onDelta);
      } catch {}
    };
    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (d) => {
      buf += d;
      for (let i = buf.indexOf("\n"); i >= 0; i = buf.indexOf("\n")) {
        line(buf.slice(0, i));
        buf = buf.slice(i + 1);
      }
    });
    child.stderr.setEncoding("utf8");
    child.stderr.on("data", (d) => (stderr = (stderr + d).slice(-4000)));
    child.on("error", (e) => end({ text: "", sessionId: null, error: e.code === "ENOENT" ? "SIA did not reply: the program that it writes with is not on this computer." : `SIA did not reply: ${e.message}` }));
    child.on("close", (code) => {
      line(buf);
      end(finish(state, code, stderr, timedOutMin));
    });
  });
}
