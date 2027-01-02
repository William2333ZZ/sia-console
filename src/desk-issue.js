// Pure functions: one issue as desk.js shows it, and what waits for the person. docs/design.md has the shape.
import { NO_DELIVERY, formatSpan, stationLabel, toMs } from "./model.js";
import { takesOf } from "./waiting.js";
import { findingsOf, noteOf, notesIn, proposalOf, questionOf, requestOf, servesOf } from "./forms.js";
import { KERNEL_LINE, NO_LINE, OVER, isStep, stepOf, visitsOf } from "./desk-lines.js";
import { BLANK, HAS_ANSWERS, orderOf } from "./work.js";
import { SIA_ITSELF } from "./projects.js";

const orNull = (text) => text || null;
const paragraphs = (texts) => orNull(texts.filter(Boolean).join("\n\n"));
/** "a", "a and b", "a, b and c" */
export const and = (words) => [words.slice(0, -1).join(", "), words.at(-1)].filter(Boolean).join(" and ");

// ---------- where it stands ----------

const STATES = { "needs-you": "needs", "in-progress": "working", done: "done", closed: "dropped", held: "queued", "up-next": "queued", failed: "needs", unsorted: "suggested", "not-approved": "suggested", "on-hold": "suggested" };

/** Where an issue is shown whose standing is not known, and what is not known. What may wait for the person is shown to them. */
function guessed({ why }, atWork) {
  if (why === "inbox") return ["needs", "What waits for you could not be read. It has a question of SIA's for you, or your answer already."];
  if (why === "approvals") return ["suggested", "Whether it is approved could not be read."];
  if (why === "left") return ["suggested", "What waits for you could not be read. SIA may have left this one to you."];
  return atWork ? ["working", "Whether SIA goes on with it by itself is not known."] : ["suggested", "What SIA did for it could not be read. It may be in work, or approved."];
}

/** Where a change stands that SIA left to the person as a pull request, by what became of that. */
const LEFT_TO_MERGE = { open: ["needs", null], merged: ["done", null], closed: ["dropped", "Its pull request was closed and not merged. Who closed it is not recorded."], unknown: ["needs", "Whether you merged it already is not known."] };
/** [state, unsure]. An item of the inbox about it comes before all else. */
function stateOf(issue, run, item) {
  const { stands } = issue;
  if (item) return ["needs", null];
  if (stands.state === "not-known") return guessed(stands, issue.run && !OVER.includes(issue.run.state));
  if (stands.state === "done" && run?.toMerge) return LEFT_TO_MERGE[run.toMerge.state ?? "unknown"];
  const byWhom = stands.state === "closed" && !["not_planned", "duplicate"].includes(stands.why);
  return [STATES[stands.state], byWhom ? `It was closed${stands.why === "completed" ? " as completed" : ""}, and no Run of SIA's did it. Who closed it is not recorded.` : null];
}

function waitsFor({ state, why, on }, nameOf) {
  if (state !== "held") return null;
  if (why === "blocked") return `Waits for ${and(on.map(nameOf))}`;
  if (why === "source") return "Waits until the Run that suggested it is over";
  if (why === "project") return `Waits until the project ${on[0]} is connected to SIA`;
  return "SIA does the issues that it was split into, never this one itself";
}

// ---------- what waits for the person ----------

const NO_NEED = { starts: false, text: null, options: [], why: null, own: [], tried: null, handsOn: false, byHand: null, suggest: null, whole: null, change: null, parts: [], marked: false, item: null, pull: null };
const STARTS_WORK = ["order", "follow_up"];

/** What SIA asks in a request, without the Order that it names after it: the page shows that one. Another Order that it names stays. */
function asksIn({ about, order, n }) {
  const [, asks, named] = /^(.*?\?) (\S*#\d+)(?: “.*”)?$/s.exec(about) ?? [];
  return asks && named === order ? asks : about || `Item ${n}`;
}

const MAY_START = { text: "May SIA start this?", options: ["Start it", "Do not start it"] };

/** An open item of the inbox. A click answers all of it: `whole` is all of its text but for what SIA itself says around it, which is in `own`. `why` keeps every line break. */
export function askedBy(item) {
  const takes = takesOf(item);
  const starts = STARTS_WORK.includes(item.approval);
  const need = { ...NO_NEED, kind: "question", starts, whole: item.text, marked: item.marked, item: { n: item.n, digest: item.digest, takes } };
  if (!takes.length) return { ...handedUpAs(item), item: need.item };
  if (item.kind === "question") {
    const asks = questionOf(item);
    return { ...need, ...asks, marked: false, why: paragraphs([asks.why, item.triage]) };
  }
  const asks = requestOf(item);
  return { ...need, ...asks, change: item.change, marked: item.marked && !asks.own.length, text: starts ? MAY_START.text : asksIn(item), options: starts ? MAY_START.options : ["Accept", "Reject"], why: paragraphs([asks.why, item.triage]) };
}

/** A matter that SIA handed up to the person, or an item that it could not read. There is nothing to answer it with. */
export function handedUpAs({ text, marked }) {
  const [first, ...rest] = text.split("\n");
  return { ...NO_NEED, kind: "question", text: first, why: orNull(rest.join("\n").trim()), whole: text, marked: marked === true };
}

/** Of an issue that SIA left to the person: whether it may start, and why SIA did not say so itself. The reason is an agent's when the keeper gave it. */
const leftToYou = ({ by, why }) => ({ ...NO_NEED, ...MAY_START, kind: "question", starts: true, why: !why ? "SIA left it to you." : by === "keeper" ? `SIA left it to you. Its reason:\n│ ${why}` : `SIA left it to you. ${why}`, marked: true });

/** What a Run asks of the person when no item of the inbox does. `tried`: what the ones before it said last, or null. `byHand`: in how many files of the person's folder SIA found
 *  changes that were not its own before one of them began, or null. */
function askedByRun({ state, why }, run, tried, byHand) {
  if (state === "not-known") return { ...NO_NEED, kind: "question" };
  if (state === "done") return { ...NO_NEED, kind: "review", text: `SIA left ${run.toMerge.name} to you to merge.`, pull: { name: run.toMerge.name, url: run.toMerge.url, fits: run.toMerge.fits ?? null, checks: run.toMerge.checks ?? null } };
  if (why === "kernel-change") return { ...NO_NEED, kind: "review", text: run?.waitsAs ?? null };
  return { ...NO_NEED, kind: "failed", text: orNull(run?.result), tried, handsOn: Boolean(run?.handsOn), byHand };
}

/**
 * What SIA does with an Order, by where it stands: the reason counts before the state. It is the table of `sia approve` and `sia order`
 * in SIA's operator guide. One that waits for another issue is not taken first, whatever its place, so that is not offered.
 */
const MOVES = {
  unsorted: ["accept", "dismiss"], "not-approved": ["accept", "dismiss"], "on-hold": ["accept", "dismiss"],
  "up-next": ["drop", "hold", "first"], held: ["drop", "hold"], spec: ["drop"],
  "in-progress": ["drop", "hold"],
  "needs-you": ["drop"], left: ["accept", "dismiss", "hold"], stopped: ["retry", "drop"], failed: ["retry", "drop"],
  not_planned: ["restore"],
};

/** Of these, what SIA does not do while it takes no issues for the project. In the project's own queue it then closes and opens none either. */
const notNow = (order) => ["accept", "retry", "first", ...(orderOf(order)?.queue ? ["drop", "dismiss", "restore"] : [])];

/** The moves that this home's SIA can take on it now. Each move on an Order counts only for the text that the page shows, so without a text there is none. */
function canDo({ order, stands, digest, closed }, need, partWay, able, off) {
  const known = Boolean(digest) && !(closed && stands.state === "needs-you");
  const starts = partWay === null ? able.answer && known : able.resume;
  const ok = { accept: starts, retry: starts };
  return [...(need?.item?.takes.length && able.answer ? ["answer"] : []), ...(MOVES[stands.why] ?? MOVES[stands.state] ?? []).filter((m) => (ok[m] ?? (able.order && known)) && !(off && notNow(order).includes(m)))];
}

/** The number of the Run that stands part-way, as `sia resume` takes it. null: there is none, and only a new approval starts the work. */
const partWayOf = ({ state, why }, run) => (run?.state === "stopped" && (state === "on-hold" || why === "stopped") ? Number(/^a-(\d+)$/.exec(run?.id)?.[1] ?? 0) || null : null);

// ---------- where it comes from, and what came of it ----------

const PICKED = "SIA chose it as its next work.";
const FILED_BY_SIA = { "sia-picked": PICKED, "sia-ticket": "SIA split it off from a larger issue.", "sia-spec": "SIA wrote it as the plan of a larger issue.", "needs-triage": null };
export const FROM_SIA = { who: "sia", why: null, says: null, run: null, issue: null, name: null };

/**
 * Whose idea it was. On GitHub SIA files under the name of the owner, so only its records and its labels tell the two apart. `why` is how SIA
 * came to it, and `says` the reason that it wrote into what it chose itself.
 */
function originOf(issue, whose, nameOf) {
  const says = proposalOf(issue.body).why;
  if (issue.from) {
    const order = whose?.[issue.from];
    if (!order || order === "picking") return { ...FROM_SIA, why: order ? PICKED : null, says, run: issue.from };
    return { ...FROM_SIA, why: `SIA saw it while it worked on ${nameOf(order)}.`, run: issue.from, issue: order };
  }
  const label = Object.keys(FILED_BY_SIA).find((l) => issue.labels.includes(l));
  if (label) return { ...FROM_SIA, why: FILED_BY_SIA[label], says: label === "sia-picked" ? says : null };
  const owner = /^https:\/\/github\.com\/([^/]+)\//.exec(issue.url ?? "")?.[1];
  if (!issue.author || issue.author.toLowerCase() === owner?.toLowerCase()) return { ...FROM_SIA, who: "you" };
  return { ...FROM_SIA, who: "other", why: `${issue.author} filed it on GitHub.`, name: issue.author };
}

/** The findings of a review are called by the first one: what they are called together is often only "Follow-ups". Where one repository
 *  has the issues of several projects, SIA writes the project before the title. The page says it beside the title. */
function titleOf({ title: full, body, from }, project) {
  const title = full.startsWith(`[${project}] `) ? full.slice(project.length + 3) : full;
  const [first, ...more] = from ? findingsOf(body) : [];
  return first ? first.replace(/[.\u3002]$/, "") + (more.length ? `, and ${more.length} more` : "") : title;
}

const KINDS = { A: "new", M: "changed", D: "deleted" };
/** The files that a Run at work has changed so far, from the last look at its folder. null: nobody looked, or it is over and its folder may be gone. */
function filesOf(issue, run, look) {
  if (!issue.run) return { files: [], filesWhole: true };
  const files = run && !OVER.includes(run.state) && look?.runs.find((r) => r.run === run.id)?.files;
  if (!files) return { files: null, filesWhole: null };
  return { files: files.list.map(([kind, path]) => ({ path, kind: KINDS[kind] ?? "changed", plus: null, minus: null, what: null, diff: null })), filesWhole: files.whole && files.list.length === files.count };
}

/** That the change passed a review: SIA finishes none without it, on a Line that has one. What it said is in the note. */
function reviewOf(run, line, reviews) {
  const way = visitsOf(run, line.steps), rounds = Math.max(0, ...reviews.map((id) => way.filter((v, k) => v.station === id && way[k - 1]?.station !== id).length));
  return rounds && !run.noDelivery ? { says: null, rounds } : null;
}

/** What the change is, from the note that was written at the review, where the data has it. */
function resultOf(run, notes) {
  const said = noteOf(notes?.[run.id]);
  return { ...said, says: said.says ?? (run.noDelivery ? orNull(run.result) : null), notice: null, look: null, link: run.link };
}

/** Where the change of this Run went: `copy`, or null, as of one that is a pull request. That holds also once its project is off SIA, or a folder has its name. */
const copyFor = (run, copy) => (run?.toMerge || /\/pull\/\d/.test(run?.link?.url ?? "") ? null : copy);

const lastWords = (run, copy) => (run.state !== "succeeded" ? run.result || run.stateLabel : run.noDelivery ? NO_DELIVERY[run.noDelivery].run : run.toMerge ? `Left ${run.toMerge.name} to you to merge.` : copy ? "Put the change into its own copy of the project." : "Delivered.");

/** What is recorded of it, in the order it happened. `who` is null for what happened at a station, and where nobody wrote down who it was. */
function logOf({ issue, state, from, runs, need, line, reviews, copy }) {
  const out = [];
  const add = (at, who, text, kind) => at !== null && out.push({ at, who, text, kind });
  const came = from.who === "you" ? "Asked for this." : from.why ?? "Suggested this.";
  add(toMs(issue.opened), from.who, from.who === "sia" ? came.replace(/^SIA (.)/, (_, c) => c.toUpperCase()) : came, "state"); // the page names SIA before it
  for (const r of runs) {
    add(r.startMs, "sia", "Started.", "state");
    for (const visit of r.visits.filter((v) => v.end && isStep(v))) {
      const { station, start, end, why } = visit, name = line.steps.find((s) => s.id === station)?.name ?? stationLabel(station);
      const back = visit === r.visits.at(-1) ? "" : " sent it back"; // after the last time there is no way back, and the Run ends there
      add(toMs(end), null, why ? `${name}${back}: ${why}` : `${name}: ${formatSpan(toMs(end) - toMs(start))}.`, reviews.includes(station) ? "review" : "step");
    }
    if (OVER.includes(r.state)) add(r.endMs, "sia", lastWords(r, copyFor(r, copy)), "state");
    if (r.toMerge?.at) add(toMs(r.toMerge.at), null, r.toMerge.state === "merged" ? `Merged ${r.toMerge.name}.` : `Closed ${r.toMerge.name} without merging it.`, "state");
  }
  if (need?.item || need?.starts) add(need.asked, "sia", need.text, "question");
  add(toMs(issue.closed), state === "done" ? "sia" : null, "Closed.", "state");
  return out.sort((a, b) => a.at - b.at);
}

const STANDS_STILL = { answered: HAS_ANSWERS, paused: "It stopped, and SIA carries it on by itself.", settles: "It did not work. SIA decides what comes next." };

/**
 * One issue of src/issues.js as the page shows it. `item` is what waits in the inbox about it, or undefined, and `left` what the inbox says of an
 * issue that SIA left to the person. Of the whole: `runs` by id,
 * `lines` of linesOf(), `facts` the exporter's `desk`, `look` at the project's folders, `able` as desk() has it, with `resume`,
 * nameOf(order), an Order with its title, `off`: SIA takes no issues for the project now, and `copy`: { heard, left, stuck, out } of desk(), or null.
 */
export function issueView({ project, issue, item, left, runs, lines, facts, look, able, nameOf, off, copy }) {
  const { stands } = issue;
  const run = runs.get(issue.run?.id) ?? null;
  const [state, unsure] = stateOf(issue, run, item);
  const begins = !issue.run || (run?.state === "running" && run.agency === ""); // the first seconds of a Run: its records do not say yet whose work it is
  const line = lines.all.find((l) => l.id === (begins ? lines.forProject(project) : run ? lines.forRun(run) : NO_LINE));

  const mine = issue.order ? [...runs.values()].filter((r) => r.order === issue.order && !r.picking).sort((a, b) => a.startMs - b.startMs) : [run];
  const tries = facts && issue.order ? Object.values(facts.whose).filter((order) => order === issue.order).length : null;
  const earlier = mine.filter((r) => r !== run);
  const tried = tries !== null && earlier.length === tries - 1 ? earlier.map((r) => r.result) : null; // a page must not show some of them as all
  const isLeft = state === "needs" && !item && stands.why === "left";
  const asked = item ? toMs(facts?.asked?.[item.n]) : isLeft ? toMs(left.at) : null;
  const need = state !== "needs" ? null : item ? askedBy(item) : isLeft ? leftToYou(left) : askedByRun(stands, run, tried, mine.findLast((r) => r?.byHand)?.byHand ?? null);
  const partWay = partWayOf(stands, issue.run);
  // The try that did not work, while SIA tries once more by itself
  const failedOnce = (["queued", "working"].includes(state) && mine.find((r) => r?.id === issue.again)) || null;

  const from = originOf(issue, facts?.whose, nameOf);
  const wait = run?.visits.findLast((v) => v.station === "wait" && !v.end);
  const over = toMs(run?.toMerge?.at), doneAt = state === "done" ? over ?? run?.endMs ?? toMs(issue.closed) : null;
  const since = { suggested: toMs(issue.held) ?? toMs(issue.opened), queued: failedOnce?.endMs ?? toMs(issue.approved), working: run?.startMs, needs: asked ?? toMs(wait?.start) ?? run?.endMs ?? toMs(run?.visits.at(-1)?.end), done: doneAt, dropped: over ?? toMs(issue.closed) }[state];

  const nothing = Boolean(run?.noDelivery), changedBy = need?.pull || (state === "done" && !nothing) ? issue.run?.id ?? null : null, its = copyFor(run, copy), leftOut = its?.out.includes(changedBy) ?? false;
  const at = stepOf(run, line), reviews = lines.reviewsOn(line.id);
  const judged = need?.kind === "review";
  // Somebody else can end their issue with the same words that SIA writes around a person's, so there they stay in the text
  const asks = issue.body && (issue.approved || issue.run) && from.who !== "other" ? notesIn(issue.body) : { text: issue.body, notes: [] };
  if (state === "done" || judged) Object.assign(at, { step: Math.max(0, line.steps.length - (judged ? 1 : 0)), stepSince: null });
  return {
    key: issue.order ?? `run:${issue.run.id}`,
    label: issue.order ?? "",
    n: issue.number,
    project,
    title: titleOf(issue, project),
    url: issue.url,
    state,
    since: since ?? null,
    begun: run?.startMs ?? null,
    doneAt,
    can: canDo(issue, need, partWay, able, off),
    digest: issue.digest ?? null,
    partWay,
    need,
    lastTry: failedOnce && { why: orNull(failedOnce.result), handsOn: Boolean(failedOnce.handsOn) },
    waitsFor: item ? null : off && state === "queued" && stands.why !== "project" ? `Waits until SIA takes issues for ${project} again` : waitsFor(stands, nameOf),
    unsure,
    from,
    ask: asks.text,
    added: asks.notes,
    askWhole: issue.whole,
    doneWhen: null,
    serves: project === SIA_ITSELF ? servesOf(issue.body) : null,
    meets: null,
    touches: line.id === KERNEL_LINE ? "SIA's own Kernel" : null,
    line: line.id,
    ...at,
    doing: state === "working" && STANDS_STILL[stands.why] ? { [at.step]: [STANDS_STILL[stands.why]] } : null,
    rank: null,
    held: toMs(issue.held),
    first: toMs(issue.first),
    tries,
    ...filesOf(issue, run, look),
    changedBy,
    // The records have the whole second in which a Run ended. What SIA said before that second was over says nothing of its change.
    inFolder: !its?.left || !changedBy || leftOut ? null : its.left.includes(changedBy) ? false : (run ? run.endMs + 1000 : 0) <= its.heard || null,
    stuck: !leftOut && (its?.stuck.includes(changedBy) ?? false),
    leftOut,
    nothing,
    untested: Boolean(run?.untested),
    review: run && (state === "done" || judged) ? reviewOf(run, line, reviews) : null,
    result: run && (state === "done" || judged) ? resultOf(run, facts?.notes) : null,
    log: logOf({ issue, state, from, runs: mine.filter(Boolean), need: need && { ...need, asked }, line, reviews, copy }),
  };
}

/** Something that waits and is no issue of any list: a question of SIA's own, or an item about an Order that no list has. */
export const waitingAlone = ({ need, ...more }) => ({ ...BLANK, state: "needs", need, from: FROM_SIA, ask: need.whole, ...more });
