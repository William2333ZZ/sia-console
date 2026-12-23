// Pure functions: view model -> HTML string. All text is escaped; numbers are coerced before they reach a style.
import { cardTarget, PROPOSAL_KINDS, TITLE_MAX, streamingText } from "./chat.js";
import { KERNEL_CHANGE, KINDS, TAKES, OLD_SIA, TEXT_MAX, ORDER_BODY_MAX, chosenPlace, confirmText, fromWhom, needsSummary, orderKind, placeKey, placeLabel } from "./waiting.js";
import { STATION_LABELS, formatClock, labelOf, seatLabel } from "./model.js";
import { factoryNow, idleReasons } from "./home.js";
import { ICONS } from "./icons.js";
import { runHref } from "./route.js";

/** Escapes only, never rewrites: it also serves data-* attribute values used as ids. */
export function esc(v) {
  return String(v ?? "")
    .replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

const n = (v) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
/** An empty block. With a hint it also says what would be here and what to do; the hint is the page's own markup, never data. */
export const empty = (text, hint = "") => (hint ? `<div class="empty"><p class="empty-title">${esc(text)}</p><p>${hint}</p></div>` : `<p class="empty">${esc(text)}</p>`);
const itemRef = (id) => (id === null || id === undefined ? "" : `<span class="ref mono">#${esc(id)}</span>`);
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
    const h = /^(#{1,6}[ \t]+)(\S[\s\S]*)$/.exec(line);
    return h ? `<b class="prose-h"><span class="muted">${esc(h[1])}</span>${esc(h[2])}</b>` : esc(line);
  }).join("\n");
}
const verText = (v) => (typeof v === "number" ? `v${v}` : v === null || v === undefined || v === "" ? "—" : String(v));
const STATION_CLASS = ["implement", "review", "check", "land", "pick", "wait", "triage"];
const stationClass = (s) => (s.paint ? s.paint.cls : s.known && STATION_CLASS.includes(s.station) ? `st-${s.station}` : "st-unknown");
/** With a Line pack, a block's colours come from the data (validated to #rrggbb in the model); otherwise "". */
const paintStyle = (s) => (s.paint?.style ? `${s.paint.style};` : "");
const DECISION_CLASS = ["thinking", "approved", "rejected", "answered"];
const DECISION_ICONS = { thinking: ICONS.doing, approved: ICONS.check, rejected: ICONS.blocked, answered: ICONS.reply };
const decisionClass = (d) => (DECISION_CLASS.includes(d.kind) ? `dk-${d.kind}` : "dk-unknown");

const alertBanner = (title, text) => `<p class="banner banner-stale" role="alert"><span class="banner-icon" aria-hidden="true">${ICONS.alert}</span><strong>${title}</strong><span>${text}</span></p>`;

/** On every page: the data is not the factory's own, or not the present. `asOf` is when the data on the pages was written. */
export function renderSourceBanner(src, asOf = null) {
  if (!src) return "";
  if (src.contact === "lost") return alertBanner("Contact lost", `${src.serverDown ? "The local server does not answer." : "The factory's data cannot be read now; Home says why."} What is below was read before${asOf ? ` (${esc(asOf)})` : ""} and is not the present.`);
  if (src.kind === "live") return "";
  return `<p class="banner" role="status"><strong>No data to show</strong><span>Reason: ${esc(src.reason || "unknown")}</span></p>`;
}

/** Problems in the data that make this page misleading, in plain words; the original text is one click away. None here: "". */
export function renderNotices(notices, page) {
  const here = notices.filter((x) => x.pages === null || x.pages.includes(page));
  if (!here.length) return "";
  const raw = here.flatMap((x) => x.raw).map((t) => `<li>${esc(t)}</li>`).join("");
  return `<div class="banner notices"><span class="banner-icon" aria-hidden="true">${ICONS.alert}</span><div class="notice-body">${here.map((x) => `<p role="status">${esc(x.text)}</p>`).join("")}<details><summary>Details for whoever fixes it</summary><ul class="notice-raw mono">${raw}</ul></details></div></div>`;
}

/** How old the data is: a small line past 30 s, a warning past 5 min. Told by words and an icon, not colour alone. */
export function renderAge(age) {
  if (!age) return "";
  const asOf = age.asOf ? ` (${esc(age.asOf)})` : "";
  if (age.level === "stale")
    return alertBanner("Stale data", `The data is ${esc(age.text)} old${asOf} and has not updated since. What is below is not the present.`);
  return `<p class="age" role="status"><span class="age-icon" aria-hidden="true">${ICONS.clock}</span>Data is ${esc(age.text)} old</p>`;
}

const stat = (label, value, note = "", cls = "") => `<div class="stat${cls}"><span class="stat-label">${label}</span><span class="stat-value">${value}</span>${note}</div>`;
const statNote = (text) => `<span class="stat-note">${text}</span>`;
const meter = (percent, level, label) => `<div class="meter" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${n(percent)}" aria-label="${esc(label)}"><i class="meter-fill level-${esc(level)}" style="width:${n(percent)}%"></i></div>`;

/** One plan's usage. A reading from before the last reset says what it was; it is never drawn as the usage now. */
function renderPlan(c) {
  const resets = c.resetsAt ? `resets ${esc(c.resetsAt)}` : "";
  if (c.old) {
    const last = c.tokens ? `${c.tokens.usedText} / ${c.tokens.limitText} tokens` : `${n(c.percent)}%`;
    return stat(`${esc(c.harnessLabel)} plan usage: unknown since the reset on ${esc(c.resetsAt)}`, `<b class="num">—</b>`, statNote(`last reading, before it: ${esc(last)}`), " quota");
  }
  const value = (text) => `<b class="num level-${esc(c.level)}">${text}</b>`;
  if (c.tokens) return stat(`${esc(c.harnessLabel)} tokens today / limit`, value(`${esc(c.tokens.usedText)} / ${esc(c.tokens.limitText)}`), resets && statNote(resets), " quota");
  const span = [c.windowDays ? `${n(c.windowDays)} d` : "", resets].filter(Boolean).join(" · ");
  return stat(`${esc(c.harnessLabel)} plan usage`, value(`${n(c.percent)}%`), meter(c.percent, c.level, `${c.harnessLabel} plan used`) + (span && statNote(span)), " quota");
}

/** The factory's numbers in one strip: version, Runs, busy Seats, plan usage, what is paused. */
export function renderHeader(vm) {
  const ver = vm.version === null || vm.version === undefined ? "—" : esc(verText(vm.version));
  const by = todayByAgency(vm.deliverables);
  const today = vm.versionToday === null ? "" : `<em class="up num">Today +${esc(vm.versionToday)}</em>`;
  const byToday = by ? `<span class="stat-note" title="Deliverables per Agency today">${by}</span>` : "";
  const caps = vm.capacities.map(renderPlan).join("") || stat("Plan usage: none", `<b class="num">—</b>`, "", " quota");
  const paused = vm.paused.length
    ? `<div class="stat stat-paused"><div class="paused" role="status"><span class="paused-icon" aria-hidden="true">${ICONS.pause}</span><span>Paused: ${vm.paused.map((p) => `<b>${esc(p.label)}</b>`).join(", ")}</span></div></div>`
    : "";
  const busy = vm.records === "unreadable" ? "—" : esc(vm.seatBusy);
  return stat("Version", `<b class="num">${ver}</b>${today}`, byToday) + stat("Runs", `<b class="num">${vm.runsTotal === null ? "—" : esc(vm.runsTotal)}</b>`) + stat("Busy", `<b class="num">${busy}<span class="of">/${esc(vm.seatTotal)}</span></b>`, statNote("Seats")) + caps + paused;
}

function renderFilterGroup(vm, g) {
  const sel = vm.selection[g.key] ?? [];
  const chips = g.options
    .map((o) => {
      const on = sel.includes(o.value);
      return `<button type="button" class="chip${on ? " is-on" : ""}" aria-pressed="${on}" data-group="${esc(g.key)}" data-value="${esc(o.value)}">${on ? "✓ " : ""}${esc(o.label)}<span class="chip-n num">${n(o.count)}</span></button>`;
    })
    .join("");
  return `<div class="fgroup" role="group" aria-label="${esc(g.label)}"><span class="fgroup-label">${esc(g.label)}</span>${chips}</div>`;
}

/** The Agency filter alone, for Results and Lines: the same choice as on Factory. "" when there is no choice to make. */
export function renderAgencyFilter(vm) {
  const g = vm.filters.find((x) => x.key === "agency");
  return g && g.options.length > 1 ? renderFilterGroup(vm, g) : "";
}

/** A group with one option has nothing to choose and is left out, unless it is selected. */
export function renderFilters(vm) {
  const groups = vm.filters.filter((g) => g.options.length > 1 || vm.selection[g.key]?.length).map((g) => renderFilterGroup(vm, g)).join("");
  if (!groups) return "";
  const clear = `<button type="button" class="chip clear" data-clear="1"${vm.selectedCount ? "" : " disabled"}>Clear</button>`;
  const status = vm.selectedCount ? `<span class="muted small" role="status">Showing <span class="num">${vm.seats.length}</span> / <span class="num">${vm.seatTotal}</span> Seats</span>` : "";
  return `${groups}<div class="fgroup fgroup-end">${clear}${status}</div>`;
}

/** `past`: the block's Run is over on this Seat, so it stands back behind the live ones. */
function renderSegment(s, { key, selectedRun, past }) {
  const selected = selectedRun !== null && selectedRun !== "" && s.run === selectedRun;
  const mark = s.showMark ? `<i class="seg-mark" aria-hidden="true"></i>` : `<i class="seg-notch" aria-hidden="true"></i>`;
  const lbl = s.showText ? `<span class="seg-text">${esc(s.stationLabel)}${s.showLong && s.item !== null ? ` ${itemRef(s.item)}` : ""}</span>` : "";
  const tipLines = [
    `<b>${esc(s.stationLabel)}${s.item !== null ? ` · #${esc(s.item)}` : ""}</b>`,
    s.title ? `<span>${esc(s.title)}</span>` : "",
    `<span class="num">${esc(s.timeText)}${s.clippedStart ? " · starts before the window" : ""}</span>`,
    `<span class="muted">Run <span class="mono">${esc(s.run || "—")}</span>${s.lineLabel ? ` · ${esc(s.lineLabel)}` : ""}${s.agency ? ` · ${esc(s.agency)}` : ""}</span>`,
    s.live ? `<span>Live</span>` : "",
  ].join("");
  const aria = `${s.stationLabel}${s.item !== null ? ` #${s.item}` : ""} ${s.title} ${s.timeText}${s.live ? " live" : ""}`;
  return `<li class="seg ${stationClass(s)} run-${esc(s.runTone)}${s.thin ? " seg-thin" : ""}${s.live ? " is-live" : ""}${past ? " is-past" : ""}${s.clippedStart ? " clip-l" : ""}${s.clippedEnd ? " clip-r" : ""}${selected ? " is-selected" : ""}" style="${paintStyle(s)}left:${n(s.left)}%;width:${n(s.width)}%;--at:${n(s.left)}" tabindex="0" aria-label="${esc(aria)}${selected ? " (selected, detail in the side panel)" : ""}"${selected ? ' aria-current="true"' : ""} data-run="${esc(s.run)}" data-seg="${esc(key)}">${mark}${lbl}<span class="seg-tip" role="tooltip">${tipLines}</span></li>`;
}

const idleText = (seat) => (seat.state === "idle" || !seat.state ? seat.idleLine : `${seat.stateLabel} · ${seat.idleLine}`);

function renderSay(seat) {
  if (seat.busy) {
    const c = seat.current;
    if (!c) return `<p class="say"><b>Busy</b><span class="muted">no detail of the current task</span></p>`;
    const bits = [
      c.item !== null || c.title ? `<b class="say-what">${c.item !== null ? `<span class="mono">#${esc(c.item)}</span> ` : ""}${esc(c.title)}</b>` : "",
      c.stationLabel ? `<span class="tag">${esc(c.stationLabel)}</span>` : "",
      c.model ? `<span class="muted">${esc(c.model)}</span>` : "",
      c.lastLine ? `<span class="last-line muted">${esc(c.lastLine)}<span class="caret" aria-hidden="true"></span></span>` : "",
    ];
    return `<p class="say">${bits.join("")}</p>`;
  }
  return `<p class="say muted">${esc(seat.state === "waiting" ? "Waiting for a decision" : idleText(seat))}</p>`;
}

/** An idle Seat with nothing on its track: it takes one line. */
const isBare = (seat) => !seat.busy && seat.state !== "waiting" && !seat.segments.length && !seat.marks.length;

/** `quiet`: what this Seat would say is said once for all of them, above the lanes. `machine`: false when all Seats are on one, so naming it tells nothing. */
export function renderLane(seat, { selectedRun = null, quiet = false, machine = true } = {}) {
  // A Run that just went on has no open step yet, but it is the one at work here
  const liveRuns = new Set([seat.currentRun, ...seat.segments.filter((s) => s.live).map((s) => s.run)].filter(Boolean));
  const segs = seat.segments.map((s, i) => renderSegment(s, { key: `${seat.id}:${s.segId ?? i}`, selectedRun, past: !s.live && !liveRuns.has(s.run) })).join("");
  const runs = seat.runSpans.map((r) => `<li class="run-span run-${esc(r.tone)}${selectedRun !== null && r.run === selectedRun ? " is-selected" : ""}" style="left:${n(r.left)}%;width:${n(r.width)}%" aria-hidden="true"></li>`).join("");
  const marks = seat.marks
    .map((m) => `<li class="ship${m.left > 80 ? " ship-r" : ""}" style="left:${n(m.left)}%" data-v="${esc(verText(m.version))}" title="${esc(verText(m.version))} · installed ${esc(m.at ?? "")}" aria-hidden="true"></li>`)
    .join("");
  const now = seat.now === null ? "" : `<i class="now" style="left:${n(seat.now)}%" aria-hidden="true"></i>`;
  const meta = [seat.harnessLabel, machine && seat.machine, seat.agency].filter(Boolean).map(esc).join(" · ");
  const hover = [[seat.name, seat.machine, seat.agency].filter(Boolean).join(" · "), ...seat.models.map((m) => `${m.role}: ${m.model}`)].join("\n");
  const state = seat.busy ? "is-busy" : seat.state === "waiting" ? "is-waiting" : "is-idle";
  return `<li class="lane ${state}${isBare(seat) ? " is-bare" : ""}" data-seat="${esc(seat.id)}"><div class="who" title="${esc(hover)}">${now ? now.replace('class="now"', 'class="now-top"') : ""}<b><i class="dot" aria-hidden="true"></i>${esc(seatLabel(seat.id))}<span class="state-text">${esc(seat.stateLabel)}</span></b><small>${meta}</small></div><div class="lane-body"><ul class="track">${runs}${segs}${marks}</ul>${now}${quiet ? "" : renderSay(seat)}</div></li>`;
}

/** Axis width assumed before it is measured (narrow on purpose: better to hide a tick than to overlap text). */
export const DEFAULT_AXIS_PX = 320;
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

/**
 * When no Seat shown has anything to show: what each lane would say, once, and why nothing goes on. null when the lanes differ or
 * something is there. That the next Run will show up is only said while nothing is known to hold it back and the page still hears from SIA.
 */
function quietNote(vm) {
  if (!vm.seats.every(isBare)) return null;
  if (vm.records === "unreadable") return factoryNow(vm);
  const said = new Set(vm.seats.map(idleText));
  if (said.size !== 1) return null;
  const heard = vm.source.contact === "live" && vm.age?.level !== "stale";
  return { text: [...said][0], why: heard ? idleReasons(vm).join(" ") || "The next Run shows up here by itself." : "" };
}

/** The Stations on the timeline, each once. With a Line pack: all of the Line's, then the Kernel's chores. */
function renderLegend(vm) {
  const row = ({ cls, style, label }) => `<li><i class="swatch ${esc(cls)}"${style ? ` style="${style}"` : ""}><i class="seg-mark"></i></i>${esc(label)}</li>`;
  const segs = vm.seats.flatMap((s) => s.segments);
  const order = Object.keys(STATION_LABELS);
  const at = (s) => (order.includes(s.station) ? order.indexOf(s.station) : order.length);
  const shown = [...new Map(segs.map((s) => [s.station, s])).values()].sort((a, b) => at(a) - at(b));
  const stations = vm.line
    ? vm.line.stations.map((s) => row({ ...s.paint, label: s.label })).join("") + `<li class="legend-group">Kernel chores</li>` + vm.line.chores.map((c) => row({ ...c.paint, label: c.label })).join("")
    : shown.map((s) => row({ cls: stationClass(s), style: "", label: s.stationLabel })).join("");
  const ship = vm.seats.some((s) => s.marks.length) ? `<li><i class="swatch-ship"></i>New version installed</li>` : "";
  return stations || ship ? `<ul class="legend">${stations}${ship}</ul>` : "";
}

export function renderTimeline(vm, measure = {}) {
  const win = vm.window ? `${esc(vm.window.from)} – ${esc(vm.window.to)} · ${n(vm.window.minutes)} min` : "Window unknown";
  const head = `<div class="card-head"><h2>Timeline</h2><p class="muted small">${win} · each row is a Seat, each block a Station</p></div>`;
  if (!vm.window) return `${head}${empty("The data has no valid window, so there is no timeline.")}`;
  if (!vm.seatTotal) return `${head}${empty("No Seats yet.", "Each Seat gets a row here, and each block on it is a Station at work. SIA's own settings say how many Seats there are.")}`;
  if (!vm.seats.length) return `${head}${empty("No Seat matches the selected filters.")}`;
  const hasNow = vm.nowPct !== null && vm.nowPct !== undefined;
  const nowRight = hasNow && vm.nowPct > 90;
  const nowLabel = hasNow ? `<span class="now-label${nowRight ? " now-label-r" : ""}" style="left:${n(vm.nowPct)}%">Now</span>` : "";
  const clashes = (t) => {
    const [lo, hi] = clashRange(vm.nowPct, nowRight, t.label, measure);
    return t.pct > lo && t.pct < hi;
  };
  const ticks = vm.ticks.filter((t) => !hasNow || !clashes(t)).map((t) => `<span style="left:${n(t.pct)}%">${esc(t.label)}</span>`).join("") + nowLabel;
  const quiet = quietNote(vm);
  const why = quiet?.why ? `<p class="muted small">${esc(quiet.why)}</p>` : "";
  const calm = quiet === null ? "" : `<div class="quiet"><span class="quiet-icon" aria-hidden="true">${vm.records === "unreadable" ? ICONS.unknown : ICONS.moon}</span><div><p class="say muted">${esc(quiet.text)}</p>${why}</div></div>`;
  const machines = vm.filters.find((g) => g.key === "machine")?.options.length ?? 0;
  const lane = { selectedRun: vm.selectedRun ?? null, quiet: quiet !== null, machine: machines > 1 };
  const lanes = `<ul class="lanes">${vm.seats.map((s) => renderLane(s, lane)).join("")}</ul>`;
  const [first, second] = vm.ticks;
  const grid = second ? ` style="--tick:${n(first.pct)}%;--tick-step:${n(second.pct - first.pct)}%"` : "";
  return `${head}${calm}<div class="board"${grid}><div class="axis"><div class="ticks" aria-hidden="true">${ticks}</div></div>${lanes}${renderLegend(vm)}</div>`;
}

/** A Station's mark: its colour with its shape. */
export const stationMark = (s) => `<i class="swatch ${stationClass(s)}"${s.paint?.style ? ` style="${s.paint.style}"` : ""}><i class="seg-mark"></i></i>`;

/** One bar: each Station visit's share of the time. */
export const stationShare = (stations) => `<div class="stbar" role="img" aria-label="Share of time per Station">${stations.map((s) => `<i class="${stationClass(s)}" style="${paintStyle(s)}width:${n(s.pct)}%"></i>`).join("")}</div>`;

export const runState = (d) => `<span class="run-state rs-${d.stateKnown ? esc(d.state) : "unknown"}">${labelOf(RUN_STATE_ICONS, d.state, ICONS.unknown)}<span>${esc(d.stateLabel)}</span></span>`;
const RUN_STATE_ICONS = { running: '<i class="beat" aria-hidden="true"></i>', waiting: ICONS.person, succeeded: ICONS.check, failed: ICONS.alert, stopped: ICONS.pause, abandoned: ICONS.blocked, ended: ICONS.done };

/** What a Run delivered: a link when the data gives a web address. "" when nothing is recorded. */
export const deliveredLink = (d) => (d.link ? (d.link.url ? `<a href="${esc(d.link.url)}" target="_blank" rel="noopener noreferrer">${esc(d.link.text)}</a>` : `<span class="mono">${esc(d.link.text)}</span>`) : "");

/** Run detail (read-only, no controls; the same segment again or Esc closes it). Nothing selected: "". */
export function renderDetail(d) {
  if (!d) return "";
  const head = `<div class="card-head"><h2>${esc(d.ordinal)}</h2><p class="muted small">Click again or press Esc to close</p></div>`;
  if (d.missing) return `${head}<p class="empty">No detail for this Run.</p>`;
  const ticket = [
    d.item !== null ? `<b class="mono">#${esc(d.item)}</b>` : "",
    d.title ? `<span>${esc(d.title)}</span>` : "",
    d.ref.url ? `<a href="${esc(d.ref.url)}" target="_blank" rel="noopener noreferrer">Open Order</a>` : d.ref.text ? `<span class="mono muted">${esc(d.ref.text)}</span>` : "",
  ].filter(Boolean);
  const row = (k, v) => `<div class="kv"><dt>${esc(k)}</dt><dd>${v}</dd></div>`;
  const time = [d.startText ? `from ${esc(d.startText)}` : "", d.endText ? `to ${esc(d.endText)}` : "", d.totalText ? `${esc(d.totalText)} in all` : ""].filter(Boolean).join(" · ");
  const bar = d.stations.length
    ? stationShare(d.stations) +
      `<ol class="stlist">${d.stations.map((s) => `<li>${stationMark(s)}<span>${esc(s.label || "Unknown")}</span><span class="num muted">${esc(s.startText ?? "")}</span><b class="num">${esc(s.durationText)}</b></li>`).join("")}</ol>`
    : `<p class="muted small">No Station records.</p>`;
  const link = deliveredLink(d) || `<span class="muted">Nothing delivered yet</span>`;
  return `${head}<dl class="kvs">${row("Order", ticket.length ? ticket.join(" · ") : '<span class="muted">No Order (picking, for example)</span>')}${row("Agency", esc(d.agency || "—"))}${row("Seat", esc(d.seat || "—"))}${row("Line", esc(d.line || "—"))}${row("State", `${runState(d)}${time ? ` <span class="muted small">${time}</span>` : ""}`)}${row("Result", d.result ? esc(d.result) : '<span class="muted">No result yet</span>')}${row("Deliverable", link)}</dl><h3 class="sub">Time per Station</h3>${bar}<p class="detail-more"><a href="${esc(runHref(d.id))}">Open the Run page</a></p>`;
}

export function renderDecisions(d) {
  const head = `<div class="card-head"><h2>Decisions</h2><p class="muted small">Made by the decision Agent; read-only</p></div>`;
  if (!d.items.length) return `${head}${empty("No decisions yet.", "When the decision Agent settles something for you, its choice and its reason are listed here.")}`;
  const rows = d.items
    .map((i) => {
      const when = i.kind === "thinking" && i.ago ? `for ${i.ago}` : i.at ? i.at : "time unknown";
      const waited = i.waited ? `<span class="d-waited num">${esc(i.waited)}</span>` : "";
      const reason = i.reason ? `<p class="d-reason small muted" title="${esc(i.reason)}">${esc(i.reason)}</p>` : "";
      const full = [i.subject, i.at, i.waited, i.reason, i.by].filter(Boolean).join("\n");
      return `<li class="decision ${decisionClass(i)}" tabindex="0" title="${esc(full)}"><span class="dk">${labelOf(DECISION_ICONS, i.kind, ICONS.unknown)}${esc(i.kindLabel || "Unknown")}</span><div class="d-body"><p class="d-subject">${esc(i.subject)}</p><p class="d-meta small muted"><span class="num">${esc(when)}</span>${waited}</p>${reason}</div></li>`;
    })
    .join("");
  const more = d.total > d.items.length ? `<p class="small muted">${d.total - d.items.length} older not listed.</p>` : "";
  return `${head}<ul class="decision-list">${rows}</ul>${more}`;
}

export function renderFeed(f) {
  const head = `<div class="card-head"><h2>Happening now</h2><p class="muted small">Newest first</p></div>`;
  if (!f.count) return `${head}${empty("No events yet.", "Each step the factory takes is listed here, newest first.")}`;
  const rows = f.items
    .map((e) => `<li class="ev"><b class="num">${esc(e.at ?? "--:--")}</b><span class="ev-kind">${esc(e.kindLabel)}</span><span class="ev-text">${e.seat === null ? "" : `<span class="muted">${esc(e.seatLabel)} · </span>`}${esc(e.text)}</span></li>`)
    .join("");
  return `${head}<ul class="feed-list">${rows}</ul>`;
}

/** Deliverables per Agency today, as "SIA 3 · console 9". No Agency: "". */
export function todayByAgency(dv) {
  const list = dv?.today ?? [];
  return list.map((t) => `${esc(t.label)} <span class="num">${n(t.count)}</span>`).join(" · ");
}

/** Rows link to the Run page of a Run that is in `runIds`, the Runs this page has data for. */
export function renderDeliverables(dv, runIds = new Set()) {
  const filt = dv.filter.length ? ` · only ${dv.filter.map(esc).join(", ")} (follows the filters above)` : "";
  const head = `<div class="card-head"><h2>Recent deliverables</h2><p class="muted small dv-filter"><span class="num">${n(dv.count)}</span> listed${filt}</p></div>`;
  if (!dv.count) {
    if (!dv.filter.length) return `${head}${empty("No deliverables yet.", 'Merged changes and installed versions are listed here when a Run delivers one. Ask for something on <a href="#/">Home</a>.')}`;
    const todayN = dv.today.filter((t) => dv.filter.includes(t.label)).reduce((s, t) => s + n(t.count), 0);
    return `${head}${empty(`${dv.filter.join(", ")}: no deliverables (${todayN} today, none recently).`)}`;
  }
  const rows = dv.items
    .map((i) => {
      const meta = [i.run ? (runIds.has(i.run) ? `<a href="${esc(runHref(i.run))}">Run ${esc(i.run)}</a>` : `Run ${esc(i.run)}`) : "", i.seat !== null ? esc(i.seatLabel) : ""].filter(Boolean).join(" · ");
      const link = i.link ? `<a class="dv-link" href="${esc(i.link)}" target="_blank" rel="noopener noreferrer">Link</a>` : "";
      return `<li class="dv"><span class="dv-mark" aria-hidden="true">${ICONS.check}</span><b class="dv-what">${esc(i.text)}</b><span class="dv-at num">${esc(i.at ?? "time unknown")}</span><span class="dv-sum">${esc(i.summary)}</span><span class="dv-meta"><span class="tag">${esc(i.agencyLabel || "Unknown")}</span><span>${meta}</span>${link}</span></li>`;
    })
    .join("");
  return `${head}<ol class="dv-list">${rows}</ol>`;
}

const stageNum = (id) => (id === "" ? "" : `stage ${esc(id)}`);

function renderFlow(p) {
  if (!p.flow.length) return `<p class="empty">No Station data for this Line.</p>`;
  const nameOf = (id) => p.flow.find((x) => x.id === id)?.name ?? id;
  const steps = p.flow
    .map((f, i) => {
      const state = f.ready
        ? `<span class="flow-state">${ICONS.done}<span>Open</span></span>`
        : `<span class="flow-state">${ICONS[f.status === "unknown" ? "unknown" : "blocked"]}<span>${esc(f.status === "unknown" ? f.statusLabel : "Not open")}</span></span>`;
      const needs = !f.ready && f.needsStage ? `<small class="flow-needs">Waits for ${stageNum(f.needsStage)}</small>` : "";
      const who = f.who ? `<small class="flow-who tag">${esc(f.who)}</small>` : "";
      const back = f.backTo ? `<small class="flow-back">Fails → back to ${esc(nameOf(f.backTo))}</small>` : "";
      const arrow = i < p.flow.length - 1 ? `<i class="flow-arrow" aria-hidden="true"><span class="arr-h">${ICONS.arrow}</span><span class="arr-v">${ICONS.arrowDown}</span></i>` : "";
      return `<li class="flow-step ${f.ready ? "is-ready" : "is-not-ready"}" data-flow="${esc(f.id)}"><div class="flow-box"><span class="flow-n num">${i + 1}</span><b class="flow-name">${esc(f.name)}</b>${who}${state}${needs}${back}</div>${arrow}</li>`;
    })
    .join("");
  return `<ol class="pipe-flow">${steps}</ol>`;
}

function renderStages(p) {
  const s = p.summary;
  if (!s.total) return `<p class="empty">No stage data.</p>`;
  const cur = s.current ? `now at <b>stage ${esc(s.current.id)} ${esc(s.current.name)}</b> (${esc(s.current.statusLabel)})` : "all stages done";
  const sum = `<p class="pipe-summary small" role="status"><span class="num">${s.done}</span>/<span class="num">${s.total}</span> done · <span class="num">${s.blocked}</span> blocked · ${cur}</p>`;
  const rows = p.stages
    .map((st) => {
      const who = st.who.length ? st.who.map((w) => `<span class="tag who-${esc(w.key)}">${esc(w.label)}</span>`).join("") : `<span class="muted small">Unassigned</span>`;
      const blocked = st.status === "blocked" ? `<span class="stage-blocked small"><b>Blocked on: </b>${esc(st.blockedBy || "reason not given")}</span>` : "";
      const detail = `<dl class="stage-detail small"><div class="kv"><dt>Done when</dt><dd>${st.doneWhen ? esc(st.doneWhen) : '<span class="muted">not given</span>'}</dd></div><div class="kv"><dt>Evidence</dt><dd>${st.evidence ? esc(st.evidence) : '<span class="muted">none</span>'}</dd></div></dl>`;
      return `<li class="stage-item"><details class="stage ps-${esc(st.status)}" data-stage="${esc(st.id)}"><summary><span class="stage-id num">${esc(st.id)}</span><b class="stage-name">${esc(st.name)}</b><span class="stage-state">${ICONS[st.status]}<span>${esc(st.statusLabel)}</span></span><span class="stage-who">${who}</span>${blocked}</summary>${detail}</details></li>`;
    })
    .join("");
  return `${sum}<ol class="pipe-stages">${rows}</ol>`;
}

function renderNeeds(p) {
  if (!p.needs.length) return `<p class="empty">Nothing is needed from the owner.</p>`;
  const rows = p.needs
    .map((o) => {
      const mark = o.done ? `<span class="need-state">${ICONS.done}<span>Given</span></span>` : `<span class="need-state">${ICONS.todo}<span>Not given</span></span>`;
      const why = o.why ? `<span class="need-why small">${o.done ? "" : "Why only the owner: "}${esc(o.why)}</span>` : "";
      const stage = o.stage ? `<span class="need-stage small">${o.done ? "For " : "Blocks "}${stageNum(o.stage)}</span>` : "";
      return `<li class="need ${o.done ? "is-done" : "is-open"}">${mark}<b class="need-item">${esc(o.item)}</b>${why}${stage}</li>`;
    })
    .join("");
  return `<ul class="needs">${rows}</ul>`;
}

/** Setup progress + what the owner must provide: this builds the Line, it is not the Line; collapsed to one summary line. */
function renderBuild(p) {
  const s = p.summary;
  const sum = `Setup <span class="num">${s.done}</span>/<span class="num">${s.total}</span> done · <span class="num">${p.needsOpen}</span> awaited from the owner`;
  return `<details class="pipe-build"><summary>${sum}<span class="muted small"> · open for all</span></summary><h4 class="sub">Setup</h4>${renderStages(p)}<h4 class="sub">Awaited from the owner (<span class="num">${p.needsOpen}</span> open)</h4>${renderNeeds(p)}</details>`;
}

export function renderPipeline(p) {
  if (p.error !== null && p.error !== undefined) return `<article class="pipe" data-pipeline="${esc(p.name)}"><div class="pipe-head"><h3>${esc(p.agencyLabel)} · ${esc(p.lineLabel)}</h3></div><p class="empty pipe-error" role="status">Cannot read the Line's data. <span class="muted small">${esc(p.error)}</span></p></article>`;
  const upd = p.updated ? `<span class="muted small">Updated <span class="num">${esc(p.updated)}</span></span>` : "";
  return `<article class="pipe" data-pipeline="${esc(p.name)}"><div class="pipe-head"><h3>${esc(p.agencyLabel)} · ${esc(p.lineLabel)}</h3>${upd}</div><h4 class="sub">Stations of this Line</h4>${renderFlow(p)}${renderBuild(p)}</article>`;
}

/** The Line panel with a Line pack: one row of Stations. A running one is lit (bright edge + "Running"); a blocked one is grey, dashed, with its why. */
export function renderLineBoard(line) {
  if (!line) return "";
  const head = `<div class="card-head"><h2>Line</h2><p class="muted small">${esc(line.lineLabel)}${line.name ? ` · ${esc(line.name)}` : ""}</p></div>`;
  const items = line.stations
    .map((s) => {
      const state = s.blocked ? "is-blocked" : s.running ? "is-running" : "is-idle";
      const text = s.blocked ? "Blocked" : s.running ? "Running" : "Idle";
      const why = s.blocked && s.why ? `<span class="line-why">${esc(s.why)}</span>` : "";
      const swatch = s.blocked ? "" : `<i class="swatch ${esc(s.paint.cls)}"${s.paint.style ? ` style="${s.paint.style}"` : ""}><i class="seg-mark"></i></i>`;
      return `<li class="line-st ${state}" data-station="${esc(s.id)}"${s.running && !s.blocked ? ' aria-current="true"' : ""}>${swatch}<span class="line-name">${esc(s.label)}</span><span class="line-state">${text}</span>${why}</li>`;
    })
    .join('<li class="line-arrow" aria-hidden="true">→</li>');
  return `${head}<ol class="line-row">${items}</ol>`;
}

/** The Line block: "" without pipelines (the page hides it). */
export function renderPipelines(vm) {
  if (!vm) return "";
  const head = `<div class="card-head"><h2>Line</h2><p class="muted small">${vm.filter.length ? `only ${vm.filter.map(esc).join(", ")} (follows the filters above)` : "one block per Agency"}</p></div>`;
  if (!vm.items.length) return `${head}${empty(`${vm.filter.join(", ")}: no Line data.`)}`;
  return `${head}${vm.items.map(renderPipeline).join("")}`;
}

/** The blocks drawn from the data alone: HTML per block; main.js puts each into its slot. pages.js draws the rest. */
export function renderConsole(vm, measure = {}) {
  return {
    // Lost contact says how old the data is itself
    banner: (vm.source.contact === "lost" ? "" : renderAge(vm.age)) + renderSourceBanner(vm.source, vm.asOf),
    header: renderHeader(vm),
    filters: renderFilters(vm),
    timeline: renderTimeline(vm, measure),
    detail: renderDetail(vm.detail),
    pipelines: vm.line ? renderLineBoard(vm.line) : renderPipelines(vm.pipelines),
    decisions: renderDecisions(vm.decisions),
    feed: renderFeed(vm.feed),
    deliverables: renderDeliverables(vm.deliverables, new Set(vm.runs.map((r) => r.id))),
  };
}

// ---------- Waiting on you ----------

const GITHUB_ISSUE = /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/issues\/\d+$/;
const issueLink = (url, text) => (GITHUB_ISSUE.test(url ?? "") ? `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(text)}</a>` : esc(text));
// A leading newline right after <textarea> is dropped by the HTML parser, so one is always written first.
const draftBox = (key, value, label, rows, off, max = TEXT_MAX) => `<textarea data-w-draft="${esc(key)}" rows="${rows}" maxlength="${max}" aria-label="${esc(label)}" placeholder="${esc(label)}"${off}>\n${esc(value ?? "")}</textarea>`;
const wButton = (action, label, { n = "", primary = false, off = "", of = "" } = {}) =>
  `<button type="button" class="btn${primary ? " btn-primary" : ""}" data-w="${esc(action)}"${n === "" ? "" : ` data-n="${esc(n)}"`}${of ? ` data-of="${esc(of)}"` : ""}${off}>${esc(label)}</button>`;

const KIND_ICONS = { [KINDS.question]: ICONS.unknown, [KINDS.approval]: ICONS.needs, "Question issue": ICONS.unknown, "Failed Order": ICONS.alert };
/** What kind of thing waits for the person: always amber, with a mark and the word. */
export const kindBadge = (kind) => `<span class="w-kind">${labelOf(KIND_ICONS, kind, ICONS.person)}${esc(kind)}</span>`;

const NOT_KNOWN = `<p class="w-hint">Not known until the server answers.</p>`;

function renderWaitingItem(it, st, off) {
  const key = `reply:${it.n}`;
  const takes = labelOf(TAKES, it.kind, []);
  const from = [it.order && `Order ${it.order}`, it.run ? `asked by Run ${it.run}` : "Run not stated"].filter(Boolean).join(" · ");
  const meta = `<p class="w-meta">${kindBadge(labelOf(KINDS, it.kind))}<b class="mono">#${esc(it.n)}</b><span class="muted">${esc(from)}</span></p>`;
  const title = it.about && it.about !== `Order ${it.order}` ? `<p class="w-title">${esc(it.about)}</p>` : "";
  const body = `${title}<div class="w-text">${prose(it.text)}</div>${it.triage ? `<p class="w-hint">${esc(it.triage)}</p>` : ""}`;
  let controls = `<p class="w-hint">This console does not know this kind of item. Use a terminal: <code>sia inbox</code> says what it takes.</p>`;
  if (takes.includes("answer")) controls = `${draftBox(key, st.drafts[key], `Your answer to #${it.n}`, 2, off)}<div class="w-actions">${wButton("answer", "Send answer", { n: it.n, primary: true, off })}</div>`;
  if (takes.includes("accept"))
    controls = `${draftBox(key, st.drafts[key], `Note for #${it.n}: optional to accept, required to reject`, 2, off)}<p class="w-hint">A note is optional to accept and required to reject.</p><div class="w-actions">${wButton("accept", "Accept", { n: it.n, primary: true, off })}${wButton("reject", "Reject", { n: it.n, off })}</div>`;
  return `<li class="w-item" data-item="${esc(it.n)}">${meta}${body}${controls}</li>`;
}

const renderHandedUp = (x) => `<li class="w-item"><p class="w-meta">${kindBadge(fromWhom(x))}<b class="mono">#${esc(x.number)}</b></p><div class="w-text">${prose(x.text)}</div><p class="w-hint">When you have read it, type <code>sia keeper read ${esc(x.number)}</code> in a terminal.</p></li>`;

/** Everything the inbox says that does not wait for the person: what the triage agent decided, what the keeper let past the word screen. */
function renderSettled({ decided, pastScreen }) {
  const block = (title, rows, undo) => (rows.length ? `<details class="w-raw"><summary>${title}</summary><ul class="notice-raw">${rows.map((r) => `<li>${esc(r)}</li>`).join("")}</ul><p>${undo}</p></details>` : "");
  return (
    block("Decided by the triage agent, not waiting for you", decided.map((r) => `#${r.number} ${r.decision}: ${r.about} (${[r.order && `Order ${r.order}`, r.run && `Run ${r.run}`, r.rule].filter(Boolean).join(", ")})`), `If you disagree, type <code>sia overrule &lt;number&gt; "reason"</code> in a terminal.`) +
    block("Approved by the keeper although the word screen stopped them", pastScreen.map((o) => `Order ${o.order} ${o.title} (${o.hits.map((h) => `${h.kind}: ${h.text}`).join("; ")})`), "If you disagree, close the Order before work starts, or stop SIA.")
  );
}

function renderOrder(o) {
  const command = `<code>sia approve ${esc(o.n)}</code>`;
  const how = o.failed ? `It was not done, and SIA does not try it again by itself. Runs says how it ended. In a terminal, ${command} runs it again.` : `Nothing runs before you approve it, in a terminal: ${command}`;
  return `<li class="w-item"><p class="w-meta">${kindBadge(orderKind(o))}<b class="mono">#${esc(o.n)}</b></p><div class="w-text">${esc(o.title)}</div><p class="w-hint">${how}</p></li>`;
}

function renderKernelChange(c) {
  return `<li class="w-item"><p class="w-meta">${kindBadge(KERNEL_CHANGE)}<b>Run <span class="mono">${esc(c.n)}</span></b></p><div class="w-text">${prose(c.text)}</div><p class="w-hint">In a terminal, <code>sia kernel-pending</code> shows the changes to the Kernel that wait for approval, and how to approve or reject one.</p></li>`;
}

function renderInbox(st, off) {
  const { inbox, orders, kernel, questions } = st.data;
  if (!inbox) return "";
  if (inbox.error) return `<p class="w-error"><b>The inbox could not be read:</b> ${esc(inbox.error)}</p>`;
  if (inbox.old) return `<p class="w-error" role="alert"><b>Nothing can be answered from here yet.</b> ${esc(OLD_SIA)}</p><div class="w-raw"><p>Until then, answer in a terminal. This is what <code>sia inbox</code> prints:</p><pre>${esc(inbox.printed)}</pre></div>`;
  const waits = [...inbox.items.map((it) => renderWaitingItem(it, st, off)), ...inbox.handedUp.map(renderHandedUp)].join("");
  const none = st.lost || orders?.length || kernel?.length ? "" : questions?.error ? `<p class="w-hint">The inbox is empty.</p>` : empty("Nothing is waiting on you.", "When a Run has a question or needs your verdict, it is listed here with a box for your answer.");
  return (waits ? `<ul class="w-list">${waits}</ul>` : none) + renderSettled(inbox);
}

function renderConfirm(st, off) {
  const c = st.confirm;
  return `<div class="w-confirm" role="alert"><p>${esc(confirmText(c))}</p><div class="w-actions">${wButton("confirm", c.action === "stop" ? "Yes, stop" : `Yes, abandon Run ${c.n}`, { n: c.n ?? "", of: c.action, primary: true, off })}${wButton("cancel", "Cancel", { off })}</div></div>`;
}

function renderWaitingRuns(st, off) {
  const d = st.data;
  const stop = st.confirm?.action === "stop" ? renderConfirm(st, off) : `<div class="w-actions">${wButton("stop", "Stop", { off })}<span class="w-hint">Asks once before it runs <code>sia stop</code>.</span></div>`;
  const rows = d.runs
    .map((r) => {
      const what = [r.item !== null ? `#${r.item}` : "", r.title].filter(Boolean).join(" ");
      // With one Run at a time, sia resume works on the Run until it ends: that belongs in a terminal
      const resume = d.home.serial ? `<span class="w-hint">To resume it, type <code>sia resume ${esc(r.n)}</code> in a terminal.</span>` : wButton("resume", "Resume", { n: r.n, primary: true, off });
      const act = st.confirm?.action === "abandon" && st.confirm.n === r.n ? renderConfirm(st, off) : `<div class="w-actions">${resume}${wButton("abandon", "Abandon", { n: r.n, off })}</div>`;
      return `<li class="w-item" data-run="${esc(r.n)}"><p class="w-meta"><b>Run <span class="mono">${esc(r.n)}</span></b>${kindBadge(r.why === "stopped" ? "Stopped" : "All answers in")}</p>${what ? `<div class="w-text">${esc(what)}</div>` : ""}${act}</li>`;
    })
    .join("");
  const none = d.runsError ? `<p class="w-error">The Runs could not be read: ${esc(d.runsError)}</p>` : st.lost ? NOT_KNOWN : `<p class="w-hint">No Run is stopped or waiting with all its answers.</p>`;
  const note = rows && !d.home.serial ? `<p class="w-hint">A Run whose answers are all in may already have resumed by itself; Resume then reports that there is nothing to do.</p>` : "";
  return `<h3 class="sub">Stop and resume</h3>${stop}${rows ? `<ul class="w-list">${rows}</ul>${note}` : none}`;
}

function renderOrderForm(st, off) {
  const { places, gh, setup } = st.data;
  const head = `<h3 class="sub">Place an Order</h3>`;
  const cannot = (why) => `${head}<p class="w-hint">${why}</p>`;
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
  const title = `<input type="text" data-w-draft="order:title" maxlength="${TITLE_MAX}" aria-label="Order title" placeholder="Title" value="${esc(st.drafts["order:title"] ?? "")}"${off}>`;
  return `${head}<div class="w-form"><select data-w-draft="order:place" aria-label="Project"${off}>${options}</select>${title}${draftBox("order:body", st.drafts["order:body"], "Order body", 4, off, ORDER_BODY_MAX)}<p class="w-hint">${how}</p><div class="w-actions">${wButton("order", "File Order", { primary: true, off })}</div></div>`;
}

/** What stands for the word `sia` in the commands a page shows. */
export const typedSia = (where, sia) => `Where ${where} says <code>sia</code>, type <code>${esc(sia)}</code>.`;

/** The "Waiting on you" panel. Every piece of text from an item, a Run or an issue goes through esc(). */
export function renderWaiting(st) {
  const d = st.data;
  const head = `<div class="card-head"><h2>Waiting on you</h2><p class="muted small">${st.lost ? "Not up to date" : d && !d.setup ? `<span><span class="num">${needsSummary(st).count}</span> open</span>` : ""}${st.available === true ? wButton("refresh", "Refresh", { off: st.busy ? " disabled" : "" }) : ""}</p></div>`;
  if (st.available === false) return `${head}<p class="empty">This panel needs the local server: open the page with <code>npm start</code>.</p>`;
  if (!d) return `${head}<p class="empty">Loading…</p>`;
  const off = st.busy ? " disabled" : "";
  const result = st.result
    ? `<p class="w-result ${st.result.ok ? "is-ok" : "is-failed"}" role="status"><b>${st.result.ok ? "Done" : "Failed"}:</b> ${st.result.url ? issueLink(st.result.url, st.result.text) : esc(st.result.text)}</p>`
    : "";
  const notice = st.notice ? `<p class="w-error" role="alert">${esc(st.notice)}</p>` : "";
  const lost = st.lost ? `<p class="w-error" role="alert"><b>What waits for you now is unknown.</b> ${esc(st.lost)}. Anything below is from the last answer.</p>` : "";
  const busy = st.busy ? `<p class="w-hint" role="status">Working…</p>` : "";
  const setup = d.setup ? `<div class="w-setup" role="status"><p><b>Not set up.</b> ${esc(d.setup.text)}</p><code class="step-command">${esc(d.setup.command)}</code></div>` : "";
  const typed = [...(d.kernel ?? []).map(renderKernelChange), ...(d.orders ?? []).map(renderOrder)].join("");
  const terminal = typed ? `<ul class="w-list">${typed}</ul>` : "";
  const q = d.questions;
  const questions = !q
    ? ""
    : `<h3 class="sub">Open questions in ${esc(q.repo)}</h3>` +
      (q.error
        ? `<p class="w-error">Could not be read: ${esc(q.error)}</p>`
        : q.list.length
          ? `<ul class="w-list">${q.list.map((i) => `<li class="w-item"><p class="w-meta">${kindBadge("Question issue")}${issueLink(i.url, `#${i.number}`)}</p><div class="w-text">${esc(i.title)}</div><p class="w-hint">Answered on GitHub: open the link.</p></li>`).join("")}</ul>`
          : st.lost ? NOT_KNOWN : `<p class="w-hint">No open question issues.</p>`);
  const runs = d.setup ? "" : renderWaitingRuns(st, off);
  const sia = d.home.sia ? `<p class="w-hint w-typed">${typedSia("this page", d.home.sia)}</p>` : "";
  return `${head}${lost}${result}${notice}${busy}${setup}${renderInbox(st, off)}${terminal}${questions}${runs}${renderOrderForm(st, off)}${sia}`;
}

// ---------- Chat with leader ----------

function renderCard(p, busy) {
  const kind = Object.hasOwn(PROPOSAL_KINDS, p.kind) ? PROPOSAL_KINDS[p.kind] : null;
  const where = cardTarget(p);
  const field = (name, value) => (value ? `<div><dt>${esc(name)}</dt><dd>${esc(value)}</dd></div>` : "");
  const fields = `<dl class="prop-fields">${field("To", where === null ? `${p.repo === "sia" ? "SIA itself" : p.repo}, in this SIA home` : where)}${field("Labels", (p.labels ?? []).join(", "))}${field("Title", p.title)}</dl>${p.body ? `<div class="prop-body">${prose(p.body)}</div>` : ""}`;
  const head = `<p class="prop-kind">Proposal · ${esc(kind ? kind.label : p.kind || "unreadable card")}</p>`;
  if (p.status === "invalid") return `<article class="prop is-invalid">${head}${fields}<p class="prop-state">This card is malformed and cannot be filed: ${esc(p.reason)}. Ask leader to rewrite it.</p></article>`;
  if (p.status === "discarded") return `<article class="prop is-discarded">${head}${fields}<p class="prop-state">Discarded, not filed.</p></article>`;
  if (p.status === "filed") {
    const link = GITHUB_ISSUE.test(p.url ?? "") ? `<a href="${esc(p.url)}" target="_blank" rel="noopener noreferrer">#${esc(p.number)}</a>` : `#${esc(p.number)}`;
    return `<article class="prop is-filed">${head}${fields}<p class="prop-state">${p.said ? `Filed. ${esc(p.said)}` : `Filed: ${link}`}</p></article>`;
  }
  const off = busy ? " disabled" : "";
  const button = where === null ? "File Order" : "File on GitHub";
  const note = `"${button}" ${where === null ? "adds this Order to this SIA home" : `opens this issue in ${esc(where)}`}. Nothing is filed until you click.${kind?.target === "order" ? " An Order still needs approval before work starts." : ""}`;
  return `<article class="prop is-open">${head}${fields}<p class="prop-note">${note}</p>${p.error ? `<p class="prop-error">Not filed: ${esc(p.error)}</p>` : ""}${busy ? `<p class="prop-note">Working…</p>` : ""}<div class="prop-actions"><button type="button" class="btn btn-primary" data-file="${esc(p.id)}"${off}>${button}</button><button type="button" class="btn" data-discard="${esc(p.id)}"${off}>Discard</button></div></article>`;
}

function renderMessage(m, busyCards) {
  const who = m.role === "owner" ? "You" : "leader";
  const cls = `msg msg-${m.role === "owner" ? "owner" : "leader"}${m.error ? " has-error" : ""}`;
  const text = m.text ? `<p class="msg-text">${esc(m.text)}</p>` : "";
  const error = m.error ? `<p class="msg-error">${esc(m.error)}</p>` : "";
  const cards = (m.proposals ?? []).map((p) => renderCard(p, busyCards.has(p.id))).join("");
  return `<li class="${cls}"><p class="msg-meta"><b>${who}</b><time class="num">${esc(formatClock(m.at) ?? "")}</time></p>${text}${error}${cards}</li>`;
}

/** The chat log. available false: the page is not served by the local server, so chat cannot work. */
export function renderChatLog({ available, leader = true, messages, busyCards = new Set() }) {
  if (available === false) return `<li class="chat-empty">Chat needs the page opened with <code>npm start</code>. This page is not served by the local server.</li>`;
  const without = leader ? "" : `<li class="chat-empty">The leader is Claude Code, and the <code>claude</code> program is not on this computer, so there is no chat. The other pages work without it. To ask for something yourself, use <a href="#/needs">Place an Order</a>.</li>`;
  if (!leader && !messages.length) return without;
  if (!messages.length) return `<li class="chat-empty">No messages yet. The leader first says back what it understood. Anything to record becomes a card, filed only when you click.</li>`;
  return messages.map((m) => renderMessage(m, busyCards)).join("") + without;
}

/** The reply leader is writing: text arrives in pieces; a proposal card in progress is not shown raw. */
export function renderChatPending(pending) {
  if (!pending) return "";
  const { text, drafting } = streamingText(pending.raw);
  const body = text ? `<p class="msg-text">${esc(text)}<i class="caret" aria-hidden="true"></i></p>` : `<p class="msg-text muted">Reading the factory's state…<i class="caret" aria-hidden="true"></i></p>`;
  return `<div class="msg msg-leader is-pending"><p class="msg-meta"><b>leader</b><span>replying</span></p>${body}${drafting ? `<p class="prop-note">Writing a proposal card…</p>` : ""}</div>`;
}
