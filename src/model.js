// Pure functions: exported data (shape in the README) -> what the page shows. No DOM.
// A missing or malformed field becomes a safe empty value, never a throw; an unknown Station, harness or decision kind is shown as it is.

/** The one table of stage names: the timeline, the legend, the filters and the tests all read it. */
export const STATION_LABELS = { implement: "Implement", review: "Review", check: "Check", land: "Deliver", pick: "Pick", wait: "Waiting", triage: "Triage" };
export const HARNESS_LABELS = { "claude-code": "Claude Code", codex: "Codex", opencode: "OpenCode", cursor: "Cursor", mcode: "MiniMax Code" };
/** Line names. An empty or `default` line is the default Line; picking is a Kernel chore, not a Line. */
export const LINE_LABELS = { default: "Default Line", "android-to-harmony": "Android to HarmonyOS", picking: STATION_LABELS.pick };
/** The Line of a segment or Run: category picking -> picking; another category that is not `line` is kept; otherwise the line field, empty = default. */
export function lineKey(category, line) {
  const c = str(category);
  if (c === "picking") return "picking";
  if (c !== "" && c !== "line") return c;
  const l = str(line).trim();
  return l === "" ? "default" : l;
}
export const lineLabel = (key) => labelOf(LINE_LABELS, key);
/** The name of a timeline row: "Seat 1 · Claude Code". */
export const seatLabel = (id, harness) => `Seat ${str(id)}${harness ? ` · ${harnessLabel(harness)}` : ""}`;
export const SEAT_STATE_LABELS = { idle: "Idle", busy: "Busy", waiting: STATION_LABELS.wait };
export const PAUSED_LABELS = { picking: STATION_LABELS.pick };
export const DECISION_LABELS = { thinking: "Thinking", approved: "Approved", rejected: "Rejected", answered: "Answered" };
export const DECISION_ORDER = ["thinking", "approved", "rejected", "answered"];
export const FEED_LABELS = { end: "Done", release: "Release", review: STATION_LABELS.review, deliver: STATION_LABELS.land };
/** Which model role a Station uses when `current` names no model. */
export const STATION_ROLE = { implement: "implementer", review: "reviewer" };
export const FILTER_GROUPS = [
  { key: "harness", label: "Harness" },
  { key: "model", label: "Model" },
  { key: "machine", label: "Machine" },
  { key: "agency", label: "Agency" },
  { key: "category", label: "Line" },
];
export const RELEASE_LIMIT = 12;
export const FEED_LIMIT = 30;
export const DECISION_LIMIT = 30;
export const THINKING_LIMIT = 6;
/** A segment narrower than this share of the axis carries no text. */
export const MIN_LABEL_PCT = 6;
export const LONG_LABEL_PCT = 16;
/** A segment narrower than this loses its side padding (about 8px in all, which would widen so narrow a block: 2.7% at 375 wide, 1% at 1440). */
export const THIN_PCT = 3;
/** A segment narrower than this has no status mark either (colour and hover only). */
export const MIN_MARK_PCT = 2;
/** Neighbouring segments of one Run and Station merge when the gap is at most this many ms. */
export const MERGE_GAP_MS = 1000;
/** Smallest drawn width (% of the axis). A shorter segment is widened to it, without covering a neighbour or crossing the "now" line. */
export const MIN_SEG_PCT = 0.6;

const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const list = (v) => (Array.isArray(v) ? v : []);
const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const str = (v) => (v === null || v === undefined ? "" : String(v));

/** A key's entry in a table, or `other` (the key as it is). Own entries only: data may say "constructor", which every object inherits. */
export const labelOf = (table, key, other = str(key)) => (Object.hasOwn(table, str(key)) ? table[str(key)] : other);

export function toMs(v) {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v !== "string") return null;
  const t = Date.parse(v);
  return Number.isNaN(t) ? null : t;
}

/** ms -> "3 h 20 min". Negative or not a number: null. */
export function formatDuration(ms) {
  if (num(ms) === null || ms < 0) return null;
  const min = Math.floor(ms / 60000);
  if (min < 1) return "under 1 min";
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return min % 60 ? `${h} h ${min % 60} min` : `${h} h`;
  const d = Math.floor(h / 24);
  return h % 24 ? `${d} d ${h % 24} h` : `${d} d`;
}

export function elapsedSince(iso, now) {
  const t = toMs(iso);
  const n = toMs(now);
  return t === null || n === null ? null : formatDuration(n - t);
}

export function remainingUntil(iso, now) {
  const t = toMs(iso);
  const n = toMs(now);
  return t === null || n === null ? null : formatDuration(t - n);
}

/** The local HH:MM written in the ISO string, whatever the runtime's time zone. */
export function formatClock(iso) {
  const m = /T(\d{2}):(\d{2})/.exec(String(iso ?? ""));
  return m ? `${m[1]}:${m[2]}` : null;
}

export function formatDateTime(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(String(iso ?? ""));
  return m ? `${MONTHS[Number(m[2]) - 1] ?? m[2]} ${Number(m[3])} ${m[4]}:${m[5]}` : null;
}
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// ---------- Time axis ----------

/** window -> {start, end, span} in ms; null when either end is invalid or end <= start. */
export function parseWindow(raw) {
  if (!isObj(raw)) return null;
  const start = toMs(raw.start);
  const end = toMs(raw.end);
  if (start === null || end === null || end <= start) return null;
  return { start, end, span: end - start, startIso: str(raw.start), minutes: Math.round((end - start) / 60000) };
}

/** A moment -> % along the axis (not clipped; may be < 0 or > 100). */
export function toPct(ms, win) {
  return ((ms - win.start) / win.span) * 100;
}

const round2 = (n) => Math.round(n * 100) / 100;

/** No end time: missing, null or empty. */
const noEnd = (seg) => seg.end === undefined || seg.end === null || seg.end === "";

/** One segment clipped to the window; null when invalid, wholly outside or zero-length.
 *  `live: true` with no end ends at now (the data's generated_at, ms); not live and no end: null. */
export function clipSegment(seg, win, now = null) {
  if (!isObj(seg) || !win) return null;
  const s = toMs(seg.start);
  const e = seg.live === true && noEnd(seg) ? num(now) : toMs(seg.end);
  if (s === null || e === null || e <= s) return null;
  if (e <= win.start || s >= win.end) return null;
  const cs = Math.max(s, win.start);
  const ce = Math.min(e, win.end);
  const left = round2(toPct(cs, win));
  const width = round2(toPct(ce, win) - toPct(cs, win));
  return { startMs: cs, endMs: ce, left, width, clippedStart: s < win.start, clippedEnd: e > win.end };
}

/** Merges neighbouring segments of one Run and Station that touch (gap <= MERGE_GAP_MS); input sorted by start. */
export function mergeSegments(segs) {
  const out = [];
  for (const s of segs) {
    const prev = out[out.length - 1];
    if (prev && prev.run === s.run && prev.station === s.station && prev.item === s.item && s.startMs - prev.endMs <= MERGE_GAP_MS && s.startMs >= prev.startMs) {
      prev.endMs = Math.max(prev.endMs, s.endMs);
      prev.live = prev.live || s.live;
      prev.raw = prev.raw + s.raw;
    } else out.push({ ...s });
  }
  return out;
}

/** Ticks: a round step that gives at most maxTicks ticks. */
export function buildTicks(win, maxTicks = 6) {
  if (!win) return [];
  const steps = [1, 5, 10, 15, 30, 60, 120, 180, 240, 360, 720, 1440];
  const spanMin = win.span / 60000;
  const step = (steps.find((s) => spanMin / s <= maxTicks) ?? 1440) * 60000;
  const off = offsetMs(win.startIso);
  const ticks = [];
  for (let t = Math.ceil((win.start + off) / step) * step - off; t <= win.end; t += step) {
    const pct = round2(toPct(t, win));
    ticks.push({ pct, label: clockOf(t + off) });
  }
  return ticks;
}

function offsetMs(iso) {
  const m = /([+-])(\d{2}):?(\d{2})$/.exec(String(iso ?? ""));
  return m ? (m[1] === "-" ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3])) * 60000 : 0;
}
function clockOf(shiftedMs) {
  const d = new Date(shiftedMs);
  return `${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}`;
}

/** Where the "now" line is; null when outside the window. */
export function nowPct(now, win) {
  if (!win || num(now) === null) return null;
  if (now < win.start || now > win.end) return null;
  return round2(toPct(now, win));
}

// ---------- Seats ----------

export function harnessLabel(h) {
  return labelOf(HARNESS_LABELS, h);
}
export function stationLabel(st) {
  return labelOf(STATION_LABELS, st);
}
export const isKnownStation = (st) => Object.hasOwn(STATION_LABELS, st);

/** Before clipping, chains raw segments of one Run, Station and item with gaps <= MERGE_GAP_MS.
 *  Returns raw segment -> the chain's earliest real start; the segment id uses it, so it holds when the first piece leaves the window. */
function chainStarts(rawSegs, win, now) {
  const items = [];
  for (const raw of list(rawSegs)) {
    if (!isObj(raw) || !win) continue;
    const s = toMs(raw.start);
    const e = raw.live === true && noEnd(raw) ? num(now) : toMs(raw.end);
    if (s === null || e === null || e <= s) continue;
    // Sort and adjacency use the clipped ends (what cleanSegments hands mergeSegments).
    // Segments outside the window are not drawn; they chain on raw ends and never sit between two visible ones.
    const clip = clipSegment(raw, win, now);
    items.push({ raw, s, a: clip ? clip.startMs : s, b: clip ? clip.endMs : e, hidden: !clip });
  }
  items.sort((x, y) => x.a - y.a || x.b - y.b);
  const out = new Map();
  // Same rule as mergeSegments: merge only with the chain just before; another segment in between breaks it.
  let prev = null;
  for (const it of items) {
    const run = str(it.raw.run);
    const station = str(it.raw.station);
    const item = num(it.raw.item);
    // When everything before is outside the window, the visible segment that follows compares by raw start (the part clipped at the left edge is not a gap).
    const gap = (prev && prev.hidden ? it.s : it.a) - (prev ? prev.end : 0);
    if (prev && prev.run === run && prev.station === station && prev.item === item && gap <= MERGE_GAP_MS) {
      prev.end = Math.max(prev.end, it.b);
      prev.hidden = prev.hidden && it.hidden;
    } else {
      prev = { run, station, item, start: it.s, end: it.b, hidden: it.hidden };
    }
    out.set(it.raw, prev.start);
  }
  return out;
}

function cleanSegments(rawSegs, win, now) {
  const rows = [];
  const starts = chainStarts(rawSegs, win, now);
  for (const raw of list(rawSegs)) {
    const clip = clipSegment(raw, win, now);
    if (!clip) continue;
    rows.push({
      run: str(raw.run),
      item: num(raw.item),
      title: str(raw.title),
      agency: str(raw.agency),
      category: str(raw.category),
      line: str(raw.line),
      station: str(raw.station),
      live: raw.live === true,
      startMs: clip.startMs,
      endMs: clip.endMs,
      clippedStart: clip.clippedStart,
      clippedEnd: clip.clippedEnd,
      realStart: starts.get(raw) ?? toMs(raw.start),
      raw: 1,
    });
  }
  rows.sort((a, b) => a.startMs - b.startMs || a.endMs - b.endMs);
  return mergeSegments(rows);
}

/** When the last segment ended (raw data, not clipped to the window). */
export function lastEnd(rawSegs) {
  let best = null;
  for (const s of list(rawSegs)) {
    const e = isObj(s) ? toMs(s.end) : null;
    if (e !== null && (best === null || e > best)) best = e;
  }
  return best;
}

/** How long idle: from the end of the last segment to now. No segment: null. */
export function idleFor(rawSegs, now) {
  const e = lastEnd(rawSegs);
  const n = toMs(now);
  if (e === null || n === null) return null;
  return { since: e, text: formatDuration(Math.max(0, n - e)) };
}

/** The line under an idle lane: "Idle 12 min (since 13:20)", or "Idle · no work in the last hour". */
export function idleSentence(idle, windowMinutes) {
  if (idle && idle.text) return `Idle ${idle.text}${idle.at ? ` (since ${idle.at})` : ""}`;
  if (windowMinutes === 60) return "Idle · no work in the last hour";
  if (typeof windowMinutes === "number" && windowMinutes > 0) return `Idle · no work in the last ${formatDuration(windowMinutes * 60000)}`;
  return "Idle · no work in this window";
}

/** How long a decision took: seconds -> "waited 12 s"; missing, negative or not a number: "". */
export function waitedText(sec) {
  if (num(sec) === null || sec < 0) return "";
  const s = Math.round(sec);
  if (s < 60) return `waited ${s} s`;
  return `waited ${formatDuration(s * 1000)}`;
}

/** Gives very short segments (30 s in a 60 min window is a few pixels) a minimum drawn width. Only the drawing moves; the hover keeps the real times. */
export function applyMinWidth(boxes, capRight = 100, minPct = MIN_SEG_PCT) {
  const E = 1e-9;
  const n = boxes.length;
  const l = boxes.map((b) => b.left);
  const r = boxes.map((b) => b.left + b.width);
  // Two segments disjoint in the data (touching counts) must be drawn disjoint. Two that overlap in the data do not avoid each other.
  const disjoint = (i, j) => r[i] <= l[j] + E || r[j] <= l[i] + E;
  const inCap = (i) => r[i] <= capRight + E;
  // Of two segments that overlap in the data, the later one is drawn at least a gap (a quarter of the minimum width) after the earlier, so the earlier can be hovered.
  // The gap scales with the minimum width, so keeping it never squeezes the minimum width further.
  // One pass at minimum width minW; results rounded to 0.01.
  function layout(minW, gapRatio = 0.25) {
    const gap = minW * gapRatio;
    const out = boxes.map((b) => ({ left: b.left, width: b.width }));
    const short = boxes.map((b) => b.width < minW);
    // Rightward: widen short segments to the minimum. If it fits between the disjoint segment before and the disjoint segment after (or the cap),
    // widen in place, then leftward; if not, widen rightward and the disjoint segments after give way (keep their right end, down to the minimum width, then shift).
    for (let i = 0; i < n; i++) {
      let lo = Math.min(l[i], 0); // never left of the axis start
      for (let k = 0; k < i; k++) if (disjoint(i, k)) lo = Math.max(lo, out[k].left + out[k].width);
      const b = out[i];
      if (short[i]) {
        let hi = inCap(i) ? capRight : Infinity;
        for (let m = i + 1; m < n; m++) if (disjoint(i, m)) hi = Math.min(hi, l[m]);
        // A short segment that overlaps others in the data widens leftward no earlier than the real start of what it overlaps,
        // nor its own real start when a later segment overlaps it; if its left end then sits within a gap of an earlier overlapping one, it goes back and widens rightward only.
        let floor = lo;
        let overlapsLater = false;
        for (let k = 0; k < n; k++) {
          if (k === i || disjoint(i, k)) continue;
          if (k < i) floor = Math.max(floor, l[k]);
          else overlapsLater = true;
        }
        if (overlapsLater) floor = Math.max(floor, l[i]);
        let left = hi - minW >= lo - E ? Math.max(floor, Math.min(l[i], hi - minW)) : l[i];
        // Closer than a gap: back to the original place, so the earlier overlapping segment shows more than a sliver.
        for (let k = 0; k < i; k++) if (!disjoint(i, k) && Math.abs(out[k].left - left) < gap) left = l[i];
        b.left = Math.max(lo, left);
        b.width = minW;
      } else if (lo > l[i]) {
        b.left = lo;
        b.width = Math.max(minW, r[i] - lo);
      }
      // Still within a gap of an earlier overlapping segment's left end: draw it later than its real start (later only), by one gap.
      // A short segment keeps the minimum width; a pushed long one keeps its right end. The earlier segment always stays hoverable.
      if (gap > 0 && (short[i] || Math.abs(b.left - l[i]) > E)) {
        const end = b.left + b.width;
        for (let pass = 0; pass <= i; pass++) {
          let pushed = false;
          for (let k = 0; k < i; k++) {
            if (!disjoint(i, k) && Math.abs(out[k].left - b.left) < gap - E) {
              b.left = out[k].left + gap;
              pushed = true;
            }
          }
          if (!pushed) break;
        }
        b.width = short[i] ? minW : Math.max(minW, end - b.left);
      }
    }
    // Leftward: stay inside the cap (the "now" line or the axis end) and before the disjoint segments after; narrow long segments first (not below the minimum), then shift left.
    const moved = boxes.map(() => false);
    for (let i = n - 1; i >= 0; i--) {
      if (!inCap(i)) continue;
      const b = out[i];
      const before = b.left;
      let limit = capRight;
      for (let m = i + 1; m < n; m++) if (disjoint(i, m)) limit = Math.min(limit, out[m].left);
      if (b.left + b.width > limit + E) {
        if (!short[i] && limit - b.left >= minW) b.width = limit - b.left;
        else {
          b.width = Math.max(minW, short[i] ? b.width : minW);
          b.left = limit - b.width;
        }
      }
      // Only when a later overlapping segment was pushed left by the cap does the short segment move left by a gap (same width), or it would be covered.
      // With the cap far away nothing moves, so nothing is drawn before its real start.
      if (short[i] && gap > 0) {
        for (let m = i + 1; m < n; m++) {
          if (moved[m] && !disjoint(i, m) && b.left > out[m].left - gap + E && out[m].left - gap >= Math.min(l[i], 0)) b.left = out[m].left - gap;
        }
      }
      if (Math.abs(b.left - before) > E) moved[i] = true;
    }
    return out.map((b) => {
      const left = round2(b.left);
      return { left, width: round2(round2(b.left + b.width) - left) };
    });
  }

  // Does the layout hold: inside the cap and the axis start, and disjoint segments still disjoint.
  function fits(out) {
    for (let i = 0; i < n; i++) {
      if (out[i].left < Math.min(l[i], 0) - E) return false;
      if (inCap(i) && out[i].left + out[i].width > capRight + E) return false;
      for (let j = i + 1; j < n; j++) {
        if (!disjoint(i, j)) continue;
        const [a, c] = r[i] <= l[j] + E ? [out[i], out[j]] : [out[j], out[i]];
        if (a.left + a.width > c.left + E) return false;
      }
    }
    return true;
  }

  // Hoverable: of two segments that overlap in the data, a later one that is short or was moved starts at least a gap after the earlier (within 0.01).
  function visible(out, minW) {
    const gap = minW / 4;
    for (let j = 0; j < n; j++) {
      if (!(boxes[j].width < minW || Math.abs(out[j].left - l[j]) > 0.011)) continue;
      for (let i = 0; i < j; i++) {
        if (!disjoint(i, j) && Math.abs(out[j].left - out[i].left) < gap - 0.011) return false;
      }
    }
    return true;
  }
  const good = (minW) => {
    const out = layout(minW);
    return fits(out) && visible(out, minW) ? out : null;
  };

  const full = layout(minPct);
  if (fits(full) && visible(full, minPct)) return full;
  // Fallback: when the minimum width does not fit (the "now" line too close, too many short segments in a row), shrink it to the largest that fits (bisection); at worst the data's own positions.
  // First only "fits", without the gap: the gap is best effort and never shrinks the minimum width further.
  let lo = 0;
  let hi = minPct;
  for (let it = 0; it < 40; it++) {
    const mid = (lo + hi) / 2;
    if (fits(layout(mid, 0))) lo = mid;
    else hi = mid;
  }
  // Then: does shrinking a little more buy hoverability? Shrink only if it does (to half at most); otherwise keep the largest that fits.
  let vlo = 0;
  let vhi = minPct;
  for (let it = 0; it < 40; it++) {
    const mid = (vlo + vhi) / 2;
    if (good(mid)) vlo = mid;
    else vhi = mid;
  }
  const seen = vlo >= minPct / 2 ? good(vlo) : null;
  if (seen) return seen;
  const plain = layout(lo);
  return fits(plain) ? plain : layout(lo, 0);
}

// ---------- Line pack (--line console.json): Station names and colours come from the data ----------

/** Kernel chores: picking, triage, waiting. With a Line pack they are a group of their own with fixed colours. */
export const CHORE_STATIONS = ["pick", "triage", "wait"];

function hexColor(v) {
  const s = str(v).trim();
  const m = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.exec(s);
  if (!m) return null;
  const h = m[1].length === 3 ? [...m[1]].map((c) => c + c).join("") : m[1];
  return `#${h.toLowerCase()}`;
}

function luminance(hex) {
  const c = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}

/** Black or white text on a block, whichever contrasts more (>= 4.5:1 on any colour). */
export function inkFor(hex) {
  const l = luminance(hex);
  return (l + 0.05) / (0 + 0.05) >= (1.05) / (l + 0.05) ? "#000000" : "#ffffff";
}

/**
 * Line pack -> view model. No line, not an object, or no usable Station: null (the page is as without --line).
 * Station fields: id, label (else the built-in name, else the id), color (#rgb / #rrggbb, anything else is grey), state (blocked = greyed), why.
 * running: an Agent is at this Station (seats[].current.station).
 */
export function buildLine(raw, rawSeats = []) {
  if (!isObj(raw) || !Array.isArray(raw.stations)) return null;
  const running = new Set(list(rawSeats).filter((s) => isObj(s) && s.state === "busy" && isObj(s.current)).map((s) => str(s.current.station)));
  const seen = new Set();
  const stations = [];
  for (const s of raw.stations.filter(isObj)) {
    const id = str(s.id ?? s.station).trim();
    if (!id || seen.has(id) || CHORE_STATIONS.includes(id)) continue;
    seen.add(id);
    const color = hexColor(s.color);
    const state = str(s.state);
    stations.push({
      id,
      label: str(s.label ?? s.name).trim() || stationLabel(id),
      color,
      ink: color ? inkFor(color) : null,
      state,
      blocked: state === "blocked",
      why: str(s.why),
      running: running.has(id),
    });
  }
  if (!stations.length) return null;
  const byId = new Map(stations.map((s) => [s.id, s]));
  const paintOf = (station) => {
    const id = str(station);
    if (CHORE_STATIONS.includes(id)) return { cls: `st-${id}`, style: "", label: STATION_LABELS[id], known: true };
    const s = byId.get(id);
    if (!s) return { cls: "st-unknown", style: "", label: stationLabel(id), known: false };
    if (!s.color) return { cls: "st-unknown", style: "", label: s.label, known: true };
    return { cls: "st-line", style: `background-color:${s.color};--on-station:${s.ink}`, label: s.label, known: true };
  };
  return {
    name: str(raw.name),
    lineKey: lineKey("", raw.line),
    lineLabel: lineLabel(lineKey("", raw.line)),
    stations: stations.map((s) => ({ ...s, paint: paintOf(s.id) })),
    chores: CHORE_STATIONS.map((id) => ({ id, label: STATION_LABELS[id], paint: paintOf(id) })),
    paintOf,
  };
}

function buildSegments(rawSegs, win, now, paintOf = null) {
  const segs = cleanSegments(rawSegs, win, now);
  const runs = [];
  const runIndex = new Map();
  const boxes = applyMinWidth(
    segs.map((s) => {
      const left = round2(toPct(s.startMs, win));
      return { left, width: round2(toPct(s.endMs, win) - left) };
    }),
    nowPct(now, win) ?? 100,
  );
  const items = segs.map((s, i) => {
    const { left, width } = boxes[i];
    if (!runIndex.has(s.run)) {
      runIndex.set(s.run, runs.length);
      runs.push({ run: s.run, item: s.item, title: s.title, startMs: s.startMs, endMs: s.endMs });
    }
    const r = runs[runIndex.get(s.run)];
    r.startMs = Math.min(r.startMs, s.startMs);
    r.endMs = Math.max(r.endMs, s.endMs);
    return {
      run: s.run,
      runTone: runIndex.get(s.run) % 2 ? "b" : "a",
      item: s.item,
      title: s.title,
      station: s.station,
      paint: paintOf ? paintOf(s.station) : null,
      stationLabel: paintOf ? paintOf(s.station).label : stationLabel(s.station),
      known: paintOf ? paintOf(s.station).known : isKnownStation(s.station),
      category: s.category,
      lineKey: lineKey(s.category, s.line),
      lineLabel: lineLabel(lineKey(s.category, s.line)),
      agency: s.agency,
      live: s.live,
      parts: s.raw,
      // Stable id: Run + Station + the real start in the data (not the clipped one).
      segId: `${s.run}|${s.station}|${s.realStart}`,
      left,
      width,
      showText: width >= MIN_LABEL_PCT,
      showMark: width >= MIN_MARK_PCT,
      showLong: width >= LONG_LABEL_PCT,
      thin: width < THIN_PCT,
      timeText: `${formatClockMs(s.startMs, win)}–${formatClockMs(s.endMs, win)} (${formatDuration(s.endMs - s.startMs)})`,
      clippedStart: s.clippedStart,
      clippedEnd: s.clippedEnd,
    };
  });
  // The band is the bounding box of the Run's drawn boxes. Those are already laid out disjoint,
  // so the bands of two Runs disjoint in time do not overlap, and no box leaves its band.
  const runSpans = runs.map((r) => {
    let lo = Infinity;
    let hi = -Infinity;
    items.forEach((it) => {
      if (it.run !== r.run) return;
      lo = Math.min(lo, it.left);
      hi = Math.max(hi, round2(it.left + it.width));
    });
    return { run: r.run, left: lo, width: round2(hi - lo), tone: runIndex.get(r.run) % 2 ? "b" : "a" };
  });
  return { items, runSpans };
}

function formatClockMs(ms, win) {
  return clockOf(ms + offsetMs(win.startIso));
}

function modelsOf(raw) {
  return isObj(raw) ? Object.entries(raw).filter(([, v]) => typeof v === "string" && v) : [];
}

export function buildCurrent(raw, seat, paintOf = null) {
  if (!isObj(raw)) return null;
  const station = str(raw.station);
  const role = labelOf(STATION_ROLE, station, "");
  const fallback = role && isObj(seat.models) ? str(labelOf(seat.models, role, "")) : "";
  return {
    item: num(raw.item ?? raw.order ?? raw.id),
    title: str(raw.title),
    station,
    stationLabel: station ? (paintOf ? paintOf(station).label : stationLabel(station)) : "",
    model: str(raw.model) || fallback,
    lastLine: str(raw.last_line),
  };
}

/** A seat's filter attributes: one string array per group. */
export function seatFacets(seat) {
  const segs = list(seat?.segments).filter(isObj);
  const uniq = (a) => [...new Set(a.filter((x) => x !== ""))];
  return {
    harness: uniq([str(seat?.harness)]),
    model: uniq(modelsOf(seat?.models).map(([, v]) => v)),
    machine: uniq([str(seat?.machine)]),
    agency: uniq([str(seat?.agency), ...segs.map((s) => str(s.agency))]),
    category: uniq(segs.map((s) => lineKey(s.category, s.line))),
  };
}

export function facetLabel(group, value) {
  if (group === "harness") return harnessLabel(value);
  if (group === "category") return lineLabel(value);
  return value;
}

/** Filters computed from the data: only values that occur, no hard-coded names. */
export function deriveFilters(seats, extraAgencies = []) {
  const groups = FILTER_GROUPS.map((g) => ({ ...g, options: new Map() }));
  for (const seat of list(seats)) {
    const f = seatFacets(seat);
    for (const g of groups) for (const v of f[g.key]) g.options.set(v, (g.options.get(v) ?? 0) + 1);
  }
  // An Agency with deliverables or a listing but no row in the window can still be picked (count 0).
  const ag = groups.find((g) => g.key === "agency");
  if (ag) for (const a of list(extraAgencies)) if (str(a) && !ag.options.has(str(a))) ag.options.set(str(a), 0);
  return groups
    .map((g) => ({
      key: g.key,
      label: g.label,
      options: [...g.options.entries()]
        .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
        .map(([value, count]) => ({ value, label: facetLabel(g.key, value), count })),
    }))
    .filter((g) => g.options.length > 0);
}

/** OR within a group, AND across groups; nothing selected = everything. */
export function matchesSelection(seat, selection) {
  const f = seatFacets(seat);
  for (const [group, wanted] of Object.entries(isObj(selection) ? selection : {})) {
    const w = list(wanted);
    if (!w.length) continue;
    const have = f[group] ?? [];
    if (!w.some((v) => have.includes(v))) return false;
  }
  return true;
}

export function filterSeats(seats, selection) {
  return list(seats).filter((s) => matchesSelection(s, selection));
}

export function toggleSelection(selection, group, value) {
  const cur = list(selection?.[group]);
  const next = cur.includes(value) ? cur.filter((v) => v !== value) : [...cur, value];
  const out = { ...(isObj(selection) ? selection : {}), [group]: next };
  if (!next.length) delete out[group];
  return out;
}

export const clearSelection = () => ({});

/** After a refresh, drops selected options that no longer exist. */
export function pruneSelection(selection, filters) {
  const out = {};
  for (const g of filters) {
    const keep = list(selection?.[g.key]).filter((v) => g.options.some((o) => o.value === v));
    if (keep.length) out[g.key] = keep;
  }
  return out;
}

function compareId(a, b) {
  const an = typeof a === "number";
  const bn = typeof b === "number";
  if (an && bn) return a - b;
  if (an !== bn) return an ? -1 : 1;
  return str(a) < str(b) ? -1 : str(a) > str(b) ? 1 : 0;
}

export function buildSeat(raw, ctx) {
  const { win, now, releases } = ctx;
  const id = isObj(raw) ? raw.id : null;
  const busy = raw.state === "busy";
  const { items, runSpans } = win ? buildSegments(raw.segments, win, now, ctx.paintOf ?? null) :{ items: [], runSpans: [] };
  const marks = releases
    .filter((r) => r.seat !== null && String(r.seat) === String(id) && r.ms !== null && win && r.ms >= win.start && r.ms <= win.end)
    .map((r) => ({ version: r.version, left: round2(toPct(r.ms, win)), at: r.at }));
  const idle = busy ? null : idleFor(raw.segments, now);
  return {
    id,
    name: seatLabel(id, raw.harness),
    harness: str(raw.harness),
    harnessLabel: raw.harness ? harnessLabel(raw.harness) : "",
    machine: str(raw.machine),
    agency: str(raw.agency),
    models: modelsOf(raw.models).map(([role, model]) => ({ role, model })),
    busy,
    state: str(raw.state),
    stateLabel: labelOf(SEAT_STATE_LABELS, raw.state || "idle"),
    current: busy ? buildCurrent(raw.current, raw, ctx.paintOf ?? null) : null,
    idle: idle ? { text: idle.text, at: formatClockMs(idle.since, win ?? { startIso: "" }) } : null,
    idleLine: busy ? "" : idleSentence(idle ? { text: idle.text, at: formatClockMs(idle.since, win ?? { startIso: "" }) } : null, win?.minutes ?? null),
    hasSegments: list(raw.segments).length > 0,
    segments: items,
    runSpans,
    marks,
    now: win ? nowPct(now, win) : null,
  };
}

// ---------- Top bar ----------

/** Short token counts: 1234 -> "1,234", 1200000 -> "1.2M", 12000 -> "12K". */
export function tokenText(v) {
  const x = Math.round(v);
  const short = (n, unit) => `${String(Math.round(n * 10) / 10)}${unit}`;
  if (x >= 1e9) return short(x / 1e9, "B");
  if (x >= 1e6) return short(x / 1e6, "M");
  if (x >= 1e4) return short(x / 1e3, "K");
  return x.toLocaleString("en-US");
}

/** `now` is the moment of viewing. A reading whose reset has passed since is old: it says nothing about the plan now, so it has no level. */
export function buildCapacities(raw, now) {
  return list(raw)
    .filter(isObj)
    .map((c) => {
      const reset = toMs(c.resets_at);
      const old = reset !== null && num(now) !== null && reset <= now;
      // Tokens used today / limit: these two numbers only, no percentage
      const used = num(c.tokens_today);
      const cap = num(c.tokens_limit);
      if (used !== null && cap !== null && cap > 0 && used >= 0) {
        return {
          harness: str(c.harness),
          harnessLabel: c.harness ? harnessLabel(c.harness) : "Plan",
          percent: null,
          tokens: { used, limit: cap, usedText: tokenText(used), limitText: tokenText(cap) },
          old,
          level: old ? "old" : used >= cap ? "critical" : "normal",
          windowDays: null,
          resetsAt: formatDateTime(c.resets_at),
          resetsIn: remainingUntil(c.resets_at, now),
        };
      }
      const p = num(c.percent ?? c.used_percent);
      if (p === null) return null;
      const percent = Math.min(100, Math.max(0, Math.round(p)));
      return {
        harness: str(c.harness),
        harnessLabel: c.harness ? harnessLabel(c.harness) : "Plan",
        percent,
        old,
        level: old ? "old" : percent >= 90 ? "critical" : percent >= 70 ? "high" : "normal",
        windowDays: num(c.window_days),
        resetsAt: formatDateTime(c.resets_at),
        resetsIn: remainingUntil(c.resets_at, now),
      };
    })
    .filter(Boolean);
}

export function buildPaused(raw) {
  return list(raw)
    .filter((p) => typeof p === "string" && p)
    .map((p) => ({ key: p, label: labelOf(PAUSED_LABELS, p, harnessLabel(p)) }));
}

// ---------- Decisions / feed / versions ----------

export function buildDecisions(raw, now, limit = DECISION_LIMIT) {
  const all = list(raw)
    .filter(isObj)
    .map((d) => {
      const kind = str(d.kind);
      return {
        kind,
        known: Object.hasOwn(DECISION_LABELS, kind),
        kindLabel: labelOf(DECISION_LABELS, kind),
        subject: str(d.subject),
        reason: str(d.reason),
        by: str(d.by),
        waited: waitedText(d.waited_seconds),
        ts: toMs(d.at),
        at: formatClock(d.at),
        ago: elapsedSince(d.at, now),
      };
    });
  const rank = (k) => (k === "thinking" ? 0 : 1);
  all.sort((a, b) => rank(a.kind) - rank(b.kind) || (b.ts ?? -Infinity) - (a.ts ?? -Infinity));
  // "Thinking" comes first, but only the newest few, so old ones do not crowd out settled decisions.
  const thinking = all.filter((d) => d.kind === "thinking");
  const rest = all.filter((d) => d.kind !== "thinking");
  const items = [...thinking.slice(0, THINKING_LIMIT), ...rest].slice(0, limit);
  return { total: all.length, thinking: thinking.length, items };
}

export function buildFeed(raw, limit = FEED_LIMIT, names = new Map()) {
  const items = list(raw)
    .filter(isObj)
    .map((e) => ({
      kind: str(e.kind),
      kindLabel: labelOf(FEED_LABELS, e.kind),
      seat: e.seat === null || e.seat === undefined ? null : e.seat,
      seatLabel: e.seat === null || e.seat === undefined ? "" : (names.get(str(e.seat)) ?? seatLabel(e.seat)),
      text: str(e.text),
      ts: toMs(e.at),
      at: formatClock(e.at),
    }))
    .sort((a, b) => (b.ts ?? -Infinity) - (a.ts ?? -Infinity));
  return { count: items.length, items: items.slice(0, limit) };
}

export function buildReleases(raw, limit = RELEASE_LIMIT) {
  const items = list(raw)
    .filter(isObj)
    .map((r) => ({
      version: num(r.version) ?? str(r.version),
      summary: str(r.summary),
      item: num(r.item),
      run: str(r.run),
      seat: r.seat === null || r.seat === undefined ? null : r.seat,
      ms: toMs(r.at),
      at: formatClock(r.at),
      date: formatDateTime(r.at),
    }))
    .sort((a, b) => (b.ms ?? -Infinity) - (a.ms ?? -Infinity));
  return { count: items.length, all: items, items: items.slice(0, limit) };
}

// ---------- Recent deliverables ----------

export const DELIVERABLE_LIMIT = 30;
export const agencyLabel = (a) => (str(a).toLowerCase() === "sia" ? "SIA" : str(a));

/** Only http(s) is a link; anything else (javascript: and so on) is not. */
export const safeLink = (v) => (/^https?:\/\/\S+$/i.test(str(v)) ? str(v) : "");

/** Midnight of the day generated_at falls on (in its own time zone; local when it names none). */
export function dayStartMs(iso) {
  const s = str(iso);
  const m = s.match(/^(\d{4}-\d{2}-\d{2})T.*?([+-]\d{2}:\d{2}|Z)?$/);
  if (!m) return null;
  return toMs(`${m[1]}T00:00:00${m[2] ?? ""}`);
}

/** Versions in `releases` that `deliverables` does not list (an older export has no `deliverables`), in the shape of deliverables. */
function versionsOnlyInReleases(raw, releases) {
  const listed = new Set(raw.filter((d) => d.kind === "version").map((d) => d.number));
  return list(releases)
    .filter((r) => isObj(r) && num(r.version) !== null && !listed.has(r.version))
    .map((r) => ({ at: r.at, agency: "sia", kind: "version", number: r.version, summary: r.summary, run: r.run, seat: r.seat }));
}

export function buildDeliverables(rawList, { selection = {}, now = null, nowIso = "", agencies = [], releases = [], limit = DELIVERABLE_LIMIT, names = new Map() } = {}) {
  const raw = list(rawList).filter(isObj);
  const describe = (r) => {
    const kind = str(r.kind);
    const number = num(r.number);
    const agency = str(r.agency);
    const text = kind === "version" ? `Installed v${number ?? "?"}` : kind === "pr" ? `Merged PR${number === null ? "" : ` #${number}`}` : kind === "merge" ? "Merged" : kind || "Deliverable";
    return {
      ms: toMs(r.at),
      at: formatDateTime(r.at),
      agency,
      agencyLabel: agencyLabel(agency),
      kind,
      number,
      text,
      summary: str(r.summary),
      run: str(r.run),
      seat: r.seat === null || r.seat === undefined || r.seat === "" ? null : r.seat,
      seatLabel: r.seat === null || r.seat === undefined || r.seat === "" ? "" : (names.get(str(r.seat)) ?? seatLabel(r.seat)),
      link: safeLink(r.link),
    };
  };
  const delivered = raw.map(describe);
  const all = [...delivered, ...versionsOnlyInReleases(raw, releases).map(describe)].sort((a, b) => (b.ms ?? -Infinity) - (a.ms ?? -Infinity));
  const wanted = list(selection?.agency);
  const shown = wanted.length ? all.filter((d) => wanted.includes(d.agency)) : all;
  // Deliverables per Agency today, whatever the filters; today = the day of generated_at.
  const day0 = dayStartMs(nowIso) ?? (now === null ? null : new Date(now).setHours(0, 0, 0, 0));
  const today = new Map();
  for (const a of list(agencies)) if (str(a)) today.set(str(a), 0);
  for (const d of delivered) {
    if (!d.agency) continue;
    if (!today.has(d.agency)) today.set(d.agency, 0);
    if (day0 !== null && d.ms !== null && d.ms >= day0 && (now === null || d.ms <= now + 60000)) today.set(d.agency, today.get(d.agency) + 1);
  }
  const order = [...today.keys()].sort((a, b) => (a.toLowerCase() === "sia" ? -1 : b.toLowerCase() === "sia" ? 1 : a < b ? -1 : a > b ? 1 : 0));
  return {
    count: shown.length,
    total: all.length,
    items: shown.slice(0, limit),
    filter: wanted.map((a) => agencyLabel(a)),
    today: order.map((a) => ({ agency: a, label: agencyLabel(a), count: today.get(a) })),
  };
}

// ---------- Validation and fallback ----------

/** Validates exported data: only what the page cannot do without (window and seats); other missing fields just show an empty state. */
export function validateData(raw) {
  const errors = [];
  const warnings = [];
  if (!isObj(raw)) return { ok: false, errors: ["the top level is not an object"], warnings };
  const win = parseWindow(raw.window);
  if (!win) errors.push("window is missing or its start/end is invalid");
  const now = toMs(raw.generated_at) ?? (win ? win.end : null);
  if (!Array.isArray(raw.seats)) errors.push("seats is missing or not a list");
  else
    raw.seats.forEach((s, i) => {
      if (!isObj(s) || (typeof s.id !== "number" && typeof s.id !== "string")) errors.push(`seats[${i}] is not an object or has no id`);
      else
        list(s.segments).forEach((g, j) => {
          const at = `seats[${i}].segments[${j}]`;
          if (!isObj(g)) return void warnings.push(`${at} is not an object, dropped`);
          const st = toMs(g.start);
          if (noEnd(g)) {
            if (g.live !== true) warnings.push(`${at} has no end and is not live, dropped`);
            else if (st === null) warnings.push(`${at} is live but its start cannot be read, dropped`);
            else if (now !== null && st >= now) warnings.push(`${at} is live but its start is not before generated_at, dropped`);
            return;
          }
          const en = toMs(g.end);
          if (st === null || en === null) warnings.push(`${at}: start or end cannot be read, dropped`);
          else if (en <= st) warnings.push(`${at}: end is not after start, dropped`);
        });
    });
  // warnings are always returned: such segments are dropped without failing the whole data.
  return { ok: errors.length === 0, errors, warnings };
}

/**
 * Which data to use, and what is known of the factory behind it. `last` is the last live data that was valid, null when there never was any.
 * liveError is "HTTP 404" when the server answered but has no such file, and any text that is not an HTTP status when nothing answered.
 *
 * `kind` is the data on the pages: "live" (the factory's own), "sample" or "none".
 * `contact` is what the page can say about the factory. These are different facts, and no view may take one for another:
 *   "live"    its data is read now
 *   "lost"    it was read before and cannot be read now; the pages keep what was read last
 *   "unread"  something is there, but it was never readable
 *   "absent"  there is no data file: no factory has been connected yet
 * `serverDown`: nothing answered, so the server is gone, not only the file.
 */
export function resolveSource({ live, liveError, liveParseError, sample, last = null }) {
  let reason;
  if (liveError) reason = `cannot read data/live.json: ${liveError}`;
  else if (liveParseError) reason = `data/live.json is not valid JSON (${liveParseError})`;
  else {
    const v = validateData(live);
    if (v.ok) return { data: live, source: { kind: "live", contact: "live", serverDown: false, reason: "", warnings: v.warnings } };
    reason = `data/live.json is malformed: ${v.errors.slice(0, 3).join("; ")}`;
  }
  const serverDown = Boolean(liveError) && !/^HTTP \d+$/.test(liveError);
  if (last !== null) return { data: last, source: { kind: "live", contact: "lost", serverDown, reason, warnings: validateData(last).warnings } };
  const contact = liveError === "HTTP 404" ? "absent" : "unread";
  // The sample is unusable too: empty state, with the reason.
  if (sample === null || sample === undefined) {
    return { data: null, source: { kind: "none", contact, serverDown, reason: `${reason}; the sample data/sample.json cannot be read or used either`, warnings: [] } };
  }
  return { data: sample, source: { kind: "sample", contact, serverDown, reason, warnings: validateData(sample).warnings } };
}

/**
 * What is known of SIA's own records: "read"; "none" (a new home, nothing was ever written); "unreadable".
 * Data from an exporter that does not write `records` yet says it only in its warnings.
 */
function recordsOf(d) {
  if (["read", "none", "unreadable"].includes(d.records)) return d.records;
  return list(d.warnings).some((w) => /^Cannot read events\.jsonl/.test(str(w))) ? "unreadable" : "read";
}

const SETTINGS_WARNING = /^(Cannot read )?config\.json/;
/** What an exporter warning is about: the pages it makes misleading (null = every page), and what is missing there. */
const EXPORT_AREAS = [
  { about: /^There is no events\.jsonl/, pages: ["factory", "runs", "results"], text: "SIA has written no records in this home yet, so there is nothing to show here. They start with the first project you connect." },
  { about: /^(Cannot read )?events\.jsonl/, pages: null, text: "Some of SIA's records could not be read, so Runs, Seats and results may be missing or wrong." },
  { about: SETTINGS_WARNING, pages: ["home", "factory"], text: "SIA's settings are missing or cannot be read, so its Seats and projects are unknown." },
  { about: /^(Cannot read )?inbox\.json/, pages: ["results"], text: "SIA's inbox is missing or cannot be read in full, so Decisions may leave some out." },
  { about: /^(Cannot read )?plan\.json/, pages: ["factory"], text: "SIA's plan readings are missing or cannot be read, so the plan usage is unknown." },
  { about: /^(pipeline |(Cannot read )?Line package )/, pages: ["lines"], text: "A Line's own file has a problem, so its Stations or its name may be missing." },
];
const UNKNOWN_AREA = { pages: null, text: "The export of SIA's records reported a problem, and this page cannot tell what it affects." };

/**
 * The problems found in the data, in plain words: { pages, text, raw }. `checked` is what validateData dropped (timeline blocks only),
 * `exported` is the exporter's own `warnings`. `raw` is the original text, for whoever has to fix it.
 */
export function dataNotices(checked, exported) {
  const notices = [];
  const dropped = list(checked).map(str);
  if (dropped.length) notices.push({ pages: ["factory"], text: `${dropped.length === 1 ? "1 block of work is" : `${dropped.length} blocks of work are`} missing from the timeline, because the times in the data make no sense.`, raw: dropped });
  const areas = new Map();
  for (const w of list(exported).filter((x) => typeof x === "string" && x !== "")) {
    const area = EXPORT_AREAS.find((a) => a.about.test(w)) ?? UNKNOWN_AREA;
    areas.set(area, [...(areas.get(area) ?? []), w]);
  }
  for (const [{ pages, text }, raw] of areas) notices.push({ pages, text, raw });
  return notices;
}

// ---------- How old the data is ----------

export const AGE_SHOW_MS = 30 * 1000;
export const AGE_WARN_MS = 5 * 60 * 1000;

/** How far generated_at is from the moment of viewing (clock, ms): over 30 s is old, over 5 min is stale; otherwise, or unknown, null. */
export function dataAge(generatedAt, clock) {
  const at = toMs(generatedAt);
  if (at === null || num(clock) === null) return null;
  const ms = clock - at;
  if (ms <= AGE_SHOW_MS) return null;
  return { level: ms > AGE_WARN_MS ? "stale" : "old", text: formatSpan(ms), asOf: formatDateTime(generatedAt) };
}

// ---------- Run detail ----------

/** Run states the exporter writes; any other value is shown as it is. */
export const RUN_STATE_LABELS = { running: "Running", waiting: STATION_LABELS.wait, succeeded: "Succeeded", failed: "Failed", stopped: "Stopped", abandoned: "Abandoned", ended: "Ended" };

/** Durations to the second: under a minute "N s", otherwise as formatDuration. */
export function formatSpan(ms) {
  if (num(ms) === null || ms < 0) return null;
  return ms < 60000 ? `${Math.round(ms / 1000)} s` : formatDuration(ms);
}

/** Only http(s) is a link; anything else (javascript: too) is plain text. */
export const safeUrl = (v) => (typeof v === "string" && /^https?:\/\/\S+$/i.test(v.trim()) ? v.trim() : "");

/** How a delivery link reads: a PR address is "PR #N", a number or v-prefixed value is a version, the rest as it is. */
export function linkInfo(v) {
  if (typeof v === "number" && Number.isFinite(v)) return { text: `v${v}`, url: "" };
  const s = str(v).trim();
  if (!s) return null;
  const url = safeUrl(s);
  if (url) {
    const pr = /\/pull\/(\d+)/.exec(url);
    return { text: pr ? `PR #${pr[1]}` : url, url };
  }
  return { text: /^\d+$/.test(s) ? `v${s}` : s, url: "" };
}

/** Run id a-0315 -> "Run 315"; any other form is "Run <id>". */
export function runOrdinal(id) {
  const m = /^a-0*(\d+)$/.exec(str(id));
  return `Run ${m ? m[1] : str(id)}`;
}

/** A click on a segment: the selected Run closes (null), a segment with no Run id changes nothing, otherwise select it. */
export function pickRun(current, clicked) {
  const id = str(clicked);
  if (id === "") return current ?? null;
  return current === id ? null : id;
}

/** The selected Run -> detail view model. None selected: null; not in runs: {missing: true}. */
export function buildRunDetail(rawRuns, runId, now, win = null, names = new Map(), paintOf = null) {
  if (runId === null || runId === undefined || runId === "") return null;
  const id = str(runId);
  const raw = Array.isArray(rawRuns) ? rawRuns.find((r) => isObj(r) && str(r.id) === id) : null;
  return raw ? describeRun(raw, now, names, paintOf) : { id, ordinal: runOrdinal(id), missing: true };
}

/** One entry of `runs` -> what the page says about that Run: the Runs list, the Run page and the side panel all use it. */
function describeRun(raw, now, names, paintOf) {
  const id = str(raw.id);
  const visits = list(raw.stations).filter(isObj);
  const days = new Set([raw.started, raw.ended, ...visits.map((s) => s.start)].filter(Boolean).map((iso) => str(iso).slice(0, 10)));
  // A Run that went on for days: an hour alone would not say which one
  const clock = days.size > 1 ? formatDateTime : formatClock;
  const rows = visits
    .map((s) => {
      const st = toMs(s.start);
      const en = noEnd(s) ? num(now) : toMs(s.end);
      const ms = st !== null && en !== null && en >= st ? en - st : null;
      const paint = paintOf ? paintOf(s.station) : null;
      return { station: str(s.station), paint, label: paint ? paint.label : stationLabel(s.station), known: paint ? paint.known : isKnownStation(s.station), ms, open: noEnd(s), startText: clock(s.start), endText: noEnd(s) ? "" : clock(s.end) };
    });
  const total = rows.reduce((a, r) => a + (r.ms ?? 0), 0);
  const stations = rows.map((r) => ({
    ...r,
    durationText: r.ms === null ? "duration unknown" : formatSpan(r.ms),
    pct: total > 0 ? round2(((r.ms ?? 0) / total) * 100) : round2(100 / rows.length),
  }));
  const s0 = toMs(raw.started);
  const e0 = toMs(raw.ended);
  const spanEnd = e0 ?? num(now);
  const state = str(raw.state);
  const ref = str(raw.ref).trim();
  const seat = raw.seat === null || raw.seat === undefined || raw.seat === "" ? "" : (names.get(str(raw.seat)) ?? seatLabel(raw.seat));
  return {
    id,
    ordinal: runOrdinal(id),
    missing: false,
    item: num(raw.item),
    title: str(raw.title),
    ref: { text: ref, url: safeUrl(ref) },
    agency: str(raw.agency),
    seat,
    line: lineLabel(lineKey(raw.category, raw.line)),
    picking: lineKey(raw.category, raw.line) === "picking" || (rows.length > 0 && rows.every((r) => r.station === "pick")),
    state,
    stateLabel: labelOf(RUN_STATE_LABELS, state, state || "State unknown"),
    stateKnown: Object.hasOwn(RUN_STATE_LABELS, state),
    startMs: s0,
    startedAt: formatDateTime(raw.started),
    startText: clock(raw.started),
    endText: e0 === null ? "" : clock(raw.ended),
    endedAt: formatDateTime(raw.ended),
    totalText: s0 !== null && spanEnd !== null && spanEnd >= s0 ? formatSpan(spanEnd - s0) : null,
    stations,
    result: str(raw.result),
    link: linkInfo(raw.link),
  };
}

// ---------- Entry point ----------

export const PIPE_STATUS_LABELS = { done: "Done", doing: "In progress", blocked: "Blocked", todo: "Not started" };
export const PIPE_WHO_LABELS = { repo: "Repo", server: "Server", owner: "Owner" };
export const FLOW_STATUS_LABELS = { ready: "Open", not_ready: "Not open" };

const stageOrder = (a, b) => {
  const an = /^\d+$/.test(a.id);
  const bn = /^\d+$/.test(b.id);
  if (an && bn) return Number(a.id) - Number(b.id) || a.index - b.index;
  if (an !== bn) return an ? -1 : 1;
  return a.index - b.index; // non-numeric ids keep file order
};

/** One Agency's pipeline -> view model. raw is what the exporter put under pipelines[name]; bad data gives { error }. */
export function buildPipeline(name, raw) {
  const base = { name: str(name), agencyLabel: agencyLabel(name), lineLabel: lineLabel(lineKey("", isObj(raw) ? raw.line : "")) };
  if (!isObj(raw)) return { ...base, error: "malformed" };
  if (raw.error !== undefined) return { ...base, error: str(raw.error) || "cannot be read" };
  if (!Array.isArray(raw.stages)) return { ...base, error: "no stages list" };
  const stages = raw.stages
    .filter(isObj)
    .map((s, index) => {
      const status = str(s.status);
      const known = Object.hasOwn(PIPE_STATUS_LABELS, status);
      const whoRaw = Array.isArray(s.who) ? s.who : s.who ? [s.who] : [];
      return {
        index,
        id: str(s.id) || String(index),
        name: str(s.name) || `Stage ${str(s.id) || index}`,
        status: known ? status : "unknown",
        statusLabel: known ? PIPE_STATUS_LABELS[status] : status || "State unknown",
        who: whoRaw.map(str).filter(Boolean).map((w) => ({ key: w, label: labelOf(PIPE_WHO_LABELS, w) })),
        blockedBy: str(s.blocked_by),
        doneWhen: str(s.done_when),
        evidence: str(s.evidence),
      };
    })
    .sort(stageOrder);
  const count = (k) => stages.filter((s) => s.status === k).length;
  const current = stages.find((s) => s.status === "doing") ?? stages.find((s) => s.status === "blocked") ?? stages.find((s) => s.status !== "done") ?? null;
  const flow = list(raw.flow)
    .filter(isObj)
    .map((f, i) => {
      const status = str(f.status);
      const known = Object.hasOwn(FLOW_STATUS_LABELS, status);
      return {
        id: str(f.id) || String(i),
        name: str(f.name) || str(f.id) || `Step ${i + 1}`,
        ready: status === "ready",
        status: known ? status : "unknown",
        statusLabel: known ? FLOW_STATUS_LABELS[status] : status || "State unknown",
        needsStage: str(f.needs_stage),
        backTo: str(f.back_to),
        who: str(f.who),
      };
    });
  const needs = list(raw.owner_needs)
    .filter(isObj)
    .map((o) => ({ item: str(o.item), why: str(o.why), stage: str(o.stage), done: str(o.status) === "done", statusText: str(o.status) }));
  return {
    ...base,
    error: null,
    title: str(raw.title) || str(name),
    updated: str(raw.updated),
    stages,
    flow,
    needs,
    summary: {
      total: stages.length,
      done: count("done"),
      doing: count("doing"),
      blocked: count("blocked"),
      todo: count("todo"),
      current: current ? { id: current.id, name: current.name, status: current.status, statusLabel: current.statusLabel } : null,
    },
    needsOpen: needs.filter((o) => !o.done).length,
  };
}

/**
 * Every Agency's pipeline. No pipelines (missing, not an object, empty): null, and the page draws no such block.
 * With selection.agency set, only the named ones are kept.
 */
export function buildPipelines(raw, selection) {
  if (!isObj(raw)) return null;
  const names = Object.keys(raw);
  if (!names.length) return null;
  const wanted = list(selection?.agency);
  const shown = wanted.length ? names.filter((n) => wanted.includes(n)) : names;
  return { total: names.length, filter: wanted.map(agencyLabel), items: shown.map((n) => buildPipeline(n, raw[n])) };
}

/** Who is working over every Seat, whatever the filters, and how long ago the last work ended (null: nothing recorded). */
function buildWork(seats, rawSeats, now) {
  const last = idleFor(rawSeats.flatMap((s) => list(s.segments)), now);
  return {
    total: seats.length,
    waiting: seats.filter((s) => s.state === "waiting").length,
    busy: seats.filter((s) => s.busy).map((s) => ({ seat: s.name, item: s.current?.item ?? null, title: s.current?.title ?? "", stationLabel: s.current?.stationLabel ?? "" })),
    idleText: last?.text ?? null,
  };
}

export function buildConsole(data, opts = {}) {
  const d = isObj(data) ? data : {};
  const win = parseWindow(d.window);
  const now = toMs(d.generated_at) ?? (win ? win.end : Date.now());
  const releases = buildReleases(d.releases);
  const rawSeats = list(d.seats).filter(isObj);
  const pipeNames = isObj(d.pipelines) ? Object.keys(d.pipelines) : [];
  const deliverAgencies = [...list(d.agencies), ...pipeNames, ...list(d.deliverables).filter(isObj).map((x) => x.agency)];
  const filters = deriveFilters(rawSeats, deliverAgencies);
  const selection = pruneSelection(opts.selection, filters);
  const names = new Map(rawSeats.map((s) => [str(s.id), seatLabel(s.id, s.harness)]));
  const line = buildLine(d.line, rawSeats);
  const paintOf = line ? line.paintOf : null;
  const ctx = { win, now, releases: releases.all, paintOf };
  const seats = rawSeats
    .slice()
    .sort((a, b) => compareId(a.id, b.id))
    .map((s) => ({ seat: s, vm: buildSeat(s, ctx) }));
  const shown = seats.filter(({ seat }) => matchesSelection(seat, selection)).map((x) => x.vm);
  const ver = isObj(d.version) ? d.version : {};
  // Top-level runs is the list of Runs seen in the window; totals are in run_stats. Older data has runs as {total, active}, still read.
  const runs = isObj(d.run_stats) ? d.run_stats : isObj(d.runs) ? d.runs : {};
  const source = opts.source ?? { kind: "live", contact: "live", reason: "" };
  const records = recordsOf(d);
  // The moment of viewing: a plan that was reset after the data was written makes its reading old. The sample stays at its own time.
  const viewed = source.kind === "live" ? Math.max(now, num(opts.clock) ?? now) : now;
  // The Runs that ended before the window come after the ones in it; a Run in both is taken from the window
  const inWindow = list(d.runs).filter((r) => isObj(r) && str(r.id) !== "");
  const listed = new Set(inWindow.map((r) => str(r.id)));
  const olderRuns = list(d.older_runs).filter((r) => isObj(r) && str(r.id) !== "" && !listed.has(str(r.id)));
  const selectedRun = opts.runId === undefined || opts.runId === null || opts.runId === "" ? null : String(opts.runId);
  return {
    selectedRun,
    detail: buildRunDetail(d.runs, selectedRun, now, win, names, paintOf),
    runs: [...inWindow, ...olderRuns].map((r) => describeRun(r, now, names, paintOf)),
    // Older exporters wrote the Runs of the window only
    listsOlderRuns: Array.isArray(d.older_runs),
    work: buildWork(seats.map((x) => x.vm), rawSeats, now),
    projects: list(d.agencies).map(str).filter((a) => a !== "" && a.toLowerCase() !== "sia"),
    line,
    source,
    records,
    // Without the settings the data has no Seat; that is not a factory without Seats.
    seatsKnown: !list(d.warnings).some((w) => SETTINGS_WARNING.test(str(w))),
    notices: dataNotices(source.warnings, d.warnings),
    // Age is stated for live data only: the sample banner already says it is not live. clock is the moment of viewing, from main.js.
    age: source.kind === "live" ? dataAge(d.generated_at, opts.clock) : null,
    asOf: formatDateTime(d.generated_at),
    version: num(ver.current) ?? (typeof d.version === "string" ? d.version : null),
    versionToday: num(ver.today),
    // null: not known. Never 0 for records that were not read.
    runsTotal: records === "read" ? num(runs.total) : null,
    runsActive: num(runs.active),
    ordersOpened: num(d.orders_opened) ?? 0,
    seatTotal: seats.length,
    seatBusy: seats.filter((x) => x.vm.busy).length,
    capacities: buildCapacities(d.capacity, viewed),
    paused: buildPaused(d.paused),
    window: win ? { minutes: win.minutes, from: formatClockMs(win.start, win), to: formatClockMs(win.end, win) } : null,
    ticks: buildTicks(win),
    nowPct: win ? nowPct(now, win) : null,
    filters,
    selection,
    selectedCount: Object.values(selection).reduce((n, a) => n + a.length, 0),
    seats: shown,
    hiddenSeats: seats.length - shown.length,
    pipelines: buildPipelines(d.pipelines, selection),
    decisions: buildDecisions(d.decisions, now),
    feed: buildFeed(d.feed, FEED_LIMIT, names),
    releases: { count: releases.count, items: releases.items },
    deliverables: buildDeliverables(d.deliverables, { selection, now, nowIso: str(d.generated_at), agencies: list(d.agencies), releases: d.releases, names }),
  };
}
