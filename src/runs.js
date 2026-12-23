// Pure functions for the Runs page: the list with its tabs and search, and one Run as a flow of Stations.
// They work on what model.js says about each Run (describeRun), never on the raw data.
import { CHORE_STATIONS, NO_DELIVERY, RUN_STATE_LABELS, formatSpan, labelOf, stationLabel } from "./model.js";

/** The Stations an Order goes through, in order. A Line pack brings its own list. */
export const FLOW_STATIONS = ["implement", "review", "check", "land"];

export const isLive = (r) => r.state === "running" || r.state === "waiting";
const byNewest = (a, b) => (b.startMs ?? -Infinity) - (a.startMs ?? -Infinity);
const liveFirst = (a, b) => Number(isLive(b)) - Number(isLive(a));

/** What the person looks for among the Runs. "" is everything. */
export const FIND_ALL = { text: "", seat: "", agency: "" };

const holds = (r, { text, seat, agency }) => {
  const words = text.trim().toLowerCase();
  const said = [r.title, r.id, r.ordinal, r.item === null ? "" : `#${r.item}`].join("\n").toLowerCase();
  return said.includes(words) && (seat === "" || r.seat === seat) && (agency === "" || r.agency === agency);
};

/**
 * The list and its tabs. "" is all work; the Kernel's picking Runs choose work and do none, so they have a tab of their own.
 * A tab is there when it has a Run, or when it is the one asked for. An unknown tab name is all work.
 * `find` narrows the items, not the counts on the tabs: `total` is how many the tab has without it.
 */
export function listRuns(runs, show = "", find = FIND_ALL) {
  const work = runs.filter((r) => !r.picking);
  const states = [...new Set([...Object.keys(RUN_STATE_LABELS), ...work.map((r) => r.state)])];
  const all = [
    { key: "", label: "All work", runs: work },
    ...states.map((state) => ({ key: state, label: labelOf(RUN_STATE_LABELS, state), runs: work.filter((r) => r.state === state) })).filter((t) => t.key !== ""),
    { key: "picking", label: "Picking", runs: runs.filter((r) => r.picking) },
  ];
  const chosen = all.find((t) => t.key === show) ?? all[0];
  return {
    show: chosen.key,
    label: chosen.label,
    tabs: all.filter((t) => t.key === "" || t === chosen || t.runs.length > 0).map((t) => ({ key: t.key, label: t.label, count: t.runs.length, on: t === chosen })),
    total: chosen.runs.length,
    items: chosen.runs.filter((r) => holds(r, find)).sort((a, b) => liveFirst(a, b) || byNewest(a, b)),
  };
}

const byName = (a, b) => a.localeCompare(b, "en", { numeric: true });
/** The Seats and Agencies that the list can be narrowed to. */
export const pickFrom = (runs) => ({
  seats: [...new Set(runs.map((r) => r.seat))].filter(Boolean).sort(byName),
  agencies: [...new Set(runs.map((r) => r.agency))].filter(Boolean).sort(byName),
});

/** What a Run's state says about the Station it is at. A succeeded Run passed it; a state the console does not know says nothing. */
const HERE = { running: ["now", "Working here now"], waiting: ["wait", "Waiting here"], failed: ["failed", "Failed here"], stopped: ["stopped", "Stopped here"], abandoned: ["stopped", "Abandoned here"], ended: ["seen", "Ended here"], succeeded: ["done", "Done"] };

/** Deliver before Check is the normal order for SIA's own versions: the Kernel's last checks start when the Run's turn to land comes. */
const isReturn = (order, from, to) => order.indexOf(to) < order.indexOf(from) && !(from === "land" && to === "check");

/** What became of the work at visit `at`: [state, words]. Passed only when it went on from there to a later Station, or the Run succeeded. */
function visitState(run, order, visits, at) {
  const known = Object.hasOwn(HERE, run.state);
  const next = visits[at + 1];
  if (!next) return known ? HERE[run.state] : ["seen", "Visited"];
  const { station } = visits[at];
  if (isReturn(order, station, next.station)) return ["back", "Sent back"];
  const wentOn = order.indexOf(next.station) > order.indexOf(station);
  return known && (wentOn || run.state === "succeeded") ? ["done", "Done"] : ["seen", "Visited"];
}

/**
 * What the records show about one Station: its last visit's state. Without a visit: before the furthest Station reached it was there
 * but is not recorded, because older data left out steps under 15 s. After it, the Run has not been there, which only a Run state that
 * the console knows can tell.
 */
function stationState(run, order, station, visits) {
  const lastHere = visits.findLastIndex((v) => v.station === station);
  if (lastHere >= 0) return visitState(run, order, visits, lastHere);
  const furthest = Math.max(-1, ...visits.map((v) => order.indexOf(v.station)));
  if (run.noDelivery && order.indexOf(station) > furthest) return ["none", "Not needed"];
  if (order.indexOf(station) < furthest || !Object.hasOwn(HERE, run.state) || run.state === "succeeded") return ["none", "Not recorded"];
  return ["none", isLive(run) ? "Not yet" : "Not reached"];
}

/**
 * One Run as a flow. `steps` is every visit as it happened, each with what became of the work there; `nodes` are the Stations in
 * order, each with the state of its last visit, or why it has none; `returns` says how often the work went back from one Station to
 * an earlier one. The records show that the work went back, not why, so the words say no more than that.
 * `its` says that the Line is known to be this Run's. Otherwise a visit to one of its Stations has to show it.
 */
export function runFlow(run, line = null, its = false) {
  // Waiting for a decision and triage are no part of the way through the Stations
  const isAside = (v) => !run.picking && CHORE_STATIONS.includes(v.station);
  const visits = run.stations.filter((v) => !isAside(v));
  const lineIds = line ? line.stations.map((s) => s.id) : [];
  const nameOf = (station, visit) => line?.stations.find((s) => s.id === station)?.label ?? visit?.label ?? stationLabel(station);
  const base = run.picking ? ["pick"] : run.line === "" ? [] : its || visits.some((v) => lineIds.includes(v.station)) ? lineIds : FLOW_STATIONS;
  const order = [...new Set([...base, ...visits.map((v) => v.station)])];

  const nodes = order.map((station) => {
    const [state, stateLabel] = stationState(run, order, station, visits);
    return { station, label: nameOf(station, visits.find((v) => v.station === station)), state, stateLabel };
  });

  const returns = new Map();
  let at = -1; // the visit in the flow that the work was at before this step
  const steps = run.stations.map((visit) => {
    const v = { ...visit, label: nameOf(visit.station, visit) };
    if (isAside(v)) return { ...v, backFrom: "", state: !v.open ? "seen" : v.station === "wait" ? "wait" : "now", stateLabel: "" };
    const from = visits[at] ?? null;
    at += 1;
    const [state, stateLabel] = visitState(run, order, visits, at);
    const back = from !== null && isReturn(order, from.station, v.station);
    if (back) {
      const key = `${from.station}>${v.station}`;
      returns.set(key, { from: nameOf(from.station, from), fromStation: from.station, to: v.label, toStation: v.station, count: (returns.get(key)?.count ?? 0) + 1 });
    }
    return { ...v, backFrom: back ? nameOf(from.station, from) : "", state, stateLabel };
  });
  return { nodes, steps, returns: [...returns.values()], returnCount: [...returns.values()].reduce((n, r) => n + r.count, 0) };
}

/** The Line a Run went over: the same copy of it, as that one had these Stations. null when the data does not have it, or does not say whose work the Run is. */
export const lineOfRun = (run, lines) => (run.picking || run.line === "" ? null : lines?.find((l) => l.cells.length > 0 && l.name === run.lineKey && l.copy === run.lineCopy && l.own === (run.agency === "sia"))) ?? null;

/** What the person's own step at the end came to: merging the pull request, where SIA leaves that to them. Whether they did it is not recorded. */
function mergeState(run) {
  if (run.toMerge) return ["wait", "Left to you"];
  if (run.state === "succeeded") return ["none", "Not needed"];
  return Object.hasOwn(HERE, run.state) ? ["none", isLive(run) ? "Not yet" : "Not reached"] : ["", ""];
}

export const times = (n) => (n === 1 ? "once" : `${n} times`);
const ENDED = { running: "is at", waiting: "waits at", failed: "failed at", stopped: "stopped at", abandoned: "was abandoned at" };

/**
 * A Run on its Line: the Line's cells, each with what became of the work there, and only the ways back that this Run took.
 * `says` is where it is now or where it ended, and how often it went round. Its steps are runFlow's, for the list of visits.
 */
export function runOnLine(run, line) {
  const stations = line.cells.filter((c) => c.n !== null);
  const flow = runFlow(run, { stations: stations.map((c) => ({ id: c.id, label: c.name })) }, true);
  const at = (station) => line.cells.findIndex((c) => c.n !== null && c.id === station);
  const cells = line.cells.map((c, i) => {
    if (c.n === null) {
      const [state, stateLabel] = i > 0 ? mergeState(run) : run.order ? ["done", "Approved"] : ["", ""];
      return { ...c, state, stateLabel, took: "" };
    }
    const node = flow.nodes.find((x) => x.station === c.id);
    const visits = run.stations.filter((v) => v.station === c.id);
    const known = visits.every((v) => v.ms !== null);
    const passed = node.state === "done" && (c.who === "reviewer" || c.id === "check");
    return {
      ...c,
      state: node.state,
      stateLabel: passed ? "Passed" : node.stateLabel,
      took: [visits.length > 1 ? `${visits.length} visits` : "", visits.length && known ? formatSpan(visits.reduce((sum, v) => sum + v.ms, 0)) : ""].filter(Boolean).join(" · "),
      backs: flow.returns.filter((r) => r.fromStation === c.id && at(r.toStation) >= 0).map((r) => ({ to: at(r.toStation), text: `Sent back to ${r.to} ${times(r.count)}` })),
    };
  });
  const last = flow.steps.findLast((s) => at(s.station) >= 0);
  const where = last ? `This Run ${labelOf(ENDED, run.state, "ended at")} ${last.label}.` : "";
  const round = flow.returnCount ? `The work went back ${times(flow.returnCount)}.` : run.state === "succeeded" && run.noDelivery !== "unchanged" ? "The work never went back." : "";
  const rest = run.noDelivery ? NO_DELIVERY[run.noDelivery].run : run.toMerge ? `Merging ${run.toMerge.name} is your step.` : "";
  return { cells, flow, says: [where, round, rest].filter(Boolean).join(" ") };
}
