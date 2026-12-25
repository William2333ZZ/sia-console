// Pure functions: the name of a project, and its Runs that have a folder of their own.

/** How many of SIA's worktrees a look reads. */
export const WORKTREES_MAX = 20;

export const SIA_ITSELF = "sia";
export const projectLabel = (name) => (name === SIA_ITSELF ? "SIA itself" : name);

const IN_USE = ["running", "waiting", "stopped"];

/** The Runs of a project whose worktree is still in use: the ones at work first, then the newest. */
export const openRuns = (runs, project) =>
  runs
    .filter((r) => r.agency === project && !r.picking && IN_USE.includes(r.state))
    .sort((a, b) => IN_USE.indexOf(a.state) - IN_USE.indexOf(b.state) || (b.startMs ?? -Infinity) - (a.startMs ?? -Infinity));
