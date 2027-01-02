// The window: where the person is, what is open above it, and everything they do. The views only say what it looks like, and the store
// (src/store.js) knows what SIA has. Only this file and morph.js touch the page.
import { FIRST_TESTS, needsYou, neverIn, knowsWaits, draft, onceMore, nextStep, nameOf, sawOf, whatWaits, issueOf, standsFor } from "./work.js";
import { createStore, UNDO_MS } from "./store.js";
import { door } from "./key.js";
import { stateFrom } from "./state.js";
import { cookieIn, cookieOf, themeIn, tellIn, visitBefore, newSince, unsentIn, hasUnsent, keepUnsent, leave, leftIn } from "./kept.js";
import { morph } from "./morph.js";
import { esc, link, find, keyOf, short, isLive, HERE_ONLY, TRIES_NOW } from "./parts.js";
import { allMoves, movesOf, inRow, may, wayBack, decidedOn, COMMANDS, STARTS, onward, following, shown } from "./buttons.js";
import { shell, locked, route, nameAt } from "./shell.js";
import { moment } from "./meters.js";
import { SIA_ITSELF } from "./projects.js";
import * as over from "./over.js";
import { answered, begin, given, heard as saidOf, isBusy, isDone, isOpen, isUntested, known, next, rewrite, takes, unheard, written } from "./connect.js";
import { NO_TESTS, onboard } from "./waiting.js";
import { NOTHING_YET, noticeOf, seenThere, whatIsNew } from "./tell.js";
import { anew, draftOf, hears, nextSaid, wishOf } from "./writer.js";

const root = document.documentElement, $ = (id) => document.getElementById(id), all = (css, from = document) => [...from.querySelectorAll(css)];
const keep = (name, value) => { document.cookie = cookieOf(name, value); };
const where = () => location.hash || "#/";
let acting = false; // while the person does something, what changes is their own doing
const theirs = (f) => (e) => { acting = true; try { f(e); } finally { queueMicrotask(() => (acting = false)); } }; // the store tells its news in a microtask

// ---- The server. The key comes with the link and leaves the address before anything else happens.
const { ask: askServer, take, home } = door({ fetch: fetch.bind(globalThis), storage: () => localStorage, pause: () => new Promise((ok) => setTimeout(ok, 1000)), onLock: (lock) => { ui.lock = lock; draw(); }, onOther });
let asking = 0; // how many requests are under way that do something
let touched = 0; // when the person last did something, or was answered: what came of a request is said only after one more read
const ask = (url, options) => { if (!options?.body || options.waits) return askServer(url, options); asking++; return askServer(url, options).finally(() => { asking--; touched = performance.now(); }); };
const takeKey = () => { if (take(location.hash)) history.replaceState(history.state, "", "#/"); };
/** Another home of SIA has this address now. This tab becomes a page of that one from the start, and what was not sent stays with the first (`remember`). */
function onOther(key) {
  const left = s.moves.length > 0 || forms().some(over.hasWords) || hasUnsent(ui);
  history.replaceState({ other: left ? "What you wrote for the one before was not sent." : "" }, "", `#key=${key}`);
  location.reload();
}
takeKey();
const later = (f, ms) => { const id = setTimeout(f, ms); return () => clearTimeout(id); };

const { was = null, ...entry } = history.state ?? {}; // `was`: how this tab stood before it loaded itself again (`renew`)
if (was) history.replaceState(entry, "");
let before = 0, since = 0; // when the visit before this one ended, and since when something is new
const kept = unsentIn(() => sessionStorage, home());
const store = createStore({ ask: stateFrom(ask), now: Date.now, later, visit: () => since, kept: kept.moves, arrived }), s = store.state;
const ui = {
  room: "mac", route: route(where()), wide: cookieIn(document.cookie, "sia-side") !== "hidden", over: false, theme: themeIn(document.cookie), lock: null,
  open: new Set(was?.open), seen: new Set(was?.seen), here: null, dialog: null, pop: null, wrong: null, find: { text: "", pick: null }, trace: null, at: null, stopping: false, start: null, first: true, repositories: null, takeOff: null, brought: null, saves: null, opened: null, undos: [], redos: [],
  connects: new Map(), which: "", // where the sheet that connects a project stands: for the next one under "", and for one that SIA works on under its name
  changes: new Map(), // what finished issues changed, by Run: SIA's answer, or null while it takes long
  drafts: kept.drafts, // what the person wrote to a question or a failed try, by what they saw then: { text, name, asks }
  goals: kept.goals, goalOf: null, giving: new Set(), // what the person wrote as the goal of a project, by its name: { text, had }, where `had` stood there when they began; whose sheet it is, and which ones SIA is getting now
  ask: kept.asks[0] ?? null, asides: kept.asks.slice(1), // what is written in Ask for Something, and what had to make room there
  get tell() { return tellIn(document.cookie, window.Notification?.permission); },
  get connect() { return this.connects.get(this.which) ?? null; },
  get side() { return this.room === "mac" ? this.wide : this.over; }, get undo() { return this.undos.findLast((u) => isWaiting(u.id)) ?? null; }, get redo() { return this.redos.at(-1) ?? null; },
};
const forms = () => [ui.ask, ...ui.asides].filter(Boolean);

const remember = () => keepUnsent(() => sessionStorage, home(), { drafts: ui.drafts, asks: forms(), moves: s.moves, goals: ui.goals });
/** Offers the wishes of tabs that were closed. One that is here already is this tab's own, from before it was loaded again. */
function takeLeft() {
  ui.asides.push(...leftIn(() => localStorage, home()).filter((a) => !forms().some((f) => f.id === a.id)));
  forms().forEach((f) => listen(f));
}
/** SIA has a move. Words that went with it are no draft any more. What was written since stays. */
function arrived(m) { if (m.wrote && ui.drafts[sawOf(m.was)]?.text.trim() === m.wrote) delete ui.drafts[sawOf(m.was)]; }
const asked = new Map(), followed = new Map(); // each question by its number and its text, and what it was before the advice beside it changed
/** SIA adds its own advice to a question later. That makes another digest and not another question, so the person's words stay in its field. */
function follow() {
  for (const i of s.issues) {
    if (!i.need?.item) continue;
    const question = whatWaits(i), now = sawOf(i), before = asked.get(question);
    asked.set(question, now);
    if (!before || before === now) continue;
    followed.set(before, now);
    if (ui.drafts[before]) { ui.drafts[now] = ui.drafts[before]; delete ui.drafts[before]; }
    if (ui.pop?.saw === before) ui.pop.saw = now;
  }
}
/** SIA has these words as the goal, however they came there. They are no draft any more, and what went wrong on the way is over. */
function settle() {
  for (const [name, { text }] of Object.entries(ui.goals)) {
    if (projectOf(name).goal?.text !== text) continue;
    delete ui.goals[name];
    if (ui.wrong?.at === "goal" && ui.goalOf === name) ui.wrong = null;
  }
}
const made = new Map(); // the Order that SIA made of something the person asked for, by the name that it had here until then
store.on(() => {
  for (const u of ui.undos) for (const id of u.ids) u.phases[id] = s.moves.find((m) => m.id === id)?.phase ?? u.phases[id];
  if (ui.notice?.undo && !isWaiting(ui.notice.undo)) { ui.notice.undo = null; tell(); }
  for (const m of s.moves) if (m.made) made.set(m.key, m.made);
  follow(); settle();
  for (const c of [...ui.connects.values()]) if (c.said?.needs === "public" && !c.took && takes(s, c)) connectLook(c, true); // the person said in a terminal that everyone may read there
  if (document.visibilityState === "visible") {
    keep("sia-visit", `${before}.${Date.now()}`);
    if (s.asOf && history.state?.other !== undefined) { say("Another SIA home is at this address now", { more: history.state.other }); history.replaceState(null, ""); }
  }
  draw();
  tellNew();
  if (s.isOutdated && isCalm()) renew();
});
let away = null; // the buttons as the person left them: what changed since then changes for them when they are back
/** The person looks at the page, or no longer does. Coming back after a while is a new visit. */
function looks() {
  const yes = document.visibilityState === "visible";
  if (yes) { away?.(); away = null; } else away ??= watch(document.body);
  if (yes) { before = visitBefore(cookieIn(document.cookie, "sia-visit"), Date.now()); since = newSince(before, Date.now()); ui.first = !before; onScreen.clear(); onScreenNow(); }
  store.seen(yes);
  tellNew();
}
document.addEventListener("visibilitychange", looks);
addEventListener("focus", () => store.back());
addEventListener("pagehide", () => { store.flush(); remember(); leave(() => localStorage, home(), forms().filter(over.hasWords)); sign?.close(); }); // a click on it would find no page
addEventListener("pageshow", (e) => { if (e.persisted) takeLeft(); });

// ---- SIA was updated, and the server has another page by now. The tab loads that by itself, once nobody is at anything here. What was written stays (`remember`).
const CALM = { visible: 300_000, hidden: 30_000 }; // for how long nobody did anything: somebody can read for minutes and touch nothing, or be in another tab for a moment
let spot = was?.spot ?? 0; // where the view goes back to, once it is long enough and unless the person did something
for (const name of ["pointermove", "pointerdown", "wheel", "keydown", "input", "visibilitychange", "hashchange"]) addEventListener(name, () => { touched = performance.now(); }, { capture: true, passive: true });
/**
 * Loading the page again takes nothing from the person: no sheet that is open, no step that is under way, no word on why a click did nothing, and no
 * notice that they did not see yet. Nor are they in a field, where they write on when they are back: without the field each key would be a command.
 */
const isCalm = () => ![ui.dialog, ui.pop, asking, document.querySelector("[role=alert]"), ui.start, sign].some(Boolean)
  && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName) && s.moves.every((m) => m.phase === "failed") && ![...ui.connects.values()].some(isOpen)
  && performance.now() - touched > CALM[document.visibilityState];
function renew() {
  history.replaceState({ ...history.state, was: { spot: scrollY, open: [...ui.open], seen: [...ui.seen], waits: waited.waits, since: waited.since } }, "");
  location.reload();
}

// ---- What comes while nobody sees the page. The browser shows it in a notice of its own, until the person is back or nothing of it waits any more.
const tabs = new BroadcastChannel("sia"); // the others that are open: the one that the person sees says what stands there, so that no other one tells it
let waited = { ...NOTHING_YET, waits: was?.waits ?? null, since: was?.since ?? 0 }, sign = null;
tabs.onmessage = ({ data }) => { waited = seenThere(waited, data); unsign(); };
function tellNew() {
  const sees = document.visibilityState === "visible";
  waited = whatIsNew(waited, s, sees);
  if (sees && waited.waits) tabs.postMessage(waited.waits);
  if (waited.came.length && ui.tell === "on") {
    const { title, body, tag, goes } = noticeOf(s, waited.news);
    sign?.close();
    sign = new Notification(title, { body, tag });
    sign.onclick = theirs(() => { window.focus(); popShut(); shut(); go(goes); });
  }
  unsign();
}
function unsign() { if (!waited.news.length) { sign?.close(); sign = null; } }

// ---- How much room there is, measured in the person's own text size. So larger text gets the form for less room.
const PAD = 1.15;
function measure() {
  const text = parseFloat(getComputedStyle(root).fontSize) / (root.dataset.room === "pad" ? PAD : 1), w = root.clientWidth / (text / 16); // not innerWidth: a phone makes that as wide as the widest thing on the page
  ui.room = w < 600 ? "phone" : w < 1000 ? "pad" : "mac";
  ui.high = Math.round(innerHeight / text);
  ui.across = Math.round(w / 16);
  root.dataset.room = ui.room;
}
addEventListener("resize", theirs(() => { popShut(); draw(); }));

// ---- Where we are.
const trail = [where()]; // the addresses behind us, so that Back finds the old place
function go(hash, { instead = false } = {}) {
  ui.over = false;
  if (where() === hash) return draw();
  fresh = true;
  if (!instead) return void (location.hash = hash);
  rename(hash);
  draw();
}
const rename = (hash) => { history.replaceState(history.state, "", hash); trail[trail.length - 1] = hash; };
// The history of the browser and the trail differ after a link that leads back. So each entry knows what stands before it, and only then the browser goes back.
const back = () => { const to = document.querySelector("[data-do=back0]")?.dataset.go; if (!to) return; if (history.state?.before === to) history.back(); else go(to); };
addEventListener("hashchange", theirs(() => { takeKey(); const h = where(); if (trail.at(-2) === h) { trail.pop(); fresh = false; } else { history.replaceState({ before: trail.at(-1) }, ""); trail.push(h); } popShut(); draw(); }));

/** What a person looks at stays where it is when something above it changes: the field or the row with the focus, else the first thing below the toolbar that is still there. */
function hold() {
  const a = document.activeElement, field = /INPUT|TEXTAREA/.test(a?.tagName), low = document.querySelector(".toolbar")?.offsetHeight ?? 0, top = (e) => e.getBoundingClientRect().top, seen = (e) => e.getClientRects().length && top(e) >= low && top(e) < innerHeight;
  if (scrollY <= 2 && !field) return () => {};
  // The name of an open file stays below the toolbar while its lines go by. So only its row tells where they are.
  const across = all("main .changed > li").filter((e) => top(e) < low && e.getBoundingClientRect().bottom > low);
  const first = a?.closest?.("main") && a.tagName !== "H1" && seen(a) && !across.some((e) => e.contains(a)) ? [a] : [];
  const on = [...first, ...across, ...all("main [data-key], main h2").filter(seen)].map((e) => [e, top(e)]);
  return () => { const [e, was] = on.find(([e]) => e.isConnected) ?? [], by = e ? Math.round(top(e) - was) : 0; if (by) scrollBy(0, by); };
}

// ---- A click or a key counts only for what the button did half a second ago. What comes sooner was meant for what stood there before.
const READ_AFTER = 500, isNew = (at) => performance.now() - at < READ_AFTER;
/** What a person reads before they decide on an issue: where it stands, what it asks, and what SIA would answer. */
const asks = (i) => `${i.state} ${sawOf(i)} ${i.advice ? shown(i) : ""}`;
/** Each issue on the page with what it asks, and since when. Another view shows more of it, so there it counts anew. */
let onScreen = new Map();
const onScreenNow = () => { onScreen = new Map(all("main [data-saw]").map((e) => find(s, e.dataset.issue ?? e.dataset.id)).filter(Boolean).map((i) => { const was = onScreen.get(i.key), now = asks(i); return [i.key, was?.asks === now ? was : { asks: now, at: performance.now() }]; })); };
/** When the person last decided on an issue. Another one can stand there since, and what was pressed twice was meant for the first. */
let decidedAt = -Infinity;
/** When the focus went elsewhere, and when it did so by itself. */
let changedAt = -Infinity, cameAt = -Infinity;
const isRead = (i) => { const { at } = onScreen.get(i.key) ?? { at: i.need ? Infinity : -Infinity }; return !isNew(Math.max(at, cameAt, decidedAt)); };
/** Each button that came, moved or does something else since a moment ago, by itself: { at, was }. `was` has where one that does the same stood until then. */
const changed = new WeakMap();
const buttons = (root) => all("[data-do], a[href^='#']", root).map((e) => { const { tip, keyhint, ...does } = e.dataset; return { e, does: JSON.stringify([e.getAttribute("href"), does, does.saw && e.textContent]), box: e.getBoundingClientRect() }; });
/** Looks at the buttons before the page changes. What it gives is called after that. */
function watch(root) {
  if (acting) return () => {};
  const were = Map.groupBy(buttons(root), (b) => b.does);
  return () => {
    for (const { e, does, box } of buttons(root)) {
      const was = (were.get(does) ?? []).map((b) => b.box), before = changed.get(e);
      if (!was.some((b) => Math.abs(b.x - box.x) <= 1 && Math.abs(b.y - box.y) <= 1)) changed.set(e, { at: performance.now(), was: was.length && before && isNew(before.at) ? before.was : was });
    }
  };
}
/** Whether a click means this button. Return means what has the focus, wherever that stands by now. */
const isMeant = (e, { detail, clientX: x, clientY: y }) => { const { at, was } = changed.get(e) ?? { at: -Infinity }; return !isNew(at) || was.some((b) => !detail || (x >= b.left && x <= b.right && y >= b.top && y <= b.bottom)); };

const STOPS = "a[href], button, summary, input, textarea, select", seen = (e) => e.isConnected && e.tabIndex >= 0 && e.checkVisibility();
/** The issue that an element is a part of, or leads to. */
const issueAt = (e) => { const row = e.closest("[data-issue]"), a = e.closest("a[href^='#/i/']"); return row ? row.dataset.issue : a && route(a.getAttribute("href")).a; };
/**
 * What has the focus can move: an issue goes to another station, a question gets another number, a list ends. The focus goes with the words that
 * somebody writes, or the next letters would be keys; else with the issue; and from what is gone to what stood beside it, never to the start of the
 * page. Beside it can be another issue. Then the focus goes to its title, and not to a button that decides.
 */
function holdFocus() {
  const a = document.activeElement, inPage = $("app").contains(a);
  const { true: after = [], false: before = [] } = Object.groupBy(all(`#app :is(${STOPS})`), (e) => (a.compareDocumentPosition(e) & Node.DOCUMENT_POSITION_FOLLOWING) > 0);
  const issue = issueAt(a), list = a.closest("ul, ol, table, section"), { draft: saw } = a.dataset, [from, to] = [a.selectionStart, a.selectionEnd], focusVisible = a.matches(":focus-visible");
  return () => {
    if (a === document.activeElement && issueAt(a) === issue) return;
    changedAt = performance.now();
    if (!acting) cameAt = changedAt;
    if (saw !== undefined) {
      const field = all("[data-draft]").find((e) => e.dataset.draft === (followed.get(saw) ?? saw));
      if (field) { field.focus({ preventScroll: true }); return field.setSelectionRange(from, to); }
    }
    if (!inPage) return; // a sheet or a menu lies over the page and has its own way back
    const same = issue ? all(`main :is(${STOPS})`).filter((e) => seen(e) && issueAt(e) === issue) : [], beside = [...after, ...before.reverse()].filter(seen).map((e) => e.closest("[data-row]")?.querySelector(".main") ?? e);
    const next = same.find((e) => e.dataset.do === a.dataset.do) ?? same[0] ?? (seen(a) ? a : null) ?? beside.find((e) => list?.contains(e)) ?? beside[0] ?? document.querySelector("h1");
    next?.focus({ preventScroll: true, focusVisible });
  };
}

const named = new Map(); // the question that an address showed, for when SIA files that under another name
let arriving = null; // what to do once the view that go() leads to is there
let drawn = null;
function draw() {
  measure();
  // Why it did not start is of no use once it runs, or once a later try, of the person or of the system, was refused for another reason.
  const { running, refused } = s.settings;
  if (ui.start && ui.start !== STARTS && (running || (refused && refused !== ui.refusedThen && !ui.start.includes(refused)))) ui.start = null;
  const moved = where() !== drawn, r = ui.route = route(where()), behind = trail.at(-2), key = r.view !== "i" || find(s, r.a) ? null : made.get(r.a) ?? s.issues.find((i) => i.need && sawOf(i) === named.get(r.a))?.key;
  if (key) { r.a = key; spots.set(link({ key }), spots.get(where())); rename(link({ key })); } // a page that is loaded again knows only this name
  const hash = where();
  if (moved) ui.wrong = ui.brought = ui.saves = ui.opened = null;
  // On a phone the notice of a decision would cover the proof of the next issue. There it stands above it in the page, until the person goes on.
  if (moved && ui.notice && ui.room === "phone") { ui.notice = ui.notice.goes ? { ...ui.notice, goes: false, inside: r.view === "i" } : null; clearTimeout(noticeTimer); tell(); if (ui.notice && !ui.notice.inside) noticeTimer = setTimeout(hush, UNDO_MS); }
  ui.here = r.view === "i" && find(s, r.a) ? r.a : null;
  ui.behind = behind ? [nameAt(s, behind), behind] : null; // a page that was opened by its address has none, and then its view says where it belongs
  if (ui.here) { ui.seen.add(ui.here); named.set(ui.here, sawOf(find(s, ui.here))); } else if (r.view !== "i") ui.seen.clear(); // what was looked at on the way through what waits
  if (ui.lock) ui.dialog = ui.pop = null;
  const keep = holdFocus();
  root.toggleAttribute("data-live", isLive(s));
  morph($("app"), ui.lock ? locked(ui.lock) : shell(s, ui), moved ? {} : { moving: true, hold: () => { const still = hold(), seen = watch($("app")); return () => { still(); seen(); }; } });
  const n = ui.lock ? 0 : needsYou(s).length;
  document.title = `${n ? `(${n}) ` : ""}${document.querySelector("h1")?.textContent ?? "Today"} · SIA`;
  drawSheet(); drawPop();
  if (moved) { arrive(hash); onScreen.clear(); } else keep();
  onScreenNow();
  drawn = hash;
  if (spot && !touched) { scrollTo(0, spot); if (scrollY >= spot) spot = 0; }
  remember();
  lookUp(find(s, ui.here), moved);
  const then = arriving;
  arriving = null;
  then?.();
}

// All marks of work beat as one, also one that came later: each of them as if it had begun with the page.
document.addEventListener("animationstart", (e) => { if (e.animationName === "beat") for (const a of e.target.getAnimations({ subtree: true })) if (a.animationName === "beat") a.startTime = 0; });

// ---- What a finished issue changed. SIA is asked when a person looks at the issue, and once for each Run.
const CHANGES_KEPT = 20, LONG = 400, looking = new Set();
async function lookUp(i, moved) {
  const run = i?.changedBy;
  if (moved) for (const [id, has] of ui.changes) if (!has?.files?.length) ui.changes.delete(id); // what came to nothing is asked again when they come back
  if (!run || s.home?.viewOnly || ui.changes.has(run) || looking.has(run)) return;
  looking.add(run);
  const tell = (has) => { ui.changes.set(run, has); draw(); }, quick = later(() => tell(null), LONG);
  const has = await ask("/api/changes", { body: { run }, waits: true }).then((res) => (res.ok ? res.json() : Promise.reject())).catch(() => ({ files: null, why: "What changed could not be read." }));
  quick();
  looking.delete(run);
  ui.changes.delete(run);
  if (ui.changes.size >= CHANGES_KEPT) ui.changes.delete(ui.changes.keys().next().value);
  tell(has);
}

// ---- Arriving at a view: the title gets the focus, and going back finds the old place.
const spots = new Map();
let fresh = true;
history.scrollRestoration = "manual";
const scrolled = () => { const h = document.querySelector("main h1"), bar = document.querySelector(".toolbar"); root.toggleAttribute("data-scrolled", scrollY > 2); root.toggleAttribute("data-past", !!h && !!bar && h.getBoundingClientRect().bottom < bar.offsetHeight); };
addEventListener("scroll", () => { if (drawn === where()) spots.set(drawn, scrollY); scrolled(); tipHide(); if (ui.pop && !ui.pop.point) place(); }, { passive: true });
function arrive(hash) {
  scrollTo(0, fresh ? 0 : spots.get(hash) ?? 0);
  if (drawn !== null && !ui.dialog) document.querySelector("h1")?.focus({ preventScroll: true });
  fresh = false;
  scrolled();
}

// ---- Sheets.
const SHEETS = { ask: over.ask, finder: over.finder, help: over.help, connect: over.connect, goal: over.goal, takeOff: over.takeOff, stop: over.stop, follow: over.follow };
let nextSecond = 0; // while SIA writes out what is in the sheet, that says for how long
function drawSheet() {
  clearTimeout(nextSecond);
  const writes = ui.dialog === "ask" && ui.ask.writes;
  if (writes) { writes.seconds = Math.floor((Date.now() - writes.at) / 1000); nextSecond = setTimeout(drawSheet, 1000); }
  const old = $("sheet").querySelector("dialog"), D = SHEETS[ui.dialog];
  if (old && old.dataset.key !== ui.dialog) old.close();
  morph($("sheet"), D ? D(s, ui) : "", { hold: () => watch($("sheet")) });
  const goal = $("goalfield");
  if (goal && goal.value !== goal.dataset.value) goal.value = goal.dataset.value; // the page has each word that they wrote here, so what it does not have is an older goal, also while they are in the field
  const d = $("sheet").querySelector("dialog");
  if (!d || d.open) return;
  d.showModal();
  toStart(d);
  d.addEventListener("close", () => { if (d.isConnected && ui.dialog === d.dataset.key) { ui.dialog = null; draw(); } });
  d.addEventListener("mousedown", (e) => e.target === d && e.detail < 2 && d.close());
}
/** Where a sheet begins: at its field, behind what stands in it already, or at its title. */
function toStart(d) {
  const field = d.querySelector("#asktext, #findtext, #connectfield, #goalfield");
  d.querySelector(".inside")?.scrollTo(0, 0);
  (field ?? d.querySelector("h2"))?.focus({ preventScroll: true }); // in large text what stands above a field is read first
  field?.setSelectionRange(field.value.length, field.value.length);
}
const open = (name) => { popShut(); ui.wrong = null; ui.dialog = name; drawSheet(); };
const shut = () => { ui.dialog = null; drawSheet(); };

// ---- Menus and popovers. They stand at the button that opened them. On a phone a popover comes from below as a sheet.
const anchorOf = (key) => all("[data-anchor]").find((e) => e.dataset.anchor === key && e.getClientRects().length);
/** Where one stands whose button is not on the page, because a menu opened it: at the row, or at the end of the toolbar. */
const standIn = (id) => (mains().find((e) => e.closest("[data-row]").dataset.issue === id) ?? document.querySelector(".toolbar .tools") ?? document.body).getBoundingClientRect();
function popOpen(kind, args = {}, { byKey = false } = {}) {
  if (ui.pop?.kind === kind && ui.pop.anchor === args.anchor && !args.point) return popShut(true);
  ui.pop = { kind, ...args, was: document.activeElement };
  if (over.isMenu(kind)) ui.pop.html = over.POPS[kind](s, ui, ui.pop); // fixed while it is open
  if (!args.point && !args.rect && !anchorOf(args.anchor)) ui.pop.rect = standIn(args.id);
  drawPop();
  const p = $("pop").querySelector(".pop");
  (p?.querySelector("textarea") ?? (over.isMenu(kind) ? (byKey ? p?.querySelector("[role^=menuitem]:not(:disabled)") : p?.querySelector("[role=menu]")) : p?.querySelector(".foot .btn") ?? p?.querySelector("button")))?.focus({ preventScroll: true });
  tipHide();
}
function popShut(refocus = false) {
  if (!ui.pop) return;
  const { anchor, was } = ui.pop, had = $("pop").contains(document.activeElement);
  ui.pop = null;
  drawPop();
  if (refocus === true && had) (anchorOf(anchor) ?? (was?.isConnected ? was : mains()[0]))?.focus({ preventScroll: true });
}
function drawPop() {
  const p = ui.pop, html = p && (p.html ?? over.POPS[p.kind](s, ui, p)), anchor = p && anchorOf(p.anchor);
  all("[aria-haspopup]").forEach((e) => e.toggleAttribute("aria-expanded", false));
  if (!p) return morph($("pop"), "");
  if (!html || !(anchor || p.point || p.rect)) { ui.pop = null; if (p.kind === "refuse") say("That question is not open any more. Nothing was sent"); return morph($("pop"), ""); }
  const low = ui.room === "phone" && !over.isMenu(p.kind);
  morph($("pop"), `<div class="scrim ${low ? "dim" : ""}" data-do="popShut"></div><div class="pop ${low ? "low" : ""}" data-kind="${p.kind}">${html}</div>`, { hold: () => watch($("pop")) });
  anchor?.setAttribute("aria-expanded", "true");
  place();
}
function place() {
  const p = $("pop").querySelector(".pop"), a = ui.pop.point ? { left: ui.pop.point[0], right: ui.pop.point[0], top: ui.pop.point[1], bottom: ui.pop.point[1] } : (ui.pop.rect = anchorOf(ui.pop.anchor)?.getBoundingClientRect() ?? ui.pop.rect); // its row can leave the list while a menu is open
  if (!p || !a || p.classList.contains("low")) return;
  const gap = ui.pop.point ? 0 : 6, edge = 8, w = p.offsetWidth, h = p.scrollHeight, under = innerHeight - a.bottom - gap - edge, above = a.top - gap - edge, up = h > under && above > under;
  const left = (a.left + a.right) / 2 > innerWidth / 2 && !ui.pop.point ? a.right - w : a.left;
  Object.assign(p.style, { left: `${Math.max(edge, Math.min(innerWidth - w - edge, left))}px`, top: up ? "" : `${a.bottom + gap}px`, bottom: up ? `${innerHeight - a.top + gap}px` : "", maxHeight: `${up ? above : under}px` });
}

// ---- A tooltip says what a button does, and its key.
let tipTimer = 0;
function tipShow(e) {
  const { tip: says, keyhint } = e.dataset, t = $("tip");
  if (!says && !keyhint) return;
  t.innerHTML = `<span>${esc(says || e.getAttribute("aria-label") || e.textContent.replace("…", ""))}</span>${keyhint ? `<kbd>${esc(keyhint)}</kbd>` : ""}`;
  t.hidden = false;
  t.showPopover?.();
  const a = e.getBoundingClientRect(), b = t.getBoundingClientRect(), low = a.bottom + 6 + b.height > innerHeight;
  Object.assign(t.style, { left: `${Math.max(8, Math.min(innerWidth - b.width - 8, (a.left + a.right - b.width) / 2))}px`, top: `${low ? a.top - b.height - 6 : a.bottom + 6}px` });
}
function tipHide() { clearTimeout(tipTimer); const t = $("tip"); if (!t.hidden) { if (t.matches?.(":popover-open")) t.hidePopover(); t.hidden = true; } }
const TIPS = "[data-tip]:not([data-tip='']), [data-keyhint]";
/** Pointing at one piece of an issue's way over a Line shows all of it. */
function trace(e) { const id = e.target.closest?.("[data-of]")?.dataset.of ?? null; if (id !== ui.trace) { ui.trace = id; draw(); } }
/** A moment of the last hour on Today, in minutes ago, or null for none. It follows the pointer, so only its own place is drawn again. */
function pointAt(at) {
  const place = document.querySelector("main .moment");
  if (at === ui.at) return;
  ui.at = at;
  if (place) morph(place, moment(s, ui));
}
const SCRUB = "main [role=slider]", within = (at) => Math.min(60, Math.max(0, at));
/** The moment that the pointer is at. Away from the hour, it is the one that the keys lead along. */
function momentUnder({ target, clientX }) {
  const hour = target?.closest?.("[data-scrub]") && document.querySelector(SCRUB)?.getBoundingClientRect();
  return hour?.width ? within(Math.round((1 - (clientX - hour.left) / hour.width) * 120) / 2) : document.activeElement?.matches(SCRUB) ? ui.at : null;
}
addEventListener("focusin", (e) => { if (e.target.matches?.(SCRUB)) pointAt(ui.at ?? 0); });
addEventListener("focusout", (e) => { if (e.target.matches?.(SCRUB)) pointAt(null); });
let pointer = "";
addEventListener("pointermove", (e) => { pointer = `${e.clientX} ${e.clientY}`; if (e.pointerType !== "touch") pointAt(momentUnder(e)); }, { passive: true });
document.documentElement.addEventListener("pointerleave", () => pointAt(momentUnder({})));
addEventListener("pointerover", (e) => {
  if (e.pointerType === "touch") return;
  trace(e);
  if (pointer === `${e.clientX} ${e.clientY}`) return; // a button that came under a resting pointer says nothing
  const t = e.target.closest?.(TIPS); tipHide(); if (t) tipTimer = setTimeout(() => t.isConnected && tipShow(t), 550);
});
addEventListener("focusin", (e) => { trace(e); tipHide(); const t = e.target.closest?.(TIPS); if (t?.matches(":focus-visible") && !/TEXTAREA|INPUT/.test(t.tagName)) tipTimer = setTimeout(() => t.isConnected && document.activeElement === t && tipShow(t), 700); });

// ---- Doing things. A move goes to SIA after a few seconds. Until then it can be undone, the last one first, and done again.
let byMouse = "", noticeTimer = 0;
const told = new Set(); // keys that the person was told once
/** Only what still waits here can be undone, of several moves those that still do. A pause is sent at once. */
function isWaiting(id) { return (ui.undos.find((u) => u.id === id)?.ids ?? [id]).some((x) => moveOf(x)?.phase === "waiting"); }
const moveOf = (id) => s.moves.find((m) => m.id === id);
/** Whether SIA has something to take up after a move. A no goes to the Run that asked. Where none did, it ends the thing. */
const goesToWork = ({ name, was }, { reason }) => ["accept", "retry"].includes(name) || (name === "answer" && (reason === undefined || (was.begun !== null && !was.need.starts)));
/** When SIA takes that up, where it is not at once. */
const takenUp = () => { const { stopped, running } = s.settings; return running === false ? "SIA takes this up when it runs." : stopped ? `SIA goes on at ${stopped.until}.` : ""; };
/** Does several moves that the person made with one click. Each is checked and sent by itself, and one Undo takes back all that were not sent yet. */
function actAll(moves) {
  const did = [], not = [];
  let toWork = false;
  ui.wrong = null;
  for (const [name, args] of moves) try { const r = store.act(name, { ...args, field: wordsTo(args.saw) }); did.push({ ...r, move: [name, args] }); toWork ||= goesToWork(moveOf(r.id), args); } catch (e) { not.push({ why: e.message, of: e.changed ? null : find(s, args.key) }); }
  if (!did.length) return void sayWrong({ field: "follow" }, not[0].why);
  const refused = not.filter((x) => x.of), changed = not.length - refused.length;
  const id = did[0].id, said = `Followed SIA on ${did.length}`;
  ui.undos.push({ id, ids: did.map((r) => r.id), phases: {}, did, said, about: [], hash: drawn });
  say(said, { undo: id, more: [changed && `${changed} changed meanwhile, and nothing was sent for ${changed === 1 ? "it" : "them"}.`, ...refused.map((x) => `Nothing was sent for “${short(x.of.title)}”. ${x.why}`), toWork && takenUp()].filter(Boolean).join(" ") });
  return did;
}
/** Does a move. `said` is what the notice says, `wrote` the person's words, `form` what they asked for, and `at` where it was clicked, with the name of the field there. null: it could not be done, and that is said there. */
function act(name, args, { said, wrote = null, at = {}, more = "", form = null } = {}) {
  let r;
  ui.wrong = null;
  try { r = store.act(name, { ...args, wrote, form, field: wordsTo(args.saw) }); } catch (e) { if (e.changed) showNew(args.key, e.message); else sayWrong(at, e.message); return null; }
  const m = moveOf(r.id), about = r.issue ? [r.issue] : [];
  const goesOn = (goesToWork(m, args) && takenUp()) || more;
  ui.undos.push({ id: m.id, ids: [m.id], phases: {}, name, args, was: m.was, field: m.field, said: said ?? r.said, about, hash: drawn, undo: r.undo, wrote, form });
  say(said ?? r.said, { undo: isWaiting(r.id) ? r.id : null, about, more: goesOn });
  return r;
}
/** Says why a click did nothing: beside the field, where there is one, and else at the button. */
function sayWrong({ el = null, field = null }, text) {
  ui.wrong = { at: field, text };
  draw();
  if (!document.querySelector("[data-key=wrong]")) popOpen("wrong", { text, rect: (el?.isConnected ? el : document.querySelector(".toolbar .tools") ?? document.body).getBoundingClientRect() });
}
/** Something else stands behind that name by now. The person sees what it is, and that nothing was sent. */
function showNew(key, text) {
  const i = find(s, key), tell = () => sayWrong({ field: key }, text);
  popShut();
  if (!i || ui.here === key) return tell();
  arriving = tell;
  go(link(i));
}
/** Goes to where the person's own words to it stand, and puts the pen there. `no` is the answer that wants a reason. */
function openWords(i, no = null) {
  const show = () => (no ? DO.refuse(asOn(i, no)) : $("own")?.focus());
  popShut();
  if (ui.here === i.key) return show();
  arriving = show;
  go(link(i));
}
const TOO_LATE = { failed: "Nothing to undo. It did not reach SIA", sending: "Too late to undo. It is on its way to SIA", unsure: "Too late to undo. Whether SIA has it is not known yet" };
/** What became of those of several moves that Undo came too late for, by how many. */
const BECAME = { sent: (n) => `SIA has ${n} already.`, sending: (n) => `${n} is on its way to SIA.`, unsure: (n) => `Whether SIA has ${n} is not known yet.`, failed: (n) => `${n} did not reach SIA.` };
/** Takes back those of several moves that still wait: what the notice says then, or null when it was too late for all of them. */
function undoSome(u) {
  const back = u.did.filter((r) => r.undo()), late = Object.groupBy(u.did.filter((r) => !back.includes(r)), (r) => u.phases[r.id]);
  const more = Object.keys(BECAME).filter((phase) => late[phase]).map((phase) => BECAME[phase](late[phase].length)).join(" ");
  if (!back.length) return say(late.failed?.length === u.did.length ? "Nothing to undo" : "Too late to undo", { more }), null;
  const said = more ? `${back.length} of ${u.did.length}` : u.said;
  Object.assign(u, { moves: back.map((r) => r.move), said: `Followed SIA on ${back.length}` });
  return { said, more };
}
/** Takes back the move that a button names, or the last one that still waits. */
function undo(id) {
  const u = id ? ui.undos.find((x) => x.id === id) : ui.undo ?? ui.undos.at(-1), some = u?.did && undoSome(u);
  if (some === null) return;
  if (!some && !u?.undo()) return say(u ? TOO_LATE[u.phases[u.id]] ?? "Too late to undo. SIA has it already" : "Nothing to undo");
  ui.undos.splice(ui.undos.indexOf(u), 1);
  ui.redos.push(u);
  if (u.form) takeUp(structuredClone(u.form));
  say(u.form ? `“${u.args.title}” was not sent` : `Undone: ${some?.said ?? u.said}`, { about: u.about.filter((i) => find(s, i.key)), more: u.form ? "Your words are still in Ask for Something." : some?.more });
  goes(u.hash, { instead: !!ui.here && u.hash.startsWith("#/i/") }); // on the way through what waits, Back still leads to where the way began
}
function redoLast() {
  const u = ui.redos.pop();
  if (!u) return say("Nothing to do again");
  if (u.moves) return actAll(u.moves), draw();
  const i = u.was && standsFor(find(s, u.args), u) ? find(s, u.args) : null, form = u.form && forms().find((f) => f.id === u.form.id);
  if (i && isRewritten(u)) return openAgain(i, u);
  if (form && JSON.stringify(over.asking(s, form)) !== JSON.stringify(over.asking(s, u.form))) { takeUp(form); return open("ask"); }
  if (act(u.name, u.args, u) && form) dropForm(form.id);
  draw();
}
function say(text, { undo = null, more = "", about = [] } = {}) {
  clearTimeout(noticeTimer);
  const learn = undo && byMouse && ui.room !== "phone" && !told.has(byMouse) ? byMouse : "";
  if (learn) told.add(learn);
  ui.notice = { text, undo, more, about, learn };
  tell();
  noticeTimer = setTimeout(hush, undo ? UNDO_MS : Math.max(4000, 60 * `${text} ${more}`.length)); // as long as it takes to read it
}
/** It floats over the window. Where it stands in the page, only a screen reader hears it from here. */
const tell = () => { const n = ui.notice; $("notice").innerHTML = !n ? "" : n.inside ? `<p class="sr">${esc(n.text)}</p>` : over.notice(n); };
/** The words stay as long as somebody is at them, and as long as their Undo can do something. */
function hush() {
  if (!ui.notice?.undo && !$("notice").matches(":hover, :focus-within")) ui.notice = null; else noticeTimer = setTimeout(hush, 2000);
  tell();
  if (document.querySelector("main > .notice")) draw();
}
/** Going on because of a move, not of a link. The notice comes along. */
const goes = (hash, how) => { if (ui.notice && where() !== hash) ui.notice.goes = true; go(hash, how); };

const idIn = (e) => e.dataset.id;
/** What the field to a question or a failed try holds now. */
const wordsTo = (saw) => (ui.drafts[saw]?.text ?? "").trim();
/** Whether the person wrote in that field since a move. Then that move is not what they want any more. */
const isRewritten = (m) => ["answer", "retry"].includes(m.name) && wordsTo(sawOf(m.was)) !== m.field;
/** Opens the field with what is in it now, in place of sending what was in it. */
function openAgain(i, { args, body }) {
  openWords(i, (args ?? body).reason === undefined ? null : movesOf(s, i).answers.find((x) => x.act === "refuse"));
  say("You wrote something else since. Nothing was sent");
}
/** The rows that a key walks through. What a closed fold holds has a place, and still takes no focus. */
const mains = () => all("main [data-row] .main").filter((e) => e.checkVisibility());
/** After a decision in the view of an issue, the next waiting one comes. From a list, the person stays in the list. */
function decide(e, name, { said, wrote, ...more } = {}) {
  const key = idIn(e), { saw } = e.dataset, inside = ui.here === key, i = find(s, key), waits = i && needsYou(s).includes(i), next = i && onward(s, ui, i);
  const row = mains().findIndex((m) => m.closest("[data-row]").dataset.issue === key), was = mains()[row]?.closest("[data-row]"), had = row >= 0 && (document.activeElement === document.body || !!document.activeElement.closest("[data-row], #pop"));
  const at = { el: ui.pop && anchorOf(ui.pop.anchor) || e, field: key };
  if (!wrote) popShut();
  if (name === "accept" && i && !inside && (named.get(key) ?? saw) !== saw) return showNew(key, `${nameOf(i)} is not what you read any more. Nothing was sent; read it again.`); // a row does not show that its text is another one
  if (!act(name, { key, saw, ...more }, { said, wrote, at })) return;
  decidedAt = performance.now();
  popShut();
  if (inside && waits) return goes(next ? link(next) : "#/", { instead: !!next });
  draw();
  if (!inside && had && (!was.isConnected || !document.activeElement?.closest("[data-row]"))) (mains()[row] ?? mains().pop())?.focus({ preventScroll: true });
}
const withWords = (name, args = (text) => ({ text })) => (e) => {
  const text = wordsTo(e.dataset.saw);
  if (text) decide(e, name, { ...args(text, e), wrote: text }); else ($("reply") ?? $("own"))?.focus();
};

/** The project that a wish is for, where that is plain: the one on the page, or the only one of the person's own. */
const meant = () => { const r = ui.route, can = over.takers(s), own = can.filter((p) => p.id !== SIA_ITSELF), few = own.length ? own : can; return (r.view === "p" && can.find((p) => p.id === r.a)?.id) || (few.length === 1 ? few[0].id : ""); };
/** Makes this what stands in the sheet. What the person wrote there until now is set aside, and the sheet offers it. A form keeps its project. When that is gone, the
 *  person chooses another: words about a folder on this computer would else go to GitHub without a word. */
function takeUp(form) {
  ui.asides = ui.asides.filter((f) => f.id !== form.id);
  if (ui.ask && ui.ask.id !== form.id && over.hasWords(ui.ask)) ui.asides.push(ui.ask);
  ui.ask = form;
  listen(form);
}
const newId = () => Math.random().toString(36).slice(2);
/** A talk belongs to its project. For another one the sheet goes on with the person's words, and what SIA wrote, or still writes, is set aside. */
function askFor(project) {
  if (ui.ask.talk || ui.ask.writes) takeUp({ ...anew(ui.ask), id: newId(), project }); else ui.ask.project = project;
}
const newAsk = (more = {}) => takeUp({ id: newId(), text: "", project: meant(), ...more });
function dropForm(id) {
  ui.asides = ui.asides.filter((f) => f.id !== id);
  if (ui.ask?.id === id) ui.ask = null;
}
const reading = () => ui.ask.doneWhen ?? draft(s, ui.ask.project, ui.ask.text).doneWhen;
function askSend(later) {
  if (isNew(answeredAt)) return;
  const form = structuredClone(ui.ask), now = over.asking(s, form);
  if (!now) return document.querySelector(form.project ? "#asktext" : "[data-in=askProject]")?.focus();
  const starts = may(s.projects.find((p) => p.id === now.project), "later");
  if (!act("ask", { ...now, doneWhen: now.doneWhen.filter((x) => x.trim()), later }, { form: { ...form, again: null }, at: { field: "ask" }, more: starts ? "" : "It waits for your yes there." })) return;
  if (form.again) store.forget(form.again);
  ui.ask = null;
  shut(); draw();
}
const listening = new Set(); // to which requests
let answeredAt = -Infinity; // when what SIA said last changed what the sheet would send
/** Waits for what SIA says, and puts it into the form that asked, wherever that is by then. One that was sent meanwhile listens again when the person takes it back. */
async function listen(form, first = false) {
  const id = form.writes?.id;
  if (!id || listening.has(id)) return;
  listening.add(id);
  const said = await nextSaid({ ask: askServer, pause: (ms) => new Promise((ok) => setTimeout(ok, ms)) }, form, first), a = forms().find((f) => f.writes?.id === id);
  listening.delete(id);
  if (!a) return;
  const inSheet = a === ui.ask, focus = inSheet && ui.dialog === "ask" ? document.activeElement : null, writesIn = (part) => said.title && focus?.closest(`[data-key=${part}]`);
  if (inSheet) answeredAt = performance.now();
  if (said.title && (a.changed || writesIn("card"))) { // SIA did not know of that
    const theirs = { ...structuredClone(a), id: newId(), writes: null };
    if (writesIn("card")) ui.ask = theirs;
    ui.asides.push(ui.ask === theirs ? a : theirs);
  }
  hears(a, said);
  if (writesIn("own")) a.own = true;
  remember();
  if (ui.dialog !== "ask") return say(said.title ? `SIA wrote “${said.title}”` : `SIA ${said.question ? "asks something about" : "could not write"} “${short(a.text)}”`, { more: said.why ? "Why is in Ask for Something, with your words." : "It is in Ask for Something." });
  drawSheet();
  if (focus?.id === "writing") ($(said.title ? "wrote" : "answer") ?? document.querySelector("#sheet [data-do=write]"))?.focus();
}
function write(text) {
  Object.assign(ui.ask, { writes: { id: newId(), at: Date.now(), text }, why: "", changed: false });
  listen(ui.ask, true);
  remember();
  drawSheet();
  $("writing").focus();
}
const redraw = (f) => (e) => { f(e); ui.dialog ? drawSheet() : draw(); };
const last = (css) => all(css).pop()?.focus();
const decisionIn = (e) => s.decided.find((d) => keyOf(d) === e.dataset.d);
const pops = (kind) => (e, ev) => popOpen(kind, { anchor: kind }, { byKey: !ev?.detail });

const DO = {
  accept: (e) => decide(e, "accept"), dismiss: (e) => decide(e, "dismiss"), drop: (e) => decide(e, "drop"), restore: (e) => decide(e, "restore"), first: (e) => decide(e, "first"), retry: (e) => decide(e, "retry"),
  hold: (e) => decide(e, "hold", { said: find(s, idIn(e))?.state === "working" ? "Stopped. What was changed so far is kept" : undefined }),
  answer: (e) => decide(e, "answer", { text: e.dataset.text }), answerText: withWords("answer"), retryText: withWords("retry"),
  follow: (e) => {
    const i = find(s, idIn(e)), [name, { ...args }] = (i && following(i)) ?? ["answer", {}];
    if (i && (i.advice ? shown(i) !== e.dataset.text : !i.move)) return showNew(i.key, "SIA advises something else by now. Nothing was sent; read it again.");
    decide(e, name, { ...args, said: args.reason === undefined ? undefined : "You said no" });
  },
  followAsk: () => { ui.follow = over.toFollow(s); open("follow"); },
  tick: (e) => { const { off } = ui.follow, key = idIn(e); if (!off.delete(key)) off.add(key); drawSheet(); },
  followAll: () => { if (actAll(over.picked(s, ui).map((i) => { const [name, args] = following(i); return [name, { key: i.key, saw: sawOf(i), ...args }]; }))) { decidedAt = performance.now(); shut(); draw(); } },
  // SIA wants to know why the person says no, so a no asks for the reason first.
  refuse: (e, ev) => { const key = idIn(e), at = `refuse${key}`; popOpen("refuse", { id: key, saw: e.dataset.saw, text: e.dataset.text, anchor: anchorOf(at) ? at : `more${key}` }, { byKey: !ev?.detail }); },
  refuseText: withWords("answer", (reason, e) => ({ text: `${e.dataset.text}. ${reason}`, reason, said: "You said no" })),
  takeBack: (e) => { const i = find(s, idIn(e)); popShut(); if (i) askBack(i.project, i.title, i.label); },
  back: (e) => { const d = decisionIn(e), i = d && decidedOn(s, d), [name] = (d && wayBack(s, d)) || []; popShut(true); if (name === "takeBack") askBack(d.project, i?.title ?? d.text, i?.label); else if (name) { act(name, { key: i.key, saw: e.dataset.saw }, { at: { el: e } }); draw(); } },
  visit: (e) => { if (e.dataset.url) window.open(e.dataset.url, "_blank", "noopener"); },
  type: (e, ev) => popOpen("type", { id: idIn(e), anchor: `type${idIn(e)}` }, { byKey: !ev?.detail }),
  copy: async (e) => {
    const { copy, saw } = e.dataset, copied = await navigator.clipboard?.writeText(copy ?? ui.drafts[saw].text).then(() => true).catch(() => false);
    if (!copied) { if (copy === undefined) all("textarea[data-draft]").find((x) => x.dataset.draft === saw)?.select(); else getSelection().selectAllChildren(e.parentElement.querySelector("code")); }
    say(copied ? "Copied" : "It is selected. Copy it with your keyboard");
  },
  // A question is answered on its page, where all of it stands.
  reply: (e) => { const i = find(s, idIn(e)); if (i) openWords(i); },
  menu: (e, ev) => popOpen("menu", { id: idIn(e), anchor: e.dataset.anchor }, { byKey: !ev?.detail }), waits: pops("waits"), app: pops("app"),
  why: (e) => popOpen("why", { d: e.dataset.d, anchor: e.dataset.anchor }), popShut: () => popShut(true),
  again: (e) => {
    const m = s.moves.find((x) => x.id === Number(e.dataset.m)), i = m?.was && issueOf(s, m);
    if (!m) return;
    if (m.name === "ask") { takeUp(forms().find((f) => f.again === m.id) ?? { ...structuredClone(m.form), again: m.id }); return open("ask"); }
    if (i && standsFor(i, m) && isRewritten(m)) return openAgain(i, m);
    act(m.name, { key: m.key, saw: m.was && sawOf(m.was), text: m.text ?? undefined, reason: m.body.reason }, { at: { el: e, field: m.key }, wrote: m.wrote });
    draw();
  },
  wordsGone: (e) => { delete ui.drafts[e.dataset.saw]; draw(); },
  forget: (e) => store.forget(Number(e.dataset.m)),
  go: (e) => { popShut(); go(e.dataset.go, { instead: !!ui.here && e.dataset.go.startsWith("#/i/") && needsYou(s).some((i) => i.key === ui.here) }); }, back0: back,
  step: (e) => { const list = needsYou(s), k = list.findIndex((i) => i.key === ui.here); go(link(list[(k + Number(e.dataset.by) + list.length) % list.length]), { instead: true }); },
  onward: () => { const next = onward(s, ui, find(s, ui.here)); go(next ? link(next) : "#/", { instead: !!next }); },
  /** From a part of a sentence to the place that it tells of. The place lights up, because often it is in sight already. */
  jump: (e) => { const at = () => all("main [data-key]").find((x) => x.dataset.key === e.dataset.to); if (!at()) { ui.open.add(e.dataset.open ?? "waits"); draw(); } const to = at(); if (!to) return;
    for (let d = to.closest("details"); d; d = d.parentElement.closest("details")) d.open = true;
    const b = to.getBoundingClientRect(); if (b.top < 60 || b.top > innerHeight * .6) to.scrollIntoView({ block: "start" }); (to.querySelector(".main") ?? to.querySelector("h2, summary"))?.focus({ preventScroll: true }); to.animate([{ backgroundColor: "var(--violet-soft)" }, { backgroundColor: "transparent" }], { duration: 1400, easing: "ease-in" }); },
  /** From an issue to the condition that it serves, on the page of the project. */
  condition: (e) => { arriving = () => DO.jump(e); go(e.getAttribute("href")); },
  settle: () => { const f = needsYou(s)[0]; if (f) go(link(f)); else say(knowsWaits(s) ? "Nothing waits for you" : "Not known what waits for you"); },
  open: (e) => { // the button gives way to the rest of its list, and the focus goes to the first one of these
    const had = new Set(all("#app *")); ui.open.add(e.dataset.open); draw();
    const came = !e.isConnected && all("#app *").find((x) => !had.has(x));
    if (came) (came.querySelector(STOPS) ?? came).focus({ preventScroll: true });
  },
  shut: (e) => {
    if (!e.dataset.open) { shut(); if (e.href) go(e.getAttribute("href")); return; }
    ui.open.delete(e.dataset.open);
    draw();
    const over = e.getBoundingClientRect().top - document.querySelector(".toolbar").offsetHeight;
    if (e.isConnected && over < 0) scrollBy(0, over); // what was closed stays in sight
  },
  undo: (e) => undo(Number(e.dataset.m)), redo: redoLast, pause: (e) => { const ends = e.dataset.to ? e.dataset.to === "unpause" : s.settings.paused; popShut(true); act(ends ? "unpause" : "pause", {}, { at: { el: e }, more: ends ? "" : "What is in work goes on, and nothing new starts." }); draw(); },
  side: () => { if (ui.room === "mac") keep("sia-side", (ui.wide = !ui.wide) ? "shown" : "hidden"); else ui.over = !ui.over; draw(); if (ui.over) document.querySelector(".sidebar a")?.focus(); },
  ask: (e) => { // with the Line that should change, on the page of one. What was begun about something else is set aside
    const l = s.lines.find((x) => x.id === e.dataset.line), line = l && { id: l.id, name: l.name };
    if (ui.ask && ui.ask.line?.id === line?.id && over.hasWords(ui.ask)) takeUp(ui.ask); else newAsk(line && { line, project: SIA_ITSELF });
    open("ask");
  }, askSend: () => askSend(false), askLater: () => askSend(true), askThis: () => { newAsk({ text: ui.find.text.trim() }); open("ask"); },
  write: () => { if (ui.ask.talk) takeUp({ ...anew(ui.ask), id: newId() }); write(wishOf(ui.ask)); }, // a new talk, and the one before stays
  writeReply: () => { const told = ui.ask.reply?.trim(); if (told) write(told); else $("answer")?.focus(); }, askOwn: () => { ui.ask.own = !ui.ask.own; drawSheet(); },
  asideUse: (e) => { const f = ui.asides.find((x) => x.id === e.dataset.f); if (f) takeUp(f); drawSheet(); }, asideDrop: (e) => { dropForm(e.dataset.f); drawSheet(); },
  whenAdd: (e) => { redraw(() => (ui.ask.doneWhen = [...reading(), ""]))(e); last('[data-in="askWhen"]'); }, whenRemove: redraw((e) => (ui.ask.doneWhen = reading().filter((_, k) => k !== Number(e.dataset.k)))),
  find: () => { seek(""); open("finder"); }, hit: (e) => choose(e.dataset.pick), help: () => open("help"), stopAsk: () => open("stop"),
  stop: async () => { ui.stopping = true; drawSheet(); const res = await ask("/api/waiting/stop", { body: { confirm: true } }).catch(() => null), said = await res?.json().catch(() => null); ui.stopping = false; if (!res?.ok) return sayWrong({ field: "stop" }, said?.error ?? "The page’s server does not answer. Whether SIA stopped is not known."); shut(); say("SIA stopped"); store.look(); },
  start: async () => {
    if (ui.start === STARTS) return;
    Object.assign(ui, { start: STARTS, refusedThen: s.settings.refused }); draw();
    const res = await ask("/api/waiting/start", { body: { confirm: true } }).catch(() => null), said = await res?.json().catch(() => null);
    await store.look();
    ui.start = res?.ok ? null : said?.error ?? "The page’s server does not answer. Whether SIA started is not known.";
    if (res?.ok) say(said.result.split(/\.\s/)[0]); // it works, it worked already, or its start takes longer
    draw();
  },
  connect: () => { ui.which = ""; ui.connects.set("", next(ui.connect)); open("connect"); },
  connectRepositories: () => { ui.repositories = null; readRepositories(); drawSheet(); toStart($("sheet").querySelector("dialog")); },
  connectFolder: (e) => { // on the page of a project it opens the sheet of that one first
    const id = e.dataset.name, c = ui.connects.get(id);
    if (id && isBusy(c)) return connectOf(id, c);
    if (id) connectOf(id, { ...known(projectOf(id), written(c)), said: null, keeps: true });
    if (!id || s.home?.chooser) connectFolder();
  }, connectNow: () => connectNow(ui.connect), connectLook: () => connectLook(ui.connect), connectPick: (e) => connectLook(begin(e.dataset.repo, "github", ui.connect.typed)), connectOther: () => connectAt(begin("", ui.connect.from, ui.connect.typed)),
  connectFrom: (e) => { const c = ui.connect, typed = { ...c.typed, [c.from]: c.target }, { from } = e.dataset; if (from === "github") readRepositories(); connectAt(begin(typed[from], from, typed)); }, connectCommit: () => connectCommit(ui.connect), connectNoTests: () => connectLook({ ...ui.connect, gave: { ...ui.connect.gave, check: NO_TESTS, wrote: ui.connect.gave.check } }),
  connectSame: () => connectLook({ ...ui.connect, gave: { ...ui.connect.gave, same: true } }), connectAnother: () => connectAt(answered(ui.connect, "name")), connectHasTests: () => connectAt(answered(ui.connect, "check")), connectRewrite: (e) => connectAt(rewrite(ui.connect, e.dataset.needs)),
  connectChange: (e) => {
    const id = e.dataset.name ?? ui.which, c = ui.connects.get(id), now = known(projectOf(id), written(c) || projectOf(id).check || "");
    if (isOpen(c)) connectOf(id, c); else if (now.gave.check === NO_TESTS) connectFind(now); else connectOf(id, rewrite(now, "check"));
  },
  connectTry: (e) => { const id = e.dataset.name, c = ui.connects.get(id); ui.which = id; if (!isBusy(c)) connectTry(known(projectOf(id), written(c))); open("connect"); },
  connectAgain: () => connectTry(ui.connect),
  connectAsk: () => { const project = ui.which; DO.connectOpen(); newAsk({ project }); open("ask"); },
  connectOpen: () => { const id = ui.which || ui.connect.said.name; if (!ui.which) ui.connects.delete(""); shut(); go(`#/p/${id}`); },
  bring: (e) => bring(e), leaveOut: (e) => bring(e), offer: (e) => bring(e), askAgain: (e) => { const i = find(s, idIn(e)); if (i) askGiven(i.project, onceMore(i)); }, askNext: (e) => { const i = find(s, idIn(e)); if (i) askGiven(i.project, nextStep(i)); }, askTests: (e) => askGiven(e.dataset.name, FIRST_TESTS),
  saves: (e) => saves(e), openFolder: (e) => openFolder(e),
  goalAsk: (e) => { ui.goalOf = e.dataset.name; open("goal"); }, goalSave: () => giveGoal(), goalDrop: () => { delete ui.goals[ui.goalOf]; shut(); },
  takeOffAsk: (e) => { ui.takeOff = { name: e.dataset.name, going: false, said: "" }; open("takeOff"); }, takeOff: () => takeOff(),
  theme: (e) => { ui.theme = e.dataset.theme; const v = ui.theme === "system" ? null : ui.theme; keep("sia-theme", v); if (v) root.dataset.theme = v; else delete root.dataset.theme; },
  tell: async () => { // the browser is asked only here, for a click
    if (ui.tell === "on") { keep("sia-tell", "off"); return say("SIA does not tell you any more"); }
    const lets = await Notification.requestPermission();
    if (lets === "granted") keep("sia-tell", "on");
    draw(); // without the offer
    if (lets !== "granted") return say("Not turned on", { more: lets === "denied" ? over.NOT_LET : "Your browser asked you and got no answer." });
    say("SIA tells you when something waits", { more: "It works while this page is open in a tab." });
  },
  tellNot: () => { keep("sia-tell", "off"); draw(); say("SIA does not tell you", { more: "The SIA menu has this whenever you want it." }); },
  skip: () => document.querySelector("h1").focus(),
};
/** Opens the sheet for a wish with words of the page's own in it, which the person can change before they send them. */
const askGiven = (project, { text, doneWhen = null }) => { newAsk({ text, given: text, project, ...(doneWhen && { doneWhen, givenWhen: doneWhen }) }); open("ask"); };
const askBack = (id, title, label) => askGiven(id, { text: `Take back “${title}”${label ? ` (${label})` : ""}. Undo what it changed in the project.` });

// ---- Connecting a project. `ui.connects` says where that stands, for the next one and for each that SIA works on, so that one never takes the place
// of another. An answer that comes when something else stands there by now is dropped.
const answerTo = async (url, body = {}) => { const res = await ask(url, { body }).catch(() => null); return (await res?.json().catch(() => null)) ?? { error: "The page’s server does not answer.", unsure: true }; };
const projectOf = (id) => s.projects.find((p) => p.id === id) ?? { id, target: null, repo: null, check: null };
const isThere = (c) => ui.connects.get(c.of) === c, isShown = (c) => isThere(c) && ui.which === c.of && ui.dialog === "connect";
/** The sheet goes on to this. What had the focus is gone then, so the sheet begins anew. */
function connectAt(c, why = "") {
  ui.connects.set(c.of, c);
  if (!isShown(c)) return;
  ui.wrong = why ? { at: "connect", text: why } : null;
  drawSheet();
  toStart($("sheet").querySelector("dialog"));
}
/** Shows the sheet of this project, wherever it stands. */
function connectOf(id, c) {
  ui.which = id;
  ui.connects.set(id, c);
  if (ui.dialog === "connect") connectAt(c); else open("connect");
}
/** What stood there as `c` goes on as `next`, for a project that SIA works on. So it belongs to its name from now on, and the next one begins anew. */
function connected(c, next) {
  const { name } = next.said, now = { ...next, of: name, gave: { ...next.gave, name } };
  if (isThere(c)) { ui.connects.delete(c.of); if (ui.which === c.of) ui.which = now.of; }
  ui.connects.set(now.of, now);
  return now;
}
/**
 * Asks SIA what it would do. For a project that it works on already nothing is left to ask the person, so it does that, and tries the tests. `alone`:
 * no click asked for this, so SIA changes nothing by it, and what it would change waits for "Connect".
 */
async function connectLook(c, alone = false) {
  const now = given(c), { error } = onboard(now), of = { ...c, target: now.target, at: "looks", said: null, tried: null };
  if (error) return connectAt(c, error);
  connectAt(of);
  const { said, tries, saves, error: why } = await answerTo("/api/connect/look", now);
  if (!isThere(of)) return;
  const is = { ...(said ? saidOf(of, said) : unheard(of, why)), tries, saves };
  const goesOn = isDone(is) ? c.of || c.said?.needs === "public" : c.of && !alone;
  if (is.at !== "plan" || !said.connected || !goesOn || !(tries || isUntested(s, is))) return connectAt({ ...is, took: takes(s, is) });
  const mine = connected(of, { ...is, fresh: c.fresh || !c.of });
  if (!isDone(mine)) connectNow(mine); else if (tries) connectTry(mine); else connectAt({ ...mine, at: "connected" });
}
/** The field for the command of a project without tests, with the one that SIA finds there by now. */
async function connectFind(c) {
  const of = { ...c, at: "looks" };
  connectOf(c.of, of);
  const { said } = await answerTo("/api/connect/look", given(c));
  if (isThere(of)) connectAt(rewrite({ ...c, said: { ...c.said, found: said?.found } }, "check"));
}
/** SIA saves the first version of a folder when it would still hold what the page showed, and looks at the folder again. */
async function connectCommit(c) {
  const of = { ...c, at: "saves" };
  connectAt(of);
  const { said, error, unsure } = await answerTo("/api/connect/commit", { ...given(of), holds: of.said.holds });
  if (!isThere(of)) return;
  if (error) connectAt(said ? saidOf(of, said) : c, unsure ? `${error} Whether the first version was saved is not known.` : error); else connectLook(of);
}
async function connectNow(c) {
  const of = { ...c, at: "connects" }, { name, steps } = of.said, is = of.of ? "changed" : "connected";
  connectAt(of);
  const { said, error, unsure, tries } = await answerTo("/api/connect", { ...given(of), steps });
  if (error) {
    const then = said ? saidOf(of, said) : { ...of, at: "plan" }, there = isDone(then), shown = isShown(of); // `there`: another page was faster
    if (isThere(of)) connectAt(then, there || said?.says ? "" : unsure ? `${error} Whether the project is ${is} is not known.` : error);
    if (!shown) say(there ? `SIA works on ${name} already` : unsure ? `Whether ${name} is ${is} is not known` : `${name} is not ${is}`, { more: there ? "" : error });
    return;
  }
  await store.look();
  const shown = isShown(of), gave = { check: of.keeps ? of.gave.check : "", same: false }; // SIA has the command now, and only another one is still the person's
  const now = connected(of, { ...of, gave, said, at: "tries", tried: null, fresh: of.fresh || !of.of });
  if (tries) {
    if (!shown) say(`${name} is ${is}`);
    return connectTry(now, true);
  }
  if (isUntested(s, now)) {
    if (!shown) say(`${name} is ${is}`);
    return connectAt({ ...now, at: "connected" });
  }
  ui.connects.delete(name);
  if (shown) { shut(); go(`#/p/${name}`); }
  say(`${name} is ${is}`);
}
/** SIA tries the tests of a project that it works on, unless that `goesOn` already. Where the sheet does not show it any more, a notice says what came of it. */
async function connectTry(c, goesOn = false) {
  const of = { ...c, at: "tries", tried: null }, name = of.of;
  connectAt(of);
  let end = { goesOn };
  do end = await answerTo("/api/connect/try", { name, goesOn: end.goesOn }); while (end.goesOn);
  const { passed = null, says, notes, error } = end, now = { ...of, tried: { passed, says: says ?? error, notes } }, shown = isShown(of);
  if (isThere(of)) ui.connects.set(name, now);
  await store.look(); // its page knows it too
  if (!shown) say(passed ? `The tests of ${name} pass` : passed === false ? `The tests of ${name} did not pass` : `Not known yet whether the tests of ${name} pass`, { more: passed ? "" : passed === false ? "What SIA found stands on the page of the project." : says ?? error });
  else if (isShown(now)) { drawSheet(); const d = $("sheet").querySelector("dialog"); if (!d.contains(document.activeElement) || document.activeElement === d) toStart(d); }
}
/** The window for choosing one is the last thing that a person does, so what they choose there counts, whatever they did here meanwhile. */
async function connectFolder() {
  const id = ui.which, of = ui.connect;
  ui.wrong = null;
  drawSheet();
  const { path, error } = await answerTo("/api/connect/folder");
  if (error) await store.look(); // it says whether there is such a window at all
  if (path === null) return;
  if (error) return isThere(of) && connectAt(s.home?.chooser ? of : { ...of, from: "folder" }, error);
  if (!ui.dialog || ui.dialog === "connect") ui.which = id;
  const c = id ? { ...(ui.connects.get(id) ?? known(projectOf(id))), target: path } : path === ui.connect?.target ? ui.connect : begin(path, "folder", ui.connect?.typed);
  ui.connects.set(id, c);
  if (!ui.dialog) open("connect"); // the person closed it while they chose
  connectLook({ ...c, keeps: Boolean(id) });
}
async function readRepositories() {
  const { repositories, error, command } = await answerTo("/api/connect/repositories");
  ui.repositories = { all: repositories ?? [], why: error ?? "", command: command ?? "" };
  if (ui.dialog === "connect") drawSheet();
}
/** The clicks about the finished work of a project, each with what SIA is told, and what is so after it, or is not. */
const BRINGS = {
  bring: { act: "bring", so: "is in your folder now", not: "is not in your folder", of: "What was finished for" },
  leaveOut: { act: "leave-out", so: "is left out", not: "is not left out", of: "A change of" },
  offer: { act: "offer", so: "waits for you again", not: "does not wait for you again", of: "A change of" },
};
/** One of them. What SIA says of it stands in the card that has the button, and a notice says it to whoever went on to another page. */
async function bring({ dataset: { do: act, name, run } }) {
  const last = ui.brought, { act: does, so, not, of } = BRINGS[act], mine = ui.brought = { name, act, run: run ?? "", going: true, first: act === "bring" && neverIn(s, name), testedAt: projectOf(name).tests?.at ?? null, ...(act === "offer" && last?.run === run && last.act === "leaveOut" && { undoes: true, says: last.says }) };
  draw();
  const { all = false, brought = false, says = "", tries = false, error = "", unsure } = await answerTo("/api/connect/bring", { name, act: does, run });
  await store.look();
  const why = unsure ? `${error} Whether it ${so} is not known.` : error;
  if (ui.brought !== mine) return say(`${of} ${name} ${all ? so : not}`, { more: all ? [brought && mine.first && HERE_ONLY, tries && TRIES_NOW].filter(Boolean).join(" ") : tries ? TRIES_NOW : why || "Its page says why once you try again." });
  ui.brought = { ...mine, going: false, undoes: false, all, brought, says, tries, error: why, saw: JSON.stringify(s.projects.find((p) => p.id === name)?.bring ?? null) };
  draw();
}
/** Shows the person's folder of a project in the file manager of their computer. Where it did not open, the page says so where the click was. */
async function openFolder({ dataset: { name, at } }) {
  if (ui.opened?.going) return;
  const mine = ui.opened = { name, at, going: true };
  draw();
  const { error } = await answerTo("/api/connect/open", { name });
  if (ui.opened !== mine) return error && say("Not opened", { more: error });
  ui.opened = error ? { name, at, error } : null;
  draw();
}
/** Has SIA save versions of the person's folder of a project, or no more. What is so then stands where the click was, and a notice says it to whoever went on to another page. */
async function saves({ dataset: { name, at, on } }) {
  if (ui.saves?.going) return;
  const mine = ui.saves = { at, on: Boolean(on), going: true };
  draw();
  const { error, unsure } = await answerTo("/api/connect/saves", { name, on: mine.on });
  await store.look();
  const why = unsure ? `${error} Whether SIA saves versions of your folder now is not known.` : error ?? "";
  if (ui.saves !== mine) return say(why ? `Your folder of ${name}` : `SIA saves ${mine.on ? "versions" : "no new versions"} of your folder of ${name}`, { more: why });
  ui.saves = { ...mine, going: false, error: why };
  draw();
}
/** Gives a project the goal that the person wrote. */
async function giveGoal() {
  const name = ui.goalOf, text = over.toSave(s, ui);
  if (!text) return;
  ui.goals[name].text = text; // as SIA gets it
  ui.giving.add(name); ui.wrong = null;
  drawSheet();
  const { error, unsure } = await answerTo("/api/connect/goal", { name, text });
  await store.look();
  ui.giving.delete(name);
  const shown = ui.dialog === "goal" && ui.goalOf === name; // the person can be at another project by now
  if (error && projectOf(name).goal?.text !== text) return sayWrong({ field: shown ? "goal" : null }, unsure ? `${error} Whether SIA has the goal of ${name} is not known.` : error);
  delete ui.goals[name];
  if (shown) shut();
  say(`SIA knows what you want from ${name}`);
}
/** Takes a project off SIA. Its page is gone then, so the list of the others stands behind what SIA said. */
async function takeOff() {
  const off = ui.takeOff, { name } = off;
  off.going = true; ui.wrong = null;
  drawSheet();
  const { result, error, unsure } = await answerTo("/api/connect/remove", { name });
  off.going = false;
  if (error) return sayWrong({ field: "takeOff" }, unsure ? `${error} Whether SIA still works on ${name} is not known.` : error);
  ui.connects.delete(name);
  off.said = result;
  if (ui.route.view === "p" && ui.route.a === name) go("#/projects");
  await store.look();
  if (ui.dialog !== "takeOff") return say(`SIA works on ${name} no more`);
  drawSheet();
  toStart($("sheet").querySelector("dialog"));
}

/** A move as a button of it would carry it. */
const asOn = (i, m) => ({ dataset: { id: i.key, saw: sawOf(i), text: m.text ?? "", url: m.url } });
const press = (i, m) => DO[m.act](asOn(i, m));
const hits = () => over.found(s, ui).flatMap(([, xs]) => xs);
const seek = (text) => { ui.find = { text, pick: null }; ui.find.pick = hits()[0]?.id ?? null; };
function choose(id) {
  const h = hits().find((x) => x.id === id), here = ui.here && find(s, ui.here);
  if (!h) return;
  shut();
  h.move ? press(here, h.move) : h.go ? go(h.go) : DO[h.act]({ dataset: h.about ?? {} });
}

// A click counts only when a person made it. What is on the page can come from anybody who wrote an issue.
addEventListener("click", theirs((e) => {
  if (!e.isTrusted) return;
  if (e.detail > 1) return e.preventDefault(); // the second click of a double click: the first one changed what is under the pointer
  const el = e.target.closest("[data-do]"), a = e.target.closest("a[href^='#']");
  tipHide();
  if ((el ?? a) && !isMeant(el ?? a, e)) return e.preventDefault();
  if (el && !el.disabled) {
    if (el.dataset.saw && isNew(e.detail ? decidedAt : Math.max(changedAt, decidedAt))) return;
    if (el.tagName === "A") e.preventDefault();
    byMouse = e.detail > 0 && el.dataset.keyhint?.length === 1 ? el.dataset.keyhint : "";
    if (el.matches("[role^=menuitem]")) popShut(true); // a chosen menu item always closes its menu
    DO[el.dataset.do](el, e);
    byMouse = "";
  } else if (a) { e.preventDefault(); popShut(); go(a.getAttribute("href")); }
}));
addEventListener("contextmenu", (e) => { const row = e.target.closest?.("[data-row][data-issue]"); if (!row || e.target.closest("textarea, input")) return; e.preventDefault(); popOpen("context", { id: row.dataset.issue, whole: row.matches(".wait"), point: [e.clientX, e.clientY] }); });

/** What the person wrote in the sheet of a project. */
const gives = (more) => ui.connects.set(ui.which, { ...ui.connect, gave: { ...ui.connect.gave, ...more } });
addEventListener("input", theirs((e) => {
  const t = e.target, k = Number(t.dataset.k), a = ui.ask;
  if (t.dataset.draft !== undefined) { const saw = t.dataset.draft, i = s.issues.find((x) => sawOf(x) === saw); ui.drafts[saw] = { ...(i ? { name: i.label, asks: i.need?.text ?? i.title } : ui.drafts[saw]), text: t.value }; return remember(); }
  const f = { find: () => seek(t.value), askText: () => (a.text = t.value), askTitle: () => (a.title = t.value), askProject: () => askFor(t.value), askWhen: () => (a.doneWhen = reading().map((w, i) => (i === k ? t.value : w))),
    askReply: () => (a.reply = t.value), cardTitle: () => { draftOf(a).title = t.value; a.changed = true; }, cardBody: () => { draftOf(a).body = t.value; a.changed = true; },
    goalText: () => ((ui.goals[ui.goalOf] ??= { had: t.dataset.value }).text = t.value), connectTarget: () => ui.connects.set(ui.which, ui.which ? { ...ui.connect, target: t.value, from: "folder" } : begin(t.value, ui.connect.from, ui.connect.typed)), connectName: () => gives({ name: t.value }), connectCheck: () => gives({ check: t.value }) }[t.dataset.in];
  if (f) { f(); drawSheet(); remember(); }
}));

// ---- Keys. Each move and each command has one, and the tables in buttons.js say which.
let chord = 0;
function walk(by) {
  const rows = mains(), k = rows.indexOf(document.activeElement.closest?.("[data-row]")?.querySelector(".main")), to = rows[k < 0 ? (by > 0 ? 0 : rows.length - 1) : Math.max(0, Math.min(rows.length - 1, k + by))];
  to?.focus({ preventScroll: true, focusVisible: true });
  to?.scrollIntoView({ block: "nearest" });
}
/** Up, down, first, last and letters inside a menu. */
function menuKey(e, key) {
  const items = all("#pop [role^=menuitem]:not(:disabled)"), k = items.indexOf(document.activeElement);
  const to = key === "arrowdown" ? items[(k + 1) % items.length] : key === "arrowup" ? items[(k <= 0 ? items.length : k) - 1] : key === "home" ? items[0] : key === "end" ? items.at(-1) : key.length === 1 && !e.metaKey ? [...items.slice(k + 1), ...items].find((x) => x.querySelector("span").textContent.toLowerCase().startsWith(key)) : null;
  if (key === "tab") { e.preventDefault(); return popShut(true); }
  if (to) { e.preventDefault(); to.focus(); }
}
addEventListener("keydown", theirs((e) => {
  if (!e.isTrusted || ui.lock || e.isComposing || e.keyCode === 229) return; // 229: Return ends a word in an input method, as for Chinese
  const t = e.target, typing = /INPUT|TEXTAREA|SELECT/.test(t.tagName), key = e.key.toLowerCase(), cmd = e.metaKey || e.ctrlKey;
  // A held key repeats. Going through a list may repeat, and typing. A move or a command never does, or one long press would answer what nobody has seen.
  if (e.repeat && !(typing && !cmd) && (cmd || e.altKey || !/^(arrow.*|page.*|home|end|tab|j|k)$/.test(key))) { if (key === "enter" || (cmd && key === "k")) e.preventDefault(); return; }
  if (cmd && key === "k") { e.preventDefault(); return ui.dialog === "finder" ? shut() : DO.find(); }
  if (cmd && key === "s" && (e.altKey || (e.ctrlKey && e.metaKey))) { e.preventDefault(); return DO.side(); }
  if (cmd && key === "enter" && t.dataset.send) { e.preventDefault(); return DO[t.dataset.send]({ dataset: { id: t.dataset.id, saw: t.dataset.draft, text: t.dataset.text } }); }
  if (cmd && key === "enter" && ui.dialog === "ask") { e.preventDefault(); if (!ui.ask.writes) DO.askSend(); return; }
  if (ui.dialog === "finder" && ["arrowdown", "arrowup", "enter"].includes(key)) {
    e.preventDefault();
    if (key === "enter") return choose(ui.find.pick);
    const ids = hits().map((h) => h.id), k = ids.indexOf(ui.find.pick), n = ids.length;
    ui.find.pick = ids[key === "arrowdown" ? (k + 1) % n : (Math.max(k, 0) + n - 1) % n] ?? null;
    drawSheet();
    return document.querySelector("#hits [aria-selected=true]")?.scrollIntoView({ block: "nearest" });
  }
  if (key === "enter" && t.dataset.enter) { // the only one that is left to pick, or the button of this field
    e.preventDefault();
    const picks = all("#sheet .picks .pick"), b = picks.length === 1 ? picks[0] : document.querySelector(`#sheet [data-do=${t.dataset.enter}]:not(:disabled)`);
    return b && isMeant(b, e) && DO[b.dataset.do](b);
  }
  if (ui.pop && key === "escape") { e.preventDefault(); return popShut(true); }
  if (ui.pop && over.isMenu(ui.pop.kind)) { if (key !== "enter" && key !== " ") menuKey(e, key); return; }
  if (ui.pop && key === "tab") { const xs = all("#pop button, #pop textarea").filter((x) => x.tabIndex >= 0), end = e.shiftKey ? xs[0] : xs.at(-1); if (t === end || !$("pop").contains(t)) { e.preventDefault(); (e.shiftKey ? xs.at(-1) : xs[0])?.focus(); } return; }
  if (t.matches(SCRUB)) {
    const by = { arrowleft: 1, arrowdown: 1, arrowright: -1, arrowup: -1, pagedown: 15, pageup: -15, home: 60, end: -60 }[key];
    if (by) { e.preventDefault(); return pointAt(within((ui.at ?? 0) + by)); }
    if (key === "escape") return t.blur();
  }
  if (key === "escape" && !ui.dialog) { if (typing) return t.blur(); if (ui.over) return DO.side(); return back(); }
  if (ui.dialog || ui.pop || typing) return;
  if (cmd && key === "z") { e.preventDefault(); return e.shiftKey ? redoLast() : undo(); }
  if (cmd) return;
  const row = t.closest?.("[data-row]"), i = find(s, row?.dataset.issue ?? ui.here ?? "");
  if (e.shiftKey && key === "f10" && row?.dataset.issue) { e.preventDefault(); const b = t.getBoundingClientRect(); return popOpen("context", { id: row.dataset.issue, whole: row.matches(".wait"), point: [b.left + 12, b.bottom] }, { byKey: true }); }
  if (e.altKey) return;
  if (Date.now() - chord < 1200) {
    chord = 0;
    const p = s.projects[Number(key) - 1], to = COMMANDS(s, ui).find((c) => c.key?.toLowerCase() === `g ${key}`)?.go ?? (p && `#/p/${p.id}`);
    if (to) { e.preventDefault(); return go(to); }
  }
  if (key === "g") return void (chord = Date.now());
  const m = i && allMoves(s, i).find((x) => x.key === key);
  if (m && !isRead(i)) return e.preventDefault();
  if (m) { e.preventDefault(); return !row || inRow(i, m, row.matches(".wait")) ? press(i, m) : go(link(i)); } // what the row does not show is read first
  const c = COMMANDS(s, ui).find((x) => x.key?.toLowerCase() === key);
  if (c) { e.preventDefault(); return DO[c.act]({ dataset: c.about ?? {} }); }
  const by = { j: 1, k: -1, ...(row ? { arrowdown: 1, arrowup: -1 } : {}) }[key];
  if (!by) return;
  e.preventDefault();
  if (!row && ui.here && needsYou(s).some((x) => x.key === ui.here)) DO.step({ dataset: { by } }); else walk(by);
}));

draw();
store.seen(true); // also behind another tab the title says how much waits
looks();
takeLeft();
