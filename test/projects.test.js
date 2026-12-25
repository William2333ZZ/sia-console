// The Projects pages: the list, and one project with its worktrees. On any home, before anything is known, and with odd names in them.
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildConsole } from "../src/model.js";
import { WORKTREES_MAX, applyLook, doing, filesText, newLook, openRuns, projectList, splitPath, unsavedText } from "../src/projects.js";
import { focusKeyOf } from "../src/focus.js";
import { renderNav, renderProject, renderProjects, renderProjectsFigures, renderRun } from "../src/pages.js";

const evil = `<img src=x onerror="alert(1)">`;
const AT = "2026-12-14T10:00:00+08:00";
const LIVE = { kind: "live", contact: "live", reason: "" };
const run = (n, over = {}) => ({ id: `a-000${n}`, item: n, order: `#${n}`, title: `Order ${n}`, agency: "my-app", category: "default", seat: 1, state: "running", started: `2026-12-14T09:0${n}:00+08:00`, stations: [{ station: "implement", start: "2026-12-14T09:48:00+08:00", end: null }], ...over });
const vmOf = (runs = [], over = {}, source = LIVE) => buildConsole({ generated_at: AT, window: { start: "2026-12-14T09:00:00+08:00", end: AT }, agencies: ["sia", "my-app"], records: "read", run_stats: { total: runs.length }, seats: [{ id: 1, state: "idle", segments: [] }], runs, ...over }, { source, clock: Date.parse(AT) });
const COMMIT = "3fa9c2e1".repeat(5);
const seen = (id, over = {}) => ({ run: id, folder: `/h/work/${id}/impl`, from: { branch: "main", commit: COMMIT }, files: { count: 0, whole: true, list: [] }, problem: null, ...over });
const read = (runs = [], own = null) => applyLook(newLook("my-app"), { status: 200, body: { runs, own } });
const page = (vm, look = read(), ...rest) => renderProject(vm, "my-app", look, ...rest);
const text = (html) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
const rows = (html) => html.split('<li class="tree">').slice(1).map((part) => part.split(/<\/div><\/li>/)[0]);

test("a project's page tells each worktree in use: its Order, its Run, where it started, what happens in it, its files and its folder", () => {
  const files = { count: 6, whole: true, list: [["M", "app.py"], ["D", "old.py"], ["A", "src/deep/new.py"], ["A", "t1"], ["A", "t2"], ["A", "t3"]] };
  const html = page(vmOf([run(1)]), read([seen("a-0001", { files })]));
  const [row] = rows(html);
  assert.match(html, /<h1 class="run-title" id="project-title" tabindex="-1">my-app<\/h1>/);
  assert.match(html, /<h2 class="sub-title">Worktrees<\/h2><p class="sub-meta">1 in use<\/p>/);
  assert.match(row, /<span class="stamp solid"><span aria-hidden="true">●<\/span><span>Being written<\/span><\/span><span class="tree-since">for 12 min<\/span>/);
  assert.match(row, /<h3 class="tree-title"><a href="#\/runs\/a-0001"[^>]*>Order 1<\/a><\/h3>/);
  assert.match(row, /<a class="link" href="#\/runs\/a-0001"[^>]*>a-0001<\/a> · #1/);
  assert.match(text(row), /From main at 3fa9c2e 6 files changed Changed app\.py Deleted old\.py New src\/deep\/ new\.py New t1 2 more New t2 New t3/);
  assert.match(row, /<p class="path"><code>\/h\/work\/a-0001\/impl<\/code><button type="button" class="btn small" data-copy="\/h\/work\/a-0001\/impl">Copy folder/);
  assert.doesNotMatch(html, /data-w=|<form|<input/, "the page only shows");
});

test("what happens in a worktree is said in words, and what waits for the person leads to Needs you", () => {
  const at = (station) => run(1, { stations: [{ station: "implement", start: AT, end: AT }, { station, start: AT, end: null }] });
  const says = (raw, panel) => doing(vmOf([raw]).runs[0], panel).text;
  assert.deepEqual(["implement", "review", "check", "land", "mystery"].map((s) => says(at(s))), ["Being written", "In review", "Being checked", "Being delivered", "At mystery"]);
  assert.equal(says(run(1, { stations: [] })), "Under way");
  assert.equal(says(run(1, { state: "stopped" })), "Stopped");
  assert.equal(says(run(1, { state: "waiting" })), "Waiting for you");
  assert.equal(says(run(1, { state: "waiting" }), { runs: [{ id: "a-0001", why: "answered" }] }), "All answers in");
  for (const state of ["waiting", "stopped"]) assert.match(page(vmOf([run(1, { state })])), /<a class="link" href="#\/needs"[^>]*>Go to Needs you<\/a>/, state);
  assert.match(page(vmOf([run(1, { state: "waiting" })])), /<span class="stamp act"><span aria-hidden="true">◐<\/span><span>Waiting for you<\/span>/);
  assert.doesNotMatch(page(vmOf([run(1)])), /Go to Needs you/);
});

test("the ones at work come first, then the newest; a Run that is over, one that picks, and another project's are not there", () => {
  const vm = vmOf([run(1, { state: "stopped" }), run(2), run(3, { state: "waiting" }), run(4), run(5, { state: "succeeded", ended: AT }), run(6, { state: "failed", ended: AT }), run(7, { category: "picking" }), run(8, { agency: "other" })]);
  assert.deepEqual(openRuns(vm.runs, "my-app").map((r) => r.id), ["a-0004", "a-0002", "a-0003", "a-0001"]);
  const html = page(vm);
  assert.equal(rows(html).length, 4);
  assert.match(html, /When a Run is over, its worktree leaves this list, and <a href="#\/runs"[^>]*>Runs<\/a> has what came of it/);
});

test("the list stays short, and says how many it leaves out", () => {
  const html = page(vmOf(Array.from({ length: WORKTREES_MAX + 3 }, (_, i) => run(1, { id: `a-1${String(i).padStart(3, "0")}` }))));
  assert.equal(rows(html).length, WORKTREES_MAX);
  assert.match(html, /3 more are in use\. <a href="#\/runs"[^>]*>All Runs<\/a>/);
});

test("with no worktree the page says what one is, for somebody who does not know the word, and how to get one", () => {
  const html = page(vmOf());
  assert.match(text(html), /Nothing is being worked on right now\. A worktree is a separate copy of the project\. SIA makes one for each Order it works on, so your own folder stays as it is\. Each is listed here while SIA works in it: .* ask for something on Home and approve the Order\./);
  assert.doesNotMatch(html, /<ul>/);
});

test("not known is never told as none, and a problem is told with the Run it is about", () => {
  const gap = page(vmOf([], { warnings: ["events.jsonl: skipped 2 unreadable lines"] }));
  assert.match(gap, /The worktrees are unknown\./);
  assert.doesNotMatch(gap, /Nothing is being worked on/);
  assert.match(page(vmOf([run(1)], { warnings: ["events.jsonl: skipped 2 unreadable lines"] })), /<p class="sub-meta">1\+ in use<\/p>/, "at least that many");
  const unread = vmOf([], { agencies: [], warnings: ["config.json is not valid JSON"] });
  assert.match(page(unread), /The projects are unknown\./);
  assert.match(renderProjects(unread), /The projects are unknown\./);
  assert.doesNotMatch(renderProjects(unread), /No project yet/);
  assert.match(renderProjectsFigures(unread), /<b>—<\/b>projects/);
  assert.match(page(vmOf([run(1)]), newLook("my-app")), /Its files are being read\./);
  assert.match(page(vmOf([run(1)]), read()), /Its files are being read\./, "a Run that began after the last look");
  const making = page(vmOf([run(1)]), read([seen("a-0001", { files: null, problem: "SIA has not finished making this folder." })]));
  assert.match(making, /SIA has not finished making this folder\./);
  assert.doesNotMatch(making, /No file changed/);
});

test("a look that fails keeps the last files and says so; a server that only shows has none, and the Runs still stand there", () => {
  const vm = vmOf([run(1)]);
  const before = read([seen("a-0001", { files: { count: 1, whole: true, list: [["M", "app.py"]] } })]);
  const lost = applyLook(before, { status: 502, body: { error: "the look at its folders took too long" } });
  assert.match(page(vm, lost), /The folders could not be read just now: the look at its folders took too long\. What is shown of them is from the last time\.[\s\S]*app\.py/);
  assert.equal(applyLook(lost, { status: 200, body: { runs: [], own: null } }).problem, "");
  const first = page(vm, applyLook(newLook("my-app"), { status: 0, body: { error: "the local server did not answer" } }));
  assert.match(first, /could not be read just now: the local server did not answer\.<\/p>[\s\S]*Its files are not known\./);
  assert.equal(applyLook(before, { status: 500, body: null }).problem, "HTTP 500");
  for (const status of [404, 405, 501]) {
    const none = applyLook(newLook("my-app"), { status, body: null });
    assert.equal(none.state, "none");
    assert.match(page(vm, none), /Order 1[\s\S]*Their folders and files are shown only on the computer that SIA runs on\./);
    assert.doesNotMatch(page(vm, none), /class="err"|being read|class="path"/);
  }
  const damaged = applyLook(newLook("my-app"), { status: 404, body: { error: "/h/kernel/config.json is not valid JSON" } });
  assert.match(page(vm, damaged), /could not be read just now: \/h\/kernel\/config\.json is not valid JSON\.<\/p>/, "this server has the answer, and gives it once the file is whole");
});

test("a look that fails is told also when nothing is in work, and the person's own worktrees do not vanish without a reason", () => {
  const failed = { status: 502, body: { error: "the look at its folders took too long" } };
  const own = { folder: "/u/my-app", problem: null, more: 0, trees: [tree()] };
  const stale = page(vmOf(), applyLook(read([], own), failed));
  assert.match(stale, /could not be read just now: the look at its folders took too long\. What is shown of them is from the last time\.[\s\S]*Nothing is being worked on[\s\S]*Your folder/);
  const reloaded = page(vmOf(), applyLook(newLook("my-app"), failed));
  assert.match(reloaded, /could not be read just now: the look at its folders took too long\.<\/p>[\s\S]*Your own worktrees are not known\./);
  const none = page(vmOf(), applyLook(read([], null), failed));
  assert.match(none, /could not be read just now/);
  assert.match(none, /SIA does not know your own folder of this project\./, "this home records no folder, and that is known");
  assert.doesNotMatch(page(vmOf(), newLook("my-app")), /not known|Your own worktrees/, "the first look is not back yet");
});

test("every link of a project's page can be found again after a redraw, also where two lead to the same place", () => {
  const own = { folder: "/u/my-app", problem: null, more: 0, trees: [tree()] };
  const runs = [run(1, { state: "waiting" }), run(2, { state: "stopped" }), ...Array.from({ length: WORKTREES_MAX }, (_, i) => run(1, { id: `a-1${String(i).padStart(3, "0")}` }))];
  const html = page(vmOf(runs), read([seen("a-0001"), seen("a-0002")], own));
  const links = [...html.matchAll(/<a [^>]*>/g)].map(([a]) => a);
  const keys = links.map((a) => focusKeyOf({ id: "", tagName: "A", dataset: { spot: /data-spot="([^"]*)"/.exec(a)?.[1] }, getAttribute: () => /href="([^"]*)"/.exec(a)[1] }, String));
  const first = (key) => links.findIndex((a) => a.includes(` ${/\[(.*)\]/.exec(key)[1]}`));
  assert.ok(links.length > 40);
  assert.deepEqual(keys.map(first), links.map((_, i) => i));
});

test("the count of changed files is the least there are when a limit was reached, and what is not listed is counted", () => {
  assert.equal(filesText({ count: 1, whole: true }), "1 file changed");
  assert.equal(filesText({ count: 200, whole: false }), "At least 200 files changed");
  assert.equal(filesText({ count: 0, whole: true }), "No file changed yet");
  assert.match(filesText({ count: 0, whole: false }), /not known/);
  const html = page(vmOf([run(1)]), read([seen("a-0001", { files: { count: 500, whole: true, list: Array.from({ length: 200 }, (_, i) => ["A", `f${i}`]) } })]));
  assert.match(html, /<summary data-spot="files-a-0001">496 more<\/summary>[\s\S]*And 300 more, not listed here\./);
  assert.match(html, /<details data-files="a-0001">/);
  assert.match(page(vmOf([run(1)]), read([seen("a-0001", { files: { count: 9, whole: true, list: Array.from({ length: 9 }, (_, i) => ["A", `f${i}`]) } })]), null, new Set(["a-0001"])), /<details data-files="a-0001" open>/, "what the person opened stays open");
  assert.deepEqual([splitPath("a/b.py"), splitPath("b.py")], [["a/", "b.py"], ["", "b.py"]]);
});

test("where the work started: a commit, a project without one, a version of SIA", () => {
  const from = (f) => text(page(vmOf([run(1)]), read([seen("a-0001", { from: f })])));
  assert.match(from({ branch: "main", commit: null }), /From main , which had no commit yet/);
  assert.doesNotMatch(from({ branch: "main" }), /no commit yet/, "not known is not none");
  assert.match(from({ version: 12 }), /From SIA's version 12/);
  assert.match(from({ branch: null, commit: COMMIT }), /From a branch that is not recorded at 3fa9c2e/);
  assert.doesNotMatch(from(null), /From /);
});

const tree = (over = {}) => ({ folder: "/u/my-app", branch: "main", commit: COMMIT, subject: "Start", at: "2026-12-13T21:05:00+08:00", unsaved: 0, gone: false, ...over });

test("the person's own worktrees stand apart, with their branch, last commit and what is not saved", () => {
  const own = { folder: "/u/my-app", problem: null, more: 0, trees: [tree(), tree({ folder: "/u/my-app-menu", branch: "menu", unsaved: 2 }), tree({ folder: "/u/loose", branch: null, commit: null, subject: null, at: null, unsaved: null }), tree({ folder: "/u/gone", gone: true, unsaved: null })] };
  const html = page(vmOf(), read([], own));
  const says = rows(html.split("Your own worktrees")[1]).map(text);
  assert.equal(says.length, 4);
  assert.match(says[0], /✓ No unsaved changes main Your folder Start · 3fa9c2e · Dec 13 21:05 \/u\/my-app Copy folder/);
  assert.match(says[1], /◆ 2 unsaved changes menu my-app-menu/);
  assert.match(says[2], /\? Unsaved changes: not known On no branch loose No commit yet/);
  assert.match(says[3], /⊘ Its folder is gone/);
  assert.match(html, /SIA does not work in them\./);
  assert.match(page(vmOf(), read([], { ...own, trees: [tree()] })), /There is only one here, your folder itself\./);
  assert.doesNotMatch(page(vmOf(), read([], { ...own, trees: [tree()], more: 1 })), /only one here/);
  assert.match(text(page(vmOf(), read([], { folder: null, problem: "SIA's record of it could not be read.", trees: [], more: 0 }))), /Your own folder could not be read\. SIA&#39;s record of it could not be read\. $/);
  assert.match(page(vmOf(), read([], { ...own, more: 3 })), /7 on this computer[\s\S]*3 more are not listed\./);
  assert.match(text(page(vmOf(), read([], { folder: "/u/my-app", problem: "This folder is no longer there.", trees: [], more: 0 }))), /Your own folder could not be read\. This folder is no longer there\. SIA recorded it as \/u\/my-app \. To name another one, type in a terminal: sia project folder my-app &lt;your folder&gt;/);
  assert.equal(unsavedText({ unsaved: 1 }), "1 unsaved change");
});

test("without the person's own folder the page says how to name it, but not for SIA itself, which no command names", () => {
  const html = renderProject(vmOf(), "my-app", read([], null), null, new Set(), { local: false, sia: "/u/sia/bin/sia --home /u/h" });
  assert.match(text(html), /Your own worktrees SIA does not know your own folder of this project\. Name it in a terminal\. .* sia project folder my-app &lt;your folder&gt; Where this page says sia , type \/u\/sia\/bin\/sia --home \/u\/h/);
  assert.doesNotMatch(page(vmOf(), read([], null)), /Where this page says/, "nobody has said that sia is another word here");
  assert.doesNotMatch(renderProject(vmOf([run(1, { agency: "sia" })]), "sia", read([], null)), /Your own worktrees/);
});

test("a name from an agent, a branch or a folder is text on the page, never markup", () => {
  const files = { count: 1, whole: true, list: [["M", `${evil}/${evil}`], [evil, "x"]] };
  const own = { folder: evil, problem: null, more: 0, trees: [tree({ folder: evil, branch: evil, subject: evil, at: evil })] };
  const look = read([seen("a-0001", { folder: evil, from: { branch: evil, commit: evil }, files }), seen("a-0002", { files: null, problem: evil })], own);
  const vm = vmOf([run(1, { title: evil }), run(2)]);
  assert.ok(!page(vm, look).includes("<img"));
  assert.ok(!page(vm, applyLook(look, { status: 502, body: { error: evil } })).includes("<img"));
  assert.ok(!page(vmOf(), read([], { folder: evil, problem: evil, trees: [], more: 0 })).includes("<img"));
  assert.ok(!renderProject(vm, evil, newLook(evil)).includes("<img"));
});

test("the list of projects: each with what goes on in it, SIA itself only once it worked on itself, and how to add one", () => {
  const vm = vmOf([run(1), run(2, { state: "waiting" }), run(3, { state: "succeeded", ended: AT })]);
  assert.deepEqual(projectList(vm).map((p) => [p.name, p.open.length]), [["my-app", 2]]);
  const html = renderProjects(vm, { local: true, sia: "/u/sia/bin/sia --home /u/h" });
  assert.match(html, /<a class="prow" href="#\/projects\/my-app"><span class="prow-name">my-app<\/span>/);
  assert.match(text(html), /my-app ● 1 at work ◐ 1 waiting → Add a project\. In a terminal, .* sia start &lt;your project&#39;s folder&gt; Where this page says sia , type \/u\/sia\/bin\/sia --home \/u\/h/);
  assert.match(renderProjectsFigures(vm), /<b>1<\/b>project<[\s\S]*<b>2<\/b>worktrees in use/);
  const both = renderProjects(vmOf([run(1, { agency: "sia", state: "succeeded", ended: AT })]));
  assert.match(both, /href="#\/projects\/sia"><span class="prow-name">SIA itself<\/span><span class="prow-now"><span class="stamp dash"><span>Nothing in work<\/span>/);
  assert.match(renderProject(vmOf([run(1, { agency: "sia" })]), "sia", newLook("sia")), /<h1[^>]*>SIA itself<\/h1>[\s\S]*Order 1/);
});

test("a new home without a project says what one is and how to connect it, also where the Orders are on GitHub", () => {
  const fresh = vmOf([], { agencies: ["sia"], records: "none", run_stats: { total: null } });
  assert.match(text(renderProjects(fresh, { local: true, sia: null })), /No project yet\. A project is a folder of yours that SIA works on, .* sia start/);
  assert.match(renderProjects(fresh, { local: false, sia: null }), /sia project onboard &lt;owner&gt;\/&lt;repo&gt;/);
  assert.match(renderProjects(fresh), /sia start/, "before the server has said anything of the home");
});

test("a project that this home does not have leads back to the list; the menu counts the projects, and a Run leads to its own", () => {
  assert.match(renderProject(vmOf(), "nowhere", newLook("nowhere")), /This home has no project of that name\.[\s\S]*href="#\/projects"/);
  const nav = (vm) => /href="#\/projects"[\s\S]*?<\/a>/.exec(renderNav({ page: "projects", run: "", project: "my-app", show: "" }, { needs: { state: "ok", count: 0, items: [], resumable: 0, problem: "" }, figs: { busy: null, inFlight: null, waiting: null, version: null }, vm }))[0];
  assert.match(nav(vmOf()), /aria-current="page"[\s\S]*<span class="nav-c">1<\/span>/);
  assert.doesNotMatch(nav(null), /nav-c/);
  assert.match(renderRun(vmOf([run(1)]), "a-0001"), /<dt>Agency<\/dt><dd><a href="#\/projects\/my-app">my-app<\/a><\/dd>/);
  assert.doesNotMatch(renderRun(vmOf([run(1, { agency: "" })]), "a-0001"), /Agency/);
});
