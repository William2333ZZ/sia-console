// A state of the page to draw from, made up. docs/design.md has the shape; work.js has what is blank in an issue.
import { BLANK, after } from "../src/work.js";

export const NOW = new Date(2026, 11, 14, 12, 0).getTime(), MIN = 60_000;
export const min = (n) => NOW - n * MIN;
const YOU = { who: "you", why: null, run: null, issue: null, name: null };
const SIA = { ...YOU, who: "sia", why: "The list is slow with many entries." };

export const project = (id, more = {}) => ({
  id, name: id, what: null, folder: `/home/me/${id}`, branch: "main", repo: null, tests: null, lines: ["default"], autopilot: false, merges: "ask", goal: { text: "Lists that everybody can use.", conditions: [], repo: null },
  worktrees: [{ branch: "main", folder: `/home/me/${id}`, changed: 2, yours: true, issue: null }, { branch: null, folder: `/work/${id}/a-0005`, changed: 1, yours: false, issue: "#5" }],
  outside: 0, whole: true, closedSince: min(9999), at: NOW, place: { id, where: null }, can: ["ask", "pause", "unpause"], ...more,
});
export const issue = (n, state, more = {}) => ({ ...BLANK, key: `#${n}`, label: `#${n}`, n, project: "my-app", title: `Title ${n}`, ask: `What ${n} is about.`, state, since: min(n), from: SIA, line: "default", digest: `d${n}`, ...more });

const need = { text: null, options: [], lean: null, why: null, tried: null, suggest: null, whole: null, marked: false, item: null, pull: null };
/** What waits, one of each kind. */
export const question = (n, more = {}, i = {}) => issue(n, "needs", { begun: min(30), by: null, can: ["answer", "drop"], ...i, need: { ...need, kind: "question", text: "Which format?", options: ["Text", "JSON"], lean: "Text", why: "Both are easy.", whole: "Which format?\n\nBoth are easy.\n\nChoices:\n- Text\n- JSON", item: { n, digest: `i${n}`, takes: ["answer"], starts: false }, ...more } });
export const mayStart = (n, i = {}) => question(n, { text: "May SIA start this?", options: ["Start it", "Do not start it"], lean: null, why: "Why you are asked: SIA proposed it.", whole: "Why you are asked: SIA proposed it.", item: { n, digest: `i${n}`, takes: ["accept", "reject"], starts: true } }, { begun: null, ...i });
export const review = (n, more = {}, i = {}) => issue(n, "needs", { begun: min(50), step: 1, can: ["drop"], review: { by: "a1", says: null, rounds: 1 }, result: { says: "The list is sorted by date.", tests: { passed: 12, failed: 0, added: 1 }, try: "Open the list.", care: "", note: "## What changed\nThe list is sorted by date.", notice: null, look: null, link: null }, need: { ...need, kind: "review", text: "SIA left the pull request to you.", pull: { name: "Pull request 7", url: "https://github.com/me/my-app/pull/7" }, ...more }, ...i });
export const failed = (n, i = {}) => issue(n, "needs", { begun: min(80), step: 1, can: ["drop"], tries: 2, need: { ...need, kind: "failed", text: "The check failed: 3 tests.", tried: ["The first try ran out of time."] }, ...i });
export const working = (n, i = {}) => issue(n, "working", { begun: min(8), by: "a1", since: min(8), can: ["drop", "hold"], files: [{ path: "src/list.js", kind: "changed", plus: null, minus: null, what: null, diff: null }], log: [{ at: min(8), who: "a1", text: "Began", kind: "step" }], ...i });
export const queued = (n, i = {}) => issue(n, "queued", { can: ["drop", "hold", "first"], ...i });
export const suggested = (n, i = {}) => issue(n, "suggested", { can: ["dismiss"], ...i });
export const done = (n, i = {}) => issue(n, "done", { step: 3, doneAt: min(n), begun: min(n + 20), result: review(n).result, review: { by: "a1", says: null, rounds: 1 }, ...i });
export const dropped = (n, i = {}) => issue(n, "dropped", { can: ["restore"], ...i });

const STEPS = [["implement", "Implement", "writer"], ["review", "Review", "reviewer"], ["land", "Deliver", "sia"]].map(([id, name, role]) => ({ id, name, role, does: `Is at ${name}` }));
export const EMPTY = {
  now: NOW, projects: [], issues: [], lines: [], agents: [], work: [], decided: [], found: [], trouble: [],
  settings: { running: true, atOnce: 2, paused: false, stopped: null, lastVisit: min(600), plan: null }, home: { command: "sia --home ~/sia-home", setup: null, local: true, viewOnly: null },
};
const FULL = {
  ...EMPTY, projects: [project("my-app"), project("other", { goal: { text: null, conditions: [], repo: null }, worktrees: null })],
  issues: [question(1), mayStart(2), review(3), failed(4), working(5), queued(6), queued(7), suggested(8), suggested(9, { held: min(9), from: YOU }), done(10), dropped(11)],
  lines: [{ id: "default", name: "Default Line", what: "Any change.", usual: 12, unsure: null, steps: STEPS }], agents: [{ id: "a1", name: "Agent 1", role: null, program: "Cursor" }, { id: "a2", name: "Agent 2", role: null, program: "Claude Code" }],
  work: [{ by: "a1", key: "#5", project: "my-app", n: 5, title: "Title 5", step: 0, name: "Implement", from: min(8), to: null }, { by: "a2", key: "#10", project: "my-app", n: 10, title: "Title 10", step: 1, name: "Review", from: min(40), to: min(30) }],
  decided: [{ at: min(20), project: "my-app", n: 6, key: "#6", by: "The keeper", text: "Approved #6, Title 6", why: "It is small.", back: null, taken: false }],
  settings: { ...EMPTY.settings, plan: { used: 40, resets: "18:00", program: "Cursor" } },
};
/** As the store gives it: with the person's moves on top, and when it was read. */
export const stateOf = (more = {}, { moves = [], asOf = NOW } = {}) => ({ ...after({ ...FULL, ...more }, moves), asOf });
export const empty = (more = {}) => stateOf({ ...EMPTY, ...more });
/** Before anything was read: what is empty in it is not known. */
export const unread = (more = {}) => stateOf({ ...EMPTY, now: 0, work: null, settings: { running: null, atOnce: null, paused: null, stopped: null, lastVisit: null, plan: null }, home: null, ...more }, { asOf: null });

/** What this window knows. */
export const uiOf = (hash = "#/", more = {}) => ({
  route: { view: hash.split("/")[1] ?? "", a: hash.split("/").slice(2).join("/") }, room: "mac", side: true, theme: "system", lock: null, open: new Set(), seen: new Set(), drafts: {}, here: null, behind: null, dialog: null, pop: null, wrong: null,
  find: { text: "", at: 0 }, ask: { text: "", project: "" }, leader: { can: null, busy: false, raw: "", said: null, cards: [], earlier: null }, trace: null, stopping: false, notice: null, undo: null, redo: null, ...more,
});
