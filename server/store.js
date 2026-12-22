// The chat transcript on disk: messages, proposal cards and the leader's session id.
// One JSON file, replaced atomically; readable only by the owner.
import { readFileSync, writeFileSync, renameSync, mkdirSync, existsSync } from "node:fs";
import { dirname } from "node:path";
import { randomUUID } from "node:crypto";

export const emptyChat = () => ({ version: 1, sessionId: null, messages: [] });

/** ISO 8601 with the machine's own offset, so the page shows the owner's clock time. */
export function localIso(date = new Date()) {
  const off = -date.getTimezoneOffset();
  const pad = (n) => String(Math.floor(Math.abs(n))).padStart(2, "0");
  const local = new Date(date.getTime() + off * 60000).toISOString().slice(0, 19);
  return `${local}${off >= 0 ? "+" : "-"}${pad(off / 60)}:${pad(off % 60)}`;
}

const STEPS = {
  open: { file: "filing", discard: "discarded" },
  filing: { filed: "filed", failed: "open" },
};

/** The card after `event`, or null when the event is not allowed in its current status. */
export function step(card, event, patch = {}) {
  const to = STEPS[card.status]?.[event];
  if (!to) return null;
  const { error, ...rest } = card;
  return { ...rest, ...patch, status: to };
}

const isChat = (v) =>
  v !== null && typeof v === "object" && !Array.isArray(v) && Array.isArray(v.messages) && (v.sessionId === null || typeof v.sessionId === "string") && v.messages.every((m) => m && typeof m === "object" && typeof m.id === "string");

/** Repair what a crash can leave behind: a card caught mid-filing, a message the leader never answered. */
function recover(chat) {
  const messages = chat.messages.map((m) =>
    Array.isArray(m.proposals) && m.proposals.some((p) => p.status === "filing")
      ? { ...m, proposals: m.proposals.map((p) => (p.status === "filing" ? { ...p, status: "open", error: "The server stopped while filing this. Look whether it was filed before you file it again." } : p)) }
      : m,
  );
  if (messages.at(-1)?.role === "owner") messages.push({ id: `m-${randomUUID()}`, role: "leader", at: localIso(), text: "", proposals: [], error: "The server restarted before this was answered. Send it again." });
  return { ...chat, messages };
}

export function loadChat(file) {
  if (!existsSync(file)) return emptyChat();
  const raw = readFileSync(file, "utf8");
  let chat = null;
  try {
    chat = JSON.parse(raw);
  } catch {}
  if (isChat(chat)) return recover(chat);
  renameSync(file, `${file}.bad-${Date.now()}`);
  return emptyChat();
}

/** Whether a chat worth keeping is there. Only looks: loadChat puts a damaged file aside. */
export function hasMessages(file) {
  try {
    return JSON.parse(readFileSync(file, "utf8")).messages.length > 0;
  } catch {
    return false;
  }
}

export function saveChat(file, chat) {
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  const tmp = `${file}.tmp-${process.pid}`;
  writeFileSync(tmp, `${JSON.stringify(chat, null, 1)}\n`, { mode: 0o600 });
  renameSync(tmp, file);
}
