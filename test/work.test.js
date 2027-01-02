// What a page asks of the state, and what a move makes of it (src/work.js). The state is what src/desk.js makes; here only the parts asked for.
import { test } from "node:test";
import assert from "node:assert/strict";
import { short } from "../src/parts.js";
import { FIRST_TESTS, after, askedAgain, askedNext, comesAfter, doingNow, done, draft, find, goalOf, nameOf, needsYou, neverIn, news, nextStep, onceMore, progress, queued, search, since, stepsAfter, suggested, testsAsked, working } from "../src/work.js";

const NOW = 100 * 3600_000;
const LINE = { id: "default", steps: [{ id: "implement", does: "Writes the change." }, { id: "review", does: "Reads it." }, { id: "land", does: null }] };
const issue = (n, state, over = {}) => ({ key: `#${n}`, label: `#${n}`, n, project: "app", title: `T${n}`, ask: "", state, since: n, doneAt: null, step: 0, stepSince: null, line: "default", need: null, waitsFor: null, held: null, first: null, partWay: null, digest: `d${n}`, serves: null, touches: null, doing: null, from: { who: "you" }, can: ["x"], ...over });
const stateOf = (issues = [], over = {}) => ({ now: NOW, projects: [{ id: "app", name: "app", what: null, lines: ["default"], goal: { text: null, conditions: [] } }], lines: [LINE], work: null, decided: [], trouble: [], issues, settings: { paused: false, lastVisit: null }, ...over });
const keys = (issues) => issues.map((i) => i.key);

test("the lists of a page: each in its own order, for one project or for all", () => {
  const s = stateOf([
    issue(1, "needs", { need: { kind: "failed" } }), issue(2, "needs", { need: { kind: "question" }, since: 9 }), issue(3, "needs", { need: { kind: "question" }, since: null }), issue(4, "needs", { need: { kind: "review" }, project: "other" }),
    issue(5, "working"), issue(6, "working", { step: 1 }), issue(7, "queued", { rank: 2 }), issue(8, "queued", { rank: 1 }), issue(9, "suggested"), issue(10, "suggested", { since: 1, serves: "c1" }), issue(11, "done", { doneAt: 5 }), issue(12, "done", { doneAt: 7 }),
  ]);
  assert.deepEqual([needsYou, working, queued, suggested, done].map((list) => keys(list(s))), [["#3", "#2", "#4", "#1"], ["#6", "#5"], ["#8", "#7"], ["#10", "#9"], ["#12", "#11"]]);
  assert.deepEqual([keys(needsYou(s, "other")), keys(queued(s, "other"))], [["#4"], []]);
});

test("an issue is found by its number or its key, and one without a number by its key alone", () => {
  const s = stateOf([issue(4, "queued"), issue(4, "queued", { key: "other#4", project: "other" }), issue(null, "needs", { key: "item:16", label: "", title: "Which plan comes first, the one for phones or the other?" })]);
  assert.deepEqual([find(s, { project: "other", n: 4 }).key, find(s, { key: "#4" }).project, find(s, { key: "item:16" }).n, find(s, { project: "app", n: "item:16" }).n], ["other#4", "app", null, null]);
  assert.deepEqual([find(s, { project: "app", n: null }), find(s, { project: "app" }), find(s, { key: "#9" })], [null, null, null]);
  assert.deepEqual([nameOf(s.issues[0]), nameOf(s.issues[2])], ["#4", "“Which plan comes first, the one for…”"]);
});

test("what is not known is never taken for good news", () => {
  const s = stateOf([issue(1, "done", { doneAt: NOW })]);
  assert.deepEqual([since(s, null), news(s).finished, doingNow(s, issue(5, "working", { step: 2 }))], [null, [], null]);
});

test("how long ago, and what is new since the last look", () => {
  const ago = (min) => NOW - min * 60_000;
  const s = stateOf([issue(1, "done", { doneAt: ago(10) }), issue(2, "done", { doneAt: ago(90) }), issue(3, "suggested", { since: ago(5), from: { who: "sia" } }), issue(4, "suggested", { since: ago(5) }), issue(5, "needs", { since: ago(1), need: { kind: "failed" } })], {
    decided: [{ project: "app", at: ago(3) }, { project: "app", at: null }], settings: { lastVisit: ago(60) },
  });
  assert.deepEqual([0, 4, 125, 47 * 60, 49 * 60].map((min) => since(s, ago(min))), ["now", "4 min", "2 h", "47 h", "2 d"]);
  const { finished, failed, decided, suggested: found } = news(s);
  assert.deepEqual([keys(finished), keys(failed), decided.length, keys(found)], [["#1"], ["#5"], 1, ["#3"]]);
});

test("where an issue is on its Line, and what happens to it there", () => {
  const s = stateOf();
  const steps = (i) => progress(s, i).map((step) => step.state).join(" ");
  assert.deepEqual([issue(1, "working", { step: 1 }), issue(1, "done", { step: 3 }), issue(1, "queued"), issue(1, "dropped", { step: 1 }), ...["question", "review", "failed"].map((kind) => issue(1, "needs", { step: 1, need: { kind } }))].map(steps),
    ["done now todo", "done done done", "todo todo todo", "done todo todo", "done wait todo", "done done todo", "done failed todo"]);
  assert.equal(doingNow(s, issue(1, "working", { step: 1 })), "Reads it.");
  assert.equal(doingNow(s, issue(1, "working", { doing: { 0: ["one", "two"] }, stepSince: NOW - 15_000 })), "two");
});

test("of an issue for a folder on this computer no station says that it goes to GitHub, also where the Line has projects there", () => {
  const steps = LINE.steps.map((x) => (x.id === "land" ? { ...x, does: "Opens a pull request on GitHub." } : x));
  const s = stateOf([], { lines: [{ ...LINE, steps }], projects: [{ id: "app", merges: "ask" }, { id: "garden", merges: "copy" }] }), says = (project) => doingNow(s, issue(1, "working", { step: 2, project }));
  assert.deepEqual([says("app"), says("gone"), says("garden")], [steps[2].does, steps[2].does, "Merges it into SIA's copy of the project. Your own folder stays as it is until you bring the change in."]);
  assert.equal(doingNow(s, issue(1, "working", { step: 1, project: "garden" })), "Reads it.");
});

test("nothing of a project came into the person's folder yet: only what is sure of that counts", () => {
  const of = (ins, more) => neverIn({ projects: [{ id: "my-app", whole: true, closedSince: null, ...more }], issues: [...ins.map((inFolder) => ({ project: "my-app", inFolder })), { project: "other", inFolder: true }] }, "my-app");
  assert.deepEqual([of([]), of([null, false]), of([false, true]), of([false], { whole: false }), of([false], { closedSince: 1 }), neverIn({ projects: [], issues: [] }, "my-app")], [true, true, false, false, false, false]);
});

test("words find projects and issues, and what somebody typed becomes an issue that serves the goal", () => {
  const goal = { text: "Lists for everybody.", conditions: [{ id: "c1", text: "Lists open quickly", met: true }, { id: "c2", text: "Lists can be printed", met: false }] };
  const s = stateOf([issue(1, "done", { title: "Print a list", serves: "c2" }), issue(2, "needs", { title: "Print in colour", need: { kind: "question" } }), issue(3, "dropped", { serves: "c2" })]);
  s.projects[0].goal = goal;
  assert.deepEqual([keys(search(s, " print  ").issues), search(s, "APP").projects.length, search(s, "nowhere").issues], [["#2", "#1"], 1, []]);
  assert.deepEqual([goalOf(s, "app").met, goalOf(s, "app").total, goalOf(s, "app").conditions.map((c) => keys(c.issues))], [1, 2, [[], ["#1"]]]);
  const typed = draft(s, "app", "make lists that can be printed. On paper, please.");
  assert.deepEqual([typed.title, typed.ask, typed.serves], ["Make lists that can be printed", "make lists that can be printed. On paper, please.", "c2"]);
  assert.equal(draft(s, "app", "week numbers\nfor all\n\n> From which day on?\n\nMonday").title, "Week numbers for all", "what stands below is no part of it");
  assert.equal(draft(stateOf(), "app", "x").serves, null, "a goal without conditions");
  const when = (text) => draft(stateOf(), "app", text).doneWhen.length;
  assert.deepEqual([when("Milk costs 2."), when("Say it when done when it rains."), when("Milk costs 2.\n\n## Done when\n- It is so."), when("Milk costs 2.\nDone when: it is so.")], [2, 2, 0, 0], "a text says itself when it is done, or gets two lines for that");
  const unknown = stateOf([], { projects: [{ ...s.projects[0], goal: { text: "Lists.", conditions: null } }] });
  assert.deepEqual([goalOf(unknown, "app"), draft(unknown, "app", "x").serves], [{ text: "Lists.", met: null, total: null, conditions: null }, null], "not known is not none");
});

test("a wish is called by its first sentence, and by the beginning of that with a sign that there is more when it is long", () => {
  const called = (text) => draft(stateOf(), "app", text).title, hours = "please write on my page when we are open: Monday to Saturday from 9:00 to 18:00, closed on Sunday.";
  assert.equal(called(hours), "Please write on my page when we are open: Monday to Saturday from 9:00 to 18:00, closed on Sunday", "nothing of it is missing where there is room");
  assert.equal(called("Show the teas. They should all be there."), "Show the teas");
  assert.equal(called(`${hours.slice(0, -1)}, and from June on also from 19:00 to 22:00 in the garden.`), "Please write on my page when we are open: Monday to Saturday from 9:00 to 18:00, closed on Sunday…", "the end of a word, and no comma after it");
  assert.equal(called("Change these:\n\n- the colour\n- the size"), "Change these", "a list after it is not part of its name");
  assert.equal(called("\u8336".repeat(120)), `${"\u8336".repeat(100)}…`, "a text without spaces");
});

test("a long text is cut at the end of a word or between two characters, and never through the middle of an emoji", () => {
  const name = (title) => nameOf(issue(null, "needs", { label: "", title }));
  assert.deepEqual([name(`${"x".repeat(39)}😀 and more`), name("😀".repeat(40)), short(`${"x".repeat(79)}😀 and more`)], [`“${"x".repeat(39)}😀…”`, `“${"😀".repeat(40)}”`, `${"x".repeat(79)}😀…`]);
});

// ---------- after() ----------

const move = (name, key, over = {}) => ({ id: 1, name, key, project: "app", at: NOW, phase: "waiting", body: {}, url: "", made: null, ...over });
const one = (s, key) => s.issues.find((i) => i.key === key);
const pick = (o, ...names) => Object.fromEntries(names.map((n) => [n, o[n]]));

test("what each move makes of an issue, until SIA's records show it", () => {
  const item = (takes, starts = false) => ({ need: { kind: "question", starts, item: { n: 14, digest: "d", takes } }, step: 1 }), left = { need: { kind: "question", starts: true, item: null } };
  const cases = [
    ["accept", issue(1, "suggested"), "queued"], ["accept", issue(1, "suggested", { held: 5, partWay: 3 }), "working"],
    ["retry", issue(1, "needs", { need: { kind: "failed" } }), "queued"], ["retry", issue(1, "needs", { need: { kind: "failed" }, partWay: 3 }), "working"],
    ["dismiss", issue(1, "suggested"), "dropped"], ["drop", issue(1, "working"), "dropped"], ["drop", issue(1, "needs", { need: { kind: "failed" } }), "dropped"],
    ["hold", issue(1, "queued"), "suggested"], ["hold", issue(1, "working"), "suggested"], ["restore", issue(1, "dropped"), "suggested"], ["first", issue(1, "queued"), "queued"],
    ["accept", issue(1, "needs", left), "queued"], ["dismiss", issue(1, "needs", left), "dropped"], ["hold", issue(1, "needs", left), "suggested"],
    ["answer", issue(1, "needs", item(["answer"])), "working"], ["answer", issue(1, "needs", item(["accept", "reject"], true)), "queued", "/api/waiting/accept"], ["answer", issue(1, "needs", item(["accept", "reject"], true)), "dropped", "/api/waiting/reject"], ["answer", issue(1, "needs", item(["accept", "reject"])), "working", "/api/waiting/accept"],
  ];
  for (const [name, before, state, url = ""] of cases) {
    const m = move(name, "#1", { url, body: { digest: "d" }, was: before });
    const now = one(after(stateOf([before]), [m]), "#1");
    assert.deepEqual(pick(now, "state", "need", "can", "move"), { state, need: null, can: [], move: m }, `${name} ${url} on one that is ${before.state}`);
    assert.equal(before.can.length, 1, "what the server said is not changed");
  }
  const [mine] = after(stateOf(), [move("ask", "ask:1", { title: "Print a list", body: { title: "Print a list", body: "On paper." } })]).issues;
  assert.deepEqual(pick(mine, "key", "n", "title", "ask", "state", "line", "can"), { key: "ask:1", n: null, title: "Print a list", ask: "On paper.", state: "suggested", line: "default", can: [] });
  const held = one(after(stateOf([issue(1, "working")]), [move("hold", "#1")]), "#1");
  assert.deepEqual([held.held, held.since], [NOW, NOW]);
});

test("the records that show a move win over it", () => {
  const taken = after(stateOf([issue(1, "working", { since: 50 })]), [move("accept", "#1", { phase: "sent", was: issue(1, "suggested") })]);
  assert.deepEqual(pick(one(taken, "#1"), "state", "since", "can", "move"), { state: "working", since: 50, can: ["x"], move: null });
  assert.equal(one(after(stateOf([issue(1, "done")]), [move("drop", "#1")]), "#1").state, "done");
});

test("a yes to go on stays shown until the records of that Run follow", () => {
  const was = issue(1, "suggested", { held: 5, partWay: 3 });
  const now = (state, partWay) => pick(one(after(stateOf([issue(1, state, { partWay })]), [move("accept", "#1", { id: 7, phase: "sent", was })]), "#1"), "state", "move");
  assert.deepEqual([now("needs", 3).state, now("needs", 3).move.id], ["working", 7], "SIA took the yes, and the Run still reads as stopped");
  assert.deepEqual([now("working", null), now("needs", 4)], [{ state: "working", move: null }, { state: "needs", move: null }]);
  const old = issue(1, "needs", { need: { kind: "failed" }, partWay: 3, begun: 20 });
  assert.equal(one(after(stateOf([old]), [move("retry", "#1", { was: old })]), "#1").since, 20, "it is the same Run, and it began long ago");
});

test("the line after a move: to the front, out of it, and into it", () => {
  const s = stateOf([issue(1, "queued"), issue(2, "queued", { first: 5 }), issue(3, "queued"), issue(4, "queued", { waitsFor: "Waits for #3" }), issue(5, "suggested")]);
  const line = (...moves) => keys(queued(after(s, moves)));
  assert.deepEqual([line(), line(move("first", "#3", { was: s.issues[2] })), line(move("drop", "#2")), line(move("accept", "#5", { was: s.issues[4] }))], [["#2", "#1", "#3", "#4"], ["#3", "#2", "#1", "#4"], ["#1", "#3", "#4"], ["#2", "#1", "#3", "#5", "#4"]]);
});

test("a question that belongs to no issue is gone once it is answered", () => {
  const alone = issue(null, "needs", { key: "item:16", label: "", need: { kind: "question", starts: false, item: { n: 16, digest: "d", takes: ["answer"] } } });
  assert.deepEqual(after(stateOf([alone]), [move("answer", "item:16", { body: { digest: "d" }, was: alone })]).issues, []);
});

test("a move that did not reach SIA changes nothing and stays with the issue", () => {
  const m = move("drop", "#1", { phase: "failed", why: "SIA said no.", text: "too big" });
  const s = after(stateOf([issue(1, "queued")]), [m]);
  assert.deepEqual([one(s, "#1").state, one(s, "#1").can, one(s, "#1").move, s.moves], ["queued", ["x"], m, [m]]);
});

test("an issue once more: its title is the first sentence, its words follow once, and what it is done with stands apart from them", () => {
  const WHY = "SIA did this once (#4), and that change does not fit my files any more. Do it again, from the project as it is now.", of = (title, ask) => onceMore(issue(4, "done", { title, ask }));
  assert.deepEqual(of("Bread costs 3", "Bread costs 3. It was 2 before.\n\nDone when:\n- It does what you wrote.\n- A new test proves it."), { text: `Bread costs 3.\n\n${WHY}\n\nIt was 2 before.`, doneWhen: ["It does what you wrote.", "A new test proves it."] });
  assert.deepEqual(of("Bread costs 3", "Bread costs 3."), { text: `Bread costs 3.\n\n${WHY}`, doneWhen: null });
  assert.deepEqual(of("Is it open?", "Is it open? The shop says it."), { text: `Is it open?\n\n${WHY}\n\nThe shop says it.`, doneWhen: null });
  assert.equal(of("Bread costs 3", "bread costs 3! Really.").text, `Bread costs 3.\n\n${WHY}\n\nReally.`);
  assert.equal(of("Bread", "Breadcrumbs go away.").text, `Bread.\n\n${WHY}\n\nBreadcrumbs go away.`, "a longer word is another one");
  assert.equal(of("Show the week", "Each week has a number.").text, `Show the week.\n\n${WHY}\n\nEach week has a number.`);
  const headed = "## Deliverable\nA list.\n\n## Done when\n* It opens.\n\n* It is\n", after = "## Done when\n- It opens.\n\n## Not included\n- Paper.";
  assert.deepEqual(of("A list", headed), { text: `A list.\n\n${WHY}\n\n## Deliverable\nA list.`, doneWhen: ["It opens.", "It is"] });
  for (const ask of [after, "Milk.\n\nDone when: it is so.", "Milk.\n\nDone when all of this is so:\n- It opens.", "Milk.\n\nDone when\nit is so."]) assert.deepEqual(of("A list", ask), { text: `A list.\n\n${WHY}\n\n${ask}`, doneWhen: null }, "what is no list at its end stays where it is");
});

test("an issue once more has the words that the person added with a yes, and not those of SIA", () => {
  const note = (who, says) => `\n\n## Note from the approval\n\n${says}\n\n(${who} wrote this when approving the Order. Where it narrows the scope or adds facts, this section counts.)`;
  const { text, doneWhen } = onceMore(issue(4, "done", { title: "Mint tea", ask: `Mint tea. It is new.\n\nDone when:\n- It is there.${note("SIA", "Small.")}${note("The decision maker", "It has no caffeine.")}` }));
  assert.match(text, /^Mint tea\.\n\nSIA did this once [^\n]+\n\nIt is new\.\n\nIt has no caffeine\.$/);
  assert.deepEqual(doneWhen, ["It is there."], "the list is at the end of the text that the person sent");
});

test("which issue asks for one once more: the newest of that project that was not dropped", () => {
  const first = issue(4, "done"), again = (n, state, over) => issue(n, state, { ask: onceMore(first).text, ...over }), of = (...others) => askedAgain(stateOf([first, ...others]), first)?.key ?? null;
  assert.deepEqual([of(), of(again(7, "dropped")), of(again(7, "queued", { project: "other" })), of(issue(7, "queued", { ask: "See #4." }))], [null, null, null, null]);
  assert.deepEqual([of(again(7, "done"), again(9, "suggested")), of(again(9, "dropped"), again(7, "working"))], ["#9", "#7"]);
  assert.equal(askedAgain(stateOf([issue(44, "done"), again(7, "queued")]), issue(44, "done")), null, "a number that begins alike");
});

test("the steps that an issue leaves for later are the list under those words, as SIA or a person wrote them", () => {
  const of = (ask, more) => stepsAfter(issue(1, "done", { ask, ...more })), H = "## Later, not part of it";
  assert.deepEqual(of(`## What\nTeas.\n\n${H}\n\n- A basket\n- Paying\n\n## Done when\n- It opens.`), ["A basket", "Paying"]);
  for (const same of [`Teas.\r\n\r\n${H}\r\n- A basket\r\n- Paying\r\n`, "Teas.\n\nlater, not part of it:\n* A basket\n\n* Paying", "**Later, not part of it**\n1. A basket\n2) Paying", "## 3. Later (not part of it) ##\n+ A basket\n• Paying",
    `${H} (in this order)\n\nThe order is my choice:\n\n - [ ] A basket\n- [x] Paying`, `${H}\n- A basket\n - Paying`, `${H}\n  - A basket\n  - Paying`, ...["## Not part of it", "Done when:", "**Done when**", "---", "What I chose:"].map((next) => `${H}\n- A basket\n- Paying\n${next}\n- Refunds`)]) assert.deepEqual(of(same), ["A basket", "Paying"], same);
  assert.deepEqual(of(`${H}\n- A basket that keeps\n  what was chosen\n- Paying\n\nThat is my choice.\n\n- Refunds`), ["A basket that keeps what was chosen", "Paying"]);
  assert.deepEqual(of(`${H}\n- A basket\n\t- It shows the sum\n  - and the number\n\n  It stays there.\n\n- Paying with:\n  - a card`), ["A basket. It shows the sum. and the number. It stays there.", "Paying with: a card"], "what stands further in belongs to its step");
  assert.deepEqual(["Teas.\n\n## Not part of it\n- Paying", "Later, not part of it is the basket.\n- Paying", "We do it later, not part of it\n- Paying", H, `${H}\n\nNothing.\n\n## Done when\n- It opens.`, `${H}\n\nDone when:\n- It opens.`, null].map((x) => of(x)), Array(7).fill([]));
  assert.deepEqual(of(`${H}\n- A basket\n- Pay`, { askWhole: false }), [], "the rest of it is not here");
});

test("the next step of a wish takes the steps after it along, so each finished one leads to the next, and its issue is found", () => {
  const first = issue(1, "done", { title: "Show the teas", ask: "Teas.\n\n## Later, not part of it\n- A basket. It keeps what was chosen\n- Is it paid?\n- Mails" }), { text } = nextStep(first);
  assert.equal(text, "A basket. It keeps what was chosen.\n\nThis is the next step after #1, “Show the teas”.\n\nLater, not part of it:\n\n- Is it paid?\n- Mails");
  assert.deepEqual([draft(stateOf(), "app", text).title, ...comesAfter(text)], ["A basket", "This is the next step after #1, “Show the teas”.", "This is the next step after #1,"]);
  const second = issue(2, "done", { title: "A basket", ask: `${text}\n\nDone when:\n- It does what you wrote.` }), third = issue(3, "queued", { title: "Is it paid", ask: nextStep(second).text });
  assert.deepEqual([stepsAfter(second), third.ask.split("\n\n"), stepsAfter(third)], [["Is it paid?", "Mails"], ["Is it paid?", "This is the next step after #2, “A basket”.", "Later, not part of it:", "- Mails"], ["Mails"]]);
  assert.deepEqual([nextStep(third).text, stepsAfter(issue(4, "done", { ask: nextStep(third).text }))], ["Mails.\n\nThis is the next step after #3, “Is it paid”.", []]);
  const s = stateOf([first, second, third, issue(11, "done", { title: "Other" }), issue(12, "done", { ask: "This is the next step after #11, “Other”." }), issue(13, "done", { ask: "Take back the next step after #1, please." })]), next = (i) => askedNext(s, i)?.key ?? null;
  assert.deepEqual([next(first), next(second), next(third), next(one(s, "#11"))], ["#2", "#3", null, "#12"]);
  assert.equal(askedNext(stateOf([first, { ...second, state: "dropped" }]), first), null);
  assert.deepEqual([comesAfter("The next step after #1."), comesAfter("This is the next step after my-app#4, “A “b””.\n")[1]], [null, "This is the next step after my-app#4,"]);
  assert.deepEqual(["购物篮。", "**A basket.**", "A basket…", "A [basket](b)"].map((x) => nextStep(issue(1, "done", { title: "T", ask: `Later, not part of it:\n- ${x}` })).text.split("\n")[0]), ["购物篮。", "**A basket.**", "A basket…", "A [basket](b)."], "one full stop is enough");
});

test("which issue asks for the first tests of a project: what the page asks for is found again, unless it brought none", () => {
  const { title, ask } = draft(stateOf(), "app", FIRST_TESTS.text), tests = (n, state, over) => issue(n, state, { ask, ...over }), of = (...issues) => testsAsked(stateOf(issues), { id: "app" })?.key ?? null;
  assert.equal(title, "Write the first tests of this project");
  assert.deepEqual([of(issue(3, "queued", { ask: "Write more tests." })), of(tests(4, "dropped")), of(tests(4, "queued", { project: "other" }))], [null, null, null]);
  assert.deepEqual([of(tests(4, "done"), tests(5, "queued")), of(tests(4, "needs")), of(tests(4, "done", { ask: "Write the first tests of this project. One for the weather is enough." }))], ["#5", "#4", "#4"], "the person can change what follows");
  assert.deepEqual([of(tests(4, "done", { leftOut: true })), of(tests(4, "done", { nothing: true }))], [null, null], "then the project still has none");
});
