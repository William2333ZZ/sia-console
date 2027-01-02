// What an issue is, what a page asks of the state that src/desk.js makes, and what a move makes of that state. Pure functions.
// null is "not known"; [] and "" are "none". docs/design.md has the shape of the state and the life of a move.
import { DELIVER_DOES } from "./model.js";
import { NO_TESTS } from "./waiting.js";

export const STATE_WORDS = { suggested: "Suggested", queued: "Up next", working: "In work", needs: "Needs you", done: "Done", dropped: "Dropped" };
/** Why an issue needs the person. Each has its own evidence and its own answers. */
export const NEED_WORDS = { question: "Question", review: "Ready to judge", failed: "Did not work" };

/** An issue of which nothing is known and nothing is there yet, for one that no list has. docs/design.md has what each of these means. */
export const BLANK = {
  label: "", n: null, url: null, begun: null, doneAt: null, can: [], digest: null, partWay: null, need: null, advice: null, lastTry: null, waitsFor: null, unsure: null, added: [], askWhole: true, doneWhen: null, serves: null, meets: null, touches: null,
  step: 0, stepSince: null, doing: null, rank: null, held: null, first: null, tries: null, files: [], filesWhole: true, changedBy: null, inFolder: null, stuck: false, leftOut: false, nothing: false, untested: false, review: null, result: null, log: [],
};

const MIN = 60_000;

// ---------- what a page asks ----------

const inProject = (project) => (i) => !project || i.project === project;
const of = (state, order) => (s, project) => s.issues.filter((i) => i.state === state && inProject(project)(i)).sort(order);
const KINDS = ["question", "review", "failed"]; // work stands still for an answer; a finished change waits; a failed one holds up nothing
export const needsYou = of("needs", (a, b) => KINDS.indexOf(a.need.kind) - KINDS.indexOf(b.need.kind) || a.since - b.since);
const HOME = ["server", "settings"], ASKED = ["inbox"], WORK = ["runs", "issues", "approvals"]; // what says what waits: of all, of SIA's questions, and of its work
const isRead = (s, ...from) => !s.trouble.some((t) => from.flat().includes(t.what));
/** Whether all that waits for the person is known. Where one of these could not be read, an empty list is not "nothing". */
export const knowsWaits = (s) => s.asOf !== null && !s.home?.viewOnly && isRead(s, HOME, ASKED, WORK);
/** Whether all that is finished is known. */
export const knowsDone = (s) => isRead(s, HOME, WORK);
/** SIA left it to the person whether this begins. It waits for them, and what they do with it is what they do with a suggestion. */
export const isLeft = (i) => Boolean(i.need?.starts) && !i.need.item;
/** Whether this one would be among what waits if it waited still. */
export const wouldShow = (s, i) => isRead(s, HOME, i.need.item || isLeft(i) ? ASKED : [], i.need.item ? [] : WORK);
export const working = of("working", (a, b) => b.step - a.step || a.since - b.since); // who is nearest to the end is first
export const queued = of("queued", (a, b) => a.rank - b.rank);
/** What SIA begins with in a moment: the first in line that waits for nothing, while SIA takes new work and a place is free. null: there is none, or nobody knows. */
export function aboutToStart(s) {
  const { running, atOnce, paused, stopped, loggedOut } = s.settings;
  return running !== false && !paused && !stopped && !loggedOut && atOnce !== null && atOnce > working(s).length ? queued(s).find((i) => !i.waitsFor) ?? null : null;
}
export const suggested = of("suggested", (a, b) => (b.serves ? 1 : 0) - (a.serves ? 1 : 0) || b.since - a.since); // what serves the goal is first
/** Whether the person keeps it for later: they took it out of the line, or asked for it and did not start it. Nobody suggested it to them then. */
export const isKept = (i) => i.state === "suggested" && (i.held !== null || (i.from.who === "you" && i.unsure === null));
export const done = of("done", (a, b) => b.doneAt - a.doneAt);
/** Whether nothing that SIA made for this project came into the person's folder yet. Where older issues are not here, one of them can have. */
export const neverIn = (s, id) => s.projects.some((p) => p.id === id && p.whole && p.closedSince === null) && !s.issues.some((i) => i.project === id && i.inFolder);
/** Whether it is finished and not in the person's folder, where only they bring it. It is no question, and nothing stands still for it. */
export const isOutside = (i) => i.state === "done" && i.inFolder === false && !i.leftOut;

/** The issue with this key, or with this number in this project. One without a number is found by its key in both places. */
export const find = (s, { key, project, n }) => s.issues.find((i) => (key ? i.key === key : i.project === project && n !== null && (i.n === n || i.key === n))) ?? null;

/**
 * What of an issue a move is about, as the person saw it: the question that waits, the try that failed or was finished, or else the text of
 * its Order. When this is another one by now, the move is not for it, whatever the number says.
 */
export const sawOf = (i) => i.need?.item?.digest ?? (i.need && !isLeft(i) ? [i.key, i.digest, i.begun, i.partWay].join(" ") : i.digest ?? "");
/** What waits, whatever SIA advises beside it and whatever the issue's text is by now: neither makes another question or another failure of it. */
export const whatWaits = (i) => (i.need?.item ? `${i.need.item.n} ${i.need.whole}` : [i.key, i.begun, i.need ? i.partWay : "outside"].join(" "));
/** The issue that a move is about. A question keeps its answer when SIA files it under another name. */
export const issueOf = (s, m) => (m.name === "answer" && s.issues.find((i) => i.need?.item?.digest === m.body.digest)) || find(s, m);
/** Whether the question that a move answers, or the text that it is for, stands there still. */
export const standsFor = (i, m) => Boolean(i && m.was) && sawOf(i) === sawOf(m.was);

const upTo = (n, text) => [...text].slice(0, n).join(""); // String.slice() can leave half an emoji at the end
/** Its first `n` characters at most, up to the end of a word, with a sign that there are more. What has no spaces near there is cut where it is. */
export function startOf(text, n) {
  const start = upTo(n, text), at = /\s/.test(text[start.length] ?? "") ? start.length : start.search(/\s\S*$/);
  return start === text ? text : `${(at > start.length / 2 ? start.slice(0, at) : start).replace(/[\s,;:.!?-]+$/, "")}…`;
}
/** What a person calls it: its number, or its first words. */
export const nameOf = (i) => i.label || `“${startOf(i.title, 40)}”`;

/** The stations that an issue goes over. A Line can have projects on GitHub and folders on this computer, so what Deliver does with an issue goes by its project. */
export const stepsOf = (s, i) => {
  const steps = s.lines.find((l) => l.id === i.line)?.steps ?? [];
  return s.projects.find((p) => p.id === i.project)?.merges === "copy" ? steps.map((x) => (x.id === "land" ? { ...x, does: DELIVER_DOES.copy } : x)) : steps;
};

function stepState(i, k) {
  if (i.state === "done" || (i.step !== null && k < i.step)) return "done";
  if (k !== i.step || !["working", "needs"].includes(i.state)) return "todo";
  if (i.state === "working") return "now";
  return { failed: "failed", review: "done" }[i.need.kind] ?? "wait";
}
/** The stations of an issue on its Line: [{ id, name, does, usual, own, state: "done" | "now" | "wait" | "failed" | "todo" }]. */
export const progress = (s, i) => stepsOf(s, i).map((step, k) => ({ ...step, state: stepState(i, k) }));

/** How far a project is on its goal: { text, met, total, conditions }, each condition with the `issues` that serve it, what waits for the person first
 *  and what is done last. All but the text are null where they are not known. */
export function goalOf(s, project) {
  const { goal } = s.projects.find((p) => p.id === project);
  const issues = [needsYou, working, queued, suggested, done].flatMap((get) => get(s, project));
  const conditions = goal.conditions?.map((c) => ({ ...c, issues: issues.filter((i) => i.serves === c.id) })) ?? null;
  return { text: goal.text, met: conditions && conditions.filter((c) => c.met).length, total: conditions && conditions.length, conditions };
}

/** What happens right now to an issue in work, in a few words. It changes every ten seconds at most. null: not known. */
export function doingNow(s, i) {
  const says = i.doing?.[i.step] ?? [stepsOf(s, i)[i.step]?.does ?? null];
  return says[Math.min(says.length - 1, Math.floor((s.now - (i.stepSince ?? i.since)) / 10_000))];
}

/** What happened since the person last looked: { finished, failed, decided, suggested }, the newest first. */
export function news(s, project) {
  const at = s.settings.lastVisit ?? Infinity, fresh = (x) => inProject(project)(x) && (x.doneAt ?? x.since ?? x.at) > at;
  return { finished: done(s, project).filter(fresh), failed: needsYou(s, project).filter((i) => i.need.kind === "failed" && i.partWay === null && fresh(i)), decided: s.decided.filter(fresh), suggested: suggested(s, project).filter((i) => i.from.who === "sia" && !isKept(i) && fresh(i)) };
}

/** Issues and projects with these words in them, open ones first. */
export function search(s, text) {
  const words = text.toLowerCase().split(/\s+/).filter(Boolean), order = ["needs", "working", "queued", "suggested", "done", "dropped"];
  const has = (...said) => words.every((w) => said.filter(Boolean).join(" ").toLowerCase().includes(w));
  return { projects: s.projects.filter((p) => has(p.name, p.what)), issues: s.issues.filter((i) => has(i.label, i.title, i.ask, i.project, ...i.added.map((n) => n.says))).sort((a, b) => order.indexOf(a.state) - order.indexOf(b.state)) };
}

const OWN_WHEN = /^[\s#*]*done when\b/im; // a text that says itself when it is done
/** An issue once more, as a text to send: SIA made it from files that are not like that any more. Its first sentence is the title. `doneWhen` is the list at its end. null: it has none, or
 *  more stands after it. Then all of it is in the text. What the person added to it with a yes comes after its words. */
export function onceMore(i) {
  const said = i.ask ?? "", at = said.search(OWN_WHEN), [rest, ...lines] = said.slice(at).replace(OWN_WHEN, "").split("\n"), items = lines.map((x) => x.trim()).filter(Boolean);
  const ends = at >= 0 && /^[:*\s]*$/.test(rest) && items.length > 0 && items.every((x) => /^[-*] /.test(x)), title = i.title.replace(/[.!?]+$/, "");
  const words = (ends ? said.slice(0, at) : said).trim(), after = words.toLowerCase().startsWith(title.toLowerCase()) ? /^[.!?]*(?:\s+(.*))?$/s.exec(words.slice(title.length)) : null;
  return { text: [title === i.title ? `${title}.` : i.title, `${before(i)}, and that change does not fit my files any more. Do it again, from the project as it is now.`, after ? after[1] : words, ...i.added.filter((n) => n.by === "you").map((n) => n.says)].filter(Boolean).join("\n\n"), doneWhen: ends ? items.map((x) => x.slice(2).trim()) : null };
}
const before = (i) => `SIA did this once (${i.label})`;
/** What the page asks SIA for where a project has no tests: a few, and one command for them that SIA can find by itself later on. */
export const FIRST_TESTS = {
  text: "Write the first tests of this project. A handful is enough, for what matters most to those who use it. Rare cases can wait. One command runs them all: the usual one for such a project, or else `make test`. Nothing has to be installed for it that the project does not need anyway. Say in your note which command it is.",
  doneWhen: ["The command passes now.", "It fails when something that it checks breaks."],
};
/** The newest issue of a project with these words in it. null: there is none, or the person changed them. */
const askedWith = (s, project, words) => s.issues.filter((x) => x.project === project && x.state !== "dropped" && x.ask?.includes(words)).sort((a, b) => b.n - a.n)[0] ?? null;
/** The issue that asks for this one once more. */
export const askedAgain = (s, i) => askedWith(s, i.project, before(i));

// A wish that is too big for one issue is asked for step by step. Each issue lists the steps that come after it, and nothing else holds them.
const LATER = "Later, not part of it"; // the words above that list. SIA writes them as a heading (kernel/wish_rules.md)
const HAS_LATER = /^[^\p{L}\n]*later[^\p{L}\p{N}\n]+not part of it(?: *\(.*\))?[^\p{L}\p{N}\n]*$/imu, ENTRY = /^(?:[-*+•]|\d+[.)])\s+(?:\[[ x]\]\s+)?/i;
const BEGINS = /^(?:#{1,6}\s|\*\*[^*]+\*\*:?$|[-*_]{3,}$|done when\b)/i; // a line that begins something else, and may stand right below the list
const ended = (x) => (/[.!?:…\u3002\uff01\uff1f\uff1a][^\p{L}\p{N}]*$/u.test(x) ? x : `${x}.`);
/** The steps that a text lists for later, in their order. What stands below an entry and further in belongs to that step. */
export function stepsIn(text) {
  const head = HAS_LATER.exec(text), steps = [];
  let far = 0, below = false; // how far in the entries stand, and whether the line before has words
  for (const line of head ? text.slice(head.index + head[0].length).replaceAll("\t", "    ").split("\n") : []) {
    const said = line.trim(), at = line.search(/\S/), inside = steps.length > 0 && at > far + 1, entry = ENTRY.test(said), words = said.replace(ENTRY, "");
    if (said && !inside && !entry && (BEGINS.test(said) || (steps.length && (!below || /[:\uff1a]$/.test(said))))) break;
    if (entry && !inside) { far = at; steps.push(words); }
    else if (said && steps.length) steps.push(below && !entry ? `${steps.pop()} ${said}` : `${ended(steps.pop())} ${words}`);
    below = said !== "";
  }
  return steps;
}
/** The steps of its wish that are left after this issue. [] also when the end of its text is cut off here: then nobody knows all of them. */
export const stepsAfter = (i) => (i.askWhole === false ? [] : stepsIn(i.ask ?? ""));
export const listed = (steps) => `${LATER}:\n\n${steps.map((x) => `- ${x}`).join("\n")}`;
const nextAfter = (i) => `This is the next step after ${i.label},`;
/** The step that comes after this issue, as a text to send. The ones after that go along. */
export function nextStep(i) {
  const [step, ...later] = stepsAfter(i);
  return { text: [ended(step), `${nextAfter(i)} “${i.title}”.`, later.length && listed(later)].filter(Boolean).join("\n\n") };
}
/** Where a text says which issue it comes after: that sentence, and the beginning of it, by which the issue is found. null: it does not say so. */
export const comesAfter = (text) => /^(This is the next step after \S*#\d+,) “.*”\.$/m.exec(text);
/** The issue that asks for the next step. */
export const askedNext = (s, i) => askedWith(s, i.project, nextAfter(i));
/** The issue that asks for the first tests of this project. null also when it brought none: it changed nothing, or the person left its change out. */
export function testsAsked(s, p) {
  const i = askedWith(s, p.id, FIRST_TESTS.text.split(".")[0]);
  return i && !i.nothing && !i.leftOut ? i : null;
}
/** What somebody typed, as an issue that SIA could work on. The condition of the goal it serves is the one with the most words in common. */
export function draft(s, project, text) {
  const line = startOf(text.trim().split(/\n\s*\n/)[0].replace(/\s+/g, " ").split(/(?<=[.!?])\s/)[0], 100).replace(/[.!:]$/, "");
  const said = text.trim().replace(/\s+/g, " ");
  const words = new Set(said.toLowerCase().match(/[a-z]{4,}/g) ?? []);
  const best = (goalOf(s, project).conditions ?? []).map((c) => [c, (c.text.toLowerCase().match(/[a-z]{4,}/g) ?? []).filter((w) => words.has(w)).length]).sort((a, b) => b[1] - a[1])[0];
  return { project, title: line.charAt(0).toUpperCase() + line.slice(1), ask: text.trim(), doneWhen: OWN_WHEN.test(text) ? [] : ["It does what you wrote.", ...(s.projects.find((p) => p.id === project).check === NO_TESTS ? [] : ["A new test proves it, and all others still pass."])], serves: best?.[1] ? best[0].id : null };
}

/** "4 min", "3 h", "2 d" since then; "now" under a minute. null: not known. */
export function since(s, at) {
  if (at === null) return null;
  const min = Math.floor((s.now - at) / MIN);
  return min < 1 ? "now" : min < 60 ? `${min} min` : min < 48 * 60 ? `${Math.floor(min / 60)} h` : `${Math.floor(min / 1440)} d`;
}

// ---------- the line ----------

/** An Order's name taken apart: "my-app#4" is number 4 in the queue of my-app, "#4" one in the queue that SIA shares with its projects. */
export function orderOf(name) {
  const m = /^([a-z0-9-]*)#(\d+)$/.exec(name ?? "");
  return m && { queue: m[1], n: Number(m[2]) };
}

/**
 * The issues with their places in line. SIA takes its shared queue first, then the projects' own by name; in each what the person put
 * first, the last one so named before the others, and then the lowest number. What waits for something comes last.
 */
export function ranked(issues) {
  const at = (i) => [Number(i.waitsFor !== null), orderOf(i.label)?.queue ?? "", i.first === null ? Infinity : -i.first, i.n ?? Infinity];
  const before = (a, b) => at(a).reduce((sum, x, k) => sum || (x < at(b)[k] ? -1 : Number(x > at(b)[k])), 0);
  const line = issues.filter((i) => i.state === "queued").sort(before);
  return issues.map((i) => ({ ...i, rank: i.state === "queued" ? line.indexOf(i) + 1 : null }));
}

// ---------- what a move makes of it ----------

export const HAS_ANSWERS = "It has all its answers, and goes on when a place is free.";

const NOTHING_NOW = { need: null, advice: null, doing: null, waitsFor: null, held: null, first: null, partWay: null };
const to = (state, more = {}) => (i, m) => ({ ...i, ...NOTHING_NOW, state, since: m.at, ...more });
const inLine = to("queued");
const atWork = (i, m) => to("working", { doing: { [i.step]: [HAS_ANSWERS] }, since: i.begun ?? m.at })(i, m); // the same Run goes on
const goesOn = (i, m) => (m.was.partWay === null ? inLine : atWork)(i, m);
/** SIA took the yes, and the records of the Run come a few seconds later: until then it reads as one that waits for the person. */
const standsStill = (i, m) => i.partWay !== null && i.partWay === m.was.partWay;
const drop = to("dropped");

/**
 * What each move makes of an issue: [as long as the issue is so, SIA's records do not show the move yet; what it is then]. null: it is
 * no entry any more. `m.was` is the issue as the person saw it when they clicked.
 */
const EFFECTS = {
  answer: [(i, m) => i.need?.item?.digest === m.body.digest, (i, m) => (i.key.startsWith("item:") ? null : !m.was.need.starts ? atWork(i, m) : m.url.endsWith("/accept") ? inLine(i, m) : drop(i, m))],
  accept: [(i, m) => i.state === "suggested" || isLeft(i) || standsStill(i, m), goesOn],
  retry: [(i) => i.state === "needs", goesOn],
  dismiss: [(i) => !["done", "dropped"].includes(i.state), drop],
  drop: [(i) => !["done", "dropped"].includes(i.state), drop],
  hold: [(i) => ["queued", "working"].includes(i.state) || isLeft(i), (i, m) => to("suggested", { held: m.at })(i, m)],
  restore: [(i) => i.state === "dropped", to("suggested")],
  first: [(i, m) => i.state === "queued" && i.first === m.was.first, (i, m) => ({ ...i, first: m.at })],
};

const pausedBy = (s) => s.settings.paused?.by === "you";

/** Whether SIA's records show a move that was sent. What they do not hold, or could not be read, shows nothing. */
export function shows(s, m) {
  if (m.name === "pause") return pausedBy(s);
  if (m.name === "unpause") return s.settings.paused === false;
  if (m.name === "ask") return s.issues.some((i) => (m.made ? i.key === m.made : m.phase !== "waiting" && i.title === m.body.title && i.ask === m.body.body));
  if (m.name === "answer") return !s.trouble.some((t) => t.what === "inbox") && !s.issues.some((i) => EFFECTS.answer[0](i, m));
  const issue = issueOf(s, m);
  return issue !== null && !EFFECTS[m.name][0](issue, m);
}

/** What the person asked for, before SIA's records have an issue for it. */
const asked = (s, m) => ({
  ...BLANK, key: m.key, label: m.made ?? "", n: orderOf(m.made)?.n ?? null, project: m.project, title: m.title, ask: m.body.body, state: m.body.approve ? "queued" : "suggested", since: m.at, tries: 0,
  from: { who: "you", why: null, says: null, run: null, issue: null, name: null }, line: s.projects.find((p) => p.id === m.project)?.lines[0] ?? null,
});

function put(s, m) {
  const about = issueOf(s, m);
  if (m.phase === "failed") return about?.need && m.was && !standsFor(about, m) ? s : { ...s, issues: s.issues.map((i) => (i === about ? { ...i, move: m } : i)) };
  if (shows(s, m)) return s;
  if (m.name === "pause") return { ...s, settings: { ...s.settings, paused: { by: "you", since: m.at, why: m.text || null } } };
  if (m.name === "unpause") return { ...s, settings: { ...s.settings, paused: false } };
  const moved = (i) => ({ ...i, can: [], move: m });
  if (m.name === "ask") return { ...s, issues: [...s.issues, moved(asked(s, m))] };
  return { ...s, issues: s.issues.flatMap((i) => { const now = i === about ? EFFECTS[m.name][1](i, m) : i; return !now ? [] : i === about ? moved(now) : now; }) };
}

/**
 * The state as the person sees it: `base`, what SIA's records say, with the moves on top that they do not show yet. An issue has its move
 * as `move`, and takes no other one while that is under way. The ones that did not reach SIA change nothing, and say why. One that answered
 * a question stays with that question, and not with the next one of the same issue.
 */
export function after(base, moves) {
  const s = moves.reduce(put, base);
  return { ...s, issues: ranked(s.issues.map((i) => ({ move: null, ...i }))), moves };
}
