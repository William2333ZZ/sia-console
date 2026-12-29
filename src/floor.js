// What the records tell of a Line: where its issues stand, the way of each one over it, what came off, and what each station let pass. Pure
// functions of the state that src/desk.js makes. An entry of `s.work` is one visit of an issue to a station, and docs/design.md has what it
// says. A station is known by its place on the Line, and is null where the data does not describe it.
import { needsYou, working, queued, progress } from "./work.js";
import { SIA_ITSELF } from "./projects.js";
import { redoneAfter, returned, roundsAt } from "./desk-lines.js";

const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR;
const middle = (xs) => [...xs].sort((a, b) => a - b)[xs.length >> 1] ?? null;
const onLine = (l) => (i) => i.line === l.id && !i.key.startsWith("matter:"); // something that SIA only wants seen is on no Line
/** An issue that stands on its Line now: it is in work, or it began and needs the person. */
const stands = (i) => i.state === "working" || (i.state === "needs" && i.begun !== null);

/** The Lines that a project uses, those with an issue on them or before them, and those that an issue went over since this time yesterday. Those that only SIA
 *  itself uses come after the others. */
export function linesOf(s) {
  const uses = (l, p) => p.lines.includes(l.id) || s.issues.some((i) => i.project === p.id && onLine(l)(i) && ["working", "needs", "queued"].includes(i.state)), own = (l) => !s.projects.some((p) => p.id !== SIA_ITSELF && uses(l, p));
  const ran = (l) => l.steps.length > 0 && (s.work ?? []).some((v) => v.line === l.id && (v.to ?? s.now) > s.now - DAY);
  return s.lines.filter((l) => ran(l) || s.projects.some((p) => uses(l, p))).sort((a, b) => own(a) - own(b));
}
/** Whether issues of more than one project go over a Line. Then each one says whose it is. */
export const isShared = (s, l) => new Set([...s.projects.filter((p) => p.lines.includes(l.id)).map((p) => p.id), ...s.issues.filter(onLine(l)).map((i) => i.project)]).size > 1;
/** Whether all work of now is in the state. Where some of the records could not be read, nothing seen is not nothing there. */
export const knowsWork = (s) => s.work !== null && !s.trouble.some((t) => t.what === "runs" && t.since === null);
const readAll = (s, l, reads) => s.work !== null && s.projects.filter((p) => p.lines.includes(l.id)).every((p) => p.whole !== null && reads(p));
/** Whether each issue that is up next on a Line is in the state. Else there may be more than one sees. */
export const knowsNext = (s, l) => readAll(s, l, () => true) && !s.trouble.some((t) => t.what === "approvals");
/** The same of what came off it since this time yesterday. Of the closed issues of a project, only the last ones are read. */
export const knowsOut = (s, l) => knowsWork(s) && readAll(s, l, (p) => p.closedSince === null || p.closedSince <= s.now - DAY);

/**
 * The visits of one issue as it stands now, with the person's own moves. The records end a visit when a station stops working. An issue that
 * stays there all the same, for the person or until a place is free, stands still: a visit with `wait` that goes on. `idle`: not for the person.
 */
function upToNow(visits, i) {
  const z = visits.at(-1);
  if (i?.line !== z.line) return visits;
  if (!stands(i)) return z.to === null ? [...visits.slice(0, -1), { ...z, to: Math.max(z.from, i.since ?? z.from), out: "stopped" }] : visits;
  const idle = i.state === "working", isNew = z.to !== null && z.to < i.begun; // the last Run was over by then, and the new one came to no station yet
  const still = { ...z, run: isNew ? null : z.run, step: isNew || i.need?.kind === "review" ? i.step : z.step, to: null, out: null, wait: true, idle };
  if (z.to === null) return z.wait ? [...visits.slice(0, -1), still] : visits;
  if (idle && isNew) return visits;
  return [...visits, { ...still, from: idle ? z.to : Math.max(z.to, i.since ?? z.to) }];
}

/**
 * The way of each issue over a Line, the one that began first before the others: [{ id, project, title, visits, end, at }]. `id` is the key of
 * the issue where the state has it. `end`: "out" when it came off the Line, with a change or as it needed none, "failed" when it did not work, "off" when it was taken off,
 * SIA tries it once more or nobody knows how it ended, null while it is on it. `at`: when that was.
 */
export function waysOf(s, l) {
  const issues = new Map(s.issues.map((i) => [i.key, i]));
  return [...Map.groupBy((s.work ?? []).filter((w) => w.line === l.id), (w) => w.way)].map(([id, all]) => {
    const i = issues.get(id), visits = upToNow(all, i), { project, title } = all.at(-1), way = { id, project, title: i?.title ?? title, visits };
    const last = all.at(-1), here = i?.line === l.id && stands(i);
    if (last.out === "failed" && i?.state !== "working" && !i?.lastTry) return { ...way, end: "failed", at: last.to };
    if (here || visits.at(-1).to === null) return { ...way, end: null, at: null };
    return { ...way, end: ["on", "nothing"].includes(last.out) ? "out" : "off", at: visits.at(-1).to };
  });
}

/** What is on a Line now, what comes next, what waits for a yes before it can come, and what came off it since this time yesterday, the newest first.
 *  Of each issue `here`: `at`, its visit that goes on, `k`, its station (null: not known), and `round`, its time there so far. `at` and `round` are null where nothing of it is on record. */
export function floorOf(s, l, ways = waysOf(s, l)) {
  const mine = onLine(l), byId = new Map(ways.map((w) => [w.id, w.visits]));
  const here = [...needsYou(s), ...working(s)].filter((i) => mine(i) && stands(i)).map((i) => {
    const visits = byId.get(i.key) ?? [], at = visits.at(-1)?.to === null ? visits.at(-1) : null, k = !l.steps.length ? 0 : at ? at.step : i.step === null ? null : Math.min(i.step, l.steps.length - 1);
    return { i, at, k, round: at && roundsAt(visits, at.step, s.now).at(-1) };
  });
  return { here, next: queued(s).filter(mine), asked: needsYou(s).filter((i) => mine(i) && !stands(i)), out: s.issues.filter((i) => mine(i) && i.state === "done" && s.now - i.doneAt < DAY).sort((a, b) => b.doneAt - a.doneAt) };
}

/** The way of one issue through its Line: the stations as `progress` gives them, each with its `rounds`. [] where nothing of it is on record. */
export function wayOf(s, i) {
  const all = (s.work ?? []).filter((w) => w.way === i.key && w.line === i.line), visits = all.length ? upToNow(all, i) : [];
  return !visits.length ? [] : progress(s, i).map((x, k) => { const rounds = roundsAt(visits, k, s.now); return { ...x, state: i.step === null && rounds.at(-1)?.out === "on" ? "done" : x.state, rounds }; });
}

/** The time that goes on at the station that an issue is at, as roundsAt() gives it. null: it stands still there, or nothing of it is on record. */
export function roundNow(s, i) {
  const now = wayOf(s, i)[i.step]?.rounds.at(-1);
  return now && now.to === null && !now.asked ? now : null;
}

const ENOUGH = 5; // fewer do not tell what is usual

/** The wait for the person's yes at the end of a Line: only stations that SIA runs itself come after it. Every other wait is for a word on the way. */
const lastYes = (l, visits) => { const k = visits.findLastIndex((v) => v.wait); return visits.slice(k + 1).every((v) => l.steps[v.step]?.own) ? visits[k] : undefined; };
/** How an issue went over its Line, in one of four words. The first that is true of it counts. */
function howItWent(l, { visits, end }) {
  if (end === "failed") return "failed";
  if (visits.some((_, j) => redoneAfter(visits, j))) return "again";
  return visits.some((v) => v.wait && v !== lastYes(l, visits)) ? "asked" : "straight";
}

/** The last issues that came off a Line with a change, or did not work: { ended, straight, again, asked, failed, yes }. `straight` had one try at each
 *  station and no word from the person on the way, `again` needed another try, and `asked` an answer. `yes` is how many minutes they usually wait
 *  for the yes at the end, and null where most of them do not, or too few are known. */
export function recordOf(l, ways, most = 20) {
  const changed = (w) => w.end === "out" && w.visits.at(-1).out === "on", ended = ways.filter((w) => w.end === "failed" || changed(w)).sort((a, b) => b.at - a.at).slice(0, most);
  const { straight = [], again = [], asked = [], failed = [] } = Object.groupBy(ended, (w) => howItWent(l, w)), out = ended.filter(changed);
  const waited = ({ visits }) => { const yes = lastYes(l, visits); return yes ? (yes.to - yes.from) / MIN : 0; };
  return { ended, straight, again, asked, failed, yes: (out.length >= ENOUGH && middle(out.map(waited))) || null };
}

/** What the station `k` did with the issues of a record: how many it `saw`, how many passed at the `first` try, and how many it saw `again` as they
 *  needed another one. `caught`: of these and of those on the Line now the ones that did not pass it, the newest first, with the last time and how often. */
export function stationOf(ways, ended, k) {
  const at = (w) => roundsAt(w.visits, k, w.at), saw = ended.map(at).filter((r) => r.length);
  const caught = ways.filter((w) => w.end === null || ended.includes(w)).map((way) => { const xs = roundsAt(way.visits, k, 0).filter(returned); return { way, last: xs.at(-1), times: xs.length }; }).filter((x) => x.times);
  return { saw: saw.length, first: saw.filter(([r]) => r.out === "on").length, again: saw.filter((rs) => rs.some((r) => r.after)).length, caught: caught.sort((a, b) => b.last.to - a.last.to) };
}

const REACH = [1, 3, 8, 24]; // hours
const LEAST = 1.2; // a piece is never drawn narrower than this, in percent of the hours

/** When a way began to move the last time, at its start or after it stood still, and when it moved last. null: it never did. */
function movesOf({ visits, end, at }, now) {
  const moving = visits.slice(0, visits.findLastIndex((v) => !v.wait) + 1), still = moving.findLastIndex((v, j) => j < moving.length - 1 && (v.wait || moving[j + 1].from - v.to > MIN));
  return moving.length ? { from: moving[still + 1].from, to: Math.max(moving.at(-1).to ?? now, end === "out" ? at : 0) } : null;
}

/**
 * The last hours of a Line, as lanes for each station. They reach back to when the oldest issue in work began, or went on after it stood
 * still. With nothing in work they reach back to the start of the one that moved last. What is older comes in from the edge. null: nothing moved for a day.
 * `reach`: so many hours, whatever is on the Line, for one of several that stand on the same axis. null: nothing moved in these.
 * { hours, from, lanes, bands: [{ step, top, lanes, pieces: [{ way, v, j, lane, x, y }], more }], joins: [{ way, j, x, a, b, ka, kb, back }], out: [{ way, x }] }
 * `j` is the place of the visit in its way, `x` and `y` are percent of the hours, `a` and `b` lanes, `ka` and `kb` stations. `more`: { x, ways }, those that wait there beside the first one, or null.
 */
export function hoursOf(s, l, ways, reach = null) {
  const moved = ways.map((way) => ({ way, ...movesOf(way, s.now) })).filter((m) => m.to > s.now - (reach ?? 24) * HOUR), going = moved.filter(({ way }) => way.visits.at(-1).to === null && !way.visits.at(-1).wait);
  if (!moved.length) return null;
  const newest = moved.reduce((a, b) => (b.to > a.to ? b : a)), since = Math.min(...(going.length ? going : [newest]).map((m) => m.from));
  const hours = reach ?? REACH.find((h) => s.now - since <= h * HOUR) ?? 24, from = s.now - hours * HOUR, end = (v) => v.to ?? s.now, x = (t) => Math.max(0, ((t - from) / (s.now - from)) * 100);
  const seen = ways.filter((way) => way.visits.some((v) => end(v) > from)), places = new Map(), least = (LEAST / 100) * hours * HOUR;
  let top = 0;
  const bands = l.steps.map((step, k) => {
    const rows = [], all = seen.flatMap((way) => way.visits.map((v, j) => ({ way, v, j })).filter(({ v }) => v.step === k && end(v) > from)).sort((a, b) => a.v.from - b.v.from);
    const waits = all.filter(({ v }) => v.wait && v.to === null && !v.idle), more = waits.length > 2 ? waits.slice(1) : []; // many that wait take one lane together, the second one
    const pieces = all.filter((p) => !more.includes(p)).map((p) => {
      if (more.length && rows.length === 1) rows.push(more);
      const free = (row) => row.every((q) => q.v.to !== null && (q.way === p.way ? q.v.to : Math.max(q.v.to, q.v.from + least)) <= p.v.from);
      const own = rows.findIndex((row) => row.at(-1)?.way === p.way && free(row)), at = own >= 0 ? own : rows.findIndex(free), lane = at >= 0 ? at : rows.push([]) - 1;
      rows[lane].push(p);
      places.set(p.v, top + lane);
      return { ...p, lane, x: Math.min(100 - LEAST, x(p.v.from)), y: x(end(p.v)) };
    });
    const band = { step, top, lanes: Math.max(1, rows.length, more.length ? 2 : 0), pieces, more: more.length ? { x: x(more[0].v.from), ways: more.map((p) => p.way) } : null };
    top += band.lanes;
    return band;
  });
  const joins = seen.flatMap((way) => way.visits.map((v, j) => {
    const next = way.visits[j + 1], a = places.get(v), b = next ? places.get(next) : way.end === "out" ? top : undefined;
    return a === undefined || b === undefined || a === b || v.to < from || (next && next.from - v.to > MIN) ? null : { way, j, x: x(v.to), a, b, ka: v.step, kb: next ? next.step : l.steps.length, back: returned(v) };
  })).filter(Boolean);
  return { hours, from, lanes: top + 1, bands, joins, out: seen.filter((way) => way.end === "out" && way.at > from).sort((a, b) => b.at - a.at).map((way) => ({ way, x: x(way.at) })) };
}
