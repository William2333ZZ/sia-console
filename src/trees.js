// The worktrees of a project: those that SIA works in with their issues, and the person's with what the project's own branch does not have yet.
// Pure functions from the state to HTML. src/views.js says where they stand. A row takes the focus (`tabindex`), because one without a link can be the first that comes after "Show 5 More".
import { working } from "./work.js";
import { esc, inline, many, link, find, project, ago, age, state, hint, track, stepNow, workRow } from "./parts.js";

/** Whether a worktree is on the project's own branch. Where that is not known, none is. */
export const onOwn = (p, w) => p.branch !== null && w.branch === p.branch;
/** Whether it is where the person works on the project itself: the folder that they connected, or the one with its own branch. */
const isHome = (p, w) => w.folder === p.folder || onOwn(p, w);
/** Whether it is done with: nothing in it is the only one of its kind. None of SIA's is, because `ahead` is not known of them. */
const isOver = (p, w) => !isHome(p, w) && w.changed === 0 && w.ahead === 0;
/**
 * What a project has, in the order in which it matters. `going` is each issue in work with its worktree, or with null: { i, w }. `rest` are the others that hold something: the person's own
 * place, then SIA's that stand still, then what else the person has, the newest commit first, as the look at them gives it. `over` are those that are done with.
 */
export function treesOf(s, p) {
  const left = new Set(p.worktrees), rank = (w) => (isHome(p, w) ? 0 : w.yours ? 2 : 1);
  const going = working(s, p.id).map((i) => { const w = [...left].find((w) => w.issue === i.key) ?? null; left.delete(w); return { i, w }; });
  return { going, rest: [...left].filter((w) => !isOver(p, w)).sort((a, b) => rank(a) - rank(b)), over: [...left].filter((w) => isOver(p, w)) };
}

/** The worktree that SIA works in for an issue, or null. */
export const treeOf = (s, i) => project(s, i.project).worktrees?.find((w) => w.issue === i.key) ?? null;

/** A branch by its name. SIA's copy of itself began at a version, which is said in words. */
const branch = (name) => (/^version /.test(name) ? esc(name) : `<code class="branch">${esc(name)}</code>`);
const own = (p) => (p.branch === null ? "the project’s own branch" : branch(p.branch));
/** A folder or a file in one line. Where that is too short its beginning gives way, because the name at the end tells them apart. The hint has the whole of it. */
export const pathLine = (folder) => `<span class="path" ${hint(folder)}><bdi dir="ltr">${esc(folder)}</bdi></span>`;
const said = (...parts) => { const text = parts.filter(Boolean).join(", "); return text.charAt(0).toUpperCase() + text.slice(1); };

const soFar = (w) => (w.changed === null ? "not known what changed" : w.changed ? `${w.atLeast ? "at least " : ""}${many(w.changed, "file")} changed so far` : "nothing changed yet");
/** Where SIA's copy began, which branch its work gets on GitHub, and how much is different in it by now. Who has no git of their own (`plain`) hears only how much. */
export const copySays = (w, plain = false) => said(!plain && w.from && `from ${branch(w.from)}`, !plain && w.to && `will be branch ${branch(w.to)}`, soFar(w));
/** What one of the person's has that the project's own branch has not. */
export const treeSays = (p, w) => said(w.changed === null ? "not known what is not committed" : w.changed && `${many(w.changed, "file")} not committed`, !onOwn(p, w) && (w.ahead === null ? `not known what is not in ${own(p)}` : w.ahead && `${many(w.ahead, "commit")} not in ${own(p)}`))
  || (onOwn(p, w) ? "Nothing to commit" : `All of it is in ${own(p)}`);

const copied = (w) => `${copySays(w)}${pathLine(w.folder)}`;
/** An issue in work: the row that it has everywhere, with its worktree under the title. */
export const goingRow = (s, { i, w }) => workRow(s, i, { sym: false, under: w ? copied(w) : "" });
/** One of SIA's in which nothing goes on, with where its issue stands. */
export function copyRow(s, w) {
  const i = w.issue && find(s, w.issue), title = `<span class="t">${i ? inline(i.title) : "Not known for which issue"}</span><small class="under">${copied(w)}</small>`;
  const where = !i ? "" : i.state === "working" ? "<small>Another try</small>" : i.state !== "needs" ? state(i) : `<span class="way">${track(s, i)}<small>${esc(stepNow(s, i).name)}</small></span><span class="says"><small>Stands still${i.since === null ? "" : ` for ${age(s, i.since)}`}</small></span>`;
  return `<li class="row work nosym" data-row data-key="${esc(w.folder)}" tabindex="-1"><span class="cell">${i ? `<a class="main" href="${link(i)}">${title}</a>` : `<span>${title}</span>`}</span><span class="where">${where}</span><small class="time"></small></li>`;
}
/** One of the person's. `beside` is what the page says and offers about what is unsaved there. */
export const treeRow = (s, p, w, beside = "") => `<li class="row tree" data-key="${esc(w.folder)}" tabindex="-1"><span class="cell"><span><span class="t">${w.branch === null ? "On no branch" : `<code>${esc(w.branch)}</code>`}</span><small class="under">${pathLine(w.folder)}</small></span></span>
  <span class="holds">${treeSays(p, w)}${w.last ? `<small class="under">${esc(w.last.says)}</small>` : ""}</span><small class="time">${w.last ? ago(s, w.last.at) : ""}</small>${beside && `<div class="unsaved">${beside}</div>`}</li>`;
/** Either kind for somebody who has no git of their own: what a folder is for and how much is different in it. */
export function folderRow(s, w) {
  const i = w.issue && find(s, w.issue), title = w.yours ? "Your folder" : i ? `<a href="${link(i)}">${inline(i.title)}</a>` : "Not known for which issue";
  return `<li data-key="${esc(w.folder)}" tabindex="-1">${title}<small>${!w.yours ? copySays(w, true) : said(w.changed === null ? "not known what changed" : w.changed ? `${many(w.changed, "file")} changed` : "nothing changed")}</small><small>${pathLine(w.folder)}</small></li>`;
}

/** The project's own branch, and how many worktrees it has: SIA's, and the person's with those that are not in the list. `what` is the word for them, where no heading says it. "" where nothing is known. */
export function countSays(p, what = "") {
  const all = p.worktrees ?? [], yours = all.filter((w) => w.yours).length + p.moreTrees, sia = all.filter((w) => !w.yours).length;
  const counts = [[sia, "SIA’s"], [yours, "yours"]].filter(([n]) => n).map(([n, whose], k) => `${what && !k ? many(n, what) : n} of ${whose}`);
  return said(p.branch && `branch ${branch(p.branch)}`, counts.join(" and "));
}
