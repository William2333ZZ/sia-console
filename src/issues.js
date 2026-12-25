// Pure functions: the issues of each project, and where each one stands. The facts come from three places: the list of the issues
// (GitHub, or the home itself), SIA's approvals, and what live.json and the inbox say of its Runs. server/issues.js reads them.
import { isKernelChange } from "./waiting.js";
import { SIA_ITSELF } from "./projects.js";

const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const text = (v) => (typeof v === "string" ? v : "");
const timeOrNull = (v) => (Number.isNaN(Date.parse(text(v))) ? null : v);
const ms = (v) => Date.parse(v ?? "") || 0;
const later = (a, b) => (ms(b) > ms(a) ? b : a);

// Anybody may have written an issue, so its size has a limit here, whatever the source allows.
const TITLE_MAX = 300;
const BODY_MAX = 10000;
const LABEL_MAX = 100;
const LABELS_MAX = 100;
/** How many issues of one project are listed: the ones that changed last. */
export const OPEN_MAX = 100;
export const CLOSED_MAX = 30;

/**
 * One issue as every source of them gives it, cut to its limits. `blockedBy` is what has to be closed first: [{ number, repo, closed }],
 * repo: null for this one. `digest` stands for the title and the text before they were cut.
 */
export function newIssue(raw) {
  const body = text(raw.body);
  return {
    number: raw.number,
    title: text(raw.title).slice(0, TITLE_MAX),
    body: body.slice(0, BODY_MAX),
    whole: body.length <= BODY_MAX,
    digest: raw.digest ?? null,
    labels: raw.labels.slice(0, LABELS_MAX).map((l) => text(l).slice(0, LABEL_MAX)),
    author: text(raw.author) || null,
    open: raw.open,
    closedAs: text(raw.closedAs).toLowerCase() || null,
    opened: timeOrNull(raw.opened),
    changed: timeOrNull(raw.changed),
    closed: timeOrNull(raw.closed),
    blockedBy: raw.blockedBy,
  };
}

/** The issues in a file of the home's own queue. Throws when it is not one: such a queue is never an empty one. `digestOf` is server/inbox.js's. */
export function homeIssues(queue, digestOf = () => null) {
  if (!isObj(queue?.issues) || !Object.values(queue.issues).every((i) => isObj(i) && Number.isSafeInteger(i.number))) throw new Error("it does not hold a list of issues");
  const list = (v) => (Array.isArray(v) ? v : []);
  const isOpen = (i) => i?.state !== "closed";
  return Object.values(queue.issues).map((i) =>
    newIssue({
      ...i,
      digest: digestOf([i.title, i.body]),
      labels: list(i.labels),
      author: null, // SIA writes the same made-up name in all of them
      open: isOpen(i),
      closedAs: i.state_reason,
      closed: i.closed_at,
      blockedBy: list(i.blocked_by).map((n) => ({ number: n, repo: null, closed: !isOpen(queue.issues[n]) })),
    }),
  );
}

// ---------- where an issue stands ----------

const FAILED = "sia-failed";
const UNSORTED = "needs-triage";
const SORTED = ["ready-for-agent", "needs-info", "ready-for-human", "wontfix"]; // SIA leaves needs-triage on an issue that got one of these
const SPEC = "sia-spec";
const OVER = ["succeeded", "failed", "abandoned"];

const says = (state, why = null, on = []) => ({ state, why, on });

/** What a Run that is not over says of its Order; null when it is over. */
function ofWork(run, items, serial) {
  if (run.state === "running") return says("in-progress");
  if (run.state === "waiting") {
    if (run.kernelChange) return says("needs-you", "kernel-change");
    if (items === null) return says("not-known", "inbox");
    return serial ? says("needs-you", "resume") : says("in-progress", "answered");
  }
  if (run.state !== "stopped") return OVER.includes(run.state) ? null : says("not-known", "runs");
  if (typeof run.carriesOn !== "boolean") return says("not-known", "runs");
  return run.carriesOn ? says("in-progress", "paused") : says("needs-you", "stopped");
}

/**
 * Where one issue stands: { state, why, on }. The states, `why`, and what `on` names are in docs/design.md.
 *   open, closedAs, labels   as the list of issues has them
 *   seen      whether SIA takes an issue of its author at all
 *   approval  "approved"; "locked", its text was approved but not the work; "none"; null when it could not be read
 *   held      { why, on } of what keeps an approved one from being taken, or null
 *   onHold    the person said that SIA leaves it alone until they say so (`sia order hold`)
 *   run       its newest Run: { state, carriesOn, kernelChange, justEnded }; null when it had none, undefined when that is not known
 *   items     the open inbox items about it: [{ n, kind }]; null when it is not known whether there are any
 *   serial    SIA does one Run at a time, and carries on none by itself
 */
export function standing({ open, closedAs, labels, seen, approval, held, onHold, run, items, serial }) {
  if (items?.length) return says("needs-you", items[0].kind, items.map((it) => it.n));
  const work = run ? ofWork(run, items, serial) : null;
  if (open && onHold && (run?.state === "stopped" || (!work && approval !== "approved"))) return says("on-hold");
  if (work) return work;
  if (!open) return run?.state === "succeeded" && closedAs !== "not_planned" ? says("done") : says("closed", closedAs);
  if (!seen) return says("outside");
  if (run === undefined) return says("not-known", "runs");
  // SIA closes, labels and withdraws the approval a moment after the Run ended
  if (run?.justEnded && run.state === "succeeded") return says("done");
  if (run?.justEnded && run.state === "failed") return says("failed");
  if (approval === null) return says("not-known", "approvals");
  if (approval === "approved") return held ? says("held", held.why, held.on) : says("up-next");
  if (labels.includes(FAILED) || run?.state === "failed") return says("failed");
  if (approval === "locked" && labels.includes(SPEC)) return says("held", "spec");
  if (labels.includes(UNSORTED) && !labels.some((l) => SORTED.includes(l))) return says("unsorted");
  return says("not-approved");
}

// ---------- the facts of one issue ----------

const SETTLE_MS = 60 * 1000; // how long after a Run ended its issue may still look as before

/** The newest Run of each Order by its name, from live.json; undefined when that is not known. */
export function runsByOrder(live) {
  if (!Array.isArray(live?.orders) || !["read", "none"].includes(live.records)) return undefined;
  const listed = new Map([...(live.runs ?? []), ...(live.older_runs ?? [])].map((r) => [r.id, r]));
  return new Map(live.orders.map((o) => [o.order, { opened: null, changed: null, ...o, run: o.run && { id: o.run, state: o.state, ...listed.get(o.run) } }]));
}

/** What keeps SIA from taking this approved issue, or null. It does not read whether one in another repository is closed. */
function whatHolds(issue, approval, queue, live) {
  const blockers = issue.blockedBy.filter((b) => b.repo !== null || !b.closed).map((b) => (b.repo ? `${b.repo}#${b.number}` : orderName(queue, b.number)));
  if (blockers.length) return { why: "blocked", on: blockers };
  const project = approval.lock.project ?? null;
  if (project !== null && !queue.registered.includes(project)) return { why: "project", on: [project] };
  const source = (live?.runs ?? []).find((r) => r.id === approval.source && !OVER.includes(r.state));
  return source ? { why: "source", on: [source.id] } : null;
}

/** SIA writes an Order of its own queue "#4", and one of a project's own queue "my-app#4". */
const prefixOf = (queue) => (queue.name === SIA_ITSELF ? "" : queue.name);
export const orderName = (queue, number) => `${prefixOf(queue)}#${number}`;

const PROJECT_LABEL = "project:";
/** Whose issue this is: an approved one's project is in the approval, any other's in its label. One of a project that is not in this queue is listed with SIA's own. */
function projectOf(issue, approval, queue) {
  if (queue.projects.length === 1) return queue.projects[0];
  const named = approval?.approved ? approval.lock?.project : issue.labels.find((l) => l.startsWith(PROJECT_LABEL))?.slice(PROJECT_LABEL.length);
  return queue.projects.includes(named) ? named : SIA_ITSELF;
}

/**
 * The projects of one queue, each with its issues, the last change first. What it takes:
 *   queue      as readHome gives it
 *   list       { issues, at, error, whole, closedSince }: what is known of its issues. issues: null as long as no try worked
 *   approvals  { items, closing, error }: SIA's approvals by number, and the numbers that it still has to close on GitHub
 *   runs       runsByOrder()
 *   inbox      the open items, or null when they are not known
 *   live       live.json, or null
 */
export function projectIssues({ queue, list, approvals, runs, inbox, live, serial }) {
  const describe = (issue) => {
    const order = orderName(queue, issue.number);
    const approval = approvals.items && Object.hasOwn(approvals.items, issue.number) ? approvals.items[issue.number] : null;
    const record = runs?.get(order);
    const run = runs && (record?.run ?? null);
    const about = inbox?.filter((it) => it.order === order || (run && it.run === run.id)) ?? null;
    const approved = Boolean(approval?.approved && approval.lock);
    const stands = standing({
      ...issue,
      seen: queue.trusted === null || queue.trusted.includes((issue.author ?? "").toLowerCase()),
      approval: approvals.items === null ? null : approved ? "approved" : approval?.lock ? "locked" : "none",
      held: approved ? whatHolds(issue, approval, queue, live) : null,
      onHold: Boolean(approval?.held),
      run: run && { state: run.state, carriesOn: run.carries_on, kernelChange: isKernelChange(run), justEnded: approvals.closing.includes(issue.number) || ms(list.at) < ms(run.ended) + SETTLE_MS },
      // An item that does not name its Run may be about any of them
      items: about?.length || inbox?.every((it) => it.run !== null) ? about : null,
      serial,
    });
    const { blockedBy, open, closedAs, ...said } = issue;
    return {
      project: projectOf(issue, approval, queue),
      open,
      issue: {
        order,
        ...said,
        opened: issue.opened ?? record?.opened ?? null,
        changed: later(issue.changed ?? issue.closed, record?.changed) ?? null,
        url: queue.repo && `https://github.com/${queue.repo}/issues/${issue.number}`,
        from: text(approval?.source) || null,
        approved: approved ? timeOrNull(approval.lock.locked_at) : null,
        held: timeOrNull(approval?.held),
        first: timeOrNull(approval?.first),
        run: run && { id: run.id, state: run.state },
        stands,
      },
    };
  };
  const all = (list.issues ?? []).map(describe).sort((a, b) => ms(b.issue.changed) - ms(a.issue.changed) || b.issue.number - a.issue.number);
  return queue.projects.map((id) => {
    const mine = all.filter((x) => x.project === id);
    const open = mine.filter((x) => x.open);
    const closed = mine.filter((x) => !x.open);
    const shown = closed.slice(0, CLOSED_MAX);
    return {
      id,
      repo: queue.repo,
      issues: list.issues && [...open.slice(0, OPEN_MAX), ...shown].map((x) => x.issue),
      at: list.at,
      error: list.error,
      whole: list.whole && open.length <= OPEN_MAX,
      closedSince: closed.length > shown.length ? shown.at(-1).issue.changed : list.closedSince,
      approvals: approvals.error,
    };
  });
}
