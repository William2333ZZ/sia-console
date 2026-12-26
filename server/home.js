// What a SIA home says about itself: SIA's own program, where its Orders go, its goal repository.
// It is read again on every use, so a project connected later shows up by itself, and it is never written.
import { existsSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { PROJECT, REPO, shellWord } from "../src/waiting.js";

const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const obj = (v) => (isObj(v) ? v : {});
const repoOf = (v) => (typeof v === "string" && REPO.test(v) ? v : null);
const textOr = (v, other) => (typeof v === "string" && v.trim() ? v.trim() : other);
export const isFile = (path) => statSync(path, { throwIfNoEntry: false })?.isFile() ?? false;

const HIDES_A_FAILURE = /\|\|?|;|\n|(?<![&<>])&(?![&>])/, QUOTED = /\\.|'[^']*'|"(?:\\.|[^"\\])*"/gs;
/** The command that tests a project, as a person types it. SIA keeps it in words, and one that needs a shell as what that shell gets (its kernel/project_tree.py). */
function commandOf(check) {
  if (!Array.isArray(check) || !check.length || !check.every((word) => typeof word === "string")) return null;
  const inShell = check.length === 3 && check[0] === "sh" && check[1] === "-c" && !HIDES_A_FAILURE.test(check[2].replace(QUOTED, "x"));
  return inShell ? check[2] : check.map(shellWord).join(" ");
}

/** SIA's own test for a home: this file is there. */
export const isHome = (dir) => isFile(join(dir, "kernel/config.json"));

/** bin/sia in a clone of SIA, or null when the folder is something else. */
const programIn = (dir) => (isFile(join(dir, "bin/sia")) && existsSync(join(dir, "kernel")) ? join(dir, "bin/sia") : null);

/**
 * SIA's program for this home. A home records its clone and its Kernel only once a Kernel was stored in it; one made by
 * `sia start` has neither, so the last try is `beside`, a clone of SIA next to the console's own folder.
 */
function findSia(dir, beside) {
  let store = {};
  try {
    store = obj(JSON.parse(readFileSync(join(dir, "kernel/kernels/current.json"), "utf8")));
  } catch {}
  const stored = typeof store.current === "string" ? join(dir, "kernel/kernels", store.current, "bin/sia") : null;
  return (typeof store.repo === "string" && programIn(store.repo)) || (stored && isFile(stored) ? stored : null) || (beside && programIn(beside));
}

/** The projects of a home, as [name, what its settings say]. */
const projectsOf = (config) => Object.entries(obj(config.projects)).filter(([id, p]) => id !== "sia" && PROJECT.test(id) && isObj(p));

/**
 * The places an Order can go to, and so the whole list of what may be written to: { id, name, where, labels }.
 * `where` is the GitHub repository SIA reads that project's Orders from, or null when the home keeps them itself.
 */
function orderPlaces(config) {
  const github = obj(config.github);
  const local = github.kind === "local";
  const shared = github.kind === "gh" ? repoOf(github.repo) : null;
  const places = projectsOf(config).map(([id, p]) => {
    const own = github.kind === "gh" && p.queue === "own";
    return { id, name: id, where: local ? null : own ? repoOf(p.repo) : shared, labels: local || own ? [] : [`project:${id}`] };
  });
  return [...places.sort((a, b) => (a.id < b.id ? -1 : 1)), { id: "sia", name: "SIA itself", where: shared, labels: [] }].filter((p) => local || p.where !== null);
}

/**
 * SIA's queues, as the Kernel keeps them (its kernel/desks.py): its own, shared by the projects, and one for each project that has its
 * Orders in its own repository. { name, projects, registered, repo, file, records, trusted }: `projects` are the ones whose issues are in it,
 * `registered` are all of the home. The issues are in the GitHub repository `repo` or, in a home that keeps them itself, in `file`; when
 * the settings name neither, both are null. `records` is the folder of SIA's approvals. `trusted` are the accounts whose issues SIA
 * takes, in lower case; null: everybody's.
 */
function issueQueues(dir, config) {
  const github = obj(config.github);
  const local = github.kind === "local";
  const state = join(dir, "kernel/state");
  const registered = projectsOf(config).map(([id]) => id).sort();
  const queue = (name, projects, at, folder, records) => {
    const repo = github.kind === "gh" ? repoOf(at) : null;
    const others = Array.isArray(github.trusted_authors) ? github.trusted_authors : [];
    const trusted = repo && [repo.split("/")[0], ...others].map((a) => String(a).toLowerCase());
    return { name, projects, registered, repo, file: local ? join(folder, "local-queue.json") : null, records, trusted };
  };
  const own = projectsOf(config).filter(([, p]) => p.queue === "own");
  const shared = registered.filter((id) => !own.some(([o]) => o === id));
  return [
    ...own.map(([id, p]) => queue(id, [id], p.repo, join(state, "projects", id), join(state, "projects", id, "queue", (repoOf(p.repo) ?? "").toLowerCase()))),
    queue("sia", [...shared, "sia"], github.repo, state, state),
  ];
}

/** Why no `sia` command can run yet, with what to type instead: { text, command }; null when one can. */
export function setupNeeded(home, sia) {
  if (sia) return null;
  const again = `npm start -- --home ${shellWord(home.dir)}`;
  if (home.error) return { text: `${home.error}. Stop the console with Ctrl+C and name your home again:`, command: again };
  return { text: "This home does not say where SIA's own program is, so the console cannot read the inbox, file an Order or stop SIA. Stop the console with Ctrl+C and name the folder you cloned SIA into:", command: `${again} --sia ~/sia` };
}

/**
 * Never throws: a home that cannot be read has `error`, no projects, no places and no goal repository. Only the command line passes
 * `beside`, so that nothing else, a test above all, finds a real SIA by where this folder happens to be.
 */
export function readHome(dir, { beside = null } = {}) {
  const file = join(dir, "kernel/config.json");
  let config = null;
  let error = null;
  try {
    config = JSON.parse(readFileSync(file, "utf8"));
    if (!isObj(config)) error = `${file} is not an object`;
  } catch (e) {
    error = e.code === "ENOENT" ? `${dir} is not a SIA home: it has no kernel/config.json` : e instanceof SyntaxError ? `${file} is not valid JSON` : `${file} cannot be read: ${e.message}`;
  }
  const c = error ? {} : config;
  return {
    dir,
    error,
    sia: findSia(dir, beside),
    local: obj(c.github).kind === "local",
    projects: projectsOf(c).map(([id]) => id),
    about: Object.fromEntries(projectsOf(c).map(([id, p]) => [id, { goal: textOr(p.goal, null), branch: textOr(p.branch, "main"), repo: repoOf(p.repo), folder: textOr(p.folder, null), check: commandOf(p.check) }])), // SIA's own default
    places: orderPlaces(c),
    queues: issueQueues(dir, c),
    goalRepo: repoOf(obj(c.picking).goal_repo),
  };
}
