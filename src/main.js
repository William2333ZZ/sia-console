import { buildConsole, resolveSource, toggleSelection, clearSelection } from "./model.js";
import { RANGE_MINUTES, renderConsole, renderAgencyFilter, renderChatLog, renderChatPending, renderNotices, renderWaiting } from "./render.js";
import { RUNS_FIRST, RUNS_MORE, renderFactoryFigures, renderFirstRun, renderHomeDir, renderHomeNeeds, renderLatest, renderNav, renderNeedsFigures, renderNow, renderProject, renderProjects, renderProjectsFigures, renderRun, renderRunPicks, renderRuns, renderRunsCount, renderRunsFigures, renderSteps } from "./pages.js";
import { PAGES, parseRoute } from "./route.js";
import { factoryNow, figures, firstRun, firstSteps } from "./home.js";
import { FIND_ALL, listRuns, pickFrom } from "./runs.js";
import { SIA_ITSELF, applyLook, newLook } from "./projects.js";
import { focusPath } from "./focus.js";
import { initialWaiting, clickWaiting, applyWaitingResult, needsSummary } from "./waiting.js";
import { applyChatEvent, replaceCard } from "./chat.js";
import { door } from "./key.js";
import { loadTheme, themeCookie, toggleTheme, themeButton } from "./theme.js";

export const POLL_MS = 5000;
/** Blocks that take no room when they are empty. */
const HIDE_EMPTY = ["lines", "pipelines", "banner", "notices", "filters", "range", "seats", "results-filter", "lines-filter", "runs-picks", "home-needs", "first-run", "steps", "latest"];

// ---- The key: it comes with the link, after "#", and leaves the address bar before anything else happens ----
let locked = null; // the server does not know this page: { why, login }
const { ask, take } = door({
  fetch: globalThis.fetch.bind(globalThis),
  storage: () => globalThis.localStorage,
  pause: () => new Promise((ok) => setTimeout(ok, 1000)),
  onLock(next) {
    locked = next;
    showPage();
  },
});
function takeKey() {
  if (take(location.hash)) history.replaceState(null, "", "#/");
}
takeKey();

let selection = {};
let range = null; // minutes of the window that the timeline shows; null is all of it
let find = FIND_ALL; // what the person looks for among the Runs
let runsShown = RUNS_FIRST;
let route = parseRoute(location.hash);
let lastText = null; // the raw text read last time; unchanged means no new validation
let lastSource = null;
let lastData = null;
let lastLive = null; // the factory's own data read last: once a factory was seen, no failure turns it into "none"
let vm = null; // the view model painted last; null until the first data
const painted = {}; // the HTML last written per block; an unchanged block is left alone

const slotOf = (key) => document.querySelector(`[data-slot="${key}"]`);

/** Gives the keyboard focus to the first of these that is in the block and can take it, else to the page's title. */
function refocus(el, path) {
  for (const selector of path) {
    el.querySelector(selector)?.focus({ preventScroll: true });
    if (el.contains(document.activeElement)) return;
  }
  pageTitle()?.focus({ preventScroll: true });
}

/** Writes the blocks whose HTML changed. The keyboard focus, and the caret in a draft, stay where they were; what is gone leaves the focus close by. */
function write(html) {
  for (const [key, value] of Object.entries(html)) {
    if (painted[key] === value) continue;
    const el = slotOf(key);
    if (!el) continue;
    const active = el.contains(document.activeElement) ? document.activeElement : null;
    const path = active ? focusPath(active, CSS.escape) : null;
    const caret = active?.dataset.wDraft && active.tagName !== "SELECT" ? [active.selectionStart, active.selectionEnd] : null;
    el.innerHTML = value;
    painted[key] = value;
    if (HIDE_EMPTY.includes(key)) el.hidden = value === "";
    if (path) refocus(el, path);
    if (caret && document.activeElement.id === active.id) document.activeElement.setSelectionRange(...caret);
  }
}

/** Measures the axis width and tick font size, so that renderConsole can make room for "Now" in pixels. */
function measureAxis() {
  const slot = slotOf("timeline");
  const tick = slot.querySelector(".ftick");
  if (tick) return { axisPx: tick.parentElement.getBoundingClientRect().width, fontPx: parseFloat(getComputedStyle(tick).fontSize) };
  return { axisPx: slot.clientWidth, fontPx: 0 };
}

function paint(retry = true) {
  if (lastSource === null) return;
  const measure = measureAxis();
  vm = buildConsole(lastData, { selection, source: lastSource, range, clock: Date.now() });
  const agencies = renderAgencyFilter(vm);
  write({
    ...renderConsole(vm, measure),
    notices: renderNotices(vm.notices, route.page),
    "results-filter": agencies,
    "lines-filter": vm.pipelines ? agencies : "",
    dateline: vm.day ?? "",
  });
  linkRun();
  paintRuns();
  paintSummaries();
  // The first paint has no axis to measure; paint again if the width turned out different
  const after = measureAxis();
  if (retry && Math.abs(after.axisPx - measure.axisPx) > 1) paint(false);
}

function paintRuns() {
  if (!vm) return;
  const list = listRuns(vm.runs, route.show, find);
  write({ "runs-figures": renderRunsFigures(vm), "runs-count": renderRunsCount(vm, list, runsShown), "runs-picks": renderRunPicks(pickFrom(vm.runs), find), runs: renderRuns(vm, list, runsShown) });
}

/** What the page knows of the data, for everything that says what waits for the person. */
const pageFacts = () => (vm ? { serverDown: vm.source.serverDown, gap: vm.gap } : { loading: true });
const waitingPage = () => renderWaiting(waiting, pageFacts());

/** What reads the data, the "Waiting on you" list and the chat together: a change in any of them repaints it. */
function paintSummaries() {
  const needs = needsSummary(waiting, pageFacts());
  const figs = figures(vm, needs);
  const steps = firstSteps({ vm, waiting, chat });
  const home = waiting.data?.home ?? null;
  const first = firstRun(vm, { program: home?.program, sia: home?.sia, leader: chat.available !== false && chat.leader });
  write({
    "home-dir": renderHomeDir(home),
    nav: renderNav(route, { needs, figs, vm }),
    now: renderNow(vm, vm && factoryNow(vm, waiting.data), figs),
    "home-needs": steps && needs.state === "setup" ? "" : renderHomeNeeds(needs),
    "first-run": renderFirstRun(first),
    latest: first ? "" : renderLatest(vm), // the first Run tells it whole
    steps: renderSteps(steps, home),
    "factory-figures": renderFactoryFigures(figs),
    "needs-figures": renderNeedsFigures(needs, figs),
    waiting: waitingPage(),
    run: vm && route.run ? renderRun(vm, route.run, waiting.lost ? null : waiting.data) : "",
    "projects-figures": vm ? renderProjectsFigures(vm) : "",
    projects: vm ? renderProjects(vm, home) : "",
    project: projectPage(),
  });
}

// ---- One project: its worktrees, read again every few seconds while its page is open and on the screen ----
let look = newLook();
let looking = false;
const filesOpen = new Set(); // the Runs whose files are all shown

const projectPage = () => (vm && route.project ? renderProject(vm, route.project, look, waiting.lost ? null : waiting.data, filesOpen, waiting.data?.home ?? null) : "");

async function lookAtProject() {
  const { project } = route;
  if (look.project !== project) {
    look = newLook(project);
    filesOpen.clear();
  }
  const known = project === SIA_ITSELF || vm?.projects.includes(project);
  if (!known || looking || look.state === "none" || document.visibilityState === "hidden") return;
  looking = true;
  let answer;
  try {
    const res = await ask("./api/worktrees", { body: { project }, waits: true });
    answer = { status: res.status, body: await res.json().catch(() => null) };
  } catch {
    answer = { status: 0, body: { error: "the local server did not answer" } };
  }
  looking = false;
  if (route.project !== project) return void lookAtProject(); // the person went on to another one meanwhile
  look = applyLook(look, answer);
  write({ project: projectPage() });
}

slotOf("project").addEventListener(
  "toggle",
  (e) => {
    const { files } = e.target.dataset;
    if (!files) return;
    if (e.target.open) filesOpen.add(files);
    else filesOpen.delete(files);
    painted.project = projectPage(); // the page shows it already: the HTML is recorded without a repaint
  },
  true,
);

// ---- The bars of one Run light up together, so that its way over the Seats can be followed ----
let linkedRun = "";
function linkRun() {
  const map = slotOf("timeline").querySelector(".fmap");
  if (!map) return;
  const bars = [...map.querySelectorAll(".fbar")];
  for (const bar of bars) bar.classList.toggle("is-linked", linkedRun !== "" && bar.dataset.run === linkedRun);
  map.classList.toggle("is-hovering", bars.some((bar) => bar.classList.contains("is-linked")));
}
for (const type of ["pointerover", "pointerleave", "focusin", "focusout"])
  slotOf("timeline").addEventListener(type, (e) => {
    const run = type === "pointerover" || type === "focusin" ? (e.target.closest(".fbar")?.dataset.run ?? "") : "";
    if (run === linkedRun) return;
    linkedRun = run;
    linkRun();
  });

// ---- Pages: the address after "#" says which one is shown ----
history.scrollRestoration = "manual"; // the browser cannot restore a position on a page that is still hidden
const scrolls = new Map(); // address -> where the reader was, for the back button
let shownHash = location.hash;
let freshVisit = false; // a followed link starts at the top; the back button returns to where the reader was

const pageTitle = () => document.querySelector("[data-page]:not([hidden]) h1");

function showPage() {
  const page = locked ? "locked" : route.run ? "run" : route.project ? "project" : route.page;
  slotOf("locked").textContent = locked?.why ?? "";
  document.getElementById("log-in").hidden = !locked?.login;
  for (const el of document.querySelectorAll("[data-unlocked]")) el.hidden = locked !== null; // what would grow old meanwhile
  for (const el of document.querySelectorAll("[data-page]")) el.hidden = el.dataset.page !== page;
  document.title = `${locked ? "Locked" : route.run || route.project || PAGES.find((p) => p.id === route.page).label} · SIA console`;
}

globalThis.addEventListener("hashchange", () => {
  takeKey(); // the link put into a tab that has this address already
  const before = route;
  scrolls.set(shownHash, scrollY);
  shownHash = location.hash;
  route = parseRoute(location.hash);
  showPage();
  if (before.show !== route.show) runsShown = RUNS_FIRST;
  lookAtProject();
  if (vm) paint();
  else paintSummaries();
  const samePage = before.page === route.page && before.run === route.run && before.project === route.project; // another tab of the same list
  if (!samePage) {
    scrollTo(0, freshVisit ? 0 : (scrolls.get(shownHash) ?? 0));
    pageTitle()?.focus({ preventScroll: true });
  }
  freshVisit = false;
});

let resizeTimer = 0;
globalThis.addEventListener("resize", () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => paint(), 100);
});

async function fetchJson(url) {
  const res = await ask(`${url}?t=${Date.now()}`);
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
  const { data, source } = resolveSource({ live, liveError, liveParseError, last: lastLive });
  const serverBack = lastSource?.serverDown && !source.serverDown;
  if (source.contact === "live") lastLive = data;
  lastText = text;
  lastData = data;
  lastSource = source;
  if (source.warnings.length) console.warn("Data check:", ...source.warnings);
  paint();
  if (serverBack && waiting.available && !waiting.busy) requestWaiting({ action: "list", body: {} });
}

let theme = loadTheme(document.cookie);
function applyTheme() {
  document.documentElement.dataset.theme = theme;
  const button = document.getElementById("theme-toggle");
  const { text, label } = themeButton(theme);
  button.textContent = text;
  button.setAttribute("aria-label", label);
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
  for (const key of ["home-about", "chat-about"]) slotOf(key).hidden = silent;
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

/** Reads the chat log; while leader is replying (after a page reload, say) reads again every 1.5 s. Local server only, no model call. */
async function loadChat() {
  try {
    const res = await ask("./api/chat");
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
    const res = await ask("./api/chat", { body: { text } });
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
    const res = await ask(`./api/proposals/${encodeURIComponent(id)}/${action}`, { body: {} });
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

/**
 * Brings the person to how their click went when that stands above the list, because the place they clicked is gone. Whoever
 * types an answer by then is left alone. False when it does not stand there.
 */
function showSaid() {
  const el = document.getElementById("waiting-said");
  if (el && !document.activeElement?.dataset.wDraft) {
    el.scrollIntoView({ block: "nearest" });
    el.focus({ preventScroll: true });
  }
  return el !== null;
}

async function requestWaiting(request) {
  waiting = { ...waiting, busy: request.action !== "list" };
  paintSummaries();
  let response;
  try {
    const res = await ask(`./api/waiting/${request.action}`, { body: request.body, waits: request.action === "list" });
    const out = await res.json().catch(() => null);
    if (request.action === "list" && !res.ok && waiting.available !== true) {
      // The page is not served by the local server (a static server has no such endpoint)
      waiting = { ...waiting, busy: false, available: false };
      return paintSummaries();
    }
    response = res.ok ? { ok: true, data: out, result: out?.result, url: out?.url } : { ok: false, error: out?.error ?? `HTTP ${res.status}` };
  } catch (err) {
    if (request.action === "list" && waiting.available !== true) {
      waiting = { ...waiting, busy: false, available: false };
      return paintSummaries();
    }
    response = { ok: false, error: `The local server did not answer: ${err.message}` };
  }
  waiting = applyWaitingResult(waiting, request, response);
  paintSummaries();
  if (request.action === "list") return;
  const shown = showSaid();
  await requestWaiting({ action: "list", body: {} });
  if (!shown) showSaid();
}

async function pollWaiting() {
  if (!waiting.busy) await requestWaiting({ action: "list", body: {} });
  if (waiting.available !== false) setTimeout(pollWaiting, WAITING_POLL_MS);
}

document.addEventListener("input", (e) => {
  const { wDraft, find: looksFor } = e.target.dataset;
  if (wDraft) {
    waiting = { ...waiting, drafts: { ...waiting.drafts, [wDraft]: e.target.value } };
    // The page already shows this value: record the HTML without repainting, so typing is not interrupted
    painted.waiting = waitingPage();
  }
  if (looksFor) {
    find = { ...find, [looksFor]: e.target.value };
    runsShown = RUNS_FIRST;
    paintRuns();
  }
});

/** Copies the command beside the button. It only reaches the clipboard; the person runs it in a terminal. */
async function copyCommand(button) {
  const code = button.parentElement.querySelector("code");
  try {
    await navigator.clipboard.writeText(code.textContent);
    if (button.textContent === "Copied") return;
    const words = button.innerHTML;
    button.textContent = "Copied";
    setTimeout(() => (button.innerHTML = words), 1500);
  } catch {
    // No clipboard here: the command is left selected, ready to copy by hand
    getSelection().selectAllChildren(code);
  }
}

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
    paintSummaries();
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
    document.cookie = themeCookie(theme);
    applyTheme();
    return;
  }
  if (e.target.closest?.("#skip")) {
    pageTitle()?.focus();
    return;
  }
  const btn = e.target.closest?.("button[data-group], button[data-clear], button[data-range], button[data-more], button[data-copy]");
  if (!btn) return;
  const { group, value, clear, range: minutes, more, copy } = btn.dataset;
  if (copy) return void copyCommand(btn);
  if (more) {
    runsShown += RUNS_MORE;
    return paintRuns();
  }
  if (minutes) range = Number(minutes) === RANGE_MINUTES ? RANGE_MINUTES : null;
  if (group) selection = toggleSelection(selection, group, value);
  if (clear) selection = clearSelection();
  paint();
});

async function loop() {
  try {
    await tick();
  } catch (err) {
    console.warn("Refresh failed:", err.message);
  }
  lookAtProject();
  setTimeout(loop, POLL_MS);
}
document.addEventListener("visibilitychange", lookAtProject);

showPage();
paintSummaries();
loop();
loadChat();
pollWaiting();
