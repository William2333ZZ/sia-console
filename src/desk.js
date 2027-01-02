// Pure functions: everything that SIA records, as one state for a page: the projects, their issues and where each one stands, the
// Lines, the work on them, and what SIA decided alone. docs/design.md has its shape. The facts come from the server's own answers, which
// the server gathers (server/desk.py) and src/state.js puts together. null is "not known"; [] and "" are "none". What cannot be read is told in `trouble`.
import { formatClock, formatDateTime, harnessLabel, toMs } from "./model.js";
import { SIA_ITSELF, projectLabel } from "./projects.js";
import { standing } from "./issues.js";
import { KERNEL_LINE, NO_LINE, OVER, linesOf, runsIn, viewOf, visitsOf } from "./desk-lines.js";
import { and, askedBy, handedUpAs, issueView, waitingAlone } from "./desk-issue.js";
import { DOES } from "./now.js";
import { orderOf, ranked } from "./work.js";
import { NO_TESTS, isFolder, isHere, isOwn } from "./waiting.js";

const list = (v) => (Array.isArray(v) ? v : []);
const orNull = (text) => text || null;

const isAbout = (item, order, run) => (item.order !== null && item.order === order) || (item.run !== null && item.run === run);

/** A Run as an issue, where no list has one for it: GitHub could not be read, or SIA works on something without an issue. */
function issueOfRun(run, items) {
  const about = items && items.filter((it) => isAbout(it, run.order, run.id));
  const known = about?.length || items?.every((it) => it.run !== null); // an item without a Run may be about this one
  const over = OVER.includes(run.state);
  return {
    order: orNull(run.order), number: orderOf(run.order)?.n ?? null, title: run.title, body: null, whole: null, labels: [], author: null, opened: null, closed: over ? run.ended : null, url: orNull(run.url), from: null, approved: null,
    run: { id: run.id, state: run.state },
    stands: standing({ open: !over, closedAs: null, labels: [], seen: true, approval: null, held: null, run, items: known ? about : null }),
  };
}

/**
 * Everything that the lists of issues hold and SIA has a part in, and the Runs that are in none of them: [{ project, issue }]. Of the
 * ones that are over only the last of an Order that did the work, where there is no list to say more.
 */
function allIssues(issues, runs, items, orders) {
  const lists = issues.projects.flatMap((p) => list(p.issues).map((issue) => ({ project: p.id, issue })));
  const has = (r) => lists.some(({ issue }) => issue.run?.id === r.id || (r.order && issue.order === r.order));
  const did = (r) => r.state === "succeeded" && orders.some((o) => o.run === r.id) && issues.projects.some((p) => p.id === r.agency && !p.issues);
  const others = [...runs.values()].filter((r) => !r.picking && (!OVER.includes(r.state) || did(r)) && !has(r));
  return [...lists.filter(({ issue }) => issue.stands.state !== "outside"), ...others.map((r) => ({ project: r.agency || null, issue: issueOfRun(r, items) }))];
}

/** SIA takes no issues for a project that it does not work on any more. Since when is not recorded. */
const NOT_CONNECTED = { since: null, repo: null, why: null, settledBy: "" };
const NO_PROJECT = "Which project this belongs to is not known.";
/** Belongs to nobody that the data names, so it is shown with SIA itself, and says so. */
const placed = (project) => (project ? { project } : { project: SIA_ITSELF, unsure: NO_PROJECT });

/**
 * The state of the page. What it takes:
 *   issues  what issuesOf() in src/state.js says of the issues
 *   live    live.json, or null
 *   inbox   { items, handedUp, advice, error, at } of what waits; items: null when they are not known, `at` when they were read last
 *   trees   by project: { answer, error, at }, the last look at its folders (tools/worktrees.py), when there was one
 *   pulls   { known, error, at }: what became of the pull requests that SIA left to the person, as far as GitHub said it. `known` is by address:
 *           { state, at, fits, checks }, and with an error it is from `at`
 *   home    { local, places, about, goalRepo } as server/home.py reads them, with `command`, what a person types where a text says `sia`,
 *           `setup`, why no command can run yet, `chooser`, whether this computer has a window for choosing a folder, and `trying`, the
 *           projects whose tests SIA tries right now
 *   pause   { since, why } while the person's own pause lasts, or null
 *   doing   { at, runs, closed, tests, held, bring, heard }, what goes on in each Run at work, when SIA was asked for that, the projects of which it
 *           takes no issues now, what came of the tests of the others, the programs that get no new work, the finished Runs whose change is not in
 *           the person's folder yet, and when it said all but the first, in ms (server/doing.py)
 *   able    what the console can have this home's SIA do, { ask, answer, order, connect }, and `open`, whether it can show a folder. What is not in it is in no `can`
 *   visit   when the person looked last, now: both in ms
 */
export function desk({ issues, live, inbox, trees = {}, pulls = { known: {}, error: null, at: null }, home, pause = null, able = {}, doing = { at: null, runs: {}, closed: null, tests: null, held: null, bring: null, heard: null }, visit = null, now }) {
  const vm = viewOf(live, now);
  const runs = runsIn(live, vm, pulls.known), lines = linesOf(live, vm, runs), facts = live?.desk ?? null;
  const all = allIssues(issues, runs, inbox.items, list(live?.orders));
  const titles = new Map(all.map(({ issue }) => [issue.order, issue.title]));
  const nameOf = (order) => (titles.get(order) ? `${order}, ${titles.get(order)}` : order);

  /** Whether SIA works on this project still. null: this home does not say. */
  const isConnected = (id) => issues.projects.find((p) => p.id === id)?.connected ?? (issues.projects.some((p) => p.connected) ? false : null);
  /** Why SIA takes no issues for this project now. null: it takes them. */
  const closedOf = (project) => doing.closed?.find((c) => c.name === project) ?? (isConnected(project) === false ? NOT_CONNECTED : null);
  const toBring = (id) => doing.bring?.find((b) => b.name === id);
  /** Whether this project is a folder on this computer: its settings say so. Of one that SIA has no settings of any more, the home's own issues do. */
  const isFolderHere = (id, repo = home.about?.[id]?.repo) => id !== SIA_ITSELF && (repo ? isHere(repo) : home.local === true);
  /** Where a change of this project goes when that is no pull request and not SIA itself: into SIA's own copy, and from there into the person's folder. `left`: the
   *  Runs whose change is not in that folder. null: SIA does not say, or knows no folder, or cannot read it. `stuck`: those of them that do not fit there any more. `out`: those whose change is not there as SIA
   *  made it, and SIA offers it no more. null: it goes elsewhere. */
  const copyOf = (id) => {
    if (!isFolderHere(id)) return null;
    const { runs, along, stuck, leftOut } = toBring(id) ?? { runs: [], along: [], stuck: [], leftOut: [] }, known = doing.bring && runs && isFolder(home.about?.[id]?.folder ?? "");
    return { heard: doing.heard, left: known ? [...runs, ...along, ...stuck.map((x) => x.run)] : null, stuck: known ? stuck.map((x) => x.run) : [], out: known ? leftOut : [] };
  };
  const open = new Set(inbox.items ?? []), handedUp = list(inbox.handedUp), leftOf = (order) => order && handedUp.find((m) => m.order === order);
  const shown = all.map(({ project, issue }) => {
    const item = [...open].find((it) => isAbout(it, issue.order, issue.run?.id));
    open.delete(item);
    const place = placed(project);
    return { ...issueView({ project: place.project, issue, item, left: leftOf(issue.order), runs, lines, facts, look: trees[project]?.answer, able: { ...able, resume: able.answer && live?.running !== false }, nameOf, off: closedOf(place.project) !== null, copy: copyOf(place.project) }), ...(place.unsure && { unsure: place.unsure }) };
  });

  const ofOrder = (order) => shown.find((i) => order && i.label === order) ?? null;
  /** The project of something that SIA wrote down with an Order, a Run, or neither. null: the records do not say. */
  const projectOf = (order, run) => runs.get(run)?.agency || ofOrder(order)?.project || [...runs.values()].find((r) => order && r.order === order)?.agency || orderOf(order)?.queue || (order || run ? null : SIA_ITSELF);
  const waiting = [ // a damaged record may have no number, and there may be several
    ...[...open].map((item, k) => {
      const [need, place] = [askedBy(item), placed(projectOf(item.order, item.run))];
      return waitingAlone({ can: able.answer && need.item.takes.length ? ["answer"] : [], key: `item:${item.n || `none-${k}`}`, label: item.order ?? "", n: orderOf(item.order)?.n ?? null, title: item.kind === "question" ? need.text.split("\n")[0] : item.about || need.text, since: toMs(facts?.asked?.[item.n]), need, line: lines.forProject(place.project), ...place });
    }),
    ...handedUp.filter((m) => !all.some(({ issue }) => issue.order && issue.order === m.order && issue.stands.state !== "not-known")).map((m, k) => {
      const need = handedUpAs(m);
      return waitingAlone({ key: `matter:${m.number || `none-${k}`}:${m.at}`, title: need.text, since: toMs(m.at), need, line: lines.forProject(SIA_ITSELF), project: SIA_ITSELF });
    }),
  ];

  const out = ranked([...shown, ...waiting].map((i) => ({ ...i, advice: adviceOn(i, list(inbox.advice)) })));
  /** The entry for the issue that a Run is about, or null when the state has none. */
  const issueOf = (run) => out.find((i) => i.key === `run:${run}` || (i.label && i.label === runs.get(run)?.order)) ?? null;
  const work = workOf({ live, vm, runs, lines, issueOf });
  const total = live?.run_stats?.total ?? null;
  return {
    now,
    projects: projectsOf({ issues, trees, home, out, lines, facts, issueOf, isFolderHere, isOver: (run) => runs.get(run)?.state !== "running", able, isConnected, closedOf, testsOf: (id) => doing.tests?.find((t) => t.name === id), bringOf: (id) => copyOf(id) && toBring(id) }),
    lines: lines.all.filter((l) => ![KERNEL_LINE, NO_LINE].includes(l.id) || [...out, ...(work ?? [])].some((x) => x.line === l.id)),
    work,
    workWhole: work && (total === null ? !vm.gap : runs.size >= total),
    issues: out,
    here: hereOf(doing, issueOf),
    decided: list(facts?.alone).map((d) => decisionOf(d, { ofOrder, projectOf, nameOf })),
    settings: settingsOf(vm, live, pause, visit, doing.held ?? null),
    home: { command: home.command ?? null, setup: home.setup ?? null, local: home.local ?? null, chooser: home.chooser === true, viewOnly: null },
    found: [],
    trouble: troubleOf({ issues, inbox, trees, pulls, about: home.about, vm, live, facts }),
  };
}

/** What SIA would answer to what waits here: of its item, or of an Order that waits for a yes without one. What does not wait any more has none, and to a question that wants words a yes is no answer. */
function adviceOn({ label, state, need }, all) {
  const a = need?.item ? need.item.takes.includes("reject") && all.find((x) => x.item === need.item.n) : need || state === "suggested" ? label && all.find((x) => x.item === null && x.order === label) : null;
  return a ? { answer: a.answer, why: a.why, alone: a.alone, at: toMs(a.at) } : null;
}

/** The way of every Run over its Line, the oldest visit first. docs/design.md has what each entry says. null: not known. */
function workOf({ live, vm, runs, lines, issueOf }) {
  if (!vm || !Array.isArray(live.runs)) return null;
  const out = [...runs.values()].filter((r) => !r.picking).flatMap((run) => {
    const issue = issueOf(run.id), line = lines.all.find((l) => l.id === lines.forRun(run));
    const about = { line: line.id, run: run.id, way: issue?.key ?? (run.order || `run:${run.id}`), key: issue?.key ?? null, project: issue?.project ?? orNull(run.agency), n: issue?.n ?? orderOf(run.order)?.n ?? null, title: orNull(issue?.title ?? run.title) };
    return visitsOf(run, line.steps).map(({ step, from, to, wait, out, why }) => ({ ...about, step, from, to, wait, out, why }));
  });
  return out.length || !vm.gap ? out.sort((a, b) => a.from - b.from) : null;
}

/** What goes on now, by the key of the issue. What SIA said before the issue came to its station is about the one before. A newer SIA can have a
 *  word for a step that the page does not know. */
const hereOf = ({ at, runs }, issueOf) => Object.fromEntries(Object.entries(runs).flatMap(([run, news]) => {
  const issue = issueOf(run), known = (steps) => steps.map((x) => (Object.hasOwn(DOES, x.does) ? x : { ...x, does: "other" }));
  return issue?.state === "working" && at >= issue.stepSince ? [[issue.key, { ...news, going: known(news.going), last: known(news.last) }]] : [];
}));

/** SIA's own goal, with the list of what is so once it is reached. null: the version of SIA that is in use has no list that can be read. */
const ownGoal = (goal, repo) => ({ text: orNull(goal?.text), repo, groups: goal?.groups ?? null, conditions: goal?.conditions?.map(({ by_a_run, ...c }) => ({ ...c, byRun: by_a_run })) ?? null });

/** What SIA is asked with to connect a project again: its repository on GitHub, or for a folder on this computer (`here`) the folder, or SIA's own name for it. */
const targetOf = ({ folder, repo }, here) => (here ? folder ?? (isOwn(repo ?? "") ? repo : null) : repo) ?? null;

/** The issues that these Runs did, each once: [{ key, title }]. Of a Run that the page has no more both are null. */
function changesOf(runs, out, issueOf) {
  const issues = runs.map((run) => out.find((i) => i.changedBy === run) ?? issueOf(run));
  return issues.filter((i, k) => !i || issues.indexOf(i) === k).map((i) => ({ key: i?.key ?? null, title: i?.title ?? null }));
}

function projectsOf({ issues, trees, home, out, lines, facts, issueOf, isFolderHere, isOver, able, isConnected, closedOf, testsOf, bringOf }) {
  const ids = [...new Set([...issues.projects.map((p) => p.id), ...out.map((i) => i.project)])];
  return ids.map((id) => {
    const read = issues.projects.find((p) => p.id === id);
    const line = lines.settings(lines.forProject(id));
    const about = home.about?.[id]; // SIA itself has none: its settings do not name its folder, and its goal is in the goal repository
    const look = trees[id]?.answer;
    const folderGone = look?.own && look.own.folder === (about?.folder ?? null) ? look.own.gone === true : null; // a look at the one from before says nothing
    const place = list(home.places).find((p) => p.id === id), closed = closedOf(id), tests = testsOf(id), trying = list(home.trying).includes(id), bring = bringOf(id);
    return {
      id,
      name: projectLabel(id),
      connected: isConnected(id),
      what: null,
      folder: look?.own?.folder ?? null,
      folderGone,
      branch: about?.branch ?? look?.own?.branch ?? null,
      repo: read?.repo ?? null,
      target: about ? targetOf(about, isFolderHere(id)) : null,
      check: about?.check ?? null,
      saves: about?.saves ?? null,
      tests: about?.check !== NO_TESTS && (tests || trying) ? { trying, passed: tests?.passed ?? null, says: tests?.says ?? "", notes: tests?.notes ?? [], at: tests?.at ?? null } : null,
      // the records can say a few seconds longer that a Run is at work: until they know better its change stands there, and not here too
      bring: bring ? { changes: bring.runs && changesOf(bring.runs.filter(isOver), out, issueOf), along: changesOf(bring.along, out, issueOf), stuck: bring.stuck.map((x) => ({ ...changesOf([x.run], out, issueOf)[0], ...x, buildsOn: changesOf(x.buildsOn, out, issueOf) })), branch: bring.branch, command: bring.command } : null,
      lines: line && isConnected(id) !== false ? [lines.forProject(id)] : [],
      autopilot: line && Boolean((line.picks && (line.kernel_approves || line.keeper_approves)) || list(line.triage_approves).includes(id)),
      autopilotWithGoal: line && list(line.triage_waits_for_goal).includes(id), // it has none yet, and with one SIA would start work there by itself
      merges: line && (isFolderHere(id) ? "copy" : line.delivers === "copy" ? null : line.delivers === "pr" ? "ask" : "sia"), // a Line can have projects of both kinds, and the data can be from before this one was connected
      goal: id === SIA_ITSELF ? ownGoal(facts?.goal, home.goalRepo ?? null) : { text: about ? about.goal ?? "" : null, repo: null, groups: [], conditions: [] },
      worktrees: look
        ? [
            ...list(look.own?.trees).filter((t) => !t.gone).map((t) => ({ branch: t.branch, from: null, to: null, folder: t.folder, changed: t.unsaved, atLeast: false, ahead: t.ahead ?? null, last: t.at ? { at: toMs(t.at), says: t.subject } : null, yours: true, issue: null })),
            ...look.runs.filter((r) => r.folder).map((r) => ({ branch: null, from: r.from?.branch ?? (r.from?.version ? `version ${r.from.version}` : null), to: r.to ?? null, folder: r.folder, changed: r.files?.count || (r.files?.whole ? 0 : null), atLeast: r.files?.whole === false, ahead: null, last: null, yours: false, issue: issueOf(r.run)?.key ?? null })),
          ]
        : null,
      moreTrees: look?.own?.more ?? 0,
      outside: read?.issues ? read.issues.filter((i) => i.stands.state === "outside").length : null,
      whole: read?.issues ? read.whole : null,
      closedSince: toMs(read?.closedSince),
      at: toMs(read?.at),
      place: place ? { id: place.id, where: place.where } : null,
      closed: closed && { since: closed.since, repo: closed.repo, why: closed.why, settledBy: closed.settledBy },
      can: [...(place && able.ask ? ["ask", ...(able.answer && !closed ? ["later"] : [])] : []), ...(able.order ? ["pause"] : []), ...(able.answer ? ["unpause"] : []), ...(about && able.connect ? ["connect"] : []), ...(about?.folder && able.open && !folderGone ? ["open"] : [])],
    };
  });
}

const DID = { approved: "Approved", declined: "Declined", closed: "Closed" };

/** One thing that SIA decided alone. `back` is null: SIA takes none of them back from a page. */
function decisionOf({ at, did, order, of, run, title, why, said, overruled }, { ofOrder, projectOf, nameOf }) {
  const issue = ofOrder(order);
  const named = [order, issue?.title ?? title].filter(Boolean).join(", ");
  const text =
    did === "answered" ? `Answered a question${named ? ` about ${named}` : ""}${said ? `: “${said}”` : ""}`
    : did === "duplicate" ? `Closed ${named} as the same as ${nameOf(of)}`
    : did === "resumed" ? `Carried on a stopped Run, ${run}`
    : did === "unpaused" ? "Let a program that had failed take new work again"
    : `${DID[did] ?? did} ${named}`;
  return { at: toMs(at), project: projectOf(order, run), n: orderOf(order)?.n ?? null, key: issue?.key ?? null, text, why: orNull(why), back: null, taken: overruled };
}

/** A time in ms as SIA writes its own: the hour of this place. */
const isoHere = (at) => new Date(at - new Date(at).getTimezoneOffset() * 60000).toISOString();

/**
 * What the page says of all of SIA. A plan's use counts only while it is known now, for a program that does work here. `held` is what SIA says of its
 * programs that get no new work. Without it the records still tell which they are, and as a rule it is because their Runs failed in a row.
 */
function settingsOf(vm, live, pause, visit, held) {
  const programs = [...new Set(list(live?.seats).map((s) => s.harness))];
  const resets = ({ harness }) => list(live.capacity).find((c) => c?.harness === harness)?.resets_at ?? "";
  const when = (time) => (time.slice(0, 10) === String(live.generated_at).slice(0, 10) ? formatClock(time) : formatDateTime(time));
  const plans = (vm?.capacities ?? []).filter((c) => programs.includes(c.harness) && !c.old).sort((a, b) => b.percent - a.percent);
  const usedUp = plans.filter((c) => c.percent >= 100).sort((a, b) => toMs(resets(a)) - toMs(resets(b)));
  const known = Boolean(vm?.seatsKnown);
  const holds = (p) => (held ? held.find((h) => h.name === p) : vm.paused.includes(p) && { kind: "failures", why: null, until: null });
  const back = known ? programs.map(holds) : [], all = back.every(Boolean); // whether none of them gets new work
  const failed = all && back.find((h) => h.kind === "failures"), limit = all && back.every((h) => h.until !== null) && back.toSorted((a, b) => a.until - b.until)[0];
  return {
    running: typeof live?.running === "boolean" ? live.running : null,
    refused: live?.running === false ? live.refused || null : null,
    atOnce: known ? list(live.seats).length : null,
    programs: known ? [...new Set(programs.map(harnessLabel))].filter(Boolean) : null,
    paused: pause ? { by: "you", since: toMs(pause.since), why: pause.why } : !known ? null : failed ? { by: "sia", since: null, why: failed.why } : false,
    stopped: usedUp.length && usedUp.length === programs.length ? { why: usedUp.length > 1 ? "All plans that SIA works with are used up." : "The plan that SIA works with is used up.", until: when(resets(usedUp[0])) }
      : limit ? { why: limit.why, until: when(isoHere(limit.until)) } : null,
    loggedOut: all && !failed && back.some((h) => h.kind === "login"),
    held,
    lastVisit: visit,
    plan: plans.length ? { used: plans[0].percent, resets: when(resets(plans[0])), program: plans[0].harnessLabel } : null,
  };
}

const NOTHING_YET = /^There is no /;

/** What could not be read: [{ what, project, text, since, soon }]. `since` is when it last was, in ms, and null when it never was. What the state holds of it is from then. `soon`: nothing failed, the first look is under way. */
function troubleOf({ issues, inbox, trees, pulls, about, vm, live, facts }) {
  const out = [];
  const add = (what, said, since = null, project = null, soon = false) => {
    const text = said && (/[.!?…]$/.test(said) ? said : `${said}.`);
    if (text && !out.some((t) => t.text === text)) out.push({ what, project, text, since, ...(soon && { soon }) });
  };
  add("settings", issues.home);
  if (vm?.old) add("runs", "No news of SIA's work has come for a while.", toMs(live.generated_at));
  for (const { text, raw } of vm?.notices ?? []) if (!raw.some((r) => NOTHING_YET.test(r))) add("runs", text);
  if (!vm?.gap) add("runs", issues.runs);
  if (vm && !vm.gap && !facts) add("decided", "What SIA decided alone, and its notes on finished changes, are not in the data.");
  if (inbox.error) add("inbox", `What waits for you could not be read: ${inbox.error}`, inbox.at);
  for (const p of issues.projects) add("approvals", p.approvals);
  for (const [error, of] of Map.groupBy(issues.projects.filter((p) => p.error || !p.at), (p) => p.error)) {
    const names = and(of.map((p) => projectLabel(p.id)));
    add("issues", error ? `The issues of ${names} could not be read: ${error}` : `Reading the issues of ${names}…`, toMs(of[0].at), of.length === 1 ? of[0].id : null, !error);
  }
  if (!issues.projects.some((p) => p.error && pulls.error?.endsWith(p.error))) add("pulls", pulls.error, pulls.at); // what keeps the issues away is said once
  for (const [id, look] of Object.entries(trees)) {
    if (look.error) add("folders", `The folders of ${projectLabel(id)} could not be read: ${look.error}`, look.at, id);
    const own = look.answer?.own, before = own?.gone && about?.[id] && own.folder !== about[id].folder; // SIA knows another folder by now
    if (own?.problem && !before) add("folders", `${projectLabel(id)}: ${own.problem}`, null, id);
  }
  return out;
}
