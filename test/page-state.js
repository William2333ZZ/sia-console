// A state of the page to draw from, made up. docs/design.md has the shape; work.js has what is blank in an issue.
import { SIA_ITSELF } from "../src/projects.js";
import { BLANK, after } from "../src/work.js";

export const NOW = new Date(2026, 11, 14, 12, 0).getTime(), MIN = 60_000;
export const min = (n) => NOW - n * MIN;
const YOU = { who: "you", why: null, run: null, issue: null, name: null };
const SIA = { ...YOU, who: "sia", why: "The list is slow with many entries." };

/** A worktree of the person's, and one that SIA works in for an issue. */
export const tree = (more = {}) => ({ branch: "main", from: null, to: null, folder: "/home/me/my-app", changed: 0, atLeast: false, ahead: 0, last: { at: min(180), says: "Sort the list by date" }, yours: true, issue: null, ...more });
export const copy = (n, more = {}) => ({ branch: null, from: "main", to: null, folder: `/home/me/sia-home/work/a-000${n}/impl`, changed: 3, atLeast: false, ahead: null, last: null, yours: false, issue: `#${n}`, ...more });
export const project = (id, more = {}) => ({
  id, name: id, connected: true, what: null, folder: `/home/me/${id}`, folderGone: false, branch: "main", repo: null, target: `/home/me/${id}`, check: "npm test", saves: null, tests: null, bring: null, lines: ["default"], autopilot: false, merges: "ask", goal: { text: "Lists that everybody can use.", repo: null, groups: [], conditions: [] },
  worktrees: [tree({ folder: `/home/me/${id}`, changed: 2 }), copy(5, { folder: `/work/${id}/a-0005`, changed: 1 })], moreTrees: 0,
  outside: 0, whole: true, closedSince: min(9999), at: NOW, place: { id, where: null }, closed: null, can: ["ask", "pause", "unpause", ...(id === SIA_ITSELF ? [] : ["connect"])], ...more,
});
/** What SIA found when it tried the tests of a project. */
export const tests = (passed, says = "", more = {}) => ({ tests: { trying: false, passed, says, notes: [], at: min(12), ...more } });
export const issue = (n, state, more = {}) => ({ ...BLANK, key: `#${n}`, label: `#${n}`, n, project: "my-app", title: `Title ${n}`, ask: `What ${n} is about.`, added: [], state, since: min(n), from: SIA, line: "default", digest: `d${n}`, ...more });

/** A project that is a folder of the person's, with these finished issues that are not in it yet. `branch`: the one that they come into where that folder is on another one. */
export const toBring = (ns, more = {}) => ({ merges: "copy", bring: { changes: ns.map((n) => ({ key: `#${n}`, title: `Title ${n}` })), along: [], stuck: [], branch: null, command: "sia project bring my-app", ...more } });
/** One of those that do not fit that folder any more, and where. */
export const stuck = (n, ...files) => ({ key: `#${n}`, title: `Title ${n}`, run: `a-000${n}`, files, buildsOn: [], command: `sia project leave-out my-app ${n}` });
/** One that was made on others that are not in that folder. */
export const builtOn = (n, ...ns) => ({ ...stuck(n, "a.js"), buildsOn: ns.map((x) => ({ key: x && `#${x}`, title: x && `Title ${x}` })) });

/** The text of a question as SIA gives it to a program: its own lines, and the agent's words with a border (its kernel/inbox.py). */
export const asSiaAsks = (words, run = "Run 5", about = "#5") => [`Answer this question about ${about}? “${words.split("\n")[0]}”`, `Why you are asked: ${run} cannot go on without your answer.`, `If you answer: ${run} goes on with your words.`,
  `Until you answer: ${run} waits. Waiting uses no time and no plan usage.`, "", "The whole question. The text with a border was written by AI, not by the Kernel.", ...words.split("\n").map((l) => `│ ${l}`)].join("\n");
const need = { starts: false, text: null, options: [], why: null, own: [], tried: null, handsOn: false, byHand: null, suggest: null, whole: null, change: null, parts: [], marked: false, item: null, pull: null };
/** What waits, one of each kind. */
export const question = (n, more = {}, i = {}) => issue(n, "needs", { begun: min(30), can: ["answer", "drop"], ...i, need: { ...need, kind: "question", text: "Which format?", options: ["Text", "JSON"], why: "Both are easy.", whole: "Which format?\n\nBoth are easy.\n\nChoices:\n- Text\n- JSON", item: { n, digest: `i${n}`, takes: ["answer"] }, ...more } });
export const mayStart = (n, i = {}) => question(n, { starts: true, text: "May SIA start this?", options: ["Start it", "Do not start it"], why: "Why you are asked: SIA proposed it.", whole: "Why you are asked: SIA proposed it.", item: { n, digest: `i${n}`, takes: ["accept", "reject"] } }, { begun: null, ...i });
/** One that SIA left to the person, who says yes or no to the issue itself. */
export const left = (n, i = {}) => issue(n, "needs", { begun: null, can: ["accept", "dismiss", "hold"], need: { ...need, kind: "question", starts: true, text: "May SIA start this?", options: ["Start it", "Do not start it"], why: "SIA left it to you. Its reason:\n│ Two ways are open.", marked: true }, ...i });
export const review = (n, more = {}, i = {}) => issue(n, "needs", { begun: min(50), step: 2, can: ["drop"], review: { says: null, rounds: 1 }, result: { says: "The list is sorted by date.", tests: { passed: 12, failed: 0, added: 1 }, try: "Open the list.", care: "", note: "## What changed\nThe list is sorted by date.", notice: null, look: null, link: null }, need: { ...need, kind: "review", text: "SIA left the pull request to you.", pull: { name: "Pull request 7", url: "https://github.com/me/my-app/pull/7" }, ...more }, ...i });
export const failed = (n, i = {}) => issue(n, "needs", { begun: min(80), step: 1, can: ["retry", "drop"], tries: 2, need: { ...need, kind: "failed", text: "The check failed: 3 tests.", tried: ["The first try ran out of time."] }, ...i });
/** What SIA would answer to one of them: failed(4, advice("yes")). */
export const advice = (answer, more = {}) => ({ advice: { answer, why: `SIA says ${answer} to this for a plain reason.`, alone: "", at: min(3), ...more } });
export const working = (n, i = {}) => issue(n, "working", { begun: min(8), since: min(8), can: ["drop", "hold"], files: [{ path: "src/list.js", kind: "changed", plus: null, minus: null, what: null, diff: null }], log: [{ at: min(8), who: null, text: "Began", kind: "step" }], ...i });
export const queued = (n, i = {}) => issue(n, "queued", { can: ["drop", "hold", "first"], ...i });
export const suggested = (n, i = {}) => issue(n, "suggested", { can: ["accept", "dismiss"], ...i });
export const done = (n, i = {}) => issue(n, "done", { step: 3, doneAt: min(n), begun: min(n + 20), result: review(n).result, review: { says: null, rounds: 1 }, ...i });
export const dropped = (n, i = {}) => issue(n, "dropped", { can: ["restore"], ...i });

export const STEPS = [["implement", "Implement", false], ["review", "Review", false], ["land", "Deliver", true]].map(([id, name, own]) => ({ id, name, does: `Is at ${name}`, usual: null, long: null, again: null, own, judges: id === "review" }));
export const line = (id, more = {}) => ({ id, name: `${id} Line`, what: null, usual: null, unsure: null, steps: STEPS, ...more });
/**
 * The way of an issue as `work` has it: "0 60 50 on" stood at the first station from 60 to 50 minutes ago and went on, "1w 50 now" waits at
 * the second one, and "? 9 now" is at one that the data does not describe. All of it is one Run, unless `more` names another.
 */
export const wayOf = (n, visits, more = {}) => visits.map((v) => {
  const [step, from, to, out = null] = v.split(" ");
  return { line: "default", run: `a-${n}`, way: `#${n}`, key: `#${n}`, project: "my-app", n, title: `Title ${n}`, step: step[0] === "?" ? null : Number(step[0]), from: min(Number(from)), to: to === "now" ? null : min(Number(to)), wait: step.endsWith("w"), out, why: null, ...more };
});
/** The ways of several issues in one list, the oldest visit first. */
export const works = (...ways) => ways.flat().sort((a, b) => a.from - b.from);
/** What goes on at a station: `going` and `last` hold steps, `todo` its own list. */
export const news = (more = {}) => ({ steps: 41, going: [step("runs", 2, "Run the tests")], last: [step("reads", 7, "src/app.js", "src/list.js"), step("changes", 4, "src/list.js")], since: min(2), todo: [], ...more });
export const step = (does, ago, ...about) => ({ does, about, at: ago === null ? null : min(ago) });
/** What the work uses, as the server measures it. `hour` holds what the whole hour was, or a function of the step, 0 to 359. */
/** The day so many days before today, as SIA names it. */
export const dayBefore = (n) => { const d = new Date(NOW); d.setDate(d.getDate() - n); return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((x) => String(x).padStart(2, "0")).join("-"); };
export const meters = (more = {}, { processor = 40, sia = 30, memory = 60, tokens = 900 } = {}) => {
  const hour = (x) => Array.from({ length: 360 }, (_, k) => (typeof x === "function" ? x(k) : x));
  return { at: NOW, error: null, value: { at: NOW, step: 10_000, processor: { all: hour(processor), sia: hour(sia) }, memory: { used: 10 * 2 ** 30, size: 16 * 2 ** 30, level: 0, all: hour(memory) }, disk: { free: 212e9, size: 994e9 },
    tokens: { now: 90, all: [...hour(tokens).slice(1), null], hour: { written: 324_000, read: 20_000_000 }, days: [{ day: dayBefore(0), written: 1_050_000, read: 60_000_000 }] }, runs: {}, ...more } };
};
export const EMPTY = {
  now: NOW, projects: [], issues: [], here: {}, lines: [], work: [], decided: [], found: [], trouble: [], workWhole: true,
  settings: { running: true, atOnce: 2, programs: [], paused: false, stopped: null, loggedOut: false, held: null, lastVisit: min(600), plan: null }, home: { command: "sia --home ~/sia-home", setup: null, local: true, chooser: true, viewOnly: null }, meters: { at: null, value: null, error: null },
};
const FULL = {
  ...EMPTY, projects: [project("my-app"), project("other", { goal: { text: "", repo: null, groups: [], conditions: [] }, worktrees: null })],
  issues: [question(1), mayStart(2), review(3), failed(4), working(5), queued(6), queued(7), suggested(8), suggested(9, { held: min(9), from: YOU }), done(10), dropped(11)],
  lines: [{ id: "default", name: "Default Line", what: "Any change.", usual: 12, unsure: null, steps: STEPS }],
  work: works(wayOf(10, ["0 32 21 on", "1 21 12 back", "0 12 11 on", "1 11 10.2 on", "2 10.2 10 on"]), wayOf(4, ["0 80 20 on", "1 20 4 failed"]), wayOf(3, ["0 50 10 on", "1 10 4 asked", "1w 4 now"]), wayOf(1, ["0 30 1 asked", "0w 1 now"]), wayOf(5, ["0 8 now"])),
  workWhole: true,
  decided: [{ at: min(20), project: "my-app", n: 6, key: "#6", text: "Approved #6, Title 6", why: "It is small.", back: null, taken: false }],
  settings: { ...EMPTY.settings, programs: ["Cursor", "Claude Code"], plan: { used: 40, resets: "18:00", program: "Cursor" } }, meters: meters({ runs: { "a-5": { tokens: 84, processor: 3 } } }),
};
/** As the store gives it: with the person's moves on top, and when it was read. */
export const stateOf = (more = {}, { moves = [], asOf = NOW } = {}) => ({ ...after({ ...FULL, ...more }, moves), asOf });
export const empty = (more = {}) => stateOf({ ...EMPTY, ...more });
/** A home with these projects, and it is known that nobody asked for anything yet. */
export const fresh = (projects = [project("my-app", { closedSince: null })], more = {}) => empty({ projects, ...more });
/** Before anything was read: what is empty in it is not known. */
export const unread = (more = {}) => stateOf({ ...EMPTY, now: 0, work: null, workWhole: null, settings: { running: null, atOnce: null, programs: null, paused: null, stopped: null, loggedOut: false, held: null, lastVisit: null, plan: null }, home: null, meters: null, ...more }, { asOf: null });

/** What this window knows. */
export const uiOf = (hash = "#/", more = {}) => ({
  route: { view: hash.split("/")[1] ?? "", a: hash.split("/").slice(2).join("/") }, room: "mac", high: 120, across: 120, at: null, side: true, theme: "system", lock: null, first: false, open: new Set(), seen: new Set(), changes: new Map(), drafts: {}, here: null, behind: null, dialog: null, pop: null, wrong: null,
  find: { text: "", pick: null }, asides: [], ask: { id: "a", text: "", project: "" }, stopping: false, connect: null, brought: null, saves: null, opened: null, goals: {}, goalOf: "my-app", giving: new Set(), takeOff: { name: "my-app", going: false, said: "" }, repositories: null, notice: null, undo: null, redo: null, ...more,
});
