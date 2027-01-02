// Every view in every state: with something in it, empty, not known, and with texts that are far too long. What a click does is in page.test.js.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { shell, locked, route, viewOf } from "../src/shell.js";
import * as over from "../src/over.js";
import { COMMANDS, STARTS, canFollow } from "../src/buttons.js";
import { FROM_SIA, askedBy } from "../src/desk-issue.js";
import { SIA_ITSELF } from "../src/projects.js";
import { icon, inline, md, plain, FIND_APP } from "../src/parts.js";
import { FIRST_TESTS, after, nextStep, sawOf } from "../src/work.js";
import { wishOf } from "../src/writer.js";
import { answered, begin, given, heard, isOpen, known, next, rewrite, takes, unheard, written } from "../src/connect.js";
import { NOW, min, asSiaAsks, stateOf, empty, fresh, unread, uiOf, line, STEPS, wayOf, works, news, step, tree, copy, project, tests, toBring, stuck, builtOn, issue, question, mayStart, left, review, failed, advice, working, queued, suggested, done, dropped, meters } from "./page-state.js";

const DOES = new Set(readFileSync(new URL("../src/main.js", import.meta.url), "utf8").split("const DO = {")[1].split("\n};")[0].match(/(?<=^|[ ,{])\w+(?=: )/gm));
const words = (html) => html.replace(/<svg.*?<\/svg>/gs, "").replace(/<[^>]*>/g, " ").replace(/&#(\d+);/g, (_, c) => String.fromCharCode(c)).replace(/\s+/g, " ").replace(/ ([.,?!…])/g, "$1").trim();
const VOID = ["br", "hr", "input", "path", "rect", "circle"];

/** What must be true of all HTML that the page makes. */
function sound(html, where = "") {
  assert.doesNotMatch(words(html), /\b(undefined|null|NaN|Infinity)\b|\[object/, where);
  const open = [], keysIn = [new Set()]; // morph.js takes two neighbours with one key for one element
  for (const [tag, end, name, self] of html.matchAll(/<(\/?)([a-z][\w]*)(?:"[^"]*"|[^">])*?(\/?)>/g)) {
    if (end) { assert.equal(open.pop(), name, `${where}: ${tag} closes something else`); keysIn.pop(); continue; }
    const key = / data-key="([^"]*)"/.exec(tag)?.[1];
    assert.ok(!key || !keysIn.at(-1).has(key), `${where}: twice ${key}`);
    keysIn.at(-1).add(key);
    if (!self && !VOID.includes(name)) { open.push(name); keysIn.push(new Set()); }
  }
  assert.deepEqual(open, [], `${where}: left open`);
  for (const [, does] of html.matchAll(/data-do="([^"]*)"/g)) assert.ok(DOES.has(does), `${where}: no click does "${does}"`);
  for (const [button, inside] of html.matchAll(/<button[^>]*>(.*?)<\/button>/gs)) assert.ok(words(inside) || /aria-label="[^"]+"/.test(button), `${where}: a button without a name: ${button}`);
  const keys = [...html.matchAll(/<(?:li|section|article|details|tr)[^>]* data-key="([^"]*)"/g)].map((m) => m[1]);
  assert.ok(keys.every((k) => k !== ""), where);
  return html;
}
const ROOMS = ["mac", "pad", "phone"];
const FILE = { path: "src/list.js", how: "changed", plus: 2, minus: 1, cut: false, diff: "@@ -4,3 +4,4 @@ function list() {\n const a = 1;\n-sort(a);\n+sort(a, by);\n+draw(a);\n end();" };
const CHANGE = { files: [FILE, { path: "docs/list.md", how: "new", plus: 1, minus: 0, cut: false, diff: "@@ -0,0 +1 @@\n+# Lists" }, { path: "old.txt", how: "deleted", plus: 0, minus: 1, cut: false, diff: "@@ -1 +0,0 @@\n-x" }], more: 0, why: null };
/** The answer about a SIA that does not know the command. */
const NOT_KNOWN = { files: null, more: 0, why: null };
const PLAN = [{ text: "Write the failing test", state: "done" }, { text: "Fix the sort", state: "now" }, { text: "Say what changed", state: "later" }];
/** Something of each kind that SIA would answer, with the page's yes switched off for all but #7. #5 is the person's own to look at, and #6 is decided elsewhere. */
const ADVISED = [mayStart(1, advice("yes")), mayStart(2, advice("no")), failed(3, advice("yes")), failed(4, advice("no")), mayStart(5, advice("yes", { alone: "It changes who may approve." })), review(6, {}, advice("yes")), failed(7, { ...advice("yes"), can: ["retry", "drop"] }), suggested(8, advice("no")), review(9)];
/** Why SIA takes no issues for a project: one that only the person can end, and one that SIA tries again by itself. */
const PUBLIC = { since: min(4 * 1440), repo: "someone/my-app", why: "someone/my-app is a public repository, and SIA writes nothing there.", settledBy: "project public my-app yes" };
const SILENT = { since: min(25), repo: "someone/my-app", why: "Cannot find out whether someone/my-app is private", settledBy: "" };
const shut = (closed, issues) => stateOf({ projects: [project("my-app", { closed, place: { id: "my-app", where: "someone/orders" } }), project("other")], ...(issues && { issues }) });
/** The view at this address, checked on every width. Returns its words on a Mac. */
function at(s, hash, more = {}) {
  const drawn = ROOMS.map((room) => sound(shell(s, uiOf(hash, { room, here: hash.startsWith("#/i/") ? hash.slice(4) : null, ...more })), `${hash} on a ${room}`));
  return { html: drawn[0], says: words(drawn[0]), phone: words(drawn[2]) };
}
const inMain = (html) => words(html.split("<main")[1].replace(/^[^>]*>/, "").split("</main>")[0]);
const button = (html, label) => [...html.matchAll(/<(?:button|a)\b[^>]*>(.*?)<\/(?:button|a)>/gs)].find(([, inside]) => words(inside) === label)?.[0] ?? null;
const VIEWS = ["#/", "#/projects", "#/p/my-app", "#/p/other", "#/next", "#/lines", "#/line/default", "#/line/own", "#/line/none", ...Array.from({ length: 11 }, (_, k) => `#/i/#${k + 1}`)];

test("every view draws in every state, on every width", () => {
  const all = { full: stateOf(), closed: shut(PUBLIC), silent: shut(SILENT), fresh: fresh(), atWork: stateOf({ here: { "#5": news({ todo: PLAN }) } }), toBring: stateOf({ issues: [done(1, { inFolder: false }), done(10, { inFolder: true })], projects: [project("my-app", toBring([1, 10])), project("other", toBring([2], { changes: [{ key: null, title: null }], stuck: [stuck(2, "a.js"), { ...stuck(3), key: null, title: null }] }))] }), unknownFolder: stateOf({ projects: [project("my-app", toBring([], { changes: null })), project("other")] }), finished: stateOf({ issues: [review(3, {}, { changedBy: "a-0003" }), done(10, { changedBy: "a-0010" })] }), empty: empty(), unread: unread(), bare: stateOf({ lines: [], work: null, decided: [], settings: { atOnce: null, programs: null, paused: null, stopped: null, lastVisit: null, plan: null }, home: null }), advised: stateOf({ issues: ADVISED }), stopped: stateOf({ settings: { atOnce: 2, programs: ["Cursor"], paused: { by: "sia", since: null, why: null }, stopped: { why: "The plan of Cursor is used up.", until: "18:00" }, lastVisit: NOW, plan: { used: 100, resets: "18:00", program: "Cursor" } } }) };
  for (const s of Object.values(all)) for (const hash of [...VIEWS, "#/p/none", "#/i/none", "#/nowhere"]) for (const has of [CHANGE, null, NOT_KNOWN]) at(s, hash, { changes: new Map(["a-0003", "a-0010"].map((run) => [run, has])), open: new Set(["a-0003.0", "a-0010.0"]) });
});

test("text of others is text: nothing in it becomes a part of the page", () => {
  const bad = `<img src=x onerror=alert(1)>"'&<b data-do="stop">`, i = { title: bad, ask: bad, unsure: bad, from: { who: "other", why: bad, run: null, issue: null, name: bad }, log: [{ at: NOW, who: null, text: bad, kind: "step" }], files: [{ path: bad, kind: "new" }], changedBy: bad, touches: bad, waitsFor: bad };
  const s = stateOf({
    here: { "#5": news({ going: [step("searches", 2, bad), step("runs", 1, bad)], last: ["reads", "changes", "runs", "waits", "searches"].map((does) => step(does, 3, bad)), todo: [{ text: bad, state: "now" }] }) },
    projects: [project("my-app", { name: bad, what: bad, goal: { text: bad, repo: null, groups: [], conditions: [] }, worktrees: [tree({ branch: bad, folder: bad, changed: 1, last: { at: NOW, says: bad } }), copy(5, { from: bad, folder: `${bad}5` }), copy(9, { folder: `${bad}9` })], place: { id: "my-app", where: bad } })],
    issues: [question(1, { text: bad, why: bad, options: [bad, "B"], whole: bad, marked: true }, i), mayStart(2, { ...i, ...advice("yes", { why: bad }) }), mayStart(12, { ...i, ...advice("no", { why: bad }) }), mayStart(13, { ...i, ...advice("yes", { why: bad, alone: bad }) }), review(3, { text: bad, pull: { name: bad, url: `https://x/${bad}`, fits: false, checks: { says: "failed", failed: [bad, bad, bad, bad] } } }, { ...i, result: { says: bad, tests: null, try: bad, care: bad, note: bad, link: { text: bad, url: "" } } }), failed(4, { ...i, ...advice("yes", { why: bad }), need: { ...failed(4).need, text: bad, tried: [bad] } }), working(5, i), queued(6, i), suggested(8, { ...i, ...advice("no", { why: bad }) }), done(10, i), dropped(11, i)],
    decided: [{ at: NOW, project: "my-app", n: 6, key: "#6", text: bad, why: bad, back: null, taken: false }], trouble: [{ what: "inbox", project: null, text: bad, since: null }],
    work: stateOf().work.map((w) => ({ ...w, title: bad, why: bad })), settings: { ...stateOf().settings, paused: { by: "you", since: NOW, why: bad } }, home: { command: bad, setup: { text: bad, command: bad }, local: true, viewOnly: bad },
  });
  const ui = { drafts: { [sawOf(s.issues[0])]: { text: bad, name: "#1", asks: bad }, gone: { text: bad, name: bad, asks: bad } }, wrong: { at: "#1", text: bad }, find: { text: bad, pick: null }, asides: [{ id: bad, text: bad }], ask: { id: "a", text: bad, project: "my-app", talks: true }, goal: { name: bad, text: bad, going: false }, notice: { text: bad, about: [s.issues[0]], more: bad, inside: true } };
  const lines = { files: [{ path: `${bad}/${bad}`, how: "changed", plus: 1, minus: 1, cut: true, diff: `@@ -1,2 +1,2 @@ ${bad}\n ${bad}\n-${bad}\n+${bad}\n${bad}` }], more: 1, why: null };
  const changes = [lines, { files: [], more: 0, why: bad }].flatMap((has) => ["#/i/#3", "#/i/#10"].map((h) => at(s, h, { ...ui, changes: new Map([[bad, has]]), open: new Set([`${bad}.0`]) }).html));
  assert.ok(changes.every((html) => html.includes(`data-key="sWhatChanged"`)));
  const sheet = { ...ui, follow: over.toFollow(s) }, pages = [...changes, ...[...VIEWS, "#/i/#12", "#/i/#13"].map((h) => at(s, h, ui).html), sound(over.follow(s, uiOf("#/", sheet))), ...["ask", "finder", "help", "connect", "goal", "takeOff", "stop"].map((d) => sound(over[d](s, uiOf("#/", ui)), d)), sound(locked({ why: bad, login: false })), sound(over.notice(ui.notice))];
  for (const kind of ["menu", "context", "refuse", "type"]) for (const i of s.issues) pages.push(sound(over.POPS[kind](s, uiOf("#/", ui), { id: i.key, text: bad, whole: true }), kind));
  const closed = { ...s, projects: s.projects.map((p) => ({ ...p, closed: { since: NOW, repo: bad, why: bad, settledBy: bad } })) };
  pages.push(...[...VIEWS, "#/i/#12"].map((h) => at(closed, h, ui).html), sound(over.ask(closed, uiOf("#/", ui))));
  for (const html of pages) assert.doesNotMatch(html, /<img|<b data-do/);
  assert.ok(words(over.follow(s, uiOf("#/", sheet))).split(inline(bad).replace(/&#(\d+);/g, (_, c) => String.fromCharCode(c)).slice(0, 20)).length > 6, "each reason stands in the sheet as it was written");
});

// ---------- before there is something to show ----------

test("until the first answer the page says that it reads, and calls nothing empty", () => {
  for (const hash of ["#/", "#/projects", "#/next", "#/lines", "#/p/my-app", "#/i/#1"]) {
    const { says } = at(unread(), hash);
    assert.match(says, /Reading what SIA is doing/, hash);
    assert.doesNotMatch(says, /Nothing|No |Not Here/, hash);
  }
});

test("a server that does not answer: since when, what to do, and the old data stays", () => {
  const gone = { what: "server", project: null, text: "The page's server does not answer.", since: null };
  assert.match(at(unread({ trouble: [gone] }), "#/").says, /does not answer\. If you closed it, start it again and open the link that it prints/);
  const { says } = at(stateOf({ trouble: [{ ...gone, since: min(3) }] }), "#/");
  assert.match(says, /does not answer\. What you see is from 11:57\. If you closed it/);
  const click = at(stateOf({ trouble: [{ ...gone, since: min(3), clicked: true }] }), "#/").says;
  assert.ok(click.includes(`does not answer. What you see is from 11:57. Click SIA among your apps to open the page again. To find it, ${FIND_APP}.`), click);
  assert.doesNotMatch(click, /If you closed it/, "a click has no terminal and prints no link");
  assert.match(says, /Which format\?/);
});

test("a home without a project says what SIA is for, and one button connects one", () => {
  const { says, html } = at(empty(), "#/");
  assert.match(says, /Which project should SIA work on\?/);
  assert.match(button(html, "Connect a Project…"), /class="btn solid" data-do="connect"/);
  assert.doesNotMatch(html, /<code>/, "nobody has to type a command");
});

test("a home that is not set up says what is missing, and the command that helps", () => {
  const setup = { text: "SIA has no home here yet.", command: "sia init" };
  const { says, html } = at(empty({ home: { command: null, setup, local: null, viewOnly: null } }), "#/");
  assert.match(says, /This Home Is Not Ready Yet SIA has no home here yet\./);
  assert.match(html, /<code>sia init<\/code>/);
  assert.match(at(stateOf({ home: { ...stateOf().home, setup } }), "#/next").html, /<code>sia init<\/code>/, "with projects it stands above every view");
});

test("a home where SIA works only on itself offers to connect a project beside the work", () => {
  const { says } = at(stateOf({ projects: [project(SIA_ITSELF, { name: "SIA itself", goal: { text: null, repo: null, groups: [], conditions: [] } })], issues: [question(1, {}, { project: SIA_ITSELF })] }), "#/");
  assert.match(says, /Connect a Project SIA works only on itself here\. Connect a Project…/);
  assert.match(says, /Which format\?/);
});

// ---------- before the first wish ----------

const begun = (more = {}, of = {}) => fresh([project("my-app", { closedSince: null, ...more }), project(SIA_ITSELF, { name: "SIA itself", closedSince: null })], of);

test("before the first wish Today asks for it and says what becomes of it, and has nothing else", () => {
  for (const [more, then] of [
    [{}, "SIA makes the change in its own copy of my-app and checks it there. You see each change before it goes in."],
    [{ merges: "copy" }, "SIA makes the change in its own copy of my-app and checks it there. Your folder stays as it is until you bring a change in with one click."],
    [{ merges: "sia" }, "SIA makes the change in its own copy of my-app, checks it there, and puts it in by itself."],
    [{ merges: "sia", autopilot: true }, "SIA makes the change in its own copy of my-app, checks it there, and puts it in by itself. SIA also starts work here by itself."],
    [{ merges: "copy", autopilot: true }, "SIA makes the change in its own copy of my-app and checks it there. SIA also starts work here by itself, and your folder stays as it is until you bring a change in with one click."],
    [{ merges: null, autopilot: null }, "SIA makes the change in its own copy of my-app and checks it there."],
  ]) {
    const { html } = at(begun(more), "#/"), says = inMain(html);
    assert.equal(says, `What should SIA do for my-app? Ask for Something… ${then}`);
    assert.match(button(html.split("<main")[1], "Ask for Something…"), /class="btn solid" data-do="ask"/);
  }
});

test("before the first wish for one of several projects the question names none, and a name is only a name", () => {
  const two = fresh([project("my-app", { closedSince: null }), project("other", { closedSince: null })]);
  assert.equal(inMain(at(two, "#/").html), "What should SIA do? Ask for Something… SIA makes the change in its own copy of the project and checks it there.");
  assert.match(inMain(at(begun({ name: "<b>Tea</b> & Cake ".repeat(20).trim() }), "#/").html), /^What should SIA do for <b>Tea<\/b> & Cake .* in its own copy of <b>Tea<\/b> & Cake /);
});

test("what nobody knows may be work, so Today is the whole factory until it is known that there was none", () => {
  const ways = wayOf(7, ["0 9 5 on"], { key: null });
  const not = { "one is suggested": begun({}, { issues: [suggested(1)] }), "one is dropped": begun({}, { issues: [dropped(1)] }), "its issues could not be read": begun({ whole: null }), "only some of its issues are known": begun({ whole: false }), "older issues of it are not here": begun({ closedSince: min(9999) }),
    "the issues of SIA itself could not be read": fresh([project("my-app", { closedSince: null }), project(SIA_ITSELF, { closedSince: null, whole: null })]), "no Run is known": begun({}, { work: null, workWhole: null }), "older Runs are not known": begun({}, { workWhole: false }), "a Run is there without its issue": begun({}, { work: ways }),
    "SIA decided something": begun({}, { decided: stateOf().decided }), "finished work is not in the folder": begun(toBring([1])), "what waits could not be read": begun({}, { trouble: [{ what: "inbox", project: null, text: "No.", since: null }] }), "the page can only show": begun({}, { home: { ...empty().home, viewOnly: "No server." } }), "nobody can ask here": begun({ can: [] }) };
  for (const [why, s] of Object.entries(not)) {
    const { says } = at(s, "#/");
    assert.doesNotMatch(says, /What should SIA do/, why);
    assert.match(says, /Decided by SIA Alone/, why);
  }
});

test("before the first wish what stands in the way keeps its place above it, and then the button does not stand out", () => {
  const gone = { what: "folders", project: "my-app", text: "The folder of my-app is not there.", since: null };
  for (const [s, first] of [[begun(tests(false, "1 failed")), /^The Tests of my-app They did not pass .* Try Again What should SIA do for my-app\?/], [begun({ closed: PUBLIC }), /^SIA takes no issues for my-app .* See what to do What should SIA do for my-app\? Ask for Something… SIA takes no issues for my-app now\. What you ask for waits until it does\.$/],
    [begun({ closed: SILENT }), /^What should SIA do for my-app\? .* SIA takes no issues for my-app now\./], [begun({ folderGone: true }, { trouble: [gone] }), /^The folder of my-app is not there\. Choose Its Folder… What should SIA do for my-app\?/]]) {
    const { html } = at(s, "#/");
    assert.match(inMain(html), first);
    assert.match(button(html.split("<main")[1], "Ask for Something…"), /class="btn " data-do="ask"/, String(first));
  }
  const paused = at(begun({}, { settings: { ...empty().settings, paused: { by: "you", since: min(5), why: "" } } }), "#/").html;
  assert.match(inMain(paused), /^You paused SIA .* Start Again What should SIA do for my-app\?/);
  assert.match(button(paused.split("<main")[1], "Ask for Something…"), /class="btn solid"/, "a wish can be written while SIA is paused");
});

// ---------- connecting a project ----------

const SAID = (more = {}) => ({ name: "my-app", repo: "local/my-app", connected: false, steps: [], needs: "", says: "", command: "", ...more });
const FOLDER = begin("/Users/ann/My App"), GITHUB = stateOf({ home: { ...stateOf().home, local: false } });
const WILL = [{ text: "SIA has its own copy of the project", change: true, undo: "Undo: by hand, delete that copy", note: false }, { text: "Its Orders use the default Line", change: false, undo: "", note: false }, { text: "SIA's copy is older. To bring the two together:\n    git pull", change: false, undo: "", note: true }];
/** The sheet as it stands with this, checked. `solid`: the buttons that stand out, `off` what cannot be clicked. */
function connectAt(connect, s = stateOf(), more = {}) {
  const html = sound(over.connect(s, uiOf("#/", { connect, repositories: { all: [], why: "" }, ...more })), connect.at), all = (css) => [...html.matchAll(css)].map((m) => words(m[1]));
  const solid = all(/<button[^>]*class="btn solid"[^>]*>(.*?)<\/button>/gs), off = all(/<button[^>]*disabled[^>]*>(.*?)<\/button>/gs);
  assert.ok(solid.length < 2, `${connect.at}: ${solid}`);
  return { html, says: words(html), solid, off };
}

test("one question comes first, wherever SIA's own issues are, and each of its two answers goes on at once", () => {
  for (const home of [stateOf().home, GITHUB.home]) {
    const { html, says, solid } = connectAt(begin(), stateOf({ home })), answers = (h) => [...h.matchAll(/class="choice[^"]*" data-do="(\w+)" data-from="(\w+)"><b>(.*?)<\/b>/g)].map((m) => m.slice(1));
    assert.match(says, /Where is your project\? In a Folder on This Computer… What SIA finishes comes back into it\. Nothing about it goes to GitHub\. In a Repository on GitHub What SIA finishes goes there as a pull request\. SIA says what it will do before it changes anything\.$/);
    assert.deepEqual([answers(html), solid, html.includes("<input")], [[["connectFolder", "folder", "In a Folder on This Computer…"], ["connectFrom", "github", "In a Repository on GitHub"]], [], false]);
    const bare = stateOf({ home: { ...home, chooser: false } }), path = (target) => connectAt(begin(target, "folder"), bare);
    assert.deepEqual(answers(connectAt(begin(), bare).html)[0], ["connectFrom", "folder", "In a Folder on This Computer"], "no window opens there, so nothing promises one");
    assert.match(path("").says, /Choose the folder of your project\. SIA says what it will do before it changes anything\. The path of the folder Back Continue$/);
    assert.match(path("").html, /<label for="connectfield">The path of the folder<\/label><input id="connectfield"/);
    assert.deepEqual([path("").off, path("/p").off, path("/p").solid], [["Continue"], [], ["Continue"]]);
    assert.match(connectAt(unheard(begin(FOLDER.target, "folder"), "It is gone"), stateOf({ home })).says, /It is gone Back Try Again Choose Another…$/, "a folder that SIA refused stands there as one");
  }
});

test("what SIA needs for a repository on GitHub first is a line to copy, and it stands there once", () => {
  const why = "SIA reaches ann/shop with the program gh, and it is not logged in to GitHub.", line = (html) => [...html.matchAll(/data-copy="gh auth login"/g)].length;
  const out = { all: [], why: "Your repositories could not be read, because this computer is not signed in to GitHub.", command: "gh auth login" };
  const refused = heard(begin("ann/shop", "github"), SAID({ name: "", repo: "", says: why, command: "gh auth login" })), { says, html } = connectAt(refused, stateOf(), { repositories: out });
  assert.match(says, /not logged in to GitHub\. Type this in a terminal, and then try again: gh auth login Copy Back Continue$/);
  assert.deepEqual([line(html), says.includes("could not be read")], [1, false]);
  assert.match(connectAt(refused, stateOf(), { repositories: { all: [{ name: "ann/shop", private: true, changed: NOW }], why: "" } }).says, /gh auth login Copy ann\/shop Private\. Changed/, "what could be read is there to choose from");
  const again = connectAt({ ...refused, of: "shop", from: "" }, stateOf({ projects: [project("shop", { target: "ann/shop" })] }));
  assert.match(again.says, /not logged in to GitHub\. Type this in a terminal, and then try again: gh auth login Copy Try Again$/, "of a project that SIA works on too");
  assert.ok(!connectAt(unheard(begin("ann/shop", "github"), "It is gone"), stateOf(), { repositories: out }).says.includes("It is gone Type this"), "where SIA names no line there is none");
});

test("where the Orders are on GitHub, the person picks one of their repositories or writes another one", () => {
  const all = [["ann/shop", true, 90], ["ann/calendar", false, 3000], ["ann/shop-old", false, 90_000]].map(([name, priv, ago]) => ({ name, private: priv, changed: min(ago) })), of = (target, has = { all, why: "" }) => connectAt(begin(target, "github"), GITHUB, { repositories: has });
  assert.match(of("").says, /ann\/shop Private\. Changed 1 h ago ann\/calendar Changed 2 d ago ann\/shop-old Changed 62 d ago/);
  assert.match(of("").html, /data-do="connectPick" data-repo="ann\/shop"><svg[^>]*><rect/, "a lock too, not the word alone");
  assert.deepEqual([of("").off, of("shop").off, of("me/other").off], [["Continue"], ["Continue"], []]);
  for (const written of ["https://github.com/ann/shop-old", "https://github.com/ann/shop-old/", "https://github.com/ann/shop-old.git", " ann/shop-old.git", "github.com/Ann/shop-old"]) assert.deepEqual([of(written).off, of(written).says.includes("ann/shop-old Changed"), given(begin(written)).target.toLowerCase()], [[], true, "ann/shop-old"], written);
  assert.deepEqual(["/p/shop.git/", "~/shop.git"].map((x) => given(begin(x)).target), ["/p/shop.git/", "~/shop.git"], "a folder is what it is");
  assert.ok(!of("SHOP").says.includes("ann/calendar") && of("old shop").says.includes("ann/shop-old") && !of("old shop").says.includes("ann/shop "));
  assert.match(of("nothing").says, /None of your repositories has that in its name\. For one of somebody else, write owner\/name\./);
  assert.match(of("me/other").says, /That one is not in your list\. SIA looks for it on GitHub\. Back Continue$/);
  assert.match(of("", { all: [], why: "" }).says, /You have no repository on GitHub yet/);
  assert.match(of("", { all: [], why: "Your repositories could not be read: HTTP 502. You can still write owner/name." }).says, /could not be read: HTTP 502\. You can still write owner\/name\. Try Again/);
  const out = of("", { all: [], why: "This computer is not signed in to GitHub.", command: "gh auth login" });
  assert.match(out.says, /not signed in to GitHub\. Type this in a terminal, and then try again: gh auth login Copy Try Again/);
  assert.match(button(out.html, "Try Again"), /data-do="connectRepositories"/);
  const here = of("", { all: [{ name: "ann/shop", private: true, changed: NOW, project: "shop" }], why: "" });
  assert.match(here.html, /<a class="pick" href="#\/p\/shop" data-do="shut">/);
  assert.match(here.says, /ann\/shop SIA works on it already/);
  assert.match(of("", null).says, /Reading your repositories…/);
  const many = of("", { all: Array.from({ length: 34 }, (_, k) => ({ name: `ann/r${k}`, private: false, changed: null })), why: "" }).says;
  assert.ok(many.includes("ann/r29") && !many.includes("ann/r30") && many.includes("4 more. Write a part of its name.") && !many.includes("Changed"));
});

test("while SIA looks the sheet says so, and what the computer may ask", () => {
  const { says, solid } = connectAt({ ...FOLDER, at: "looks" });
  assert.match(says, /My App \/Users\/ann\/My App SIA looks at your project… Your computer may ask whether this folder may be read/);
  assert.deepEqual(solid, []);
  assert.match(connectAt({ ...begin("ann/shop"), at: "looks" }, GITHUB).says, /For a repository on GitHub this can take some seconds/);
});

test("one question at a time, with SIA's own sentence above the field", () => {
  const asks = (needs, says = `SIA asks for the ${needs}.`, c = FOLDER) => connectAt(answered(heard(c, SAID({ needs, says })), needs));
  assert.match(asks("check").says, /SIA asks for the check\. The command that runs its tests It Has No Tests Yet Choose Another Continue$/);
  assert.match(asks("check").html, /<p id="connectsays">SIA asks for the check\.<\/p>.*aria-describedby="connectsays".*placeholder="npm ci &amp;&amp; npm test"/s, "what the command is for is read with its field");
  assert.match(asks("name").says, /SIA asks for the name\. Another name for this project Open my-app You can take it off SIA there Choose Another Continue$/);
  const shop = asks("name", "No project name can be made from it.", begin("/Users/ann/花店"));
  assert.match(shop.says, /made from it\. A name for this project Choose Another Continue$/, "it has none that another one could take the place of");
  assert.match(shop.html, /placeholder="my-app"/);
  assert.match(asks("name", "Taken.", begin("/Users/ann/Équipe")).says, /Another name for this project/, "SIA makes equipe of that");
  assert.deepEqual([asks("check").off, asks("name").off], [["Continue"], ["Continue"]]);
  const taken = (c, name = "") => connectAt(answered(heard({ ...c, gave: { ...c.gave, name } }, SAID({ needs: "name", says: "Taken." })), "name"), stateOf({ projects: [project("my-app"), project("sia", { target: null }), project("other"), project("equipe")] })).html;
  const opens = (html) => [...html.matchAll(/<a class="pick" href="(#\/p\/[^"]*)" data-do="shut">/g)].map((m) => m[1]);
  assert.deepEqual([FOLDER, begin("ann/My_App", "github"), begin("/Users/ann/Équipe"), begin("/Users/ann/花店"), begin("/p/sia")].map((c) => opens(taken(c))), [["#/p/my-app"], ["#/p/my-app"], ["#/p/equipe"], [], []], "the one that has the name is a click away");
  assert.deepEqual(opens(taken(FOLDER, "other")), ["#/p/other"], "it is about the name that the person gave");
  const written = heard({ ...FOLDER, gave: { name: "", check: "make 'all'", same: false } }, SAID({ needs: "check", says: "Again." }));
  assert.deepEqual([connectAt(written).off, /data-value="make &#39;all&#39;"/.test(connectAt(written).html)], [[], true]);
  const no = connectAt(heard(written, SAID({ needs: "check", says: "It cannot run." })));
  assert.match(no.html, /role="alert">.*It cannot run\..*<input[^>]* value="make &#39;all&#39;"/s, "a refusal looks like one, and the field has what it is about");
  assert.doesNotMatch(connectAt(rewrite(written, "check")).says, /Again\./, "from the plan nothing was refused");
  assert.match(no.html, /id="connectsays" role="alert".*aria-describedby="connectsays connectwhy".*<p class="note" id="connectwhy">Tests are small programs that check whether your project still works\. SIA runs this command in a fresh copy of your project, so it also installs what they need\. SIA merges nothing until it passes\.<\/p>/s, "where SIA's own words on it are gone");
  assert.match(connectAt(rewrite(written, "check")).html, /aria-describedby="connectwhy"/);
  const commit = connectAt(heard(FOLDER, SAID({ needs: "commit", says: "It has no commit.", command: "git commit" })));
  assert.match(commit.says, /It has no commit\. Type this in a terminal, and then look again: git commit Copy Choose Another Look Again$/);
  assert.match(asks("commit").says, /SIA asks for the commit\. Choose Another Look Again$/, "a SIA that gives no line");
  const same = asks("same");
  assert.match(same.says, /SIA asks for the same\. It Is the Same Project It Is Another Project Then it needs a name of its own\. Choose Another$/);
  assert.deepEqual([same.solid, connectAt(answered(heard(FOLDER, SAID({ needs: "same", says: "Same?" })), "name")).says.includes("Another name for this project")], [[], true]);
});

const HOLDS = { files: 34, bytes: 1_234_567, out: [{ path: "node_modules/", why: "made" }, { path: ".env", why: "secret" }, { path: "key.pem", why: "secret" }, { path: "film.mov", why: "large" }], more: 0 };

test("a folder without a first version: what goes in, what stays out and why, what SIA writes there, and one button", () => {
  const of = (holds, at = "asks", more = {}) => connectAt({ ...heard(FOLDER, SAID({ name: "", repo: "", needs: "commit", says: "It has no commit yet.", command: "sia project first-commit x", holds: { ...HOLDS, ...holds } })), at, ...more }), { says, solid, html } = of();
  assert.match(says, /My App \/Users\/ann\/My App SIA starts from a saved version of your project, and this folder has none yet\. SIA can save the first one now\. What Goes In 34 files, 1\.2 MB\. The AI that works on your project reads all of them, so take out first what it should not read\. Look Again What Stays Out ?\.env and key\.pem may hold passwords or keys node_modules\/ is made anew by a tool film\.mov is very large SIA saves this version in your folder, and names what stays out in the file ?\.gitignore there\. It changes nothing else\. Choose Another Save First Version$/);
  assert.deepEqual([solid, html.includes("<input"), /\bcommit\b|terminal/i.test(says)], [["Save First Version"], false, false]);
  assert.match(html, /role="status" data-key="tells">SIA can save a first version of this folder\. Nothing was changed yet\./, "it has no field, so a screen reader would hear nothing");
  assert.match(of({ more: 3 }).says, /film\.mov is very large 3 more SIA saves/);
  const all = of({ files: 1, bytes: 900, out: [] }).says;
  assert.match(all, /1 file, 900 bytes\. The AI that works on your project reads it, .* SIA saves this version in your folder, and changes nothing else there\. Choose/);
  assert.doesNotMatch(all, /What Stays Out|\.gitignore/, "nothing is said that SIA does not do");
  assert.match(of({ files: 0, bytes: 0, out: [] }).says, /This folder is empty\. SIA can start a new project in it, from an empty first version\. SIA saves this version/);
  assert.match(of({ out: [{ path: "x.bin", why: "odd" }] }).says, /What Stays Out x\.bin SIA saves/, "a reason of a later SIA");
  assert.match(of({ out: [{ path: "photos", why: "link" }] }).says, /photos is a link to something outside its folder SIA saves/);
  assert.match(of({ out: ["photos", "words"].map((path) => ({ path, why: "link" })) }).says, /photos and words are links to something outside their folders SIA saves/);
  const again = /It changes nothing else\. From then on it saves a version again each time before it uses the folder, so that it always works on what is there now\. Choose/;
  assert.match(of({}, "asks", { saves: true }).says, again);
  assert.match(of({ files: 0, bytes: 0, out: [] }, "asks", { saves: true }).says, /changes nothing else there\. From then on it saves a version again/);
  assert.doesNotMatch(of({}, "asks", { saves: false }).says, /again each time/, "a SIA that saves only the first one");
  const going = of({}, "saves");
  assert.deepEqual([going.off, /Choose Another|Look Again/.test(going.says), going.says.includes("SIA saves the first version of My App…")], [["Saving…"], false, true]);
});

test("where SIA found no command, whether there are tests is a question with two answers of one rank, and what a command needs belongs to the second", () => {
  const c = heard(FOLDER, SAID({ needs: "check", says: "It runs in a sandbox.", found: null })), { says, html, solid } = connectAt(c), field = connectAt(answered(c, "check"));
  assert.match(says, /\/My App Does your project have tests\? Tests are small programs that check whether your project still works\. .* It Has No Tests Yet Or none that you know of\. .* later\. It Has Tests You write the command that runs them, such as npm test\. Choose Another$/);
  assert.deepEqual([[...html.matchAll(/class="choice([^"]*)" data-do="(\w+)"/g)].map((m) => m.slice(1)), solid, /sandbox|<input/.test(html)], [[[" no", "connectNoTests"], [" no", "connectHasTests"]], [], false]);
  assert.match(field.says, /\/My App It runs in a sandbox\. The command that runs its tests It Has No Tests Yet Choose Another Continue$/);
  assert.deepEqual([next(c), next({ ...answered(c, "check"), gave: { ...c.gave, check: "make" } }).gave.check], [begin(), "make"], "the question itself is nothing of the person's");
});

test("the command that SIA found stands in the field with where it was, and it is the person's once they changed it", () => {
  const c = heard(FOLDER, SAID({ needs: "check", says: "SIA tests each change.", found: { check: "npm ci && npm test", where: "package.json" } })), { says, html, off } = connectAt(c);
  assert.match(says, /\/My App The command that runs its tests SIA suggests this command, going by package\.json\. When you do not know what to write here, leave it as it is\. Tests are small programs .* until it passes\. It Has No Tests Yet Choose Another Continue$/);
  assert.match(html, /aria-describedby="connectwhy".*value="npm ci &#38;&#38; npm test"/s);
  assert.deepEqual([off, c.at], [[], "asks"]);
  const other = { ...c, gave: { ...c.gave, check: "make" } };
  assert.doesNotMatch(connectAt(other).says, /SIA suggests/, "what stands there is not from that file");
  assert.deepEqual([next(c), next(other)], [begin(), other], "only what the person wrote is worth keeping");
  assert.doesNotMatch(connectAt(heard({ ...c, gave: { ...c.gave, check: "make |" } }, SAID({ needs: "check", says: "No pipe.", found: { check: "npm test", where: "x" } }))).html, /value="npm test"/, "nor does it take the place of that");
});

test("of a project without tests nothing says that they pass: it says that it has none, that only Review looks, and offers to ask SIA for some or to give it a command", () => {
  const none = stateOf({ projects: [project("my-app", { check: "true", tests: null })], issues: [] }), LOOKS = "Only Review looks at each change before it goes in\\.";
  const page = at(none, "#/p/my-app"), sheet = connectAt({ ...known(project("my-app")), at: "connected", fresh: true }, none);
  assert.match(page.says, new RegExp(`This project has no tests yet ${LOOKS} Ask SIA for Tests… Give It a Command…`));
  assert.match(page.says, /SIA works on its own copy of \/home\/me\/my-app\. Take It Off SIA…/, "one button for that is enough");
  assert.match(sheet.says, new RegExp(`my-app is connected\\. It has no tests yet\\. ${LOOKS} Give It a Command… Open my-app Ask for Something…$`));
  assert.match(sheet.html, /role="status" data-key="tells">my-app is connected\. It has no tests yet\./);
  for (const says of [page.says, sheet.says, at(none, "#/").says]) assert.doesNotMatch(says, /tests? pass|The Tests of|\btrue\b/);
  const c = { ...FOLDER, gave: { name: "", check: "true", same: false } }, plan = connectAt({ ...heard(c, SAID({ steps: WILL })), tries: false });
  assert.match(plan.says, /own copy of the project Give It a Command SIA's copy is older/);
  assert.equal(rewrite(c, "check").gave.check, "", "true is no command that a person would go on writing");
  const asks = connectAt(rewrite(known(project("my-app", { check: "true" })), "check"), none);
  assert.deepEqual([asks.off, asks.says.includes("It Has No Tests Yet")], [["Continue"], false], "SIA has that answer already");
});

test("once SIA was asked for the first tests, the card says where they are and what comes next, and does not offer to ask again", () => {
  const LOOKS = "This project has no tests yet Only Review looks at each change before it goes in.", ask = { ask: FIRST_TESTS.text };
  const card = (issues, more) => words(at(stateOf({ projects: [project("my-app", { check: "true", ...more })], issues }), "#/p/my-app").html.match(/<section[^>]* data-key="testsmy-app">.*?<\/section>/s)[0]);
  assert.equal(card([queued(5, ask)]), `${LOOKS} You asked SIA for the first ones: Title 5, which is up next. Give It a Command…`);
  assert.equal(card([done(5, ask)]), `${LOOKS} You asked SIA for the first ones: Title 5, which is done. Once they are in your project, give SIA their command, and it runs them on each change. Give It a Command…`);
  assert.equal(card([done(5, { ...ask, inFolder: true })]), "SIA does not run this project’s tests yet Only Review looks at each change before it goes in. You asked SIA for the first ones: Title 5, which is done. They are in your folder now. Give SIA their command, and it runs them on each change. Give It a Command…");
  assert.equal(card([done(5, { ...ask, leftOut: true })]), `${LOOKS} Ask SIA for Tests… Give It a Command…`);
  assert.equal(card([], { can: ["ask"] }), `${LOOKS} Ask SIA for Tests…`, "a SIA that cannot connect a project takes no command here");
  assert.equal(card([], { can: [] }), LOOKS, "nor is there a button where SIA takes no issue for it");
});

test("the word that everyone may read there is only shown as a command, and so is all of it for an older SIA", () => {
  const c = heard({ ...begin("ann/shop"), gave: { name: "", check: "npm test", same: false } }, SAID({ name: "shop", repo: "ann/shop", needs: "public", says: "ann/shop is a public repo." }));
  const { html, says, solid } = connectAt(c, GITHUB);
  assert.match(says, /Everyone Can Read This Repository ann\/shop is a public repo\. Type this in a terminal/);
  assert.ok(!html.includes(icon("lock")), "a lock says private in this sheet");
  assert.match(html, /<code>sia --home ~\/sia-home project onboard https:\/\/github\.com\/ann\/shop &#39;--check=npm test&#39; --public<\/code>/);
  assert.deepEqual([solid, [...html.matchAll(/data-do="(\w+)"/g)].map((m) => m[1])], [["Look Again"], ["shut", "copy", "connectRewrite", "connectOther", "connectLook"]], "no button says the word");
  assert.match(says, /this page goes on by itself: .* Or make it private in its settings on GitHub, and then look again\. Change the Command Choose Another Look Again$/);
  assert.match(html, /href="https:\/\/github\.com\/ann\/shop\/settings"/);
  const shop = (more) => stateOf({ home: GITHUB.home, projects: [project("shop", { target: "Ann/shop", ...more })] });
  assert.deepEqual([takes(shop(), c), takes(shop({ closed: { since: NOW, repo: "ann/shop", why: "", settledBy: "x" } }), c), takes(GITHUB, c)], [true, false, false], "it goes on once SIA takes issues for it");
  const old = (s, c = FOLDER) => connectAt(heard(c, SAID({ needs: "terminal", says: "This SIA is too old." })), s);
  const noRepo = old(stateOf(), begin("ann/shop", "github"));
  assert.match(noRepo.says, /This SIA is too old\. It works only on folders on this computer\. A newer SIA works on a repository on GitHub too\.$/);
  assert.ok(!noRepo.html.includes("project onboard"), "the command would make a project there that SIA cannot work on");
  assert.match(old().html, /<p id="connectsays">This SIA is too old\.<\/p>.*<code>sia --home ~\/sia-home start<\/code>/s);
  const typed = (target) => connectAt(heard(begin(target), SAID({ needs: "terminal", says: "This SIA is too old." })), GITHUB).says;
  assert.match(typed("ann/shop"), /name the repository of your project .* sia --home ~\/sia-home project onboard owner\/repository --check "npm test"/);
  assert.match(typed("/Users/ann/My App"), /name the folder of your project .* sia --home ~\/sia-home project onboard '\/Users\/ann\/My App' --check "npm test"/);
});

test("the plan says what SIA changes, what is so already and where to take it back, and only its button connects", () => {
  const c = heard(FOLDER, SAID({ steps: WILL })), { says, solid } = connectAt(c);
  assert.match(says, /my-app \/Users\/ann\/My App What SIA Will Do SIA has its own copy of the project SIA's copy is older\. To bring the two together: git pull Copy You can take it off SIA again on its own page\. Nothing is deleted then\. What Is So Already 1 Its Orders use the default Line Choose Another Connect$/);
  assert.deepEqual(solid, ["Connect"]);
  assert.match(connectAt({ ...c, gave: { ...c.gave, check: "npm ci && npm test" }, tries: true }).says, /own copy of the project Then it runs npm ci && npm test once in its copy, to see whether that passes Change/, "the plan is whole");
  assert.doesNotMatch(says, /Then it runs/, "this SIA cannot try them");
  const aside = { ...WILL[1], text: "SIA works on main, and takes only what your main has", note: true };
  assert.match(connectAt(heard(FOLDER, SAID({ steps: [...WILL, aside] }))).says, /git pull Copy SIA works on main, and takes only what your main has\. You can take/, "SIA writes a note without its full stop");
  assert.match(connectAt(c).html, /<p class="sr" role="status" data-key="tells">SIA has a plan\. Nothing was changed yet\./);
  const typo = connectAt({ ...c, gave: { name: "app-2", check: "npm tset", same: false } });
  assert.match(typo.says, /own copy of the project Change the Command Change the Name SIA's copy is older/);
  const going = connectAt({ ...c, at: "connects" });
  assert.deepEqual([going.off, going.says.includes("Choose Another"), going.says.includes("SIA connects my-app…")], [["Connecting…"], false, true]);
  const is = connectAt(heard(FOLDER, SAID({ connected: true, steps: WILL.slice(1) })));
  assert.match(is.says, /SIA works on this project already\. There is nothing to connect\./);
  assert.deepEqual(is.solid, ["Open my-app"]);
  assert.deepEqual(connectAt(heard(FOLDER, SAID({ connected: true, steps: WILL }))).solid, ["Connect"], "it is connected, and SIA would still change something");
  assert.equal(heard(FOLDER, SAID({ needs: "same", steps: WILL })).at, "asks", "a question comes before a plan");
});

test("while SIA tries the tests, and after that, the sheet says that the project is connected and what is known of its tests", () => {
  const c = { ...heard({ ...FOLDER, gave: { name: "", check: "npm test", same: false } }, SAID({ connected: true, steps: WILL.slice(0, 2) })), of: "my-app", fresh: true, at: "tries" }, then = (passed, says = "", more = {}) => connectAt({ ...c, tried: { passed, says }, ...more });
  assert.match(connectAt(c).says, /my-app is connected\. SIA now tries npm test once on its copy\. This uses none of your plan\. You do not have to wait for it\. Open my-app Ask for Something…$/);
  assert.deepEqual([connectAt(c).solid, connectAt(c, stateOf({ projects: [project("my-app", { can: ["connect"] })] })).solid, connectAt({ ...c, at: "plan" }).says.includes("Ask for")], [["Ask for Something…"], ["Open my-app"], false], "the next step, where SIA takes one");
  assert.match(connectAt({ ...c, gave: { ...c.gave, check: "" } }, stateOf({ projects: [project("my-app", { check: null })] })).says, /SIA now tries its tests once on its copy\./, "SIA knew the command, and the page did not");
  const yes = then(true, "It passed.\nran 0 tests <b>");
  assert.match(yes.says, /my-app is connected, and its tests pass\. It passed\. ran 0 tests <b> A command that finds no tests can pass too\. When these are not your tests, change the command\. Change the Command… Open my-app Ask for Something…$/);
  assert.match(connectAt({ ...c, fresh: false, tried: { passed: true, says: "" } }).says, /The tests of my-app pass\. Change the Command… Open my-app$/, "later that is not the next step");
  assert.doesNotMatch(yes.html, /role="alert"/);
  const quiet = then(true, "It printed nothing. If your tests print something when you run them, this command does not run them.");
  assert.match(quiet.says, /its tests pass\. It printed nothing\. If your tests print something when you run them, this command does not run them\. Change the Command… Open my-app Ask for Something…$/, "SIA says it itself");
  const unknown = then(null, "They take longer.");
  assert.match(unknown.says, /my-app is connected\. Not known yet whether its tests pass\. They take longer\./);
  assert.doesNotMatch(unknown.html, /role="alert"/, "nothing went wrong");
  const no = then(false, "Exit code 1. The last lines:\nnot ok 3\n  at list.js");
  assert.match(no.html, /but its tests did not pass\..*role="alert".*Exit code 1\. The last lines:.*<pre class="printed">not ok 3\n  at list\.js<\/pre>/s);
  assert.match(no.says, /SIA tests its own copy of the project, made from your last commit\. When you have repaired something, commit it, and then try again\. Change the Command… Try Again$/);
  assert.deepEqual([no.solid, no.html.includes("<input")], [["Try Again"], false], "the same command can be tried again");
  const said = (target) => connectAt({ ...c, target, tried: { passed: false, says: "x" } }, GITHUB).says;
  assert.match(said("/home/ann/shop"), /made from your last commit\./, "in a home on GitHub a folder is a folder too");
  assert.match(said("ann/shop"), /made from what is on GitHub\. When you have repaired something, commit it and push it, and then try again\./);
  assert.match(connectAt({ ...c, tried: { passed: false, says: "x" } }, stateOf({ projects: [project("my-app", { saves: true })] })).says, /made from what is in your folder\. When you have repaired something, try again\. Change the Command…/, "SIA saves it, so nothing else is to be done");
  const change = (at) => connectAt({ ...c, at });
  assert.deepEqual([change("plan").solid, change("connects").off, change("connects").says.includes("SIA changes my-app…")], [["Change It"], ["Changing…"], true]);
});

test("a repair that cannot reach SIA's copy: the page says how it does", () => {
  const c = (more, notes, passed = false) => ({ ...known(project("my-app", more)), at: "tries", tried: { passed, says: "Exit code 1.", notes } });
  const lost = connectAt(c({ target: "local/my-app" }));
  assert.match(lost.says, /SIA does not know your folder of it, so a repair there does not reach its copy\. Choose the folder, and it does\. Change the Command… Choose Its Folder… /);
  assert.doesNotMatch(lost.says, /local\/my-app/, "SIA's own name for it is no place");
  const gone = ["SIA took nothing from /home/me/my-app: that folder is not there any more. Say where it is now: `sia project folder my-app <folder>`"];
  const isGone = stateOf({ projects: [project("my-app", { folderGone: true })] });
  assert.match(connectAt(c({}, gone), isGone).says, /SIA took nothing from \/home\/me\/my-app: that folder is not there any more\. .* Choose Its Folder… Try Again$/);
  assert.doesNotMatch(connectAt(c({}, gone)).says, /Choose Its Folder/, "SIA's note can be about something else, and the folder is there");
  assert.doesNotMatch(connectAt(c({ target: "me/my-app" }, gone), GITHUB).says, /Choose Its Folder/);
  const notes = [WILL[2].text, "/home/me/my-app is on the branch idea now. SIA works on main, and takes only what your main has"];
  for (const passed of [false, null]) assert.match(connectAt(c({}, notes, passed)).says, /Exit code 1\. SIA's copy is older\. To bring the two together: git pull Copy \/home\/me\/my-app is on the branch idea now\. SIA works on main, and takes only what your main has\. SIA tests its own copy/, "who repaired it on another branch reads why nothing changed");
  assert.doesNotMatch(connectAt(c({}, notes, true)).says, /on the branch idea/);
  assert.doesNotMatch(connectAt(c({ target: null }, [])).says, /Change the Command/, "SIA cannot be asked for it without its folder");
});

test("the sheet of a project that SIA works on is about its tests, and asks for no other project", () => {
  const c = known(project("my-app"), "npm test"), asks = connectAt(rewrite(c, "check"));
  assert.match(asks.says, /^The Tests of my-app .*my-app \/home\/me\/my-app The command that runs its tests .* Continue$/);
  assert.doesNotMatch(asks.says, /Choose Another|Connect a Project/);
  assert.match(asks.html, /data-value="npm test"/);
  assert.match(connectAt({ ...c, at: "tries", fresh: true, tried: { passed: true, says: "OK" } }).says, /^Connect a Project .*my-app is connected, and its tests pass\./, "right after it was connected");
  assert.match(connectAt({ ...c, keeps: true, at: "tries", tried: { passed: true, says: "OK" } }).says, /^Your Folder of my-app SIA works from this folder now, and brings its work there\. The tests of my-app pass\./);
  assert.match(connectAt({ ...c, keeps: true, at: "tries", fresh: true, tried: { passed: true, says: "OK" } }).says, /SIA works from this folder now, and brings its work there\. my-app is connected, and its tests pass\./, "both, where the folder is chosen right after that");
  assert.equal(given({ ...c, keeps: true }).check, "", "with another folder SIA keeps its command");
  const why = unheard({ ...c, keeps: true }, "There is no folder /home/me/my-app."), gone = connectAt(why, stateOf({ projects: [project("my-app", { folderGone: true })] }));
  assert.match(connectAt(why).says, /There is no folder \/home\/me\/my-app\. .*Change the Command Try Again$/, "with its folder in place another one is no way on");
  assert.match(connectAt({ ...why, target: "/home/me/other" }).says, /Choose Its Folder… Try Again$/, "another one was chosen already");
  assert.match(gone.says, /There is no folder \/home\/me\/my-app\. .*Choose Its Folder… Try Again$/);
  assert.deepEqual(gone.solid, ["Try Again"]);
  const same = connectAt(heard({ ...c, keeps: true }, SAID({ needs: "same", says: "Is it the same?" })));
  assert.match(same.says, /Is it the same\? It Is the Same Project Change the Command Choose Its Folder… Try Again$/);
  assert.doesNotMatch(same.html, /role="alert"/, "that is a question");
});

test("a folder that is not the one of the project says so and asks for its folder again, and nothing there makes a new project", () => {
  const c = { ...known({ ...project("my-app"), target: "/home/me/garden" }), keeps: true }, LIKE = "/home/me/garden shares no commit with SIA's copy of my-app, so it looks like another project.";
  for (const [needs, says, why] of [["name", LIKE, /shares no commit with SIA's copy of my-app/], ["commit", "It is no git repository. First name what it should not read.", /SIA’s copy of my-app has commits, and this folder has none\./]]) {
    const got = connectAt(heard(c, SAID({ needs, says, command: "cd /home/me/garden && git init" })));
    assert.match(got.says, /^Your Folder of my-app .* This is not the folder of my-app, as far as SIA can see\. .* Choose Its Folder… Try Again$/);
    assert.match(got.says, why);
    assert.doesNotMatch(got.says, /[Aa]nother name|git init|Change It|Connect$/);
    assert.match(got.html, /role="alert"/);
    const path = connectAt(heard(c, SAID({ needs, says })), stateOf({ home: { ...stateOf().home, chooser: false } }));
    assert.match(path.says, /This is not the folder of my-app/);
    assert.match(path.html, /data-in="connectTarget" .*data-value="\/home\/me\/garden"/, "without a window for choosing, the path stands there to be changed");
  }
  assert.equal(isOpen(heard(c, SAID({ needs: "name", says: LIKE }))), false, "so the next click on its page begins anew");
});

test("connecting begins anew each time, but for what the person wrote and SIA did not refuse, and while the page waits for SIA", () => {
  const c = { ...FOLDER, gave: { name: "x", check: "make", same: false } }, none = { name: "", check: "", same: false };
  for (const kept of [{ ...begin("/home/me/typed") }, { ...c, at: "looks" }, { ...c, at: "connects" }, { ...c, at: "tries" }, answered(heard({ ...c, gave: none }, SAID({ needs: "check" })), "check"), heard(c, SAID({ steps: WILL }))]) {
    const typed = kept.at === "asks" ? { ...kept, gave: { ...none, check: "make" } } : kept;
    assert.equal(next(typed), typed, kept.at);
  }
  const no = heard({ ...c, gave: { ...none, check: "make |" } }, SAID({ needs: "check", says: "No pipe." })), again = { ...no, gave: { ...no.gave, check: "make all" } };
  assert.deepEqual([next(no), next(again), isOpen(no), isOpen(again), written(no), written(again), written(null)], [begin(), again, false, true, "", "make all", ""], "what was refused goes, and what was written after that stays");
  for (const over of [null, heard(c, SAID({ connected: true })), heard(c, SAID({ needs: "terminal", says: "Too old." })), heard(c, SAID({ needs: "check", says: "There is no ./run-tests.sh." })), heard({ ...c, gave: none }, SAID({ needs: "check", says: "Which?" })),
    heard(c, SAID({ needs: "public", says: "It is public." })), heard(c, SAID({ needs: "commit", says: "It has no commit." })), unheard(c, "No."), heard({ ...c, gave: none }, SAID({ steps: WILL })), { ...c, at: "tries", tried: { passed: false } }]) assert.deepEqual(next(over), begin(), over?.said?.says);
  assert.deepEqual([rewrite(c, "check"), heard(c, SAID({ steps: WILL })), known(project("my-app"))].map(isOpen), [true, true, false]);
});

test("another project can be connected from the page of all projects, and from Today as long as there is none", () => {
  const CONNECT = /data-do="connect"/, one = stateOf(), work = [issue(1, "done", { project: "sia", doneAt: min(5) })];
  assert.match(button(at(one, "#/projects").html, "Connect a Project…"), CONNECT);
  assert.doesNotMatch(at(one, "#/").html, CONNECT);
  const none = stateOf({ projects: [project("sia", { target: "SIA itself", can: [] })], issues: work });
  assert.match(button(at(none, "#/projects").html, "Connect a Project…"), /class="btn solid"/, "the next step, where there is none yet");
  assert.match(at(none, "#/").html, CONNECT, "also after SIA did some work on itself");
  for (const home of [{ ...one.home, viewOnly: true }, null]) assert.doesNotMatch(at({ ...one, home }, "#/projects").html, CONNECT);
});

test("a project whose tests did not pass says so on its page, with what SIA found, when, and what to do", () => {
  const of = (more, hash = "#/p/my-app") => at(stateOf({ issues: [], projects: [project("my-app", more), project("shop")] }), hash);
  const no = of(tests(false, "Exit code 1. The last lines:\nnot ok 3 <b>"));
  assert.match(of({ ...tests(false, "x"), saves: true }).says, /made from what is in your folder\. When you have repaired something, try again\. Try Again/);
  assert.match(no.says, /The Tests of This Project They did not pass when SIA tried them 12 min ago\. It merges nothing until they do\. Exit code 1\. The last lines: not ok 3 <b> SIA tests its own copy of the project, made from your last commit\. .* Try Again Change the Command…/);
  assert.match(button(no.html, "Try Again"), /class="btn solid" data-do="connectTry" +data-name="my-app"/);
  assert.match(button(no.html, "Change the Command…"), /data-do="connectChange" +data-name="my-app"/);
  assert.match(of(tests(null)).says, /The Tests of This Project Nobody has tried them yet\. SIA merges nothing until they pass\. Try Them Change the Command…/);
  assert.match(of(tests(null, "They took longer than 10 minutes.")).says, /SIA tried them 12 min ago, and it is not known yet whether they pass\. .* They took longer than 10 minutes\. .* Try Again/);
  const now = of(tests(false, "Exit code 1.", { trying: true }));
  assert.match(now.says, /SIA tries them now, in its own copy of the project/);
  assert.doesNotMatch(now.says, /Try Again|Exit code 1/, "it is being found out anew");
  assert.doesNotMatch(of({}).says, /[Tt]ests of|passed/, "nobody tried them, or an older SIA does not say");
  const passed = of(tests(true));
  assert.match(passed.says, /The tests of this project pass SIA tried them 12 min ago\./);
  assert.doesNotMatch(passed.html, /class="verdict closed[^>]*data-key="testsmy-app"|The Tests of This Project/, "no card, and no button");
  assert.match(passed.html, /class="btn solid" data-do="ask"/, "nothing is in the way of the next step");
  assert.doesNotMatch(of(tests(true), "#/").says, /tests of/);
  assert.match(of(tests(true, "", { trying: true })).says, /SIA tries them now/);
  assert.doesNotMatch(of({ ...tests(false, "Exit code 1."), can: [] }).html, /connectTry|connectChange/, "a page that only shows has no button");
});

test("one button stands out on the page of a project without an issue: what has to be done first", () => {
  const solid = (more) => [...at(stateOf({ issues: [], projects: [project("my-app", { merges: "copy", ...more })] }), "#/p/my-app").html.matchAll(/<button[^>]*class="btn solid"[^>]*>(.*?)<\/button>/gs)].map((m) => m[1]);
  for (const [more, is] of [[{}, "Ask for Something…"], [tests(true), "Ask for Something…"], [tests(false, "", { trying: true }), "Ask for Something…"], [tests(null), "Try Them"], [tests(false, "x"), "Try Again"],
    [toBring([1]), "Bring It In"], [{ ...tests(false, "x"), ...toBring([1, 2]) }, "Bring In Both"]]) assert.deepEqual(solid(more), [is]);
});

test("what SIA noted beside a try stands on the project's page too, and a command of SIA's own as this home types it", () => {
  const notes = ["SIA took nothing from /home/me/my-app: that folder is not there any more", "If they install packages, let them:\n    sia project packages my-app yes"];
  const of = (hash) => at(stateOf({ issues: [], projects: [project("my-app", tests(false, "Exit code 1.", { notes }))], home: { ...stateOf().home, command: "python3 /sia --home /h" } }), hash);
  const { says, html } = of("#/p/my-app");
  assert.match(says, /Exit code 1\. SIA took nothing from \/home\/me\/my-app: that folder is not there any more\. If they install packages, let them: python3 \/sia --home \/h project packages my-app yes Copy SIA tests its own copy/);
  assert.match(html, /data-copy="python3 \/sia --home \/h project packages my-app yes"/);
  assert.doesNotMatch(of("#/").says, /install packages|took nothing/, "Today leads to it");
});

test("Today and the list of projects name a project whose tests SIA tried and did not see pass, and no other", () => {
  const of = (more, hash = "#/") => at(stateOf({ issues: [], projects: [project("my-app", more), project("shop")] }), hash);
  const no = of(tests(false, "Exit code 1."));
  assert.match(no.says, /The Tests of my-app They did not pass when SIA tried them 12 min ago\. It merges nothing until they do\. See what SIA found Try Again/);
  assert.match(no.html, /href="#\/p\/my-app">See what SIA found/);
  assert.doesNotMatch(no.says, /Exit code 1|The Tests of shop/);
  for (const quiet of [{}, tests(null), tests(false, "x", { trying: true })]) assert.doesNotMatch(of(quiet).html, /data-do="connectTry"/);
  assert.match(of(tests(null, "It was not done after 900 seconds.")).says, /The Tests of my-app SIA tried them 12 min ago, and it is not known yet whether they pass\. It merges nothing until they do\. See what SIA found Try Again/);
  for (const known of [tests(false, "x"), tests(null, "It took too long.")]) assert.match(of(known, "#/projects").says, /my-app Lists that everybody can use\. Branch main, .*? Waits for you Nothing in work\. SIA asks first\. shop Lists that everybody can use\. Branch main, .*? Nothing waits/);
});

/** What this window knows of bringing finished work in, for the state that stands there now. */
const broughtIn = (s, more) => ({ brought: { name: "my-app", act: "bring", run: "", going: false, all: false, brought: false, says: "", error: "", saw: JSON.stringify(s.projects[0].bring), ...more } });

test("where the folder of a project is gone, its page says so with the button to choose it, and every other page has both in one line", () => {
  const gone = (more) => stateOf({ issues: [done(1, { changedBy: "a-0001" })], projects: [project("my-app", { folderGone: true, ...more }), project("other")], trouble: [{ what: "folders", project: "my-app", text: "my-app: This folder is no longer there.", since: null }] });
  const BUTTON = /data-do="connectFolder"[^>]* data-name="my-app"/g, own = at(gone(), "#/p/my-app"), count = (html) => html.match(BUTTON)?.length ?? 0;
  assert.match(own.says, /Your folder of my-app is no longer there SIA knows it as \/home\/me\/my-app\. When you moved or renamed it, choose where it is now\. When you deleted it, take the project off SIA\. Choose Its Folder… Take It Off SIA…/);
  assert.equal(count(own.html), 1, "once, and not in a line above it too");
  assert.doesNotMatch(own.says, /my-app: This folder/);
  for (const hash of ["#/", "#/p/other"]) {
    assert.match(at(gone(), hash).says, /my-app: This folder is no longer there\. Choose Its Folder…/);
    assert.equal(count(at(gone(), hash).html), 1);
  }
  const waits = { bring: { changes: null, along: [], stuck: [], command: "" } };
  assert.match(at(gone(waits), "#/p/my-app").says, /no longer there .*So nobody can tell which finished work is there\./);
  for (const hash of ["#/p/my-app", "#/"]) {
    const page = at(gone(waits), hash);
    assert.equal(count(page.html), 1, hash);
    assert.doesNotMatch(page.says, /my-app: This folder/);
    assert.equal(page.html.match(/data-do="takeOffAsk"/g).length, 1, "and one button that takes it off");
  }
  const issue = at(gone(waits), "#/i/#1");
  assert.match(issue.says, /Your folder of my-app is no longer there So nobody can tell/);
  assert.equal(count(issue.html), 1, "nor does the page of such an issue say it twice");
  assert.match(at(gone(waits), "#/p/other").says, /my-app: This folder is no longer there/);
  assert.equal(count(at(gone({ can: [] }), "#/p/my-app").html) + count(at(gone({ can: [] }), "#/").html), 0, "with a SIA that cannot connect one");
  assert.doesNotMatch(at(gone({ can: [] }), "#/p/my-app").says, /deleted it, take|choose where it is now\. Take It Off/, "nor can that one take it off");
  assert.equal(count(at(stateOf(), "#/p/my-app").html), 0, "only then");
});

test("a project that was taken off keeps its issues under its name, and nothing is offered there that cannot work", () => {
  const off = project("my-app", { connected: false, closed: { since: null, repo: null, why: null, settledBy: "" }, lines: [], target: null, check: null, can: [] });
  const s = stateOf({ issues: [suggested(1, { can: ["dismiss"] }), done(2), suggested(3, { project: "sia" }), mayStart(4)], projects: [project("sia"), off] }), says = (hash) => at(s, hash).says;
  for (const hash of ["#/p/my-app", "#/i/#1", "#/i/#4"]) {
    assert.match(says(hash), /my-app is not connected any more SIA starts nothing for it\. .* Connect a Project…/);
    assert.doesNotMatch(says(hash), /approve \d|Do It|Start it|Type this|Take It Off|Change the Command/);
  }
  assert.match(says("#/i/#2"), /my-app is not connected any more/);
  assert.doesNotMatch(says("#/i/#2"), /Take Back/);
  assert.match(says("#/next"), /Suggested for my-app .*Title 1 .*Why Not Now/);
  assert.match(says("#/projects"), /my-app .*Not connected any more, 1 suggestion\./);
  assert.match(says("#/"), /Connect a Project SIA works only on itself here/, "it is no project that SIA works on");
  assert.doesNotMatch(at(s, "#/").html, /<h3><a href="#\/p\/my-app"/);
  assert.doesNotMatch(at(s, "#/lines").html, /class="sub"[^>]*href="#\/p\/my-app"/, "nor is it in the sidebar");
});

test("where SIA cannot tell what is in the person's folder, the page claims nothing and offers to choose the folder", () => {
  const of = (more, home = {}) => stateOf({ issues: [done(1, { changedBy: "a-0001" })], projects: [project("my-app", { ...toBring([], { changes: null, command: "" }), ...more })], home: { ...stateOf().home, ...home } });
  const read = at(of(), "#/p/my-app"), unknown = at(of({ target: "local/my-app" }), "#/p/my-app");
  assert.match(read.says, /SIA cannot read your folder .*\/home\/me\/my-app.* Choose Its Folder…/);
  assert.match(unknown.says, /SIA does not know your folder of my-app .* Choose Its Folder…/);
  for (const { says } of [read, unknown]) assert.doesNotMatch(says, /deleted it|Choose Its Folder… Take It Off SIA…/, "nobody knows that it is gone");
  for (const { says, html } of [read, unknown]) {
    assert.doesNotMatch(says, /not in your folder yet|In your folder|to bring in|Bring It In|0 finished/);
    assert.match(html, /data-do="connectFolder"[^>]* data-name="my-app"/);
  }
  assert.doesNotMatch(at(of({ can: [] }), "#/p/my-app").html, /connectFolder/, "a SIA that cannot connect a project");
  for (const hash of ["#/", "#/i/#1"]) {
    const { says, html } = at(of(), hash);
    assert.match(says, /SIA cannot read your folder So nobody can tell which finished work is there\. .* Choose Its Folder…/, "also where the person looks for that work");
    assert.equal(html.match(/data-do="connectFolder"/g).length, 1);
    assert.doesNotMatch(says, /not in your folder|In your folder|Nothing Waits/);
  }
  assert.doesNotMatch(at(stateOf({ ...of(), issues: [done(1)] }), "#/i/#1").says, /cannot read your folder/, "an issue that changed nothing there");
  for (const hash of ["#/", "#/projects"]) assert.doesNotMatch(at(of(), hash).says, /to bring in|brought in/);
});

test("finished work that is not in the person's folder yet: one card on the project's page with one button for all of it, and the same button on the issue's page", () => {
  const of = (ns, more) => stateOf({ issues: [done(1, { inFolder: false, changedBy: "a-0001" }), done(2, { inFolder: !ns.includes(2) }), done(3, { inFolder: true })], projects: [project("my-app", toBring(ns, more)), project("other")] });
  const two = at(of([1, 2]), "#/p/my-app"), one = at(of([1]), "#/p/my-app");
  assert.match(two.says, /2 finished changes are not in your folder yet SIA made them in its own copy of my-app\. One click adds them to \/home\/me\/my-app, as commits on top of yours\. Title 1 Title 2 Bring In Both/);
  assert.match(one.says, /1 finished change is not in your folder yet SIA made it in its own copy of my-app\. One click adds it to \/home\/me\/my-app, as a commit on top of yours\. Title 1 Bring It In/);
  assert.match(button(two.html, "Bring In Both"), /class="btn solid" data-do="bring" +data-name="my-app"/);
  assert.doesNotMatch(two.html, /data-do="leaveOut"/, "each one is left out on its own page");
  const page = at(of([1, 2]), "#/i/#1"), single = at(of([1]), "#/i/#1");
  assert.match(page.says, /Not in your folder yet SIA made this change in its own copy of my-app\. One click adds it to \/home\/me\/my-app, as a commit on top of yours, and with it 1 more that is finished: Title 2 Bring In Both Leave It Out/);
  assert.match(single.says, /One click adds it to \/home\/me\/my-app, as a commit on top of yours\. Bring It In Leave It Out/);
  const saved = (ns, hash) => at(stateOf({ ...of(ns), projects: [project("my-app", { ...toBring(ns), saves: true })] }), hash).says;
  assert.match(saved([1, 2], "#/p/my-app"), /One click adds them to \/home\/me\/my-app\. What you changed there stays\. Title 1 Title 2 Bring In Both/, "a person whose folder SIA saves needs no word of git");
  assert.match(saved([1], "#/i/#1"), /Ready my-app, #1, finished .* One click adds it to \/home\/me\/my-app\. What you changed there stays\. Bring It In Leave It Out/, "it is done only once the person has it");
  assert.match(saved([1, 2], "#/i/#1"), /One click adds it to \/home\/me\/my-app, and with it 1 more that is finished: Title 2 Bring In Both/);
  assert.match(button(single.html, "Leave It Out"), /data-do="leaveOut" .*data-name="my-app" data-run="a-0001"/);
  assert.match(at(of([1]), "#/i/#3").says, /In your folder \/home\/me\/my-app/);
  assert.doesNotMatch(at(of([1]), "#/i/#3").html, /data-do="bring"|Merged/);
  assert.match(at(of([1, 2, 3]), "#/p/my-app").says, /Bring In All 3/);
  assert.match(at(of([1, 2, 3]), "#/i/#1").says, /and with it 2 more that are finished: Title 2 Title 3 Bring In All 3 Leave It Out/);
  const shown = stateOf({ issues: [done(1, { inFolder: false, changedBy: "a-0001" }), done(2, { inFolder: false })], projects: [project("my-app", { ...toBring([1, 2]), can: [] })] });
  assert.match(at(shown, "#/i/#1").says, /This command adds it to .*Title 2 sia --home ~\/sia-home project bring my-app Copy/, "a page that can only show has the command, and names no button");
  assert.doesNotMatch(at(shown, "#/i/#1").says, /Leave It Out/);
});

test("where the person's folder is on another branch, every place says so before the click, after it, and later", () => {
  const branch = "main", of = (ns, more) => stateOf({ issues: [1, 2, 3].map((n) => done(n, { inFolder: !ns.includes(n) })), projects: [project("my-app", toBring(ns, { branch, ...more }))] });
  assert.match(at(of([1, 2]), "#/p/my-app").says, /One click adds them to your branch main, as commits on top of yours\. Title 1 Title 2 \/home\/me\/my-app is not on that branch now\. You see them there once you switch to it\. Bring In Both/);
  assert.match(at(of([1]), "#/i/#1").says, /One click adds it to your branch main, as a commit on top of yours\. \/home\/me\/my-app is not on that branch now\. You see it there once you switch to it\. Bring It In/);
  const s = of([]), said = { all: true, brought: true, says: "#1 is in the branch main of /home/me/my-app now." };
  for (const hash of ["#/p/my-app", "#/i/#1"]) assert.match(at(s, hash, broughtIn(s, said)).says, /In your branch main “ Title 1 ” is in the branch main of/);
  assert.match(at(s, "#/i/#1").says, /In your branch main \/home\/me\/my-app is on another branch now\./, "which can have the change too");
  assert.doesNotMatch(at(s, "#/i/#1").says + at(s, "#/p/my-app").says, /In your folder|finished change/);
});

test("finished work waits for the person on every page: the start has it with its button, and does not say that nothing waits", () => {
  const s = stateOf({ issues: [done(1, { inFolder: false }), done(2, { inFolder: true }), done(3, { leftOut: true })], projects: [project("my-app", toBring([1])), project("other")] });
  const today = at(s, "#/"), page = at(s, "#/p/my-app");
  assert.match(today.says, /1 finished change is not in your folder yet SIA made it in its own copy of my-app\. .* Title 1 Bring It In/);
  assert.doesNotMatch(today.says, /Nothing Waits for You|to bring in/);
  assert.match(today.says, /Title 1 The list is sorted by date\. Finished 1 min ago, my-app, not brought in Title 2 The list is sorted by date\. Finished 2 min ago, my-app Title 3 The list is sorted by date\. Finished 3 min ago, my-app, not in your folder /);
  assert.match(at(s, "#/projects").says, /my-app Lists that everybody can use\. Branch main, .*? Nothing waits Nothing in work, 1 finished change to bring in\./);
  assert.match(page.says, /Done 3 since .* Title 1 Not brought in Done 1 min ago Title 2 Done 2 min ago/);
  const away = stateOf({ issues: [done(1, { inFolder: false, stuck: true })], projects: [project("my-app", toBring([], { stuck: [stuck(1, "a.js")] }))] }), apart = at(away, "#/");
  const signOf = (state, hash) => { const [, kind, sign, word] = /<span class="state (k-[a-z]+)"><svg.*?>(.*?)<\/svg>(.*?)<\/span>/s.exec(at(state, hash).html); return [word, kind, sign === signOf.failed]; };
  [, signOf.failed] = /class="state k-failed"><svg.*?>(.*?)<\/svg>/s.exec(at(stateOf(), "#/i/#4").html);
  assert.deepEqual([signOf(s, "#/i/#1"), signOf(away, "#/i/#1"), signOf(s, "#/i/#2"), signOf(s, "#/i/#3")], [["Ready", "k-done", false], ["Does not fit", "k-failed", true], ["Done", "k-done", false], ["Done", "k-done", false]]);
  assert.match(apart.says, /1 finished change does not fit your folder any more .* Leave It Out/);
  assert.doesNotMatch(apart.says, /Nothing Waits for You/);
  assert.match(at(stateOf({ issues: [done(2, { inFolder: true })], projects: [project("my-app", toBring([]))] }), "#/").says, /Nothing Waits for You/);
});

test("work that does not fit the person's folder any more stands apart, with where and a button that leaves it out, and what fits still comes with one click", () => {
  const of = (more, can) => stateOf({ issues: [1, 2, 3].map((n) => done(n, { inFolder: false, stuck: n < 3 })), projects: [project("my-app", { ...toBring([3], { stuck: [stuck(1, "src/list.js", "README.md"), stuck(2, "a.js")], ...more }), ...can })] });
  const own = at(of(), "#/p/my-app");
  assert.match(own.says, /1 finished change is not in your folder yet .* Title 3 Bring It In 2 finished changes do not fit your folder any more Your files are not as they were when SIA changed them, and SIA goes on from yours\. Ask for them again, or take over by hand what you still want of them\. Then leave them out\. You can still read them here\. Title 1 In src\/list\.js and README\.md Ask for It Again… Leave It Out Title 2 In a\.js Ask for It Again… Leave It Out/);
  assert.match(button(own.html, "Leave It Out"), /data-do="leaveOut" aria-label="Leave out: Title 1".* data-name="my-app" data-run="a-0001"/);
  assert.match(button(own.html, "Ask for It Again…"), /data-do="askAgain" aria-label="Ask again for: Title 1".* data-id="#1"/);
  assert.doesNotMatch(at(of({}, { can: ["connect"] }), "#/p/my-app").says, /Ask for It Again/, "where SIA takes no wish for it");
  const first = at(of(), "#/i/#1"), second = at(of(), "#/i/#2"), fits = at(of(), "#/i/#3");
  assert.match(first.says, /It does not fit your folder any more Your src\/list\.js and README\.md are not as they were when SIA changed them, and SIA goes on from yours\. Ask for it again, or take over by hand what you still want of it\. Then leave it out\. You can still read it here\. Ask for It Again… Leave It Out/);
  assert.match(second.says, /It does not fit your folder any more Your a\.js is not as it was when SIA changed it, and SIA goes on from yours\./);
  for (const { html, says } of [first, second]) { assert.doesNotMatch(html, /data-do="bring"/); assert.doesNotMatch(says, /yet/); }
  assert.match(fits.says, /Not in your folder yet .* Bring It In/);
  assert.doesNotMatch(fits.says, /not fit/);
  assert.match(at(of(), "#/projects").says, /1 finished change to bring in, 2 more that do not fit/);
  const alone = of({ changes: [], stuck: [stuck(1, "a.js")] });
  assert.match(at(alone, "#/projects").says, /1 finished change that does not fit/);
  assert.match(at(alone, "#/p/my-app").says, /1 finished change does not fit your folder any more .* leave it out\. You can still read it here\. Title 1 In a\.js Ask for It Again… Leave It Out/);
  assert.match(at(of({ changes: [], stuck: [stuck(1, "a.js")] }, { can: [] }), "#/i/#1").says, /read it here\. sia --home ~\/sia-home project leave-out my-app 1 Copy/, "a page that can only show has the command");
  assert.match(at(of({ stuck: [{ ...stuck(1, "a.js"), key: null, title: null }] }), "#/p/my-app").says, /An older change In a\.js Leave It Out/);
});

test("work that was made on another one that is not in the folder says so, leads there, and does not blame the person's files", () => {
  const of = (...stuck) => stateOf({ issues: [done(1, { leftOut: true }), ...[2, 3, 4].map((n) => done(n, { inFolder: false }))], projects: [project("my-app", toBring([], { stuck }))] });
  const own = at(of(builtOn(2, 1)), "#/i/#2");
  assert.match(own.says, /It does not fit your folder any more It builds on Title 1, which is not in your folder\. Bring that in too, and it fits\. Or ask for it again, or take over by hand what you still want of it\. Then leave it out\. You can still read it here\. Ask for It Again… Leave It Out/);
  assert.match(own.html, /It builds on <a href="#\/i\/%231">Title 1<\/a>, which/);
  assert.doesNotMatch(own.says, /as it was|a\.js/);
  assert.match(at(of(builtOn(2, 1, null)), "#/i/#2").says, /It builds on Title 1 and an older change, which are not in your folder\. Bring that in too, and it fits\./);
  assert.match(at(of(builtOn(2, 1)), "#/p/my-app").says, /1 finished change does not fit your folder any more It builds on work that is not in your folder\. Bring that in too, and it fits\. Or ask .* Title 2 Builds on Title 1, which is not in your folder Ask for It Again…/);
  assert.match(at(of(builtOn(2, 1), builtOn(3, 1)), "#/p/my-app").says, /2 finished changes do not fit your folder any more They build on work that is not in your folder\. Bring that in too, and they fit\. Or ask for them again/);
  const both = at(of(builtOn(2, 1), stuck(4, "b.js")), "#/p/my-app");
  assert.match(both.says, /any more Your files are not as they were when SIA changed them, and SIA goes on from yours\. Ask for them again, .* Title 2 Builds on Title 1, which is not in your folder .* Title 4 In b\.js/);
  assert.doesNotMatch(both.says, /Bring that in too/, "that helps only one of them");
});

test("an issue whose work changed nothing says that, and offers nothing to take back or to bring in", () => {
  const nothing = { nothing: true, changedBy: null, review: null, result: { ...done(1).result, tests: null, note: null, says: "Review passed the change. The work copy has no change from the project at the start." } };
  const s = stateOf({ issues: [done(1, nothing), done(2, { inFolder: true })], projects: [project("my-app", toBring([]))] }), { says, html } = at(s, "#/i/#1");
  assert.match(says, /The work copy has no change from the project at the start\. .*Nothing was changed When SIA was done, the project was as before\. It may have had all of this already\./);
  assert.doesNotMatch(html, /takeBack/);
  assert.doesNotMatch(says, /In your folder|What Changed|not on record/);
  assert.match(at(s, "#/i/#2").html, /takeBack/);
});

test("a finished issue of a project without tests does not say that it passed Check", () => {
  const steps = [...STEPS.slice(0, 2), { ...STEPS[1], id: "check", name: "Check", judges: false }, STEPS[2]], visits = wayOf(1, ["0 60 50 on", "1 50 45 on", "2 45 44 on", "3 44 43 on"]);
  const of = (more) => at(stateOf({ issues: [done(1, { step: 4, ...more })], lines: [line("default", { steps })], work: visits }), "#/i/#1").says;
  assert.match(of({}), /Review, passed 5 min Check, passed 1 min Deliver, passed/);
  assert.match(of({ untested: true }), /Review, passed 5 min Check no tests to run Deliver, passed/);
});

test("while SIA leaves a change out its button says so, a refusal stands at it, and what was left out is not said to be in the folder", () => {
  const s = stateOf({ issues: [1, 2, 3].map((n) => done(n, { inFolder: false })), projects: [project("my-app", toBring([3], { stuck: [stuck(1, "a.js"), stuck(2, "b.js")] }))] }), left = { act: "leaveOut", run: "a-0001" };
  for (const hash of ["#/p/my-app", "#/i/#1"]) {
    const going = at(s, hash, broughtIn(s, { ...left, going: true })), no = at(s, hash, broughtIn(s, { ...left, error: "SIA did not answer in time. Whether it is left out is not known." }));
    assert.match(button(going.html, "Leaving It Out…"), /disabled/);
    assert.equal(going.html.match(/data-do="leaveOut"[^>]*disabled/g).length, hash === "#/i/#1" ? 1 : 2, "one after the other");
    assert.equal(going.html.match(/Leaving It Out…/g).length, 1, "the one that was clicked says so");
    if (hash === "#/p/my-app") assert.match(button(going.html, "Bring It In"), /disabled/);
    assert.match(no.says, /not known\. Ask for It Again… Leave It Out/);
    assert.equal(no.html.match(/role="alert"/g).length, 1);
  }
  const over = stateOf({ issues: [done(1, { leftOut: true, changedBy: "a-0001" }), done(2, { inFolder: true })], projects: [project("my-app", toBring([]))] });
  const says = "#1 is left out. SIA does not offer it any more.", undoes = { act: "offer", run: "a-0001", undoes: true, going: true, says };
  for (const hash of ["#/", "#/p/my-app", "#/i/#1"]) {
    const out = at(over, hash, broughtIn(over, { ...left, all: true, says })), undoing = at(over, hash, broughtIn(over, undoes));
    assert.match(out.says, /Left out “ Title 1 ” is left out\. SIA does not offer it any more\. Undo/, "by its title, as everywhere on the page");
    assert.match(button(out.html, "Undo"), /data-do="offer" aria-label="Undo leaving it out" .*data-run="a-0001"/);
    assert.match(undoing.says, /Left out .* Undoing…/, "it stands until SIA has done it");
    assert.match(button(undoing.html, "Undoing…"), /disabled/);
    assert.doesNotMatch(undoing.html, /role="alert"/, "nothing went wrong");
    for (const page of [out, undoing]) assert.doesNotMatch(page.says, /Not in your folder as SIA made it|Bring It In…/, "once");
    assert.doesNotMatch(at(over, hash, broughtIn(over, { act: "offer", run: "a-0001", all: true, says: "#1 waits for you again." })).says, /Left out|waits for you again|Undo/, "after that the change stands there again, and nothing else is to be said");
  }
  assert.doesNotMatch(at(over, "#/i/#1").says, /In your folder|rought in|Take Back|Undo/);
  assert.match(at(over, "#/p/my-app", broughtIn(over, { all: true, says: "There is nothing to bring in." })).says, /Nothing to bring in There is nothing to bring in\./);
});

test("where SIA did not do what the person clicked, its words stand where they look, though the row that they clicked is gone", () => {
  const of = (ns, more) => stateOf({ issues: [done(1, { inFolder: true, changedBy: "a-0001" }), done(2, { inFolder: false }), done(3, { inFolder: false })], projects: [project("my-app", toBring(ns, more))] }), left = { act: "leaveOut", run: "a-0001", says: "#1 has come into your folder before." };
  const told = (s, hash, more) => { const page = at(s, hash, broughtIn(s, { ...left, ...more })); assert.equal(page.html.match(/role="alert"/g)?.length, 1, hash); return page.says; };
  assert.match(told(of([2]), "#/p/my-app"), /not in your folder yet .* Title 2 “ Title 1 ” has come into your folder before\. Bring It In/);
  assert.match(told(of([], { stuck: [stuck(3, "a.js")] }), "#/p/my-app"), /does not fit .*read it here\. “ Title 1 ” has come into your folder before\. Title 3 In a\.js/);
  assert.match(told(of([2]), "#/i/#1"), /Nothing changed “ Title 1 ” has come into your folder before\./, "its own page has no such card any more");
  assert.match(told(of([]), "#/p/my-app", { says: "", error: "SIA did not answer in time." }), /SIA did not finish SIA did not answer in time\./);
  const gone = of([], { changes: null }), page = at(gone, "#/p/my-app", broughtIn(gone, { act: "bring", run: "", says: "Nothing changed in your folder. There is no folder /home/me/my-app any more. Say where it is now with `sia project folder my-app <folder>`." }));
  assert.match(page.says, /SIA cannot read your folder .* Choose Its Folder…/);
  assert.doesNotMatch(page.says, /project folder|Nothing changed/, "the card about the folder has a button for it");
});

test("what is not in the folder any more, or was left out, can be brought in from its page after all, and is not taken back there", () => {
  const s = stateOf({ issues: [done(1, { leftOut: true, changedBy: "a-0001" }), done(2, { inFolder: true }), done(3, { inFolder: false })], projects: [project("my-app", toBring([3]))], home: { ...stateOf().home, command: "~/sia --home /h" } });
  const own = at(s, "#/i/#1");
  assert.match(own.says, /Not in your folder as SIA made it You left it out, or you changed or removed it there since\. SIA does not offer it any more\. Bring It In…/);
  assert.match(button(own.html, "Bring It In…"), /data-do="offer" .*data-name="my-app" data-run="a-0001"/);
  assert.match(button(at(s, "#/i/#1", broughtIn(s, { act: "offer", run: "a-0001", going: true })).html, "Looking…"), /disabled/);
  assert.deepEqual(["#/i/#1", "#/i/#2", "#/i/#3"].map((hash) => /Take Back…/.test(at(s, hash).says)), [false, true, false], "SIA can undo only what is there");
  assert.match(at(s, "#/i/#1", broughtIn(s, { act: "offer", run: "a-0001", says: "#1 does not fit your folder any more: a.js is not there now as it was when SIA changed it." })).says, /Nothing changed “ Title 1 ” does not fit your folder any more: a\.js is not there/);
  const shown = stateOf({ ...s, projects: [project("my-app", { ...toBring([3]), can: [] })] });
  assert.match(at(shown, "#/i/#1").says, /any more\. ~\/sia --home \/h project offer my-app 1 Copy/, "a page that can only show has the command");
});

test("a change that another finished one makes too is not in the folder before that one is: its page says so and brings that one in", () => {
  const of = (ns) => stateOf({ issues: [1, 2, 3].map((n) => done(n, { inFolder: false, changedBy: `a-000${n}` })), projects: [project("my-app", { ...toBring(ns, { along: [{ key: "#1", title: "Title 1" }] }) })] }), page = at(of([2]), "#/i/#1");
  assert.match(page.says, /Not in your folder yet Another finished change does the same, so this one is in your folder once that one is\. One click adds that one to \/home\/me\/my-app : Title 2 Bring It In/);
  assert.doesNotMatch(page.says, /Leave It Out/, "alone it is none of those that SIA offers");
  assert.match(at(of([2, 3]), "#/i/#1").says, /One click adds both to \/home\/me\/my-app : Title 2 Title 3 Bring In Both/);
  assert.match(at(of([2]), "#/p/my-app").says, /1 finished change is not in your folder yet .* Title 2 Bring It In/);
  assert.match(at(of([2]), "#/i/#2").says, /as a commit on top of yours\. Bring It In Leave It Out/, "it is not counted there");
});

test("what was asked for again says so in place of the button, with what that one is at", () => {
  const again = (n, state, more) => issue(n, state, { ask: "SIA did this once (#1), and that change does not fit my files any more.", ...more });
  const of = (...others) => stateOf({ issues: [done(1, { inFolder: false }), done(10, { inFolder: false, ask: "SIA did this once (#1)." , project: "other" }), ...others], projects: [project("my-app", toBring([], { stuck: [stuck(1, "a.js"), ...apart] })), project("other")] });
  let apart = [];
  const from = { who: "you" };
  for (const [state, words, more] of [["suggested", "which is suggested"], ["suggested", "which is kept for later", { from }], ["suggested", "which is stopped", { from, held: min(3), partWay: 9 }], ["suggested", "and it is not known where that one stands", { from, unsure: "It may be in work." }],
    ["queued", "which is up next"], ["working", "which is in work"], ["done", "which is done"]]) for (const hash of ["#/", "#/p/my-app", "#/i/#1"]) {
    const { says } = at(of(again(4, state, more)), hash);
    assert.match(says, new RegExp(`You asked for it again: Title 4, ${words}\\. Leave It Out`), `${words} ${hash}`);
    assert.doesNotMatch(says, /Ask for It Again/);
  }
  assert.match(at(of(again(4, "suggested"), again(5, "working")), "#/p/my-app").says, /asked for it again: Title 5, which is in work/, "the newest");
  for (const s of [of(), of(again(4, "dropped"))]) assert.match(at(s, "#/p/my-app").says, /Ask for it again, or take over .* Ask for It Again… Leave It Out/);
  assert.match(at(of(again(4, "done", { inFolder: true })), "#/i/#1").says, /SIA goes on from yours\. Leave it out once you have what you want of it\. You can still read it here\. You asked for it again: Title 4, which is done\. Leave It Out/);
  assert.match(at(of(again(4, "done", { leftOut: true })), "#/i/#1").says, /Ask for it again, or .* You asked for it again: Title 4, which is not in your folder either\. Ask for It Again… Leave It Out/, "that one was left out too");
  apart = [stuck(2, "b.js")];
  assert.match(at(of(again(4, "done", { inFolder: true })), "#/p/my-app").says, /SIA goes on from yours\. Ask for them again, or .* You asked for it again: Title 4, which is done\. Leave It Out Title 2 In b\.js Ask for It Again…/, "one of them is still to be asked for");
});

test("a project gets its goal where the goal stands, and the sheet for it says what SIA does with it and what it does not", () => {
  const of = (text, more = {}) => at(stateOf({ projects: [project("my-app", { goal: { text, repo: null, groups: [], conditions: [] }, ...more })] }), "#/p/my-app"), about = (html, label) => assert.match(button(html, label), /data-do="goalAsk"[^>]*data-name="my-app"/);
  const none = of(""), has = of("A calendar for everybody.");
  about(none.html, "Give It a Goal…");
  assert.match(none.says, /What is the goal of my-app\? .*Give It a Goal…/);
  assert.doesNotMatch(none.html, /project goal|SIA has no goal for it yet/, "no terminal is needed");
  about(has.html, "Change the Goal…");
  assert.match(has.says, /A calendar for everybody\. .*Change the Goal…/);
  for (const html of [of(null, { can: ["ask"] }).html, at(stateOf({ projects: [project(SIA_ITSELF, { can: ["ask"], goal: { text: "x", repo: "me/goal", groups: [], conditions: [] } })] }), `#/p/${SIA_ITSELF}`).html]) assert.doesNotMatch(html, /goalAsk/);
});

test("the sheet for a goal has what SIA has now, or the person's own words, and says before these take the place of a goal that they did not see", () => {
  const sheet = (wrote, { goal = "A calendar.", going = false, about = {}, ...more } = {}) => sound(over.goal(stateOf({ projects: [project("my-app", { goal: { text: goal, repo: null, groups: [], conditions: [] }, ...about })], issues: [], ...more }), uiOf("#/p/my-app", { goals: wrote ? { "my-app": { had: "A calendar.", ...wrote } } : {}, giving: new Set(going ? ["my-app"] : []) })));
  const field = (html) => /<textarea[^>]*data-value="([^"]*)"/.exec(html)[1], saves = (html, label = "Save") => !/disabled/.test(button(html, label)), mine = { text: "A calendar for everybody." };
  assert.match(words(sheet()), /^What is the goal of my-app\? A calendar\. SIA reads it before it works on an issue, and before it says what it thinks of one\. A goal alone starts no work\. Cancel Save$/);
  assert.match(words(sheet(null, { issues: [working(5)] })), /A goal alone starts no work\. What is in work already goes on as it began\. Cancel/);
  assert.match(words(sheet(null, { goal: "", about: { autopilotWithGoal: true } })), /thinks of one\. Once it has a goal, SIA also starts work here by itself, on what it finds while it works\. Cancel/, "where the settings let it");
  assert.deepEqual([null, { text: " \n" }, { text: " A calendar.\n" }, mine].map((wrote) => saves(sheet(wrote))), [false, false, false, true], "what it is already, nothing, that again, and something new");
  assert.deepEqual([sheet({ text: " " }), sheet({ text: "" }, { goal: "" }), sheet(mine)].map((html) => /With nothing here, SIA keeps the goal that it has\./.test(html)), [true, false, false]);
  const other = sheet(mine, { goal: "A list,\n<b>shared</b>" });
  assert.match(words(other), /SIA has got another goal for my-app since you began to write\. “Save” puts your words in its place\. A list, .*shared.* SIA reads it/s);
  assert.deepEqual([field(other), saves(other)], [mine.text, true]);
  for (const [why, html] of [["it is what they saw", sheet(mine)], ["there is none to lose", sheet(mine, { goal: "" })], ["it is what they wrote", sheet({ text: `${mine.text} ` }, { goal: mine.text })], ["they wrote nothing", sheet(null, { goal: "A list." })]]) assert.doesNotMatch(html, /another goal/, why);
  assert.equal(saves(sheet(null, { goal: " A list.\n" })), false, "somebody wrote the settings by hand");
  const going = sheet(mine, { going: true });
  assert.match(going, /<textarea[^>]* readonly /);
  assert.equal(saves(going, "Saving…"), false);
});

test("a sheet has no Cancel once SIA has begun with what it is for, because that would cancel nothing", () => {
  const s = stateOf({ projects: [project("my-app")] }), of = (name, going) => over[name](s, uiOf("#/p/my-app", { giving: new Set(going ? ["my-app"] : []), takeOff: { name: "my-app", going, said: "" }, stopping: going }));
  for (const name of ["goal", "takeOff", "stop"]) assert.deepEqual([false, true].map((going) => [/>Cancel</.test(of(name, going)), /aria-label="Close"/.test(of(name, going))]), [[true, true], [false, true]], name);
});

test("where the page connects nothing, a project without a goal has the command for it, folded away while finished work waits", () => {
  const goal = { text: "", repo: null, groups: [], conditions: [] }, of = (more) => at(stateOf({ issues: [done(1)], projects: [project("my-app", { goal, can: ["ask"], ...more })] }), "#/p/my-app").html, asks = /<details class="fold" data-key="goalmy-app" ><summary>.*Give It a Goal/;
  assert.match(of({}), /class="invite"><p>SIA has no goal for it yet/);
  assert.doesNotMatch(of({}), asks);
  for (const more of [toBring([1]), toBring([], { stuck: [stuck(1, "a.js")] })]) assert.match(of(more), asks);
});

test("an issue that did not work says when the tests of its project do not pass without it either, and leads to the command", () => {
  const of = (more) => at(stateOf({ issues: [failed(4)], projects: [project("my-app", more)] }), "#/i/#4");
  assert.match(of(tests(false, "x")).says, /The check failed: 3 tests\. The tests of my-app do not pass without this change either SIA finishes nothing for my-app until they pass, and the test command can be the cause\. See what SIA found, or change the command/);
  assert.match(of(tests(false, "x")).html, /href="#\/p\/my-app">See what SIA found, or change the command/);
  assert.match(of(tests(null)).says, /Nobody has seen the tests of my-app pass yet SIA finishes nothing/);
  for (const more of [{}, tests(true), tests(false, "x", { trying: true })]) assert.doesNotMatch(of(more).says, /finishes nothing/);
});

test("while SIA brings it in the button says so, a refusal stands there in SIA's words with its command, and what came in is said once", () => {
  const s = stateOf({ issues: [done(1, { inFolder: false })], projects: [project("my-app", toBring([1]))], home: { ...stateOf().home, command: "~/sia --home /h" } }), no = { says: "Your folder has changes that you did not commit. Commit them first:\n    git -C '/home/me/my-app' commit -a" };
  for (const hash of ["#/p/my-app", "#/i/#1"]) {
    assert.match(button(at(s, hash, broughtIn(s, { going: true })).html, "Bringing It In…"), /disabled/);
    const { says, html } = at(s, hash, broughtIn(s, no));
    assert.match(says, /Commit them first: git -C '\/home\/me\/my-app' commit -a Copy Bring It In/);
    assert.match(html, /role="alert"/);
    assert.match(at(s, hash, broughtIn(s, { error: "SIA did not answer in time. Whether it is in your folder now is not known." })).says, /is not known\. Bring It In/);
    assert.doesNotMatch(at(s, hash, broughtIn(s, { ...no, saw: "" })).says, /Commit them first/, "it was said of something else than what is there now");
    assert.doesNotMatch(at(s, hash, broughtIn(s, { ...no, name: "other" })).says, /Commit them first/);
  }
  const over = stateOf({ issues: [done(1, { inFolder: true })], projects: [project("my-app", { merges: "copy" })] }), said = { all: true, brought: true, says: "#1 is in /home/me/my-app now." };
  for (const hash of ["#/p/my-app", "#/i/#1"]) assert.match(at(over, hash, broughtIn(over, said)).says, /In your folder “ Title 1 ” is in \/home\/me\/my-app now\./);
  assert.equal(at(over, "#/i/#1", broughtIn(over, said)).says.match(/In your folder/g).length, 1);
  const ofItsOwn = stateOf({ issues: [done(1, { key: "my-app#1", label: "my-app#1", inFolder: true })], projects: [project("my-app", { merges: "copy" })] });
  assert.match(at(ofItsOwn, "#/p/my-app", broughtIn(ofItsOwn, { ...said, says: "my-app#1 is in /home/me/my-app now." })).says, /In your folder “ Title 1 ” is in \/home\/me\/my-app now\./);
  const next = stateOf({ issues: [done(1, { inFolder: true }), done(2, { inFolder: false })], projects: [project("my-app", toBring([2]))] }), both = at(next, "#/p/my-app", broughtIn(next, said));
  assert.match(both.says, /In your folder “ Title 1 ” is in \/home\/me\/my-app now\. 1 finished change is not in your folder yet .* Bring It In/, "another one was finished meanwhile");
  assert.equal(both.says.match(/my-app now\./g).length, 1);
  const named = at(over, "#/p/my-app", broughtIn(over, { ...said, says: "#1 is in the branch main of /home/me/c#1 now. To see it there, switch:\n    git -C '/home/me/c#1' switch main" }));
  assert.match(named.says, /“ Title 1 ” is in the branch main of \/home\/me\/c#1 now\. To see it there, switch: git -C '\/home\/me\/c#1' switch main Copy/, "a number in the folder's own name is no issue");
});

test("what nobody had tested together is tried after that click, and the card says so and then what came of it", () => {
  const TRIES = "SIA tries the tests now with all of this together, and says on Today when they do not pass.", PASS = "The tests pass with all of this together.", FAIL = "The tests do not pass with all of this together. What SIA finished did pass them in its own copy.", NOBODY = "SIA could not find out whether the tests pass with all of this together.";
  const of = (known, more) => { const s = stateOf({ issues: [done(1, { inFolder: true })], projects: [project("my-app", { merges: "copy", ...known })] }); return (hash) => at(s, hash, broughtIn(s, { all: true, brought: true, says: "#1 is in /home/me/my-app now.", tries: true, testedAt: min(30), ...more })); };
  for (const [known, is] of [[tests(null, "", { trying: true }), TRIES], [tests(true), PASS], [tests(false, "x"), FAIL], [tests(null, "It took too long."), NOBODY], [tests(true, "", { at: min(30) }), NOBODY], [{}, NOBODY]])
    for (const hash of ["#/", "#/p/my-app", "#/i/#1"]) assert.deepEqual([TRIES, PASS, FAIL, NOBODY].filter((words) => of(known)(hash).says.includes(words)), [is], `${hash} ${is}`);
  for (const known of [tests(true), tests(false, "x")]) assert.doesNotMatch(of(known, { tries: false })("#/p/my-app").says, /all of this together/, "no try began with this click");
  const leads = (known, hash) => (of(known)(hash).html.match(/href="#\/p\/my-app">See what SIA found/g) ?? []).length;
  assert.deepEqual([tests(false, "x"), tests(true)].map((known) => ["#/", "#/p/my-app", "#/i/#1"].map((hash) => leads(known, hash))), [[1, 0, 1], [0, 0, 0]], "from everywhere else to what SIA found, once");
});

test("the person's folder opens from the page: where a change is in it, and on the project's page", () => {
  const OPEN = { can: ["ask", "later", "connect", "open"], merges: "copy" }, of = (more, issues = [done(1, { inFolder: true })]) => stateOf({ issues, projects: [project("my-app", { ...OPEN, ...more })] });
  const s = of(), came = { all: true, brought: true, says: "#1 is in /home/me/my-app now." }, count = (html) => html.match(/data-do="openFolder"/g)?.length ?? 0, last = (at, more) => ({ opened: { name: "my-app", at, ...more } });
  assert.match(button(at(s, "#/i/#1").html, "Open the Folder"), /class="btn " data-do="openFolder" +data-name="my-app" data-at="side"/);
  assert.match(at(s, "#/i/#1").says, /In your folder \/home\/me\/my-app Open the Folder/);
  assert.match(at(s, "#/p/my-app").says, /Connected to SIA SIA works on its own copy of \/home\/me\/my-app, and tests each change with npm test\. Open the Folder Change the Command… Take It Off SIA…/);
  for (const [hash, n] of [["#/", 1], ["#/p/my-app", 2], ["#/i/#1", 1]]) {
    const page = at(s, hash, broughtIn(s, came));
    assert.match(page.says, /In your folder “ Title 1 ” is in \/home\/me\/my-app now\. Open the Folder/, hash);
    assert.equal(count(page.html), n, hash);
  }
  // it is said where the click was that it did not open, and nothing is said of a click that showed the folder
  const NOT = "Your folder did not open. It is at /home/me/my-app.";
  const card = at(s, "#/p/my-app", { ...broughtIn(s, came), ...last("came", { error: NOT }) }), own = at(s, "#/p/my-app", { ...broughtIn(s, came), ...last("connection", { error: NOT }) });
  assert.match(card.says, /is in \/home\/me\/my-app now\. Your folder did not open\. It is at \/home\/me\/my-app\. Open the Folder/);
  assert.match(own.says, /npm test\. Your folder did not open\. It is at \/home\/me\/my-app\. Open the Folder/);
  assert.match(at(s, "#/i/#1", last("side", { error: NOT })).says, /In your folder \/home\/me\/my-app Your folder did not open\. It is at \/home\/me\/my-app\. Open the Folder/);
  for (const { html } of [card, own]) assert.equal(html.match(/role="alert"/g)?.length, 1);
  assert.doesNotMatch(at(s, "#/p/my-app", { opened: { name: "other", at: "connection", error: NOT } }).says, /did not open/);
  assert.match(button(at(s, "#/p/my-app", last("connection", { going: true })).html, "Open the Folder"), /aria-disabled="true"/);
  // and nowhere else
  const other = of({ bring: { changes: [], along: [], stuck: [], branch: "main", command: "" } });
  for (const [page, n, why] of [[at(other, "#/i/#1"), 0, "on another branch the folder does not show the change"], [at(other, "#/p/my-app", broughtIn(other, { ...came, says: "#1 is in the branch main of /home/me/my-app now." })), 1, "the folder itself can be opened all the same"],
    [at(s, "#/", broughtIn(s, { all: true, brought: false, says: "There is nothing to bring in." })), 0, "nothing came in"], [at(s, "#/", broughtIn(s, { act: "leave-out", run: "a-0001", all: true, says: "#1 is left out." })), 0, "left out"],
    [at(of({ can: ["ask", "connect"] }), "#/i/#1"), 0, "a page that cannot"], [at(of({ can: [] }), "#/p/my-app"), 0, "a page that can only show"], [at(of({}, [done(1, { inFolder: false })]), "#/i/#1"), 0, "it is not in there"]]) assert.equal(count(page.html), n, why);
});

test("the first time that a change comes into the person's folder the page says who sees it: nobody but them", () => {
  const ONLY = "What came in is on this computer only. SIA publishes nothing. When others should see it, publish it the way you always do.", s = stateOf({ issues: [done(1, { inFolder: true })], projects: [project("my-app", { merges: "copy" })] });
  const says = (more) => at(s, "#/", broughtIn(s, { all: true, brought: true, says: "#1 is in /home/me/my-app now.", first: true, ...more })).says;
  assert.match(says({}), new RegExp(`In your folder “ Title 1 ” is in /home/me/my-app now\\. ${ONLY}`));
  assert.match(says({ tries: true }), new RegExp(`${ONLY} SIA could not find out`));
  for (const more of [{ first: false }, { brought: false, says: "There is nothing to bring in." }, { all: false, brought: false, says: "Nothing changed in your folder." }, { going: true, all: false, brought: false }]) assert.doesNotMatch(says(more), /on this computer only/, JSON.stringify(more));
});

test("where a page can only show, it has the command in place of the button, and a project on GitHub has nothing of this", () => {
  const s = stateOf({ issues: [done(1, { inFolder: false })], projects: [project("my-app", { ...toBring([1]), can: [] })], home: { ...stateOf().home, command: "~/sia --home /h" } });
  assert.match(at(s, "#/p/my-app").says, /This command adds it to \/home\/me\/my-app, as a commit on top of yours\. Title 1 ~\/sia --home \/h project bring my-app Copy/);
  assert.doesNotMatch(at(stateOf({ issues: [done(1)] }), "#/p/my-app").says + at(stateOf({ issues: [done(1)] }), "#/i/#1").says, /your folder yet|In your folder|rought in/);
});

test("what SIA does with a change that passed every station is said as it is for a folder: it goes into SIA's copy, and the person brings it in", () => {
  const s = stateOf({ issues: [working(5)], projects: [project("my-app", { merges: "copy", autopilot: true })] });
  assert.match(at(s, "#/i/#5").says, /At the end When it has passed every station it is in SIA’s own copy, and you bring it into your folder\./);
  assert.match(at(s, "#/p/my-app").says, /SIA puts a change into its own copy when that has passed every station, and you bring it into your folder\..*so your folder stays as it is until you bring in what is finished\./);
  assert.match(at(s, "#/").says, /Nearest to its end is Title 5\. You bring it into your folder when it is finished\./);
});

test("the way back stands on the project's page, and its sheet says what stays before it does anything", () => {
  const of = (more) => at(stateOf({ projects: [project("my-app", more)] }), "#/p/my-app");
  assert.match(of({}).says, /Connected to SIA SIA works on its own copy of \/home\/me\/my-app, and tests each change with npm test\. Change the Command… Take It Off SIA…/);
  assert.match(of({ target: null, check: null }).says, /Connected to SIA SIA works on its own copy of my-app\. Take It Off SIA…/, "what is not known is not said");
  assert.doesNotMatch(of({ can: ["ask"] }).says, /Take It Off/);
  const sheet = (more = {}) => sound(over.takeOff(stateOf(), uiOf("#/p/my-app", more)));
  assert.match(words(sheet()), /^Take my-app off SIA\? .*SIA works on it no more\. Nothing is deleted\. \/home\/me\/my-app stays as it is\. .* Cancel Take It Off$/);
  const about = (ns, more = {}) => words(sound(over.takeOff(stateOf({ issues: ns.map((n) => done(n, { inFolder: false })), projects: [project("my-app", toBring(ns, more))] }), uiOf("#/p/my-app")))), waits = (...ns) => about(ns);
  assert.match(waits(1), /1 finished change is not in your folder yet\. Bring it in first if you want it there\. Cancel/);
  assert.match(waits(1, 2), /2 finished changes are not in your folder yet\. Bring them in first if you want them there\. Cancel/);
  assert.match(about([2], { stuck: [stuck(1, "a.js"), stuck(3, "b.js")] }), /1 finished change is not in your folder yet\. .* there\. 2 finished changes do not fit your folder any more\. Take over first what you want of them\. Cancel/);
  assert.match(about([], { stuck: [stuck(1, "a.js")] }), /1 finished change does not fit your folder any more\. Take over first what you want of it\. Cancel/);
  assert.doesNotMatch(waits(), /yet|not fit/);
  assert.match(about([], { changes: null }), /my-app stays as it is\. .* Some finished work was not in your folder when SIA looked there last\. SIA’s own copy has it\. Cancel Take It Off$/, "SIA cannot read that folder now");
  const gone = (more) => words(sound(over.takeOff(stateOf({ projects: [project("my-app", { folderGone: true, ...more })] }), uiOf("#/p/my-app"))));
  assert.match(gone(toBring([], { changes: null })), /Nothing is deleted\. SIA keeps its own copy.* Some finished work was not in your folder/);
  assert.match(gone(), /Nothing is deleted\. SIA keeps its own copy(?!.*finished work).* Take It Off$/, "what is not there does not stay as it is");
  assert.match(sheet({ takeOff: { name: "my-app", going: true, said: "" } }), /disabled[^>]*>Taking It Off…/);
  assert.match(words(sheet({ takeOff: { name: "gone", going: false, said: "SIA works on gone no more. Nothing was deleted." } })), /^gone Is Off SIA .*SIA works on gone no more\. Nothing was deleted\. Done$/);
  const named = over.takeOff(stateOf({ issues: [done(10)] }), uiOf("#/projects", { takeOff: { name: "gone", going: false, said: "#10 is finished, and not in your folder." } }));
  assert.match(words(sound(named)), /“ ?Title 10 ?” is finished, and not in your folder\./, "the page names an issue by its title");
  assert.match(sheet({ takeOff: { name: "gone", going: false, said: "Nothing was deleted. This brings that work in:\n    sia project bring gone" } }), /<div class="typed"[^>]*><code>[^<]*project bring gone<\/code>/);
  const busy = words(sheet({ wrong: { at: "takeOff", text: "Nothing changed: SIA is not finished with my.app: approved #7, Run 1 (#8). Wait for it, or take each Order back with `sia order drop <Order>`, then write this again." } }));
  assert.match(busy, /SIA is not finished with my\.app: approved #7, Run 1 \(#8\)\. Wait until they are finished, or open each one and choose “Drop” in its menu “…”\. Cancel/);
  assert.doesNotMatch(busy, /sia order|write this again/, "the page speaks of its own buttons");
  const other = words(sheet({ wrong: { at: "takeOff", text: "Nothing changed: the disk is full. Make room, then write this again." } }));
  assert.match(other, /the disk is full\. Make room, then write this again\. Cancel/, "what it does not know stands as SIA said it");
});

test("what cannot be done says why, keeps what was given, and leads to another one", () => {
  const c = unheard({ ...FOLDER, gave: { name: "x", check: "make", same: true } }, "It has no commit yet"), { says, solid } = connectAt(c);
  assert.match(says, /My App \/Users\/ann\/My App It has no commit yet Change the Command Change the Name Try Again Choose Another…$/);
  assert.deepEqual([solid, c.gave, begin("/other").gave], [["Choose Another…"], { name: "x", check: "make", same: true }, { name: "", check: "", same: false }]);
  assert.match(connectAt(unheard(begin("ann/shop", "github"), "It is gone"), GITHUB).html, /data-value="ann\/shop".*It is gone/s);
  assert.match(connectAt(begin(), stateOf(), { wrong: { at: "connect", text: "The window is open already." } }).says, /The window is open already\./);
});

test("in the sheet of a project every text of others is text, however long", () => {
  const bad = `<img src=x onerror=alert(1)>"'&<b data-do="stop">`, long = `${bad}${"x".repeat(4000)}`, steps = WILL.map((x) => ({ ...x, text: long, undo: long })), all = [];
  for (const s of [stateOf(), GITHUB, stateOf({ home: { ...stateOf().home, chooser: false } })]) for (const [target, from] of [[`/p/${long}`, "folder"], [`ann/${long}`, "github"]]) {
    const c = { ...begin(target, from), gave: { name: long, check: long, same: true } }, more = { repositories: { all: [{ name: long, private: true, changed: NOW, project: null }, { name: `${long}2`, private: true, changed: NOW, project: long }], why: "" }, wrong: { at: "connect", text: long } };
    for (const passed of [true, false, null]) all.push({ ...known({ id: long, target, repo: long }, long), at: "tries", said: SAID({ steps }), tried: { passed, says: `${long}\n${long}`, notes: [long, `${long}:\n    ${long}`] } });
    const holds = { files: 0, bytes: 0, out: ["secret", "made", "large", long].flatMap((why) => [{ path: long, why }, { path: `${long}/`, why }]), more: 7 }, first = heard(c, SAID({ needs: "commit", says: long, holds }));
    all.push(first, { ...first, at: "saves" }, heard(begin(target), SAID({ needs: "check", says: long, found: { check: long, where: long } })), { ...known({ id: long, target, repo: long }), at: "connected", fresh: true });
    all.push(c, { ...c, at: "looks" }, unheard(c, long), heard(c, SAID({ name: long, repo: long, steps })), { ...heard(c, SAID({ name: long, steps })), at: "connects" }, heard(c, SAID({ name: long, connected: true })), { ...heard(begin(), SAID({ says: long })) });
    for (const needs of ["check", "name", "same", "terminal", "commit"]) all.push(heard(c, SAID({ needs, says: long, command: long })), heard(begin(target), SAID({ needs, says: long })));
    all.push(heard(begin("ann/shop"), SAID({ needs: "public", says: long })));
    for (const x of all.splice(0)) assert.doesNotMatch(connectAt(x, s, more).html, /<img|<b data-do/);
  }
  assert.doesNotMatch(connectAt(begin(), GITHUB, { repositories: { all: [], why: long, command: long } }).html, /<img|<b data-do/);
  const s = stateOf({ issues: [done(1, { inFolder: false, title: long })], projects: [project("my-app", { name: long, target: `/p/${long}`, check: long, ...tests(false, `${long}\n${long}`), ...toBring([1], { changes: [{ key: "#1", title: long }], stuck: [{ ...stuck(1, long, long), title: long }], command: long }) })] }), ui = { wrong: { at: "takeOff", text: long } };
  for (const html of [at(s, "#/p/my-app").html, at(s, "#/").html, sound(over.takeOff(s, uiOf("#/", ui)))]) assert.doesNotMatch(html, /<img|<b data-do/);
});

test("a page that nobody may open says why, and nothing of the home", () => {
  assert.match(words(sound(locked({ why: "This page opens only with its link.", login: false }))), /This Page Is Locked This page opens only with its link\.$/);
  assert.match(sound(locked({ why: "Log in.", login: true })), /href="\/login"/);
});

test("a page that can only show has no button that acts, and says so", () => {
  const s = stateOf({ projects: [project("my-app", { can: [], place: null })], issues: [question(1, {}, { can: [] }), working(5, { can: [] })], home: { command: null, setup: null, local: null, viewOnly: "Open SIA on its own computer." } });
  for (const hash of ["#/", "#/next", "#/p/my-app", "#/i/#1", "#/i/#5"]) {
    const { html, says } = at(s, hash);
    assert.match(says, /You can only look here\. Open SIA on its own computer\./);
    for (const act of ["answer", "ask", "drop", "hold", "pause", "reply"]) assert.doesNotMatch(html, new RegExp(`data-do="${act}"`), `${act} on ${hash}`);
  }
  assert.doesNotMatch(words(over.POPS.app(s, uiOf())), /Stop SIA|Connect|Pause/);
});

// ---------- Today ----------

test("Today: what waits comes first, and a short question is answered in its row", () => {
  const { html, says } = at(stateOf(), "#/");
  assert.match(says, /Waiting for You Go Through All 4 .*Title 2 May SIA start this\?.*Which format\?.*The list is sorted by date\..*The check failed: 3 tests\./);
  assert.match(html, /data-do="answer" aria-label="Text: Title 1"/);
  assert.match(says, /Decided by SIA Alone Approved Title 6 It is small\./);
  assert.match(says, /1 finished/);
});

test("an answer stands in a row only when the row shows all that it is about", () => {
  const long = "This matters to everybody. ".repeat(20), inRow = (i) => /data-do="answer"/.test(at(stateOf({ issues: [i] }), "#/").html);
  assert.equal(inRow(question(1)), true);
  assert.equal(inRow(question(1, { why: long, whole: `Which format?\n\n${long}` })), false, "a long reason");
  assert.equal(inRow(question(1, { whole: "Which format?\n\nBoth are easy.\n\nOne of them costs money." })), false, "more is said than the row shows");
  assert.equal(inRow(mayStart(2)), false, "a yes starts an issue whose text is not in the row");
});

test("the first sentence says whether SIA runs well, and then what is in work and what waits", () => {
  const set = (more) => ({ settings: { ...stateOf().settings, ...more } }), quiet = { issues: [done(9)], work: [] }, short = (more) => ({ meters: meters(more) }), slow = { lines: [line("default", { steps: STEPS.map((x) => ({ ...x, usual: 5, long: 9 })) })] };
  const says = (more) => /<p class="stands">.*?<\/p>/s.exec(at(stateOf(more), "#/").html)[0], work = "1 issue is in work, and 4 things wait for you.";
  for (const [more, sentence, sign] of [
    [{}, `SIA is at work. ${work}`, ""],
    [{ issues: [working(5), question(1)] }, "SIA runs well. 1 issue is in work, and 1 thing waits for you.", "k-done"],
    [{ issues: [working(5), failed(4)] }, "SIA is at work. 1 issue is in work, and 1 thing waits for you.", ""],
    [quiet, "SIA has nothing to do. Nothing is in work, and nothing waits for you.", ""],
    [{ issues: [queued(6), queued(7)], work: [] }, "SIA is about to start. Nothing is in work, 2 up next, and nothing waits for you.", ""],
    [{ issues: [queued(6)], work: [], settings: { ...stateOf().settings, loggedOut: true, held: [{ name: "cursor", kind: "login", why: "The login of Cursor does not work", until: null, settledBy: "login" }] } }, "SIA stands still. Nothing is in work, 1 up next, and nothing waits for you.", "k-failed"],
    [{ issues: [queued(6, { waitsFor: "Waits for #3" })], work: [] }, "SIA is at rest. Nothing is in work, 1 up next, and nothing waits for you.", ""],
    [{ issues: [queued(6)], work: [], ...set({ atOnce: null }) }, "SIA is at rest. Nothing is in work, 1 up next, and nothing waits for you.", ""],
    [{ issues: [question(1)], work: [] }, "SIA waits for you. Nothing is in work, and 1 thing waits for you.", ""],
    [set({ running: false }), "SIA stands still. 1 issue is in work and goes on when SIA runs, and 4 things wait for you.", "k-failed"],
    [set({ stopped: { why: "The plan is used up.", until: "18:00" } }), "SIA stands still. 1 issue is in work and goes on at 18:00, and 4 things wait for you.", "k-failed"],
    [set({ running: null }), `Not known whether SIA runs. ${work}`, ""],
    [set({ paused: { by: "you", since: min(5), why: null } }), `SIA starts nothing new. ${work}`, ""],
    [set({ held: [{ kind: "failures", why: "Three tries failed.", settledBy: "" }] }), `SIA works, and a part of its work is held back. ${work}`, ""],
    [short({ disk: { free: 6e9, size: 994e9 } }), `This computer has too little room on the disk. ${work}`, "k-failed"],
    [{ trouble: [{ what: "meters", project: null, text: "Some of it could not be read.", since: null }] }, `Not all of SIA is known now. ${work}`, "k-failed"],
    [{ trouble: [{ what: "server", project: null, text: "This page has lost its server.", since: min(5) }] }, "Not known how SIA does now. 1 issue is in work, 4 things wait for you, and it is not known what else waits for you.", "k-failed"],
    [{ issues: [], work: null, workWhole: null }, "SIA has nothing to do. Not known what is in work, and nothing waits for you.", ""],
    [{ ...slow, issues: [working(5)], work: wayOf(5, ["0 30 now"]) }, "SIA runs well. 1 issue is in work, for longer than usual, and nothing waits for you.", "k-done"],
    [{ ...slow, issues: [working(5), working(6)], work: works(wayOf(5, ["0 30 now"]), wayOf(6, ["0 4 now"])) }, "SIA runs well. 2 issues are in work, 1 of them for longer than usual, and nothing waits for you.", "k-done"],
  ]) { const html = says(more); assert.equal(words(html), sentence); assert.equal(/class="icon ([^"]*)"/.exec(html)[1].trim(), sign, sentence); }
});

test("the first sentence does not say that nothing waits while something has a card on Today, and leads to that card", () => {
  const NO_INBOX = { what: "inbox", project: null, text: "No answer.", since: null }, app = (more) => project("my-app", more), ready = done(9, { inFolder: false }), calm = (projects, ...issues) => ({ issues: [done(8), ...issues], work: [], projects });
  for (const [more, sentence] of [
    [calm([app(toBring([9]))], ready), "SIA waits for you. Nothing is in work, and 1 finished change is not in your folder yet."],
    [calm([app(toBring([9])), project("other", toBring([6, 7]))], ready), "SIA waits for you. Nothing is in work, and 3 finished changes are not in your folder yet."],
    [calm([app(toBring([9]))], ready, question(1)), "SIA waits for you. Nothing is in work, 1 thing waits for you, and 1 finished change is not in your folder yet."],
    [{ ...calm([app(toBring([9]))], ready, working(5)), work: wayOf(5, ["0 4 now"]) }, "SIA runs well. 1 issue is in work, and 1 finished change is not in your folder yet."],
    [calm([app(toBring([], { stuck: [stuck(9, "a.js")] }))], ready), "SIA waits for you. Nothing is in work, and 1 finished change is not in your folder."],
    [calm([app(toBring([], { stuck: [stuck(7, "a.js")] })), project("other", toBring([9], { stuck: [stuck(6, "a.js")] }))], ready), "SIA waits for you. Nothing is in work, and 3 finished changes are not in your folder yet."],
    [{ ...calm([app(toBring([9]))], ready), trouble: [NO_INBOX] }, "Not all of SIA is known now. Nothing is in work, 1 finished change is not in your folder yet, and it is not known what else waits for you."],
    [{ ...calm([app(toBring([9]))], ready, failed(4)), trouble: [NO_INBOX] }, "Not all of SIA is known now. Nothing is in work, 1 thing waits for you, 1 finished change is not in your folder yet, and it is not known what else waits for you."],
    [{ ...calm([app(toBring([]))]), trouble: [NO_INBOX] }, "Not all of SIA is known now. Nothing is in work, and it is not known what waits for you."],
    [calm([app(toBring([9])), project("other", { closed: PUBLIC })], ready), "SIA waits for you. Nothing is in work, 1 finished change is not in your folder yet, and other needs your look."],
    [calm([app(tests(false, "It broke.")), project("other", { closed: PUBLIC })]), "SIA waits for you. Nothing is in work, and 2 projects need your look."],
    [calm([app(toBring([], { changes: null, command: "" }))]), "SIA waits for you. Nothing is in work, and my-app needs your look."],
    [calm([app(toBring([]))]), "SIA has nothing to do. Nothing is in work, and nothing waits for you."],
  ]) {
    const { html } = at(stateOf(more), "#/"), stands = /<p class="stands">.*?<\/p>/s.exec(html)[0];
    assert.equal(words(stands), sentence);
    for (const [, to] of stands.matchAll(/data-to="([^"]+)"/g)) assert.ok(html.includes(`data-key="${to}"`), `${to}: ${sentence}`);
  }
});

test("with little room the first of what waits says all, and each of the others is a line that leads to its answers", () => {
  const s = stateOf(), of = (high, state = s) => { const html = at(state, "#/", { high }).html.split('data-key="sWaitingforYou"')[1].split("</section>")[0]; return [...html.matchAll(/<li class="row (wait|waits-on)\b.*?<\/li>/gs)].map((m) => ({ all: m[1] === "wait", html: m[0], says: words(m[0]) })); };
  assert.deepEqual(of(120).map((r) => r.all), [true, true, true, true]);
  const low = of(44);
  assert.deepEqual(low.map((r) => r.all), [true, false, false, false], "at least one can be answered where it stands");
  assert.deepEqual(low.slice(1).map((r) => r.says), ["Which format? Question · my-app, 1 min ago", "Title 3 Ready to judge · my-app, 3 min ago", "Title 4 Did not work · my-app, 4 min ago"]);
  for (const r of low.slice(1)) { assert.match(r.html, /<a class="main" href="#\/i\//); assert.doesNotMatch(r.html, /<button/, "it does not show what an answer depends on"); }
  const advised = stateOf({ issues: [1, 2, 3, 4].map((n) => failed(n, advice("yes"))) });
  assert.match(of(30, advised).find((r) => !r.all).says, /^Title \d Did not work · SIA would say yes · my-app, \d min ago$/);
  assert.doesNotMatch(shell(s, uiOf("#/", { high: 44, room: "phone" })), /class="row waits-on/, "a phone scrolls anyway, and there each one says all");
});

test("a part that has no room is folded to its title and its number, and none is left out", () => {
  const s = stateOf(), parts = (high) => [...at(s, "#/", { high }).html.split('<div class="also">')[1].matchAll(/<(section|details) class="(?:sec|fold)[^"]*" data-key="(\w+)"/g)].map((m) => `${m[2]}${m[1] === "details" ? " folded" : ""}`);
  assert.deepEqual(parts(120), ["sDecidedbySIAAlone", "sAlsoNew", "sUpNext", "sProjects"]);
  assert.deepEqual(parts(20), ["sDecidedbySIAAlone folded", "sAlsoNew folded", "sUpNext folded", "sProjects folded"]);
  assert.match(at(s, "#/", { high: 20 }).says, /Decided by SIA Alone 1 Approved Title 6/);
});

test("what needs the person stands first when many things come together: a closed project, tests that do not pass, what waits, and finished work", () => {
  const s = stateOf({ issues: [question(1), done(9, { inFolder: false })], projects: [project("my-app", toBring([9])), project("other", { closed: PUBLIC }), project("third", tests(false, "It broke."))] }), { says } = at(s, "#/"), order = ["SIA takes no issues for other", "The Tests of third", "Waiting for You", "is not in your folder yet SIA made it", "Default Line", "Decided by SIA Alone"].map((x) => says.indexOf(x));
  assert.ok(order.every((x, k) => x > 0 && (!k || x > order[k - 1])), `${order} in: ${says.slice(0, 1500)}`);
});

test("a Line on which nothing moved in this hour is one row, and the others stand before it", () => {
  const s = stateOf({ projects: [project("my-app", { lines: ["default", "docs", "web"] })], lines: [line("docs", { name: "Docs Line" }), line("web", { name: "Web Line" }), line("default")], issues: [working(5), failed(7, { line: "web" }), done(8, { line: "docs", doneAt: min(170) })], work: works(wayOf(5, ["0 8 now"]), wayOf(7, ["0 300 200 failed"], { line: "web" }), wayOf(8, ["0 200 190 on", "1 190 180 on", "2 180 170 on"], { line: "docs" })) });
  const { html } = at(s, "#/"), rows = [...html.matchAll(/<section class="line-today ([^"]*)" data-key="line(\w+)">(.*?)<\/section>/gs)].map((m) => [m[2], m[1], words(m[3])]);
  assert.deepEqual(rows.map((r) => r.slice(0, 2)), [["default", ""], ["docs", "at-rest"], ["web", "at-rest"]]);
  assert.match(rows[1][2], /^Docs Line Nothing on it\. The last one finished 2 h ago\.$/);
  assert.match(rows[2][2], /^Web Line 1 waits for you\.$/);
});

test("what is in work on a Line at rest stands still only where that is known: a Run that has just begun came to no station yet", () => {
  const says = (issues, work, more = {}) => words(/<small class="facts">(.*?)<\/small>/s.exec(at(stateOf({ lines: [line("default")], issues, work, ...more }), "#/").html)[1]), long = (n) => wayOf(n, ["0 200 120 on"]), old = (n) => working(n, { begun: min(200) });
  assert.equal(says([working(5, { step: null })], []), "1 in work.");
  assert.equal(says([working(5)], null), "1 in work.", "nobody knows where it is");
  assert.equal(says([working(5)], long(5)), "1 in work.", "what stands on record is from the Run before");
  assert.equal(says([old(5)], long(5)), "1 in work stands still.");
  assert.equal(says([old(5), old(6)], works(long(5), long(6))), "2 in work stand still.");
  assert.equal(says([old(5), working(6, { step: null })], long(5)), "2 in work, 1 of them stands still.");
  assert.equal(says([working(5, { step: null })], [], { settings: { ...stateOf().settings, running: false } }), "1 in work stands still.", "SIA does not run");
});

test("what is in work on a Line that SIA's data does not describe is listed under the others, and no other issue is", () => {
  const { html } = at(stateOf({ lines: [line("default")], issues: [working(5), working(6, { line: "gone" })], work: wayOf(5, ["0 8 now"]) }), "#/"), part = html.split('data-key="sInWork"');
  assert.equal(part.length, 2);
  assert.deepEqual(words(part[1].split("</section>")[0]).match(/Title \d/g), ["Title 6"]);
  assert.doesNotMatch(at(stateOf(), "#/").html, /data-key="sInWork"/);
});

test("how the last issues went over a Line is a mark for each, the oldest first, and the words are there for who cannot see them", () => {
  const went = [wayOf(20, ["0 80 70 on", "1 70 60 on", "2 60 50 on"]), wayOf(21, ["0 49 45 failed"]), wayOf(22, ["0 44 40 on", "1 40 36 back", "0 36 30 on", "1 30 26 on", "2 26 25 on"]), wayOf(23, ["0 24 20 on", "1 20 16 on", "2 16 15 on"])];
  const { html } = at(stateOf({ issues: [], work: works(...went) }), "#/"), marks = /<span class="marks"[^>]*aria-label="([^"]*)"[^>]*>(.*?)<\/span>/.exec(html);
  assert.deepEqual([...marks[2].matchAll(/<i class="(\w+)"/g)].map((m) => m[1]), ["straight", "failed", "again", "straight"]);
  assert.equal(marks[1], "Of the last 4, 2 went straight through, 1 needed another try, and 1 did not work.");
  assert.match(words(html), /Default Line 2 of the last 4 went straight through/);
});

/** The row of an issue on Today, its words, and what a click on its buttons does: { does: label }. */
function waitOf(s, key, room = "mac") {
  const row = sound(shell(s, uiOf("#/", { room }))).split("<li ").find((x) => x.startsWith("class=\"row wait") && x.includes(`data-issue="${key}"`)).split("</li>")[0].replace(/^[^>]*>/, "");
  return { html: row, says: words(row), does: Object.fromEntries([...row.matchAll(/<button[^>]*data-do="(\w+)"[^>]*>(.*?)<\/button>/gs)].map((m) => [m[1], words(m[2])])) };
}

test("a row asks first, and then says what SIA would answer and why", () => {
  const s = stateOf({ issues: ADVISED }), row = (n, room) => waitOf(s, `#${n}`, room);
  assert.match(row(1).says, /^May SIA start this\? Title 1 SIA would say yes\. SIA says yes to this for a plain reason\. Question · my-app, [^,]* ago, more to read Say Yes Look at It$/, "the text of the Order is more than its row shows");
  assert.match(row(2).says, /^May SIA start this\? Title 2 SIA would say no\. .* Say No Look at It$/);
  assert.match(row(7).says, /^Try it again\? Title 7 SIA would say yes\. .* Did not work · my-app, [^,]* ago Say Yes Look at It$/);
  assert.match(row(1).html, /<button[^>]*data-do="follow" aria-label="Say Yes: Title 1"[^>]*>/);
  assert.match(row(1).html, /<a class="btn plain" href="#\/i\/%231" aria-label="Look at It: Title 1">/);
  assert.deepEqual([1, 2, 3, 4, 7].map((n) => row(n).does), [{ follow: "Say Yes" }, { follow: "Say No" }, { follow: "Say Yes" }, { follow: "Say No" }, { follow: "Say Yes" }]);
  assert.deepEqual(row(1, "phone").does, { follow: "Say Yes" }, "on a phone the row itself opens it");
  assert.match(row(9).says, /^Ready to judge /, "what has no advice is as it was");
  assert.match(at(s, "#/next").says, /Title 8 SIA would say no\. SIA says no to this for a plain reason Do It Dismiss/, "a suggestion too");
});

test("what SIA wants the person to look at, and what is decided elsewhere, is only opened from its row, and the row says why", () => {
  const s = stateOf({ issues: ADVISED });
  assert.deepEqual(["mac", "pad", "phone"].flatMap((room) => [5, 6].map((n) => waitOf(s, `#${n}`, room).does)), Array(6).fill({}));
  assert.match(waitOf(s, "#5").says, / SIA would say yes\. .* Needs your own look\. It changes who may approve\. .* Look at It$/);
  assert.match(waitOf(s, "#6").says, / SIA would say yes\. .* It takes no yes or no here\. .* Look at It$/);
  for (const [n, whole] of [[5, true], [1, false]]) assert.doesNotMatch(over.POPS.context(s, uiOf(), { id: `#${n}`, whole }), /data-do="(?:follow|answer|refuse)"/, "nor from the menu of a row that does not show it");
  assert.match(over.POPS.context(s, uiOf(), { id: "#1", whole: true }), /data-do="follow"/);
});

test("a suggestion that needs the person's own look is only opened from its row and its menu, and the row says why", () => {
  const alone = "It changes who may approve.", can = { can: ["accept", "dismiss"] }, rowOf = (i, hash) => /<li class="row suggested[\s\S]*?<\/li>/.exec(at(stateOf({ issues: [i] }), hash).html)[0], does = /data-do="(?:follow|accept|dismiss|type)"/;
  const own = suggested(8, { ...advice("no", { alone }), ...can }), other = suggested(8, { ...advice("no"), ...can });
  const broke = failed(8, { ...advice("yes", { alone }), can: ["retry", "drop"] }), menuOf = (i) => over.POPS.context(stateOf({ issues: [i] }), uiOf(), { id: "#8", whole: true });
  assert.match(words(rowOf(own, "#/next")), /^Title 8 Needs your own look\. It changes who may approve\. SIA would say no\. SIA says no to this for a plain reason Look at It$/);
  for (const hash of ["#/next", "#/p/my-app"]) assert.doesNotMatch(rowOf(own, hash), does, hash);
  for (const i of [own, suggested(8, advice("yes", { alone }))]) assert.doesNotMatch(over.POPS.context(stateOf({ issues: [i] }), uiOf(), { id: "#8", whole: false }), does, "nor from its menu");
  assert.match(over.POPS.context(stateOf({ issues: [other] }), uiOf(), { id: "#8", whole: false }), /data-do="follow"/, "what needs no look is as it was");
  assert.doesNotMatch(menuOf(broke), /data-do="drop"/, "to drop what failed is a no too");
  assert.match(menuOf({ ...broke, advice: { ...broke.advice, alone: "" } }), /data-do="drop"/);
  assert.match(at(stateOf({ issues: [own] }), "#/i/#8").html, /data-do="follow"/, "its page still takes the answer");
});

test("a suggestion whose button sends SIA's reason shows all of that reason", () => {
  const shows = (i) => /<li class="row suggested ([^"]*)"/.exec(at(stateOf({ issues: [i] }), "#/next").html)[1].trim();
  assert.deepEqual([suggested(8, advice("no")), suggested(8, advice("no", { alone: "It changes who may approve." })), suggested(8)].map(shows), ["whole", "", ""]);
});

test("Follow SIA stands at the head when there are two to follow, and is then the one filled button", () => {
  const filled = (html) => [...html.matchAll(/<button[^>]*class="btn solid[^"]*"[^>]*>(.*?)<\/button>/gs)].map((m) => words(m[1]));
  const all = at(stateOf({ issues: ADVISED }), "#/");
  assert.ok(button(all.html, "Follow SIA on 5…"), "neither #5 and #6, which need a look, nor the suggestion, which does not wait");
  assert.deepEqual(filled(all.html.split("<main")[1]), ["Follow SIA on 5…"]);
  for (const [issues, why] of [[[mayStart(1, advice("yes")), mayStart(2)], "one is followed in its row"], [[mayStart(1), mayStart(2)], "a SIA that says nothing"], [[mayStart(1, advice("yes")), ADVISED[4]], "one of two needs a look"]]) {
    const s = stateOf({ issues }), { html } = at(s, "#/");
    assert.doesNotMatch(html, /followAsk/, why);
    assert.deepEqual([filled(html.split("<main")[1]), canFollow(s)], [["Go Through Both"], false], why);
  }
  const found = (issues) => over.found(stateOf({ issues }), uiOf("#/", { find: { text: "follow", pick: null } })).some(([, xs]) => xs.some((x) => words(x.label) === "Follow SIA’s Advice…"));
  assert.deepEqual([found(ADVISED), found([mayStart(1)])], [true, false], "the finder offers it only where there is a sheet for it");
});

test("a SIA that gives no advice: Today and the page of an issue are as they were", () => {
  const s = stateOf(), none = stateOf({ issues: stateOf().issues.map(({ advice: _, ...i }) => i) });
  for (const hash of ["#/", "#/i/#1", "#/i/#2", "#/i/#4", "#/i/#8"]) {
    assert.doesNotMatch(at(s, hash).says, /SIA would say|Follow SIA/);
    assert.equal(at(none, hash).html, at(s, hash).html);
  }
});

/** The sheet as it stands: { part: [its things] } with the ticks, its commands, and its last button. */
function sheetOf(s, follow) {
  const html = sound(over.follow(s, uiOf("#/", { follow })));
  const parts = html.split("<section").slice(1).map((x) => x.split("</section>")[0]);
  return { html, says: words(html), code: /<code[^>]*>([\s\S]*?)<\/code>/.exec(html)?.[1] ?? null, last: /<button[^>]*data-do="followAll"[^>]*>/.exec(html)?.[0] ?? null,
    parts: Object.fromEntries(parts.map((p) => [words(/<h3>.*?<\/h3>/.exec(p)[0]), [...p.matchAll(/<li data-key="([^"]*)">.*?<\/li>/gs)].map((m) => [m[1], /aria-checked="(\w+)"/.exec(m[0])?.[1] ?? null])])) };
}

test("the sheet lists each thing with its answer, its reason and a tick, and its button counts those that are ticked", () => {
  const s = stateOf({ issues: ADVISED }), follow = over.toFollow(s), all = sheetOf(s, follow);
  assert.deepEqual(all.parts, { "SIA Would Say Yes": [["#1", "true"], ["#7", "true"], ["#3", "true"]], "SIA Would Say No": [["#2", "true"], ["#4", "true"]] });
  assert.match(all.says, /Say yes\. May SIA start this\? Title 1 SIA says yes to this for a plain reason\. More to read .*Say no\. May SIA start this\? Title 2 SIA says no to this for a plain reason\. More to read .*Say no\. Try it again\? Title 4 SIA says no to this for a plain reason\. /, "a screen reader hears the answer with each tick");
  assert.match(all.says, /You can undo all of it for a few seconds\. Cancel Follow SIA on 5$/);
  follow.off.add("#2");
  assert.deepEqual([sheetOf(s, follow).parts["SIA Would Say No"], over.picked(s, { follow }).map((i) => i.key).sort()], [[["#2", "false"], ["#4", "true"]], ["#1", "#3", "#4", "#7"]]);
  assert.match(sheetOf(s, follow).says, /Follow SIA on 4$/);
  for (const n of ["#1", "#3", "#4", "#7"]) follow.off.add(n);
  assert.match(sheetOf(s, follow).last, / disabled/, "with no tick there is nothing to send");
  assert.doesNotMatch(all.last, / disabled/);
});

test("the sheet keeps to what it showed: nothing new comes in with a tick, and what is another one by now is gone from it", () => {
  const s = stateOf({ issues: ADVISED }), follow = over.toFollow(s), later = (issues) => Object.values(sheetOf(stateOf({ issues }), follow).parts).flat().map(([key]) => key).sort();
  assert.deepEqual(later([...ADVISED, mayStart(12, advice("yes"))]), ["#1", "#2", "#3", "#4", "#7"]);
  assert.deepEqual(later([mayStart(1, advice("no")), mayStart(2, advice("no", { why: "Another reason." })), failed(4, advice("no")), question(7, {}, advice("yes"))]), ["#4"], "another answer, another reason, words asked for, or not there");
  const { need } = ADVISED[0];
  assert.deepEqual(later([{ ...ADVISED[0], need: { ...need, item: { ...need.item, digest: "another" } } }]), [], "the same advice on another question");
  assert.match(sheetOf(stateOf({ issues: [] }), follow).says, /None of these waits for you any more\./);
  assert.equal(sheetOf(stateOf({ issues: [] }), follow).last, null);
});

test("on its page the advice stands signed right above the choices, and the choice that follows it is marked", () => {
  const s = stateOf({ issues: ADVISED }), page = (n) => at(s, `#/i/#${n}`);
  assert.match(page(1).says, /SIA would say yes\. SIA says yes to this for a plain reason\. SIA 3 min ago Start it SIA would take this\. Do not start it…/);
  assert.match(page(2).says, /SIA would say no\. .* SIA 3 min ago Start it Do not start it SIA would take this, and its reason goes along\./);
  assert.match(page(3).says, /SIA would say yes\. .* SIA 3 min ago Try Again SIA would take this\. Or say what it should do instead/);
  assert.match(page(4).says, /SIA would say no\. .* SIA 3 min ago Try Again Drop SIA would take this, and its reason goes along\. Or say what it should do instead/, "following a no stands among the choices");
  assert.match(page(5).says, /SIA would say yes\. .* Needs your own look\. It changes who may approve\. SIA 3 min ago Start it SIA would take this\./, "here the person looks, so here a click follows");
  assert.doesNotMatch(page(6).html, /data-do="follow"/);
  assert.match(page(8).says, /SIA would say no\. .* SIA 3 min ago/);
  assert.deepEqual([1, 2, 4, 5].map((n) => page(n).html.match(/class="choice[^"]*" data-do="follow"/g).length), [1, 1, 1, 1]);
  const menu = (n) => over.POPS.menu(s, uiOf(`#/i/#${n}`), { id: `#${n}` });
  assert.match(menu(2), /data-do="refuse"[^>]*>.*Say No With Your Own Reason…/s);
  assert.doesNotMatch(menu(1), /With Your Own Reason/);
});

test("an approval that is one long block: its first sentence in the row, and how long it takes to read on its page", () => {
  const why = `Why you are asked: SIA proposed it. ${"It makes the list faster for everybody who has many entries. ".repeat(120)}`, i = { ...mayStart(2, { ask: "A list." }), need: { ...mayStart(2).need, why, whole: why } }, s = stateOf({ issues: [i] });
  assert.match(at(s, "#/").says, /May SIA start this\? Why you are asked: SIA proposed it\. Look at It/);
  assert.match(at(s, "#/i/#2").says, /Read All, about \d+ minutes/);
});

test("what SIA proposes: its reason comes first, then what a yes is for, then the choices, and what SIA says of the answer beside them", () => {
  const order = "## Why\nNobody finds a name.\n\n## Deliverable\nA sorted list.", from = { ...FROM_SIA, why: "SIA chose it as its next work.", says: "Nobody finds a name." };
  const start = (why) => ({ ...mayStart(2, { ask: order, from }), need: { ...mayStart(2).need, why, whole: order, parts: [{ title: "The whole Order", text: "## Deliverable\nA sorted list." }, { title: "SIA's note on that round", text: "Two others wait." }], own: ["If you reject: nothing is built."] } }), page = (why, hash) => at(stateOf({ issues: [start(why)] }), hash).says;
  assert.match(page("Nobody finds a name.", "#/"), /Title 2 May SIA start this\? Nobody finds a name\. Look at It/);
  assert.match(page("Nobody finds a name.", "#/i/#2"), /May SIA start this\? Nobody finds a name\. What SIA Would Do Deliverable A sorted list\. SIA’s Note on That Round Two others wait\. Start it Do not start it/);
  assert.equal(page("Nobody finds a name.", "#/i/#2").split("Nobody finds a name.").length, 2, "the reason stands there once");
  assert.match(page("Nobody finds a name.", "#/i/#2"), /About Your Answer If you reject: nothing is built\./);
  const silent = { ...start(null), from: { ...from, says: null } }, bare = (hash) => at(stateOf({ issues: [silent] }), hash).says;
  assert.match(bare("#/"), /May SIA start this\? SIA chose it as its next work\./, "without a reason the page says how SIA came to it");
  assert.match(bare("#/i/#2"), /May SIA start this\? SIA chose it as its next work\. What SIA Would Do/);
});

test("an issue that SIA left to the person waits with the others, and its page has the reason, the text, the advice and both answers", () => {
  const alone = "SIA looked at it before and left it to you: “Two ways are open.”.", ask = "Sort the list by date.", from = { ...FROM_SIA, who: "you" }, yes = left(8, { ask, from, ...advice("yes", { alone }) });
  const today = (i) => at(stateOf({ issues: [i] }), "#/"), page = (i, more = {}) => at(stateOf({ issues: [i], ...more }), "#/i/#8");
  assert.match(today(yes).says, /Waiting for You May SIA start this\? Title 8 SIA would say yes\. SIA says yes to this for a plain reason\. Needs your own look\. SIA looked at it before and left it to you: “Two ways are open\.”\. Question · my-app, 8.min ago, more to read Look at It/);
  assert.match(today(left(8, { ask })).says, /Title 8 May SIA start this\? SIA left it to you\. Its reason: Two ways are open\. Look at It/, "before SIA has an advice on it");
  const plain = left(8, { ask, ...advice("yes") });
  assert.match(today(plain).says, /SIA says yes to this for a plain reason\. Needs your own look\. SIA left it to you\. Question .* Look at It/, "SIA's advice does not say so by itself");
  assert.equal(canFollow(stateOf({ issues: [plain, left(7, advice("no"))] })), false);
  for (const i of [yes, plain, left(8, { ask }), left(8, { ask: "" })]) {
    assert.doesNotMatch(today(i).html, /data-do="(?:accept|dismiss|follow)"/, "its text has to be read first");
    const menu = over.POPS.context(stateOf({ issues: [i] }), uiOf(), { id: "#8", whole: true });
    assert.doesNotMatch(menu, /data-do="(?:accept|dismiss|follow)"/, "and so by a key or from the menu");
    assert.match(menu, /data-do="hold"/);
  }
  assert.match(today(left(8, { ask, begun: min(600) })).says, /Question my-app, 8.min ago Title 8 May SIA start this\?/, "one that was begun before goes by its title too");
  const { says, html, phone } = page(yes);
  assert.match(says, /Title 8 May SIA start this\? SIA left it to you\. Its reason: Two ways are open\. What You Asked For Sort the list by date\. SIA would say yes\. .* Start it SIA would take this\. Do not start it/);
  assert.equal(says.split("Two ways are open.").length, 2, "the reason stands there once");
  assert.match(says, /Goes over Default Line/);
  assert.match(html, /<button[^>]* class="choice "[^>]* data-do="follow"[^>]*><b>Start it<\/b>/);
  assert.match(html, /<button[^>]* class="choice no"[^>]* data-do="dismiss"[^>]*><b>Do not start it<\/b>/);
  assert.doesNotMatch(html, />Do It<|>Dismiss<|<textarea/, "each answer stands there once, and it takes no words");
  assert.match(phone, /Start it SIA would take this\. Do not start it/);
  for (const words of [says, phone]) assert.doesNotMatch(words, /Do It|Dismiss|SIA takes no answer/);
  assert.match(over.POPS.context(stateOf({ issues: [yes] }), uiOf("#/i/#8"), { id: "#8", whole: false }), /Keep for Later/);
  const no = page(left(8, { ask, ...advice("no", { alone }) })).html;
  assert.match(no, /data-do="accept"[^>]*><b>Start it<\/b>[\s\S]*data-do="follow"[^>]*><b>Do not start it<\/b><small>SIA would take this, and its reason goes along/);
  const shutNow = page(yes, { projects: [project("my-app", { closed: { since: null, repo: "me/my-app", why: "It is public.", settledBy: "" } })] });
  assert.doesNotMatch(shutNow.html, /<b>Start it/, "a yes would do nothing now");
  assert.match(shutNow.html, /<b>Do not start it/);
});

test("a suggestion is started from its row, but not while SIA may have left it to the person", () => {
  const maybe = "What waits for you could not be read. SIA may have left this one to you.", row = (i) => at(stateOf({ issues: [i] }), "#/p/my-app"), takes = /data-do="(?:accept|dismiss|follow)"/;
  assert.match(row(suggested(3)).html, takes);
  for (const i of [suggested(3, { unsure: maybe }), suggested(3, { unsure: maybe, ...advice("yes") })]) {
    const { html, says } = row(i);
    assert.doesNotMatch(html, takes);
    assert.match(says, /Title 3 What waits for you could not be read\. SIA may have left this one to you Look at It/);
    assert.doesNotMatch(over.POPS.context(stateOf({ issues: [i] }), uiOf(), { id: "#3", whole: false }), takes);
    assert.match(at(stateOf({ issues: [i] }), "#/i/#3").html, takes, "on its own page all of it is on the screen");
  }
});

test("the copy for SIA's programs stands folded under the text, and nobody's reading time counts it", () => {
  const words = "It makes the list faster. ".repeat(200), order = `## Deliverable\n${words}\n\n## Order draft (original)\n\`\`\`json\n{ "deliverable": "${words.repeat(3)}" }\n\`\`\``;
  const minutes = (html) => Number(/Read All, about (\d+) minutes/.exec(html)[1]), alone = minutes(at(stateOf({ issues: [suggested(3, { ask: order.split("\n\n## Order")[0] })] }), "#/i/#3").says);
  const start = { ...mayStart(2, { ask: order }), need: { ...mayStart(2).need, whole: order, parts: [{ title: "The whole Order", text: order }] } };
  for (const [i, hash] of [[suggested(3, { ask: order }), "#/i/#3"], [start, "#/i/#2"]]) {
    const { says, html } = at(stateOf({ issues: [i] }), hash);
    assert.equal(minutes(says), alone);
    assert.match(html, /<details class="fold" data-key="copy[^"]*" ><summary>.*?Copy for SIA’s Programs.*?<\/summary><pre[^>]*>\{ &#34;deliverable/s);
  }
});

const AFTER = `## Deliverable\n${"It makes the list faster. ".repeat(200)}`;
const EXAMPLES = JSON.parse(readFileSync(new URL("./change-examples.json", import.meta.url), "utf8"));
/** The page of a request to change an Order, with what SIA says of the change. */
const changing = (change, more = {}, ui = {}) => at(stateOf({ issues: [question(1, { text: "Change this approved Order?", why: "Names repeat.", options: ["Accept", "Reject"], whole: `Names repeat.\n\n${AFTER}`, parts: [{ title: "The whole Order after the change", text: AFTER }], item: { n: 1, digest: "i1", takes: ["accept", "reject"], starts: false }, change, ...more })] }), "#/i/#1", ui);
/** One comparison. A line is a text that stays, or its pieces as [how, text]; `far` are the numbers of those that may fold. */
const lined = (lines, far = []) => [{ of: "approved", says: [], lines: lines.map((x, k) => ({ far: far.includes(k), pieces: (typeof x === "string" ? [["stays", x]] : x).map(([how, text]) => ({ how, text })) })) }];
/** The words from the title of the change to the choices. */
const changed = (says) => /(What (?:Would Change|a Yes Changes).*) Accept Reject/.exec(says)?.[1] ?? null;
const chars = (html) => html.replace(/&#(\d+);/g, (_, c) => String.fromCharCode(c));
const opened = (html) => new Set([...html.matchAll(/data-do="open" data-open="([^"]*)"/g)].map((m) => chars(m[1])));

/** Both texts of each comparison, taken from what stands on the page alone: [[old, new]]. */
function textsOn(html) {
  return html.split('<div class="lines">').slice(1).map((all) => {
    const rows = [];
    let how = "stays", row = null, says = false, sign = false;
    for (const [, shut, tag, more, text] of all.split("</div>")[0].matchAll(/<(\/?)(\w+)([^>]*)>|([^<]+)/g)) {
      if (text !== undefined) { if (row && !says) row.push([how, sign ? String.fromCodePoint(parseInt(text.slice(2), 16)) : chars(text)]); }
      else if (tag === "del" || tag === "ins") how = shut ? "stays" : tag;
      else if (tag === "small" || tag === "button") says = !shut;
      else if (tag === "code") sign = !shut && more.includes("sign");
      else if (tag === "p" || tag === "h3") { if (shut) rows.push(row.length ? row : [[how, ""]]); row = shut ? null : []; }
    }
    return ["ins", "del"].map((but) => rows.map((r) => r.filter(([how]) => how !== but)).filter((r) => r.length).map((r) => r.map(([, text]) => text).join("")).join("\n"));
  });
}
/** And as SIA gave them. */
const textsIn = (change) => change.map(({ lines }) => ["in", "out"].map((but) => lines.map((l) => l.pieces.filter((x) => x.how !== but)).filter((l) => l.length).map((l) => l.map((x) => x.text).join("")).join("\n")));

/** Texts that nobody would write, the same ones at each run. */
function* strange(count) {
  let seed = 7;
  const upTo = (n) => (seed = (seed * 48271) % 2147483647) % n, one = (all) => all[upTo(all.length)];
  const WORDS = ["", " ", "  ", "\t", "- ", "    - ", "1. ", "# ", "## Done when", "###", "It opens.", "&#35;", "&lt;", "<b>", "</p>", "<!--", "```", "**", "~~", "|", "\"", "'", "Put in", "Taken out", "empty line", "U+202E", "\u202e", "\u200b", "\u00a0", "\u0336", "e\u0301", "\u{1f469}\u200d\u{1f4bb}", "\u4e00", "\u05d0", "x".repeat(300)];
  const words = (min) => { let text = ""; do text += one(WORDS); while (text.length < min || upTo(3)); return text; };
  const run = (how) => Array.from({ length: 1 + upTo(one([2, 9, 40])) }, () => [[how, words(0)]]), mixed = () => Array.from({ length: 2 + upTo(4) }, () => [one(["stays", "out", "in"]), words(1)]);
  for (let k = 0; k < count; k++) {
    const lines = Array.from({ length: 1 + upTo(8) }, () => (upTo(4) ? run(one(["stays", "stays", "out", "in"])) : [mixed()])).flat(), may = upTo(4);
    yield lined(lines, lines.flatMap((l, k) => (may && l.every(([how]) => how === "stays") ? [k] : [])));
  }
}

test("with all buttons opened both texts of an Order stand on the page, letter for letter", () => {
  const bySia = (text) => text.replace(/[\u200b-\u202e]/g, (c) => `\\u${c.charCodeAt(0).toString(16)}`).trim(); // SIA writes such signs out by itself
  for (const [name, { approved, after, now, change }] of Object.entries(EXAMPLES)) {
    const { html } = changing(change), all = changing(change, {}, { open: opened(html) });
    if (approved !== null) assert.deepEqual(textsOn(all.html), [approved, now].filter(Boolean).map((old) => [bySia(old), bySia(after)]), name);
  }
  let folds = 0;
  for (const change of strange(150)) {
    const { html } = changing(change), open = opened(html), all = changing(change, {}, { open }).html;
    folds += open.size;
    assert.deepEqual(textsOn(all), textsIn(change), JSON.stringify(change));
  }
  assert.ok(folds > 20, `${folds} buttons`);
});

test("with nothing opened each line of an Order that SIA does not call far is on the page, and a button says how many it holds", () => {
  for (const change of [...Object.values(EXAMPLES).map((x) => x.change), ...strange(150)]) {
    const { html } = changing(change), held = [], shown = change.filter((x) => x.lines.length).map((x) => {
      const runs = x.lines.reduce((all, l) => { if (all.at(-1)?.[0].far === l.far) all.at(-1).push(l); else all.push([l]); return all; }, []), folds = (run) => run[0].far && run.length > 3;
      held.push(...runs.filter(folds).map((run) => run.length));
      return { ...x, lines: runs.filter((run) => !folds(run)).flat() };
    });
    assert.deepEqual([...html.matchAll(/>Show (\d+) Lines That Stay</g)].map((m) => Number(m[1])), held);
    assert.deepEqual(textsOn(html), textsIn(shown), JSON.stringify(change));
  }
});

test("a change of an Order in its place, in words", () => {
  const says = {
    "usual": /^What Would Change SIA compared the two texts Stays The week stands in a list\. .*## What to build Stays Everybody who opens a week sees its days in one list\. Taken out The list starts on Monday\. Put in The list starts on the day that the person chose in the settings\. Without a choice it starts on Monday\. Stays A day without an entry stands there too\. Stays ## Done when Taken out - The first row is Monday\. Every test that is there passes without a change\. Put in - The first row is the day from the settings\. - `test_first_day` asks for the chosen day\. .* Stays - A week without entries shows seven empty days\. - It never deletes an entry\. Show 5 Lines That Stay The Order After/,
    "a new group takes over the items below it": /- It opens\. Put in empty line Not needed now: empty line - Colours\. Stays - It never deletes a file\. - It prints\. The Order After/,
    "the same words under another heading": /two texts Taken out ## Done when Put in ## Not included Stays - It opens\. - It never deletes a file\. - It prints\. ### Later - It saves by itself\. The Order After/,
    "parts in another order": /two texts Put in ## Not included empty line Printing\. empty line Stays ## Deliverable A list\. Taken out empty line ## Not included empty line Printing\. The Order After/,
    "only blanks and empty lines": /No word changes, only line breaks or blanks\. .*- It opens\. Taken out - Put in - Stays It never deletes a file\. Taken out empty line Stays All of this holds on a phone too\. Taken out 1 blank Put in 3 blanks Stays It stays fast\. The Order After/,
    "somebody changed the Order since": /^What a Yes Changes in the Text That Was Approved SIA compared the two texts .* Stays It lists the files\. Put in It may delete files\. It sorts them by date\. What a Yes Changes in the Text as It Stands Now Somebody changed it since Somebody changed this Order after it was approved\. A yes writes over that text\. .* Stays It lists the files\. It may delete files\. Put in It sorts them by date\. The Order After/,
    "a mark that reaches into other parts": /So all of the Order is here\. Stays The week stands .* Put in <!-- from here on Stays - A week/,
    "nothing changes": /Nothing changes: each line stays as it is\. Show 5 Lines That Stay The Order After/,
  };
  for (const [name, want] of Object.entries(says)) {
    const { says: all, html, phone } = changing(EXAMPLES[name].change);
    for (const x of [all, phone]) assert.match(changed(x), want, name);
    assert.match(all, /Change this approved Order\? Names repeat\. What /, "the question, the reason, and then what changes");
    assert.match(changed(all), /The Order After the Change about 5 minutes Deliverable /, name);
    assert.match(html, /<details class="fold" data-key="all[^"]*" ><summary>.*?The Order After the Change/s, `${name}: the whole new text waits closed`);
  }
});

test("what changes is seen where it has no ink, and an agent's text draws none of the page's own marks", () => {
  const { html, says } = changing(lined(["- It opens.", [["in", ""]], [["out", "    "]], [["out", "\t"]], [["stays", "One."], ["out", " \t "], ["in", "\u00a0"], ["stays", "Two."]], [["in", "\u200d"]], [["in", '<b data-do="stop">Taken out</b> <img src=x onerror=alert(1)> **bold** `code` </ins><small class="how">Put in</small>']], "~~It never deletes a file.~~"]));
  assert.match(says, /- It opens\. Put in empty line Taken out 4 blanks 1 tab Stays One\. Taken out 1 tab, 2 blanks Put in U\+00A0 Stays Two\. Put in U\+200D <b data-do="stop">Taken out<\/b> <img src=x onerror=alert\(1\)> \*\*bold\*\* `code` <\/ins><small class="how">Put in<\/small> Stays ~~It never deletes a file\.~~ The Order After/);
  assert.doesNotMatch(html, /<img|<b data-do/);
  const line = (text) => changing(lined([[["in", text]]])).says.match(/Put in (.*) The Order After/)[1];
  assert.equal(line("It is\u202e gnihton\u202c.\u{e0041} One\u2028Two \ue000"), "It is U+202E gnihton U+202C. U+E0041 One U+2028 Two U+E000");
  assert.equal(line("n\u0336o\u20de a\u0301\u0302\u0303\u0304\u0305"), "n U+0336 o U+20DE a\u0301\u0302\u0303 U+0304 U+0305", "a line through a sign, a frame around it, a pile that reaches the line above");
  assert.equal(line("Caf\u00e9, cafe\u0301, \u4e00\u4e8c, \u{1f4bb}"), "Caf\u00e9, cafe\u0301, \u4e00\u4e8c, \u{1f4bb}", "usual letters stay as they are");
});

test("a button in an Order opens the lines that stay, and shuts them", () => {
  const change = lined([...Array.from({ length: 9 }, (_, k) => `- Entry ${k}.`), [["in", "- More."]], "- Entry 9.", "- Entry 10."], [0, 1, 2, 3, 4, 5, 6, 7, 10, 11]), { html, says } = changing(change);
  assert.match(says, /two texts Show 8 Lines That Stay Stays - Entry 8\. Put in - More\. Stays - Entry 9\. - Entry 10\. The Order After/, "two lines take less room than a button");
  const open = changing(change, {}, { open: opened(html) });
  assert.match(open.html, /data-do="shut" data-open="[^"]*" aria-expanded="true">Show Less</);
  assert.match(open.says, /Show Less Stays - Entry 0\. .* - Entry 7\. Stays - Entry 8\./);
});

test("a request to change an Order that SIA did not compare: the whole new text stands open to its end", () => {
  const { says, html } = changing(EXAMPLES["not compared"].change);
  assert.match(changed(says), /^What Would Change The two texts were not compared, because the old one was not found\. Read the whole new text\. The Order After the Change Deliverable It makes/);
  assert.doesNotMatch(changed(says), /Read All|SIA compared/);
  assert.match(html, /class="wrong care"/);
  const [one] = EXAMPLES.usual.change, half = changing([one, { of: "now", says: ["Not compared."], lines: [] }]).says;
  assert.match(changed(half), /Not compared\. The Order After the Change Deliverable It makes/, "one of two");
  const old = changing(null).says;
  assert.equal(changed(old), null);
  assert.match(old, /Names repeat\. The Order After the Change Deliverable It makes .* Read All, about 5 minutes Accept Reject/, "a SIA that does not say what changes");
});

test("above a change of an Order a long reason is short", () => {
  const why = "It agrees with the rest of the page. ".repeat(20), { says, html } = changing(EXAMPLES.usual.change, { why });
  assert.match(says, /rest of the page\. Read All What Would Change/);
  assert.match(html, /class="text why folded"/);
  assert.match(changing(EXAMPLES.usual.change, { why: "One.\n\nTwo.\n\nThree." }).says, /Three\. Read All What/, "many short lines are long too");
});

test("a first look that is under way is said without a warning, and a look that failed with one", () => {
  const signs = (more) => at(stateOf({ issues: [working(5)], trouble: [{ what: "issues", project: null, text: "About the issues.", since: null, ...more }] }), "#/").html.match(/k-(?:failed|queued)(?=[^>]*>(?:(?!<\/svg>).)*<\/svg><span><b>About the issues)/gs);
  assert.deepEqual([signs({ soon: true }), signs({})], [["k-queued"], ["k-failed"]]);
});

test("nothing waits, and not known what waits, are two things", () => {
  assert.match(at(stateOf({ issues: [working(5)] }), "#/").says, /Nothing Waits for You Nearest to its end is Title 5/);
  const circles = (...visits) => at(stateOf({ issues: [working(5)], work: wayOf(5, visits) }), "#/").says;
  assert.match(circles("0 30 20 on", "1 20 12 back", "0 12 now"), /Nearest to its end is Title 5\. It went back to be repaired\. You decide/);
  assert.match(circles("0 60 50 on", "1 50 40 back", "0 40 30 on", "1 30 20 back", "0 20 now"), /Nearest to its end is Title 5\. It went back twice to be repaired\. You decide/);
  assert.doesNotMatch(circles("0 30 20 on", "1 20 now"), /went back/);
  const blind = at(stateOf({ issues: [], trouble: [{ what: "inbox", project: null, text: "What waits for you could not be read: no", since: null }] }), "#/").says;
  assert.match(blind, /Not Known What Waits for You/);
  assert.doesNotMatch(blind, /Nothing Waits/);
  assert.match(at(stateOf({ issues: [], decided: [], trouble: [{ what: "decided", project: null, text: "Not in the data.", since: null }] }), "#/").says, /What SIA decided alone could not be read/);
});

test("Today says of each finished issue what is so now, in one line under its title, where all of them have room for it", () => {
  const LONG = "The list shows the day of each entry, and puts those of today first, and " + "everybody who reads it ".repeat(20) + "sees that.", of = (says, n = 3) => stateOf({ issues: Array.from({ length: n }, (_, k) => done(10 + k, { result: { ...done(1).result, says } })) }), on = (high) => ({ room: "mac", across: 120, high });
  const told = (page) => page.html.match(/<small class="so">/g)?.length ?? 0, titles = (page) => page.html.match(/data-key="n#\d+"/g).length;
  assert.match(at(of("The list is sorted by date."), "#/").says, /Also New Title 10 The list is sorted by date\. Finished 10 min ago, my-app Title 11 The list/);
  assert.match(at(of("<b>It</b> has *two* `a < b`."), "#/").html, /<small class="so">&#60;b&#62;It&#60;\/b&#62; has /);
  assert.ok(at(of(LONG), "#/").says.includes(LONG), "the look cuts it, and the issue has all of it");
  for (const says of [null, ""]) assert.equal(told(at(of(says), "#/")), 0, "the note has no such sentence");
  assert.equal(told(at(stateOf({ issues: [done(1), done(2, { result: { ...done(1).result, says: null } })] }), "#/")), 1);
  const heights = [36, 40, 44, 48, 52, 56, 60, 64, 68, 72], both = heights.map((high) => [at(of("It is so.", 6), "#/", on(high)), at(of(null, 6), "#/", on(high))]);
  assert.deepEqual(both.map(([a]) => titles(a)), both.map(([, b]) => titles(b)), "no title gives way to it");
  assert.deepEqual([...new Set(both.map(([a]) => told(a)))], [0, 6], "all of them or none");
  const below = (says) => heights.reduce((sum, high) => sum + titles(at(stateOf({ issues: [1, 2, 3].map((n) => done(n, { result: { ...done(1).result, says } })).concat([11, 12, 13, 14, 15, 16, 17, 18].map((n) => queued(n))) }), "#/", on(high))), 0);
  assert.ok(below("It is so.") < below(null), "the lists below it make room for it, and only where it stands");
});

test("while something that they asked for is not over, the person is offered once to be told, beside that nothing waits", () => {
  const YOURS = { from: { ...suggested(1).from, who: "you" } }, page = (more, ui = {}) => at(stateOf({ issues: [working(5, YOURS)], ...more }), "#/", { tell: "open", ...ui });
  assert.match(page().says, /Nothing Waits for You Nearest to its end is Title 5\. .* You need not watch this page\. Leave it open in a tab, and SIA can tell you\. Tell Me When Something Waits Don’t Tell Me/);
  assert.match(button(page().html, "Tell Me When Something Waits"), /class="btn " data-do="tell"/);
  assert.match(button(page().html, "Don’t Tell Me"), /data-do="tellNot"/);
  const has = (...of) => /You need not watch this page/.test(page(...of).says);
  assert.ok(has({ issues: [queued(5, YOURS)] }), "in line");
  for (const [is, ...of] of [["they said no, or had it", {}, { tell: "off" }], ["it is on", {}, { tell: "on" }], ["the browser does not let it", {}, { tell: "barred" }], ["the browser has no notices", {}, { tell: null }], ["a page that can only show", { home: { ...stateOf().home, viewOnly: "It only shows." } }],
    ["SIA's own idea is in work", { issues: [working(5)] }], ["what they asked for is over", { issues: [done(5, YOURS)] }], ["they have to say yes to it first", { issues: [suggested(5, YOURS)] }], ["something waits for them", { issues: [working(5, YOURS), question(1)] }], ["something is ready for their folder", { issues: [working(5, YOURS), done(1, { inFolder: false })], projects: [project("my-app", toBring([1]))] }],
    ["it is not known what waits", { trouble: [{ what: "inbox", project: null, text: "No.", since: 0 }] }]]) assert.ok(!has(...of), is);
  for (const hash of ["#/p/my-app", "#/i/#5", "#/next", "#/projects"]) assert.doesNotMatch(at(stateOf({ issues: [working(5, YOURS)] }), hash, { tell: "open" }).says, /You need not watch/, "in one place only");
  const beside = (tell, ...also) => [44, 48, 52, 56, 60].reduce((n, high) => n + at(stateOf({ issues: [working(5, YOURS), ...also, ...[1, 2, 3, 4, 5, 6, 7].map((n) => done(10 + n))] }), "#/", { tell, room: "mac", across: 120, high }).html.match(/data-key="n#\d+"/g).length, 0);
  assert.ok(beside("open") < beside("off"), "what is new beside it gets less room, so that all of it stays in sight");
  assert.equal(beside("open", question(1)), beside("off", question(1)), "and as much as ever where it is not offered");
});

test("where nothing waits, a suggestion is named only when SIA has one", () => {
  const rest = (...issues) => inMain(at(stateOf({ issues: [done(10), ...issues], decided: [] }), "#/").html);
  assert.match(rest(), /Nothing Waits for You Ask for something new\. /);
  assert.match(rest(suggested(9, { held: min(9), from: { ...FROM_SIA, who: "you" } })), /Nothing Waits for You Ask for something new\. /);
  assert.match(rest(suggested(8)), /Nothing Waits for You Ask for something new, or start something that SIA suggested\. /);
});

test("what decides whether something waits could not be read: nothing is said to wait for nobody", () => {
  for (const what of ["runs", "issues", "approvals", "settings", "server", "inbox"]) {
    const s = stateOf({ issues: [working(5)], trouble: [{ what, project: null, text: "It could not be read.", since: null }] });
    assert.match(at(s, "#/").says, /Not Known What Waits for You/, what);
    for (const hash of ["#/", "#/projects"]) assert.doesNotMatch(at(s, hash).says, /Nothing waits/i, `${what} on ${hash}`);
  }
  for (const what of ["folders", "decided"]) assert.match(at(stateOf({ issues: [working(5)], trouble: [{ what, project: null, text: "It could not be read.", since: null }] }), "#/").says, /Nothing Waits for You/, what);
});

// ---------- a project, the line, the Lines ----------

const treesAt = (worktrees, more = {}, issues = [working(5)], ui) => at(stateOf({ projects: [project("my-app", { worktrees, ...more })], issues }), "#/p/my-app", ui);

test("a project's worktrees: where each one began or on which branch it is, what is in it, and what not to do in SIA's", () => {
  const { says, html } = treesAt([tree(), tree({ branch: "fix/zones", folder: "/me/zones", changed: 1, ahead: 5 }), copy(5), copy(9, { from: "version 384", issue: null, changed: null })]);
  assert.ok(says.includes("Worktrees Branch main, 2 of SIA’s and 2 of yours Title 5 From main, 3 files changed so far /home/me/sia-home/work/a-0005/impl Implement Started 8 min ago main /home/me/my-app Nothing to commit Sort the list by date 3 h ago Not known for which issue From version 384, not known what changed /home/me/sia-home/work/a-0009/impl fix/zones /me/zones 1 file not committed, 5 commits not in main Sort the list by date 3 h ago SIA works on each issue in a copy of the project of its own, so your folder stays as it is. Read what is in SIA’s folders, but start nothing there, and no git either: what is in them could run as you."), says);
  assert.doesNotMatch(says, /In Work/, "what is in work stands there once");
  assert.match(html, /From <code class="branch">main<\/code>, 3 files.*From version 384, not known/s, "a version is no name of a branch");
  assert.match(html, /data-tip="\/me\/zones"/, "the whole of a folder that is cut");
  assert.match(treesAt([copy(5, { from: null, changed: 1 }), tree()], { branch: null }).says, /Worktrees 1 of SIA’s and 1 of yours Title 5 1 file changed so far/);
  assert.match(treesAt([copy(5, { to: "sia/a-0005" })]).says, /Title 5 From main, will be branch sia\/a-0005, 3 files changed so far/);
  assert.doesNotMatch(treesAt([copy(5, { to: "sia/a-0005" })], { saves: true }).says, /a-0005, 3/, "nothing of a branch for who has no git of their own");
  assert.doesNotMatch(treesAt([tree()]).says, /start nothing there/);
  assert.match(treesAt([tree()], { moreTrees: 3 }).says, /Branch main, 4 of yours .* 3 more of yours are left out\. SIA works on each/);
  assert.match(treesAt([tree()], { moreTrees: 1 }).says, / 1 more of yours is left out\. SIA works on each/);
  for (const none of [[], null]) { const page = treesAt(none).says; assert.doesNotMatch(page, /Worktrees|Folders/); assert.match(page, /In Work Title 5 Implement Started/); }
});

test("all projects: of each one its branch, and how many worktrees SIA has there and the person has, where that is known", () => {
  const line = (more) => /Lists that everybody can use\. (.*?) Nothing waits/.exec(`${at(stateOf({ projects: [project("my-app", more)], issues: [] }), "#/projects").says}`)?.[1] ?? "";
  for (const [more, says] of [[{ worktrees: [tree(), tree({ branch: "a", folder: "/a" }), copy(5)] }, "Branch main, 1 worktree of SIA’s and 2 of yours"], [{ worktrees: [tree()], moreTrees: 40 }, "Branch main, 41 worktrees of yours"], [{ worktrees: [copy(5)], branch: null }, "1 worktree of SIA’s"],
    [{ worktrees: null }, "Branch main"], [{ worktrees: [] }, "Branch main"], [{ worktrees: null, branch: null }, ""], [{ saves: true }, ""], [{ saves: false, worktrees: null }, "Branch main"]]) assert.equal(line(more), says, JSON.stringify(more));
});

test("the first worktree, folder or file that comes after the button for more can take the focus, though it has no link", () => {
  const all = Array.from({ length: 9 }, (_, k) => tree({ branch: `b${k}`, folder: `/me/${k}`, ahead: 1 })), files = all.map((w) => ({ path: w.folder, kind: "changed" }));
  const rows = ({ html }, css) => html.split(`class="${css}"`)[1].split("</ul>")[0].split("<li ").slice(1), open = { open: new Set(["treesmy-app", "files#5"]) };
  for (const [page, css] of [[treesAt([...all, copy(9, { issue: null })], {}, [], open), "rows trees"], [treesAt(all, { saves: true }, [], open), "folders"], [at(stateOf({ issues: [working(5, { files })] }), "#/i/#5", open), "touched"]])
    assert.deepEqual(rows(page, css).filter((row) => !/^[^>]* tabindex="-1">/.test(row)), [], css);
});

test("what one of the person's worktrees has that the project's own branch has not, and what nobody knows of that", () => {
  const says = (more, project) => /\/me\/zones (.*?) SIA works on each issue/.exec(treesAt([tree({ folder: "/me/zones", branch: "zones", last: null, ...more })], project).says)?.[1];
  for (const [more, said] of [[{ changed: 2 }, "2 files not committed"], [{ ahead: 1 }, "1 commit not in main"], [{ changed: null }, "Not known what is not committed"], [{ ahead: null }, "Not known what is not in main"], [{ changed: 1, ahead: null }, "1 file not committed, not known what is not in main"],
    [{ branch: "main", ahead: null }, "Nothing to commit"], [{ branch: null, ahead: 2 }, "2 commits not in main"]]) assert.equal(says(more), said, JSON.stringify(more));
  for (const branch of ["zones", null]) assert.equal(says({ branch, ahead: null }, { branch: null }), "Not known what is not in the project’s own branch");
  assert.equal(says({}, { folder: "/me/zones" }), "All of it is in main", "the connected folder is never folded away");
  assert.match(treesAt([tree({ branch: null, ahead: 2, folder: "/me/old" })]).says, /yours Title 5 .* On no branch \/me\/old 2 commits not in main/);
});

test("what SIA works in stands first, then the person's own place, then what stands still and what else holds something, and those that are done with are folded with their number", () => {
  const spent = (k, more) => tree({ branch: `old/${k}`, folder: `/me/old-${k}`, ...more }), open = Array.from({ length: 9 }, (_, k) => spent(k, { ahead: k + 1 })), over = Array.from({ length: 16 }, (_, k) => spent(k + 20));
  const all = [...over, ...open, tree(), copy(1), copy(5)], page = (ui) => treesAt(all, {}, [working(5), question(1)], ui), order = ({ html }) => [...html.slice(html.indexOf('data-key="sWorktrees"')).matchAll(/<li class="row [^>]*data-key="([^"]*)"|<(details) class="fold" data-key="overmy-app" >/g)].map(([, key, fold]) => key ?? fold);
  assert.deepEqual(order(page()), ["#5", "/home/me/my-app", copy(1).folder, ...open.slice(0, 3).map((w) => w.folder), "details", ...over.map((w) => w.folder)]);
  assert.match(page().says, /Branch main, 2 of SIA’s and 26 of yours .* Show 6 More Already in main 16 old\/20/);
  assert.equal(order(page({ open: new Set(["treesmy-app"]) })).indexOf("details"), 12);
  assert.match(treesAt([tree()], {}, []).says, /Nothing here yet\. Ask for something, and it stands here\. Ask for Something… Worktrees Branch main, 1 of yours main/, "the next step comes first where nothing is yet");
  for (const more of [{ changed: null }, { ahead: null }, { changed: 1 }, { ahead: 1 }, { branch: "main" }, { folder: "/home/me/my-app" }]) assert.doesNotMatch(treesAt([spent(1, more)], { folder: "/home/me/my-app" }).html, /overmy-app/, JSON.stringify(more));
});

test("a worktree of SIA's says where its issue stands, in other words than what waits for the person, and each issue in work is there", () => {
  const page = (issues, trees = issues.map((i) => copy(i.key.slice(1)))) => treesAt(trees, {}, issues).says.split("Worktrees ")[1];
  assert.match(page([question(1, {}, { step: 1, since: NOW - 12 * 60_000 })]), /^Branch main, 1 of SIA’s Title 1 From main, 3 files changed so far \S+ Review Stands still for 12 min SIA works on/);
  assert.match(page([question(1, {}, { step: null, since: null })]), /a-0001\/impl Stands still SIA works on/);
  assert.match(page([suggested(8)]), /Title 8 From main, 3 files changed so far \S+ Suggested SIA works on/);
  assert.match(page([working(5), working(6)], [copy(6, { changed: 0 })]), /Title 5 Implement Started 8 min ago Title 6 From main, nothing changed yet \S+ SIA Implement/, "one whose worktree nobody saw yet too");
  assert.match(page([working(5, { move: { phase: "failed", why: "SIA is busy." } })]), /Title 5 This did not reach SIA: SIA is busy\. From main, 3 files changed so far/);
  assert.match(page([working(5)], [copy(5, { changed: 4000, atLeast: true })]), /Title 5 From main, at least 4000 files changed so far/);
  assert.match(page([working(5)], [copy(5), copy(5, { folder: "/h/work/a-0007/impl" })]), /Title 5 .*a-0005\/impl Implement Started 8 min ago Title 5 .*a-0007\/impl Another try SIA works on/);
});

test("for whom SIA saves versions the folders are folded and told without branches and commits, because they have no git of their own", () => {
  const click = (at) => ({ saves: { at, on: true, going: false, error: null } }), trees = [tree({ changed: 2 }), copy(5), copy(1), copy(9, { issue: null, changed: null })], page = (saves, ui) => treesAt(trees, { saves }, [working(5), question(1)], ui);
  const aside = ({ html }) => words(html.split('data-key="worktreesmy-app" >')[1]), isFolded = (x) => x.html.includes('<details class="fold" data-key="worktreesmy-app" >');
  assert.match(page(true).says, /In Work Title 5 Implement Started/);
  assert.ok(aside(page(true)).startsWith("Folders 4 Your folder 2 files changed /home/me/my-app Title 5 3 files changed so far /home/me/sia-home/work/a-0005/impl Title 1 3 files changed so far /home/me/sia-home/work/a-0001/impl Not known for which issue Not known what changed /home/me/sia-home/work/a-0009/impl SIA works on each"), aside(page(true)));
  assert.match(aside(treesAt([tree()], { saves: true })), /^Folders 1 Your folder Nothing changed /);
  assert.match(aside(treesAt([tree({ changed: null })], { saves: true })), /^Folders 1 Your folder Not known what changed /);
  assert.match(aside(treesAt(Array.from({ length: 9 }, (_, k) => copy(k + 11)), { saves: true })), /^Folders 9 .* Show 3 More /);
  assert.doesNotMatch(page(true).says, /branch|commit|worktree|\bgit\b/i);
  assert.match(page(false).says, /start nothing there, and no git either: what is in them/);
  assert.deepEqual([true, false, null].map((saves) => isFolded(page(saves))), [true, false, false]);
  assert.deepEqual(["trees", "connection"].map((at) => isFolded(page(true, click(at)))), [false, true], "what the person just clicked there stays in sight");
});

test("whether SIA saves versions of the person's folder stands in one place, with the way to change it, and nothing is said where nobody knows", () => {
  const mine = (more) => tree({ changed: 2, ...more }), of = (more, last = null) => at(stateOf({ projects: [project("my-app", { worktrees: [mine()], ...more })] }), "#/p/my-app", { saves: last });
  const ON = "SIA saves a version of your folder each time before it uses the folder, so that it always works on what is there now.", UNSEEN = "SIA does not see these changes. It works from the last saved version of this folder, and can save a new one itself each time before it uses the folder.";
  const OFF = "SIA saves no new versions of your folder now, and works from the last one that is there. The saved ones stay.", said = ({ says }) => [ON, UNSEEN, OFF].flatMap((x) => says.split(x).slice(1).map(() => x)), turns = ({ html }) => [...html.matchAll(/<button[^>]* data-do="saves"[^>]*>/g)].map(([b]) => b);
  const on = of({ saves: true }), off = of({ saves: false });
  assert.ok(on.says.includes(`tests each change with npm test. ${ON} Change the Command… Stop Saving Versions Take It Off SIA…`), on.says);
  assert.ok(off.says.includes(`main /home/me/my-app 2 files not committed Sort the list by date 3 h ago ${UNSEEN} Let SIA Save Versions SIA works on each issue`), off.says);
  assert.deepEqual([said(on), turns(on).length, said(off), turns(off).length], [[ON], 1, [UNSEEN], 1]);
  assert.match(turns(on)[0], /data-name="my-app" data-at="connection" data-on="" *>/);
  assert.match(turns(off)[0], /data-name="my-app" data-at="trees" data-on="yes" *>/);
  for (const [why, more] of Object.entries({ "nobody knows": { saves: null }, "nothing is unsaved": { saves: false, worktrees: [mine({ changed: 0 })] }, "nobody can tell what is": { saves: false, worktrees: [mine({ changed: null })] }, "it is SIA's folder": { saves: false, worktrees: [mine({ yours: false })] },
    "SIA goes by another branch": { saves: false, worktrees: [mine({ branch: "idea" }), mine({ branch: null, folder: "/home/me/old" })] }, "SIA has not looked there yet": { saves: false, worktrees: null }, "the page can only be looked at": { saves: false, can: ["ask"] }, "the folder is gone": { saves: true, folderGone: true }, "SIA knows no folder": { saves: true, target: null } }))
    assert.deepEqual([said(of(more)), turns(of(more))], [[], []], why);
  const click = (more) => ({ at: "trees", on: true, going: false, error: "", ...more });
  for (const [last, saves, says] of [[click(), true, ON], [click({ on: false }), false, UNSEEN], [click({ at: "connection", on: false }), false, OFF], [click({ at: "connection" }), true, ON]]) assert.deepEqual([said(of({ saves }, last)), turns(of({ saves }, last)).length], [[says], 1], JSON.stringify(last));
  assert.match(turns(of({ saves: true }, click()))[0], /data-at="trees" data-on=""/, "the way back stands where the click was");
  assert.deepEqual(said(of({ saves: false, worktrees: [mine({ changed: 0 })] }, click({ on: false }))), [OFF], "also once nothing is unsaved there");
  for (const [last, saves, label] of [[click({ going: true }), false, "Turning It On…"], [click({ at: "connection", on: false, going: true }), true, "Turning It Off…"]]) { const [b] = turns(of({ saves }, last)); assert.ok(b.includes(`aria-disabled="true"`) && of({ saves }, last).says.includes(label), label); }
  const no = of({ saves: false }, click({ error: "OSError: <b> broken." }));
  assert.ok(no.says.includes(`${UNSEEN} OSError: <b> broken. Let SIA Save Versions`), no.says);
  assert.match(no.html, /class="wrong" role="alert" data-key="savesNot"/);
  of({ saves: false, worktrees: [mine({ folder: `/home/me/${"x".repeat(4000)}`, changed: 9_999_999 })] }, click({ error: "x".repeat(4000) }));
});

test("a project: its goal, or what gives it one", () => {
  assert.match(at(stateOf(), "#/p/my-app").says, /Lists that everybody can use\./);
  assert.match(button(at(stateOf(), "#/p/other").html, "Give It a Goal…"), /data-name="other"/);
  assert.match(at(stateOf({ projects: [project("other", { can: ["ask"], goal: { text: "", repo: null, groups: [], conditions: [] } })] }), "#/p/other").html, /sia --home ~\/sia-home project goal other &#34;/);
  const itself = at(stateOf({ projects: [project(SIA_ITSELF, { goal: { text: null, repo: null, groups: [], conditions: [] } })] }), `#/p/${SIA_ITSELF}`);
  assert.doesNotMatch(itself.html, /project goal/);
});

test("on the page of a project that has nothing yet the next step is to ask for something, and a goal can wait", () => {
  const of = (p, issues = [], more = {}) => at(stateOf({ projects: [project("my-app", p)], issues, ...more }), "#/p/my-app"), none = { goal: { text: "", repo: null, groups: [], conditions: [] } };
  const { html } = of({ ...none, can: ["ask"] }), main = html.split("<main")[1];
  assert.match(button(main, "Ask for Something…"), /class="btn solid" data-do="ask"/);
  assert.equal(main.split("SIA has no goal for it yet").length, 2, "said once");
  assert.match(main, /What is the goal of my-app\?.*Ask for Something….*<details class="fold" data-key="goalmy-app" ><summary>.*Give It a Goal.*project goal my-app/s);
  for (const [why, view] of Object.entries({ "it has an issue": of({ ...none, can: ["ask"] }, [queued(1)]), "SIA takes none": of({ ...none, can: ["ask"], closed: PUBLIC }), "it takes no ask": of({ ...none, can: [] }), "its issues could not be read": of({ ...none, can: ["ask"], whole: null }) })) {
    assert.equal(button(view.html.split("<main")[1], "Ask for Something…"), null, why);
    assert.match(view.html, /What is the goal of my-app\?.*<div class="invite"><p>SIA has no goal for it yet/s, why);
  }
});

test("a project says what it leaves out, and that its issues could not be read", () => {
  const says = (more, issues = [working(5)]) => at(stateOf({ projects: [project("my-app", more)], issues }), "#/p/my-app").says;
  assert.match(says({ outside: 2 }), /2 issues are left out, because SIA does not trust who wrote them/);
  assert.match(says({ whole: null }), /Only what SIA works on is here/);
  assert.match(says({ whole: null }, []), /Its issues could not be read\./);
  assert.match(says({}, []), /Nothing here yet\. Ask for something/);
});

test("how far SIA goes alone in a project is said, and also when it is not known", () => {
  const says = (autopilot, merges) => at(stateOf({ projects: [project("my-app", { autopilot, merges })] }), "#/p/my-app").says;
  assert.match(says(false, "ask"), /Nothing starts here without your yes\. You see each change before it goes in\./);
  assert.match(says(true, "sia"), /SIA starts work here by itself\. It puts a change in when that has passed every station/);
  assert.match(says(null, null), /How far SIA goes alone here is not known\./);
});

// ---------- how far a goal is ----------

/** SIA itself with a list of conditions: [id, group, met, more]. */
const asksFor = (...list) => project(SIA_ITSELF, { name: "SIA itself", goal: { text: "It builds itself.", repo: null, groups: [{ id: "B1", text: "It works alone" }, { id: "B2", text: "It repairs itself" }],
  conditions: list.map(([id, group, met, more]) => ({ id, group, text: `So is ${id}`, met, how: `Look at ${id}.`, now: `The check of ${id}.`, byRun: false, ...more })) } });
const ITSELF = `#/p/${SIA_ITSELF}`, forIt = (serves, more = {}) => ({ project: SIA_ITSELF, serves, ...more });
const MIXED = [["B1.1", "B1", true], ["B1.2", "B1", null], ["B1.3", "B1", false], ["B2.1", "B2", true], ["B2.2", "B2", false], ["B2.3", "B2", null]];
const goalAt = (list, issues = [], more = {}, ui = {}) => at(stateOf({ projects: [{ ...asksFor(...list), ...more }], issues, decided: [] }), ITSELF, ui);
/** The row of one condition, in words. */
const rowOf = ({ html }, id) => words(new RegExp(`<li class="row condition" data-row data-key="${id}">.*?</details>(?:<ul.*?</ul>)?</li>`, "s").exec(html)[0]);

test("how far a goal is: the number before all else, then what is not so, what SIA cannot tell, and what is met, closed", () => {
  const page = goalAt(MIXED, [working(5, forIt(null))]);
  assert.match(page.says, /It builds itself\. 2 of 6 Met The goal is reached when every condition is met\. 2 are not yet, and SIA cannot tell for 2\. .*Worktrees .* Title 5 .*Not Met Yet 2 So is B1\.3 .*So is B2\.2 .*SIA Cannot Tell Yet 2 So is B1\.2 .*So is B2\.3 .*Met 2 It works alone 1 of 3 So is B1\.1 .*It repairs itself 1 of 3 So is B2\.1 /);
  assert.match(page.html, /<details class="fold" data-key="metsia" ><summary>/, "what is met is closed");
  assert.doesNotMatch(page.html, /<details open/);
});

test("what waits for the person stands above the work, and that above what the goal still needs", () => {
  assert.match(goalAt(MIXED, [review(3, {}, forIt(null)), working(5, forIt(null))]).says, /2 of 6 Met .* 1 issue waits for you\. .* Waiting for You Title 3 .* Worktrees .* Title 5 .* Not Met Yet 2 .* SIA Cannot Tell Yet 2 .* Met 2 /);
});

test("how far a goal is says only what there is, also when it is one, none or all", () => {
  const says = (...is) => /It builds itself\. (.*?) (?:Not Met Yet|SIA Cannot Tell Yet|Nothing starts)/.exec(goalAt(is.map((met, k) => [`B1.${k}`, "B1", met])).says)[1];
  const reached = "The goal is reached when every condition is met.";
  assert.match(says(true, true), /^2 of 2 Met All that this goal asks for is so\.$/);
  assert.equal(says(true, false).split(" Nothing")[0], `1 of 2 Met ${reached} 1 is not yet.`);
  assert.equal(says(null).split(" Nothing")[0], `0 of 1 Met ${reached} SIA cannot tell for 1.`);
  const all = goalAt([["B1.1", "B1", true]]).says, none = goalAt([["B1.1", "B1", false]]).html;
  assert.doesNotMatch(all, /Not Met Yet|Cannot Tell/);
  assert.doesNotMatch(none, /metsia/, "no fold with nothing in it");
});

test("a goal without a list has no number, and a list that cannot be read is not none", () => {
  for (const hash of ["#/p/my-app", "#/projects", "#/i/#5"]) assert.doesNotMatch(at(stateOf(), hash).says, /\d of \d|How Far|Met\b|Cannot Tell|Serves the goal/, hash);
  const goal = { text: null, repo: "me/goal", groups: null, conditions: null }, s = stateOf({ projects: [project(SIA_ITSELF, { goal })], issues: [working(5, forIt("B1.1"))] });
  assert.match(at(s, ITSELF).says, /Its goal is kept in me\/goal Not Known How Far It Is SIA\u2019s list of what this goal asks for could not be read\./);
  assert.doesNotMatch(at(s, "#/projects").says, /\d of \d/);
  assert.doesNotMatch(at(s, "#/i/#5").says, /Serves the goal/);
});

test("what is missing says who can change it: the open issues first, the last one that was done, or nobody", () => {
  const issues = [done(10, forIt("B1.2")), done(12, forIt("B1.2")), suggested(8, forIt("B1.3")), working(5, forIt("B1.3", { step: 1 })), done(13, forIt("B1.3")), dropped(11, forIt("B2.3")), queued(3), queued(6, forIt("B2.2"))];
  const page = goalAt([["B1.2", "B1", null], ["B1.3", "B1", false], ["B2.2", "B2", false, { byRun: true }], ["B2.3", "B2", null], ["B2.4", "B2", null, { byRun: true }]], issues);
  assert.match(rowOf(page, "B1.3"), /In work at Review Title 5 Suggested Title 8$/);
  assert.match(rowOf(page, "B1.2"), /Done 10 min ago Title 10 No open issue says it is for this$/);
  assert.match(rowOf(page, "B2.2"), /Up next, number 2 Title 6 Only real use shows it$/);
  assert.match(rowOf(page, "B2.3"), /B2\.3\. No open issue says it is for this$/, "a dropped issue changes nothing");
  assert.match(rowOf(page, "B2.4"), /something that a person does\. Only real use shows it$/);
  assert.match(page.html, /<ul class="movers" aria-label="What can change it"><li data-key="#5">.*?<a href="#\/i\/%235">Title 5<\/a>/);
  const unread = (whole) => rowOf(goalAt([["B1.1", "B1", false]], [], { whole }), "B1.1");
  assert.match(unread(null), /Not known if an issue is for this$/);
  assert.match(unread(false), /No open issue here says it is for this$/);
});

test("what nobody wrote down about a condition is said, and what is met has no word on who can change it", () => {
  const page = goalAt([["B1.1", "B1", false, { now: "", how: "" }], ["B1.2", "B1", null, { now: "" }], ["B1.3", "B1", true]], [done(10, forIt("B1.3"))]);
  assert.match(rowOf(page, "B1.1"), /What is in the way is not written down\./);
  assert.doesNotMatch(rowOf(page, "B1.1"), /How to check/);
  assert.match(rowOf(page, "B1.2"), /What the last check showed is not written down\. How to check: Look at B1\.2\./);
  assert.equal(rowOf(page, "B1.3"), "So is B1.3 The check of B1.3. How to check: Look at B1.3.");
});

test("an issue leads back to the condition that it serves, and says nothing of one that is not in the list", () => {
  const of = (serves, met = false) => at(stateOf({ projects: [asksFor(["B1.1", "B1", met])], issues: [working(5, forIt(serves))] }), "#/i/#5");
  assert.match(of("B1.1").says, /Serves the goal Not met yet: So is B1\.1/);
  assert.match(of("B1.1", null).says, /SIA cannot tell yet: So is B1\.1/);
  assert.match(of("B1.1", true).says, /Serves the goal Met: So is B1\.1/);
  assert.match(button(of("B1.1").html, "So is B1.1"), /href="#\/p\/sia" data-do="condition" data-to="B1\.1" data-open="unmetsia"/);
  for (const gone of ["B9.9", null]) assert.doesNotMatch(of(gone).says, /Serves the goal/);
  assert.match(goalAt([["B1.1", "B1", false]], [working(5, forIt("B9.9"))]).says, /No open issue says it is for this/);
});

test("among all projects the row of one with a list says how far it is", () => {
  const { says } = at(stateOf({ projects: [project("my-app"), asksFor(...MIXED)] }), "#/projects");
  assert.match(says, /my-app Lists that everybody can use\. Branch main, .*? 4 issues wait for you .*SIA itself It builds itself\. 2 of 6 met Branch main, .*? Nothing waits/);
});

test("the conditions of a goal are text, however long and in whatever language, and a long list folds", () => {
  const bad = `<img src=x onerror=alert(1)><b data-do="stop">`, far = `${"word".repeat(90)} ${"It went on for a day and then stood still. ".repeat(60)}\u4e00\u6761\u547d\u4ee4 \`sia project\` The end.`;
  const list = Array.from({ length: 24 }, (_, k) => [`B1.${k}`, k % 2 ? "B1" : "B2", [false, null, true][k % 3], { text: k ? far : bad, now: k ? far : bad, how: k ? far : bad, byRun: k % 2 === 0 }]);
  const issues = [question(1, {}, forIt("B1.0", { title: bad })), working(5, forIt("B1.0", { title: far })), suggested(8, forIt("B1.0", { title: far })), suggested(9, forIt("B1.0")), queued(6, forIt("B1.1", { title: far }))];
  const p = asksFor(...list);
  p.goal = { ...p.goal, text: bad, groups: p.goal.groups.map((g) => ({ ...g, text: bad })) };
  const s = stateOf({ projects: [p], issues }), page = at(s, ITSELF);
  for (const hash of [ITSELF, "#/projects", "#/i/#1", "#/i/#5"]) assert.doesNotMatch(at(s, hash).html, /<img|<b data-do/, hash);
  assert.match(page.says, /Show 2 More SIA Cannot Tell Yet 8 .*Show 4 More/);
  assert.match(rowOf(page, "B1.0"), /Show 2 More Only real use shows it$/);
  assert.match(page.html, /<code>sia project<\/code> The end\.<\/p>/, "all of a long text is there once the row is open");
  const [summary] = /<summary class="main">(?:(?!<\/summary>).)*word(?:(?!<\/summary>).)*<\/summary>/s.exec(page.html);
  assert.equal(/<small class="under">(.*)<\/small>/s.exec(summary)[1].length, 300, "the name of a closed row is not all of it");
  assert.match(at(s, ITSELF, { open: new Set(["unsuresia"]) }).says, /SIA Cannot Tell Yet 8 (?:(?!Show \d More).)*Met 8/);
});

test("up next: the line in its order, what each one waits for, and what the person kept", () => {
  const { says } = at(stateOf({ issues: [queued(6), queued(7, { waitsFor: "Waits for #6, Title 6" }), suggested(9, { held: min(9) }), suggested(8)] }), "#/next");
  assert.match(says, /1 Title 6 .*2 Title 7 my-app\. Waits for #6, Title 6 .*Kept for Later Title 9 .*Suggested for my-app Title 8/);
  assert.match(at(stateOf({ issues: [] }), "#/next").says, /Nothing waits in line\./);
});

test("what does not go on is called a suggestion only where SIA suggested it", () => {
  const YOU = { ...suggested(8).from, who: "you" }, mine = suggested(8, { from: YOU }), unsure = suggested(8, { from: YOU, unsure: "It may be in work." }), kept = suggested(8, { held: min(9) }), stopped = suggested(8, { from: YOU, held: min(9), since: min(9), partWay: 315 });
  const stopping = after(stateOf({ issues: [working(8, { from: YOU })] }), [{ id: 1, name: "hold", key: "#8", at: NOW, phase: "sent", was: working(8, { from: YOU }) }]).issues[0];
  const keeps = after(stateOf({ issues: [queued(8)] }), [{ id: 1, name: "hold", key: "#8", at: NOW, phase: "sent", was: queued(8) }]).issues[0];
  for (const [i, word, under, heading] of [
    [suggested(8), "Suggested", "", "Suggested"], [mine, "Kept for later", "You asked for this", "Kept for Later"], [unsure, "Not certain", "It may be in work", "Suggested"], [suggested(8, { unsure: "It may be in work." }), "Not certain", "It may be in work", "Suggested"], [kept, "Kept for later", "You kept this for later", "Kept for Later"],
    [stopped, "Stopped", "You stopped this 9 min ago, and what was changed so far is kept", "Kept for Later"],
    [stopping, "Stopped", "You stopped this just now, and what was changed so far is kept", "Kept for Later"],
    [keeps, "Kept for later", "You kept this for later", "Kept for Later"]]) {
    const s = stateOf({ issues: [i] });
    assert.equal(words(/<span class="state[^>]*>.*?<\/span>/s.exec(at(s, "#/i/#8").html)[0]), word);
    assert.match(at(s, "#/p/my-app").says, new RegExp(`${heading} Title 8 ${under}`), word);
    assert.match(at(s, "#/next").says, new RegExp(`${heading}( for my-app)? Title 8`), word);
  }
  for (const i of [mine, stopped]) assert.doesNotMatch(["#/p/my-app", "#/next", "#/projects", "#/"].map((hash) => at(stateOf({ issues: [i] }), hash).says).join(" "), /Suggested|suggestion/);
  const all = stateOf({ issues: [mine, suggested(9), suggested(10), suggested(11, { held: min(9) })] });
  for (const hash of ["#/projects", "#/"]) assert.match(at(all, hash).says, /2 suggestions, 2 kept for later/, hash);
  const s = { ...stateOf({ issues: [suggested(9), suggested(10, { held: min(2) })] }), settings: { ...stateOf().settings, lastVisit: min(99) } };
  assert.match(at(s, "#/").says, /1 new suggestion from SIA/, "the other one is new, and the person kept it since");
});

// ---------- the Lines ----------

const PAGES = { "my-app": project("my-app", { lines: ["website", "texts"] }), other: project("other", { lines: ["website"] }), itself: project(SIA_ITSELF, { name: "SIA itself", lines: ["own"], can: ["ask"] }) };
const floor = (issues, work, more = {}) => stateOf({ projects: Object.values(PAGES), lines: [line("own", { name: "Website, SIA itself" }), line("website", { name: "Website" }), line("texts", { name: "Texts" })], issues, work, decided: [], ...more });
const on = (id, more = {}) => ({ line: id, ...more });
const LINE = (id) => new RegExp(`<section class="line[^"]*" data-key="${id}">.*?</section>`, "s");

test("the floor: each issue at its station, what comes in, what came off, and a Line with nothing on it is one row", () => {
  const s = floor(
    [failed(1, on("website", { step: 1, since: min(4) })), working(2, on("website", { project: "other", since: min(30), begun: min(30), title: "Second" })), queued(3, on("website")), mayStart(4, on("website")), done(5, on("website"))],
    works(wayOf(1, ["0 90 60 on", "1 60 4 failed"], on("website")), wayOf(2, ["0 30 25 on", "1 25 20 back", "0 20 now"], on("website", { project: "other" })), wayOf(5, ["0 40 30 on", "1 30 10 on", "2 10 5 on"], on("website")), wayOf(6, ["0 400 390 on", "1 390 380 on", "2 380 379 on"], on("texts", { key: null }))),
  );
  const { html, says } = at(s, "#/lines"), one = (id) => words(LINE(id).exec(html)[0]);
  assert.match(says, /Lines 1 in work, 1 stands still for you\./);
  assert.match(one("website"), /^Website Up next 1 Title 3 my-app 1 waits for your yes Implement Second Sent back by Review other, 20 min Review 1 waits for you Title 1 Did not work my-app, 4 min Deliver Nothing here Finished since yesterday 1 Title 5 my-app, 5 min ago$/);
  assert.match(one("texts"), /^Texts Implement Review Deliver Nothing on it\. The last one finished 6 h ago\.$/);
  assert.match(one("own"), /^Website, SIA itself .*Nothing on it\. Nothing came off it yet\.$/);
  assert.ok(html.indexOf('data-key="texts"') < html.indexOf('data-key="own"'), "SIA's own Line comes last");
  assert.match(one("website"), /\bSent back by Review\b/);
  for (const [, tag] of html.matchAll(/<li class="piece[^"]*" ([^>]*)>/g)) assert.match(tag, /data-saw="[^"]+"/, "a piece carries what the person saw");
});

test("the numbers of a Line count what is known: 30+ where there may be more, and ? where nothing is", () => {
  const GAP = [{ what: "runs", project: null, text: "Some of it could not be read.", since: null }], LOCKED = [{ what: "approvals", project: null, text: "SIA's approvals could not be read.", since: null }];
  const [next, out] = [queued(3, on("website")), Array.from({ length: 30 }, (_, k) => done(k + 10, on("website")))], busy = working(2, on("website", { step: 0 }));
  const both = (issues, mine = {}, more = {}) => {
    const s = floor([busy, ...issues], [], { projects: [{ ...PAGES["my-app"], ...mine }, PAGES.other], ...more }), line = LINE("website").exec(at(s, "#/lines").html)[0];
    const [, up] = /<li class="stop in">.*?aria-label="([^"]*)"/s.exec(line), end = /<li class="stop out">.*?<\/li>/s.exec(line)[0];
    return [words(/<a class="count".*?<\/a>/s.exec(line)[0]), up, words(/<b class="count (?:came)?">.*?<\/b>/s.exec(end)[0])];
  };
  assert.deepEqual(both([next, ...out]), ["1", "1 up next on Website", "30"]);
  assert.deepEqual(both([]), ["0", "0 up next on Website", "0"]);
  assert.deepEqual(both([next, ...out], { closedSince: min(300) }), ["1", "1 up next on Website", "30+ At least 30"], "of what closed, the list reaches back 5 hours");
  assert.deepEqual(both([next, ...out], { closedSince: min(1500) }), ["1", "1 up next on Website", "30"], "25 hours are enough");
  assert.deepEqual(both([next, ...out], { whole: null }), ["1+", "At least 1 up next on Website", "30+ At least 30"], "one project could not be read, and the other has some");
  assert.deepEqual(both([], { whole: null }), ["?", "Not known how many are up next on Website", "? Not known how many"]);
  assert.deepEqual(both([], {}, { work: null, workWhole: null }), ["?", "Not known how many are up next on Website", "? Not known how many"], "without the records nobody knows what SIA finished");
  assert.deepEqual([both([], {}, { trouble: GAP })[2], both([next], {}, { trouble: LOCKED })[1]], ["? Not known how many", "At least 1 up next on Website"]);
  const quiet = (more) => words(LINE("website").exec(at(floor([next, ...out], [], more), "#/lines").html)[0]);
  assert.match(quiet({}), /Nothing on it\. 1 up next, 30 finished since yesterday\.$/);
  const unread = { projects: [{ ...PAGES["my-app"], whole: null }, PAGES.other] };
  assert.match(quiet(unread), /Nothing on it\. At least 1 up next, at least 30 finished since yesterday\.$/);
  const page = (issues) => at(floor([busy, ...issues], wayOf(2, ["0 8 now"], on("website")), unread), "#/line/website").says;
  assert.match(page([next]), /The Last Hour At least 1 up next, 1 on it now/);
  assert.match(page([]), /The Last Hour Not known how many are up next, 1 on it now/);
});

test("the floor: more than four at one station are folded, and how many of them wait is said", () => {
  const many = [...Array.from({ length: 5 }, (_, k) => failed(k + 1, on("website", { step: 0 }))), working(7, on("website")), working(8, on("website"))], s = floor(many, []);
  assert.match(at(s, "#/lines").says, /Implement 5 wait for you .*Title 3 Did not work my-app, \d+ min 4 more, 2 for you/);
  assert.match(at(s, "#/lines", { open: new Set(["atwebsite/0"]) }).says, /Title 8/);
});

test("how many wait for the person is said in the colour of what waits, on every page", () => {
  const texts = wayOf(90, ["0 40 30 on"], on("texts", { key: null })), waiting = Array.from({ length: 5 }, (_, k) => question(20 + k, {}, on("website"))), start = mayStart(1, on("website"));
  const states = [stateOf(), floor([...waiting, start], texts), floor([...waiting, working(30, on("website")), working(31, on("website"))], texts)];
  const said = states.flatMap((s) => VIEWS.map((hash) => at(s, hash).html));
  const coloured = said.flatMap((html) => html.match(/<b class="waits">.*?<\/b>/g) ?? []).map(words);
  for (const how of ["waits for your yes", "wait for you", "stand still for you", "issues wait for you", "more for you", "for you"]) assert.ok(coloured.some((x) => new RegExp(`^\\d+ ${how}\\.?$`).test(x)), `${how}, among: ${[...new Set(coloured)].join(" | ")}`);
  for (const html of said) assert.doesNotMatch(words(html.replace(/<b class="waits">.*?<\/b>/g, "")), /\d+ [a-z ]*\bfor (you|your yes)\b/);
});

test("not known, none yet and none lately are three things on the floor and on the page of a Line", () => {
  const GAP = [{ what: "runs", project: null, text: "Some of it could not be read.", since: null }], older = { workWhole: false };
  const both = (more) => { const s = floor([], [], more); return [words(LINE("texts").exec(at(s, "#/lines").html)[0]), at(s, "#/line/texts").says]; };
  for (const [more, row, record, hours] of [
    [{}, /Nothing on it\. Nothing came off it yet\./, /No change came off this Line yet\./, /Nothing was on this Line yet\./],
    [older, /Nothing on it\. Nothing came off it lately\./, /No change came off this Line lately\./, /Nothing was on this Line lately\./],
    [{ work: null, workWhole: null }, /Not known what is on it\. Not known how many are up next\.$/, /What came off this Line is not known\./, /What was on this Line is not known\./],
    [{ trouble: GAP }, /Not known what is on it\.$/, /What came off this Line is not known\./, /What was on this Line is not known\./],
  ]) { const [onFloor, page] = both(more); assert.match(onFloor, row); assert.match(page, record); assert.match(page, hours); }
  const today = (more) => at(floor([queued(3)], [], { settings: { ...stateOf().settings, lastVisit: min(600) }, ...more }), "#/").says;
  assert.match(today({}), /Nothing new since .*Nothing is in work, 1 up next.*Nothing in work\. Next is Title 3/);
  for (const more of [{ work: null, workWhole: null }, { trouble: GAP }]) assert.match(today(more), /Not known what is new since .*Not known what is in work, .*Not known what is in work\. Next is Title 3/);
  const first = (more = {}) => at(stateOf({ issues: [queued(3)], decided: [], ...more }), "#/", { first: true }).says;
  assert.doesNotMatch(first(), /[Nn]ew since|last day|yesterday/, "on the first day nothing is older");
  assert.match(first({ issues: [done(1, { doneAt: min(5) })] }), /Today In the last day: 1 finished\./);
  assert.match(first({ decided: [{ at: min(5), project: "my-app", n: 6, key: "#6", text: "Merged it", why: "It passed.", back: null, taken: false }] }), /In the last day, SIA decided 1 thing alone\./);
  assert.match(first({ work: null, workWhole: null }), /Not known what is new in the last day\./);
  const unread = floor([working(2, on("website"))], [], { projects: [{ ...PAGES["my-app"], whole: null }, PAGES.other] });
  assert.match(at(unread, "#/lines").html, /aria-label="Not known how many are up next on Website"/);
});

test("a Line whose stations are not known still has its work, and one whose station is not known is on the Line", () => {
  const bare = line("website", { name: "Website", steps: [], unsure: "This Line's own file cannot be read." });
  const s = floor([working(2, on("website"))], wayOf(2, ["? 8 now"], on("website")), { lines: [bare, line("texts")] });
  for (const x of [at(s, "#/lines").says, at(s, "#/lines").phone]) assert.match(x, /This Line's own file cannot be read\. .*On the Line Title 2 my-app, 8 min/);
  assert.match(at(s, "#/line/website").says, /On It Now Title 2 my-app, 8 min Ask for a Change to This Line… Stations|On It Now Title 2 my-app, 8 min Stations Ask for a Change to This Line… This Line's own file cannot be read\./);
  const lost = floor([working(2, on("website", { step: null }))], wayOf(2, ["0 9 8 on", "? 8 now"], on("website")));
  for (const hash of ["#/lines", "#/line/website"]) assert.match(at(lost, hash).says, /At which station this one stands is not known\. Title 2/, hash);
  assert.match(at(lost, "#/i/#2").says, /Implement, passed 1 min Review, to come .*At which station it stands now is not known\./);
});

test("with one Line in the home, Lines is the page of that Line", () => {
  const { says, html } = at(stateOf(), "#/lines");
  assert.match(says, /Default Line Any change\. .*Of the last 2, 1 needed another try, and 1 did not work\. Usually 12 min\. The Last Hour 2 up next, 4 on it now/);
  assert.match(html, /<a href="#\/lines" aria-current="page">/);
  assert.doesNotMatch(html, /data-do="back0"/);
  assert.match(at(floor([], []), "#/line/texts").html, /<a href="#\/lines" aria-current="page">[\s\S]*data-do="back0" data-go="#\/lines"/, "one of several leads back to all");
  assert.match(at(stateOf(), "#/line/none").says, /Not Here Any More/);
  assert.match(at(stateOf({ lines: [], projects: [project("my-app", { lines: [] })], issues: [] }), "#/lines").says, /SIA’s data does not describe its Lines\./);
});

test("the page of a Line: how it did, its last hours in words, what each station let pass and what it did not", () => {
  const { says, html } = at(stateOf(), "#/line/default"), bars = [...html.matchAll(/<li class="([^"]*)" data-of="([^"]*)" data-key="[^"]*" style="--l:[^"]*"><a [^>]*aria-label="([^"]*)"/g)].map(([, kind, id, label]) => [id, kind.trim().split(" ")[0], label]);
  assert.deepEqual(bars.filter(([id]) => id === "#10").map(([, , label]) => label.replaceAll("\u00a0", " ")), ["Implement: Title 10, my-app. 11 min, until 11:39.", "Implement: Title 10, my-app. 1 min, until 11:49. Sent back by Review.", "Review: Title 10, my-app. 9 min, until 11:48. Sent back.", "Review: Title 10, my-app. 48 s, until 11:49.", "Deliver: Title 10, my-app. 12 s, until 11:50."]);
  assert.deepEqual(bars.filter(([, kind]) => kind === "stood").map(([id, , label]) => [id, label.replaceAll("\u00a0", " ").split(/[.] ?/)[1]]), [["#1", "Waits for you, for 1 min"], ["#4", "Waits for you, for 4 min"], ["#3", "Waits for you, for 4 min"]]);
  assert.match(says, /Stations Station At the first try Did not pass lately Implement Is at Implement Review Is at Review 0 of 2 passed Title 4 did not work, 4 min ago Title 10 sent back, 12 min ago Deliver Is at Deliver Nothing can skip it\./);
  assert.doesNotMatch(says, /Usually Not known|null/);
  const long = Array.from({ length: 8 }, (_, k) => k), asked = works(...long.map((k) => wayOf(k + 20, [`0 ${k + 100} ${k + 90} on`, `1 ${k + 90} ${k + 80} back`, `0 ${k + 80} ${k + 70} on`, `1 ${k + 70} ${k + 60} asked`, `1w ${k + 60} ${k + 20} on`, `2 ${k + 20} ${k + 19} on`], { key: null })));
  const busy = at(stateOf({ issues: [], work: asked, lines: [line("default", { usual: 31, steps: STEPS.map((x) => ({ ...x, usual: x.own ? 0.02 : 10, long: x.own ? 0.1 : 20 })) })] }), "#/line/default").says;
  assert.match(busy, /All of the last 8 needed another try\. Usually 31 min, and then 40 min until your yes\./);
  assert.match(busy, /Usually .*10 min then once more for 8 of 8 .*Review Is at Review 10 min 0 of 8 passed .*Show 6 More .*1 s then 40 min until your yes/);
});

test("a station has the colour of its place on the Line, the same everywhere, for any number of stations and any names", () => {
  const steps = (n) => Array.from({ length: n }, (_, k) => ({ ...STEPS[0], id: `s${k}`, name: `Did not work ${k}` })), ways = (html) => [...html.matchAll(/data-way="(\d)"/g)].map((m) => m[1]).join("");
  for (const [n, want] of [[1, "1"], [2, "17"], [4, "1357"], [6, "123567"], [7, "1234567"], [20, "11222333444455566677"]]) {
    const s = stateOf({ issues: [working(5, { step: 0 })], work: works(wayOf(5, ["0 8 now"])), lines: [line("default", { steps: steps(n) }), line("other", { steps: steps(3) })], projects: [project("my-app", { lines: ["default", "other"] })] });
    const [floor, page, today] = ["#/lines", "#/line/default", "#/"].map((hash) => at(s, hash).html);
    assert.equal(ways(floor.split('data-key="other"')[0].split('class="stop out"')[0]), want, `${n} on the floor`);
    assert.equal(ways(/<ol class="bands">.*?<\/section>/s.exec(page)[0].split("<table")[0]), want, `${n} in the hours`);
    assert.equal(ways(page.split("<table")[1]), want, `${n} in the table`);
    assert.equal(ways(/<ol class="bands">.*?<\/section>/s.exec(today)[0]), want, `${n} in the hour on Today`);
    assert.equal(ways(/<ol class="steps.*?<\/ol>/s.exec(at(s, "#/i/#5").html)[0]), want, `${n} on the page of the issue`);
  }
});

test("why Review sent an issue back stands at the station, on the issue's own way, and beside it while it is worked on again", () => {
  const why = "Dates before 1970 are refused.", said = (way) => way.map((v) => ({ ...v, why: v.out === "back" ? why : null }));
  const s = stateOf({ issues: [working(5, { step: 0 }), done(10)], work: works(said(wayOf(10, ["0 32 21 on", "1 21 12 back", "0 12 11 on", "1 11 10.2 on", "2 10.2 10 on"])), said(wayOf(5, ["0 9 6 on", "1 6 4 back", "0 4 now"]))) });
  const { says, html } = at(s, "#/line/default"), labels = [...html.matchAll(/aria-label="([^"]*)"/g)].map(([, label]) => label.replaceAll("\u00a0", " "));
  assert.match(says, /Did not pass lately .*Dates before 1970 are refused\. Title 5 sent back, 4 min ago Dates before 1970 are refused\. Title 10 sent back, 12 min ago/);
  const both = floor([working(5, on("website", { step: 0 }))], said(wayOf(5, ["0 9 6 on", "1 6 4 back", "0 4 now"], { line: "website" })));
  assert.match(at(both, "#/lines").says, /Implement Title 5 Sent back by Review ?: Dates before 1970 are refused\./, "where all Lines stand side by side");
  for (const label of ["Review: Title 10, my-app. 9 min, until 11:48. Sent back: Dates before 1970 are refused.", "Implement: Title 10, my-app. 1 min, until 11:49. Sent back by Review: Dates before 1970 are refused."]) assert.ok(labels.includes(label), label);
  for (const n of [5, 10]) assert.match(at(s, `#/i/#${n}`).says, /Review, .*Sent back: Dates before 1970 are refused\./, `#${n}`);
});

test("every issue that stands on a Line is on its page by name, with what it waits for, whether a station has worked on it or not", () => {
  const asks = question(1, {}, { since: min(1), begun: min(30) }), begins = failed(4, { since: min(9), step: 0 }), moves = working(5, { step: 1 });
  const page = (issues, work) => at(stateOf({ projects: [project("my-app")], issues, work }), "#/line/default");
  const hours = page([asks, begins, moves], wayOf(5, ["0 20 8 on", "1 8 now"])); // no record has a visit of the first two
  for (const says of [hours.says, hours.phone]) assert.match(says, /3 on it now .*Review Title 5 8 min .*At Implement Title 1 Question, 1 min Title 4 Did not work, 9 min/);
  assert.match(page([asks, begins, moves], wayOf(5, ["0 8 now"])).says, /Implement Title 5 .*Also at Implement Title 1 Question, 1 min Title 4 Did not work, 9 min/, "beside the one in the hours");
  assert.match(page([asks, moves], []).says, /On It Now .*Nothing moved in the last 24 hours\. At Implement Title 1 Question, 1 min At Review Title 5/, "where there are no hours to draw");

  const many = Array.from({ length: 20 }, (_, k) => failed(k + 20, { since: min(k + 20), begun: min(k + 40), step: 0 }));
  const { html, says } = page([...many, begins, moves], works(wayOf(5, ["0 20 8 on", "1 8 now"]), ...many.map((i) => wayOf(i.n, [`0 ${i.n + 20} ${i.n} failed`]))));
  for (const i of [...many, begins]) assert.match(says, new RegExp(`${i.title} Did not work, `), i.title);
  const [, to] = /data-do="jump" data-to="([^"]*)"[^>]*><b class="waits">20 more wait for you</.exec(html);
  assert.ok(html.split(`data-key="${to}"`)[1].includes("Title 4<"), "the count leads to them");
});

test("the record of a Line in words: each group once, and none that nothing is in", () => {
  const way = (n, visits, more) => wayOf(n, visits, { key: null, ...more }), end = ["1 40 30 on", "2 30 29 on"], fine = (n) => way(n, ["0 50 40 on", ...end]);
  const again = (n) => way(n, ["0 60 50 on", "1 50 45 back", "0 45 40 on", ...end]), asked = (n) => way(n, ["0 60 55 asked", "0w 55 45 on", "0 45 40 on", ...end]), bad = (n) => way(n, ["0 50 40 failed"]);
  const says = (...all) => /(?:Of the|All of the|The) last .*?\.|No change .*?\./.exec(at(stateOf({ issues: [], work: works(...all) }), "#/line/default").says)?.[0];
  assert.equal(says(...[1, 2, 3, 4].map(fine), again(5), again(6), asked(7), bad(8)), "Of the last 8, 4 went straight through, 2 needed another try, 1 needed your answer, and 1 did not work.");
  assert.equal(says(fine(1), asked(2)), "Of the last 2, 1 went straight through, and 1 needed your answer.");
  assert.equal(says(fine(1), fine(2), fine(3)), "All of the last 3 went straight through.");
  assert.deepEqual([fine(1), again(1), asked(1), bad(1)].map((x) => says(x)), ["The last issue went straight through.", "The last issue needed another try.", "The last issue needed your answer.", "The last issue did not work."]);
  assert.equal(says(way(1, ["0 60 50 nothing"])), "No change came off this Line yet.", "one that needed none is no part of it");
});

test("what did not pass a station lately: a Run that failed while it waited did not work, and nobody sent it back", () => {
  const says = (visits) => at(stateOf({ issues: [], work: wayOf(4, visits, { key: null }) }), "#/line/default").says;
  assert.match(says(["0 30 20 on", "1 20 10 asked", "1w 10 4 failed"]), /Did not pass lately .*Title 4 did not work, 4 min ago/);
  assert.match(says(["0 30 20 on", "1 20 10 asked", "1w 10 4 back", "0 4 3 on", "1 3 2 on", "2 2 1 on"]), /Did not pass lately .*Title 4 went back after your answer, 4 min ago/);
});

test("how long an issue is at its station: all of it that was worked, without the wait, and late only by that", () => {
  const steps = STEPS.map((x) => ({ ...x, usual: x.own ? 1 : 10, long: x.own ? 2 : 20, again: { usual: 2, long: 5 } })), i = working(5, { step: 0, since: min(200), begun: min(200), stepSince: min(3) });
  const page = (visits, hash) => at(stateOf({ issues: [i, queued(6)], lines: [line("default", { steps })], work: wayOf(5, visits) }), hash).says.replaceAll("\u00a0", " ");
  const asked = ["0 200 180 asked", "0w 180 3 on", "0 3 now"], quick = ["0 200 197 asked", "0w 197 3 on", "0 3 now"];
  for (const [hash, late] of [["#/line/default", /Title 5 23 min, usually 10 min/], ["#/i/#5", /Implement, now 23 min, usually 10 min/], ["#/", /Title 5 23 min, usually 10 min/]]) assert.match(page(asked, hash), late, hash);
  for (const [hash, fine] of [["#/line/default", /Title 5 6 min/], ["#/i/#5", /Implement, now 6 min/], ["#/", /Title 5 .*About 15 min left/]]) { assert.match(page(quick, hash), fine, hash); assert.doesNotMatch(page(quick, hash), /usually|Longer than usual/, hash); }
  const over = ["0 12 now"], back = ["0 90 80 on", "1 80 70 back", "0 6 now"];
  for (const [hash, fine] of [["#/line/default", /Title 5 12 min/], ["#/i/#5", /Implement, now 12 min/], ["#/", /Title 5 .*At least 11 min left/]]) { assert.match(page(over, hash), fine, hash); assert.doesNotMatch(page(over, hash), /usually|Longer than usual/, `more than usual is not long yet: ${hash}`); }
  for (const [hash, late] of [["#/line/default", /Title 5 .*Sent back by Review.*6 min, usually 2 min/], ["#/i/#5", /Implement, now 6 min, usually 2 min/], ["#/", /Title 5 .*6 min, usually 2 min/]]) assert.match(page(back, hash), late, `a repair is measured by repairs: ${hash}`);
});

test("a change to a Line is asked for as an issue of SIA itself; where the home has no place for that, it says so and offers nothing", () => {
  const offer = /data-do="ask"[^>]*data-line="website"[^>]*>Ask for a Change to This Line…</, page = (more) => at(floor([], [], more), "#/line/website");
  assert.match(page().html, offer);
  const none = page({ projects: [PAGES["my-app"], PAGES.other] });
  assert.doesNotMatch(none.html, offer);
  assert.match(none.says, /A change to this Line is an issue for SIA itself, and this home has no place for those\./);
  const show = page({ projects: [{ ...PAGES["my-app"], can: [] }], home: { command: null, setup: null, local: null, viewOnly: "Look only." } });
  assert.doesNotMatch(show.says, /change to this Line/i);
  const nobody = stateOf({ lines: [line("unknown", { name: "Line not known", steps: [], unsure: "SIA's data does not describe the Line of this work." })], projects: Object.values(PAGES), issues: [] });
  assert.doesNotMatch(at(nobody, "#/line/unknown").html, /data-line=/, "nobody can change a Line that is not known");
});

test("the sheet for a Line's change names the Line, says what makes the change, and SIA gets it with the name", () => {
  const s = floor([], []), a = { text: "Look at the page on a phone too.", project: SIA_ITSELF, line: { id: "website", name: "Website" } }, html = sound(over.ask(s, uiOf("#/", { ask: { id: "a", ...a } })));
  assert.match(words(html), /Ask for a Change to “Website” .*For SIA itself The change goes over the Line Website, SIA itself, like any other\. .*In short Website: Look at the page on a phone too/);
  assert.doesNotMatch(html, /data-in="askProject"/);
  const title = (more) => over.asking(s, { ...a, ...more }).title, wrote = (title) => ({ talk: [{ text: a.text }, { title, body: "The Website is slow." }] });
  assert.equal(title(), "Website: Look at the page on a phone too");
  assert.equal(over.asking(s, { text: a.text, project: "my-app" }).title, "Look at the page on a phone too");
  assert.equal(title({ line: { id: "forms", name: "forms" }, text: "The forms of the office" }), "forms: The forms of the office", "the same word in the wish does not name the Line");
  assert.equal(title({ text: "Website changes need a phone" }), "Website: Website changes need a phone");
  const all = [{ title: "Mine" }, { title: "Website: Mine" }, wrote("Mine"), wrote("Website: Mine")];
  assert.deepEqual(all.map(title), all.map(() => "Website: Mine"), "also in front of what the person or SIA wrote, and once");
  for (const more of all) assert.match(words(over.ask(s, uiOf("#/", { ask: { id: "a", ...a, ...more } }))), /In short Website: Mine (Done when|The issue)/, "what will be sent is in sight");
  assert.match(words(over.ask(s, uiOf("#/", { ask: { id: "b", text: "", project: "" }, asides: [{ id: "a", ...a }] }))), /You did not send “Look at the page on a phone too\.” yet/);
});

test("the finder has Lines too, and who types the name of one gets it first", () => {
  const groups = (text) => over.found(floor([working(2, on("website", { title: "Website is slow" }))], []), uiOf("#/", { find: { text, pick: null } })).map(([name, xs]) => [name, xs.map((h) => h.go ?? h.act)]);
  assert.deepEqual(groups("texts")[0], ["Lines", ["#/line/texts"]]);
  assert.deepEqual(groups("website").slice(0, 2), [["Lines", ["#/line/website", "#/line/own"]], ["Issues", ["#/i/%232"]]]);
  assert.ok(!groups("").some(([name]) => name === "Lines"));
});

test("no agent, no reviewer and no program stands in a text, but the programs once in SIA's menu", () => {
  const names = /\b(agents?|reviewers?|keeper|Cursor|Claude|Codex|OpenCode)\b/i;
  const busy = stateOf({ here: { "#5": news({ going: [step("other", 1, "Agent")], last: [step("guide", 2, "claude-code"), step("other", 3, "Codex")] }) } });
  for (const s of [stateOf(), busy, floor([working(2, on("website"))], []), empty()]) for (const hash of VIEWS) assert.doesNotMatch(at(s, hash).says, names, hash);
  for (const sheet of ["ask", "finder", "help", "connect", "goal", "takeOff", "stop"]) assert.doesNotMatch(words(over[sheet](stateOf(), uiOf())), names, sheet);
  const menu = words(over.POPS.app(stateOf(), uiOf()));
  assert.match(menu, /Runs on Cursor, 40% of its plan used, renews 18:00 Runs on Claude Code/);
  assert.deepEqual([menu.match(/Cursor/g).length, menu.match(/Claude Code/g).length], [1, 1]);
  for (const settings of [{ programs: null, plan: null }, { programs: [], plan: null }]) assert.doesNotMatch(words(over.POPS.app(stateOf({ settings: { ...stateOf().settings, ...settings } }), uiOf())), /Runs on/);
});

// ---------- an issue ----------

test("a question: its choices in full, and own words only where SIA takes them", () => {
  const page = at(stateOf(), "#/i/#1");
  assert.match(page.says, /Which format\? Both are easy\. Text JSON Or in your own words Answer/);
  const yesNo = at(stateOf(), "#/i/#2");
  assert.match(yesNo.html, /data-do="refuse"[^>]*><b>Do not start it…/);
  assert.doesNotMatch(yesNo.html, /id="own"/);
});

test("a question that takes no answer here says what one can do", () => {
  const page = (i) => at(stateOf({ issues: [i] }), `#/i/#${i.n}`);
  assert.match(page(question(1, { options: [], item: null }, { can: [] })).says, /SIA takes no answer to this here\. You can only read it\./);
  assert.match(page(question(1, { options: [], item: null }, { can: [], url: "https://github.com/me/x/issues/1" })).says, /You can open it on GitHub\./);
});

test("of a pull request that waits to be merged the page says whether it still goes in, and how its checks on GitHub ended", () => {
  const says = (more) => { const s = stateOf({ issues: [review(1, { text: "SIA left pull request #12 to you to merge.", pull: { name: "pull request #12", url: "https://github.com/me/my-app/pull/12", fits: true, checks: null, ...more } })] }); return [at(s, "#/i/#1").says, at(s, "#/").says]; };
  const [page, today] = says({ fits: false, checks: { says: "failed", failed: ["build", "lint", "", "docs", "deploy", "e2e"] } });
  assert.match(page, /Does not merge any more Something else went in at the same place since\. GitHub shows where\. Its checks on GitHub failed build, lint, docs and 2 more\. Passed/, "above what speaks for it");
  assert.match(today, /Does not merge any more, its checks on GitHub failed, all 12 tests passed/);
  assert.match(says({ checks: { says: "failed", failed: ["build", "lint"] } })[0], /Its checks on GitHub failed build and lint\. Passed/);
  assert.match(says({ checks: { says: "failed", failed: [] } })[0], /Its checks on GitHub failed Passed/, "GitHub did not say which");
  for (const [word, line] of [["passed", "Its checks on GitHub passed"], ["running", "Its checks on GitHub are not over"], ["unread", "Not known what its checks on GitHub say"]]) {
    const [on, over] = says({ checks: { says: word, failed: [] } });
    assert.ok(on.includes(line), on);
    assert.match(over, / All 12 tests passed/, "nothing against it");
  }
  for (const checks of [null, { says: "none", failed: [] }]) for (const text of says({ fits: null, checks })) assert.doesNotMatch(text, /checks on GitHub|merge any more/);
});

test("a finished change: what speaks against it and what nobody knows stand above what speaks for it", () => {
  assert.match(at(stateOf(), "#/i/#3").says, /The list is sorted by date\..*Passed Review All 12 tests passed 1 test is new, for this change\. The change itself Pull request 7/);
  const bare = at(stateOf({ issues: [review(3, {}, { result: null, review: null })], work: null }), "#/i/#3").says;
  assert.match(bare, /No test results.*Not known what is left open/);
  assert.doesNotMatch(bare, /passed/);
  assert.match(at(stateOf({ issues: [review(3, {}, { result: { ...review(3).result, tests: { passed: 5, failed: 2, added: null }, care: "Nothing was tried on a phone." }, touches: "SIA's own Kernel" })] }), "#/i/#3").says, /Left open Nothing was tried on a phone\. Touches SIA's own Kernel .*2 tests failed, 5 passed/);
  const one = (failed) => at(stateOf({ issues: [review(3, {}, { result: { ...review(3).result, tests: { passed: 1, failed, added: 1 } } })] }), "#/i/#3").says;
  for (const failed of [null, 0]) assert.match(one(failed), /Passed Review 1 test passed 1 test is new, for this change\./);
  assert.match(one(1), /1 test failed, 1 passed/);
});

test("a change to SIA itself is decided in a terminal, and one button shows the command", () => {
  const i = review(3, { pull: null }, { can: [] }), s = stateOf({ issues: [i] });
  assert.ok(button(at(s, "#/i/#3").html, "How to Decide…"));
  assert.match(sound(over.POPS.type(s, uiOf(), { id: "#3" })), /<code>sia --home ~\/sia-home kernel-pending<\/code>/);
});

test("a yes to a suggestion and another try take one click", () => {
  const s = stateOf({ issues: [suggested(8), failed(4)] }), page = (n) => at(s, `#/i/#${n}`);
  assert.match(button(page(8).html, "Do It"), /data-do="accept"/);
  assert.match(page(4).says, /Try Again Or say what it should do instead Try This/);
  for (const n of [4, 8]) assert.doesNotMatch(page(n).says, /terminal/);
});

test("one that did not work says that a new try begins with its change, once Review had judged that", () => {
  const says = (need) => at(stateOf({ issues: [failed(4, { files: null, filesWhole: null, need: { ...failed(4).need, ...need } })] }), "#/i/#4").says;
  assert.match(says({ handsOn: true }), /Nothing of this went in\. SIA kept the change, and a new try begins with it\. /);
  assert.match(says({}), /Nothing of this went in\. (?!SIA kept)/);
});

test("one that did not work says the same thing once, however often it happened", () => {
  const ran = (seconds) => `The tests did not pass with this change.\n\nThey printed: Ran 5 tests in ${seconds}s FAILED`, says = (need) => at(stateOf({ issues: [failed(4, { need: { ...failed(4).need, ...need } })] }), "#/i/#4");
  const same = says({ text: ran("0.002"), tried: [ran("0.001"), ran("0.000"), ran("0.001")] });
  assert.match(same.html, /class="text lead [^"]*" data-key="tq#4"><p>The tests did not pass with this change\.<\/p><\/div><div class="text why [^"]*"[^>]*><p>They printed: Ran 5 tests in 0\.002s FAILED<\/p>/, "the sentence leads, and the rest stands below it");
  assert.match(same.says, /What It Tried The 3 tries before this one ended the same way\./, "how long the tests took makes no other reason of it");
  assert.match(says({ text: ran("0.002"), tried: [ran("0.001").replace("FAILED", "ERROR")] }).says, /What It Tried The tests did not pass with this change\. They printed: Ran 5 tests in 0\.001s ERROR/, "what they printed then was something else");
  const other = says({ text: "test_case_7: expected 200, got 500", tried: ["test_case_1: expected 200, got 404", "test_case_2: expected 200, got 403"] }).says;
  assert.match(other, /What It Tried test_case_1: expected 200, got 404 test_case_2: expected 200, got 403/, "another test, and another answer");
  assert.match(says({ text: "No room.", tried: ["No room."] }).says, /What It Tried The try before this one ended the same way\./);
  assert.match(says({ text: "No room.", tried: ["No room.", "No room."] }).says, /What It Tried The 2 tries before this one ended the same way\./);
  assert.match(says({ text: "No room.", tried: ["No answer.", "No room.", "No room."] }).says, /What It Tried No answer\. No room\. 2 times/);
  assert.match(says({ text: null, tried: [] }).says, /SIA did not record why\./);
});

test("one that did not work says what was in the person's folder before, and which of their words that try had", () => {
  const page = (need, added = []) => at(stateOf({ issues: [failed(4, { added, need: { ...failed(4).need, ...need } })] }), "#/i/#4").says;
  assert.match(page({ byHand: 1 }), /1 file in your folder was changed by hand\. SIA’s change has to go with that\. If what you asked for does not, say which of the two counts\. Try Again/);
  assert.match(page({ byHand: 3 }), /3 files in your folder were changed by hand/);
  assert.doesNotMatch(page({}), /changed by hand|had your words/);
  const twice = page({}, [{ by: "sia", says: "Small." }, { by: "you", says: "Keep the order." }, { by: "you", says: "The new order counts. Change the test for it." }]);
  assert.match(twice, /This try had your words: “The new order counts\. Change the test for it\.” Try Again/);
  assert.match(twice, /What SIA Proposed What 4 is about\. What SIA Added With Its Yes Small\. What You Added Keep the order\. What You Added The new order counts\. Change the test for it\./);
});

test("what SIA tries once more by itself says why the last try did not work, and asks nothing", () => {
  const last = { lastTry: { why: "Review did not pass it: the list is in the old order.", handsOn: true } }, page = (i) => at(stateOf({ issues: [i] }), "#/i/#4");
  const next = "The last try did not work. The next one begins with the change that it made. If that does not work either, SIA asks you. Review did not pass it: the list is in the old order.";
  assert.ok(page(queued(4, last)).says.includes(`SIA tries this once more by itself ${next}`));
  assert.ok(page(working(4, last)).says.includes("SIA tries this once more by itself The last try did not work. This one began with the change that it made. If this one does not work either, SIA asks you. Review"));
  assert.ok(page(queued(4, { lastTry: { why: null, handsOn: false } })).says.includes("The last try did not work. If that does not work either, SIA asks you."));
  for (const i of [queued(4), working(4)]) assert.doesNotMatch(page(i).says, /last try/);
});

test("each list of what is in line says which one is one more try of SIA's own, unless that waits for something else", () => {
  const says = (hash, more) => at(stateOf({ issues: [queued(4, more)] }), hash).says, last = { lastTry: { why: "Review did not pass it.", handsOn: true } }, waits = { ...last, waitsFor: "Waits for #3" };
  for (const [hash, again, waiting, plain] of [
    ["#/next", "Title 4 my-app. One more try", "Title 4 my-app. Waits for #3", "Title 4 my-app"],
    ["#/", "Title 4 my-app, one more try", "Title 4 my-app, waits for #3", "Title 4 my-app"],
    ["#/p/my-app", "Title 4 One more try, number 1 in line", "Title 4 Waits for #3", "Title 4 Number 1 in line"],
  ]) {
    assert.ok(says(hash, last).includes(again), hash);
    assert.ok(says(hash, waits).includes(waiting), hash);
    assert.ok(says(hash, {}).includes(plain) && !/one more try/i.test(says(hash, {})), hash);
  }
});

test("a Run that stands part-way is stopped, and goes on without words or by its command", () => {
  const can = failed(4, { can: ["retry", "drop"], partWay: 315 }), not = failed(4, { can: ["drop"], partWay: 315 });
  assert.match(at(stateOf({ issues: [can] }), "#/i/#4").says, /Stopped my-app.*The check failed: 3 tests\. Go On /);
  assert.doesNotMatch(at(stateOf({ issues: [can] }), "#/").says, /did not work/i);
  assert.doesNotMatch(at(stateOf({ issues: [can] }), "#/i/#4").html, /id="own"/);
  assert.match(over.POPS.type(stateOf({ issues: [not] }), uiOf(), { id: "#4" }), /<code>sia --home ~\/sia-home resume 315<\/code>/);
  assert.match(at(stateOf({ issues: [not] }), "#/i/#4").says, /SIA goes on with this from a terminal\. The page shows it a few seconds later\. sia --home ~\/sia-home resume 315 Copy/);
});

test("while SIA does not run, a Run that stands part-way asks for the start, and for no command", () => {
  const still = (issue, home = {}) => { const s = stateOf(); return stateOf({ issues: [issue], settings: { ...s.settings, running: false }, home: { ...s.home, ...home } }); };
  const failing = failed(4, { can: ["drop"], partWay: 315 }), held = suggested(4, { can: ["drop"], partWay: 315, held: stateOf().now - 5000 });
  for (const i of [failing, held]) {
    const { says } = at(still(i), "#/i/#4");
    assert.match(says, /Start SIA first\. Then it can go on with this here\./);
    assert.doesNotMatch(says, /terminal|resume 315|Go On/);
    assert.match(at(still(i, { viewOnly: "It belongs to somebody else." }), "#/i/#4").says, /resume 315/, "here nothing starts it");
  }
  const ended = at(still(failed(4)), "#/i/#4").says;
  assert.match(ended, /Try Again/, "one that ended is tried again whether SIA runs or not");
  assert.doesNotMatch(ended, /Start SIA first/);
});

test("what is just so says so, and never asks to wait a moment", () => {
  const s = stateOf({ issues: [question(1, { options: [], item: null }, { can: [], since: stateOf().now - 5000 })] });
  assert.match(at(s, "#/i/#1").says, /waits for under a minute/);
  assert.match(at(s, "#/").says, /just now/);
});

test("why SIA proposes something stands under its title, and is not said again below", () => {
  const ask = "## Why\nTwo people asked for it.\n\n## Deliverable\nA list by date.", from = { ...suggested(8).from, who: "sia", why: "SIA chose it as its next work.", says: "Two people asked for it." };
  const says = (i) => at(stateOf({ issues: [i] }), "#/i/#8").says.split("Two people asked for it.");
  const [, after, ...more] = says(suggested(8, { ask, from }));
  assert.deepEqual([more, /What SIA Proposed Deliverable A list by date\./.test(after)], [[], true]);
  assert.match(at(stateOf({ issues: [suggested(8, { ask, from })] }), "#/next").says, /Title 8 Two people asked for it/);
  assert.equal(says(queued(8, { ask, from })).length, 2, "it is there also once it is approved");
});

test("an issue says where its worktree began, the first files that are different in it, how many more, and where it is, and has no other list of them", () => {
  const files = ["changed a/1.js", "new a/2.js", "deleted a/3.js", "changed a/4.js", "changed a/5.js", "new a/6.js"].map((f) => { const [kind, path] = f.split(" "); return { kind, path, plus: null, minus: null, what: null, diff: null }; });
  const page = (i, worktrees = [copy(5, { changed: 6 })], more = {}, ui) => at(stateOf({ projects: [project("my-app", { worktrees, ...more })], issues: [{ files, filesWhole: true, ...i }] }), `#/i/${i.key}`, ui).says, FOLDER = "/home/me/sia-home/work/a-0005/impl", READ = "Read what is there, but start nothing, and no git either: it could run as you.";
  const first = "a/1.js a/2.js New a/3.js Deleted a/4.js", i = working(5, { files, filesWhole: true });
  assert.ok(page(i).includes(`Its worktree From main, 6 files changed so far. ${first} Show 2 More ${FOLDER} ${READ}`), page(i));
  assert.ok(page(i, undefined, {}, { open: new Set(["files#5"]) }).includes(`${first} a/5.js a/6.js New ${FOLDER}`), "all of them, when they are asked for");
  assert.match(page({ ...i, filesWhole: false }, [copy(5, { changed: 412 })]), /412 files changed so far\. .* Show 2 More More are different than can be named here\. \/home/);
  assert.match(page({ ...i, files: null, filesWhole: null }, [copy(5, { from: "version 384", changed: null })]), /Its worktree From version 384, not known what changed\. \/home/);
  assert.match(page({ ...i, files: [] }, [copy(5, { from: null, changed: 0 })]), /Its worktree Nothing changed yet\. \/home/);
  assert.doesNotMatch(at(stateOf({ issues: [working(5, { files: [] })] }), "#/i/#5").html, /class="touched"/, "no list with nothing in it");
  for (const other of [question(5, {}, { files, filesWhole: true }), failed(5, { files, filesWhole: true }), suggested(5, { files, filesWhole: true }), i]) {
    assert.match(page(other), /Its worktree From main, 6 files changed so far/, other.state);
    assert.doesNotMatch(page(other), /changed files/, "they stand there once");
    assert.match(page(other, null), /6 changed files/, "where nobody saw a worktree they have their own list");
    assert.doesNotMatch(page(other, null), /Its worktree/);
  }
  const plain = [i, failed(5, { files, filesWhole: true })].map((x) => page(x, undefined, { saves: true }));
  for (const says of plain) { assert.match(says, /Its own copy 6 files changed so far\. a\/1\.js/, "who lets SIA save the versions has no git of their own"); assert.doesNotMatch(says, /worktree|branch|commit|\bgit\b/i); }
});

test("an issue in work shows its stations, what happens at the one it is at, and where its copy is; a dropped one can come back", () => {
  assert.match(at(stateOf(), "#/i/#5").says, /Implement, now 8 min Is at Implement.*Review, to come Deliver, to come Asks you first\. Started 8 min ago On Default Line, an issue usually takes 12 min\..*Its worktree From main, 1 file changed so far\. src\/list\.js \/work\/my-app\/a-0005 Read what is there, but start nothing, and no git either: it could run as you\./);
  assert.ok(button(at(stateOf(), "#/i/#11").html, "Bring Back"));
  assert.match(at(stateOf({ issues: [working(5, { line: "none", since: null })] }), "#/i/#5").says, /SIA’s data does not say which station it is at\./);
  const begun = (since) => at(stateOf({ issues: [working(5, { since })] }), "#/i/#5").says;
  assert.match(begun(NOW - 20_000), /Started just now On Default Line, /);
  assert.match(at(stateOf({ issues: [working(5, { since: NOW - 20_000 })] }), "#/p/my-app").says, /Worktrees .* Title 5 .*Started just now/);
  assert.doesNotMatch(begun(NOW - 20_000), /[Uu]nder a minute/, "that reads like how long it takes");
  assert.doesNotMatch(begun(null), /Started/);
});

test("Today says what goes on at each station and what it uses, and nothing where nothing is known", () => {
  const row = (here, i = {}, more = {}) => /<ul class="nows".*?<\/li>/s.exec(at(stateOf({ here, issues: [working(5, i), queued(6)], ...more }), "#/").html)[0], says = (...x) => words(row(...x)), plain = "Implement Title 5 8 min 84 tokens a second";
  const goes = (more) => says({ "#5": news(more) }).slice("Implement Title 5 8 min 84 tokens a second ".length).trim();
  assert.deepEqual([says({}), says({ "#6": news() })], [plain, plain]);
  assert.equal(goes(), "Running: Run the tests · 2 min.");
  assert.equal(goes({ going: [step("reads", 0, "src/app.js", "src/list.js")] }), "Reading src/app.js and 1 more.", "no time under a minute");
  assert.equal(goes({ going: [step("runs", 6, "Run the tests"), step("runs", 1, "Check the style"), step("reads", 0, "a.js")] }), "Running: Run the tests and 2 more · 6 min.", "the one that began first");
  assert.deepEqual([goes({ going: [], since: min(4) }), goes({ going: [], since: null }), goes({ going: [step("reads", null, "a.js")] })], ["Thinking for 4 min.", "Thinking.", "Reading a.js."]);
  assert.doesNotMatch(row({ "#5": news({ todo: PLAN }) }), /aria-live|role="status"|Write the failing test/);
  const uses = (runs) => says({}, {}, { meters: meters({ runs }) }).slice("Implement Title 5 8 min".length).trim();
  assert.deepEqual([{ "a-5": { tokens: 84, processor: 45 } }, { "a-5": { tokens: 0, processor: 12 } }, { "a-5": { tokens: 1, processor: null } }].map(uses), ["45% of the processor", "12% of the processor", "1 token a second"], "whichever says something");
  assert.deepEqual([{}, { "a-5": { tokens: null, processor: null } }, { "a-5": { tokens: 0, processor: 1 } }].map(uses), ["", "", ""], "never a 0 for what is not known or says nothing");
});

test("an issue at work: what goes on at its station, how far its plan is, and the last steps, the newest first", () => {
  const { html, says } = at(stateOf({ here: { "#5": news({ todo: PLAN, last: [step("guide", 9, "tdd"), step("reads", 7, "src/app.js", "src/list.js"), step("searches", 6, "roundsAt\\(|usualFor"), step("changes", 4, "src/list.js")] }) } }), "#/i/#5");
  assert.match(says, /Implement, now 8 min Is at Implement Running: Run the tests · 2 min Plan 1 of 3 done Write the failing test, done Fix the sort, now Say what changed, to come Last Steps 41 at this station so far 11:56 Changed src\/list\.js 11:54 Looked for “roundsAt” and “usualFor” roundsAt\\\(\|usualFor 11:53 Read src\/app\.js and src\/list\.js 11:51 Read the instructions Review, to come/);
  assert.doesNotMatch(html.split('data-key="now"')[1].split("Review")[0], /aria-live|role="status"/, "no step is read out");
  assert.doesNotMatch(at(stateOf(), "#/i/#5").says, /Plan|Last Steps/);
});

test("an issue at work: what else goes on stands above what is over, without a time that nobody knows, and no list that is not kept", () => {
  const of = (more) => inMain(at(stateOf({ here: { "#5": news(more) } }), "#/i/#5").html);
  assert.match(of({ going: [step("runs", 3, "Run the tests"), step("reads", 0, "a.js")], last: [step("runs", 5, "Check the style")] }), /Running: Run the tests and 1 more · 3 min Last Steps 41 at this station so far 12:00 Reading a\.js 11:55 Ran: Check the style Review/);
  assert.match(of({ going: [], since: null, last: [step("runs", null)] }), /Is at Implement Thinking Last Steps 41 at this station so far Ran a command Review/);
  assert.match(of({ steps: 0, going: [], since: min(1), last: [], todo: PLAN }), /Thinking for 1 min Plan 1 of 3 done .* Say what changed, to come Review/);
  assert.match(inMain(at(stateOf({ here: { "#5": news() }, issues: [working(5, { line: "none", since: null })], work: [] }), "#/i/#5").html), /does not say which station it is at\..*Running: Run the tests/);
});

test("of a long plan the part around the entry that it is at is in sight, and all of it with one click", () => {
  const todo = Array.from({ length: 20 }, (_, k) => ({ text: `Entry ${k + 1}.`, state: k < 11 ? "done" : k === 11 ? "now" : "later" })), s = stateOf({ here: { "#5": news({ todo }) } });
  const shown = (more) => at(s, "#/i/#5", more).says.match(/Entry \d+/g).map((x) => Number(x.slice(6)));
  assert.deepEqual(shown(), [11, 12, 13, 14, 15, 16, 17]);
  assert.match(at(s, "#/i/#5").says, /Plan 11 of 20 done .* Show All 20/);
  assert.equal(shown({ open: new Set(["plan#5"]) }).length, 20);
});

test("only an issue that is in work and moves has news of its station", () => {
  const here = Object.fromEntries(Array.from({ length: 11 }, (_, k) => [`#${k + 1}`, news({ todo: PLAN })]));
  for (const n of [1, 2, 3, 4, 6, 7, 8, 9, 10, 11]) assert.doesNotMatch(at(stateOf({ here }), `#/i/#${n}`).says, /Running: Run the tests|Last Steps/, `#${n}`);
  const still = stateOf({ here, settings: { ...stateOf().settings, stopped: { why: "The plan of Cursor is used up.", until: "18:00" } } });
  for (const hash of ["#/", "#/i/#5"]) assert.doesNotMatch(at(still, hash).says, /Running: Run the tests|Last Steps/, hash);
});

test("very long texts fold or step down, and are never cut where somebody decides", () => {
  const long = `${"Everybody who has many entries waits for the list. ".repeat(60)}The end.`, i = question(1, { text: long, options: [long, "No"], why: long, whole: `${long}\n${long}` }, { title: long, ask: long });
  const { html, says } = at(stateOf({ issues: [i] }), "#/i/#1");
  assert.match(html, /<h1 tabindex="-1" class="long">/);
  assert.equal(says.match(/The end\./g).length >= 4, true, "all of each text is on the page, folded or not");
  assert.match(html, /Read All, about \d+ minutes/);
  for (const hash of VIEWS) at(stateOf({ issues: [i, review(3, {}, { title: long, result: { ...review(3).result, says: long, care: long } }), failed(4, { title: long }), working(5, { title: long }), queued(6, { title: long }), suggested(8, { title: long }), done(10, { title: long })], projects: [project("my-app", { goal: { text: long, repo: null, groups: [], conditions: [] } })] }), hash);
  const name = "paper-forms-to-web-pages-for-every-office-in-the-whole-country", steps = Array.from({ length: 9 }, (_, k) => ({ ...STEPS[k % 3], id: `s${k}`, name: `${name} ${k}`, does: long }));
  const s = stateOf({ projects: [project("my-app"), project("other", { lines: ["texts"] })], lines: [line("default", { name, what: long, steps }), line("texts", { what: "Short." })], issues: [failed(4, { title: long }), working(5, { title: long }), queued(6, { title: long }), done(10, { title: long })], work: works(wayOf(5, ["0 90 60 on", "1 60 50 back", "0 50 now"], { title: long, why: long }), wayOf(4, ["7 80 4 failed"], { title: long, why: long }), wayOf(10, ["0 40 30 on", "8 30 10 on"], { title: long })) });
  for (const hash of [...VIEWS, "#/line/texts"]) at(s, hash);
  const page = at(s, "#/line/default").html;
  assert.match(page, /<div class="title"><h1 tabindex="-1">[^<]*<\/h1><\/div>/, "the bar has one row, so what a Line is for stands in the page when it is long");
  assert.match(page, /<p class="intro">Everybody [^<]*The end\.<\/p>/);
  assert.match(at(s, "#/line/texts").html, /<small>Short\.<\/small><\/div>/);
});

// ---------- what SIA wrote ----------

test("a block of code that nobody closed keeps all that comes after it, and the words beside its mark stay", () => {
  assert.equal(md("Before\n```js\nlet a;\n\nThis deletes the list."), `<p>Before</p><p class="note">js</p><pre data-scroll tabindex="0">let a;\n\nThis deletes the list.</pre>`);
  assert.equal(md("```\na\n```\nAfter"), `<pre data-scroll tabindex="0">a</pre><p>After</p>`);
  for (const [text, kept] of [["```\na\n``` and this stays\nb", "and this stays"], ["```delete it all```", "delete it all"], ["````\n```\ninside\n```\n````\nafter", "inside"], ["│ ```sh\n│ rm -r list\nOnly SIA wrote this.", "rm -r list"]]) assert.ok(words(sound(md(text, true))).includes(kept), text);
  assert.match(md("````\n```\ninside\n```\n````\nafter"), /<\/pre><p>after<\/p>$/);
});

test("a numbered list keeps its numbers, whatever stands between them", () => {
  const numbers = (text) => [...md(text).matchAll(/<li value="(\d+)">/g)].map((m) => Number(m[1]));
  assert.deepEqual(numbers("1. One\n\n2. Two\n\n3. Three"), [1, 2, 3]);
  assert.deepEqual(numbers("4. Four\nmore of it\n5. Five\n- a dot\n7. Seven"), [4, 5, 7]);
  assert.match(readFileSync(new URL("../src/styles/app.css", import.meta.url), "utf8"), /\.tried li\[value\]::before \{ content: attr\(value\) "\."; \}/, "a browser shows the number of the text");
});

test("stars in a path are no bold type, and nothing of it gets lost", () => {
  for (const path of ["src/**/*.js", "**/*.md and **/*.js", "a**b**c", "2 ** 3 ** 4"]) assert.deepEqual([words(inline(path)), plain(path)], [path, path]);
  assert.equal(plain("**/*.js is what it changes"), "**/*.js is what it changes");
  assert.equal(inline("**Careful:** it runs `rm **/x` and (**this**)"), "<b>Careful:</b> it runs <code>rm **/x</code> and (<b>this</b>)");
  assert.equal(inline("**Run `npm test` first**"), "<b>Run <code>npm test</code> first</b>");
  assert.deepEqual([inline("一**重点**二"), plain("## **Bold** first\nand more"), plain("- > one")], ["一<b>重点</b>二", "Bold first and more", "one"]);
});

test("everything that a question says stands above its choices", () => {
  const text = asSiaAsks("Which format?\n\nBoth are easy.\n\nThe old files are deleted.\n\nChoices:\n- Text\n- JSON", "Run 712");
  const fromSia = (more) => askedBy({ n: 1, kind: "question", approval: null, marked: true, damaged: false, digest: "i1", triage: "", text, ...more });
  const above = (more, i = {}) => { const { html } = at(stateOf({ issues: [question(1, more, i)] }), "#/i/#1"), [head, rest] = html.split('<div class="choices"'); return { head: words(head), folds: /data-do="open" data-open="[wy]#1"/.test(head), rest: words(rest), html: head }; };
  const marked = above(fromSia({ triage: "I would take Text.\n\nJSON cannot be undone." }));
  for (const x of ["Which format?", "Both are easy", "The old files are deleted", "I would take Text", "JSON cannot be undone"]) assert.equal(marked.head.split(x).length, 2, `${x}: once`);
  assert.match(marked.rest, /About Your Answer Why you are asked: Run 712 cannot go on without your answer\. If you answer: .* Until you answer: Run 712 waits\. Waiting uses no time and no plan usage\./);
  assert.doesNotMatch(marked.head + marked.rest, /written by AI|Answer this question/, "the page has the title and the question already");
  const row = (triage) => words(at(stateOf({ issues: [question(1, fromSia({ triage, text: text.replace(/│ The old files are deleted\.\n│ \n/, "") }))] }), "#/").html.split('class="row wait')[1].split("</li>")[0]);
  assert.match(row(""), /Which format\? Both are easy\. Text JSON$/, "a short one is answered in its row");
  assert.match(row("I would take Text.\n\nJSON cannot be undone."), /Look at It$/);
  const plainer = above({ why: "Both are easy.\n\nThe old files are deleted.", whole: "Which format?\n\nBoth are easy.\n\nThe old files are deleted.\n\nChoices:\n- Text\n- JSON" });
  assert.match(plainer.head, /Both are easy\. The old files are deleted\./);
  assert.doesNotMatch(plainer.rest, /Both are easy/, "it is not there twice");
  assert.match(plainer.rest, /^.{0,200}Text JSON/);
  assert.match(above({ whole: "Which format?\n\nBoth are easy.\n\nThis deletes the old files:\n\nChoices:\n- Text\n- JSON" }).head, /This deletes the old files:/, "a line that ends like a heading says something too");
  assert.match(above({}, { ask: "The text of the Order." }).rest, /The text of the Order\./);
  const start = at(stateOf({ issues: [mayStart(2, { ask: `Why you are asked: SIA proposed it.${" Because it is slow.".repeat(12)} It deletes the old list.` })] }), "#/i/#2").html;
  assert.match(words(start.split('<div class="choices"')[0]), /What SIA Proposed .* It deletes the old list\./, "a yes starts all of it");
});

test("a question with a title has it as its headline, and nothing of the question is lost or stands there twice", () => {
  const said = '# Which word for nothing\n\nThe issue leaves one thing to you:\n\n- When a list is empty, shall it say **"Nothing"** or **"None"**?\n\nIt goes into the guide.\n\nChoices:\n- **"Nothing"**, as people say it\n- The word "None"';
  const { html } = at(stateOf({ issues: [question(1, askedBy({ n: 1, kind: "question", approval: null, marked: true, damaged: false, digest: "i1", triage: "", text: asSiaAsks(said) }))] }), "#/i/#1");
  const page = words(html.split("About Your Answer")[0]), places = said.split(/\n+/).filter((l) => l !== "Choices:").map((l) => plain(l)).map((x) => { assert.equal(page.split(x).length, 2, `once: ${x}`); return page.indexOf(x); });
  assert.deepEqual(places, places.toSorted((x, y) => x - y), "as it was written");
  assert.doesNotMatch(words(html), /The Whole Question/);
});

test("a text of about twenty lines stands whole above the choices, a longer one is folded with Read All above them", () => {
  const head = (lines) => { const why = Array.from({ length: lines }, (_, k) => `${k + 1}. A reason with a few words.`).join("\n"); return at(stateOf({ issues: [question(1, { why, whole: `Which format?\n\n${why}\n\nChoices:\n- Text\n- JSON` })] }), "#/i/#1").html.split('<div class="choices"')[0]; };
  assert.doesNotMatch(head(16), /Read All/);
  assert.match(head(30), /class="text +folded"[\s\S]*30[\s\S]*Read All/);
});

// ---------- what the person did ----------

const move = (more) => ({ id: 1, name: "answer", key: "#1", project: "my-app", title: "Title 1", text: "Text", at: NOW, due: NOW, phase: "failed", why: "SIA says no.", said: "Answered", result: null, made: null, url: "/api/waiting/answer", body: { n: 1, digest: "i1", text: "Text" }, was: question(1), ...more });

test("a move that did not reach SIA: on every page what and why, and the issue is back with the person's words", () => {
  const s = stateOf({}, { moves: [move()] });
  for (const hash of ["#/", "#/next", "#/i/#6"]) assert.match(at(s, hash).says, /Your answer on #1 did not reach SIA\. SIA says no\. Try Again Put Away/, hash);
  assert.match(at(s, "#/i/#1", { drafts: { [sawOf(s.issues[0])]: { text: "My own words" } } }).html, /id="own"[^>]*>My own words</);
  assert.match(at(s, "#/").says, /This did not reach SIA: SIA says no\./);
});

test("words to a question that is gone stand on every page, once, with a way to copy them", () => {
  const drafts = { gone: { text: "Text, <please>", name: "#1", asks: "Which format?" } }, waits = question(1), of = { [sawOf(waits)]: { text: "Text, <please>", name: "#1", asks: "Which format?" } };
  for (const hash of ["#/", "#/next", "#/i/#1"]) {
    const { says, html } = at(stateOf(), hash, { drafts });
    assert.match(says, /What you wrote was not sent\. It was for “Which format\?” on #1, which does not wait for you any more\. Text, <please> Copy Put Away/, hash);
    assert.equal([...html.matchAll(/<textarea[^>]*data-draft="gone"/g)].length, 1, hash);
  }
  assert.doesNotMatch(at(stateOf({ issues: [waits] }), "#/next", { drafts: of }).says, /What you wrote/, "its question still stands, and the words are in its field");
  const sent = move({ was: waits, wrote: "Text, <please>", body: { text: "Text, <please>" }, phase: "sending" }), s = (m) => stateOf({ issues: [working(1)] }, { moves: [m] });
  assert.doesNotMatch(at(s(sent), "#/", { drafts: of }).says, /What you wrote/, "they are on their way");
  const { says } = at(s({ ...sent, phase: "failed" }), "#/", { drafts: of });
  assert.match(says, /did not reach SIA\. SIA says no\. Put Away What you wrote was not sent/);
  assert.equal(says.split("Text, <please>").length, 2, "once");
  assert.doesNotMatch(at(unread(), "#/", { drafts }).says, /What you wrote/, "nothing is known yet");
});

test("a failed answer is offered again only for the question that it answered", () => {
  const says = (issues, more) => at(stateOf({ issues }, { moves: [move(more)] }), "#/").says;
  assert.match(says([question(1)]), /did not reach SIA\. SIA says no\. Try Again Put Away/);
  assert.match(says([question(1, { item: { ...question(1).need.item, digest: "another" } })]), /did not reach SIA\. SIA says no\. It said: “Text” Put Away/);
  assert.match(says([question(1)], { unknown: true }), /Your answer on #1 is not in SIA’s records\./);
});

test("a refused answer that nothing asks for any more is still there to read", () => {
  const { says, html } = at(stateOf({ issues: [working(1)] }, { moves: [move({ body: { text: "By <month>, please" } })] }), "#/next");
  assert.match(says, /did not reach SIA\. SIA says no\. It said: “By <month>, please” Put Away/);
  assert.doesNotMatch(html, /data-do="again"/);
});

test("a move of which nobody knows whether it arrived keeps the words, and offers nothing until it is known", () => {
  const s = stateOf({ issues: [question(1), queued(6)] }, { moves: [move({ phase: "unsure", why: "Whether SIA has it shows soon." })] });
  assert.match(at(s, "#/next").says, /Your answer.* may not have reached SIA\. Whether SIA has it shows soon\./);
  assert.doesNotMatch(at(s, "#/next").html, /data-do="again"/);
});

test("in the finder the chosen thing stays chosen, and when it is gone nothing is", () => {
  const s = stateOf(), hits = (x) => over.found(x, uiOf("#/")).flatMap(([, xs]) => xs), chosen = (x, pick) => /aria-selected="true"[^>]*>.*?<span>(.*?)<\/span>/.exec(over.finder(x, uiOf("#/", { find: { text: "", pick } })))?.[1];
  const pick = hits(s).find((h) => h.go === "#/i/%234" || /Title 4/.test(h.label)).id, fewer = stateOf({ issues: s.issues.filter((i) => i.key !== "#1") }), without = stateOf({ issues: s.issues.filter((i) => i.key !== "#4") });
  assert.deepEqual([chosen(s, pick), chosen(fewer, pick), chosen(without, pick)], ["Title 4", "Title 4", undefined]);
  assert.equal(new Set(hits(s).map((h) => h.id)).size, hits(s).length);
});

test("what was asked for and not sent opens again", () => {
  const s = stateOf({}, { moves: [move({ name: "ask", key: "ask:1", title: "Sort it", body: { title: "Sort it", body: "x" } })] });
  assert.match(at(s, "#/").says, /What you asked for, “Sort it”, did not reach SIA\. SIA says no\. Open It Again…/);
});

test("above every page: a login that does not work, with the command of this home, and work that SIA paused for one program of several", () => {
  const LOGIN = { name: "cursor", kind: "login", why: "The login of Cursor does not work: \"the key was refused\" (12:05)", until: null, settledBy: "cursor-login" };
  const FAILED = { name: "codex", kind: "failures", why: "The last 5 Runs with Codex all failed", until: null, settledBy: "unpause" };
  const and = (more) => stateOf({ settings: { ...stateOf().settings, ...more } });
  for (const hash of ["#/", "#/next", "#/lines", "#/p/my-app"]) {
    const { says, html } = at(and({ held: [LOGIN, FAILED] }), hash);
    assert.match(says, /The login of Cursor does not work: "the key was refused" \(12:05\)\. Type this in a terminal\. Once the login works, what waits for it goes on by itself\. ?sia --home ~\/sia-home cursor-login Copy/, hash);
    assert.match(says, /SIA paused a part of its work\. The last 5 tries with Codex did not work\. The rest goes on\. Start Again/, hash);
    assert.equal(html.match(/data-to="unpause"/g).length, 1, "a login is not repaired by starting again");
    assert.doesNotMatch(says, /SIA paused itself/);
  }
  const all = at(and({ held: [LOGIN, FAILED], paused: { by: "sia", since: null, why: FAILED.why } }), "#/").says;
  assert.match(all, /The login of Cursor does not work.*SIA paused itself\. Its last 5 tries did not work\. See why before you start it again\. What is in work goes on, and nothing new starts\. Start Again/);
  assert.doesNotMatch(all, /a part of its work/, "it is said once");
  assert.doesNotMatch(at(and({ held: [{ ...LOGIN, kind: "quota", settledBy: "" }] }), "#/").says, /The login of Cursor/, "what opens by itself is said only when everything waits for it");
});

test("up next says whether something starts in a moment, waits for a place, or waits for something else", () => {
  const says = (...issues) => at(stateOf({ issues }), "#/next").says, waits = { waitsFor: "Waits for #3" };
  assert.match(says(queued(6, waits), queued(7)), /A place is free\. The first one that waits for nothing starts in a moment\./);
  assert.match(says(queued(6, waits), queued(7, waits)), /A place is free, but each of these waits for something\./);
  assert.match(says(working(4), working(5), queued(6)), /2 at once\. The first one starts when a place is free\./);
});

test("how to try a finished change says to bring it in first, while the person's folder does not have it and can take it", () => {
  const first = /How to Try It Your folder does not have it yet\. Bring it in first\. /, says = (more, bring = toBring([1])) => at(stateOf({ issues: [done(1, more)], projects: [project("my-app", bring)] }), "#/i/#1").says;
  assert.match(says({ inFolder: false }), first);
  for (const more of [{ inFolder: true }, { inFolder: null }, { inFolder: null, leftOut: true }]) assert.match(says(more), /How to Try It (?!Your folder)/);
  assert.match(says({ inFolder: false, stuck: true }, toBring([], { stuck: [stuck(1, "a.js")] })), /How to Try It (?!Your folder)/);
});

test("who has no git of their own reads where a picture for a wish has to be, and nobody else does", () => {
  const sheet = (more) => words(over.ask(stateOf({ projects: [project("my-app", more)] }), uiOf("#/", { ask: { id: "a", text: "A photo", project: "my-app" } })));
  assert.match(sheet({ saves: true }), /SIA works with what is in your folder\. A picture or a file for this has to be in there first\./);
  for (const more of [{ saves: false }, { saves: null }, {}]) assert.doesNotMatch(sheet(more), /has to be in there first/);
});

test("above every page: why SIA paused itself after failures, in words that need no number of a Run", () => {
  const says = (why, held) => at(stateOf({ settings: { ...stateOf().settings, ...(held ? { held: [{ name: "x", kind: "failures", why, until: null, settledBy: "unpause" }] } : { paused: { by: "sia", since: null, why } }) } }), "#/").says;
  const all = "the last 5 Runs with Claude Code (Runs 2, 3, 4, 5, 6) all failed", lost = `${all} or stopped without their model service`;
  assert.match(says(all), /SIA paused itself\. Its last 5 tries did not work\. See why before you start it again\. What is in work goes on/);
  assert.match(says(lost), /SIA paused itself\. Its last 5 tries did not work or lost their connection to the model\. It goes on by itself once one of them works\. What is in work goes on/);
  assert.match(says(all, true), /SIA paused a part of its work\. The last 5 tries with Claude Code did not work\. The rest goes on/);
  const one = "The last 1 Runs with Claude Code (Runs 6) all failed"; // where the home is set to pause after one
  assert.match(says(one), /SIA paused itself\. Its last try did not work\. See why/);
  assert.match(says(one, true), /The last try with Claude Code did not work\. The rest goes on/);
  assert.match(says(lost, true), /The last 5 tries with Claude Code did not work or lost their connection to the model\. It goes on by itself once one of them works\. The rest goes on/);
  assert.match(says("The last two of its own picks failed"), /SIA paused itself\. The last two of its own picks failed\. What is in work goes on/, "what it does not know it says as SIA does");
});

test("above every page: the pause, and since when things are not known; many are folded", () => {
  assert.match(at(stateOf({ settings: { ...stateOf().settings, paused: { by: "you", since: min(5), why: "Holidays" } } }), "#/next").says, /You paused SIA 11:55\. “Holidays” What is in work goes on.*Start Again/);
  assert.match(at(stateOf({ settings: { ...stateOf().settings, paused: { by: "sia", since: null, why: null } } }), "#/").says, /SIA paused itself\. Its last tries all failed\./);
  assert.match(at(stateOf({ settings: { ...stateOf().settings, paused: { by: "sia", since: null, why: "The model m-1 is not there" } } }), "#/").says, /SIA paused itself\. The model m-1 is not there\. What is in work goes on/);
  const trouble = ["a", "b", "c", "d"].map((x) => ({ what: "issues", project: "my-app", text: `Could not read ${x}.`, since: null }));
  const { says } = at(stateOf({ trouble }), "#/");
  assert.match(says, /Could not read a\. Could not read b\. Show 2 More Things/, "one that never was read says no time");
  assert.doesNotMatch(says, /Could not read c/);
  assert.match(at(stateOf({ trouble }), "#/", { open: new Set(["trouble"]) }).says, /Could not read d/);
});

test("a SIA that does not run is said, with the button that starts it, or why it did not start; nobody is offered to stop it", () => {
  const off = (more = {}, home = {}) => stateOf({ settings: { ...stateOf().settings, running: false, ...more }, home: { ...stateOf().home, ...home } });
  assert.match(at(off(), "#/").says, /SIA is not running\. You can decide, ask and sort.* until you stop it\. Start SIA /);
  assert.match(at(off(), "#/", { start: STARTS }).html, /<button[^>]* data-do="start"[^>]* disabled[^>]*>(<[^>]*>)*Starting…/);
  const why = at(off(), "#/", { start: "SIA did not start: `config.json` is wrong." });
  assert.match(why.says, /SIA did not start: config\.json is wrong\. Start SIA /);
  assert.doesNotMatch(why.says, /SIA is not running/);
  for (const home of [{ viewOnly: "Look only." }, { command: null }]) assert.doesNotMatch(at(off({}, home), "#/").html, /data-do="start"/);
  const refused = { refused: "No login. Run `sia claude-login`." };
  assert.match(at(off(refused), "#/").says, /SIA is not running\. Its last start was refused: No login\. Run sia claude-login\. Start SIA /);
  assert.match(at(off(refused, { viewOnly: "Look only." }), "#/").says, /Its last start was refused: No login\. Run sia claude-login\. (?!Start)/);
  assert.match(at(off(refused), "#/", { start: "SIA did not start: Bootstrap failed." }).says, /SIA did not start: Bootstrap failed\. Start SIA /);
  assert.match(at(off({ paused: { by: "you", since: min(5), why: null } }), "#/").says, /You paused SIA 11:55\. Nothing new starts\./);
  assert.match(at(off(), "#/next").says, /Nothing starts until SIA runs\./);
  for (const s of [stateOf(), stateOf({ settings: { ...stateOf().settings, running: null } }), empty({ settings: { ...stateOf().settings, running: false } })]) assert.doesNotMatch(at(s, "#/").says, /not running/);
  assert.deepEqual([off(), stateOf(), off({}, { viewOnly: "Look only." })].map((s) => COMMANDS(s, { side: true }).map((c) => c.act).filter((act) => /^st(art|op)/.test(act))), [["start"], ["stopAsk"], []]);
  assert.match(words(over.POPS.app(off(), uiOf())), /^Not running .*Start SIA$/);
});

test("while SIA does not run, or waits for its plan, nothing in work looks as if it moved, and the page says when it goes on", () => {
  const and = (more) => stateOf({ settings: { ...stateOf().settings, ...more } }), quota = { why: "The plan is used up.", until: "18:00" };
  const looks = { "#/": /SIA stands still\. 1 issue is in work and goes on @,.*Title 5 .*Stands still/, "#/i/#5": /Stands still.*Goes on @ Started/, "#/i/#6": /Work goes on @\./, "#/lines": /Stands still/ };
  for (const [settings, goes] of [[{ running: false }, "when SIA runs"], [{ stopped: quota }, "at 18:00"], [{ running: false, stopped: quota }, "when SIA runs"], [{ loggedOut: true }, "once the login works"]])
    for (const [hash, says] of Object.entries(looks)) {
      const seen = at(and(settings), hash);
      assert.match(seen.says, new RegExp(says.source.replace("@", goes)), `${hash} ${goes}`);
      if (hash !== "#/i/#6") assert.match(seen.html, /class="(track|steps|hours[^"]*) still"/, hash);
    }
  for (const hash of Object.keys(looks)) for (const running of [true, null]) assert.doesNotMatch(at(and({ running }), hash).says, /Stands still|goes on when/i, `${hash} ${running}`);
});

// ---------- a project of which SIA takes no issues ----------

const TAKES_NONE = /SIA takes no issues for my-app Since \d+:\d\d, 4 days ago\. someone\/my-app is a public repository, and SIA writes nothing there\. Type this in a terminal to say that everyone may read what SIA writes in someone\/my-app: its changes with their reasons, the issues it writes, its questions and your answers\. Each pull request also names the repository where your issues are\. sia --home ~\/sia-home project public my-app yes Copy Or make the repository private in its settings on GitHub\. SIA sees that by itself\. Either way, the page shows it within a few minutes\./;
const cardOf = (html) => html.split('<section class="verdict closed')[1]?.split("</section>")[0] ?? "";

test("a project of which SIA takes no issues: since when, why, the command to copy and never to click, and the other way out", () => {
  const s = shut(PUBLIC, [suggested(8), queued(6), failed(4), mayStart(2), failed(5, { partWay: 315 })]);
  for (const hash of ["#/p/my-app", "#/i/#8", "#/i/#6", "#/i/#4", "#/i/#2", "#/i/#5"]) {
    const { html, phone } = at(s, hash), card = cardOf(html);
    assert.match(words(`<section class="${card}`), TAKES_NONE, hash);
    assert.match(phone, TAKES_NONE, `${hash} on a phone`);
    assert.deepEqual([...card.matchAll(/data-do="([^"]*)"|data-copy="([^"]*)"/g)].map((m) => m[1] ?? m[2]), ["copy", "sia --home ~/sia-home project public my-app yes"], hash);
    assert.match(card, /<a href="https:\/\/github\.com\/someone\/my-app\/settings" target="_blank" rel="noopener noreferrer">/);
  }
  const today = cardOf(at(s, "#/").html);
  assert.match(words(`<section class="${today}`), /SIA takes no issues for my-app Since \d+:\d\d, 4 days ago\. someone\/my-app is a public repository, and SIA writes nothing there\. See what to do$/, "Today keeps its place for the work");
  assert.match(today, /<a href="#\/p\/my-app">See what to do<\/a>/);
  assert.doesNotMatch(today, /<button|<code/);
  const told = (place) => at(stateOf({ projects: [project("my-app", { closed: PUBLIC, place })], issues: [] }), "#/p/my-app").says;
  assert.match(told(null), /its changes with their reasons, the issues it writes, its questions/, "where SIA does not say where they are, nothing is left out");
  assert.match(told({ id: "my-app", where: null }), /everyone may read what SIA writes in someone\/my-app: its changes with their reasons\. sia --home/, "with its issues on this computer none of them is there, and nothing names where they are");
  const over = shut(PUBLIC, [done(10), dropped(11), suggested(8, { project: "other" })]);
  for (const hash of ["#/p/other", "#/i/#10", "#/i/#11", "#/i/#8"]) assert.doesNotMatch(at(over, hash).says, /takes no issues/, `${hash} has nothing to do with it`);
});

test("nothing of such a project offers what SIA would refuse, and what stood there leads to the reason", () => {
  const asOf = (closed) => [suggested(8, { ...advice("yes"), ...(closed && { can: ["dismiss"] }) }), failed(4, { ...advice("yes"), ...(closed && { can: ["drop"] }) }), failed(5, { ...advice("no"), partWay: 315, can: ["drop"] }), mayStart(2, advice("yes")), mayStart(3)], issues = asOf(null);
  /** What each click there does, on the pages, in the menus and in the finder: "answer Start it". */
  const offers = (s) => { const html = [...["#/", "#/p/my-app", "#/next", ...issues.map((i) => `#/i/${i.key}`)].map((h) => at(s, h).html), ...issues.flatMap((i) => [over.POPS.menu(s, uiOf(), { id: i.key }), over.POPS.context(s, uiOf(), { id: i.key, whole: true }), over.finder(s, uiOf("#/", { here: i.key }))])].join("");
    return ["Do It", "Try Again", "Go On…", "Say Yes", "Start it"].filter((label) => html.includes(`>${label}<`) || html.includes(`>${label}</b>`)); };
  assert.deepEqual(offers(shut(null, issues)), ["Do It", "Try Again", "Go On…", "Say Yes", "Start it"]);
  for (const closed of [PUBLIC, SILENT]) {
    const s = shut(closed, asOf(closed)), rows = at(s, "#/p/my-app").html;
    assert.deepEqual(offers(s), []);
    assert.doesNotMatch(issues.map((i) => at(s, `#/i/${i.key}`).says).join(" "), /approve|resume|takes no answer to this here/);
    assert.deepEqual([over.picked(s, { follow: over.toFollow(s) }).map((i) => i.key), over.POPS.type(s, uiOf(), { id: "#5" })], [["#5"], ""], "nor for several at once, but for a no");
    assert.match(button(rows, "Why Not Now"), /<a class="btn" href="#\/i\/%238" aria-label="Why Not Now: Title 8">/);
    assert.match(waitOf(s, "#4").says, / SIA would say yes\. .* SIA takes no issues for my-app now\. .* Look at It$/);
    assert.match(at(s, "#/i/#3").says, /Do not start it…/, "a no is taken as ever");
    assert.match(at(s, "#/i/#8").says, /Dismiss/);
  }
});

test("where SIA only has to try again, it says so and offers nothing", () => {
  const s = shut(SILENT, [suggested(8), working(5)]);
  for (const hash of ["#/p/my-app", "#/i/#8"]) {
    const card = cardOf(at(s, hash).html);
    assert.match(words(`<section class="${card}`), /SIA takes no issues for my-app Since \d+:\d\d( last night| yesterday)?\. Cannot find out whether someone\/my-app is private\. SIA tries again by itself\. There is nothing for you to do\.$/);
    assert.doesNotMatch(card, /<a |<button|<code|care/);
  }
  const today = at(s, "#/");
  assert.equal(cardOf(today.html), "");
  assert.match(today.says, /Nothing Waits for You .* my-app .* SIA takes no issues for it now\. See why/);
  assert.match(at(s, "#/projects").says, /Nothing waits 1 in work, 1 suggestion\. SIA has taken no issues since \d+ \w+\./);
});

test("Today never says that nothing waits while only the person can end it, and the lists name it", () => {
  const s = shut(PUBLIC, [queued(6), queued(7, { project: "other" })]), today = at(s, "#/");
  assert.doesNotMatch(today.says, /Nothing Waits/);
  assert.match(today.html, /<p class="none">SIA takes no issues for it now\. <a href="#\/p\/my-app">See why<\/a><\/p>/);
  assert.match(today.says, /other .* Nothing in work\. Next is Title 7/);
  assert.match(at(s, "#/projects").says, /my-app Lists that everybody can use\. Branch main, .*? Waits for you Nothing in work\. SIA has taken no issues since \d+ \w+\. other .* Nothing waits Nothing in work\. SIA asks first\./);
  assert.match(at(shut(PUBLIC, [failed(4)]), "#/projects").says, /1 issue waits for you Nothing in work\. SIA has taken no issues/);
  assert.doesNotMatch(at(s, "#/p/my-app").says, /Nothing starts here without your yes/, "how far SIA goes alone is not what goes on now");
});

test("what is in work for such a project says that it does not go in yet, and so does a question about it", () => {
  for (const [hash, issue] of [["#/i/#5", working(5)], ["#/i/#1", question(1)]]) {
    assert.match(at(shut(PUBLIC, [issue]), hash).says, /At the end SIA takes no issues for my-app now, so this does not go in yet\. See why/);
    assert.doesNotMatch(at(shut(null, [issue]), hash).says, /takes no issues/);
  }
  assert.match(at(shut(PUBLIC, [question(1)]), "#/i/#1").html, /data-do="answer"/, "the answer is taken as ever");
});

test("asking for something stays: it is filed and waits, and the sheet says why SIA does not start it yet", () => {
  const says = (closed) => sound(over.ask(shut(closed), uiOf("#/", { ask: { text: "Sort it", project: "my-app" } })));
  assert.match(words(says(PUBLIC)), /SIA takes no issues for my-app now\. This one is kept for later until it does\. See why .*Send$/);
  assert.match(says(PUBLIC), /data-do="askSend"[^>]*Keep it for later/, "what the click does");
  assert.match(says(PUBLIC), /<a href="#\/p\/my-app" data-do="shut">See why<\/a>/);
  assert.doesNotMatch(says(PUBLIC), /approve| disabled/);
  assert.doesNotMatch(words(says(null)), /takes no issues/);
});

// ---------- sheets and menus ----------

test("asking: words first, then the project; what would be sent is in sight before it is", () => {
  const s = stateOf(), html = sound(over.ask(s, uiOf("#/", { ask: { text: "Sort the list by date. It is a mess.", project: "my-app" } })));
  assert.ok(html.indexOf('id="asktext"') < html.indexOf('data-in="askProject"'));
  assert.match(words(html), /SIA Also Gets In short Sort the list by date Done when/);
  assert.match(sound(over.ask(s, uiOf())), /data-do="askSend"[^>]* disabled/);
  assert.match(words(over.ask(s, uiOf("#/", { ask: { text: "", project: "" } }))), /Choose a project/);
});

test("a wish that repeats an open issue names it, the closest one, and two words in common are no repeat", () => {
  const issues = [suggested(1, { title: "The bill is on one page" }), suggested(2, { title: "The bill fits on one page and has a total" }), suggested(3, { title: "The bill shows the total of last month in green" }),
    issue(4, "done", { title: "Print the address label" }), suggested(5, { title: "Print the label" , project: SIA_ITSELF })];
  const says = (text) => words(over.ask(stateOf({ issues }), uiOf("#/", { ask: { text, project: "my-app" } }))).match(/This looks like (.*?), which/)?.[1] ?? null;
  assert.equal(says("Our bill should fit on one page, please, and show a total. Now it fits on two."), "The bill fits on one page and has a total");
  assert.equal(says("Put the whole bill onto one page"), "The bill is on one page");
  assert.equal(says("A new page tells what the shop is, and its total number of visitors last month"), null, "it shares “total”, “last” and “month” with the third");
  assert.equal(says("Print the address label"), null, "that one is done, and the other is about another project");
  const like = (more) => words(over.ask(stateOf({ issues: [suggested(1, { title: "Print the address label", ...more })] }), uiOf("#/", { ask: { text: "Print the address label", project: "my-app" } }))).match(/This looks like .*?\./)?.[0];
  assert.deepEqual([like({}), like({ from: { who: "you" } }), like({ state: "dropped" })], ["This looks like Print the address label, which is suggested.", "This looks like Print the address label, which is kept for later.", undefined]);
});

test("SIA writes the issue: that is offered where there are words and a project, and what it says stands in the sheet with the field to answer", () => {
  const s = stateOf(), html = (a = {}) => sound(over.ask(s, uiOf("#/", { ask: { id: "a", text: "Sort it", project: "my-app", ...a } }))), says = (a) => words(html(a)), off = (a) => /data-do="write"[^>]*disabled/.test(html(a));
  const wish = { text: "Sort it" }, question = { question: "By which date?\n\n- **made**\n- changed" }, draft = { title: "Sort by date", body: "All of it" };
  assert.match(says(), /Let SIA Write It It makes a full issue of your words, and asks you when something is open\. You read it first\. This uses some of your plan\. SIA Also Gets/);
  assert.deepEqual([{}, { text: " " }, { project: "" }].map(off), [false, true, true], "without a project it would be about SIA itself");
  const writes = { writes: { id: "w", at: 0, text: "Sort it", seconds: 14 } };
  assert.match(says(writes), /SIA is writing… 14 s SIA Also Gets/);
  assert.match(html(writes), /role="status"[^>]*>SIA is writing…<\/p>[^]*aria-hidden="true">14 s</, "nobody is told each second");
  assert.match(says({ why: "Its plan is used up. `sia limit` says until when" }), /used up\. sia limit says until when Let SIA Write It Again It makes/);
  assert.match(says({ talk: [wish, question] }), /By which date\? made changed Your answer to SIA Tell SIA SIA Also Gets/);
  assert.match(html({ talk: [wish, question] }), /role="status"[^>]*>SIA asks: By which date\? made - changed<\/p>/, "all of it is heard");
  assert.match(says({ talk: [wish, question, { text: "made" }, draft] }), /What should be different\? Tell SIA SIA Wrote This In short Sort by date The issue All of it Use My Own Words Instead/);
  assert.match(says({ talk: [wish, draft, { text: "shorter" }, question] }), /By which date\? made changed Your answer to SIA Tell SIA SIA Wrote This In short Sort by date/, "a draft stays while SIA asks about it");
  assert.match(says({ talk: [wish, draft], reply: "shorter", why: "It did not answer." }), /It did not answer\. What should be different\? shorter Tell SIA SIA Wrote This/, "their words are still there, to send them again");
  const full = { talk: Array(10).fill([wish, question]).flat() };
  assert.match(says(full), /changed Let SIA Write It Again It makes .*SIA Also Gets/, "SIA takes no more of this talk");
  assert.match(says({ ...full, reply: "made" }), /changed Your answer to SIA made Let SIA Write It Again It makes/, "what they write there stays");
  assert.match(html({ ...full, reply: "made" }), /data-in="askReply" data-send="write"/, "and Return does what the button does");
  assert.doesNotMatch(html({ talk: [wish, { question: "<b>?" }] }), /<b>\?/);
});

test("what would be sent: the draft that SIA wrote, or the person's words with what the page makes of them", () => {
  const s = stateOf();
  assert.deepEqual(over.asking(s, { text: "Sort the list. Please!", project: "my-app" }), { project: "my-app", title: "Sort the list", ask: "Sort the list. Please!", doneWhen: ["It does what you wrote.", "A new test proves it, and all others still pass."] });
  assert.deepEqual(over.asking(stateOf({ projects: [project("my-app", { check: "true" })] }), { text: "Sort the list.", project: "my-app" }).doneWhen, ["It does what you wrote."], "no test can prove it where there are none");
  const wrote = (title, body) => ({ project: "my-app", text: "x", talk: [{ text: "x" }, { title, body }] });
  assert.deepEqual(over.asking(s, wrote(" Sort ", " All ")), { project: "my-app", title: "Sort", ask: "All", doneWhen: [] });
  for (const a of [{ text: "x", project: "" }, { text: " ", project: "my-app" }, wrote("", "b"), wrote("a", " "), { ...wrote("a", "b"), project: "" }]) assert.equal(over.asking(s, a), null);
});

test("a wish for a project that is gone, or takes none any more, waits until the person chooses another one, and is shown as nobody's", () => {
  for (const projects of [[project("shop")], [project("my-app", { can: ["pause"] }), project("shop")]]) {
    const s = stateOf({ projects }), a = { text: "Sort the list.", project: "my-app" }, sheet = over.ask(s, uiOf("#/", { ask: a }));
    assert.deepEqual([over.asking(s, a), over.asking(s, { ...a, project: "shop" }).project], [null, "shop"]);
    assert.match(sheet, /data-in="askProject" data-value=""><option value="">Choose a project<\/option><option value="shop">/);
    assert.match(sheet, /<button[^>]*data-do="askSend"[^>]*disabled/);
  }
});

test("what the person and SIA wrote for a wish is all there: words since the draft, their own ones, and what made room", () => {
  const s = stateOf(), draft = { title: "Sort by date", body: "All of it" }, a = { id: "a", text: "Sort it, please", project: "my-app", talk: [{ text: "Sort it" }, draft] };
  assert.equal(over.asking(s, a).ask, "All of it\n\n## In my own words\n\nSort it, please");
  assert.equal(over.asking(s, { ...a, text: "Sort it" }).ask, "All of it");
  assert.equal(over.asking(s, { ...a, own: true }).ask, "Sort it, please");
  const says = (ask, asides = []) => words(sound(over.ask(s, uiOf("#/", { ask, asides }))));
  assert.match(says(a), /Your words Sort it, please What you wrote after SIA wrote this goes along, below the issue\. Use My Own Words Instead/);
  assert.match(says({ ...a, own: true }), /SIA wrote “Sort by date” for this\. Use What SIA Wrote .*SIA Also Gets/);
  assert.match(says(a, [{ id: "b", text: "A red\nbutton" }, { ...a, id: "c" }]), /You did not send “A red button” yet\. Open It Throw It Away You did not send “Sort by date” yet\./);
  for (const kept of [{ text: "", talk: a.talk }, { text: "", writes: { id: "w", at: 0, text: "x" } }, { text: "", reply: "by date" }]) assert.equal(over.hasWords(kept), true);
});

test("everything that the person told SIA goes along, each answer below its question, and stands in the sheet before it does", () => {
  const s = stateOf(), wish = { text: "week numbers" }, asks = { question: "From which day on?\n\n- Monday\n- Sunday" }, draft = { title: "Show the week number", body: "Beside each week." }, small = { question: "How small?" };
  const of = (more) => { const a = { id: "a", text: "week numbers", project: "my-app", ...more }; return { ask: over.asking(s, a).ask, says: words(sound(over.ask(s, uiOf("#/", { ask: a })))) }; };
  const own = "week numbers\n\n> From which day on?\n> \n> - Monday\n> - Sunday\n\nMonday", under = (text) => `Beside each week.\n\n## In my own words\n\n${text}`;
  assert.equal(of({ talk: [wish, asks] }).ask, "week numbers", "a question alone is not the person's");
  assert.equal(of({ talk: [wish, asks], reply: " Monday " }).ask, own, "it is still in the field");
  const answers = of({ talk: [wish, asks], reply: "Monday", writes: { id: "w", at: 0, text: "Monday" } });
  assert.deepEqual([answers.ask, /SIA Also Gets .*Your words From which day on\? Monday Sunday Monday Done when/.test(answers.says)], [own, true], answers.says);
  const all = { talk: [wish, asks, { text: "Monday" }, draft, { text: "Smaller" }, small, { text: "10 px" }, { ...draft, body: "Small." }], own: true, reply: "And red" }, told = of(all);
  assert.equal(told.ask, `${own}\n\nSmaller\n\n> How small?\n\n10 px\n\nAnd red`);
  assert.match(told.says, /Your words From which day on\? Monday Sunday Monday Smaller How small\? 10 px Done when/, "what is in the field stands there already");
  const since = { talk: [wish, draft, { text: "Smaller" }, small] };
  assert.equal(of({ talk: [wish, asks, { text: "Monday" }, draft] }).ask, "Beside each week.", "that draft knows of all of it");
  assert.equal(of({ ...since, reply: "10 px" }).ask, under("Smaller\n\n> How small?\n\n10 px"));
  assert.match(of(since).says, /The issue Beside each week\. Your words Smaller What you wrote after SIA wrote this goes along, below the issue\. Use My Own Words Instead/);
  assert.equal(of({ talk: [wish, draft], reply: "Smaller", text: "week numbers, never on Sundays" }).ask, under("week numbers, never on Sundays\n\nSmaller"));
  const going = of({ talk: [wish, draft], reply: "Smaller", writes: { id: "w", at: 0, text: "Smaller" } });
  assert.deepEqual([going.ask, /Your words Smaller What you wrote after SIA wrote this goes along/.test(going.says)], [under("Smaller"), true], going.says);
  assert.equal(of({ writes: { id: "w", at: 0, text: "week numbers" } }).ask, "week numbers", "the wish itself is there once");
});

test("the person's own title and lines belong to the wish: SIA gets them with it, and a draft that does not know of them takes them along", () => {
  const s = stateOf(), a = { id: "a", text: " week numbers ", project: "my-app" }, draft = { title: "Show the week number", body: "Beside each week." };
  assert.equal(wishOf(a), "week numbers");
  assert.equal(wishOf({ ...a, title: " ", doneWhen: ["", " "] }), "week numbers");
  const wrote = { ...a, title: "Weeks", doneWhen: ["It is on paper too", " ", "Monday comes first"] }, wish = "week numbers\n\nIn short: Weeks\n\nDone when:\n- It is on paper too\n- Monday comes first";
  assert.equal(wishOf(wrote), wish);
  const ask = (a, knew) => over.asking(s, { ...a, talk: [{ text: knew }, draft] }).ask;
  assert.equal(ask(wrote, wish), "Beside each week.");
  assert.equal(ask(wrote, "week numbers"), `Beside each week.\n\n## In my own words\n\n${wish}`, "written while SIA wrote");
  assert.match(words(over.ask(s, uiOf("#/", { ask: { ...wrote, talk: [{ text: "week numbers" }, draft] } }))), /Your words week numbers In short: Weeks Done when: It is on paper too Monday comes first What you wrote after SIA wrote this goes along/, "no other part of the sheet shows them then");
});

test("the SIA menu: how SIA does, the theme as one choice of three, and Stop behind a second click", () => {
  const html = sound(over.POPS.app(stateOf(), uiOf("#/", { theme: "dark" })));
  assert.match(words(html), /At work Runs on Cursor, 40% of its plan used, renews 18:00.*Pause New Work.*As the System Light Dark.*Connect a Project….*Stop SIA…/);
  assert.match(html, /aria-checked="true"[^>]*data-do="theme" +data-theme="dark"/);
  assert.match(html, /data-do="stopAsk"/);
  assert.doesNotMatch(html, /data-do="stop"/);
  assert.match(sound(over.stop(stateOf(), uiOf())), /data-do="stop"/);
  assert.match(words(over.stop(stateOf(), uiOf())), /Stop SIA\? You can leave it on, also when you close this page\. While this computer sleeps, the work waits, and then it goes on\. SIA works only when there is something to do, and costs nothing until then\. When you stop it, all work stops where it is\./);
  assert.match(words(over.stop(stateOf({ projects: [project("my-app"), project("other", { autopilot: true })] }), uiOf())), /only when there is something to do, and it also finds work by itself\. When you stop it/);
  assert.match(words(over.POPS.app(stateOf({ issues: [queued(6)] }), uiOf())), /About to start Runs on Cursor/);
  assert.match(words(over.POPS.app(stateOf({ issues: [queued(6)], settings: { ...stateOf().settings, loggedOut: true } }), uiOf())), /Running, with nothing in work Runs on Cursor/, "without a login nothing starts");
  assert.match(words(over.POPS.app(stateOf({ issues: [queued(6, { waitsFor: "Waits for #3" })] }), uiOf())), /Running, with nothing in work Runs on Cursor/);
  assert.match(words(over.POPS.app(stateOf({ issues: [queued(6)], work: null }), uiOf())), /Running, not known what is in work Runs on Cursor/);
});

test("the SIA menu tells you when something waits, or says that the browser does not let it", () => {
  const of = (tell, s = stateOf()) => sound(over.POPS.app(s, uiOf("#/", { tell }))), entry = (html) => /<button[^>]*data-do="tell".*?<\/button>/s.exec(html)?.[0] ?? null;
  for (const [tell, checked] of [["on", true], ["off", false], ["barred", false]]) assert.match(entry(of(tell)), new RegExp(`^<button type="button" role="menuitemcheckbox" aria-checked="${checked}" tabindex="-1"  data-do`), tell);
  assert.deepEqual(["on", "off"].map((tell) => words(entry(of(tell)))), ["Tell Me When Something Waits", "Tell Me When Something Waits"]);
  assert.equal(words(entry(of("barred"))), "Tell Me When Something Waits Your browser does not let this page show notices. You can change that in its settings for this page, which most browsers have behind the sign to the left of the address.");
  assert.equal(entry(of(null)), null, "a browser without notices");
  assert.equal(entry(of("off", stateOf({ home: { ...stateOf().home, viewOnly: true } }))), null, "SIA asks somebody else");
});

test("a menu holds only what can be done now", () => {
  const labels = (i) => [...sound(over.POPS.context(stateOf({ issues: [i] }), uiOf(), { id: i.key, whole: true })).matchAll(/<span>(.*?)<\/span>/g)].map((m) => m[1]);
  assert.deepEqual(labels(working(5)), ["Open", "Stop", "Stop and Drop"]);
  assert.deepEqual(labels(working(5, { can: [] })), ["Open"]);
  assert.deepEqual(labels(queued(6)), ["Open", "Keep for Later", "Drop"]);
  assert.deepEqual(labels(issue(12, "done", { doneAt: NOW })), ["Open", "Take Back…"]);
});

test("finding: issues, projects and what can be done, by the words that were typed", () => {
  const find = (text) => over.found(stateOf(), uiOf("#/", { find: { text, pick: null } })).map(([name, xs]) => [name, xs.map((x) => words(x.label))]);
  assert.deepEqual(find("title 1").slice(0, 1), [["Issues", ["Title 1", "Title 10", "Title 11"]]]);
  assert.deepEqual(find("other")[0], ["Projects", ["other"]]);
  assert.ok(find("pause").some(([name, xs]) => name === "Do" && xs.includes("Pause New Work")));
  assert.deepEqual(find("zebra"), [["New", ["Ask for “zebra”"]]]);
});

test("an address leads to one view, whatever is in it", () => {
  assert.deepEqual([route("#/i/%234"), route("#/i/my-app#4"), route("#/i/item:3"), route(""), route("#/i/%"), route("#nonsense")], [{ view: "i", a: "#4" }, { view: "i", a: "my-app#4" }, { view: "i", a: "item:3" }, { view: "", a: "" }, { view: "", a: "" }, { view: "", a: "" }]);
  assert.equal(viewOf(stateOf(), uiOf("#/i/none")).title, "Not Here Any More");
  assert.equal(inMain(at(stateOf(), "#/i/none").html), "Not Here Any More Go to Today".replace("Not Here Any More ", ""));
});

// ---------- what a finished change changed ----------

/** The page of a finished issue whose change is this, with these files open. */
const changedAt = (has, { open = [], i = done(10, { changedBy: "a-0010" }) } = {}) => at(stateOf({ issues: [i] }), `#/i/${i.key}`, { changes: new Map([["a-0010", has]]), open: new Set(open.map((n) => (n === "all" ? "filesa-0010" : `a-0010.${n}`))) });
const partOf = ({ html }) => /<section class="sec " data-key="sWhatChanged">.*?<\/section>/s.exec(html)?.[0] ?? "";
/** Each line that is drawn, as "+ 5 text", with its place before and now as they stand there. */
const linesIn = (html) => [...html.matchAll(/<(ins|del|div)><small class="sr">(\w+)[^<]*<\/small>(.*?)<\/\1>/gs)].flatMap(([, tag, , inside]) => [...inside.matchAll(/<p data-n="([^"]*)">(.*?)<\/p>/gs)].map(([, n, text]) => `${{ ins: "+", del: "-", div: " " }[tag]}|${n}|${words(text)}`));

test("what a finished change changed stands under what came of it: one line in words, and a row for each file", () => {
  const page = changedAt(CHANGE);
  assert.match(page.says, /The list is sorted by date\. Passed Review .* What Changed 3 files, 3 lines added and 2 removed src\/ list\.js Changed \+2 −1 2 lines added and 1 removed docs\/ list\.md New \+1 1 line added old\.txt Deleted −1 1 line removed How to Try It/);
  assert.doesNotMatch(partOf(page), /class="diff"/, "a file shows its lines when it is opened");
  assert.match(partOf(page), /<button type="button" class="file" data-do="open" data-open="a-0010\.0" aria-expanded="false">/);
  assert.match(changedAt(CHANGE, { i: review(3, {}, { changedBy: "a-0010" }) }).says, /The list is sorted by date\. .* What Changed 3 files/, "a pull request that waits for the person");
  assert.doesNotMatch(changedAt(CHANGE, { i: done(10) }).says, /What Changed/);
});

test("a finished step of a bigger wish says what is still to come, with one button for the next step until somebody asked for it", () => {
  const ask = "Teas.\n\n## Later, not part of it\n\n- A basket\n- Paying", first = done(1, { ask }), of = (issues, more) => at(stateOf({ issues, ...more }), "#/i/#1"), COMES = "What Comes Next This was one step of a bigger wish. Still to come: A basket Paying";
  const page = of([first]);
  assert.match(page.says, new RegExp(`${COMES} Ask for the Next Step…`));
  assert.match(button(page.html, "Ask for the Next Step…"), /data-do="askNext".* data-id="#1"/);
  const asked = of([first, queued(2, { title: "A basket", ask: nextStep(first).text })]);
  assert.match(asked.says, /What Comes Next This was one step of a bigger wish\. The next one is A basket, which is up next\./);
  assert.doesNotMatch(asked.says, /Still to come/, "that issue has the list now");
  assert.match(asked.html, /<a href="#\/i\/%232">A basket<\/a>, which/);
  assert.equal(button(asked.html, "Ask for the Next Step…"), null);
  const closed = of([first], { projects: [project("my-app", { can: [] })] });
  assert.match(closed.says, new RegExp(COMES));
  assert.equal(button(closed.html, "Ask for the Next Step…"), null, "where SIA takes no wish for it");
  for (const i of [done(1), working(1, { ask }), queued(1, { ask })]) assert.doesNotMatch(of([i]).says, /What Comes Next/);
});

test("a note is for programmers only when it does not say how to try the change", () => {
  const says = (tried) => at(stateOf({ issues: [done(1, { result: { ...done(1).result, try: tried } })] }), "#/i/#1").says;
  assert.match(says(null), /What Was Written at Review Written for programmers What changed/);
  assert.match(says("Open the list."), /What Was Written at Review What changed/);
});

test("an open file shows its lines in place: what came in, what went out and what stays, each by a sign, a word and its place", () => {
  const part = partOf(changedAt(CHANGE, { open: [0, 2] }));
  assert.deepEqual(linesIn(part), [" |4 4|const a = 1;", "-|5  |sort(a);", "+|  5|sort(a, by);", "+|  6|draw(a);", " |6 7|end();", "-|1|x"]);
  assert.match(words(part), /Stays const a = 1; Taken out sort\(a\); Put in sort\(a, by\); draw\(a\); Stays end\(\);/);
  assert.match(part, /data-do="shut" data-open="a-0010\.0" aria-expanded="true"/);
  assert.doesNotMatch(words(part), /# Lists/, "the one between them is closed");
});

test("a file that is not text, one without lines, and one that is cut say so", () => {
  const files = [{ ...FILE, path: "logo.png", plus: null, minus: null, diff: null }, { ...FILE, path: "bin/start", plus: 0, minus: 0, diff: "old mode 100644\nnew mode 100755" }, { ...FILE, path: "tool", how: "new", plus: null, minus: null, diff: "new file mode 100755" }, { ...FILE, path: "empty.txt", how: "new", plus: 0, minus: 0, diff: "" }, { ...FILE, cut: true, plus: 900 }, { ...FILE, path: "all.min.js", cut: true, plus: 1, minus: 0, diff: "@@ -0,0 +1 @@" }];
  const part = partOf(changedAt({ files, more: 0, why: null }, { open: [0, 1, 2, 3, 4, 5] })), says = words(part);
  assert.match(says, /6 files, 901 lines added and 1 removed logo\.png Changed Not text bin\/ start Changed No lines It can be run as a program now\. tool New Not text It can be run as a program\. empty\.txt New No lines src\/ list\.js Changed \+900 −1/);
  assert.match(says, /end\(\); The change of this file goes on, and is cut off here\. all\.min\.js Changed \+1 1 line added The change of this file is too long to show\.$/);
  assert.equal(part.match(/<button/g).length, 4, "what has nothing to open has no button");
});

test("many files are folded until they are asked for, and those that SIA only counts are said", () => {
  const files = Array.from({ length: 100 }, (_, k) => ({ ...FILE, path: `src/${k}.js` })), has = { files, more: 7, why: null };
  const folded = changedAt(has).says, all = changedAt(has, { open: ["all"] }).says;
  assert.match(folded, /What Changed 107 files\. In the first 100 of them, 200 lines added and 100 removed src\/ 0\.js .* src\/ 7\.js Changed \+2 −1 2 lines added and 1 removed Show 92 More How to Try It/);
  assert.match(all, /src\/ 99\.js Changed \+2 −1 2 lines added and 1 removed 7 more files are not listed here\. How to Try It/);
  assert.doesNotMatch(changedAt({ files: files.slice(0, 9), more: 0, why: null }).says, /Show \d+ More/, "a button takes as much room as the last one");
});

test("in a line and in a name what nobody can see has a frame, and nothing is markup", () => {
  const page = partOf(changedAt({ files: [{ ...FILE, path: "a\u202e/<b>\u200b.js", diff: "@@ -1 +1 @@\n-a\u0336b\n+<script>alert(1)</script>\u00a0\t&amp;" }], more: 0, why: null }, { open: [0] }));
  assert.match(page, /<code>a<code class="sign">U\+202E<\/code>\/<b>&#60;b&#62;<code class="sign">U\+200B<\/code>\.js<\/b><\/code>/);
  assert.match(page, /<p data-n="1  ">a<code class="sign">U\+0336<\/code>b<\/p>/);
  assert.match(page, /<p data-n="  1">&#60;script&#62;alert\(1\)&#60;\/script&#62;<code class="sign">U\+00A0<\/code>\t&#38;amp;<\/p>/);
});

test("while SIA looks, when it has no change to show, and when it does not know the question: a quiet sentence or nothing, and never an empty part", () => {
  assert.match(changedAt(null).says, /What Changed SIA looks up what it changed\. How to Try It/);
  assert.match(changedAt({ files: [], more: 0, why: "#10 “Title 10”: Run 10 ended without a change." }).says, /What Changed Run 10 ended without a change\. How to Try It/);
  assert.match(changedAt({ files: [], more: 0, why: null }).says, /What Changed No file was changed\. How to Try It/);
  assert.match(changedAt({ files: null, more: 0, why: "What changed could not be read." }).says, /What Changed What changed could not be read\. How to Try It/);
  for (const none of [NOT_KNOWN, undefined]) assert.doesNotMatch(changedAt(none).says, /What Changed/);
});
