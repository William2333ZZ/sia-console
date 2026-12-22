// Pure functions for the Runs page: the list with its tabs, and one Run drawn as a flow of Stations.
// They work on what model.js says about each Run (describeRun), never on the raw data.
import { CHORE_STATIONS, RUN_STATE_LABELS, STATION_LABELS } from "./model.js";

/** The Stations an Order goes through, in order. A Line pack brings its own list. */
export const FLOW_STATIONS = ["implement", "review", "check", "land"];

const LIVE_STATES = ["running", "waiting"];
const byNewest = (a, b) => (b.startMs ?? -Infinity) - (a.startMs ?? -Infinity);
const liveFirst = (a, b) => Number(LIVE_STATES.includes(b.state)) - Number(LIVE_STATES.includes(a.state));

/**
 * The list and its tabs. "" is all work; the Kernel's picking Runs choose work and do none, so they have a tab of their own.
 * A tab is there when it has a Run, or when it is the one asked for. An unknown tab name is all work.
 */
export function listRuns(runs, show = "") {
  const work = runs.filter((r) => !r.picking);
  const states = [...new Set([...Object.keys(RUN_STATE_LABELS), ...work.map((r) => r.state)])];
  const all = [
    { key: "", label: "All work", runs: work },
    ...states.map((state) => ({ key: state, label: RUN_STATE_LABELS[state] ?? state, runs: work.filter((r) => r.state === state) })).filter((t) => t.key !== ""),
    { key: "picking", label: "Picking", runs: runs.filter((r) => r.picking) },
  ];
  const chosen = all.find((t) => t.key === show) ?? all[0];
  return {
    show: chosen.key,
    label: chosen.label,
    tabs: all.filter((t) => t.key === "" || t === chosen || t.runs.length > 0).map((t) => ({ key: t.key, label: t.label, count: t.runs.length, on: t === chosen })),
    items: chosen.runs.slice().sort((a, b) => liveFirst(a, b) || byNewest(a, b)),
  };
}

const HERE = { running: ["now", "Working here now"], waiting: ["wait", "Waiting here"], failed: ["failed", "Failed here"], stopped: ["stopped", "Stopped here"] };

/** Deliver before Check is the normal order for SIA's own versions: the Kernel's last checks start when the Run's turn to land comes. */
const isReturn = (order, from, to) => order.indexOf(to) < order.indexOf(from) && !(from === "land" && to === "check");

/**
 * One Run as a flow. `nodes` are the Stations in order, each with its total time, number of visits and state; `returns` says how
 * often the work went back from one Station to an earlier one; `steps` is every visit as it happened; `aside` is time outside the
 * flow (waiting for a decision, triage). The records show that the work went back, not why, so the words say no more than that.
 */
export function runFlow(run, line = null) {
  const isAside = (v) => !run.picking && CHORE_STATIONS.includes(v.station);
  const visits = run.stations.filter((v) => !isAside(v));
  const lineIds = line ? line.stations.map((s) => s.id) : [];
  const base = run.picking ? ["pick"] : visits.some((v) => lineIds.includes(v.station)) ? lineIds : FLOW_STATIONS;
  const order = [...new Set([...base, ...visits.map((v) => v.station)])];
  const last = visits.at(-1) ?? null;

  const returns = new Map();
  const steps = [];
  let at = null; // the Station of the flow the work was at before this step
  for (const v of run.stations) {
    const back = !isAside(v) && at !== null && isReturn(order, at.station, v.station);
    if (back) {
      const key = `${at.station}>${v.station}`;
      const r = returns.get(key) ?? { from: at.label, to: v.label, fromAt: order.indexOf(at.station), toAt: order.indexOf(v.station), count: 0 };
      returns.set(key, { ...r, count: r.count + 1 });
    }
    steps.push({ ...v, backFrom: back ? at.label : "" });
    if (!isAside(v)) at = v;
  }

  const total = (list) => list.reduce((sum, v) => sum + (v.ms ?? 0), 0);
  const nodes = order.map((station) => {
    const mine = visits.filter((v) => v.station === station);
    const inLine = line?.stations.find((s) => s.id === station);
    const label = mine[0]?.label ?? inLine?.label ?? STATION_LABELS[station] ?? station;
    const paint = mine[0]?.paint ?? inLine?.paint ?? null;
    const [state, stateLabel] = !mine.length
      ? LIVE_STATES.includes(run.state) ? ["none", "Not yet"] : run.state === "succeeded" ? ["none", "Not recorded"] : ["none", "Not reached"]
      : last.station === station && Object.hasOwn(HERE, run.state) ? HERE[run.state] : ["done", "Done"];
    return { station, label, paint, known: mine[0]?.known ?? true, state, stateLabel, visits: mine.length, ms: mine.length ? total(mine) : null, startText: mine[0]?.startText ?? "" };
  });

  const aside = CHORE_STATIONS.map((station) => run.stations.filter((v) => v.station === station && isAside(v)))
    .filter((mine) => mine.length)
    .map((mine) => ({ station: mine[0].station, label: mine[0].label, count: mine.length, ms: total(mine) }));

  return { nodes, returns: [...returns.values()], returnCount: [...returns.values()].reduce((n, r) => n + r.count, 0), steps, aside };
}
