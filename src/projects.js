// Pure functions: the projects of a home, and the worktrees of one of them. A worktree here is a folder of its own with a copy of the
// project: the one that each unfinished Run works in, and the git worktrees that the person made. The Runs come from what model.js says
// of them, as everywhere; what is in the folders comes from a look at them (server/worktrees.js).

/** How many of SIA's worktrees a page lists, and so how many a look reads. */
export const WORKTREES_MAX = 20;

export const SIA_ITSELF = "sia";
export const projectLabel = (name) => (name === SIA_ITSELF ? "SIA itself" : name);

const IN_USE = ["running", "waiting", "stopped"];

/** The Runs of a project whose worktree is still in use: the ones at work first, then the newest. */
export const openRuns = (runs, project) =>
  runs
    .filter((r) => r.agency === project && !r.picking && IN_USE.includes(r.state))
    .sort((a, b) => IN_USE.indexOf(a.state) - IN_USE.indexOf(b.state) || (b.startMs ?? -Infinity) - (a.startMs ?? -Infinity));

/** Whether the projects are known at all: they are in SIA's settings, which can be unreadable. */
export const projectsKnown = (vm) => vm !== null && vm.source.kind === "live" && vm.seatsKnown;

/** The projects, each with its open Runs. SIA itself is among them once it has worked on itself. */
export function projectList(vm) {
  const itself = vm.runs.some((r) => r.agency === SIA_ITSELF && !r.picking);
  return [...vm.projects, ...(itself ? [SIA_ITSELF] : [])].map((name) => ({ name, label: projectLabel(name), open: openRuns(vm.runs, name) }));
}

const DOING = { implement: "Being written", review: "In review", check: "Being checked", land: "Being delivered" };

/** What happens in the worktree of this Run now, in words, and for how long. `panel` is the "Waiting on you" list, or null before there is one. */
export function doing(run, panel = null) {
  if (run.state === "stopped") return { text: "Stopped", since: "" };
  if (run.state === "waiting") return { text: panel?.runs?.some((r) => r.id === run.id && r.why === "answered") ? "All answers in" : "Waiting for you", since: "" };
  const at = run.stations.findLast((s) => s.open);
  if (!at) return { text: "Under way", since: "" };
  return { text: Object.hasOwn(DOING, at.station) ? DOING[at.station] : `At ${at.label}`, since: at.ms === null ? "" : at.durationText };
}

/**
 * What is known of a project's folders: `state` is "loading"; "read"; "lost", when the last look failed and `runs` and `own` are from
 * the one before, if there was one; or "none", on a server that only shows and has no such answer. `own` is undefined as long as no
 * look has said anything of the person's folder, and null when the home does not record it.
 */
export const newLook = (project = "") => ({ project, state: "loading", runs: [], own: undefined, problem: "" });

/** The next look after an answer: { status, body }, or { status: 0, body: { error } } when no answer came. A server that only shows says in plain text that it has none, so its `body` is null. */
export function applyLook(look, { status, body }) {
  if (status === 200 && Array.isArray(body?.runs)) return { ...look, state: "read", runs: body.runs, own: body.own ?? null, problem: "" };
  if (look.state === "loading" && !body && [404, 405, 501].includes(status)) return { ...look, state: "none" };
  return { ...look, state: "lost", problem: body?.error || `HTTP ${status}` };
}

/** "src/a.py" -> ["src/", "a.py"] */
export const splitPath = (path) => {
  const at = path.lastIndexOf("/") + 1;
  return [path.slice(0, at), path.slice(at)];
};

/** How many files changed, in words. A count that is not whole is the least there are. */
export function filesText({ count, whole }) {
  if (!count) return whole ? "No file changed yet" : "Changed files: not known, there is too much to compare";
  return `${whole ? "" : "At least "}${count} ${count === 1 ? "file" : "files"} changed`;
}

/** Whether a worktree of the person's has work that is in no commit, in words. */
export function unsavedText({ unsaved }) {
  if (unsaved === null || unsaved === undefined) return "Unsaved changes: not known";
  return unsaved === 0 ? "No unsaved changes" : unsaved === 1 ? "1 unsaved change" : `${unsaved} unsaved changes`;
}
