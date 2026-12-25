// Pure functions: everything that SIA records, as one state for a page: the projects, their issues and where each one stands, the
// Lines, the agents, and what SIA decided alone. docs/design.md has its shape. The facts come from the server's own answers, which
// server/desk.js gathers. null is "not known"; [] and "" are "none". What cannot be read is told in `trouble`.
import { formatClock, formatDateTime, harnessLabel, stationLabel, toMs } from "./model.js";
import { SIA_ITSELF, projectLabel } from "./projects.js";
import { standing } from "./issues.js";
import { KERNEL_LINE, NO_LINE, OVER, linesOf, runsIn, viewOf } from "./desk-lines.js";
import { and, askedBy, handedUpAs, issueView, waitingAlone } from "./desk-issue.js";
import { orderOf, ranked } from "./work.js";

const list = (v) => (Array.isArray(v) ? v : []);
const orNull = (text) => text || null;

const isAbout = (item, order, run) => (item.order !== null && item.order === order) || (item.run !== null && item.run === run);

/** A Run as an issue, where no list has one for it: GitHub could not be read, or SIA works on something without an issue. */
function issueOfRun(run, items, serial) {
  const about = items && items.filter((it) => isAbout(it, run.order, run.id));
  const known = about?.length || items?.every((it) => it.run !== null); // an item without a Run may be about this one
  const over = OVER.includes(run.state);
  return {
    order: orNull(run.order), number: orderOf(run.order)?.n ?? null, title: run.title, body: null, whole: null, labels: [], author: null, opened: null, closed: over ? run.ended : null, url: orNull(run.url), from: null, approved: null,
    run: { id: run.id, state: run.state },
    stands: standing({ open: !over, closedAs: null, labels: [], seen: true, approval: null, held: null, run, items: known ? about : null, serial }),
  };
}

/**
 * Everything that the lists of issues hold and SIA has a part in, and the Runs that are in none of them: [{ project, issue }]. Of the
 * ones that are over only the last of an Order that did the work, where there is no list to say more.
 */
function allIssues(issues, runs, items, serial, orders) {
  const lists = issues.projects.flatMap((p) => list(p.issues).map((issue) => ({ project: p.id, issue })));
  const has = (r) => lists.some(({ issue }) => issue.run?.id === r.id || (r.order && issue.order === r.order));
  const did = (r) => r.state === "succeeded" && orders.some((o) => o.run === r.id) && issues.projects.some((p) => p.id === r.agency && !p.issues);
  const others = [...runs.values()].filter((r) => !r.picking && (!OVER.includes(r.state) || did(r)) && !has(r));
  return [...lists.filter(({ issue }) => issue.stands.state !== "outside"), ...others.map((r) => ({ project: r.agency || null, issue: issueOfRun(r, items, serial) }))];
}

const NO_PROJECT = "Which project this belongs to is not known.";
/** Belongs to nobody that the data names, so it is shown with SIA itself, and says so. */
const placed = (project) => (project ? { project } : { project: SIA_ITSELF, unsure: NO_PROJECT });

/**
 * The state of the page. What it takes:
 *   issues  what POST /api/issues answers
 *   live    live.json, or null
 *   inbox   { items, handedUp, error, at } of readInbox(); items: null when they are not known, `at` when they were read last
 *   trees   by project: { answer, error, at }, the last look at its folders (tools/worktrees.py), when there was one
 *   home    { serial, local, places, about, goalRepo } as readHome gives them, with `command`, what a person types where a text says `sia`,
 *           and `setup`, why no command can run yet
 *   pause   { since, why } while the person's own pause lasts, or null
 *   able    what the console can have this home's SIA do: { ask, answer, order, approve }. What is not in it is in no `can`
 *   visit   when the person looked last, now: both in ms
 */
export function desk({ issues, live, inbox, trees = {}, home, pause = null, able = {}, visit = null, now }) {
  const vm = viewOf(live, now);
  const [runs, lines, facts] = [runsIn(live, vm), linesOf(live, vm), live?.desk ?? null];
  const all = allIssues(issues, runs, inbox.items, home.serial, list(live?.orders));
  const titles = new Map(all.map(({ issue }) => [issue.order, issue.title]));
  const nameOf = (order) => (titles.get(order) ? `${order}, ${titles.get(order)}` : order);

  const open = new Set(inbox.items ?? []);
  const shown = all.map(({ project, issue }) => {
    const item = [...open].find((it) => isAbout(it, issue.order, issue.run?.id));
    open.delete(item);
    const place = placed(project);
    return { ...issueView({ project: place.project, issue, item, runs, lines, facts, look: trees[project]?.answer, able: { ...able, resume: able.answer && !home.serial }, nameOf }), ...(place.unsure && { unsure: place.unsure }) };
  });

  const ofOrder = (order) => shown.find((i) => order && i.label === order) ?? null;
  /** The project of something that SIA wrote down with an Order, a Run, or neither. null: the records do not say. */
  const projectOf = (order, run) => runs.get(run)?.agency || ofOrder(order)?.project || [...runs.values()].find((r) => order && r.order === order)?.agency || orderOf(order)?.queue || (order || run ? null : SIA_ITSELF);
  const waiting = [ // a damaged record may have no number, and there may be several
    ...[...open].map((item, k) => {
      const [need, place] = [askedBy(item), placed(projectOf(item.order, item.run))];
      return waitingAlone({ can: able.answer && need.item.takes.length ? ["answer"] : [], key: `item:${item.n || `none-${k}`}`, label: item.order ?? "", n: orderOf(item.order)?.n ?? null, title: item.kind === "question" ? need.text.split("\n")[0] : item.about || need.text, since: toMs(facts?.asked?.[item.n]), need, line: lines.forProject(place.project), ...place });
    }),
    ...list(inbox.handedUp).map((m, k) => {
      const need = handedUpAs(m);
      return waitingAlone({ key: `matter:${m.number || `none-${k}`}:${m.at}`, title: need.text, since: toMs(m.at), need, line: lines.forProject(SIA_ITSELF), project: SIA_ITSELF });
    }),
  ];

  const out = ranked([...shown, ...waiting]);
  /** The entry for the issue that a Run is about, or null when the state has none. */
  const issueOf = (run) => out.find((i) => i.key === `run:${run}` || (i.label && i.label === runs.get(run)?.order)) ?? null;
  return {
    now,
    projects: projectsOf({ issues, trees, home, out, lines, issueOf, able }),
    lines: lines.all.filter((l) => ![KERNEL_LINE, NO_LINE].includes(l.id) || out.some((i) => i.line === l.id)),
    agents: list(live?.seats).map((s) => ({ id: `a${s.id}`, name: `Agent ${s.id}`, role: null, program: harnessLabel(s.harness) })),
    work: workOf({ live, vm, runs, lines, issueOf }),
    issues: out,
    decided: list(facts?.alone).map((d) => decisionOf(d, { ofOrder, projectOf, nameOf })),
    settings: settingsOf(vm, live, pause, visit),
    home: { command: home.command ?? null, setup: home.setup ?? null, local: home.local ?? null, viewOnly: null },
    found: [],
    trouble: troubleOf({ issues, inbox, trees, vm, live, facts }),
  };
}

/**
 * Who was at what in the last hour, the oldest first. A step of SIA's own is with the agent that has the Run. While a Run waits nobody is
 * at it, so that is left out. null: not known.
 */
function workOf({ live, vm, runs, lines, issueOf }) {
  if (!vm?.seatsKnown || !Array.isArray(live.seats)) return null;
  const entry = (seat, g) => {
    const [run, issue] = [runs.get(g.run), issueOf(g.run)];
    const steps = run ? lines.all.find((l) => l.id === lines.forRun(run)).steps : [];
    const step = steps.findIndex((s) => s.id === g.station);
    return {
      by: `a${seat.id}`,
      key: issue?.key ?? null,
      project: issue?.project ?? orNull(g.agency),
      n: issue?.n ?? orderOf(run?.order)?.n ?? null,
      step: step < 0 ? null : step,
      name: steps[step]?.name ?? stationLabel(g.station),
      title: issue?.title ?? orNull(g.title),
      from: toMs(g.start),
      to: g.live ? null : toMs(g.end),
    };
  };
  const real = (g) => toMs(g?.start) !== null && (g.live || toMs(g.end) > toMs(g.start)); // the exporter's own rule
  const out = live.seats.flatMap((seat) => list(seat?.segments).filter((g) => real(g) && g.station !== "wait").map((g) => entry(seat, g)));
  return out.length || !vm.gap ? out.sort((a, b) => a.from - b.from) : null;
}

function projectsOf({ issues, trees, home, out, lines, issueOf, able }) {
  const ids = [...new Set([...issues.projects.map((p) => p.id), ...out.map((i) => i.project)])];
  return ids.map((id) => {
    const read = issues.projects.find((p) => p.id === id);
    const line = lines.settings(lines.forProject(id));
    const about = home.about?.[id]; // SIA itself has none: its settings do not name its folder, and its goal is in the goal repository
    const look = trees[id]?.answer;
    const place = list(home.places).find((p) => p.id === id);
    return {
      id,
      name: projectLabel(id),
      what: null,
      folder: look?.own?.folder ?? null,
      branch: about?.branch ?? null,
      repo: read?.repo ?? null,
      tests: null,
      lines: line ? [lines.forProject(id)] : [],
      autopilot: line && Boolean((line.picks && (line.kernel_approves || line.keeper_approves)) || list(line.triage_approves).includes(id)),
      merges: line && (line.delivers === "pr" ? "ask" : "sia"),
      goal: { text: about ? about.goal ?? "" : null, conditions: [], repo: id === SIA_ITSELF ? home.goalRepo ?? null : null },
      worktrees: look
        ? [
            ...list(look.own?.trees).filter((t) => !t.gone).map((t) => ({ branch: t.branch, folder: t.folder, changed: t.unsaved, yours: true, issue: null })),
            ...look.runs.filter((r) => r.folder).map((r) => ({ branch: null, folder: r.folder, changed: r.files?.count ?? null, yours: false, issue: issueOf(r.run)?.key ?? null })),
          ]
        : null,
      outside: read?.issues ? read.issues.filter((i) => i.stands.state === "outside").length : null,
      whole: read?.issues ? read.whole : null,
      closedSince: toMs(read?.closedSince),
      at: toMs(read?.at),
      place: place ? { id: place.id, where: place.where } : null,
      can: [...(place && able.ask ? ["ask", ...(able.approve ? ["later"] : [])] : []), ...(able.order ? ["pause"] : []), ...(able.answer ? ["unpause"] : [])],
    };
  });
}

const WHO = { keeper: "The keeper", picking: "SIA's picking agent", triage: "The triage agent" };
const DID = { approved: "Approved", declined: "Declined", closed: "Closed" };

/** One thing that SIA decided alone. `back` is null: SIA takes none of them back from a page. */
function decisionOf({ at, by, did, order, of, run, title, why, said, overruled }, { ofOrder, projectOf, nameOf }) {
  const issue = ofOrder(order);
  const named = [order, issue?.title ?? title].filter(Boolean).join(", ");
  const text =
    did === "answered" ? `Answered a question${named ? ` about ${named}` : ""}${said ? `: “${said}”` : ""}`
    : did === "duplicate" ? `Closed ${named} as the same as ${nameOf(of)}`
    : did === "resumed" ? `Carried on a stopped Run, ${run}`
    : did === "unpaused" ? `Let ${title} take new work again`
    : `${DID[did] ?? did} ${named}`;
  return { at: toMs(at), project: projectOf(order, run), n: orderOf(order)?.n ?? null, key: issue?.key ?? null, by: WHO[by] ?? by, text, why: orNull(why), back: null, taken: overruled };
}

/** What the page says of all of SIA. A plan's use counts only while it is known now, for a program that an agent works with. */
function settingsOf(vm, live, pause, visit) {
  const programs = [...new Set(list(live?.seats).map((s) => s.harness))];
  const resets = ({ harness }) => list(live.capacity).find((c) => c?.harness === harness)?.resets_at ?? "";
  const when = (c) => (resets(c).slice(0, 10) === String(live.generated_at).slice(0, 10) ? formatClock(resets(c)) : formatDateTime(resets(c)));
  const plans = (vm?.capacities ?? []).filter((c) => programs.includes(c.harness) && !c.old).sort((a, b) => b.percent - a.percent);
  const usedUp = plans.filter((c) => c.percent >= 100).sort((a, b) => toMs(resets(a)) - toMs(resets(b)));
  const known = Boolean(vm?.seatsKnown);
  const byItself = known ? programs.length > 0 && programs.every((p) => vm.paused.includes(p)) : null; // after failures in a row
  return {
    running: typeof live?.running === "boolean" ? live.running : null,
    atOnce: known ? list(live.seats).length : null,
    paused: pause ? { by: "you", since: toMs(pause.since), why: pause.why } : byItself && { by: "sia", since: null, why: null },
    stopped: usedUp.length && usedUp.length === programs.length ? { why: `The plan of ${and(usedUp.map((c) => c.harnessLabel))} is used up.`, until: when(usedUp[0]) } : null,
    lastVisit: visit,
    plan: plans.length ? { used: plans[0].percent, resets: when(plans[0]), program: plans[0].harnessLabel } : null,
  };
}

const NOTHING_YET = /^There is no /;

/** What could not be read: [{ what, project, text, since }]. `since` is when it last was, in ms, and null when it never was. What the state holds of it is from then. */
function troubleOf({ issues, inbox, trees, vm, live, facts }) {
  const out = [];
  const add = (what, text, since = null, project = null) => text && !out.some((t) => t.text === text) && out.push({ what, project, text, since });
  add("settings", issues.home);
  if (vm?.oldSince) add("runs", `What SIA does is known as of ${vm.oldSince}. It should be a few seconds old.`, toMs(live.generated_at));
  for (const { text, raw } of vm?.notices ?? []) if (!raw.some((r) => NOTHING_YET.test(r))) add("runs", text);
  if (!vm?.gap) add("runs", issues.runs);
  if (vm && !vm.gap && !facts) add("decided", "What SIA decided alone, and its notes on finished changes, are not in the data.");
  if (inbox.error) add("inbox", `What waits for you could not be read: ${inbox.error}`, inbox.at);
  for (const p of issues.projects) add("approvals", p.approvals);
  for (const [error, of] of Map.groupBy(issues.projects.filter((p) => p.error || !p.at), (p) => p.error)) {
    const names = and(of.map((p) => projectLabel(p.id)));
    add("issues", error ? `The issues of ${names} could not be read: ${error}` : `The issues of ${names} are not read yet.`, toMs(of[0].at), of.length === 1 ? of[0].id : null);
  }
  for (const [id, look] of Object.entries(trees)) {
    if (look.error) add("folders", `The folders of ${projectLabel(id)} could not be read: ${look.error}`, look.at, id);
    add("folders", look.answer?.own?.problem, null, id);
  }
  return out;
}
