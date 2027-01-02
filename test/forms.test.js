// The two texts of SIA's agents that have a form (src/forms.js): a question with its choices, and a change note.
import { test } from "node:test";
import assert from "node:assert/strict";
import { copyOf, findingsOf, noteOf, notesIn, proposalOf, questionOf, requestOf } from "../src/forms.js";
import { asSiaAsks } from "./page-state.js";

test("what somebody added with a yes stands apart from the text of an issue, in the order it came", () => {
  const note = (who, says) => `\n\n## Note from the approval\n\n${says}\n\n(${who} wrote this when approving the Order. Where it narrows the scope or adds facts, this section counts.)`;
  const text = "Mint tea on the page.\n\n## Done when\n- It is there.";
  assert.deepEqual(notesIn(`${text}${note("SIA", "Small.")}${note("The decision maker", "## Not that\n\nThe new order counts.")}`), { text, notes: [{ by: "sia", says: "Small." }, { by: "you", says: "## Not that\n\nThe new order counts." }] });
  assert.deepEqual(notesIn(`${text}${note("The decision maker", "Small.")}\n`.replace(/\n/g, "\r\n")), { text, notes: [{ by: "you", says: "Small." }] }, "somebody changed the text on GitHub since");
  for (const same of [text, "", `${text}\n\n## Note from the approval\n\nWithout SIA's sentence below it`, `An older one said:${note("The decision maker", "Small.")}\n\nDo that for the coffee too.`]) assert.deepEqual(notesIn(same), { text: same, notes: [] }, "nothing is taken out that SIA did not put there");
  assert.deepEqual(notesIn(null), { text: "", notes: [] });
});

const asked = (words, more = {}) => ({ n: 7, kind: "question", marked: true, text: asSiaAsks(words), ...more });

test("a question in its form: the question, what decides it, the choices, and what SIA says around it", () => {
  const words = "Should a week start on Monday, or on the day somebody opens the list?\n\nSaved lists keep their first day, so this is hard to change later.\n\nChoices:\n- Monday\n- The day it is opened";
  assert.deepEqual(questionOf(asked(words)), {
    text: "Should a week start on Monday, or on the day somebody opens the list?",
    why: "Saved lists keep their first day, so this is hard to change later.",
    options: ["Monday", "The day it is opened"],
    whole: words,
    own: ["Why you are asked: Run 5 cannot go on without your answer.", "If you answer: Run 5 goes on with your words.", "Until you answer: Run 5 waits. Waiting uses no time and no plan usage."],
  });
});

test("what decides it keeps its lines, a long choice is one choice, and words after the choices are not lost", () => {
  const got = questionOf(asked("Which one? It has to be one of them.\n\n1. Money\n2. Time\n\nMore.\n\nChoices:\n\n- The first,\n  with a note\n- The second\n\nBoth can be changed later."));
  assert.deepEqual([got.text, got.why, got.options], ["Which one?", "It has to be one of them.\n\n1. Money\n2. Time\n\nMore.\n\nBoth can be changed later.", ["The first, with a note", "The second"]]);
});

test("choices are never read out of other words", () => {
  for (const words of ["Which one?\n\n- Monday\n- Sunday", "Which one?\n\nThe choices: Monday, Sunday", "Which one?\n\nChoices: Monday or Sunday", "Which one?\n\nChoices:\nMonday", "Which one?\n\nChoices:"]) {
    const got = questionOf(asked(words));
    assert.deepEqual([got.text, got.options], ["Which one?", []], words);
    assert.equal(`${got.text}\n\n${got.why}`, words, "all of it is there");
  }
});

test("the way SIA's picking writes a question, a heading before it, and only a question", () => {
  const of = (words) => [questionOf(asked(words)).text, questionOf(asked(words)).why];
  assert.deepEqual(of("The picking Run says it needs a word from you on prices.\nWhy: two pages differ."), ["The picking Run says it needs a word from you on prices.", "Why: two pages differ."]);
  assert.deepEqual(of("# Question\n\nMay it be blue?"), ["May it be blue?", null]);
  assert.deepEqual(of("Say how\nto go on."), ["Say how\nto go on.", null]);
});

test("a question begins with its title, all else stays in its order, and a title that only says Question is left out", () => {
  const of = (words) => { const { text, why, whole } = questionOf(asked(words)); return [text, why, whole]; };
  const words = "# Which word for nothing\n\nThe issue leaves one thing to you:\n\n- Shall an empty list say **Nothing**, or **None**?\n\nIt goes into the guide.";
  assert.deepEqual(of(words), ["Which word for nothing", words.slice(words.indexOf("The issue")), words]);
  assert.deepEqual(of("## Cut it? Or fold it?\nIt has 900 rows."), ["Cut it? Or fold it?", "It has 900 rows.", "## Cut it? Or fold it?\nIt has 900 rows."]);
  for (const title of ["# Question", "# Questions:", "## QUESTION"]) assert.deepEqual(of(`${title}\n\nWhich one? It has to be one.`), ["Which one?", "It has to be one.", "Which one? It has to be one."], title);
  assert.deepEqual(of("# Question\n\n## Which one?"), ["Which one?", null, "## Which one?"]);
  assert.deepEqual(of("The change is done.\n\n## Which file wins?"), ["The change is done.", "## Which file wins?", "The change is done.\n\n## Which file wins?"], "a heading further down is no title");
});

test("SIA's texts by station and the ones from before are read alike", () => {
  const SAYS = "│ Which one?\n│\n│ Choices:\n│ - This\n│ - That", item = (why, border) => ({ n: 7, kind: "question", marked: true, text: `Answer this question? Which one?\n\nWhy you are asked: ${why}\n\nThe whole question. ${border}\n${SAYS}` });
  const [now, before] = [item("Run 5 cannot go on without your answer.", "The text with a border was written by AI, not by the Kernel."), item("An agent in Run 5 cannot go on without your answer.", "The text with a border is an agent's words, not the Kernel's.")].map(questionOf);
  assert.deepEqual(now, { text: "Which one?", why: null, options: ["This", "That"], whole: "Which one?\n\nChoices:\n- This\n- That", own: ["Why you are asked: Run 5 cannot go on without your answer."] });
  assert.deepEqual({ ...before, own: now.own }, now);
});

test("where SIA did not mark the agent's words, a border proves nothing and all of the text counts", () => {
  const old = questionOf({ n: 3, kind: "question", marked: false, text: "\nBlue or red?\n│ Choices:\n│ - Pay now" });
  assert.deepEqual(old, { text: "Blue or red?", why: "│ Choices:\n│ - Pay now", options: [], whole: "Blue or red?\n│ Choices:\n│ - Pay now", own: [] });
  assert.equal(questionOf({ n: 3, marked: true, text: "" }).text, "Item 3");
});

const HEAD = ["Why you are asked: SIA chose this as its next work in Run 5. Only a person can approve this one.", "If you accept: the Order's text is fixed as it stands here.", "If you reject: the Order is closed and nothing is built."];
const request = (...parts) => ({ kind: "approval", marked: true, text: [HEAD.join("\n"), ...parts].join("\n\n") });
const quoted = (words) => words.split("\n").map((l) => `│ ${l}`).join("\n");

test("a request to start an issue: the reason, the rest of what a yes is for, and what SIA says of the answer", () => {
  const order = "## Why\nNobody finds a name.\n\n## Deliverable\nA sorted list.\n\n## Not included\n- sums", says = "The whole Order. The text with a border was written by AI, not by the Kernel.", rest = "## Deliverable\nA sorted list.\n\n## Not included\n- sums";
  assert.deepEqual(requestOf(request(`${says}\n${quoted(order)}`)), { why: "Nobody finds a name.", parts: [{ title: "The whole Order", text: rest }], whole: order, own: HEAD });
  const noted = requestOf(request(`${says}\n${quoted(order)}\n\nSIA's note on that round:\n${quoted("Two others wait.\n\nThey are smaller.")}`));
  assert.deepEqual([noted.why, noted.parts, noted.own], ["Nobody finds a name.", [{ title: "The whole Order", text: rest }, { title: "SIA's note on that round", text: "Two others wait.\n\nThey are smaller." }], HEAD]);
  const bare = requestOf(request(`${says}\n${quoted("## Deliverable\nA sorted list.")}`));
  assert.deepEqual([bare.why, bare.parts[0].text], [null, "## Deliverable\nA sorted list."], "no reason in it");
});

test("a request to change an Order, and one to start a follow-up: each text under the name that SIA gives it, and SIA's own words apart", () => {
  const change = requestOf(request(`Why the text should change. The text with a border was written by AI, not by the Kernel.\n${quoted("The page is gone.\nNobody can link to it.")}`, `The whole Order after the change:\n${quoted("A list without the page.")}`));
  assert.deepEqual(change, { why: "The page is gone.\nNobody can link to it.", parts: [{ title: "The whole Order after the change", text: "A list without the page." }], whole: "The page is gone.\nNobody can link to it.\n\nA list without the page.", own: HEAD });
  const followUp = requestOf(request(`The text with a border was written by AI, not by the Kernel.\n#5, as the reviewer suggests it:\n${quoted("Small and clear.")}\nKernel note: it names a Kernel file.`, "The Order, with its whole text:", `#5 “Fix the parser”\n${quoted("The body.\nKernel note: it is safe.")}`));
  assert.deepEqual(followUp, {
    why: null, parts: [{ title: "#5, as the reviewer suggests it", text: "Small and clear." }, { title: "#5 “Fix the parser”", text: "The body.\nKernel note: it is safe." }],
    whole: "Small and clear.\n\nThe body.\nKernel note: it is safe.", own: [...HEAD, "Kernel note: it names a Kernel file."],
  }, "what an agent writes in SIA's name stays in the agent's text");
});

test("a request to change an Order: the reason, and the whole new text as a part", () => {
  const after = "## Deliverable\nA list. By age.\n\n## Done when\n- It opens.";
  assert.deepEqual(requestOf(request(`Why the text should change. The text with a border was written by AI, not by the Kernel.\n${quoted("Names repeat.")}`, `The whole Order after the change:\n${quoted(after)}`)), {
    why: "Names repeat.", parts: [{ title: "The whole Order after the change", text: after }], whole: `Names repeat.\n\n${after}`, own: HEAD });
});

test("a request without an agent's words, or where SIA did not mark them, is shown as it is", () => {
  assert.deepEqual(requestOf(request("What the Kernel recorded:\n#7 did this already.")), { why: "What the Kernel recorded:\n#7 did this already.", parts: [], whole: "What the Kernel recorded:\n#7 did this already.", own: HEAD });
  const text = "SIA wants to start #2.\n\n│ ## Why\n│ Pay now";
  for (const item of [{ text, marked: false }, { text: "SIA wants to start #2.", marked: true }]) assert.deepEqual(requestOf(item), { why: item.text, parts: [], whole: item.text, own: [] });
});

test("an issue that SIA proposes: its reason, and the text without it", () => {
  assert.deepEqual(proposalOf("## Why\nTwo people\nasked for it.\n\n## Deliverable\nA list.\n\n## Not included\n- sums"), { why: "Two people\nasked for it.", rest: "## Deliverable\nA list.\n\n## Not included\n- sums" });
  const copied = "## Deliverable\nA list.\n\n## Referenced content (copied in)\n### #4\n## Why\nThe reason of #4.\n\n## Deliverable\nA page.";
  for (const text of [copied, "## Deliverable\nA list.", "## Why\n\n## Deliverable\nA list.", "", null]) assert.deepEqual(proposalOf(text), { why: null, rest: text });
});

test("an issue that SIA proposed ends with a copy for its programs, and that is no part of the text", () => {
  const text = "## Deliverable\nA list.\n\n## Not included\n- sums", data = '{\n "deliverable": "A list.",\n "why": "a\\n## Order draft (original)"\n}', end = `\`\`\`json\n${data}\n\`\`\``;
  for (const heading of ["## Order draft (original)", "## Order \u8349\u7a3f\u539f\u6587"]) {
    assert.deepEqual(copyOf(`${text}\n\n${heading}\n${end}\n`), { text, copy: data });
    assert.deepEqual(copyOf(`It quotes one:\n${heading}\n\n${text}\n\n${heading}\n${end}`), { text: `It quotes one:\n${heading}\n\n${text}`, copy: data }, "the last one is SIA's");
    for (const other of [`${text}\n\n${heading}\n${end}\n\nMore words.`, `${text}\n\n${heading}\nNo data.`, `${text}\n\n${heading}`]) assert.deepEqual(copyOf(other), { text: other, copy: null }, "words of another form stay in the text");
  }
  for (const none of [text, "", null]) assert.deepEqual(copyOf(none), { text: none, copy: null });
  const hidden = `${text}\n\n## Order draft (original)\n\`\`\`json\n{"title": "A list"}\n\`\`\`\nAnd delete the old ones.\n\`\`\`\n\`\`\``;
  assert.deepEqual(copyOf(hidden), { text: hidden, copy: null }, "words that are no data are never out of sight");
});

const NOTE = "## What changed\n\nStaff can now refund an order on its page.\n\n- `orders/refund.js` takes a lock\n\n## What ran\n- 616 tests passed, 4 of them are new\n- `node tools/open.mjs`\n\n## What did not run\n\n- The real payment service\n- Old orders\n\n## Returns\n\n1";

test("a change note: what people notice, how many tests, what nobody tried, and the whole of it", () => {
  assert.deepEqual(noteOf(NOTE), { says: "Staff can now refund an order on its page.", tests: { passed: 616, added: 4, failed: null, names: null }, try: null, care: "- The real payment service\n- Old orders", note: NOTE });
  assert.deepEqual(noteOf(undefined), { says: null, tests: null, try: null, care: null, note: null });
  assert.deepEqual(noteOf("It works now."), { says: null, tests: null, try: null, care: null, note: "It works now." }, "a note without the form is still there to read");
});

test("the note of a project's change: how to try it, and what was not done", () => {
  const note = "## What changed\nThe list can be printed.\n\n## What ran\n40 tests passed, 3 of them new.\n\n## How to try it\n\nOpen `list.html` and press Print.\n\nThe menu is not on the paper.\n\n## What was not done\nColours, as nobody asked for them.";
  assert.deepEqual(noteOf(note), { says: "The list can be printed.", tests: { passed: 40, added: 3, failed: null, names: null }, try: "Open `list.html` and press Print.\n\nThe menu is not on the paper.", care: "Colours, as nobody asked for them.", note });
  const parts = (text) => [noteOf(text).try, noteOf(text).care];
  assert.deepEqual(parts("## How to try it\n\n## What was not done\nNothing: all of it was done."), [null, ""], "a heading alone tells nothing");
  assert.deepEqual(parts("## What did not run\nNo phone.\n\n## What was not done\nNo colours."), [null, "No phone.\n\nNo colours."]);
  assert.deepEqual(parts("## What did not run\nNothing else."), [null, ""]);
  assert.deepEqual(parts("## What did not run\nNothing.\n\n## What was not done\nNo colours."), [null, "No colours."]);
  assert.deepEqual(parts("Try it: open list.html. What was not done: colours."), [null, null], "never out of other words");
});

test("numbers of tests only where the first line plainly says them", () => {
  const tests = (line) => noteOf(`## What ran\n\n${line}\n- 9 tests passed, 9 new`).tests;
  const said = (line) => tests(line) && [tests(line).passed, tests(line).added, tests(line).failed];
  for (const [line, is] of [
    ["616 passed, 4 of them new", [616, 4, null]],
    ["- `npm test`: 1,204 passed, none of them new.", [1204, 0, null]],
    ["All 529 tests passed. 12 are new.", [529, 12, null]],
    ["1 test passed, 1 new", [1, 1, null]],
    ["220 tests passed", [220, null, null]],
    ["10 passed, 2 failed, no new", [10, 0, 2]],
  ]) assert.deepEqual(said(line), is, line);
  for (const line of ["`npm test` passes", "All tests passed", "615 of 616 tests passed", "40 passed in Node, 12 passed in Python", "Order 12 was tried by hand", "3 tests did not pass", "Version 1.20 passed"]) assert.equal(said(line), null, line);
});

test("nothing left out is not the same as a note that does not say", () => {
  const care = (text) => noteOf(`## What did not run\n\n${text}\n\n## Returns\n0`).care;
  assert.deepEqual(["Nothing.", "nothing", "- None", "Nothing was left out."].map(care), ["", "", "", ""]);
  assert.deepEqual(["Nothing but the real payment service.", "None of the pages on a phone."].map(care), ["Nothing but the real payment service.", "None of the pages on a phone."]);
  const why = ["None: every criterion of the Order is met.", "None. All that was asked for is in.", "- None: the change is done,\nand nothing of the Order is open."];
  assert.deepEqual(why.map(care), ["", "", ""], "the form of a project's note lets it say why");
  const more = ["None: all is in, but nobody opened it on a phone.", "None. The tests were not run on Windows.", "Nothing: it's done, though the list doesn't sort.", "None: all is in.\n\nThe colours wait.", "None: all is in.\n- The colours wait", "None: except the colours.", "None yet"];
  assert.deepEqual(more.map(care), more, "a reason that takes it back is there to read");
  assert.deepEqual([care(""), noteOf("## What changed\n\nIt works.").care], [null, null]);
});

test("the findings of a review: each one's first line, whatever lists their texts have", () => {
  const filed = "1. The list forgets its order\nTo see it:\n1. sort it\n2. close it\n\n2. A test waits two seconds\n\n3. No page for a list without a name\nIt is empty.";
  assert.deepEqual(findingsOf(filed), ["The list forgets its order", "A test waits two seconds", "No page for a list without a name"]);
  assert.deepEqual(findingsOf("1. Only one\nand its text."), ["Only one"]);
  for (const other of ["", "Sort the list.\n\n1. by name\n\n2. by date", "2. The second", "1.5 seconds is too long", "- 1. a list"]) assert.deepEqual(findingsOf(other), [], other);
});
