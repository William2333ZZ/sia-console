import { buildConsole, resolveSource, validateData, toggleSelection, clearSelection, pickRun } from "./model.js";
import { renderConsole, renderAgencyFilter, renderChatLog, renderChatPending, renderNotices, renderWaiting } from "./render.js";
import { renderHomeNeeds, renderNav, renderNoLines, renderNow, renderRun, renderRuns, renderSteps } from "./pages.js";
import { ICONS } from "./icons.js";
import { PAGES, parseRoute } from "./route.js";
import { factoryNow, firstSteps } from "./home.js";
import { listRuns } from "./runs.js";
import { focusKeyOf } from "./focus.js";
import { initialWaiting, clickWaiting, applyWaitingResult, needsSummary } from "./waiting.js";
import { applyChatEvent, replaceCard } from "./chat.js";
import { loadTheme, saveTheme, toggleTheme, themeButton } from "./theme.js";

export const POLL_MS = 5000;
/** Blocks that take no room when they are empty. */
const HIDE_EMPTY = ["banner", "notices", "detail", "pipelines", "results-filter", "lines-filter", "no-lines", "steps", "home-needs"];

let selection = {};
let runId = null; // the Run selected on Factory; only the same segment again or Esc clears it, the 5 s refresh does not
let route = parseRoute(location.hash);
let lastText = null; // the raw text read last time; unchanged means no new sample fetch and no new validation
let lastSource = null;
let lastData = null;
let lastLive = null; // the factory's own data read last: once a factory was seen, no failure turns it into "none"
let vm = null; // the view model painted last; null until the first data
const painted = {}; // the HTML last written per block; an unchanged block is left alone

const slotOf = (key) => document.querySelector(`[data-slot="${key}"]`);

/** Writes the blocks whose HTML changed. */
function write(html) {
  for (const [key, value] of Object.entries(html)) {
    if (painted[key] === value) continue;
    const el = slotOf(key);
    if (!el) continue;
    const active = el.contains(document.activeElement) ? document.activeElement : null;
    const again = active ? focusKeyOf(active, CSS.escape) : null;
    el.innerHTML = value;
    painted[key] = value;
    if (HIDE_EMPTY.includes(key)) el.hidden = value === "";
    if (again) el.querySelector(again)?.focus({ preventScroll: true });
  }
}

/** Measures the axis width and tick font size, so that renderConsole can make room for "Now" in pixels. */
function measureAxis() {
  const slot = slotOf("timeline");
  const ticks = slot?.querySelector(".ticks");
  if (ticks) return { axisPx: ticks.getBoundingClientRect().width, fontPx: parseFloat(getComputedStyle(ticks).fontSize) };
  return { axisPx: slot ? slot.clientWidth : 0, fontPx: 0 };
}

function paint(retry = true) {
  if (lastSource === null) return;
  const measure = measureAxis();
  vm = buildConsole(lastData, { selection, source: lastSource, runId, clock: Date.now() });
  const html = renderConsole(vm, measure);
  const agencies = renderAgencyFilter(vm);
  write({
    ...html,
    notices: renderNotices(vm.notices, route.page),
    runs: renderRuns(vm, listRuns(vm.runs, route.show)),
    run: route.run ? renderRun(vm, route.run) : "",
    "results-filter": agencies,
    "lines-filter": vm.pipelines ? agencies : "",
    "no-lines": html.pipelines ? "" : renderNoLines(),
  });
  paintSummaries();
  // The first paint has no axis to measure; paint again if the width turned out different
  const after = measureAxis();
  if (retry && Math.abs(after.axisPx - measure.axisPx) > 1) paint(false);
}

/** The icon bar and Home's short lines: they sum up the data, the "Waiting on you" list and the chat, so a change in any of them repaints them. */
function paintSummaries() {
  const needs = needsSummary(waiting, vm?.source.serverDown);
  const steps = firstSteps({ vm, waiting, chat });
  const home = waiting.data?.home ?? null;
  write({
    nav: renderNav(route, { needs, hasLines: Boolean(vm && (vm.line || vm.pipelines)) }),
    now: renderNow(vm && factoryNow(vm, waiting.data)),
    "home-needs": steps && needs.state === "setup" ? "" : renderHomeNeeds(needs),
    steps: renderSteps(steps, home),
  });
}

// ---- Pages: the address after "#" says which one is shown ----
history.scrollRestoration = "manual"; // the browser cannot restore a position on a page that is still hidden
const scrolls = new Map(); // address -> where the reader was, for the back button
let shownHash = location.hash;
let freshVisit = false; // a followed link starts at the top; the back button returns to where the reader was

function showPage() {
  const page = route.run ? "run" : route.page;
  for (const el of document.querySelectorAll("[data-page]")) el.hidden = el.dataset.page !== page;
  document.title = `${route.run || PAGES.find((p) => p.id === route.page).label} · SIA console`;
}

globalThis.addEventListener("hashchange", () => {
  const before = route;
  scrolls.set(shownHash, scrollY);
  shownHash = location.hash;
  route = parseRoute(location.hash);
  showPage();
  if (vm) paint();
  else paintSummaries();
  const samePage = before.page === route.page && before.run === route.run; // another tab of the same list
  if (!samePage) {
    scrollTo(0, freshVisit ? 0 : (scrolls.get(shownHash) ?? 0));
    document.querySelector("[data-page]:not([hidden]) h1")?.focus({ preventScroll: true });
  }
  freshVisit = false;
});

let resizeTimer = 0;
globalThis.addEventListener("resize", () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => paint(), 100);
});

async function fetchJson(url) {
  const res = await fetch(`${url}?t=${Date.now()}`, { cache: "no-store" });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const text = await res.text();
  try {
    return { text, json: JSON.parse(text) };
  } catch (err) {
    // Read but not valid JSON: told apart from "cannot read".
    return { text, json: null, parseError: err.message };
  }
}

async function tick() {
  let live = null;
  let liveError = "";
  let liveParseError = "";
  let text = "";
  try {
    const r = await fetchJson("./data/live.json");
    live = r.json;
    text = r.text;
    liveParseError = r.parseError ?? "";
  } catch (err) {
    liveError = err.message;
    text = `error:${err.message}`;
  }
  // Repaint even when nothing changed: the data's age is counted from now, and only that line changes
  if (text === lastText) return paint();
  let sample = null;
  let sampleFailed = false;
  // The sample is read only when live is unusable and no factory was seen.
  if (lastLive === null && (liveError || liveParseError || !validateData(live).ok)) {
    try {
      const r = await fetchJson("./data/sample.json");
      if (r.parseError) throw new Error(`malformed: ${r.parseError}`);
      sample = r.json;
    } catch (err) {
      sampleFailed = true;
      console.warn("Cannot read the sample data either:", err.message);
    }
  }
  const { data, source } = resolveSource({ live, liveError, liveParseError, sample, last: lastLive });
  const serverBack = lastSource?.serverDown && !source.serverDown;
  if (source.contact === "live") lastLive = data;
  // With no sample, the text is not remembered, so the next poll retries.
  lastText = sampleFailed ? null : text;
  lastData = data;
  lastSource = source;
  if (source.warnings.length) console.warn("Data check:", ...source.warnings);
  paint();
  if (serverBack && waiting.available && !waiting.busy) requestWaiting({ action: "list", body: {} });
}

let theme = loadTheme(globalThis.localStorage);
function applyTheme() {
  document.documentElement.dataset.theme = theme;
  const btn = document.getElementById("theme-toggle");
  if (!btn) return;
  const b = themeButton(theme);
  btn.innerHTML = `${theme === "light" ? ICONS.sun : ICONS.moon}<span class="rail-label">${b.text}</span>`;
  btn.setAttribute("aria-label", b.label);
  btn.setAttribute("aria-pressed", String(b.pressed));
}
applyTheme();

// ---- Chat with leader: only when the page is served by the local server (npm start) ----
let chat = { available: null, leader: true, messages: [], pending: null, busyCards: new Set(), notice: "" };
let chatFrame = 0;

function paintChat() {
  chatFrame = 0;
  write({ "chat-log": renderChatLog(chat), "chat-pending": renderChatPending(chat.pending) });
  slotOf("chat-log").setAttribute("aria-busy", String(chat.pending !== null));
  const notice = slotOf("chat-notice");
  notice.textContent = chat.notice;
  notice.hidden = !chat.notice;
  const silent = chat.available === false || !chat.leader;
  document.getElementById("chat-form").hidden = silent;
  slotOf("home-about").hidden = silent;
  const send = document.getElementById("chat-send");
  send.disabled = chat.available !== true || chat.pending !== null;
  send.textContent = chat.pending ? "leader is replying…" : "Send";
  paintSummaries();
}
// At the bottom, new content or a reflow keeps the newest message in view; scrolled up, it is left alone.
let chatStick = true;
const chatScroller = slotOf("chat-scroll");
chatScroller?.addEventListener("scroll", () => {
  chatStick = chatScroller.scrollHeight - chatScroller.scrollTop - chatScroller.clientHeight < 48;
});
if (chatScroller && globalThis.ResizeObserver) {
  const keep = new ResizeObserver(() => {
    if (chatStick) chatScroller.scrollTop = chatScroller.scrollHeight;
  });
  for (const key of ["chat-log", "chat-pending"]) keep.observe(slotOf(key));
}
const paintChatSoon = () => {
  chatFrame ||= requestAnimationFrame(paintChat);
};

const postJson = (url, body) => fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

/** Reads the chat log; while leader is replying (after a page reload, say) reads again every 1.5 s. Local server only, no model call. */
async function loadChat() {
  try {
    const res = await fetch("./api/chat", { cache: "no-store" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const v = await res.json();
    chat = { ...chat, available: true, leader: v.leader, messages: v.messages, pending: v.busy ? { raw: v.partial } : null };
    if (v.busy) setTimeout(loadChat, 1500);
  } catch {
    if (chat.available !== true) chat = { ...chat, available: false };
  }
  paintChatSoon();
}

async function sendChat(text, input) {
  chatStick = true;
  chat = { ...chat, pending: { raw: "" }, notice: "" };
  paintChatSoon();
  let accepted = false;
  try {
    const res = await postJson("./api/chat", { text });
    if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? `HTTP ${res.status}`);
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buf = "";
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      for (let i = buf.indexOf("\n"); i >= 0; i = buf.indexOf("\n")) {
        const event = JSON.parse(buf.slice(0, i));
        buf = buf.slice(i + 1);
        accepted ||= event.type === "owner";
        chat = applyChatEvent(chat, event);
        paintChatSoon();
      }
    }
    if (chat.pending) throw new Error("Lost the connection to the server. Reload to see whether leader replied.");
  } catch (err) {
    chat = { ...chat, pending: null, notice: accepted ? err.message : `Not sent: ${err.message}` };
    if (!accepted && !input.value) input.value = text;
  }
  paintChatSoon();
}

async function actOnCard(action, id) {
  if (chat.busyCards.has(id)) return;
  chat = { ...chat, busyCards: new Set([...chat.busyCards, id]), notice: "" };
  paintChatSoon();
  try {
    const res = await postJson(`./api/proposals/${encodeURIComponent(id)}/${action}`, {});
    const out = await res.json().catch(() => ({}));
    if (out.proposal) chat = { ...chat, messages: replaceCard(chat.messages, res.ok ? out.proposal : { ...out.proposal, error: out.proposal.error ?? out.error }) };
    else if (!res.ok) chat = { ...chat, notice: out.error ?? `HTTP ${res.status}` };
  } catch (err) {
    chat = { ...chat, notice: `Cannot reach the local server: ${err.message}` };
  }
  chat = { ...chat, busyCards: new Set([...chat.busyCards].filter((x) => x !== id)) };
  paintChatSoon();
}

// ---- Waiting on you: the inbox, Stop / Resume / Abandon, placing an Order. Only clicks start anything. ----
export const WAITING_POLL_MS = 30000;
let waiting = initialWaiting();
let waitingPainted = null;

function paintWaiting() {
  paintSummaries();
  const slot = slotOf("waiting");
  const html = renderWaiting(waiting);
  if (html === waitingPainted) return;
  const active = slot.contains(document.activeElement) ? document.activeElement : null;
  const key = active?.dataset?.wDraft
    ? `[data-w-draft="${CSS.escape(active.dataset.wDraft)}"]`
    : active?.dataset?.w
      ? `[data-w="${CSS.escape(active.dataset.w)}"]${active.dataset.n ? `[data-n="${CSS.escape(active.dataset.n)}"]` : ""}`
      : null;
  const caret = active?.dataset?.wDraft && active.tagName !== "SELECT" ? [active.selectionStart, active.selectionEnd] : null;
  slot.innerHTML = html;
  waitingPainted = html;
  const again = key ? slot.querySelector(key) : null;
  if (again && !again.disabled) {
    again.focus();
    if (caret) again.setSelectionRange(caret[0], caret[1]);
  }
}

async function requestWaiting(request) {
  waiting = { ...waiting, busy: request.action !== "list" };
  paintWaiting();
  let response;
  try {
    const res = await postJson(`./api/waiting/${request.action}`, request.body);
    const out = await res.json().catch(() => null);
    if (request.action === "list" && !res.ok && waiting.available !== true) {
      // The page is not served by the local server (a static server has no such endpoint)
      waiting = { ...waiting, busy: false, available: false };
      return paintWaiting();
    }
    response = res.ok ? { ok: true, data: out, result: out?.result, url: out?.url } : { ok: false, error: out?.error ?? `HTTP ${res.status}` };
  } catch (err) {
    if (request.action === "list" && waiting.available !== true) {
      waiting = { ...waiting, busy: false, available: false };
      return paintWaiting();
    }
    response = { ok: false, error: `The local server did not answer: ${err.message}` };
  }
  waiting = applyWaitingResult(waiting, request, response);
  paintWaiting();
  if (request.action !== "list") requestWaiting({ action: "list", body: {} });
}

async function pollWaiting() {
  if (!waiting.busy) await requestWaiting({ action: "list", body: {} });
  if (waiting.available !== false) setTimeout(pollWaiting, WAITING_POLL_MS);
}

document.addEventListener("input", (e) => {
  const key = e.target?.dataset?.wDraft;
  if (!key) return;
  waiting = { ...waiting, drafts: { ...waiting.drafts, [key]: e.target.value } };
  // The page already shows this value: record the HTML without repainting, so typing is not interrupted
  waitingPainted = renderWaiting(waiting);
});

const chatForm = document.getElementById("chat-form");
const chatInput = document.getElementById("chat-input");
chatForm?.addEventListener("submit", (e) => {
  e.preventDefault();
  const text = chatInput.value.trim();
  if (!text || chat.pending || chat.available !== true) return;
  chatInput.value = "";
  sendChat(text, chatInput);
});
chatInput?.addEventListener("keydown", (e) => {
  // Enter while an input method is composing does not send
  if (e.key !== "Enter" || e.shiftKey || e.isComposing || e.keyCode === 229) return;
  e.preventDefault();
  chatForm.requestSubmit();
});

document.addEventListener("click", (e) => {
  const link = e.target.closest?.('a[href^="#/"]');
  freshVisit = Boolean(link) && link.hash !== location.hash;
  const wBtn = e.isTrusted ? e.target.closest?.('[data-slot="waiting"] button[data-w]') : null;
  if (wBtn) {
    if (wBtn.disabled) return;
    const { state, request } = clickWaiting(waiting, { action: wBtn.dataset.w, n: wBtn.dataset.n, of: wBtn.dataset.of });
    waiting = state;
    paintWaiting();
    if (request) requestWaiting(request);
    return;
  }
  const cardBtn = e.isTrusted ? e.target.closest?.("button[data-file], button[data-discard]") : null;
  if (cardBtn) {
    if (!cardBtn.disabled) actOnCard(cardBtn.dataset.file ? "file" : "discard", cardBtn.dataset.file ?? cardBtn.dataset.discard);
    return;
  }
  if (e.target.closest?.("#theme-toggle")) {
    theme = toggleTheme(theme);
    saveTheme(globalThis.localStorage, theme);
    applyTheme();
    return;
  }
  const seg = e.target.closest?.(".seg[data-run]");
  if (seg) {
    runId = pickRun(runId, seg.dataset.run);
    paint();
    return;
  }
  const btn = e.target.closest?.("button[data-group], button[data-clear]");
  if (!btn || btn.disabled) return;
  selection = btn.dataset.clear ? clearSelection() : toggleSelection(selection, btn.dataset.group, btn.dataset.value);
  paint();
});

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && runId !== null) {
    runId = null;
    paint();
    return;
  }
  const seg = e.target.closest?.(".seg[data-run]");
  if (seg && (e.key === "Enter" || e.key === " ")) {
    e.preventDefault();
    runId = pickRun(runId, seg.dataset.run);
    paint();
  }
});

async function loop() {
  try {
    await tick();
  } catch (err) {
    console.warn("Refresh failed:", err.message);
  }
  setTimeout(loop, POLL_MS);
}

showPage();
paintSummaries();
loop();
loadChat();
pollWaiting();
