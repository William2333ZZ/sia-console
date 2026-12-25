// Pure functions: the Lines of a home and the Runs on them, as desk.js shows them.
import { buildConsole, lineOfRun, stationLabel, toMs } from "./model.js";
import { isKernelChange } from "./waiting.js";

export const KERNEL_LINE = "kernel";
export const NO_LINE = "unknown";
export const OVER = ["succeeded", "failed", "abandoned"];
/** The stations of any work with who is at each, for a Line that the data does not describe. */
const USUAL_STATIONS = [["implement", "agent"], ["review", "reviewer"], ["check", "kernel"], ["land", "kernel"]].map(([id, who]) => ({ id, who, name: stationLabel(id), does: "" }));
const NOT_A_STEP = ["wait", "triage", "pick"];
const USUAL_FROM = 5; // with fewer Runs, how long it usually takes is not known

const list = (v) => (Array.isArray(v) ? v : []);
const orNull = (text) => text || null;
export const isStep = (visit) => !NOT_A_STEP.includes(visit.station);

/** model.js's view of the data, with the Runs that the exporter lists for the issues only. null without data. */
export const viewOf = (live, clock) => live && buildConsole({ ...live, older_runs: [...list(live.older_runs), ...list(live.desk?.runs)] }, { clock });

/** The Runs by id: what model.js says of each, with the facts that it leaves out. */
export function runsIn(live, vm) {
  const raw = new Map([...list(live?.desk?.runs), ...list(live?.older_runs), ...list(live?.runs)].map((r) => [r?.id, r]));
  const more = (r) => ({ visits: list(r.stations), startMs: toMs(r.started), endMs: toMs(r.ended), waitsAs: orNull(r.kernel_waiting), carriesOn: r.carries_on, kernelChange: isKernelChange(r) });
  return new Map((vm?.runs ?? []).map((r) => [r.id, { ...r, ...more(raw.get(r.id) ?? {}) }]));
}

/** How long the Runs of a Line worked, in minutes and without the waits: the middle one of those that delivered. */
function usualOf(runs) {
  const worked = runs.filter((r) => r.state === "succeeded" && !r.noDelivery).map((r) => r.stations.filter((s) => s.station !== "wait").map((s) => s.ms));
  const took = worked.filter((ms) => ms.length && !ms.includes(null)).map((ms) => ms.reduce((a, b) => a + b, 0) / 60000).sort((a, b) => a - b);
  return took.length < USUAL_FROM ? null : Math.max(1, Math.round(took[Math.floor(took.length / 2)]));
}

/**
 * { all, forProject, forRun, settings, reviewsOn }. `all` are the Lines of the home, and two for what the data does not describe: SIA's
 * changes to its own Kernel, and work whose Line is not known. forProject(id) and forRun(run) give the id of one, settings(id) what the data
 * says of it, reviewsOn(id) the ids of its stations that judge the change.
 */
export function linesOf(live, vm) {
  const known = (vm?.lines ?? []).map((l, k) => ({ l, id: [l.name || "no-name", l.copy, l.own ? "own" : null].filter((x) => x !== null).join("-"), raw: live.lines.filter((x) => x && typeof x === "object")[k] }));
  const idOf = (line) => known.find((k) => k.l === line)?.id ?? NO_LINE;
  const forRun = (run) => (run.lineKey === KERNEL_LINE ? KERNEL_LINE : vm.lines ? idOf(lineOfRun(run, vm.lines)) : NO_LINE);
  const runs = Map.groupBy((vm?.runs ?? []).filter((r) => !r.picking), forRun);
  const stationsOf = (id) => (id === KERNEL_LINE ? USUAL_STATIONS : known.find((k) => k.id === id)?.l.stations ?? []);
  const stepsOf = (stations) => stations.map(({ id, name, does, who }) => ({ id, name, does: orNull(does), own: who === "kernel" }));
  return {
    all: [
      ...known.map(({ l, id }) => ({
        id,
        name: l.own ? `${l.label}, SIA itself` : l.label,
        what: orNull(l.purpose),
        usual: usualOf(runs.get(id) ?? []),
        steps: stepsOf(l.stations),
        unsure: orNull(l.error),
      })),
      {
        id: KERNEL_LINE,
        name: "Kernel Line",
        what: "For changes to SIA's own Kernel.",
        usual: usualOf(runs.get(KERNEL_LINE) ?? []),
        steps: stepsOf(USUAL_STATIONS),
        unsure: "SIA's data does not describe this Line. These are the stations of any work.",
      },
      { id: NO_LINE, name: "Line not known", what: null, usual: null, steps: [], unsure: "SIA's data does not say which Line this work is on." },
    ],
    forProject: (project) => known.find(({ raw }) => list(raw.agencies).includes(project))?.id ?? NO_LINE,
    forRun,
    settings: (id) => known.find((k) => k.id === id)?.raw ?? null,
    reviewsOn: (id) => stationsOf(id).filter((s) => s.who === "reviewer").map((s) => s.id),
  };
}

/** Which step of its Line a Run is at, or was at last, and since when it is there. */
export function stepOf(run, line) {
  const last = run?.visits.findLast(isStep);
  return { step: Math.max(0, line.steps.findIndex((s) => s.id === last?.station)), stepSince: last && !last.end ? toMs(last.start) : null };
}
