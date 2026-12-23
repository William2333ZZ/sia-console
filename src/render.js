// Pure functions: view model -> HTML string. All text is escaped; numbers are coerced before they reach a style.
import { cardTarget, PROPOSAL_KINDS, TITLE_MAX, streamingText } from "./chat.js";
import { FROM_KERNEL, FROM_KEEPER, KERNEL_CHANGE, KINDS, QUESTION_ISSUE, OLD_SIA, TEXT_MAX, ORDER_BODY_MAX, chosenPlace, confirmText, fromWhom, kindOf, needsCount, needsSummary, orderKind, placeKey, placeLabel, placeOf, takesOf } from "./waiting.js";
import { EXPORTED_DELIVERIES, HARNESS_LABELS, PAUSED_LABELS, SEAT_STATE_LABELS, STATION_LABELS, WHO_LABELS, formatClock, formatSpan, labelOf, needsOpen, seatLabel, versionText } from "./model.js";
import { factoryNow, idleReasons, pausedWhy } from "./home.js";
import { runHref } from "./route.js";

/** Escapes only, never rewrites: it also serves data-* attribute values used as ids. */
export function esc(v) {
  return String(v ?? "")
    .replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

const n = (v) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
export const pad2 = (v) => String(v).padStart(2, "0");
/** The parts that are there, with a dot between them. Each part is HTML already. */
export const dots = (parts) => parts.filter(Boolean).join(" · ");
export const orderRef = (item) => (item === null || item === undefined ? "" : `Order ${esc(item)}`);

/** An empty block. With a hint it also says what would be here and what to do; the hint is the page's own markup, never data. */
export const empty = (text, hint = "") => `<p class="empty">${hint ? `<b>${esc(text)}</b>${hint}` : esc(text)}</p>`;

/** A list with nothing in it that is not "none": the data has a gap (vm.gap), so there may be some. */
export const unknownList = (vm, what) => empty(`The ${what} are unknown.`, `${vm.source.kind === "live" ? "Some of SIA's records could not be read." : "There is no data to show."} That does not mean that there are none.`);

/** A count as far as it is known: with a gap in the data it is the least there are, and nothing at all is not 0. null: not known. */
export const countOf = (count, gap) => (gap ? (count ? `${count}+` : null) : count);

/** The head of a section: its title, and a few words or a link at the right. Both are the page's own markup. With an id it can take the focus. */
export const subHead = (title, meta = "", id = "") => `<div class="sub-head"><h2 class="sub-title"${id ? ` id="${id}" tabindex="-1"` : ""}>${title}</h2>${meta ? `<p class="sub-meta">${meta}</p>` : ""}</div>`;

/** A number with its name, in the head of a page. */
export const figure = (value, name) => `<span><b>${esc(value ?? "—")}</b>${name}</span>`;

/** Text from the data inside a label in spaced capitals: it keeps its own case. */
const asIs = (text) => `<span class="is-raw">${esc(text)}</span>`;

/** A state in a word. `mark` and `tone` say it a second time; "is-raw" is a word from the data, which keeps its own case. */
export const stamp = (text, tone = "", mark = "") => `<span class="stamp${tone ? ` ${tone}` : ""}">${mark ? `<span aria-hidden="true">${mark}</span>` : ""}<span>${esc(text)}</span></span>`;
const UNKNOWN = ["is-raw", "?"];
/** The tone of a word that the console may or may not know itself. */
export const toneOf = (tone, known) => (known ? tone : `${tone} is-raw`.trim());
/** Names of states and programs that the console writes itself; any other one is as the data has it. */
const OWN_WORDS = new Set([SEAT_STATE_LABELS, HARNESS_LABELS, PAUSED_LABELS].flatMap(Object.values).concat("Unknown", "Plan"));
const named = (label) => (OWN_WORDS.has(label) ? esc(label) : asIs(label));

const RUN_STAMPS = { running: ["solid", "●"], waiting: ["act", "◐"], succeeded: ["", "✓"], failed: ["failed", "✕"], stopped: ["thick", "❚❚"], abandoned: ["dash", "⊘"], ended: ["", "■"] };
export const runStamp = (r) => stamp(r.stateLabel, ...labelOf(RUN_STAMPS, r.state, UNKNOWN));

const KIND_STAMPS = { [KINDS.question]: ["solid"], [KINDS.approval]: ["accent"], [QUESTION_ISSUE]: ["solid"], [FROM_KEEPER]: ["solid"], [FROM_KERNEL]: ["solid"], [KERNEL_CHANGE]: ["accent"], "Order to approve": ["accent"], "Failed Order": ["failed", "✕"], Damaged: ["failed", "✕"], Stopped: ["thick", "❚❚"], "All answers in": ["thick", "✓"] };
/** What kind of thing waits for the person. */
export const kindStamp = (kind) => stamp(kind, ...labelOf(KIND_STAMPS, kind, UNKNOWN));

/**
 * Long text for reading, with every character of it still there: a heading line is set as a heading, a fenced block in the
 * fixed-width font. The marks stay, so what a person approves is what was written.
 */
export function prose(text) {
  let fenced = false;
  return String(text ?? "").split("\n").map((line) => {
    const fence = /^\s*```/.test(line);
    const code = fenced || fence;
    if (fence) fenced = !fenced;
    if (code) return `<code>${esc(line)}</code>`;
    return /^#{1,6}[ \t]+\S/.test(line) ? `<b>${esc(line)}</b>` : esc(line);
  }).join("\n");
}

const STATION_CLASS = Object.keys(STATION_LABELS);
const stationClass = (s) => (s.paint ? s.paint.cls : s.known && STATION_CLASS.includes(s.station) ? `st-${s.station}` : "st-unknown");
/** With a Line pack, a Station's colour comes from the data (validated to #rrggbb in the model); otherwise "". */
const paintStyle = (s) => (s.paint?.style ? `${s.paint.style};` : "");

// ---------- Above every page ----------

const alertBanner = (title, text) => `<div class="banner is-alert" role="alert"><p class="banner-in">${stamp(title, "failed", "✕")}${text}</p></div>`;

/** On every page: the data is not the factory's own, or not the present. */
export function renderBanner({ source, age, asOf }) {
  if (source.contact === "lost") return alertBanner("Contact lost", `${source.serverDown ? "The server does not answer." : "The factory's data cannot be read now; Home says why."} What is below was read before${asOf ? ` (${esc(asOf)})` : ""} and is not the present.`);
  if (source.kind !== "live") return `<div class="banner" role="status"><p class="banner-in">${stamp("No data to show", "thick", "?")}Reason: ${esc(source.reason || "unknown")}</p></div>`;
  if (age?.level === "stale") return alertBanner("Stale data", `The data is ${esc(age.text)} old${age.asOf ? ` (${esc(age.asOf)})` : ""} and has not updated since. What is below is not the present.`);
  return "";
}

/** Problems in the data that make this page misleading, in plain words; the original text is one click away. None here: "". */
export function renderNotices(notices, page) {
  const here = notices.filter((x) => x.pages === null || x.pages.includes(page));
  if (!here.length) return "";
  const raw = here.flatMap((x) => x.raw).map((t) => `<li>${esc(t)}</li>`).join("");
  return `<div class="banner"><div class="banner-in">${here.map((x) => `<p role="status">${stamp("Incomplete", "thick", "?")}${esc(x.text)}</p>`).join("")}<details><summary>Details for whoever fixes it</summary><ul>${raw}</ul></details></div></div>`;
}

/** When the data was written, in the masthead. Its mark is hollow and red when that is not the present; the banner then says why. */
export function renderClock(vm) {
  const { source, age, moment, asOf } = vm;
  const clock = (current, words) => `<i class="dot${current ? "" : " is-old"}" aria-hidden="true"></i><span>${words}${current ? "" : `<span class="sr">, not current</span>`}</span>`;
  if (source.kind !== "live") return clock(false, "no data");
  if (source.contact === "lost" || age?.level === "stale" || !moment) return clock(false, `as of ${esc(asOf ?? "an unknown time")}`);
  return clock(true, `as of ${esc(moment.time)}${age ? ` · ${esc(age.text)} old` : `<span class="meta-zone"> ${esc(moment.zone)}</span>`}`);
}

// ---------- Factory ----------

function renderFilterGroup(vm, g, count = () => "") {
  const sel = vm.selection[g.key] ?? [];
  const chips = g.options.map((o) => `<button type="button" class="chip" aria-pressed="${sel.includes(o.value)}" data-group="${esc(g.key)}" data-value="${esc(o.value)}">${esc(o.label)}${count(o)}</button>`).join("");
  return `<div class="chips" role="group" aria-label="${esc(g.label)}"><span class="chips-label">${esc(g.label)}</span>${chips}</div>`;
}

/** The Agency filter alone, for Results and Lines: the same choice as on Factory. "" when there is no choice to make. */
export function renderAgencyFilter(vm) {
  const g = vm.filters.find((x) => x.key === "agency");
  return g && g.options.length > 1 ? renderFilterGroup(vm, g) : "";
}

/** The numbers count Seats. A group with one option has nothing to choose and is left out, unless it is selected. */
export function renderFilters(vm) {
  const groups = vm.filters.filter((g) => g.options.length > 1 || vm.selection[g.key]?.length).map((g) => renderFilterGroup(vm, g, (o) => `<span class="n">${n(o.count)}</span>`)).join("");
  if (!groups || !vm.selectedCount) return groups;
  return `${groups}<div class="chips"><button type="button" class="chip" data-clear="1">Clear</button><span class="chips-label" role="status">Showing ${vm.seats.length} of ${vm.seatTotal} Seats</span></div>`;
}

/** The last part of the window, or all of it. "" when there is nothing to choose. */
export const RANGE_MINUTES = 30;
export function renderRange({ window: win, view }) {
  if (!win || win.minutes <= RANGE_MINUTES) return "";
  const button = (minutes, label) => `<button type="button" data-range="${minutes}" aria-pressed="${view.minutes === minutes}">${label}</button>`;
  return button(RANGE_MINUTES, `${RANGE_MINUTES} min`) + button(win.minutes, "Whole window");
}

/** The time that the timeline shows. */
export const renderWindow = ({ view: w }) => (w ? `${esc(w.from)} → ${esc(w.to)} · ${n(w.minutes)} min` : "Window unknown");

/** One Station of one Run, as a link to that Run. `past`: the Run is over on this Seat, so it stands back behind the one at work. */
function renderBar(s, { key, past }) {
  const what = `${s.stationLabel}${s.item !== null ? ` · #${s.item}` : ""}`;
  const time = `${s.timeText}${s.clippedStart ? ", starts before the window" : ""}`;
  const tip = `<span class="ftip" role="tooltip"><b>${esc(what)}</b>${s.title ? `<span>${esc(s.title)}</span>` : ""}<span class="mono">${esc(time)}</span><span class="mono">${dots([esc(s.run || "Run not stated"), esc(s.lineLabel), esc(s.agency), s.live ? "live now" : ""])}</span></span>`;
  const aria = [what, s.title, time, s.live ? "live now" : ""].filter(Boolean).join(", ");
  return `<li><a class="fbar ${stationClass(s)}${s.live ? " is-live" : ""}${past ? " is-past" : ""}" href="${esc(runHref(s.run))}" style="${paintStyle(s)}left:${n(s.left)}%;width:${n(s.width)}%;--at:${n(s.left)}" aria-label="${esc(aria)}" data-run="${esc(s.run)}" data-seg="${esc(key)}">${tip}</a></li>`;
}

const seatWaits = (seat) => seat.state === "waiting" || seat.current?.station === "wait";
const seatClass = (seat) => (seatWaits(seat) ? "is-waiting" : seat.busy ? "is-busy" : "is-idle");

export function renderRow(seat) {
  // A Run that just went on has no open step yet, but it is the one at work here
  const live = new Set([seat.currentRun, ...seat.segments.filter((s) => s.live).map((s) => s.run)].filter(Boolean));
  const bars = seat.segments.map((s) => renderBar(s, { key: `${seat.id}:${s.segId}`, past: !s.live && !live.has(s.run) })).join("");
  const hover = [dots([seat.name, seat.machine, seat.agency]), ...seat.models.map((m) => `${m.role}: ${m.model}`)].join("\n");
  return `<li class="frow ${seatClass(seat)}" data-seat="${esc(seat.id)}"><p class="frow-label" title="${esc(hover)}"><b>${esc(seatLabel(seat.id))}</b><em>${named(seatWaits(seat) ? STATION_LABELS.wait : seat.stateLabel)}</em></p><ul class="ftrack">${bars}</ul></li>`;
}

/** Axis width assumed before it is measured (narrow on purpose: better to hide a tick than to overlap text). */
export const DEFAULT_AXIS_PX = 240;
export const DEFAULT_FONT_PX = 12;

/**
 * Ticks give way to the "Now" label, in pixels: measure = { axisPx: width of the tick row, fontPx: tick font size }.
 * Estimate: the label takes about 2.2 font sizes (plus 0.4 of right padding when right-aligned); a tick is monospace, 0.6 per character, plus a 0.5 gap.
 */
export function clashRange(nowPct, nowRight, label, measure = {}) {
  const axis = measure.axisPx > 0 ? measure.axisPx : DEFAULT_AXIS_PX;
  const f = measure.fontPx > 0 ? measure.fontPx : DEFAULT_FONT_PX;
  const half = (String(label).length * 0.6 * f) / 2;
  const gap = 0.5 * f;
  const toPct = (px) => (px / axis) * 100;
  if (nowRight) return [nowPct - toPct(2.6 * f + half + gap), nowPct + toPct(half)];
  return [nowPct - toPct(1.1 * f + half + gap), nowPct + toPct(1.1 * f + half + gap)];
}

const isStill = (seat) => !seat.busy && seat.state !== "waiting" && !seat.segments.length;
/** When no Seat shown has anything to show: what each would say, said once. null when they differ or something is there. */
function stillText(vm) {
  if (!vm.seats.length || !vm.seats.every(isStill)) return null;
  const said = new Set(vm.seats.map((s) => s.idleLine));
  return said.size === 1 ? [...said][0] : null;
}

/**
 * Between Factory's head and the timeline: what is not known, what is paused, and why nothing goes on. That the next Run will show
 * up is only said while nothing is known to hold it back and the page still hears from SIA.
 */
export function renderStanding(vm) {
  if (vm.source.kind !== "live") return "";
  if (vm.records === "unreadable") {
    const { text, why } = factoryNow(vm);
    return `<p class="note">${stamp(text, "thick", "?")}${esc(why)}</p>`;
  }
  const still = stillText(vm);
  const pauses = vm.paused.map((p) => `<p class="note">${stamp(`${p.label} paused`, toneOf("thick", OWN_WORDS.has(p.label)), "❚❚")}${esc(pausedWhy(p))}</p>`).join("");
  if (still === null || vm.records === "none") return pauses;
  const heard = vm.source.contact === "live" && vm.age?.level !== "stale";
  const why = idleReasons(vm).slice(vm.paused.length);
  return `<p class="note"><b>${esc(still)}.</b> ${esc(why.join(" ") || (heard && !pauses ? "The next Run shows up here by itself." : ""))}</p>${pauses}`;
}

/** The Stations on the timeline, each once, and what a live one looks like. With a Line pack: all of the Line's, then the Kernel's chores. */
function renderLegend(vm) {
  const row = ({ cls, style = "", label, apart = false }) => `<li${apart ? ' class="is-apart"' : ""}><i class="sw ${esc(cls)}"${style ? ` style="${style}"` : ""} aria-hidden="true"></i>${esc(label)}</li>`;
  const segs = vm.seats.flatMap((s) => s.segments);
  const at = (s) => (STATION_CLASS.includes(s.station) ? STATION_CLASS.indexOf(s.station) : STATION_CLASS.length);
  const shown = [...new Map(segs.map((s) => [s.station, s])).values()].sort((a, b) => at(a) - at(b));
  const stations = vm.line
    ? vm.line.stations.map((s) => row({ ...s.paint, label: s.label })).join("") + vm.line.chores.map((c, i) => row({ ...c.paint, label: c.label, apart: i === 0 })).join("")
    : shown.map((s) => row({ cls: stationClass(s), label: s.stationLabel })).join("");
  const live = segs.some((s) => s.live) ? row({ cls: "st-implement is-live", label: "Live now", apart: true }) : "";
  return stations ? `<ul class="legend">${stations}${live}</ul>` : "";
}

/** One row for each Seat, one bar for each Station of a Run. */
export function renderTimeline(vm, measure = {}) {
  if (vm.source.kind !== "live") return "";
  if (!vm.view) return empty("The data has no valid window, so there is no timeline.");
  if (!vm.seatsKnown) return empty("The Seats are unknown.", "SIA's settings, which say how many there are, are missing or could not be read.");
  if (!vm.seatTotal) return empty("No Seats yet.", "Each Seat gets a row here, and each bar on it is a Station at work. SIA's own settings say how many Seats there are.");
  if (!vm.seats.length) return empty("No Seat matches the selected filters.");
  const hasNow = vm.nowPct !== null;
  const nowRight = hasNow && vm.nowPct > 90;
  const clashes = (t) => {
    const [lo, hi] = clashRange(vm.nowPct, nowRight, t.label, measure);
    return t.pct > lo && t.pct < hi;
  };
  const lines = vm.ticks.map((t) => `<i style="left:${n(t.pct)}%"></i>`).join("") + (hasNow ? `<i class="is-now" style="left:${n(vm.nowPct)}%"></i>` : "");
  const ticks = vm.ticks.filter((t) => !hasNow || !clashes(t)).map((t) => `<span class="ftick" style="left:${n(t.pct)}%">${esc(t.label)}</span>`).join("") + (hasNow ? `<span class="ftick is-now${nowRight ? " is-late" : ""}" style="left:${n(vm.nowPct)}%">Now</span>` : "");
  return `<div class="fmap"><div class="fgrid" aria-hidden="true">${lines}</div><ul>${vm.seats.map(renderRow).join("")}</ul><div class="faxis" aria-hidden="true">${ticks}</div></div>${renderLegend(vm)}`;
}

const seatLink = (id, words) => `<a class="seat-link" href="${esc(runHref(id))}">${words} <span class="mono">${esc(id)}</span> <span aria-hidden="true">→</span></a>`;

/** A Seat in words: what it works on, or how long it has been idle, and the way to the Run. */
function renderSeat(vm, seat) {
  const top = (state) => `<div class="seat-top"><h3 class="seat-no">${esc(seatLabel(seat.id))}</h3>${state}</div>`;
  const where = dots([seat.harnessLabel, seat.agency].map(esc));
  if (!seat.busy && seat.state !== "waiting") {
    const last = vm.runs.filter((r) => r.seatId === String(seat.id)).sort((a, b) => (b.startMs ?? 0) - (a.startMs ?? 0))[0];
    return `<li class="seat is-idle">${top(stamp(seat.stateLabel, toneOf("dash", OWN_WORDS.has(seat.stateLabel))))}${seat.idleLine === seat.stateLabel ? "" : `<p class="seat-meta">${esc(seat.idleLine)}</p>`}<p class="seat-meta">${where}</p>${last ? seatLink(last.id, "Last Run") : ""}</li>`;
  }
  const c = seat.current;
  const run = vm.runs.find((r) => r.id === seat.currentRun);
  const state = seatWaits(seat) ? stamp(STATION_LABELS.wait, "act", "◐") : c?.stationLabel ? stamp(c.stationLabel, toneOf("solid", c.known), "●") : stamp(seat.stateLabel, "solid", "●");
  const title = c?.title || run?.title || (seat.busy ? (c ? "" : "Busy, with no detail of the current work") : "Waiting for a decision");
  const meta = dots([orderRef(c?.item), run?.totalText && esc(run.totalText), esc(c?.model)]);
  return `<li class="seat ${seatClass(seat)}">${top(state)}<p class="seat-title">${esc(title)}</p>${meta ? `<p class="seat-meta">${meta}</p>` : ""}<p class="seat-meta">${where}</p>${c?.lastLine ? `<p class="seat-last">${esc(c.lastLine)}</p>` : ""}${seat.currentRun ? seatLink(seat.currentRun, "Run") : ""}</li>`;
}

export function renderSeats(vm) {
  if (!vm.seats.length) return "";
  const count = vm.seats.length === vm.seatTotal ? `${vm.seatTotal} in all` : `${vm.seats.length} of ${vm.seatTotal}`;
  return `${subHead("Seats", count)}<ul class="seats">${vm.seats.map((s) => renderSeat(vm, s)).join("")}</ul>`;
}

/** A Station's share of a Run's time, as a bar in the Station's own tone and pattern. */
export const stationBar = (s) => `<span class="st-bar" aria-hidden="true"><i class="${stationClass(s)}" style="${paintStyle(s)}width:${n(s.pct)}%"></i></span>`;

/** What a Run delivered: a link when the data gives a web address. "" when nothing is recorded. */
export const deliveredLink = (d) => (d.link ? (d.link.url ? `<a href="${esc(d.link.url)}" target="_blank" rel="noopener noreferrer">${esc(d.link.text)}</a>` : `<span class="mono">${esc(d.link.text)}</span>`) : "");

// ---------- Results ----------

const DECISION_STAMPS = { thinking: ["dash", "◐"], approved: ["", "✓"], rejected: ["thick", "✕"], answered: ["", "↵"] };
export const decisionStamp = (d) => stamp(d.kindLabel || "Unknown", ...labelOf(DECISION_STAMPS, d.kind, UNKNOWN));

/** What the export calls the decision Agent. */
const DECIDER = "decision-maker";

/** Whether anything ever ran here: then an empty list is only about the time that the data covers, not "none yet". */
const hasRun = (vm) => vm.runsTotal > 0 || vm.runs.length > 0;

export function renderDecisions(vm) {
  const d = vm.decisions;
  const head = subHead("Decided", d.total ? `${d.total} recent` : "");
  if (!d.items.length) return `${head}${vm.decisionsGap ? unknownList(vm, "decisions") : empty(hasRun(vm) ? "No decisions today." : "No decisions yet.", "When the decision Agent settles something for you, its choice and its reason are listed here.")}`;
  const rows = d.items
    .map((i) => {
      const when = i.kind === "thinking" && i.ago ? `for ${i.ago}` : (i.at ?? "time unknown");
      return `<li class="drow"><p class="drow-top"><span class="d-time">${esc(when)}</span>${decisionStamp(i)}${i.waited ? `<span class="d-time">${esc(i.waited)}</span>` : ""}${i.by && i.by !== DECIDER ? `<span class="d-time">${esc(i.by)}</span>` : ""}</p><p class="d-subj">${esc(i.subject)}</p>${i.reason ? `<p class="reason">${esc(i.reason)}</p>` : ""}</li>`;
    })
    .join("");
  return `${head}<p class="hint note">Made by the decision Agent unless a row says otherwise, newest first.</p><ul>${rows}</ul>${d.total > d.items.length ? `<p class="hint note">Older ones are not listed.</p>` : ""}`;
}

export function renderFeed(vm) {
  const f = vm.feed;
  const head = subHead("Dispatches", "newest first");
  if (!f.count) return `${head}${vm.gap ? unknownList(vm, "events") : empty(hasRun(vm) && vm.window ? `No events in the last ${formatSpan(vm.window.minutes * 60000)}.` : "No events yet.", "Each step the factory takes is listed here, newest first.")}`;
  const rows = f.items.map((e) => `<li><span class="disp-time">${esc(e.at ?? "--:--")}</span><span class="disp-seat">${esc(e.seat === null ? "" : seatLabel(e.seat))}</span><span>${dots([esc(e.kindLabel), esc(e.text)])}</span></li>`).join("");
  return `${head}<ul class="dispatches">${rows}</ul>`;
}

/** null: not known. A day that fills the whole export may have had more. */
function deliveredToday({ deliverables: { counted, today }, gap }) {
  const count = today.reduce((sum, t) => sum + n(t.count), 0);
  return counted ? countOf(count, gap || count >= EXPORTED_DELIVERIES) : null;
}

export function renderResultsFigures(vm) {
  const { total } = vm.decisions;
  return (vm.version === null ? "" : figure(versionText(vm.version), "current")) + figure(deliveredToday(vm), "delivered today") + figure(countOf(total, vm.decisionsGap), total === 1 ? "recent decision" : "recent decisions");
}

/** What a deliverable is called in the big type: a version by its number, a pull request too, anything else by its word. */
function bigName(d) {
  if (d.kind === "version" && d.number !== null) return { text: versionText(d.number), word: false };
  if (d.kind === "pr" && d.number !== null) return { text: `#${d.number}`, word: false };
  return { text: d.text, word: true };
}
export const deliverableName = (d) => bigName(d).text;
/** The facts under a deliverable: when, what, for whom, from which Order and Seat. */
export const deliverableFacts = (d, item) => [esc(d.at ?? "time unknown"), d.kind === "pr" ? esc(d.text) : "", esc(d.agencyLabel || "Agency unknown"), orderRef(item), d.seat === null ? "" : esc(seatLabel(d.seat))];

/** A row links to its Run's page when the data has that Run. */
export function renderDeliverables(vm) {
  const { deliverables: dv, gap, runs } = vm;
  const of = dv.filter.join(", ");
  const listed = dv.whole && !gap ? (dv.count > dv.items.length ? `newest ${dv.items.length} of ${dv.count}` : dv.count) : `newest ${dv.items.length}`;
  const head = subHead("Delivered", dv.count ? `${listed}${of ? ` · only ${asIs(of)}` : ""}` : "");
  if (!dv.count) {
    if (gap) return head + unknownList(vm, of ? `deliveries of ${of}` : "deliveries");
    if (!of) return `${head}${empty("No deliverables yet.", 'Merged changes and installed versions are listed here when a Run delivers one. Ask for something on <a href="#/">Home</a>.')}`;
    const today = dv.today.filter((t) => dv.filter.includes(t.label)).reduce((s, t) => s + n(t.count), 0);
    return `${head}${empty(`${of}: no deliverables (${today} today, none recently).`)}`;
  }
  const byId = new Map(runs.map((r) => [r.id, r]));
  const rows = dv.items
    .map((d) => {
      const run = byId.get(d.run);
      const link = d.link ? `<a href="${esc(d.link)}" target="_blank" rel="noopener noreferrer">Link</a>` : "";
      const meta = dots([...deliverableFacts(d, run?.item), run ? `<a href="${esc(runHref(d.run))}">${esc(d.run)}</a>` : esc(d.run), link]);
      const { text, word } = bigName(d);
      return `<li class="rel"><h3 class="rel-ver${word ? " is-word" : ""}">${esc(text)}</h3><div><p class="rel-sum">${esc(d.summary || "No summary is recorded.")}</p><p class="rel-meta">${meta}</p></div></li>`;
    })
    .join("");
  const byAgency = dv.counted && dv.today.length > 1 ? `<p class="hint note">Today: ${dots(dv.today.map((t) => `${esc(t.label)} ${countOf(t.count, gap) ?? "—"}`))}</p>` : "";
  return `${head}${byAgency}<ol>${rows}</ol>`;
}

// ---------- Lines ----------

const stageNum = (id) => `stage ${esc(id)}`;
const STAGE_STAMPS = { done: ["", "✓"], doing: ["solid", "●"], blocked: ["thick", "⊘"], todo: ["dash", "·"] };

function renderFlow(p) {
  if (!p.flow.length) return empty("No Station data for this Line.");
  const nameOf = (id) => p.flow.find((x) => x.id === id)?.name ?? id;
  const rows = p.flow
    .map((f, i) => {
      const state = f.ready ? "Open" : f.status === "unknown" ? f.statusLabel : "Not open";
      const note = dots([esc(state), !f.ready && f.needsStage ? `waits for ${stageNum(f.needsStage)}` : "", f.backTo ? `when it fails, back to ${esc(nameOf(f.backTo))}` : "", esc(f.who)]);
      return `<li${f.ready ? "" : ' class="is-off"'} data-flow="${esc(f.id)}"><span class="flow-n">${pad2(i + 1)}</span><span class="flow-name"><span aria-hidden="true">${f.ready ? "✓" : f.status === "unknown" ? "?" : "·"}</span>${esc(f.name)}</span><span class="flow-note">${note}</span></li>`;
    })
    .join("");
  return `<ol class="flow">${rows}</ol>`;
}

function renderStages(p) {
  const s = p.summary;
  const head = subHead("Stages", s.total ? `${s.done} of ${s.total} done` : "");
  if (!s.total) return `${head}${empty("No stage data.")}`;
  const cur = s.current ? `now at ${stageNum(s.current.id)}, ${esc(s.current.name)} (${esc(s.current.statusLabel)})` : "all stages done";
  const rows = p.stages
    .map((st) => {
      const field = (name, value, none) => `<dt>${name}</dt><dd>${esc(value || none)}</dd>`;
      const blocked = st.status === "blocked" ? field("Blocked on", st.blockedBy, "reason not given") : "";
      const open = st.status === "doing" || st.status === "blocked" ? " open" : "";
      return `<details class="stage" data-stage="${esc(st.id)}"${open}><summary><span class="stage-n">${esc(pad2(st.id))}</span><b class="stage-name">${esc(st.name)}</b>${stamp(st.statusLabel, ...labelOf(STAGE_STAMPS, st.status, UNKNOWN))}</summary><dl class="stage-body">${blocked}${field("Done when", st.doneWhen, "not given")}${field("Who", st.who.map((w) => w.label).join(", "), "Unassigned")}${field("Evidence", st.evidence, "none")}</dl></details>`;
    })
    .join("");
  return `${head}<p class="hint note" role="status">${s.blocked} blocked, ${cur}.</p>${rows}`;
}

export function renderPipeline(p) {
  const name = `${esc(p.agencyLabel)} · ${esc(p.lineLabel)}`;
  if (p.error !== null && p.error !== undefined) return `<article data-pipeline="${esc(p.name)}"><h2 class="line-title">${name}</h2><p class="err" role="status">Cannot read the Line's data. ${esc(p.error)}</p></article>`;
  return `<article data-pipeline="${esc(p.name)}"><h2 class="line-title">${esc(p.title)}</h2><p class="line-meta">${name}${p.updated ? ` · updated ${esc(p.updated)}` : ""}</p>${subHead("Flow", "what runs, in order")}${renderFlow(p)}${renderStages(p)}</article>`;
}

/** The Line of a Line pack: its Stations in order, each running, idle or blocked with its why. */
export function renderLineBoard(line) {
  const rows = line.stations
    .map((s, i) => {
      const state = s.blocked ? stamp("Blocked", "thick", "⊘") : s.running ? stamp("Running", "solid", "●") : stamp("Idle", "dash");
      const swatch = s.blocked ? "" : `<i class="sw ${esc(s.paint.cls)}"${s.paint.style ? ` style="${s.paint.style}"` : ""} aria-hidden="true"></i>`;
      return `<li${s.blocked ? ' class="is-off"' : ""} data-station="${esc(s.id)}"${s.running && !s.blocked ? ' aria-current="true"' : ""}><span class="flow-n">${pad2(i + 1)}</span><span class="flow-name">${swatch}${esc(s.label)}</span><span class="flow-note">${state}${s.blocked && s.why ? `<br>${esc(s.why)}` : ""}</span></li>`;
    })
    .join("");
  return `<article><h2 class="line-title">${esc(line.name || line.lineLabel)}</h2>${line.name && line.name !== line.lineLabel ? `<p class="line-meta">${esc(line.lineLabel)}</p>` : ""}${subHead("Flow", "what runs, in order")}<ol class="flow">${rows}</ol></article>`;
}

const CELL_STAMPS = { now: ["solid", "●"], wait: ["act", "◐"], failed: ["failed", "✕"], stopped: ["thick", "❚❚"], done: ["thick", "✓"], back: ["thick", "←"], seen: ["", "■"], none: ["dash", "·"] };
const WHO_MARKS = { you: "○", helped: "○", picks: "◆", agent: "■", reviewer: "□", kernel: "▣" };
/** Whether the cells fit side by side with the words on their ways back; else they stand below each other, as on a phone. */
const fitsWide = (cells) => cells.length <= 6 && cells.every((c, i) => c.backs.every((b) => b.text.length <= 50 * (i - b.to)));

/**
 * A Line as a drawing: a cell for each Station with who is at it, what a Run's work came to there if the cells are a Run's, and the
 * ways back, which go over the cells where these stand side by side. `says` gives the words of a cell.
 */
export function renderWay(cells, label, says = () => "", wide = fitsWide(cells)) {
  const backs = cells.flatMap((c, from) => c.backs.map((b) => ({ ...b, from })).filter((b) => b.to < from)).sort((a, b) => b.from - b.to - (a.from - a.to));
  const pct = (cell) => ((cell / cells.length) * 100).toFixed(2);
  const items = cells.map((c, i) => {
    const state = c.stateLabel ? `<p class="way-state">${stamp(c.stateLabel, ...CELL_STAMPS[c.state])}${c.took ? `<span class="st-dur">${esc(c.took)}</span>` : ""}</p>` : "";
    const mine = backs.map((b, lane) => (b.from === i ? `<p class="way-back" style="--lane:${lane};left:${pct(b.to)}%;right:${pct(cells.length - i - 0.6)}%">${esc(b.text)}</p>` : "")).join("");
    const who = `<p class="way-who"><span><span aria-hidden="true">${labelOf(WHO_MARKS, c.who, "?")}</span> ${esc(labelOf(WHO_LABELS, c.who, "Not known who"))}</span>${i < cells.length - 1 ? '<span class="way-on" aria-hidden="true">→</span>' : ""}</p>`;
    const name = `<h3 class="way-name">${c.n === null ? "" : `<span class="way-n">${pad2(c.n)}</span> `}${esc(c.name)}</h3>`;
    return `<li class="way-cell${c.who === "kernel" ? " is-kernel" : ""}"${c.state === "now" || c.state === "wait" ? ' aria-current="step"' : ""}>${who}${name}${state}${says(c)}${mine}</li>`;
  });
  return `<ol class="way${wide ? " is-wide" : ""}" style="--n:${cells.length};--lanes:${backs.length}" aria-label="${esc(label)}">${items.join("")}</ol>`;
}

/** What is done in a cell. */
export const cellSays = (c) => `<p class="way-says">${esc(c.does || "Its Line does not say what it does.")}</p>`;

const usedLines = (vm) => (vm.source.kind === "live" ? (vm.lines ?? []).filter((l) => l.agencies.length) : []);

/** Every Line that the home's projects are on, as a drawing. "" when the data does not say. */
export function renderHomeLines(vm) {
  const lines = usedLines(vm);
  const drawn = lines.map((l) => {
    const head = `<h2 class="line-title">${esc(l.label)}</h2><p class="line-meta">Used by ${esc(l.agencies.join(", "))}${l.error ? "" : l.name === "default" ? " · comes with SIA" : " · installed in this home"}</p>${l.purpose ? `<p class="note line-purpose">${esc(l.purpose)}</p>` : ""}`;
    return `<article>${head}${l.error ? `<p class="err">${esc(l.error)}.</p>` : renderWay(l.cells, `The Stations of ${l.label}, in order`, cellSays)}</article>`;
  });
  const limit = lines.some((l) => l.cells.some((c) => c.backs.length)) ? '<p class="hint note">Work goes back only so often. After that the Run ends as failed, and nothing is delivered.</p>' : "";
  return drawn.join("") + limit;
}

/** What the data has on how a Line is being built, or what would be here. */
export function renderLines(vm) {
  if (vm.source.kind !== "live") return subHead("Lines") + unknownList(vm, "Lines");
  if (vm.line) return renderLineBoard(vm.line);
  const p = vm.pipelines;
  if (!p) return usedLines(vm).length ? "" : `${subHead("No Line to show")}${empty("The data does not say which Line your projects use.", "A Line is a set of Stations that an Order goes through. SIA's settings name the one of each project; once they can be read, its Stations, who is at each and the ways back show here.")}`;
  return p.items.length ? p.items.map(renderPipeline).join("") : `${subHead("Lines")}${empty(`${p.filter.join(", ")}: no Line data.`)}`;
}

function renderLineNeeds(vm) {
  const lines = vm.pipelines?.items ?? [];
  const open = needsOpen(lines);
  if (open === null) return "";
  const all = lines.flatMap((p) => (p.needs ?? []).map((o) => ({ ...o, agency: lines.length > 1 ? p.agencyLabel : "" })));
  const rows = all.map((o) => `<li><p class="need-top"><b>${esc(o.item)}</b>${o.done ? stamp("Given", "", "✓") : stamp("Not given", "accent", "◐")}</p><p class="hint">${dots([esc(o.agency), esc(o.why), o.stage && `${o.done ? "for" : "blocks"} ${stageNum(o.stage)}`])}</p></li>`).join("");
  return `${subHead("Only you can give", `${open} open`)}${rows ? `<ul class="needs-list">${rows}</ul>` : empty("Nothing is needed from you.")}`;
}

/** One plan's usage. A reading from before the last reset says what it was; it is never drawn as the usage now. */
function renderPlan(c) {
  const head = subHead("Capacity", named(c.harnessLabel));
  if (c.old) {
    const last = c.tokens ? `${c.tokens.usedText} of ${c.tokens.limitText} tokens` : `${n(c.percent)}%`;
    return `${head}<p class="cap-line"><b>—</b>unknown since the reset on ${esc(c.resetsAt)}</p><p class="hint">Last reading, before it: ${esc(last)}.</p>`;
  }
  const full = c.level === "critical" ? stamp(c.tokens ? "Used up" : "Nearly used up", "thick", "■") : "";
  const resets = c.resetsAt ? `<p class="hint">Resets ${esc(c.resetsAt)}</p>` : "";
  if (c.tokens) return `${head}<p class="cap-line"><b>${esc(c.tokens.usedText)}</b>of ${esc(c.tokens.limitText)} tokens today${full}</p>${resets}`;
  return `${head}<p class="cap-line"><b>${n(c.percent)}%</b>${c.windowDays ? `of the ${n(c.windowDays)}-day window` : "of the plan"}${full}</p><div class="meter" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${n(c.percent)}" aria-label="${esc(c.harnessLabel)} plan used"><i style="width:${n(c.percent)}%"></i></div>${resets}`;
}

/** Beside the Lines: what only the person can give, the room left on the plans, and what is paused. */
export function renderLinesSide(vm) {
  if (vm.source.kind !== "live") return "";
  const plans = vm.capacities.map(renderPlan).join("") || `${subHead("Capacity")}${empty("No plan reading.", "How much of a plan is used shows here once SIA has read it.")}`;
  const paused = vm.paused.length ? subHead("Paused") + vm.paused.map((p) => `<p class="note">${stamp(p.label, toneOf("thick", OWN_WORDS.has(p.label)), "❚❚")}${esc(pausedWhy(p))}</p>`).join("") : "";
  return renderLineNeeds(vm) + plans + paused;
}

/** Like the menu's count, whatever the filter. */
export function renderLinesFigures(vm) {
  const open = vm.pipelines?.open ?? null;
  const lines = new Set(usedLines(vm).map((l) => l.name)).size || (vm.line ? 1 : (vm.pipelines?.total ?? 0));
  return (open === null ? "" : figure(open, "from you")) + (lines ? figure(lines, lines === 1 ? "Line" : "Lines") : "");
}

/** The blocks drawn from the data alone: HTML per block; main.js puts each into its slot. pages.js draws the rest. */
export function renderConsole(vm, measure = {}) {
  return {
    banner: renderBanner(vm),
    clock: renderClock(vm),
    "factory-state": renderStanding(vm),
    "factory-window": renderWindow(vm),
    filters: renderFilters(vm),
    range: renderRange(vm),
    timeline: renderTimeline(vm, measure),
    seats: renderSeats(vm),
    "results-figures": renderResultsFigures(vm),
    deliverables: renderDeliverables(vm),
    decisions: renderDecisions(vm),
    feed: renderFeed(vm),
    "lines-figures": renderLinesFigures(vm),
    lines: renderHomeLines(vm),
    pipelines: renderLines(vm),
    "lines-side": renderLinesSide(vm),
  };
}

// ---------- Needs you ----------

const GITHUB_ISSUE = /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/issues\/\d+$/;
const issueLink = (url, text) => (GITHUB_ISSUE.test(url ?? "") ? `<a class="link" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(text)}</a>` : esc(text));
const idOf = (key) => `draft-${esc(key.replace(":", "-"))}`;
/** A box to write in, under its label. A leading newline right after <textarea> is dropped by the HTML parser, so one is always written first. */
const draftBox = (key, value, label, rows, off, max = TEXT_MAX) => `<label class="field-label" for="${idOf(key)}">${esc(label)}</label><textarea class="draft" id="${idOf(key)}" data-w-draft="${esc(key)}" rows="${rows}" maxlength="${max}"${off}>\n${esc(value ?? "")}</textarea>`;
const wButton = (action, label, { n = "", tone = "", off = "", of = "" } = {}) =>
  `<button type="button" class="btn${tone ? ` ${tone}` : ""}" data-w="${esc(action)}"${n === "" ? "" : ` data-n="${esc(n)}"`}${of ? ` data-of="${esc(of)}"` : ""}${off}>${esc(label)}</button>`;

const NOT_KNOWN = `<p class="hint note">Not known until the server answers.</p>`;
const NOT_READ = `<p class="hint note">Not known: some of SIA's records could not be read.</p>`;
const MAY_BE_MORE = `<p class="hint note">There may be more: some of SIA's records could not be read.</p>`;
const runLink = (id) => `<a href="${esc(runHref(id))}">${esc(id)}</a>`;

/** Something that goes away once it is dealt with. The keyboard focus moves from its buttons to it, and from it to its neighbour (src/focus.js). */
const spot = (key) => ` data-spot="${esc(key)}" tabindex="-1"`;

/** One thing that waits. `head` is a short line in larger type, `body` the full text of it and what can be done. */
const slip = ({ attr = "", no, kind, meta = "", head = "", marked = false, body }) => `<li class="slip"${attr}><p class="slip-top">${no ? `<b class="slip-n">${esc(no)}</b>` : ""}${kindStamp(kind)}${meta ? `<span class="slip-meta">${meta}</span>` : ""}</p>${head ? `<h3 class="slip-head${marked && head.length > HEAD_BIG ? " is-long" : ""}">${esc(head)}</h3>` : ""}${body}</li>`;

/** The longest heading in the larger type. A longer one is set smaller in a marked item; in one of an older SIA, a longer first line is no heading. */
const HEAD_BIG = 140;
/**
 * The line above an item's text, and the rest. In a marked item SIA makes the first line of a question its title, whatever the length.
 * An item of an older SIA has what it is about, or the first line of a question when that is short; then the two, with the line
 * break between them, are the whole text.
 */
function splitHead(it) {
  const [first, ...rest] = it.text.split("\n");
  const question = it.kind === "question";
  if (!(question && it.marked) && it.about && it.about !== `Order ${it.order}`) return { head: it.about, rest: it.text };
  return question && (it.marked || (first.trim() && first.length <= HEAD_BIG && !/^\s*```/.test(first))) ? { head: first, rest: rest.join("\n") } : { head: "", rest: it.text };
}

/** In a marked item, SIA starts every line that an agent wrote with this, and none of its own. */
const AGENTS_LINE = /^│(?: |$)/;
/**
 * The text of an item of SIA's inbox. In a marked one, the lines of an agent stand together in a block of their own, which takes the
 * place of their marks: a line that wraps, or is padded with spaces, would show rows without one, and they would read as SIA's own
 * words. In an item of an older SIA an agent can write such lines itself, so nothing there is told apart.
 */
function itemText(text, marked) {
  if (marked !== true) return `<div class="slip-text">${prose(text)}</div>`;
  const parts = [];
  for (const line of text.split("\n")) {
    const agents = AGENTS_LINE.test(line);
    if (parts.at(-1)?.agents !== agents) parts.push({ agents, lines: [] });
    parts.at(-1).lines.push(agents ? line.slice(2) : line);
  }
  // Each part ends with its line break, so that an empty line beside a block is still a row
  return `<div class="slip-text">${parts.map(({ agents, lines }, i) => {
    const said = `${prose(lines.join("\n"))}${i < parts.length - 1 ? "\n" : ""}`;
    return agents ? `<blockquote class="by-agent"><span class="sr">An agent's words: </span>${said}</blockquote>` : said;
  }).join("")}</div>`;
}

/** How the last click went, in full: SIA's own words, or why nothing was sent. */
function said({ result, notice }) {
  const how = result && `<p class="note" role="${result.ok ? "status" : "alert"}">${result.ok ? stamp("Done", "solid", "✓") : stamp("Failed", "failed", "✕")}${result.url ? issueLink(result.url, result.text) : esc(result.text)}</p>`;
  return `${how || ""}${notice ? `<p class="err" role="alert">${esc(notice)}</p>` : ""}`;
}
/** The same where it was clicked. What is no longer on the page has it above the list. */
const saidAt = (st, place) => (st.at === place ? said(st) : "");

function renderWaitingItem(it, st, off) {
  const key = `reply:${it.n}`;
  const takes = takesOf(it);
  const { head, rest } = splitHead(it);
  const triage = it.triage ? `<div class="triage"><p class="triage-label">Triage suggests</p><p>${esc(it.triage)}</p></div>` : "";
  let controls = it.damaged ? "" : `<p class="hint">This console does not know this kind of item. Use a terminal: <code>sia inbox</code> says what it takes.</p>`;
  if (takes.includes("answer")) controls = `<div class="field">${draftBox(key, st.drafts[key], `Your answer to #${it.n}`, 3, off)}<p class="hint">Recorded as <code>sia answer ${esc(it.n)} "…"</code>.</p><div class="actions">${wButton("answer", "Send answer", { n: it.n, tone: "primary", off })}</div>${saidAt(st, placeOf("answer", it.n))}</div>`;
  if (takes.includes("accept"))
    controls = `<div class="field">${draftBox(key, st.drafts[key], `Note for #${it.n}: optional to accept, required to reject`, 3, off)}<p class="hint">Accept records <code>sia accept ${esc(it.n)}</code>; Reject records <code>sia reject ${esc(it.n)} "…"</code>.</p><div class="actions">${wButton("accept", "Accept", { n: it.n, tone: "primary", off })}${wButton("reject", "Reject", { n: it.n, off })}</div>${saidAt(st, placeOf("accept", it.n))}</div>`;
  return slip({ attr: ` data-item="${esc(it.n)}"${spot(`item-${it.n}`)}`, no: it.n === 0 ? "" : `#${it.n}`, kind: kindOf(it), meta: dots([it.run ? `Run ${runLink(it.run)}` : "Run not stated", esc(it.order)]), head, marked: it.marked, body: `${rest ? itemText(rest, it.marked) : ""}${triage}${controls}` });
}

const renderHandedUp = (x) => slip({ no: x.number ? `#${x.number}` : "", kind: fromWhom(x), body: `${itemText(x.text, x.marked)}${x.number ? `<p class="hint">When you have read it, type <code>sia keeper read ${esc(x.number)}</code> in a terminal.</p>` : ""}` });

const renderKernelChange = (c) => slip({ no: `Run ${c.n}`, kind: KERNEL_CHANGE, body: `<div class="slip-text">${prose(c.text)}</div><p class="hint">In a terminal, <code>sia kernel-pending</code> shows the changes to the Kernel that wait for approval, and how to approve or reject one.</p>` });

/** Everything the inbox says that does not wait for the person: what the triage agent decided, what the keeper let past the word screen. */
function renderSettled({ decided, pastScreen }) {
  const block = (title, rows, undo) => (rows.length ? `<details class="settled"><summary>${title}</summary><ul>${rows.map((r) => `<li>${esc(r)}</li>`).join("")}</ul><p>${undo}</p></details>` : "");
  return (
    block("Decided by the triage agent, not waiting for you", decided.map((r) => `#${r.number} ${r.decision}: ${r.about} (${[r.order && `Order ${r.order}`, r.run && `Run ${r.run}`, r.rule].filter(Boolean).join(", ")})`), `If you disagree, type <code>sia overrule &lt;number&gt; "reason"</code> in a terminal.`) +
    block("Approved by the keeper although the word screen stopped them", pastScreen.map((o) => `Order ${o.order} ${o.title} (${o.hits.map((h) => `${h.kind}: ${h.text}`).join("; ")})`), "If you disagree, close the Order before work starts, or stop SIA.")
  );
}

/** What waits for an answer or a verdict, or to be read. Orders to approve stand beside it. `needs` is needsSummary's. */
function renderInbox(st, off, needs) {
  const { inbox, orders, kernel, questions } = st.data;
  const changes = (kernel ?? []).map(renderKernelChange).join("");
  const listed = (rows) => (rows ? `<ul>${rows}</ul>` : "");
  if (!inbox) return listed(changes);
  if (inbox.error) return `<p class="err"><b>The inbox could not be read:</b> ${esc(inbox.error)}</p>${listed(changes)}`;
  if (inbox.old) return `<p class="err" role="alert"><b>Nothing can be answered from here yet.</b> ${esc(OLD_SIA)}</p><p class="note">Until then, answer in a terminal. This is what <code>sia inbox</code> prints:</p><pre class="printed">${esc(inbox.printed)}</pre>${listed(changes)}`;
  const waits = [...inbox.items.map((it) => renderWaitingItem(it, st, off)), ...inbox.handedUp.map(renderHandedUp)].join("") + changes;
  const none = needs.state === "lost" ? "" : needs.problem ? `<p class="hint note">The inbox is empty.</p>` : questions?.list?.length ? "" : empty(orders?.length ? "No question and no approval waits for you." : "Nothing is waiting on you.", "When a Run has a question or needs your verdict, it is listed here with a box for your answer.");
  return (listed(waits) || none) + renderSettled(inbox);
}

function renderQuestions(st, lost) {
  const q = st.data.questions;
  if (!q) return "";
  const from = `<p class="side-label">Open questions in <span class="mono">${esc(q.repo)}</span></p>`;
  if (q.error) return `${from}<p class="err">Could not be read: ${esc(q.error)}</p>`;
  if (!q.list.length) return from + (lost ? NOT_KNOWN : `<p class="hint note">No open question issues.</p>`);
  return `${from}<ul>${q.list.map((i) => slip({ no: `#${i.number}`, kind: QUESTION_ISSUE, head: i.title, body: `<p class="hint">Answered on GitHub: ${issueLink(i.url, `open #${i.number}`)}.</p>` })).join("")}</ul>`;
}

/** The command that approves an Order, as it has to be typed, with a button that copies it. The console never runs it. */
function renderOrder(o, sia) {
  const how = o.failed ? "It was not done, and SIA does not try it again by itself. Runs says how it ended. This runs it again, in a terminal:" : "Nothing runs before it is approved. The console cannot do that; type this in a terminal:";
  const command = `<code>${sia ? `<span class="cmd-path">${esc(sia)}</span>` : "sia"} approve ${esc(o.n)}</code>`;
  return `<li class="order-card"><p class="slip-top">${kindStamp(orderKind(o))}<span class="slip-meta">#${esc(o.n)}</span></p><h3 class="order-title">${esc(o.title)}</h3><p class="hint">${how}</p><div class="cmd">${command}<button type="button" class="btn small" data-copy="${esc(o.n)}">Copy</button></div></li>`;
}

function renderOrders(st, lost, gap) {
  const { orders, home, setup, runsError } = st.data;
  if (!orders || setup) return "";
  const more = gap ? MAY_BE_MORE : "";
  // An empty list is "none" only while it is known: the records say it of the home's own Orders, and nobody says it of those on GitHub
  const none = !home.local ? `<p class="hint note">This home keeps its Orders on GitHub. One that waits for your approval is listed there, not here.</p>` : lost ? NOT_KNOWN : runsError ? `<p class="err">The Orders could not be read: ${esc(runsError)}</p>` : gap ? NOT_READ : empty("No Order waits for your approval.");
  return subHead("Orders to approve", orders.length && !lost ? `${countOf(orders.length, gap)} open` : "") + (orders.length ? `<ul>${orders.map((o) => renderOrder(o, home.sia)).join("")}</ul>${more}` : none);
}

function renderConfirm(st, off) {
  const c = st.confirm;
  return `<div class="confirm" role="alert"><p>${esc(confirmText(c))}</p><div class="actions">${wButton("confirm", c.action === "stop" ? "Yes, stop" : `Yes, abandon Run ${c.n}`, { n: c.n ?? "", of: c.action, tone: "danger", off })}${wButton("cancel", "Cancel", { n: c.n ?? "", of: c.action, off })}</div></div>`;
}

function renderControls(st, off, lost, gap) {
  const d = st.data;
  if (d.setup) return "";
  const stop = st.confirm?.action === "stop" ? renderConfirm(st, off) : `<div class="actions stop-row">${wButton("stop", "Stop SIA", { off })}<p class="hint">Asks once before it runs <code>sia stop</code>.</p></div>${saidAt(st, "stop")}`;
  const rows = d.runs
    .map((r) => {
      const what = [r.item !== null ? `#${r.item}` : "", r.title].filter(Boolean).join(" ");
      // With one Run at a time, sia resume works on the Run until it ends: that belongs in a terminal
      const resume = d.home.serial ? `<p class="hint">To resume it, type <code>sia resume ${esc(r.n)}</code> in a terminal.</p>` : wButton("resume", "Resume", { n: r.n, tone: "primary", off });
      const act = st.confirm?.action === "abandon" && st.confirm.n === r.n ? renderConfirm(st, off) : `<div class="actions">${resume}${wButton("abandon", "Abandon", { n: r.n, off })}</div>`;
      return `<li class="run-row" data-run="${esc(r.n)}"${spot(`run-${r.n}`)}><p class="slip-top"><b>Run ${esc(r.n)}</b>${kindStamp(r.why === "stopped" ? "Stopped" : "All answers in")}</p>${what ? `<p class="run-row-title">${esc(what)}</p>` : ""}${act}${saidAt(st, placeOf("resume", r.n))}</li>`;
    })
    .join("");
  const none = d.runsError ? `<p class="err">The Runs could not be read: ${esc(d.runsError)}</p>` : lost ? NOT_KNOWN : gap ? NOT_READ : `<p class="hint note">No Run is stopped or waiting with all its answers.</p>`;
  const again = d.home.serial ? "" : `<p class="hint note">A Run whose answers are all in may already have resumed by itself; Resume then reports that there is nothing to do.</p>`;
  return `${subHead("Stop and resume", "", "controls-title")}${stop}${rows ? `<ul>${rows}</ul>${gap ? MAY_BE_MORE : ""}${again}` : none}`;
}

function renderOrderForm(st, off) {
  const { places, gh, setup } = st.data;
  const head = subHead("Place an Order", "", "order-title");
  const cannot = (why) => `${head}<p class="hint note">${why}</p>`;
  if (!places.length) return cannot("This home's settings name no project and no repository for Orders.");
  const inHome = places.every((p) => p.where === null);
  if (inHome && setup) return cannot("Not possible until the console can run SIA's own program: see above.");
  if (!inHome && !gh) return cannot("This home keeps its Orders on GitHub. The <code>gh</code> program is not on this computer, so the console cannot file one.");
  const chosen = chosenPlace(st);
  const option = (key, label) => `<option value="${esc(key)}"${key === chosen.key ? " selected" : ""}>${esc(label)}</option>`;
  const options = (chosen.place ? "" : option(chosen.key, `${chosen.label}, no longer there`)) + places.map((p) => option(placeKey(p), placeLabel(p))).join("");
  const how = inHome
    ? "Adds the Order to this SIA home. It does not approve it: SIA answers with the command that does, for a terminal."
    : "Files the issue in the chosen project's repository with <code>gh</code>. It does not approve it: the Order still has to be approved before work starts.";
  const project = `<label class="field-label" for="${idOf("order:place")}">Project</label><select class="draft" id="${idOf("order:place")}" data-w-draft="order:place"${off}>${options}</select>`;
  const title = `<label class="field-label" for="${idOf("order:title")}">Title</label><input class="draft" type="text" id="${idOf("order:title")}" data-w-draft="order:title" maxlength="${TITLE_MAX}" value="${esc(st.drafts["order:title"] ?? "")}"${off}>`;
  return `${head}<div class="slip"><div>${project}${title}${draftBox("order:body", st.drafts["order:body"], "What you want done, and how to tell that it is done", 5, off, ORDER_BODY_MAX)}</div><p class="hint">${how}</p><div class="field"><div class="actions">${wButton("order", "File Order", { tone: "primary", off })}</div>${saidAt(st, "order")}</div></div>`;
}

/** What stands for the word `sia` in the commands a page shows. */
export const typedSia = (where, sia) => `Where ${where} says <code>sia</code>, type <code>${esc(sia)}</code>.`;

/** The Needs you page below its head. Every piece of text from an item, a Run or an issue goes through esc(). `page` is needsSummary's: what the page knows of the data. */
export function renderWaiting(st, page = {}) {
  const d = st.data;
  if (st.available === false) return empty("This page only shows what SIA does.", "What waits for an answer is not listed here. The owner of this SIA answers on their own computer.");
  if (!d || page.loading) return empty("Loading…");
  const needs = needsSummary(st, page);
  const lost = needs.state === "lost";
  const { gap = false } = page;
  const off = st.busy ? " disabled" : "";
  const refresh = `<button type="button" data-w="refresh"${off}>Refresh</button>`;
  const parts = [renderInbox(st, off, needs), renderQuestions(st, lost), renderOrders(st, lost, gap), renderControls(st, off, lost, gap), renderOrderForm(st, off)];
  const [inbox, questions, orders, controls, form] = parts;
  const how = said(st);
  const says = [
    lost && `<p class="err" role="alert"><b>What waits for you now is unknown.</b> ${esc(needs.problem)}. Anything below is from the last answer.</p>`,
    !parts.some((part) => part.includes(how)) && `<div id="waiting-said" tabindex="-1">${how}</div>`,
    st.busy && `<p class="note" role="status">Working…</p>`,
    d.setup && `<div class="note" role="status">${stamp("Not set up", "thick", "?")}${esc(d.setup.text)}<code class="command">${esc(d.setup.command)}</code></div>`,
  ].filter(Boolean).join("");
  const typed = d.home.sia ? `<p class="hint note">${typedSia("this page", d.home.sia)}</p>` : "";
  return `<div class="needs-grid"><section class="needs-main">${subHead("Waiting on you", `<span>${needsCount(needs)}</span>${refresh}`, "waiting-title")}${says}${inbox}${questions}</section><div class="needs-side">${orders}${controls}${typed}</div><section class="needs-form">${form}</section></div>`;
}

// ---------- Chat with leader ----------

function renderCard(p, busy) {
  const kind = Object.hasOwn(PROPOSAL_KINDS, p.kind) ? PROPOSAL_KINDS[p.kind] : null;
  const where = cardTarget(p);
  const to = where === null ? `${p.repo === "sia" ? "SIA itself" : p.repo}, in this SIA home` : where;
  const labels = (p.labels ?? []).join(", ");
  const card = (state, foot) => `<article class="prop${state ? ` ${state}` : ""}"${spot(`card-${p.id}`)}><p class="prop-kicker"><span>Proposal · ${kind ? esc(kind.label) : p.kind ? asIs(p.kind) : "unreadable card"}</span><span class="prop-repo">${dots([to && `to ${esc(to)}`, labels && `labels ${esc(labels)}`])}</span></p>${p.title ? `<h3 class="prop-title">${esc(p.title)}</h3>` : ""}${p.body ? `<div class="prop-body">${prose(p.body)}</div>` : ""}${foot}</article>`;
  if (p.status === "invalid") return card("", `<p class="err">${stamp("Cannot be filed", "failed", "✕")} This card is malformed: ${esc(p.reason)}. Ask the leader to rewrite it.</p>`);
  if (p.status === "discarded") return card("is-dropped", `<p class="prop-foot">${stamp("Discarded", "dash", "⊘")}<span class="hint">Not filed.</span></p>`);
  if (p.status === "filed") {
    const link = GITHUB_ISSUE.test(p.url ?? "") ? `<a class="prop-link" href="${esc(p.url)}" target="_blank" rel="noopener noreferrer">${esc(where)}#${esc(p.number)}</a>` : `<span class="hint">#${esc(p.number)}</span>`;
    return card("is-filed", `<p class="prop-foot">${stamp("Filed", "solid", "✓")}${p.said ? `<span class="hint">${esc(p.said)}</span>` : link}</p>`);
  }
  const off = busy ? " disabled" : "";
  const button = where === null ? "File Order" : "File on GitHub";
  const note = `"${button}" ${where === null ? "adds this Order to this SIA home" : `opens this issue in ${esc(where)}`}. Nothing is filed until you click.${kind?.target === "order" ? " An Order still needs approval before work starts." : ""}`;
  return card("", `<p class="hint">${note}</p>${p.error ? `<p class="err">Not filed: ${esc(p.error)}</p>` : ""}<div class="prop-foot"><button type="button" class="btn small primary" data-file="${esc(p.id)}"${off}>${button}</button><button type="button" class="btn small" data-discard="${esc(p.id)}"${off}>Discard</button>${busy ? `<span class="hint" role="status">Working…</span>` : ""}</div>`);
}

function renderMessage(m, busyCards) {
  const owner = m.role === "owner";
  const text = m.text ? `<p class="msg-text">${esc(m.text)}</p>` : "";
  const error = m.error ? `<p class="err">${esc(m.error)}</p>` : "";
  const cards = (m.proposals ?? []).map((p) => renderCard(p, busyCards.has(p.id))).join("");
  return `<li class="msg ${owner ? "is-owner" : "is-leader"}"><p class="msg-meta"><b class="msg-who">${owner ? "You" : "Leader"}</b><time class="msg-time">${esc(formatClock(m.at) ?? "")}</time></p><div class="msg-body">${text}${error}${cards}</div></li>`;
}

/** The chat log. available false: the page is not served by the local server, so chat cannot work. */
export function renderChatLog({ available, leader = true, messages, busyCards = new Set() }) {
  if (available === false) return `<li class="chat-empty">This page only shows what SIA does. The owner of this SIA talks to the leader on their own computer.</li>`;
  const without = leader ? "" : `<li class="chat-empty">The leader is Claude Code, and the <code>claude</code> program is not on this computer, so there is no chat. The other pages work without it. To ask for something yourself, use <a href="#/needs">Place an Order</a>.</li>`;
  if (!leader && !messages.length) return without;
  if (!messages.length) return `<li class="chat-empty">No messages yet. The leader first says back what it understood. Anything to record becomes a card, filed only when you click.</li>`;
  return messages.map((m) => renderMessage(m, busyCards)).join("") + without;
}

/** The reply the leader is writing: text arrives in pieces; a proposal card in progress is not shown raw. */
export function renderChatPending(pending) {
  if (!pending) return "";
  const { text, drafting } = streamingText(pending.raw);
  const body = `<p class="msg-text">${text ? esc(text) : "Reading the factory's state…"}<i class="caret" aria-hidden="true"></i></p>`;
  return `<div class="msg is-leader"><p class="msg-meta"><b class="msg-who">Leader</b><span class="msg-time">replying</span></p><div class="msg-body">${body}${drafting ? `<p class="hint">Writing a proposal card…</p>` : ""}</div></div>`;
}
