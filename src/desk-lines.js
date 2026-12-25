// Pure functions: the Lines of a home and the Runs on them, as desk.js shows them.
import { buildConsole, lineOfRun, stationLabel, toMs } from "./model.js";
import { isKernelChange } from "./waiting.js";

export const KERNEL_LINE = "kernel";
export const NO_LINE = "unknown";
export const OVER = ["succeeded", "failed", "abandoned"];
/** The stations of any work with who is at each, for a Line that the data does not describe. */
const USUAL_STATIONS = [["implement", "agent"], ["review", "reviewer"], ["check", "kernel"], ["land", "kernel"]].map(([id, who]) => ({ id, who, name: stationLabel(id), does: "" }));
const NOT_A_STEP = ["wait", "triage", "pick"];
const USUAL_FROM = 5; // with fewer, how long it usually takes is not known

const list = (v) => (Array.isArray(v) ? v : []);
const orNull = (text) => text || null;
export const isStep = (visit) => !NOT_A_STEP.includes(visit.station);

/** model.js's view of the data, with the Runs that the exporter lists for the issues only. null without data. */
export const viewOf = (live, clock) => live && buildConsole({ ...live, older_runs: [...list(live.older_runs), ...list(live.desk?.runs)] }, { clock });

/**
 * The Runs by id: what model.js says of each, with the facts that it leaves out. `toMerge`, the pull request that a Run left to the person,
 * gets what became of it from `pulls`: { name, url, state: "open" | "merged" | "closed" | null, at }. Until then it waited for them.
 */
export function runsIn(live, vm, pulls = {}) {
  const raw = new Map([...list(live?.desk?.runs), ...list(live?.older_runs), ...list(live?.runs)].map((r) => [r?.id, r]));
  const more = (r) => ({ visits: list(r.stations), startMs: toMs(r.started), endMs: toMs(r.ended), waitsAs: orNull(r.kernel_waiting), carriesOn: r.carries_on, kernelChange: isKernelChange(r) });
  return new Map((vm?.runs ?? []).map((r) => {
    const facts = more(raw.get(r.id) ?? {}), toMerge = r.toMerge && { ...r.toMerge, state: null, at: null, ...pulls[r.toMerge.url] };
    if (toMerge?.at) facts.visits = [...facts.visits, { station: "wait", start: facts.visits.at(-1)?.end, end: toMerge.at }];
    return [r.id, { ...r, ...facts, toMerge }];
  }));
}

/** How a Run of this state left the station that it was at last. */
const ENDS = { succeeded: "on", failed: "failed", stopped: "stopped", abandoned: "stopped" };
const endOf = (run) => (run.toMerge?.state === "closed" ? "stopped" : ENDS[run.state]);

/**
 * The way of a Run over a Line with these stations: [{ station, step, wait, from, to, out }]. docs/design.md has what `work` says of
 * each entry. `station` is its id, or null for a wait when the data does not say which one asked.
 */
export function visitsOf(run, steps) {
  const way = [];
  let station = null;
  for (const v of run.visits) {
    const [from, to, wait] = [toMs(v.start), toMs(v.end), v.station === "wait"];
    if (from === null) continue;
    if (isStep(v)) station = v.station;
    const last = way.at(-1);
    if (last && !last.wait && !wait && last.station === station && last.to === from) last.to = to; // SIA looked for an answer itself, or found it
    else way.push({ station, step: placeOf(steps, station), wait, from, to, out: null });
  }
  let behind = []; // the stations that it came through since it was sent back last
  way.forEach((v, k) => {
    const next = way[k + 1];
    if (!behind.includes(v.station)) behind.push(v.station);
    if (v.to === null) return;
    if (!next) v.out = endOf(run) ?? (run.state !== "running" ? null : v.wait ? "on" : "stopped");
    else if (!v.wait && next.from !== v.to) v.out = "stopped"; // only a stop leaves a time between two visits
    else if (next.wait) v.out = "asked";
    else {
      // SIA's own versions are at Deliver twice: in line before their check, and after it. So an earlier station alone is not the way back.
      const onward = next.station === v.station || next.station === "land" || (v.step !== null && next.step > v.step);
      v.out = onward || !behind.includes(next.station) ? "on" : "back";
      if (v.out === "back") behind = behind.slice(0, behind.indexOf(next.station));
    }
  });
  return way;
}

const placeOf = (steps, station) => { const k = steps.findIndex((s) => s.id === station); return k < 0 ? null : k; };
const middle = (xs) => (xs.length < USUAL_FROM ? null : xs.sort((a, b) => a - b)[Math.floor(xs.length / 2)]);

/** How long the Runs of a Line worked, in minutes and without the waits: the middle one of those that delivered. */
function usualOf(runs) {
  const worked = runs.filter((r) => r.state === "succeeded" && !r.noDelivery).map((r) => r.stations.filter((s) => s.station !== "wait").map((s) => s.ms));
  const took = middle(worked.filter((ms) => ms.length && !ms.includes(null)).map((ms) => ms.reduce((a, b) => a + b, 0)));
  return took === null ? null : Math.max(1, Math.round(took / 60_000));
}

/**
 * { all, forProject, forRun, settings, reviewsOn }. `all` are the Lines of the home, and two for what the data does not describe: SIA's
 * changes to its own Kernel, and work whose Line is not known. forProject(id) and forRun(run) give the id of one, settings(id) what the data
 * says of it, reviewsOn(id) the ids of its stations that judge the change. `runs` is what runsIn() gives.
 */
export function linesOf(live, vm, runs) {
  const known = (vm?.lines ?? []).map((l, k) => ({ l, id: [l.name || "no-name", l.copy, l.own ? "own" : null].filter((x) => x !== null).join("-"), raw: live.lines.filter((x) => x && typeof x === "object")[k] }));
  const idOf = (line) => known.find((k) => k.l === line)?.id ?? NO_LINE;
  const forRun = (run) => (run.lineKey === KERNEL_LINE ? KERNEL_LINE : vm.lines ? idOf(lineOfRun(run, vm.lines)) : NO_LINE);
  const onLine = Map.groupBy([...runs.values()].filter((r) => !r.picking), forRun);
  const stationsOf = (id) => (id === KERNEL_LINE ? USUAL_STATIONS : known.find((k) => k.id === id)?.l.stations ?? []);
  const lineWith = (line, stations) => {
    const mine = onLine.get(line.id) ?? [], finished = mine.flatMap((r) => visitsOf(r, stations)).filter((v) => !v.wait && ["on", "back"].includes(v.out));
    const usual = (id) => { const ms = middle(finished.filter((v) => v.station === id).map((v) => v.to - v.from)); return ms === null ? null : Math.round(ms / 6000) / 10; };
    return { ...line, usual: usualOf(mine), steps: stations.map(({ id, name, does, who }) => ({ id, name: name.charAt(0).toUpperCase() + name.slice(1), does: orNull(does), usual: usual(id), own: who === "kernel", judges: who === "reviewer" })) };
  };
  return {
    all: [
      ...known.map(({ l, id }) => lineWith({ id, name: l.own ? `${l.label}, SIA itself` : l.label, what: orNull(l.purpose), unsure: orNull(l.error) }, l.stations)),
      lineWith({ id: KERNEL_LINE, name: "Kernel Line", what: "For changes to SIA's own Kernel.", unsure: "SIA's data does not describe this Line. These are the stations of any work." }, USUAL_STATIONS),
      { id: NO_LINE, name: "Line not known", what: null, usual: null, steps: [], unsure: "SIA's data does not describe the Line of this work." },
    ],
    forProject: (project) => known.find(({ raw }) => list(raw.agencies).includes(project))?.id ?? NO_LINE,
    forRun,
    settings: (id) => known.find((k) => k.id === id)?.raw ?? null,
    reviewsOn: (id) => stationsOf(id).filter((s) => s.who === "reviewer").map((s) => s.id),
  };
}

/** Which station of its Line a Run is at, or was at last, and since when it is there. Without a visit it is the first one. null: the data does not describe the station. */
export function stepOf(run, line) {
  const last = run?.visits.findLast(isStep);
  return { step: last ? placeOf(line.steps, last.station) : 0, stepSince: last && !last.end ? toMs(last.start) : null };
}
