// Pure functions: one issue as desk.js shows it, and what waits for the person. docs/design.md has the shape.
import { NO_DELIVERY, formatSpan, stationLabel, toMs } from "./model.js";
import { takesOf } from "./waiting.js";
import { noteOf, questionOf } from "./forms.js";
import { KERNEL_LINE, NO_LINE, OVER, isStep, stepOf } from "./desk-lines.js";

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
  return atWork ? ["working", "Whether SIA goes on with it by itself is not known."] : ["suggested", "What SIA did for it could not be read. It may be in work, or approved."];
}

/** [state, unsure]. An item of the inbox about it comes before all else. */
function stateOf(issue, run, item) {
  const { stands } = issue;
  if (item) return ["needs", null];
  if (stands.state === "not-known") return guessed(stands, issue.run && !OVER.includes(issue.run.state));
  if (stands.state === "done" && run?.toMerge) return ["needs", "Whether you merged it already is not recorded."];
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

const NO_NEED = { text: null, options: [], lean: null, why: null, tried: null, suggest: null, whole: null, marked: false, item: null, run: null, pull: null };
const STARTS_WORK = ["order", "follow_up"];

/** An open item of the inbox. `whole` is all of its text and `why` keeps every line break: a click answers all of it. */
export function askedBy(item) {
  const takes = takesOf(item);
  const need = { ...NO_NEED, kind: "question", whole: item.text, marked: item.marked, item: { n: item.n, digest: item.digest, takes } };
  const advice = item.triage && `What SIA's triage agent, which gives a first opinion, says:\n${item.triage}`;
  if (item.kind === "question") {
    const { text, why, options, lean } = questionOf(item);
    return { ...need, text, options, lean, why: paragraphs([why, advice]) };
  }
  const starts = STARTS_WORK.includes(item.approval);
  return { ...need, text: starts ? "May SIA start this?" : item.about || `Item ${item.n}`, options: !takes.length ? [] : starts ? ["Start it", "Do not start it"] : ["Accept", "Reject"], why: paragraphs([item.text, advice]) };
}

/** A matter that SIA handed up to the person. There is nothing to answer it with. */
export function handedUpAs({ text, marked }) {
  const [first, ...rest] = text.split("\n");
  return { ...NO_NEED, kind: "question", text: first, why: orNull(rest.join("\n").trim()), whole: text, marked: marked === true };
}

/** What a Run asks of the person when no item of the inbox does. `run` is its number, as `sia resume` takes it. `tried`: what the ones before it said last, or null. */
function askedByRun({ state, why }, run, tried) {
  const need = { ...NO_NEED, run: Number(/^a-(\d+)$/.exec(run?.id)?.[1] ?? 0) || null };
  if (state === "not-known") return { ...need, kind: "question" };
  if (state === "done") return { ...need, kind: "review", text: `SIA left ${run.toMerge.name} to you to merge.`, pull: run.toMerge };
  if (why === "kernel-change") return { ...need, kind: "review", text: run?.waitsAs ?? null };
  if (why === "resume") return { ...need, kind: "failed", text: "All its questions are answered. This SIA does one Run at a time, so it goes on only when you resume it in a terminal.", tried: [] };
  return { ...need, kind: "failed", text: orNull(run?.result), tried };
}

/** The moves that the console's server carries out today: `sia answer`, `accept` or `reject` on an item, and `sia resume` on a stopped Run. */
function canDo(need, stands = {}, serial = true) {
  if (need?.item) return need.item.takes.length ? ["answer"] : [];
  return need && stands.state === "needs-you" && stands.why === "stopped" && need.run !== null && !serial ? ["retry"] : [];
}

// ---------- where it comes from, and what came of it ----------

const PICKED = "SIA's picking agent proposed it as the next work.";
const FILED_BY_SIA = { "sia-picked": PICKED, "sia-ticket": "SIA split it off from a larger issue.", "sia-spec": "SIA wrote it as the plan of a larger issue.", "needs-triage": null };
export const FROM_SIA = { who: "sia", why: null, run: null, issue: null, name: null };

/** Whose idea it was. On GitHub SIA files under the name of the owner, so only its records and its labels tell the two apart. */
function originOf(issue, whose, nameOf) {
  if (issue.from) {
    const order = whose?.[issue.from];
    if (!order || order === "picking") return { ...FROM_SIA, why: order ? PICKED : null, run: issue.from };
    return { ...FROM_SIA, why: `SIA saw it while it worked on ${nameOf(order)}.`, run: issue.from, issue: order };
  }
  const label = Object.keys(FILED_BY_SIA).find((l) => issue.labels.includes(l));
  if (label) return { ...FROM_SIA, why: FILED_BY_SIA[label] };
  const owner = /^https:\/\/github\.com\/([^/]+)\//.exec(issue.url ?? "")?.[1];
  if (!issue.author || issue.author.toLowerCase() === owner?.toLowerCase()) return { ...FROM_SIA, who: "you" };
  return { ...FROM_SIA, who: "other", why: `${issue.author} filed it on GitHub.`, name: issue.author };
}

const KINDS = { A: "new", M: "changed", D: "deleted" };
/** The files that a Run at work has changed so far, from the last look at its folder. null: nobody looked, or it is over and its folder may be gone. */
function filesOf(issue, run, look) {
  if (!issue.run) return { files: [], filesWhole: true };
  const files = run && !OVER.includes(run.state) && look?.runs.find((r) => r.run === run.id)?.files;
  if (!files) return { files: null, filesWhole: null };
  return { files: files.list.map(([kind, path]) => ({ path, kind: KINDS[kind] ?? "changed", plus: null, minus: null, what: null, diff: null })), filesWhole: files.whole && files.list.length === files.count };
}

/** That a reviewer passed the change: SIA finishes none without it, on a Line that has one. What they said is in the note. */
function reviewOf(run, line) {
  const reviews = run.visits.filter((v) => line.steps.some((s) => s.id === v.station && s.role === "reviewer")).length;
  return reviews && !run.noDelivery ? { by: run.by, says: null, rounds: reviews } : null;
}

/** What the change is, from the reviewer's note where the data has it. */
function resultOf(run, notes) {
  const said = noteOf(notes?.[run.id]);
  return { ...said, says: said.says ?? (run.noDelivery ? orNull(run.result) : null), notice: null, look: null, link: run.link };
}

const lastWords = (run) => (run.state !== "succeeded" ? run.result || run.stateLabel : run.noDelivery ? NO_DELIVERY[run.noDelivery].run : run.toMerge ? `Left ${run.toMerge.name} to you to merge.` : "Delivered.");

/** What is recorded of it, in the order it happened. `who` is null where nobody wrote down who it was. */
function logOf({ issue, state, from, runs, need, by, line }) {
  const out = [];
  const add = (at, who, text, kind) => at !== null && out.push({ at, who, text, kind });
  add(toMs(issue.opened), from.who, from.who === "you" ? "Asked for this." : from.why ?? "Suggested this.", "state");
  for (const r of runs) {
    add(r.startMs, "sia", "Started.", "state");
    for (const { station, start, end } of r.visits.filter((v) => v.end && isStep(v))) {
      const step = line.steps.find((s) => s.id === station);
      const role = step?.role ?? "sia";
      add(toMs(end), role === "sia" ? "sia" : r.by, `${step?.name ?? stationLabel(station)}: ${formatSpan(toMs(end) - toMs(start))}.`, role === "reviewer" ? "review" : "step");
    }
    if (OVER.includes(r.state)) add(r.endMs, "sia", lastWords(r), "state");
  }
  if (need?.item) add(need.asked, by ?? "sia", need.text, "question");
  add(toMs(issue.closed), state === "done" ? "sia" : null, "Closed.", "state");
  return out.sort((a, b) => a.at - b.at);
}

const STANDS_STILL = { answered: "It has all its answers, and goes on when an agent is free.", paused: "It stopped, and SIA carries it on by itself." };

/**
 * One issue of src/issues.js as the page shows it. `item` is what waits in the inbox about it, or undefined. Of the whole: `runs` by id,
 * `lines` of linesOf(), `facts` the exporter's `desk`, `look` at the project's folders, `serial`, and nameOf(order), an Order with its title.
 */
export function issueView({ project, issue, item, runs, lines, facts, look, serial, nameOf }) {
  const { stands } = issue;
  const run = runs.get(issue.run?.id) ?? null;
  const [state, unsure] = stateOf(issue, run, item);
  const line = lines.all.find((l) => l.id === (run ? lines.forRun(run) : issue.run ? NO_LINE : lines.forProject(project)));

  const mine = issue.order ? [...runs.values()].filter((r) => r.order === issue.order && !r.picking).sort((a, b) => a.startMs - b.startMs) : [run];
  const tries = facts && issue.order ? Object.values(facts.whose).filter((order) => order === issue.order).length : null;
  const earlier = mine.filter((r) => r !== run);
  const tried = tries !== null && earlier.length === tries - 1 ? earlier.map((r) => r.result) : null; // a page must not show some of them as all
  const asked = item ? toMs(facts?.asked?.[item.n]) : null;
  const need = state !== "needs" ? null : item ? askedBy(item) : askedByRun(stands, run, tried);

  const from = originOf(issue, facts?.whose, nameOf);
  const wait = run?.visits.findLast((v) => v.station === "wait" && !v.end);
  const doneAt = state === "done" ? run?.endMs ?? toMs(issue.closed) : null;
  const since = { suggested: toMs(issue.opened), queued: toMs(issue.approved), working: run?.startMs, needs: asked ?? toMs(wait?.start) ?? run?.endMs ?? toMs(run?.visits.at(-1)?.end), done: doneAt, dropped: toMs(issue.closed) }[state];

  const at = stepOf(run, line);
  const judged = need?.kind === "review";
  if (state === "done" || judged) Object.assign(at, { step: Math.max(0, line.steps.length - (judged ? 1 : 0)), stepSince: null });
  return {
    key: issue.order ?? `run:${issue.run.id}`,
    label: issue.order ?? "",
    n: issue.number,
    project,
    title: issue.title,
    url: issue.url,
    state,
    since: since ?? null,
    begun: run?.startMs ?? null,
    doneAt,
    can: canDo(need, stands, serial),
    need,
    waitsFor: item ? null : waitsFor(stands, nameOf),
    unsure,
    from,
    ask: issue.body,
    askWhole: issue.whole,
    doneWhen: null,
    serves: null,
    meets: null,
    touches: line.id === KERNEL_LINE ? "SIA's own Kernel" : null,
    line: line.id,
    ...at,
    by: state !== "working" ? null : line.steps[at.step]?.role === "sia" ? "sia" : run?.by ?? null,
    doing: state === "working" && STANDS_STILL[stands.why] ? { [at.step]: [STANDS_STILL[stands.why]] } : null,
    rank: null,
    held: null,
    tries,
    ...filesOf(issue, run, look),
    review: run && (state === "done" || judged) ? reviewOf(run, line) : null,
    result: run && (state === "done" || judged) ? resultOf(run, facts?.notes) : null,
    log: logOf({ issue, state, from, runs: mine.filter(Boolean), need: need && { ...need, asked }, by: run?.by, line }),
  };
}

/** Something that waits and is no issue of any list: a question of SIA's own, or an item about an Order that no list has. */
export const waitingAlone = ({ need, ...more }) => ({
  label: "", n: null, url: null, state: "needs", begun: null, doneAt: null, can: canDo(need), need, waitsFor: null, unsure: null, from: FROM_SIA, ask: need.whole, askWhole: true, doneWhen: null, serves: null, meets: null, touches: null,
  step: 0, stepSince: null, by: null, doing: null, rank: null, held: null, tries: null, files: [], filesWhole: true, review: null, result: null, log: [], ...more,
});
