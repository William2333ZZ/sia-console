// Pure functions for the "Waiting on you" panel, shared by the page and the local server.
// Nothing here touches the DOM, the network or a child process.
//
import { TITLE_MAX } from "./chat.js";
import { ZH_INBOX as ZH } from "./legacy-zh.js";
import { labelOf } from "./model.js";

export const TEXT_MAX = 8000;
export const ORDER_BODY_MAX = 20000;
export const KINDS = { question: "Question", approval: "Approval", amendment: "Amendment", other: "Other" };

// The Kernel's own markers. A home with the triage Agent and one without word them a little differently, and older Kernels
// printed Chinese (ZH, from legacy-zh.js).
const ITEM_HEAD = new RegExp(`^(?:\\[[Ii]tem (\\d{1,9})\\]|${ZH.itemHeadPattern})(.*)$`);
const DECIDED_HEADS = ["Decided directly by the triage agent", ZH.decidedHead];
const COUNT_LINE = /^\d{1,9} (?:waiting|items wait) for you:$/;
const NOTHING_LINES = ["Nothing waits for your answer or approval.", "Nothing is waiting for your answer or approval.", ZH.nothing];
const RUN_IN_HEAD = new RegExp(`(?:Run|${ZH.run}) (a-(\\d{1,9}))(?!\\d)`, "g");
const ACT_LINE = new RegExp(`^(?:(Answer: sia answer|${ZH.answer})|(?:Approve: sia accept|${ZH.approve})) (\\d{1,9})(?!\\d)`);

function kindOf(head) {
  if (head.startsWith("Question") || head.startsWith(ZH.question)) return "question";
  if (head.startsWith(ZH.amendment)) return "amendment";
  if (head.startsWith("Please approve:") || head.startsWith(ZH.approval)) return "approval";
  return "other";
}

/** Which commands the Kernel says it accepts for item n, read from the item's last line; null when it says neither. */
function actOf(last, n) {
  const m = ACT_LINE.exec(last);
  if (!m || Number(m[2]) !== n) return null;
  return m[1] ? "answer" : "verdict";
}

/**
 * What `sia inbox` printed, split on the Kernel's own markers, English or Chinese (the Chinese forms are in legacy-zh.js):
 *   [item 369] Question (...; Run a-0588)
 *   ...free text, any number of lines...
 *   Answer: sia answer 369 "your answer"
 * The first line starts an item and carries its kind and Run; the last line says which commands it takes.
 * A trailing section that starts with the "decided by the triage Agent" head lists what is already decided: it is returned
 * apart as `decided` and is never an item. Any other line outside an item, except the count line and the
 * "nothing waits" line, is returned in `unread` so that the panel can show it instead of dropping it.
 * Returns { items (newest first), decided, unread }.
 * Each item: { n, kind, title, run, runN, text, act } with act "answer" | "verdict" | null.
 */
export function parseInbox(output) {
  const lines = String(output ?? "").replace(/\r\n?/g, "\n").split("\n");
  const cut = lines.findIndex((l) => DECIDED_HEADS.some((h) => l.startsWith(h)));
  const open = cut < 0 ? lines : lines.slice(0, cut);
  const decided = cut < 0 ? "" : lines.slice(cut).join("\n").trim();
  const found = [];
  const stray = [];
  let cur = null;
  for (const line of open) {
    const m = ITEM_HEAD.exec(line);
    if (m) {
      cur = { n: Number(m[1] ?? m[2]), title: m[3].trim(), body: [] };
      found.push(cur);
    } else if (cur) cur.body.push(line);
    else if (!COUNT_LINE.test(line) && !NOTHING_LINES.includes(line)) stray.push(line);
  }
  const seen = new Set();
  const items = found
    .filter((it) => !seen.has(it.n) && seen.add(it.n))
    .map(({ n, title, body }) => {
      while (body.length && !body.at(-1).trim()) body.pop();
      const act = body.length ? actOf(body.at(-1), n) : null;
      const run = [...title.matchAll(RUN_IN_HEAD)].at(-1);
      const text = (act ? body.slice(0, -1) : body).join("\n").trim();
      return { n, kind: kindOf(title), title, run: run ? run[1] : "", runN: run ? Number(run[2]) : null, text, act };
    })
    .sort((a, b) => b.n - a.n);
  return { items, decided, unread: stray.join("\n").trim() };
}

const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const isNumber = (v) => Number.isSafeInteger(v) && v >= 0;

/** null when the text may be handed to the command as one argument; otherwise why not. */
function textProblem(text, what) {
  if (typeof text !== "string" || !text.trim()) return `${what} is empty.`;
  if (text.length > TEXT_MAX) return `${what} is too long (more than ${TEXT_MAX} characters).`;
  if (text.includes("\0")) return `${what} contains a character that cannot be passed on.`;
  if (text.startsWith("-")) return `${what} cannot start with "-": the command line would read it as an option.`;
  return null;
}

/**
 * The fixed set of `sia` commands the console may run. Returns { args } (an argument list, to follow
 * `--home <home>`) or { error }. Numbers must be integers; text is one argument, never interpreted.
 */
export function siaCommand(action, body) {
  const b = isObj(body) ? body : {};
  const number = () => (isNumber(b.n) ? null : "The number must be a whole number.");
  const confirmed = (what) => (b.confirm === true ? null : `${what} needs the confirmation click.`);
  const done = (error, args) => (error ? { error } : { args });
  switch (action) {
    case "answer":
      return done(number() ?? textProblem(b.text, "The answer"), ["answer", String(b.n), b.text]);
    case "accept": {
      const note = b.note === undefined || b.note === null || (typeof b.note === "string" && !b.note.trim()) ? null : b.note;
      return done(number() ?? (note === null ? null : textProblem(note, "The note")), note === null ? ["accept", String(b.n)] : ["accept", String(b.n), note]);
    }
    case "reject":
      return done(number() ?? textProblem(b.reason, "The reason for rejecting"), ["reject", String(b.n), b.reason]);
    case "stop":
      return done(confirmed("Stop"), ["stop"]);
    case "resume":
      return done(number(), ["resume", String(b.n)]);
    case "abandon":
      return done(number() ?? confirmed("Abandon"), ["abandon", String(b.n)]);
    default:
      return { error: "Not a command the console runs." };
  }
}

/** An Order typed into the form: { repo, title, body } or { error }. `repo` is the id of one of the places an Order can go to. */
export function orderRequest(body, places) {
  const b = isObj(body) ? body : {};
  const title = typeof b.title === "string" ? b.title.trim() : "";
  const text = typeof b.body === "string" ? b.body.trim() : "";
  if (!places.some((p) => p.id === b.repo)) return { error: "Choose one of the registered projects." };
  if (!title) return { error: "The Order needs a title." };
  if (/[\r\n]/.test(title)) return { error: "The title must be one line." };
  if (title.length > TITLE_MAX) return { error: `The title is too long (more than ${TITLE_MAX} characters).` };
  if (!text) return { error: "The Order needs a body." };
  if (text.length > ORDER_BODY_MAX) return { error: `The body is too long (more than ${ORDER_BODY_MAX} characters).` };
  return { repo: b.repo, title, body: text };
}

/**
 * Runs that can be resumed or abandoned, from the console's data file: stopped ones, and waiting ones
 * none of whose questions is still open. `items` is the parsed inbox, or null when it could not be read
 * in full (then only stopped Runs are listed, because nobody knows whether the answers are in).
 */
export function resumableRuns(live, items) {
  const runs = isObj(live) && Array.isArray(live.runs) ? live.runs : [];
  const inboxKnown = Array.isArray(items) && items.every((it) => it.runN !== null);
  const asking = new Set((items ?? []).map((it) => it.runN));
  const out = [];
  for (const r of runs) {
    const m = isObj(r) && typeof r.id === "string" ? /^a-(\d{1,9})$/.exec(r.id) : null;
    if (!m) continue;
    const n = Number(m[1]);
    const why = r.state === "stopped" ? "stopped" : r.state === "waiting" && inboxKnown && !asking.has(n) ? "answered" : null;
    if (why) out.push({ n, id: r.id, why, item: isNumber(r.item) ? r.item : null, title: typeof r.title === "string" ? r.title : "" });
  }
  return out.sort((a, b) => b.n - a.n);
}

/** Orders kept in the home that nobody approved yet, from the console's data file: [{ n, title }]. Approving stays in a terminal. */
export function unapprovedOrders(live) {
  const orders = isObj(live) && Array.isArray(live.unapproved) ? live.unapproved : [];
  return orders.filter((o) => isObj(o) && isNumber(o.number)).map((o) => ({ n: o.number, title: typeof o.title === "string" ? o.title : "" }));
}

// ---------- the page's panel state ----------

export const initialWaiting = () => ({ available: null, data: null, drafts: {}, confirm: null, busy: false, result: null, notice: "", lost: "" });

const draftKey = (n) => `reply:${n}`;
const NEEDS_CONFIRM = ["stop", "abandon"];
const sameConfirm = (a, b) => a !== null && b !== null && a.action === b.action && a.n === b.n;

/**
 * One click in the panel. Returns the next state and, when the click really asks for something,
 * the request to post: { action, body }. Stop and Abandon only arm a confirmation on the first click;
 * the request goes out on the confirmation button. Nothing but a click reaches this function.
 */
export function clickWaiting(state, click) {
  const action = String(click?.action ?? "");
  const n = click?.n === undefined || click?.n === null || click?.n === "" ? null : Number(click.n);
  const idle = { ...state, confirm: null, notice: "" };
  if (state.busy) return { state, request: null };
  if (action === "cancel") return { state: idle, request: null };
  if (action === "refresh") return { state: idle, request: { action: "list", body: {} } };
  if (NEEDS_CONFIRM.includes(action)) return { state: { ...state, notice: "", confirm: { action, n } }, request: null };
  if (action === "confirm") {
    const c = state.confirm;
    if (!c || !NEEDS_CONFIRM.includes(c.action) || !sameConfirm(c, { action: String(click?.of ?? ""), n })) return { state: idle, request: null };
    return { state: idle, request: { action: c.action, body: c.action === "stop" ? { confirm: true } : { n: c.n, confirm: true } } };
  }
  if (action === "order") {
    const d = state.drafts;
    const body = { repo: d["order:repo"] ?? state.data?.places?.[0]?.id ?? "", title: (d["order:title"] ?? "").trim(), body: (d["order:body"] ?? "").trim() };
    const checked = orderRequest(body, state.data?.places ?? []);
    return checked.error ? { state: { ...idle, notice: checked.error }, request: null } : { state: idle, request: { action, body: checked } };
  }
  const text = (state.drafts[draftKey(n)] ?? "").trim();
  if (["answer", "accept", "reject"].includes(action)) {
    // Only what the Kernel said this item takes: an answer for a question, a verdict for an approval.
    const item = state.data?.inbox?.items?.find((it) => it.n === n);
    if (!item || item.act !== (action === "answer" ? "answer" : "verdict")) return { state: { ...idle, notice: `Item ${n} does not take that action.` }, request: null };
  }
  const body = action === "answer" ? { n, text } : action === "accept" ? (text ? { n, note: text } : { n }) : action === "reject" ? { n, reason: text } : { n };
  const checked = siaCommand(action, body);
  return checked.error ? { state: { ...idle, notice: checked.error }, request: null } : { state: idle, request: { action, body } };
}

/**
 * The state after the server answered a request: the handled item leaves the list and the command's result line is kept.
 * `lost` is why the last listing failed: the items stay on the page, but nobody knows whether they still wait, or what else does.
 */
export function applyWaitingResult(state, request, response) {
  const next = { ...state, busy: false };
  if (request.action === "list") return response.ok ? { ...next, available: true, data: response.data, lost: "" } : { ...next, lost: response.error ?? "The list could not be read" };
  if (!response.ok) return { ...next, result: { ok: false, text: response.error ?? "The command failed." } };
  const result = { ok: true, text: response.result ?? "", ...(response.url ? { url: response.url } : {}) };
  const drafts = { ...next.drafts };
  const data = next.data ? { ...next.data } : null;
  const n = request.body?.n;
  if (["answer", "accept", "reject"].includes(request.action)) {
    delete drafts[draftKey(n)];
    if (data?.inbox?.items) data.inbox = { ...data.inbox, items: data.inbox.items.filter((it) => it.n !== n) };
  } else if (["resume", "abandon"].includes(request.action)) {
    if (data?.runs) data.runs = data.runs.filter((r) => r.n !== n);
  } else if (request.action === "order") {
    delete drafts["order:title"];
    delete drafts["order:body"];
  }
  return { ...next, drafts, data, result };
}

const headline = (it) => (it.kind === "question" ? it.text.split("\n").find((l) => l.trim())?.trim() : "") || it.title || `Item ${it.n}`;

/**
 * What needs the person, in short, for the icon bar's badge and for Home:
 *   state: "loading" | "offline" (there never was a local server) | "lost" (there was a list, and it cannot be read again) | "setup" (no `sia` command can run yet) | "ok"
 *   items: open inbox items, then Orders to approve, then open question issues, each { kind, text }; count is how many. When lost, these are the last ones known
 *   resumable: how many Runs are stopped, or have all their answers and can go on
 *   problem: why part of it could not be read ("" when all was), so that nothing reads as "nothing waits" by mistake
 * `serverDown`: the page already knows that nothing answers, before the list's own next poll finds out.
 */
export function needsSummary(state, serverDown = false) {
  const d = state.data;
  if (state.available === false) return { state: "offline", count: 0, items: [], resumable: 0, problem: "" };
  if (!d) return { state: "loading", count: 0, items: [], resumable: 0, problem: "" };
  const items = [
    ...(d.inbox?.items ?? []).map((it) => ({ kind: labelOf(KINDS, it.kind, KINDS.other), text: headline(it) })),
    ...(d.orders ?? []).map((o) => ({ kind: "Order to approve", text: o.title })),
    ...(d.questions?.list ?? []).map((q) => ({ kind: "Question issue", text: q.title })),
  ];
  const known = { count: items.length, items, resumable: d.runs?.length ?? 0 };
  if (state.lost || serverDown) return { state: "lost", ...known, problem: state.lost || "The local server does not answer" };
  const problem = d.inbox?.error ? `The inbox could not be read: ${d.inbox.error}` : d.inbox?.unread ? "Part of the inbox could not be read." : d.questions?.error ? `Question issues could not be read: ${d.questions.error}` : d.runsError ? `Which Runs can go on could not be read: ${d.runsError}` : "";
  return { state: d.setup ? "setup" : "ok", ...known, problem };
}

/** What a confirmation says will happen, before the second click. */
export function confirmText(confirm) {
  if (confirm?.action === "stop") return "Stop SIA? This runs `sia stop`: Runs in progress stop where they are, and nothing continues until you resume it.";
  if (confirm?.action === "abandon") return `Abandon Run ${confirm.n}? This runs \`sia abandon ${confirm.n}\`: the Run ends for good and its work is not delivered. This cannot be undone.`;
  return "";
}
