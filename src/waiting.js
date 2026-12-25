// Pure functions for the "Waiting on you" panel, shared by the page and the local server.
// Nothing here touches the DOM, the network or a child process.
import { TITLE_MAX } from "./chat.js";
import { labelOf } from "./model.js";

export const TEXT_MAX = 8000;
export const ORDER_BODY_MAX = 20000;
export const KINDS = { question: "Question", approval: "Approval" };
/** Which commands an item takes: an answer for a question, a verdict for an approval, none for a kind from a newer SIA. */
export const TAKES = { question: ["answer"], approval: ["accept", "reject"] };
/** A record that SIA could not read is shown, and takes nothing. */
export const takesOf = (item) => (item.damaged ? [] : labelOf(TAKES, item.kind, []));
const DAMAGED = "Damaged";
export const kindOf = (item, other) => (item.damaged ? DAMAGED : labelOf(KINDS, item.kind, other));
export const OLD_SIA = "This SIA is too old for the console to know what waits for you. To update it, run in the folder you cloned SIA into: git fetch --tags, then sia switch-kernel <tag> --repo . with the newest release's tag. Then click Refresh.";

const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const isNumber = (v) => Number.isSafeInteger(v) && v >= 0;
const isEmpty = (v) => v === undefined || v === null || (typeof v === "string" && !v.trim());
const ORDER = /^(?:[a-z0-9][a-z0-9-]*)?#[1-9]\d{0,8}$/;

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
  const order = () => (typeof b.order === "string" && ORDER.test(b.order) ? null : "The name of the Order must look like #4 or my-app#4.");
  const name = String(b.order).replace(/^#/, ""); // SIA's own are written without the mark, as in `sia approve 4`
  const confirmed = (what) => (b.confirm === true ? null : `${what} needs the confirmation click.`);
  const done = (error, args) => (error ? { error } : { args });
  /** Words that may be left out: the argument list without them, or with them after `...before`. */
  const maybe = (error, args, text, what, ...before) => (error || isEmpty(text) ? done(error, args) : done(textProblem(text, what), [...args, ...before, text]));
  switch (action) {
    case "answer":
      return done(number() ?? textProblem(b.text, "The answer"), ["answer", String(b.n), b.text]);
    case "accept":
      return maybe(number(), ["accept", String(b.n)], b.note, "The note");
    case "reject":
      return done(number() ?? textProblem(b.reason, "The reason for rejecting"), ["reject", String(b.n), b.reason]);
    case "stop":
      return done(confirmed("Stop"), ["stop"]);
    case "resume":
      return done(number(), ["resume", String(b.n)]);
    case "abandon":
      return done(number() ?? confirmed("Abandon"), ["abandon", String(b.n)]);
    case "approve":
      return maybe(order(), ["approve", name], b.note, "The note", "--note");
    case "drop":
      return maybe(order(), ["order", "drop", name], b.reason, "The reason");
    case "hold":
    case "back":
    case "first":
      return done(order(), ["order", action, name]);
    case "pause":
      if (typeof b.paused !== "boolean") return { error: "Say whether to pause or to go on." };
      return b.paused ? maybe(null, ["pause"], b.why, "The reason") : { args: ["unpause"] };
    default:
      return { error: "Not a command the console runs." };
  }
}

const atPlace = (where) => where ?? "this SIA home";

/**
 * An Order typed into the form: { repo, where, title, body } or { error }. `repo` is the id of one of the places an Order can go
 * to, `where` the place the form showed for it. `moved` with an error: that project's Orders go somewhere else by now.
 */
export function orderRequest(body, places) {
  const b = isObj(body) ? body : {};
  const title = typeof b.title === "string" ? b.title.trim() : "";
  const text = typeof b.body === "string" ? b.body.trim() : "";
  const place = places.find((p) => p.id === b.repo);
  if (!place) return { error: "Choose one of the registered projects." };
  if (place.where !== b.where) return { moved: true, error: `Orders for ${place.name} now go to ${atPlace(place.where)}${b.where === undefined ? "" : `, not to ${atPlace(b.where)}`}. Nothing was filed; choose the project again.` };
  if (!title) return { error: "The Order needs a title." };
  if (/[\r\n]/.test(title)) return { error: "The title must be one line." };
  if (title.length > TITLE_MAX) return { error: `The title is too long (more than ${TITLE_MAX} characters).` };
  if (!text) return { error: "The Order needs a body." };
  if (text.length > ORDER_BODY_MAX) return { error: `The body is too long (more than ${ORDER_BODY_MAX} characters).` };
  return { repo: place.id, where: place.where, title, body: text };
}

/** A place as the form's list holds it: which project, and where its Orders go. One that changes either is another choice. */
export const placeKey = (p) => JSON.stringify([p.id, p.where]);

/** The form's choice: { key, place, label }, `place` null when it is no longer there. It is the first place until the person picks one. */
export function chosenPlace(state) {
  const places = state.data?.places ?? [];
  const key = state.drafts[PLACE] ?? (places.length ? placeKey(places[0]) : "");
  const place = places.find((p) => placeKey(p) === key) ?? null;
  return { key, place, label: placeLabel(place ?? keptPlace(key)) };
}
export const placeLabel = (p) => (p.where === null || p.where === p.name ? p.name : `${p.name} (${p.where})`);
function keptPlace(key) {
  try {
    const [name, where] = JSON.parse(key);
    return { name: String(name), where };
  } catch {
    return { name: key, where: null };
  }
}

const runNumber = (r) => (isObj(r) && typeof r.id === "string" ? Number(/^a-(\d{1,9})$/.exec(r.id)?.[1] ?? NaN) : NaN);
export const isKernelChange = (r) => typeof r.kernel_waiting === "string";

/**
 * Runs whose change to the Kernel waits for a step in a terminal, from the console's data file: [{ n, text }], `text` as the
 * Kernel wrote it. The inbox has no item for them, so nothing there says that they wait.
 */
export function kernelChanges(live) {
  const runs = isObj(live) && Array.isArray(live.runs) ? live.runs : [];
  return runs.filter((r) => !Number.isNaN(runNumber(r)) && r.state === "waiting" && isKernelChange(r)).map((r) => ({ n: runNumber(r), text: r.kernel_waiting }));
}

/**
 * Runs that can be resumed or abandoned, from the console's data file: stopped ones, and waiting ones
 * none of whose questions is still open. A change to the Kernel is not one of them (kernelChanges). `items` is the inbox, or
 * null when it could not be read (then only stopped Runs are listed, because nobody knows whether the answers are in).
 */
export function resumableRuns(live, items) {
  const runs = isObj(live) && Array.isArray(live.runs) ? live.runs : [];
  const inboxKnown = Array.isArray(items) && items.every((it) => it.run !== null);
  const asking = new Set((items ?? []).map((it) => it.run));
  const out = [];
  for (const r of runs) {
    const n = runNumber(r);
    if (Number.isNaN(n)) continue;
    const why = r.state === "stopped" ? "stopped" : r.state === "waiting" && !isKernelChange(r) && inboxKnown && !asking.has(r.id) ? "answered" : null;
    if (why) out.push({ n, id: r.id, why, item: isNumber(r.item) ? r.item : null, title: typeof r.title === "string" ? r.title : "" });
  }
  return out.sort((a, b) => b.n - a.n);
}

/**
 * Orders kept in the home that wait for an approval, from the console's data file: [{ n, title, failed }]. A failed one was
 * approved before; its Run ended without the work done. Approving stays in a terminal.
 */
export function unapprovedOrders(live) {
  const orders = isObj(live) && Array.isArray(live.unapproved) ? live.unapproved : [];
  return orders.filter((o) => isObj(o) && isNumber(o.number)).map((o) => ({ n: o.number, title: typeof o.title === "string" ? o.title : "", failed: o.failed === true }));
}
export const KERNEL_CHANGE = "Kernel change";
/** An Order that waits for its approval: a new one, and one that failed and is not tried again by itself. */
export const APPROVE_KINDS = ["Order to approve", "Failed Order"];
export const orderKind = (o) => APPROVE_KINDS[o.failed ? 1 : 0];
export const QUESTION_ISSUE = "Question issue";

// ---------- the page's panel state ----------

export const initialWaiting = () => ({ available: null, data: null, drafts: {}, confirm: null, busy: false, result: null, notice: "", at: "", lost: "" });

const draftKey = (n) => `reply:${n}`;
const PLACE = "order:place";
const NEEDS_CONFIRM = ["stop", "abandon"];
/** The actions on one inbox item. */
export const ON_ITEM = Object.values(TAKES).flat();
/** The actions on one Order, and the pause: what came to SIA with them. */
export const ON_ORDER = ["approve", "drop", "hold", "back", "first", "pause"];
/** Where on the page an action was clicked, which is where the page says how it went. */
export const placeOf = (action, n) => (ON_ITEM.includes(action) ? `item-${n}` : ["resume", "abandon"].includes(action) ? `run-${n}` : action);
const sameConfirm = (a, b) => a !== null && b !== null && a.action === b.action && a.n === b.n;

/**
 * One click in the panel. Returns the next state and, when the click really asks for something,
 * the request to post: { action, body }. Stop and Abandon only arm a confirmation on the first click;
 * the request goes out on the confirmation button. Nothing but a click reaches this function.
 */
export function clickWaiting(state, click) {
  const action = String(click?.action ?? "");
  const n = click?.n === undefined || click?.n === null || click?.n === "" ? null : Number(click.n);
  const idle = { ...state, confirm: null, notice: "", result: null, at: placeOf(action, n) };
  if (state.busy) return { state, request: null };
  if (action === "cancel") return { state: idle, request: null };
  if (action === "refresh") return { state: idle, request: { action: "list", body: {} } };
  if (NEEDS_CONFIRM.includes(action)) return { state: { ...idle, confirm: { action, n } }, request: null };
  if (action === "confirm") {
    const c = state.confirm;
    if (!c || !NEEDS_CONFIRM.includes(c.action) || !sameConfirm(c, { action: String(click?.of ?? ""), n })) return { state: idle, request: null };
    return { state: idle, request: { action: c.action, body: c.action === "stop" ? { confirm: true } : { n: c.n, confirm: true } } };
  }
  if (action === "order") {
    const d = state.drafts;
    const { place, label } = chosenPlace(state);
    if (!place) return { state: { ...idle, notice: label ? `${label} is no longer a place for Orders. Choose the project again.` : "There is no project to choose." }, request: null };
    const checked = orderRequest({ repo: place.id, where: place.where, title: d["order:title"], body: d["order:body"] }, state.data.places);
    return checked.error ? { state: { ...idle, notice: checked.error }, request: null } : { state: idle, request: { action, body: checked } };
  }
  const text = (state.drafts[draftKey(n)] ?? "").trim();
  let body = { n };
  if (ON_ITEM.includes(action)) {
    const item = state.data?.inbox?.items?.find((it) => it.n === n);
    if (!item || !takesOf(item).includes(action)) return { state: { ...idle, notice: `Item ${n} does not take that action.` }, request: null };
    // The digest says which text was on the page, so that the server can refuse a click on anything else
    body = { n, digest: item.digest, ...(action === "answer" ? { text } : action === "reject" ? { reason: text } : text ? { note: text } : {}) };
  }
  const checked = siaCommand(action, body);
  return checked.error ? { state: { ...idle, notice: checked.error }, request: null } : { state: idle, request: { action, body } };
}

/**
 * The state after the server answered a request: the handled item leaves the list and what the command said is kept.
 * `lost` is why the last listing failed: the items stay on the page, but nobody knows whether they still wait, or what else does.
 */
export function applyWaitingResult(state, request, response) {
  const next = { ...state, busy: false };
  if (request.action === "list") {
    if (!response.ok) return { ...next, lost: response.error ?? "The list could not be read" };
    // The first list settles the form's choice. A later one never moves it: the person may be writing for that project
    const { key } = chosenPlace({ ...next, data: response.data });
    return { ...next, available: true, data: response.data, lost: "", drafts: key ? { ...next.drafts, [PLACE]: key } : next.drafts };
  }
  next.at = placeOf(request.action, request.body?.n);
  if (!response.ok) return { ...next, result: { ok: false, text: response.error ?? "The command failed." } };
  const result = { ok: true, text: response.result ?? "", ...(response.url ? { url: response.url } : {}) };
  const drafts = { ...next.drafts };
  const data = next.data ? { ...next.data } : null;
  const n = request.body?.n;
  if (ON_ITEM.includes(request.action)) {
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

const headline = (it) => (it.kind === "question" ? it.text.split("\n").find((l) => l.trim())?.trim() : it.about) || `Item ${it.n}`;
export const FROM_KEEPER = "From the keeper";
export const FROM_KERNEL = "From the Kernel";
/** Who handed a matter up to the person. */
export const fromWhom = (x) => (x.by === "keeper" ? FROM_KEEPER : FROM_KERNEL);

/**
 * What needs the person, in short: the one source for the menu's count, Home, Factory's and Needs you's figures and the heading
 * "Waiting on you":
 *   state: "loading" | "offline" (there never was a local server) | "lost" (there was a list, and it cannot be read again) | "setup" (no `sia` command can run yet) | "ok"
 *   items: open inbox items, then what the keeper or the Kernel handed up, then Orders to approve, then open question issues, each { kind, from, text }; count is how many. When lost, these are the last ones known
 *   resumable: how many Runs are stopped, or have all their answers and can go on
 *   problem: every part that could not be read, and why ("" when all was), so that nothing reads as "nothing waits" by mistake
 * `page` is what the page itself knows of the data: `loading`, it has not been read once; `serverDown`, nothing answers, before the
 * list's own next poll finds out; `gap`, some of the records are missing, and Orders to approve and stopped Runs come from them.
 */
export function needsSummary(state, { loading = false, serverDown = false, gap = false } = {}) {
  const d = state.data;
  if (state.available === false) return { state: "offline", count: 0, items: [], resumable: 0, problem: "" };
  if (!d || loading) return { state: "loading", count: 0, items: [], resumable: 0, problem: "" };
  const items = [
    ...(d.inbox?.items ?? []).map((it) => ({ kind: kindOf(it, "Other"), from: [it.run && `Run ${it.run}`, it.order].filter(Boolean).join(" · "), text: headline(it) })),
    ...(d.inbox?.handedUp ?? []).map((x) => ({ kind: fromWhom(x), from: x.number ? `#${x.number}` : "", text: x.marked === true ? x.text.split("\n")[0] : x.text })),
    ...(d.kernel ?? []).map((c) => ({ kind: KERNEL_CHANGE, from: `Run ${c.n}`, text: c.text })),
    ...(d.orders ?? []).map((o) => ({ kind: orderKind(o), from: `#${o.n}`, text: o.title })),
    ...(d.questions?.list ?? []).map((q) => ({ kind: QUESTION_ISSUE, from: `#${q.number}`, text: q.title })),
  ];
  const known = { count: items.length, items, resumable: d.runs?.length ?? 0 };
  if (state.lost || serverDown) return { state: "lost", ...known, problem: state.lost || "The local server does not answer" };
  if (d.setup) return { state: "setup", ...known, problem: "" };
  const records = d.home?.local === false ? "Which Runs are stopped or can go on" : "Orders to approve, and Runs that are stopped or can go on,";
  const problems = [
    d.inbox?.error && `The inbox could not be read: ${d.inbox.error}`,
    d.inbox?.old && OLD_SIA,
    d.questions?.error && `Question issues could not be read: ${d.questions.error}`,
    d.runsError ? `${records} could not be read: ${d.runsError}` : gap && `${records} are not known in full, because some of SIA's records could not be read.`,
  ];
  return { state: "ok", ...known, problem: problems.filter(Boolean).join(" ") };
}

/** How many things wait, as a figure: "3", "3+" when a part could not be read, null when nobody knows. */
export function needsFigure({ state, count, problem }) {
  const whole = state === "ok" && !problem;
  if (state !== "ok" && state !== "setup") return null;
  return whole ? String(count) : count ? `${count}+` : null;
}

/** The same in words, for the menu and the heading "Waiting on you". "" when there is no list to speak of. */
export function needsCount(needs) {
  const figure = needsFigure(needs);
  if (figure === null) return needs.state === "lost" || needs.problem ? "unknown" : "";
  return figure === "0" ? "clear" : `${figure} open`;
}

/** What a confirmation says will happen, before the second click. */
export function confirmText(confirm) {
  if (confirm?.action === "stop") return "Stop SIA? This runs `sia stop`: Runs in progress stop where they are, and nothing continues until you resume it.";
  if (confirm?.action === "abandon") return `Abandon Run ${confirm.n}? This runs \`sia abandon ${confirm.n}\`: the Run ends for good and its work is not delivered. This cannot be undone.`;
  return "";
}
