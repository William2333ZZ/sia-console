// Every view in every state: with something in it, empty, not known, and with texts that are far too long. What a click does is in page.test.js.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { shell, locked, route, viewOf } from "../src/shell.js";
import * as over from "../src/over.js";
import { COMMANDS } from "../src/buttons.js";
import { FROM_SIA, askedBy } from "../src/desk-issue.js";
import { SIA_ITSELF } from "../src/projects.js";
import { inline, md, plain } from "../src/parts.js";
import { sawOf } from "../src/work.js";
import { NOW, min, asSiaAsks, stateOf, empty, unread, uiOf, line, STEPS, wayOf, works, project, issue, question, mayStart, review, failed, working, queued, suggested, done, dropped } from "./page-state.js";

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
/** The view at this address, checked on every width. Returns its words on a Mac. */
function at(s, hash, more = {}) {
  const drawn = ROOMS.map((room) => sound(shell(s, uiOf(hash, { room, here: hash.startsWith("#/i/") ? hash.slice(4) : null, ...more })), `${hash} on a ${room}`));
  return { html: drawn[0], says: words(drawn[0]), phone: words(drawn[2]) };
}
const inMain = (html) => words(html.split("<main")[1].replace(/^[^>]*>/, "").split("</main>")[0]);
const button = (html, label) => [...html.matchAll(/<(?:button|a)[^>]*>(.*?)<\/(?:button|a)>/gs)].find(([, inside]) => words(inside) === label)?.[0] ?? null;
const VIEWS = ["#/", "#/projects", "#/p/my-app", "#/p/other", "#/next", "#/lines", "#/line/default", "#/line/own", "#/line/none", ...Array.from({ length: 11 }, (_, k) => `#/i/#${k + 1}`)];

test("every view draws in every state, on every width", () => {
  const all = { full: stateOf(), empty: empty(), unread: unread(), bare: stateOf({ lines: [], work: null, decided: [], settings: { atOnce: null, programs: null, paused: null, stopped: null, lastVisit: null, plan: null }, home: null }), stopped: stateOf({ settings: { atOnce: 2, programs: ["Cursor"], paused: { by: "sia", since: null, why: null }, stopped: { why: "The plan of Cursor is used up.", until: "18:00" }, lastVisit: NOW, plan: { used: 100, resets: "18:00", program: "Cursor" } } }) };
  for (const s of Object.values(all)) for (const hash of [...VIEWS, "#/p/none", "#/i/none", "#/nowhere"]) at(s, hash);
});

test("text of others is text: nothing in it becomes a part of the page", () => {
  const bad = `<img src=x onerror=alert(1)>"'&<b data-do="stop">`, i = { title: bad, ask: bad, unsure: bad, from: { who: "other", why: bad, run: null, issue: null, name: bad }, log: [{ at: NOW, who: null, text: bad, kind: "step" }], files: [{ path: bad, kind: "new" }], touches: bad, waitsFor: bad };
  const s = stateOf({
    projects: [project("my-app", { name: bad, what: bad, goal: { text: bad, conditions: [], repo: null }, worktrees: [{ branch: bad, folder: bad, changed: 1, yours: true, issue: null }], place: { id: "my-app", where: bad } })],
    issues: [question(1, { text: bad, why: bad, options: [bad, "B"], lean: bad, whole: bad, marked: true }, i), mayStart(2, i), review(3, { text: bad, pull: { name: bad, url: `https://x/${bad}` } }, { ...i, result: { says: bad, tests: null, try: bad, care: bad, note: bad, link: { text: bad, url: "" } } }), failed(4, { ...i, need: { ...failed(4).need, text: bad, tried: [bad] } }), working(5, i), queued(6, i), suggested(8, i), done(10, i), dropped(11, i)],
    decided: [{ at: NOW, project: "my-app", n: 6, key: "#6", text: bad, why: bad, back: null, taken: false }], trouble: [{ what: "inbox", project: null, text: bad, since: null }],
    settings: { ...stateOf().settings, paused: { by: "you", since: NOW, why: bad } }, home: { command: bad, setup: { text: bad, command: bad }, local: true, viewOnly: bad },
  });
  const ui = { drafts: { [sawOf(s.issues[0])]: { text: bad, name: "#1", asks: bad }, gone: { text: bad, name: bad, asks: bad } }, wrong: { at: "#1", text: bad }, find: { text: bad, pick: null }, asides: [{ id: bad, text: bad }], ask: { id: "a", text: bad, project: "my-app", talks: true }, notice: { text: bad, about: [s.issues[0]], more: bad, inside: true } };
  const pages = [...VIEWS.map((h) => at(s, h, ui).html), ...["ask", "finder", "help", "connect", "stop"].map((d) => sound(over[d](s, uiOf("#/", ui)), d)), sound(locked({ why: bad, login: false })), sound(over.notice(ui.notice))];
  for (const kind of ["menu", "context", "refuse", "type"]) for (const i of s.issues) pages.push(sound(over.POPS[kind](s, uiOf("#/", ui), { id: i.key, text: bad, whole: true }), kind));
  for (const html of pages) assert.doesNotMatch(html, /<img|<b data-do/);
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
  assert.match(says, /Which format\?/);
});

test("a home without a project says what SIA is for and shows the one command that connects one", () => {
  const { says, html } = at(empty(), "#/");
  assert.match(says, /Which project should SIA work on\?/);
  assert.match(html, /<code>sia --home ~\/sia-home start<\/code>/);
  assert.match(html, /data-do="copy"/);
  assert.match(at(empty({ home: { command: "sia", setup: null, local: false, viewOnly: null } }), "#/").html, /<code>sia project onboard owner\/repository --check &#34;npm test&#34;<\/code>/);
});

test("a home that is not set up says what is missing, and the command that helps", () => {
  const setup = { text: "SIA has no home here yet.", command: "sia init" };
  const { says, html } = at(empty({ home: { command: null, setup, local: null, viewOnly: null } }), "#/");
  assert.match(says, /This Home Is Not Ready Yet SIA has no home here yet\./);
  assert.match(html, /<code>sia init<\/code>/);
  assert.match(at(stateOf({ home: { ...stateOf().home, setup } }), "#/next").html, /<code>sia init<\/code>/, "with projects it stands above every view");
});

test("a home where SIA works only on itself offers to connect a project beside the work", () => {
  const { says } = at(stateOf({ projects: [project(SIA_ITSELF, { name: "SIA itself", goal: { text: null, conditions: [], repo: null } })], issues: [question(1, {}, { project: SIA_ITSELF })] }), "#/");
  assert.match(says, /Connect a Project/);
  assert.match(says, /Which format\?/);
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
const changing = (change, more = {}, ui = {}) => at(stateOf({ issues: [question(1, { text: "Change this approved Order?", why: "Names repeat.", options: ["Accept", "Reject"], lean: null, whole: `Names repeat.\n\n${AFTER}`, parts: [{ title: "The whole Order after the change", text: AFTER }], item: { n: 1, digest: "i1", takes: ["accept", "reject"], starts: false }, change, ...more })] }), "#/i/#1", ui);
/** One part, "Done when", whose pieces are [how, text]. */
const partly = (pieces, more = {}) => [{ of: "approved", says: [], whole: true, parts: [{ under: ["Done when"], how: "stays", was: null, pieces: pieces.map(([how, text]) => ({ how, text })), ...more }] }];
/** The words from the title of the change to the choices. */
const changed = (says) => /(What (?:Would Change|a Yes Changes).*) Accept Reject/.exec(says)?.[1] ?? null;
const REST = "Everything else in the Order stays word for word. The Order After the Change about 5 minutes Deliverable .*";

test("a change of an Order: each example of SIA's, in its place, in words", () => {
  const says = {
    "usual": /^What Would Change SIA compared the two texts What to build Stays Everybody who opens a week sees its days in one list\. Taken out The list starts on Monday\. Put in The list starts on the day that the person chose in the settings\. Without a choice it starts on Monday\. Stays A day without an entry stands there too\. Done when Taken out - The first row is Monday\. Every test that is there passes without a change\. Put in - The first row is the day from the settings\. - `test_first_day` asks for the chosen day\. Every other test that is there passes without a change\. Stays - A week without entries shows seven empty days\. Everything else/,
    "a new heading above items that stay": /Done when Stays - It opens\. Taken out - It never deletes a file\. Put in Not needed now A new part This heading has no words of its own\. Put in Not needed now, and under it Files A new part - It never deletes a file\. Everything else/,
    "parts in another order": /^What Would Change SIA compared the two texts Some parts of the Order stand in another place than before\. Everything else/,
    "a new group takes over the items below it": /Done when Stays - It opens\. Put in Not needed now: - Colours\. Stays - It never deletes a file\. - It prints\. Everything else/,
    "the same words under another heading": /Not included Moved This part stood under Done when\. With a yes it stands under Not included\. Stays - It never deletes a file\. - It prints\. Not included, and under it Later Moved This part stood under Done when, and under it Later\. With a yes it stands under Not included, and under it Later\. Stays - It saves by itself\. Put in Examples A new part ``` sia status ``` A nested list: - One - Two - Three Taken out Notes The whole part goes out This part goes out whole\. It had two paragraphs\. Everything else/,
    "before the first heading, and a heading without words": /two texts Before the first heading Stays A list\. Put in It is short\. Put in a heading without words A new part Words under a heading that has none\. Everything else/,
    "somebody changed the Order since": /^What a Yes Changes in the Text That Was Approved SIA compared the two texts Deliverable Stays It lists the files\. Put in It may delete files\. It sorts them by date\. What a Yes Changes in the Text as It Stands Now Somebody changed it since Somebody changed this Order after it was approved\. A yes writes over that text\. Deliverable Stays It lists the files\. It may delete files\. Put in It sorts them by date\. Everything else/,
    "the comparison is not enough": /^What Would Change SIA compared the two texts This comparison is not enough\. .* something else now\. Done when Stays - It opens\. Put in <!-- from here on Stays - It never deletes a file\. The Order After the Change Deliverable It makes/,
    "not compared": /^What Would Change SIA compared the two texts The two texts were not compared: .* Read the whole new text\. The Order After the Change Deliverable It makes/,
    "no word changes": /^What Would Change SIA compared the two texts No word changes\. What differs is blanks, line breaks, empty lines or how a heading is written\. Everything else/,
  };
  assert.deepEqual([...Object.keys(says), "from an older SIA"].sort(), Object.keys(EXAMPLES).sort());
  for (const [name, want] of Object.entries(says)) {
    const { says: all, html, phone } = changing(EXAMPLES[name]), whole = EXAMPLES[name].every((x) => x.whole);
    for (const x of [all, phone]) assert.match(changed(x), want, name);
    assert.match(all, /Change this approved Order\? Names repeat\. What /, "the question, the reason, and then what changes");
    assert.equal(new RegExp(`${REST}$`).test(changed(all)), whole, `${name}: the quiet line`);
    assert.equal(/<details class="fold" data-key="all[^"]*" ><summary>.*?The Order After the Change/s.test(html), whole, `${name}: the whole new text waits closed`);
    assert.doesNotMatch(changed(all), /Read All/, `${name}: the whole new text stands open to its end`);
    assert.equal(/class="wrong care"/.test(html), !whole || /since/.test(name), `${name}: something to look out for`);
  }
  const old = changing(EXAMPLES["from an older SIA"]).says;
  assert.equal(changed(old), null);
  assert.match(old, /Names repeat\. The Order After the Change Deliverable It makes .* Read All, about 5 minutes Accept Reject/, "a SIA that does not compare them");
});

const NASTY = partly([["stays", "- It opens.\n~~It never deletes a file.~~"], ["in", `\n<b data-do="stop">Taken out</b> <img src=x onerror=alert(1)>\n**bold** \`code\` </ins>`], ["out", `\n${"w".repeat(900)}`], ["stays", "\n<!-- Stays"]], { under: ["Files › Later", `<i>${"A heading that goes on. ".repeat(40)}</i>`], was: ["</h3>"] });

test("each line of a part stands as it was written; without what goes out it is the new text, and without what comes in the old one", () => {
  const read = (html) => html.replace(/&#(\d+);/g, (_, c) => String.fromCharCode(c)), lines = (text) => text.split("\n").filter((l) => l.trim());
  const texts = [...Object.values(EXAMPLES), NASTY, partly([["stays", "One sentence. "], ["in", "Two.\n\nThree. "], ["stays", "Four.\n\n\n\t  Five."]]), partly([["in", `${"Very long. ".repeat(900)}\n${"- Item.\n".repeat(90)}- End.`]], { how: "in" })].flatMap((x) => x ?? []).flatMap((x) => x.parts);
  for (const part of texts) {
    const { html } = changing([{ of: "approved", says: [], whole: true, parts: [part] }]);
    const body = html.split('<div class="part"')[1].split(">Everything else")[0].replace(/<div class="block">.*?<\/div>|<h3>.*?<\/h3>|<p class="note">.*?<\/p>|<small.*?<\/small>/gs, "");
    const shown = (x) => [...x.matchAll(/<p(?: [^>]*)?>(.*?)<\/p>/gs)].map((m) => read(m[1].replace(/<[^>]*>/g, ""))).join("\n"), text = (gone) => part.pieces.filter((p) => p.how !== gone).map((p) => p.text).join("");
    assert.deepEqual(lines(shown(body)), lines(text()));
    for (const [gone, tag] of [["out", "del"], ["in", "ins"]]) assert.equal(shown(body.replace(new RegExp(`<${tag}.*?</${tag}>`, "gs"), "")).replace(/\s+/g, " ").trim(), text(gone).replace(/\s+/g, " ").trim(), `without "${gone}"`);
  }
});

test("the text of an agent's is no part of the page, and a sign that nobody can see is seen", () => {
  const { html, says } = changing(NASTY);
  assert.doesNotMatch(html, /<img|<b data-do|<!--/);
  assert.match(says, /~~It never deletes a file\.~~ Put in <b data-do="stop">Taken out<\/b> <img src=x onerror=alert\(1\)> \*\*bold\*\* `code` <\/ins> Taken out w{900} Stays <!-- Stays/);
  assert.doesNotMatch(says, /Read All/, "what changes is never behind a button");
  assert.match(changing(partly([["stays", "It is\u202e gnihton\u202c."], ["in", " It\u200b deletes\u{e0041}. One\r- Two\u2028 \u{1f469}\u200d\u{1f4bb} \u2764\ufe0f\r"]])).says, /It is U\+202E gnihton U\+202C\. Put in It U\+200B deletes U\+E0041\. One U\+000D - Two U\+2028 \u{1f469}\u200d\u{1f4bb} \u2764\ufe0f Everything/u);
});

/** "- Entry 3 is here." */
const entries = (from, to) => Array.from({ length: to - from + 1 }, (_, k) => `- Entry ${from + k} is here.`).join("\n");
const seen = (says) => [...changed(says).matchAll(/Entry (\d+) is|Show (\d+) Lines That Stay/g)].map((m) => (m[1] ? Number(m[1]) : `+${m[2]}`));

test("a long stretch that stays folds in its middle, and the button says how many lines it holds", () => {
  const one = partly([["stays", entries(1, 30)], ["out", "\n- It is red."], ["in", "\n- It is blue."], ["stays", `\n${entries(31, 59)}`]]), { says, html } = changing(one);
  assert.deepEqual(seen(says), [1, 2, 3, "+24", 28, 29, 30, 31, 32, 33, "+23", 57, 58, 59]);
  const key = /data-do="open" data-open="([^"]*)" aria-expanded="false">Show 24 /.exec(html)[1].replace("&#35;", "#"), open = changing(one, {}, { open: new Set([key]) });
  assert.deepEqual(seen(open.says), [...Array.from({ length: 33 }, (_, k) => k + 1), "+23", 57, 58, 59]);
  assert.match(open.html, /data-do="shut" data-open="[^"]*" aria-expanded="true">Show Less</);
  const few = partly([["stays", entries(1, 12)], ["in", "\n- It is blue."], ["stays", `\n${entries(13, 24)}`]]);
  assert.equal(seen(changing(few).says).length, 24, "twelve lines stay open");
  const many = partly([["in", entries(1, 80)], ["out", `\n${entries(81, 160)}`]]);
  assert.equal(seen(changing(many).says).length, 160, "what changes does not fold");
});

test("a line of a thousand words folds in its middle too, with three rows on each side of the change", () => {
  const long = "It lists each file by its name. ".repeat(200).trim(), says = changed(changing(partly([["stays", `${long} `], ["in", "It deletes some."], ["stays", ` ${long}`]])).says);
  const [, before, held, near, after] = /Stays (.*?) Show About (\d+) Lines That Stay (.*?) Put in It deletes some\. Stays (.*?) Show About/.exec(says);
  for (const x of [before, near, after]) assert.ok(x.length > 280 && x.length < 340, `${x.length} letters`);
  assert.ok(held > 45 && held < 65, held);
});

test("what a change is about stays in sight: the words over its list, and all that a changed line or a new heading takes over", () => {
  const far = partly([["out", "- It never deletes a file.\n"], ["stays", `${entries(1, 20)}\n\nNot needed now:\n${entries(21, 40)}`], ["in", "\n- It never deletes a file."]]);
  assert.match(changed(changing(far).says), /Show \d+ Lines That Stay Not needed now: Show \d+ Lines That Stay - Entry 38 is here\./, "the item goes into the group");
  const loose = partly([["stays", `Not needed now:\n${entries(1, 20)}\nand all that is like it\n${entries(21, 40)}`], ["in", "\n- It never deletes a file."]]);
  for (const words of [/Not needed now: - Entry 1 /, /Lines That Stay and all that is like it Show/]) assert.match(changed(changing(loose).says), words, "words right under an item can belong to it");
  const inside = partly([["stays", `- Not needed now:\n${entries(1, 20).replace(/^/gm, "  ")}`], ["in", "\n  - It never deletes a file."]]);
  assert.match(changed(changing(inside).says), /Stays - Not needed now: - Entry 1 /);
  const taken = (pieces, more) => assert.equal(seen(changing(partly(pieces, more)).says).filter(Number).length, 40);
  taken([["stays", "- It opens."], ["in", "\n\nNot needed now:"], ["stays", `\n${entries(1, 40)}`]]);
  taken([["stays", "- It opens."], ["out", "\n\nNot needed now:"], ["stays", `\n${entries(1, 40)}`]]);
  taken([["stays", entries(1, 40)]], { under: ["Not included"], was: ["Done when"] });
});

test("a request to change an Order: a long reason is short, and SIA's silence is no all-clear", () => {
  const why = "It agrees with the rest of the page. ".repeat(20), { says, html } = changing(EXAMPLES.usual, { why });
  assert.match(says, /rest of the page\. Read All What Would Change/);
  assert.match(html, /class="text why folded"/);
  assert.match(changing(EXAMPLES.usual, { why: "One.\n\nTwo.\n\nThree." }).says, /Three\. Read All What/, "many short lines are long too");
  for (const x of [{ whole: false, parts: EXAMPLES.usual[0].parts }, { whole: false, parts: [] }, { whole: true, parts: [] }]) {
    const { says } = changing([{ of: "approved", says: [], ...x }]);
    assert.match(changed(says), /This comparison is not enough\. Read the whole new text\. .*The Order After the Change Deliverable/);
    assert.doesNotMatch(says, /Everything else/);
  }
});

test("nothing waits, and not known what waits, are two things", () => {
  assert.match(at(stateOf({ issues: [working(5)] }), "#/").says, /Nothing Waits for You Nearest to its end is Title 5/);
  const blind = at(stateOf({ issues: [], trouble: [{ what: "inbox", project: null, text: "What waits for you could not be read: no", since: null }] }), "#/").says;
  assert.match(blind, /Not Known What Waits for You/);
  assert.doesNotMatch(blind, /Nothing Waits/);
  assert.match(at(stateOf({ issues: [], decided: [], trouble: [{ what: "decided", project: null, text: "Not in the data.", since: null }] }), "#/").says, /What SIA decided alone could not be read/);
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

test("a project's worktrees: whose each is, for which issue, and what not to do in SIA's", () => {
  const tree = (more) => ({ branch: "main", folder: "/me/my-app", changed: 0, yours: true, issue: null, ...more });
  const page = (worktrees) => at(stateOf({ projects: [project("my-app", { worktrees })] }), "#/p/my-app").says;
  assert.match(page([tree(), tree({ branch: null, folder: "/h/work/a-0005/impl", changed: 2, yours: false, issue: "#5" }), tree({ branch: null, folder: "/h/work/a-0009/impl", changed: null, yours: false })]),
    /Worktrees main Yours, no changes\. \/me\/my-app Title 5 SIA’s, 2 files changed\. \/h\/work\/a-0005\/impl impl SIA’s\. \/h\/work\/a-0009\/impl .*start nothing there, and no git either/);
  assert.doesNotMatch(page([tree()]), /start nothing there/);
  for (const none of [[], null]) assert.doesNotMatch(page(none), /Worktrees/);
});

test("a project: its goal, or the command that gives it one", () => {
  assert.match(at(stateOf(), "#/p/my-app").says, /Lists that everybody can use\./);
  assert.match(at(stateOf(), "#/p/other").html, /sia --home ~\/sia-home project goal other &#34;/);
  const itself = at(stateOf({ projects: [project(SIA_ITSELF, { goal: { text: null, conditions: [], repo: null } })] }), `#/p/${SIA_ITSELF}`);
  assert.doesNotMatch(itself.html, /project goal/);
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

test("up next: the line in its order, what each one waits for, and what the person kept", () => {
  const { says } = at(stateOf({ issues: [queued(6), queued(7, { waitsFor: "Waits for #6, Title 6" }), suggested(9, { held: min(9) }), suggested(8)] }), "#/next");
  assert.match(says, /1 Title 6 .*2 Title 7 my-app\. Waits for #6, Title 6 .*You Kept These for Later Title 9 .*Suggested for my-app Title 8/);
  assert.match(at(stateOf({ issues: [] }), "#/next").says, /Nothing waits in line\./);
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
    return [words(/<a class="count".*?<\/a>/s.exec(line)[0]), up, words(/<b class="count">.*?<\/b>/s.exec(end)[0])];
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
  assert.match(today({}), /Nothing new since .*Nothing is in work .*Nothing in work\. Next is Title 3/);
  for (const more of [{ work: null, workWhole: null }, { trouble: GAP }]) assert.match(today(more), /Not known what is new since .*Not known what is in work .*Not known what is in work\. Next is Title 3/);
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
  const busy = at(stateOf({ issues: [], work: asked, lines: [line("default", { usual: 31, steps: STEPS.map((x) => ({ ...x, usual: x.own ? 0.02 : 10 })) })] }), "#/line/default").says;
  assert.match(busy, /All of the last 8 needed another try\. Usually 31 min, and then 40 min until your yes\./);
  assert.match(busy, /Usually .*10 min then once more for 8 of 8 .*Review Is at Review 10 min 0 of 8 passed .*Show 6 More .*1 s then 40 min until your yes/);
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
  const [, to] = /data-do="jump" data-to="([^"]*)"[^>]*>20 more wait for you</.exec(html);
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
  const steps = STEPS.map((x) => ({ ...x, usual: x.own ? 1 : 10 })), i = working(5, { step: 0, since: min(200), begun: min(200), stepSince: min(3) });
  const page = (visits, hash) => at(stateOf({ issues: [i, queued(6)], lines: [line("default", { steps })], work: wayOf(5, visits) }), hash).says.replaceAll("\u00a0", " ");
  const asked = ["0 200 180 asked", "0w 180 3 on", "0 3 now"], quick = ["0 200 197 asked", "0w 197 3 on", "0 3 now"];
  for (const [hash, late] of [["#/line/default", /Title 5 23 min, usually 10 min/], ["#/i/#5", /Implement, now 23 min, usually 10 min/], ["#/", /Title 5 .*Longer than usual/]]) assert.match(page(asked, hash), late, hash);
  for (const [hash, fine] of [["#/line/default", /Title 5 6 min/], ["#/i/#5", /Implement, now 6 min/], ["#/", /Title 5 .*About 15 min left/]]) { assert.match(page(quick, hash), fine, hash); assert.doesNotMatch(page(quick, hash), /usually 10 min|Longer than usual/, hash); }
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
  const s = floor([], []), a = { text: "Look at the page on a phone too.", project: SIA_ITSELF, line: { id: "website", name: "Website" } }, html = sound(over.ask(s, uiOf("#/", { ask: { id: "a", talks: true, ...a } })));
  assert.match(words(html), /Ask for a Change to “Website” .*For SIA itself The change goes over the Line Website, SIA itself, like any other\. .*In short Website: Look at the page on a phone too/);
  assert.doesNotMatch(html, /data-in="askProject"/);
  const title = (more) => over.asking(s, { ...a, ...more }).title, card = (title) => ({ card: { id: "c", title, body: "The Website is slow.", was: { title, body: "" } }, asked: a.text });
  assert.equal(title(), "Website: Look at the page on a phone too");
  assert.equal(over.asking(s, { text: a.text, project: "my-app" }).title, "Look at the page on a phone too");
  assert.equal(title({ line: { id: "forms", name: "forms" }, text: "The forms of the office" }), "forms: The forms of the office", "the same word in the wish does not name the Line");
  assert.equal(title({ text: "Website changes need a phone" }), "Website: Website changes need a phone");
  assert.deepEqual([title({ title: "Mine" }), title(card("Mine"))], ["Website: Mine", "Website: Mine"], "also in front of what the person or SIA wrote");
  assert.deepEqual([title({ title: "Website: Mine" }), title(card("Website: Mine"))], ["Website: Mine", "Website: Mine"], "and once");
  for (const more of [{ title: "Mine" }, { title: "Website: Mine" }, card("Mine"), card("Website: Mine")]) assert.match(words(over.ask(s, uiOf("#/", { ask: { id: "a", talks: true, ...a, ...more } }))), /In short Website: Mine (Done when|The issue)/, "what will be sent is in sight");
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
  for (const s of [stateOf(), floor([working(2, on("website"))], []), empty()]) for (const hash of VIEWS) assert.doesNotMatch(at(s, hash).says, names, hash);
  for (const sheet of ["ask", "finder", "help", "connect", "stop"]) for (const can of [true, false]) assert.doesNotMatch(words(over[sheet](stateOf(), uiOf("#/", { leader: { ...uiOf().leader, can } }))), names, sheet);
  const menu = words(over.POPS.app(stateOf(), uiOf()));
  assert.match(menu, /Runs on Cursor, 40% of its plan used, renews 18:00 Runs on Claude Code/);
  assert.deepEqual([menu.match(/Cursor/g).length, menu.match(/Claude Code/g).length], [1, 1]);
  for (const settings of [{ programs: null, plan: null }, { programs: [], plan: null }]) assert.doesNotMatch(words(over.POPS.app(stateOf({ settings: { ...stateOf().settings, ...settings } }), uiOf())), /Runs on/);
});

// ---------- an issue ----------

test("a question: its choices in full, the one SIA would take, and own words only where SIA takes them", () => {
  const page = at(stateOf(), "#/i/#1");
  assert.match(page.says, /Which format\? Both are easy\. Text SIA would take this\. JSON Or in your own words Answer/);
  const yesNo = at(stateOf(), "#/i/#2");
  assert.match(yesNo.html, /data-do="refuse"[^>]*><b>Do not start it…/);
  assert.doesNotMatch(yesNo.html, /id="own"/);
});

test("a question that takes no answer here says what one can do", () => {
  const page = (i) => at(stateOf({ issues: [i] }), `#/i/#${i.n}`);
  assert.match(page(question(1, { options: [], item: null }, { can: [] })).says, /SIA takes no answer to this here\. You can only read it\./);
  assert.match(page(question(1, { options: [], item: null }, { can: [], url: "https://github.com/me/x/issues/1" })).says, /You can open it on GitHub\./);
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

test("with the page's yes switched off the command stands there; with it on, the button", () => {
  const off = stateOf({ issues: [suggested(8), failed(4)] }), on = stateOf({ issues: [suggested(8, { can: ["accept", "dismiss"] }), failed(4, { can: ["retry", "drop"] })] });
  assert.ok(button(at(off, "#/i/#8").html, "Do It…"));
  assert.match(over.POPS.type(off, uiOf(), { id: "#8" }), /<code>sia --home ~\/sia-home approve 8<\/code>/);
  assert.match(at(off, "#/i/#4").says, /SIA takes this yes only from a terminal\. The page shows it a few seconds later\. sia --home ~\/sia-home approve 4 Copy/, "in sight, not behind a button");
  assert.match(button(at(on, "#/i/#8").html, "Do It"), /data-do="accept"/);
  assert.match(at(on, "#/i/#4").says, /Try Again Or in your own words Try This/);
});

test("a Run that stands part-way is stopped, and goes on without words or by its command", () => {
  const can = failed(4, { can: ["retry", "drop"], partWay: 315 }), not = failed(4, { can: ["drop"], partWay: 315 });
  assert.match(at(stateOf({ issues: [can] }), "#/i/#4").says, /Stopped my-app.*The check failed: 3 tests\. Go On /);
  assert.doesNotMatch(at(stateOf({ issues: [can] }), "#/").says, /did not work/i);
  assert.doesNotMatch(at(stateOf({ issues: [can] }), "#/i/#4").html, /id="own"/);
  assert.match(over.POPS.type(stateOf({ issues: [not] }), uiOf(), { id: "#4" }), /<code>sia --home ~\/sia-home resume 315<\/code>/);
  assert.match(at(stateOf({ issues: [not] }), "#/i/#4").says, /SIA goes on with this from a terminal\. The page shows it a few seconds later\. sia --home ~\/sia-home resume 315 Copy/);
});

test("what is just so says so, and never asks to wait a moment", () => {
  const s = stateOf({ issues: [question(1, { options: [], item: null }, { can: [], since: stateOf().now - 5000 })] });
  assert.match(at(s, "#/i/#1").says, /waits for under a minute/);
  assert.match(at(s, "#/").says, /just now/);
});

test("an Order in the queue of its own project is typed with quotes, as the shell wants it", () => {
  const i = suggested(8, { key: "my-app#4", label: "my-app#4", n: 4 });
  assert.match(over.POPS.type(stateOf({ issues: [i] }), uiOf(), { id: "my-app#4" }), /approve &#39;my-app#4&#39;<\/code>/);
});

test("why SIA proposes something stands under its title, and is not said again below", () => {
  const ask = "## Why\nTwo people asked for it.\n\n## Deliverable\nA list by date.", from = { ...suggested(8).from, who: "sia", why: "SIA chose it as its next work.", says: "Two people asked for it." };
  const says = (i) => at(stateOf({ issues: [i] }), "#/i/#8").says.split("Two people asked for it.");
  const [, after, ...more] = says(suggested(8, { ask, from }));
  assert.deepEqual([more, /What SIA Proposed Deliverable A list by date\./.test(after)], [[], true]);
  assert.match(at(stateOf({ issues: [suggested(8, { ask, from })] }), "#/next").says, /Title 8 Two people asked for it/);
  assert.equal(says(queued(8, { ask, from })).length, 2, "it is there also once it is approved");
});

test("an issue in work shows its stations, what happens at the one it is at, and where its copy is; a dropped one can come back", () => {
  assert.match(at(stateOf(), "#/i/#5").says, /Implement, now 8 min Is at Implement.*Review, to come Deliver, to come Asks you first\..*For 8 min Started 8 min ago\. On Default Line, an issue usually takes 12 min\..*Its worktree \/work\/my-app\/a-0005/);
  assert.ok(button(at(stateOf(), "#/i/#11").html, "Bring Back"));
  assert.match(at(stateOf({ issues: [working(5, { line: "none", since: null })] }), "#/i/#5").says, /SIA’s data does not say which station it is at\./);
});

test("very long texts fold or step down, and are never cut where somebody decides", () => {
  const long = `${"Everybody who has many entries waits for the list. ".repeat(60)}The end.`, i = question(1, { text: long, options: [long, "No"], lean: null, why: long, whole: `${long}\n${long}` }, { title: long, ask: long });
  const { html, says } = at(stateOf({ issues: [i] }), "#/i/#1");
  assert.match(html, /<h1 tabindex="-1" class="long">/);
  assert.equal(says.match(/The end\./g).length >= 4, true, "all of each text is on the page, folded or not");
  assert.match(html, /Read All, about \d+ minutes/);
  for (const hash of VIEWS) at(stateOf({ issues: [i, review(3, {}, { title: long, result: { ...review(3).result, says: long, care: long } }), failed(4, { title: long }), working(5, { title: long }), queued(6, { title: long }), suggested(8, { title: long }), done(10, { title: long })], projects: [project("my-app", { goal: { text: long, conditions: [], repo: null } })] }), hash);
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
  assert.match(row(""), /Which format\? Both are easy\. SIA would take “Text”\. Text JSON$/, "a short one is answered in its row");
  assert.match(row("I would take Text.\n\nJSON cannot be undone."), /Look at It$/);
  const plainer = above({ why: "Both are easy.\n\nThe old files are deleted.", whole: "Which format?\n\nBoth are easy.\n\nThe old files are deleted.\n\nChoices:\n- Text\n- JSON" });
  assert.match(plainer.head, /Both are easy\. The old files are deleted\./);
  assert.doesNotMatch(plainer.rest, /Both are easy/, "it is not there twice");
  assert.match(plainer.rest, /Text SIA would take this\. JSON/);
  assert.match(above({ whole: "Which format?\n\nBoth are easy.\n\nThis deletes the old files:\n\nChoices:\n- Text\n- JSON" }).head, /This deletes the old files:/, "a line that ends like a heading says something too");
  assert.match(above({}, { ask: "The text of the Order." }).rest, /The text of the Order\./);
  const start = at(stateOf({ issues: [mayStart(2, { ask: `Why you are asked: SIA proposed it.${" Because it is slow.".repeat(12)} It deletes the old list.` })] }), "#/i/#2").html;
  assert.match(words(start.split('<div class="choices"')[0]), /What SIA Proposed .* It deletes the old list\./, "a yes starts all of it");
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

test("above every page: the pause, and since when things are not known; many are folded", () => {
  assert.match(at(stateOf({ settings: { ...stateOf().settings, paused: { by: "you", since: min(5), why: "Holidays" } } }), "#/next").says, /You paused SIA 11:55\. “Holidays” What is in work goes on.*Start Again/);
  assert.match(at(stateOf({ settings: { ...stateOf().settings, paused: { by: "sia", since: null, why: null } } }), "#/").says, /SIA paused itself\. Its last tries all failed\./);
  const trouble = ["a", "b", "c", "d"].map((x) => ({ what: "issues", project: "my-app", text: `Could not read ${x}.`, since: null }));
  const { says } = at(stateOf({ trouble }), "#/");
  assert.match(says, /Could not read a\. Could not read b\. Show 2 More Things/, "one that never was read says no time");
  assert.doesNotMatch(says, /Could not read c/);
  assert.match(at(stateOf({ trouble }), "#/", { open: new Set(["trouble"]) }).says, /Could not read d/);
});

test("a SIA that does not run is said, with the command that starts it; nobody is offered to stop it", () => {
  const off = (more = {}) => stateOf({ settings: { ...stateOf().settings, running: false, ...more } });
  assert.match(at(off(), "#/").says, /SIA is not running\. You can decide, ask and sort.*sia --home ~\/sia-home serve Copy/);
  assert.match(at(off({ paused: { by: "you", since: min(5), why: null } }), "#/").says, /You paused SIA 11:55\. Nothing new starts\./);
  assert.match(at(off(), "#/next").says, /Nothing starts until SIA runs\./);
  for (const s of [stateOf(), stateOf({ settings: { ...stateOf().settings, running: null } }), empty({ settings: { ...stateOf().settings, running: false } })]) assert.doesNotMatch(at(s, "#/").says, /not running/);
  assert.deepEqual([off(), stateOf()].map((s) => COMMANDS(s, { side: true }).some((c) => c.act === "stopAsk")), [false, true]);
});

test("a SIA that does one Run at a time ends when nothing is left to do, and that is said only when something waits for it", () => {
  const one = (issues) => stateOf({ settings: { ...stateOf().settings, running: false, atOnce: 1 }, issues }), all = stateOf().issues;
  assert.ok(all.some((i) => i.state === "queued"));
  assert.match(at(one(all), "#/").says, /SIA is not running\..*sia --home ~\/sia-home serve Copy/);
  assert.doesNotMatch(at(one(all.filter((i) => i.state !== "queued")), "#/").says, /not running/);
});

// ---------- sheets and menus ----------

test("asking: words first, then the project; what would be sent is in sight before it is", () => {
  const s = stateOf(), html = sound(over.ask(s, uiOf("#/", { ask: { text: "Sort the list by date. It is a mess.", project: "my-app" } })));
  assert.ok(html.indexOf('id="asktext"') < html.indexOf('data-in="askProject"'));
  assert.match(words(html), /What SIA Gets In short Sort the list by date Done when/);
  assert.match(sound(over.ask(s, uiOf())), /data-do="askSend"[^>]* disabled/);
  assert.match(words(over.ask(s, uiOf("#/", { ask: { text: "", project: "" } }))), /Choose a project/);
});

test("where asking starts nothing, the sheet says that it waits for a yes and with which command", () => {
  const says = (can) => words(over.ask(stateOf({ projects: [project("my-app", { can })] }), uiOf("#/", { ask: { text: "Sort it", project: "my-app" } })));
  assert.match(says(["ask"]), /Nothing starts yet: it waits among the suggestions for your yes\. You say yes in a terminal, with its number: sia --home ~\/sia-home approve 12 .*Send$/);
  assert.match(says(["ask", "later"]), /Keep for Later Start$/);
  assert.doesNotMatch(says(["ask", "later"]), /terminal/);
});

test("the leader: offered only where it is there; its draft and its question are in the sheet", () => {
  const s = stateOf(), leader = uiOf().leader, asks = (l, a = {}) => words(sound(over.ask(s, uiOf("#/", { ask: { text: "Sort it", project: "my-app", talks: true, ...a }, leader: { ...leader, ...l } }))));
  assert.doesNotMatch(asks({ can: null }), /Let SIA|Claude Code is not/);
  assert.match(asks({ can: false }), /the program that it needs for that is not on this computer/);
  assert.match(asks({ can: true }), /Let SIA Write It/);
  assert.match(asks({ can: true, busy: true, raw: "I look at it" }), /SIA is writing… I look at it/);
  assert.match(asks({ can: true, said: { text: "By which date?", error: null } }), /By which date\? Your answer to SIA/);
  assert.match(asks({ can: true, said: { text: "", error: "It did not reply." } }), /It did not reply\. Let SIA Write It Again/);
  assert.match(asks({ can: true, said: { text: "Here it is.", error: null } }, { card: { id: "p", title: "Sort by date", body: "All of it" } }), /SIA Wrote This In short Sort by date The issue All of it/);
  assert.match(asks({ can: true, said: { text: "A note.", error: null } }, { note: { id: "p", kind: "note", title: "A thought", body: "Later", where: "me/goal" } }), /A thought Later File It It becomes an issue of me\/goal\./);
  assert.match(asks({ can: true, earlier: { id: "p", title: "From yesterday" } }, { text: "" }), /You did not send what SIA wrote for you earlier, “From yesterday”/);
});

test("what would be sent: the draft that SIA wrote, or the person's words with what the page makes of them", () => {
  const s = stateOf();
  assert.deepEqual(over.asking(s, { text: "Sort the list. Please!", project: "my-app" }), { project: "my-app", title: "Sort the list", ask: "Sort the list. Please!", doneWhen: ["It does what you wrote.", "A new test proves it, and all others still pass."] });
  assert.deepEqual(over.asking(s, { text: "x", project: "my-app", card: { title: " Sort ", body: " All " } }), { project: "my-app", title: "Sort", ask: "All", doneWhen: [] });
  for (const a of [{ text: "x", project: "" }, { text: " ", project: "my-app" }, { text: "x", project: "my-app", card: { title: "", body: "b" } }]) assert.equal(over.asking(s, a), null);
});

test("what the person and SIA wrote for a wish is all there: words since the draft, their own ones, and what made room", () => {
  const s = stateOf(), card = { id: "p", title: "Sort by date", body: "All of it" }, a = { id: "a", text: "Sort it, please", asked: "Sort it", project: "my-app", card };
  assert.equal(over.asking(s, a).ask, "All of it\n\n## In my own words\n\nSort it, please");
  assert.equal(over.asking(s, { ...a, text: "Sort it" }).ask, "All of it");
  assert.equal(over.asking(s, { ...a, own: true }).ask, "Sort it, please");
  const says = (ask, more = {}) => words(sound(over.ask(s, uiOf("#/", { ask, ...more }))));
  assert.match(says(a), /You changed your own words after SIA wrote this\. They go along, below the issue\. Use My Own Words Instead/);
  assert.match(says({ ...a, own: true }), /SIA wrote “Sort by date” for this\. Use What SIA Wrote .*What SIA Gets/);
  const note = { id: "n", kind: "note", title: "A thought", body: "Later", where: "me/goal" };
  assert.match(says({ ...a, card: null, note }), /File It It becomes an issue of me\/goal\. Use My Own Words Instead/);
  assert.match(says({ ...a, card: null, note, own: true }), /SIA wrote “A thought” for this\. Use What SIA Wrote .*Send$/);
  assert.match(says(a, { asides: [{ id: "b", text: "A red\nbutton" }] }), /You did not send “A red button” yet\. Open It Throw It Away/);
  const leader = { ...uiOf().leader, can: true, cards: [{ ...card, id: "q", title: "For another one", kind: "order" }] };
  assert.match(says(a, { leader }), /You did not send what SIA wrote for you earlier, “For another one”/);
  assert.match(says({ ...a, talks: false }, { leader: { ...leader, busy: true } }), /SIA is still writing out something else that you asked for/);
});

test("the SIA menu: how SIA does, the theme as one choice of three, and Stop behind a second click", () => {
  const html = sound(over.POPS.app(stateOf(), uiOf("#/", { theme: "dark" })));
  assert.match(words(html), /At work Runs on Cursor, 40% of its plan used, renews 18:00.*Pause New Work.*As the System Light Dark.*Connect a Project….*Stop SIA…/);
  assert.match(html, /aria-checked="true"[^>]*data-do="theme" +data-theme="dark"/);
  assert.match(html, /data-do="stopAsk"/);
  assert.doesNotMatch(html, /data-do="stop"/);
  assert.match(sound(over.stop(stateOf(), uiOf())), /data-do="stop"/);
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
