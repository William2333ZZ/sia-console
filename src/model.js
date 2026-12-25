// Pure functions: the exporter's data (data/live.json, its shape is in docs/design.md) -> what the state of the page and the leader's
// context say of it. A missing or malformed field becomes a safe empty value, never a throw; an unknown Station or program is shown as it is.

export const STATION_LABELS = { implement: "Implement", review: "Review", check: "Check", land: "Deliver", pick: "Pick", wait: "Waiting", triage: "Triage" };
const HARNESS_LABELS = { "claude-code": "Claude Code", codex: "Codex", opencode: "OpenCode", cursor: "Cursor", mcode: "MiniMax Code", fake: "Scripted agents", "fake-codex": "Scripted agents", "fake-opencode": "Scripted agents" };
const LINE_LABELS = { default: "Default Line", "android-to-harmony": "Android to HarmonyOS" };
export const PAUSED_LABELS = { picking: STATION_LABELS.pick };
const RUN_STATE_LABELS = { running: "Running", waiting: STATION_LABELS.wait, succeeded: "Succeeded", failed: "Failed", stopped: "Stopped", abandoned: "Abandoned", ended: "Ended" };

const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const list = (v) => (Array.isArray(v) ? v : []);
const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const str = (v) => (v === null || v === undefined ? "" : String(v));

/** A key's entry in a table, or `other` (the key as it is). Own entries only: data may say "constructor", which every object inherits. */
export const labelOf = (table, key, other = str(key)) => (Object.hasOwn(table, str(key)) ? table[str(key)] : other);
export const harnessLabel = (h) => labelOf(HARNESS_LABELS, h);
export const stationLabel = (st) => labelOf(STATION_LABELS, st);
/** "Seat 1 · Claude Code" */
export const seatLabel = (id, harness) => `Seat ${str(id)}${harness ? ` · ${harnessLabel(harness)}` : ""}`;

// ---------- times ----------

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

/** Durations to the second: under a minute "N s", otherwise as formatDuration. */
export function formatSpan(ms) {
  if (num(ms) === null || ms < 0) return null;
  if (ms < 1000) return "under 1 s"; // the records have whole seconds, so this is most often a 0
  return ms < 60000 ? `${Math.round(ms / 1000)} s` : formatDuration(ms);
}

// ---------- Lines ----------

/** What SIA's own Stations do. Any other Station says it in the words of its Line. */
const STATION_DOES = {
  implement: "Makes the change in a sandbox, on its own copy of the project.",
  review: "Reads the finished change without the builder's notes. It cannot edit it: it passes it, or sends it back.",
  check: "Runs the project's own check on exactly what will be merged. No agent runs it, and none can skip it. SIA's settings name the command.",
};
/** The same where SIA works on itself. */
const VERSION_DOES = {
  ...STATION_DOES,
  implement: "Makes the change in a sandbox, on a copy of SIA itself.",
  check: "Runs SIA's own tests on the new version, then has it make one small change, to prove that it still can. A version that fails is never put in place.",
};
/** Why a Run that succeeded had nothing to deliver, by the data's `no_delivery`: it made no change, or the same change was there first. */
export const NO_DELIVERY = {
  unchanged: { run: "Nothing was changed, so the rest was not needed.", home: "Nothing was changed." },
  already: { run: "The same change was already in place, so there was nothing to deliver.", home: "SIA did the work, but the same change was already in place, so there was nothing to deliver." },
};
/** How the work reaches the person, by the data's `delivers`. */
const DELIVER_DOES = {
  copy: "Merges it into SIA's copy of the project. Your own folder stays as it is until you pull the change in.",
  merge: "Opens a pull request on GitHub and merges it.",
  pr: "Opens a pull request on GitHub and leaves the merge to you.",
  version: "Puts it in place as SIA's next version. The one before is kept, so it can be put back.",
};

/**
 * The Lines of the home, from `lines`: { name, copy, own, label, purpose, error, stations: [{ id, who, name, does }] }. null: the data does
 * not say which there are. `own` is one that SIA's own versions go over. What the home does not say is an empty text.
 */
export function buildLines(raw) {
  if (!Array.isArray(raw)) return null;
  return raw.filter(isObj).map((l) => {
    const own = l.delivers === "version";
    const rows = list(l.stations).filter((s) => isObj(s) && str(s.id) !== "");
    const error = str(l.error) || (rows.length ? "" : "The data has no Stations for it");
    const does = (s) => str(s.does) || (s.id === "land" ? labelOf(DELIVER_DOES, l.delivers, "") : labelOf(own ? VERSION_DOES : STATION_DOES, s.station, ""));
    return {
      name: str(l.name),
      copy: num(l.copy),
      own,
      label: str(l.name) ? labelOf(LINE_LABELS, l.name) : "Line not known",
      purpose: str(l.purpose),
      error,
      stations: error ? [] : rows.map((s) => ({ id: str(s.id), who: str(s.by), name: str(s.label) || stationLabel(s.id), does: does(s) })),
    };
  });
}

/** The Line that a Run is on: category picking -> picking; another category that is not `line` is kept; otherwise the line field, empty = default. */
function lineKey(category, line) {
  const c = str(category);
  return c !== "" && c !== "line" ? c : str(line).trim() || "default";
}

/** The Line a Run went over: the same copy of it, as that one had these Stations. null when the data does not have it, or does not say whose work the Run is. */
export const lineOfRun = (run, lines) => (run.picking || run.agency === "" ? null : lines?.find((l) => l.stations.length > 0 && l.name === run.lineKey && l.copy === run.lineCopy && l.own === (run.agency === "sia"))) ?? null;

// ---------- Runs ----------

/** Only http(s) is a link; anything else (javascript: too) is plain text. */
const safeUrl = (v) => (typeof v === "string" && /^https?:\/\/\S+$/i.test(v.trim()) ? v.trim() : "");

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

/** One entry of `runs`. `picking`: it chose work for SIA and did none. */
function describeRun(raw, now) {
  const visits = list(raw.stations).filter(isObj);
  const key = lineKey(raw.category, raw.line);
  const state = str(raw.state);
  return {
    id: str(raw.id),
    order: str(raw.order) || (num(raw.item) === null ? "" : `#${raw.item}`), // the Order as SIA writes it: "#4", or "my-app#4" from a project's own queue
    url: safeUrl(raw.ref),
    title: str(raw.title),
    agency: str(raw.agency),
    lineKey: key,
    lineCopy: num(raw.line_copy),
    picking: key === "picking" || (visits.length > 0 && visits.every((s) => s.station === "pick")),
    state,
    stateLabel: labelOf(RUN_STATE_LABELS, state, state || "State unknown"),
    startMs: toMs(raw.started),
    stations: visits.map((s) => {
      const [from, to] = [toMs(s.start), s.end ? toMs(s.end) : now];
      return { station: str(s.station), ms: from !== null && to !== null && to >= from ? to - from : null };
    }),
    result: str(raw.result),
    noDelivery: Object.hasOwn(NO_DELIVERY, str(raw.no_delivery)) ? raw.no_delivery : "", // it succeeded, and there was nothing to deliver
    toMerge: isObj(raw.to_merge) ? { name: `pull request${num(raw.to_merge.number) === null ? "" : ` #${raw.to_merge.number}`}`, url: safeUrl(raw.to_merge.url) } : null, // left to the person
    link: linkInfo(raw.link),
  };
}

// ---------- what is known of it all ----------

/** The plans that say how much of them is used, in percent. `now` is the moment of viewing: a reading whose reset has passed since is old, and says nothing about the plan now. */
export function buildCapacities(raw, now) {
  return list(raw).filter((c) => isObj(c) && num(c.percent) !== null).map((c) => {
    const reset = toMs(c.resets_at);
    return { harness: str(c.harness), harnessLabel: c.harness ? harnessLabel(c.harness) : "Plan", percent: Math.min(100, Math.max(0, Math.round(c.percent))), old: reset !== null && reset <= now };
  });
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
/** What an exporter warning is about, in plain words. `gap`: work may be missing, so an empty list is not "none". */
const EXPORT_AREAS = [
  { about: /^There is no events\.jsonl/, text: "SIA has written no records in this home yet. They start with the first project you connect." },
  { about: /^(Cannot read )?events\.jsonl/, gap: true, text: "Some of SIA's records could not be read, so work may be missing here, or wrong." },
  { about: SETTINGS_WARNING, text: "SIA's settings are missing or cannot be read, so its agents and projects are not known." },
  { about: /^(Cannot read )?inbox\.json/, text: "SIA's inbox is missing or cannot be read in full, so some of what was decided may be missing." },
  { about: /^(Cannot read )?plan\.json/, text: "How much of its plan SIA has used could not be read." },
  { about: /^(Cannot read )?triage\.json/, text: "What SIA's triage agent decided could not be read, so some of what SIA decided alone is missing." },
  { about: /^(pipeline |(Cannot read )?Line package )/, text: "A Line's own file has a problem, so its steps or its name may be missing." },
];
const UNKNOWN_AREA = { gap: true, text: "The export of SIA's records reported a problem, and this page cannot tell what it affects." };

/** The exporter's own `warnings`, by what they are about: { text, gap, raw }. `raw` is the original text. */
export function dataNotices(warnings) {
  const texts = list(warnings).filter((w) => typeof w === "string" && w !== "");
  return [...Map.groupBy(texts, (w) => EXPORT_AREAS.find((a) => a.about.test(w)) ?? UNKNOWN_AREA)].map(([{ text, gap = false }, raw]) => ({ text, gap, raw }));
}

const OLD_MS = 30 * 1000;
/** When the data is from, once that is over 30 s before the moment of viewing. null: it is not old, or that is not known. */
export function dataAge(generatedAt, clock) {
  const at = toMs(generatedAt);
  return at === null || num(clock) === null || clock - at <= OLD_MS ? null : formatDateTime(generatedAt);
}

/** The data as a whole; `clock` is the moment of viewing. */
export function buildConsole(data, { clock = null } = {}) {
  const d = isObj(data) ? data : {};
  const now = toMs(d.generated_at) ?? clock ?? Date.now();
  const records = recordsOf(d);
  const notices = dataNotices(d.warnings);
  // The Runs that ended before the window come after the ones in it; a Run in both is taken from the window
  const runs = new Map();
  for (const r of [...list(d.runs), ...list(d.older_runs)]) if (isObj(r) && str(r.id) !== "" && !runs.has(str(r.id))) runs.set(str(r.id), describeRun(r, now));
  return {
    runs: [...runs.values()],
    lines: buildLines(d.lines),
    records,
    // Something of SIA's records is not here. Only without a gap is an empty list "none"; with one, the list is not known.
    gap: records === "unreadable" || notices.some((x) => x.gap),
    // Without the settings the data has no agent; that is not a home without agents.
    seatsKnown: !list(d.warnings).some((w) => SETTINGS_WARNING.test(str(w))),
    notices,
    oldSince: dataAge(d.generated_at, clock),
    capacities: buildCapacities(d.capacity, Math.max(now, clock ?? now)),
    paused: list(d.paused).filter((p) => typeof p === "string" && p),
  };
}
