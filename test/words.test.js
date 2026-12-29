// What a person wrote and what SIA wrote stays on the page, and an answer reaches the question that it was given to, in a real browser.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { CHROME } from "./chrome.js";
import { start } from "./start.js";
import { QUESTION, at, browser, issue, open, run } from "./window.js";
import { asSiaAsks } from "./page-state.js";

const OLD = { ...QUESTION, number: 15, text: asSiaAsks("Which day may the old calendars be deleted?\n\nThey cannot be brought back.\n\nChoices:\n- Never\n- Monday") };
const START = { number: 14, kind: "approval", approval: "follow_up", run: null, order: "#4", about: "Order 4", text: "SIA wants to start Order 4: add a week view.", triage: "" };
const card = (o) => `Here it is.\n\n\`\`\`sia-proposal\n${JSON.stringify(o)}\n\`\`\``;
const WEEKS = { kind: "order", repo: "my-app", title: "Week numbers", body: "Beside each week." };
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
const notice = (p) => p.evaluate(`document.querySelector("#notice").innerText.replace(/\\s+/g, " ")`);
const valueOf = (p, css) => p.until(`(() => { const e = document.querySelector(${JSON.stringify(css)}); return e && { is: e.value }; })()`).then((x) => x.is);
const banner = (p) => p.evaluate(`[...document.querySelectorAll(".banner")].map((b) => b.innerText.replace(/\\s+/g, " ")).join(" | ")`);
/** Opens the sheet to ask and waits until it takes letters. */
const sheet = async (p) => { await p.key("n"); await p.until(`document.activeElement?.id === "asktext"`); };
const choose = async (p) => { await p.evaluate(`document.querySelector("[data-in=askProject]").focus()`); await p.key("m"); await p.until(`document.querySelector("[data-in=askProject]").value === "my-app"`); };
const shut = async (p) => { await p.key("Escape"); await p.until(`!document.querySelector("dialog")`); };
/** What the fake SIA recorded, as soon as it has so many. It names a call before it carries it out, so a call alone does not say that the Order is there. */
async function orders(p, many = 1) {
  const file = join(p.bin, "sia-orders.jsonl"), read = () => (existsSync(file) ? readFileSync(file, "utf8").split("\n").filter(Boolean) : []);
  for (const end = Date.now() + 25_000; read().length < many && Date.now() < end;) await wait(50);
  return read().map((l) => JSON.parse(l));
}

test("words and answers in a browser", { skip: !CHROME && "there is no Chrome here", concurrency: 5, timeout: 110_000 }, async (t) => {
  const it = (name, f) => t.test(name, f);

  it("a row shows the title of a question and what it asks, and on its page a bold word in a choice stays in its line", async () => {
    const p = await open({ sia: { items: [{ ...QUESTION, text: asSiaAsks("# The word for nothing\n\nShall it say **Nothing** or **None**?\n\nChoices:\n- The word **Nothing**, as people say it\n- None") }] } });
    await p.sees("The word for nothing Shall it say Nothing or None?");
    await p.evaluate(`location.hash = "#/i/%235"`);
    await p.until(`document.querySelector(".choice b b")`);
    const [before, bold] = await p.evaluate(`(() => { const b = document.querySelector(".choice b b"), text = document.createRange(); text.selectNode(b.previousSibling); return [text, b].map((x) => x.getBoundingClientRect()).map((r) => ({ top: r.top, right: r.right, left: r.left })); })()`);
    assert.ok(Math.abs(before.top - bold.top) < 2 && bold.left >= before.right - 1, JSON.stringify([before, bold]));
  });

  it("Try Again never sends an old answer to a new question; the answer stands with what became of it", async () => {
    const p = await open({ sia: { items: [QUESTION], refuse: { answer: "Not now." } } });
    await p.click("text=Monday");
    await p.sees("did not reach SIA. Not now. Try Again");
    p.script({ items: [OLD] });
    await p.sees("old calendars be deleted?");
    assert.match(await banner(p), /Your answer on #5 did not reach SIA\. Not now\. It said: “Monday” Put Away/);
    assert.doesNotMatch(await p.says(), /Try Again\n/);
    assert.deepEqual(p.calls(), ["answer 14 Monday"]);
  });

  it("another home at the address of a tab that stayed open: the tab begins anew and says so, sends nothing that was typed for the first one, and has it again when that one is back", async (t) => {
    const p = await open(), two = await open({ sia: { items: [OLD] } }), typed = () => p.evaluate(`document.querySelector("#asktext")?.value ?? null`);
    await p.click("text=Monday");
    await sheet(p);
    await p.type("Something that I want in the first home");
    await p.stop();
    await two.stop();
    const again = (it) => start({ root: it.root, argv: ["--port", String(p.port)], settings: { liveJson: join(it.root, "live.json"), exportSeconds: 0, siaBin: join(it.bin, "sia") } });
    /** The person opens the new link, in a tab of its own. */
    const opened = async (s) => { t.after(s.close); const tab = await browser.page(p.person); await tab.goto(s.link); await tab.until(`document.querySelector(".wait")`); };
    const second = await again(two);
    await opened(second);
    await p.sees("Another SIA home is at this address now What you wrote for the one before was not sent.");
    await p.sees("old calendars be deleted?");
    assert.deepEqual([await p.evaluate(`!!document.querySelector("dialog")`), await banner(p), await p.evaluate("location.hash")], [false, "", "#/"]);
    await p.key("n");
    assert.equal(await p.until(`document.activeElement?.id === "asktext" && { is: document.activeElement.value }`).then((x) => x.is), "");
    await wait(9500);
    assert.deepEqual([two.calls(), p.calls()], [[], []]);
    await second.close();
    await opened(await again(p));
    await p.sees("Another SIA home is at this address now");
    await p.until(`document.body.innerText.includes("Which day starts a week?")`, 40_000); // on a slow machine the answer was on its way when the tab began anew, and then the page takes 20 s to say what became of it
    await p.key("n");
    await p.until(`document.querySelector("#asktext")?.value === "Something that I want in the first home"`);
    assert.deepEqual([await typed(), two.calls(), p.calls()], ["Something that I want in the first home", [], []]);
  });

  it("a menu that was opened for one question answers no other one, and the page shows the new one and says why", async () => {
    const p = await open();
    await p.sees("Which day starts a week?");
    await p.click(".row.wait .main", { button: "right" });
    await p.until(`document.querySelector("#pop [role=menu]")`);
    p.script({ items: [OLD] });
    await p.until(`document.querySelector("#app").innerText.includes("old calendars")`);
    await p.click("#pop [data-text=Monday]");
    await at(p, "#/i/#5");
    await p.sees("SIA asks something else by now. Nothing was sent; read it again.");
    assert.match(await p.says(), /They cannot be brought back/);
    await wait(9500);
    assert.deepEqual([p.calls(), p.faults], [[], []]);
  });

  it("a reason that was being written when its question went: nothing is sent, the pen stays with the words, and they can be copied", async () => {
    const p = await open({ hash: "#/i/%234", sia: { items: [START] } });
    await p.click("text=Do not start it");
    await p.until(`document.activeElement?.id === "reply"`);
    await p.type("I do not need");
    p.script({ items: [{ ...START, number: 15, approval: "plan", text: "May the agents use the cheaper plan?" }] });
    await p.sees("What you wrote was not sent. It was for “May SIA start this?” on #4, which does not wait for you any more.");
    assert.match(await notice(p), /That question is not open any more\. Nothing was sent/);
    await p.type(" a week view");
    assert.equal(await valueOf(p, ".banner textarea"), "I do not need a week view");
    await p.key("Meta+Enter");
    await p.evaluate(`navigator.clipboard.writeText = (text) => { window.copied = text; return Promise.resolve(); }`);
    await p.click(".banner [data-do=copy]");
    assert.equal(await p.evaluate("window.copied"), "I do not need a week view");
    await p.evaluate(`location.hash = "#/next"`);
    await at(p, "#/next");
    assert.equal(await valueOf(p, ".banner textarea"), "I do not need a week view", "it stands on every page");
    await p.click("text=Put Away");
    await p.until(`!document.querySelector(".banner textarea")`);
    assert.deepEqual([p.calls(), p.faults], [[], []]);
  });

  it("a question stays the same one when only the advice beside it changes: the field, the words and the pen stay", async () => {
    const start = { ...START, number: 16 }, p = await open({ hash: "#/i/%235", sia: { items: [QUESTION, start] } });
    await p.click("#own");
    await p.type("Monday");
    p.script({ items: [{ ...QUESTION, triage: "I would take Sunday." }, start] });
    await p.sees("I would take Sunday.");
    await p.type(", please");
    assert.equal(await valueOf(p, "#own"), "Monday, please");
    await p.evaluate(`location.hash = "#/i/%234"`);
    await p.click("text=Do not start it");
    await p.until(`document.activeElement?.id === "reply"`);
    await p.type("Not");
    p.script({ items: [QUESTION, { ...start, triage: "It is small." }] });
    await p.sees("It is small.");
    await p.type(" now");
    await p.key("Meta+Enter");
    assert.equal(await p.ran("reject"), "reject 16 Not now");
    assert.doesNotMatch(await banner(p), /What you wrote|did not reach/);
  });

  it("Try Again opens the field where the person wrote something else since, and sends nothing by itself", async () => {
    const p = await open({ hash: "#/i/%235", sia: { items: [QUESTION], refuse: { answer: "Not now." } } });
    await p.click("#own");
    await p.type("Monday please");
    await p.key("Meta+Enter");
    await p.sees("did not reach SIA. Not now.");
    p.script({ items: [QUESTION] });
    await p.evaluate(`location.hash = "#/i/%235"`);
    assert.equal(await valueOf(p, "#own"), "Monday please");
    await p.click("#own");
    await p.type(", no, Sunday");
    await p.evaluate(`location.hash = "#/"`);
    await at(p, "#/");
    await p.click("text=Try Again");
    await p.until(`document.activeElement?.id === "own"`);
    assert.match(await notice(p), /You wrote something else since\. Nothing was sent/);
    const words = await valueOf(p, "#own");
    assert.deepEqual([[...words].sort().join(""), p.calls().length], [[..."Monday please, no, Sunday"].sort().join(""), 1]);
    await p.key("Meta+Enter");
    assert.equal(await p.ran(`answer 14 ${words}`), `answer 14 ${words}`);
    await p.gone("did not reach SIA");
    assert.doesNotMatch(await banner(p), /What you wrote/);
  });

  it("typed words outlive a choice and its Undo, another number of their question, and a reload", async () => {
    const p = await open({ hash: "#/i/%235" });
    await p.click("#own");
    await p.type("Monday, but Sunday in the US");
    await p.click("text=Monday");
    await p.click("text=Undo");
    await at(p, "#/i/#5");
    assert.equal(await valueOf(p, "#own"), "Monday, but Sunday in the US");
    await p.evaluate("location.reload()");
    await wait(300);
    assert.equal(await valueOf(p, "#own"), "Monday, but Sunday in the US");
    await p.key("n");
    await p.type("A wish");
    await p.evaluate("location.reload()");
    await wait(300);
    await valueOf(p, "#own");
    await sheet(p);
    assert.equal(await valueOf(p, "#asktext"), "A wish");
    await shut(p);
    await p.click("text=Monday");
    await p.sees("What you wrote was not sent. It was for “Which day starts a week?” on #5");
    assert.deepEqual(await p.ran("answer"), "answer 14 Monday");
    assert.equal(await valueOf(p, ".banner textarea"), "Monday, but Sunday in the US");
  });

  it("an item that becomes an issue keeps the words, the page and the pen", async () => {
    const p = await open({ hash: "#/i/item%3A14", sia: { items: [{ ...QUESTION, run: null, order: "#8" }] } });
    await p.click("#own");
    await p.type("The first");
    const file = join(p.records, "local-queue.json"), queue = JSON.parse(readFileSync(file, "utf8"));
    queue.issues[8] = issue(8);
    writeFileSync(file, JSON.stringify(queue));
    await p.until(`document.querySelector("#own")?.dataset.id === "#8"`);
    await p.type(" of the two");
    assert.equal(await valueOf(p, "#own"), "The first of the two");
    await p.key("Meta+Enter");
    assert.equal(await p.ran("answer"), "answer 14 The first of the two");
  });

  it("an answer that a closing page sent and SIA refused is told after the reload, with the words in their field", async () => {
    const p = await open({ hash: "#/i/%235", sia: { items: [QUESTION], refuse: { answer: "Not now." } } });
    await p.click("#own");
    await p.type("A whole answer");
    await p.key("Meta+Enter");
    await p.sees("Undo");
    await p.evaluate("location.reload()");
    await p.ran("answer");
    await p.sees("Your answer on #5 did not reach SIA. Not now. Try Again");
    await p.evaluate(`location.hash = "#/i/%235"`);
    assert.equal(await valueOf(p, "#own"), "A whole answer");
    p.script({ items: [QUESTION] });
    await p.click("text=Try Again");
    await p.gone("did not reach SIA");
    for (const end = Date.now() + 15000; p.calls().length < 2 && Date.now() < end;) await wait(100);
    assert.deepEqual(p.calls(), ["answer 14 A whole answer", "answer 14 A whole answer"]);
  });

  it("a key pressed twice answers one question", async () => {
    const p = await open({ hash: "#/i/%235", sia: { items: [QUESTION, { ...OLD, order: "#6", run: "a-0006" }] } });
    await p.sees("Which day starts a week?");
    await wait(600);
    await p.key("1");
    await wait(90);
    await p.key("1");
    await at(p, "#/i/#6");
    await wait(600);
    assert.match(await p.says(), /old calendars be deleted/, "it still waits");
    await p.key("2");
    await p.ran("answer 15");
    assert.deepEqual(p.calls(), ["answer 14 Monday", "answer 15 Monday"]);
  });

  it("the finder does what was chosen in it, or nothing, when its list changes", async () => {
    const p = await open({ hash: "#/i/%236" }), chosen = () => p.evaluate(`document.querySelector("#hits [aria-selected=true]")?.innerText.replace(/\\s+/g, " ") ?? null`);
    await p.key("Meta+k");
    await p.until(`document.querySelector("#hits [role=option]")`);
    while (!/^Drop/.test(await chosen())) await p.key("ArrowDown");
    p.script({ items: [QUESTION, { ...OLD, order: "#6", run: "a-0006" }] });
    await p.until(`document.querySelector("#hits").innerText.includes("Never")`);
    assert.equal(await chosen(), null, "the same word, and another question behind it");
    await p.key("Enter");
    await wait(300);
    assert.deepEqual([await notice(p), await p.evaluate(`!!document.querySelector("dialog")`)], ["", true]);
    await p.key("ArrowDown");
    assert.match(await chosen(), /^Never/);
    await p.key("Escape");
    await p.until(`!document.querySelector("dialog")`);
    await p.key("Meta+k");
    await p.type("lines");
    await p.until(`/^Lines/.test(document.querySelector("#hits [aria-selected=true]")?.innerText)`);
    p.script({ items: [QUESTION] });
    await wait(6000);
    assert.match(await chosen(), /^Lines/);
    assert.deepEqual([p.calls(), p.faults], [[], []]);
  });

  it("How to Decide… in the menu of a row shows its command", async () => {
    const p = await open({ runs: [run(6, 6, "waiting", { kernel_waiting: "Waits for your yes" })] });
    await p.click('.row.wait[data-issue="#6"] .main', { button: "right" });
    await p.until(`document.querySelector("#pop [role=menu]")`);
    await p.click("#pop [data-do=type]");
    await p.until(`/kernel-pending/.test(document.querySelector("#pop .card")?.innerText)`);
    const [card, row] = await p.evaluate(`["#pop .pop", '.row.wait[data-issue="#6"]'].map((css) => { const r = document.querySelector(css).getBoundingClientRect(); return [r.top, r.bottom]; })`);
    assert.ok(Math.abs(card[0] - row[1]) < 40 || Math.abs(card[1] - row[0]) < 40, `the card stands at its row: ${card}, ${row}`);
  });

  it("what is written in Ask for Something stays when Undo, the finder or Take Back bring something else there", async () => {
    const p = await open();
    await sheet(p);
    await p.type("First thing");
    await choose(p);
    await p.click("[data-do=askSend]");
    await p.key("n"); // at once: the sheet that closes does not take the new one along
    await wait(300);
    assert.equal(await valueOf(p, "#asktext"), "");
    await p.type("Second thing, a long text");
    await shut(p);
    await p.key("Meta+z");
    await p.sees("“First thing” was not sent");
    await sheet(p);
    assert.equal(await valueOf(p, "#asktext"), "First thing");
    await p.sees("You did not send “Second thing, a long text” yet.");
    await shut(p);
    await p.key("Meta+k");
    await p.type("zebra");
    await p.sees("Ask for “zebra”");
    await p.key("Enter");
    await p.until(`document.querySelector("#asktext")?.value === "zebra"`);
    await p.sees("You did not send “First thing” yet.");
    await p.click("[data-do=asideUse]");
    assert.equal(await valueOf(p, "#asktext"), "Second thing, a long text");
    await p.sees("You did not send “zebra” yet.");
    assert.deepEqual([p.calls(), p.faults], [[], []]);
  });

  it("a draft of SIA's comes to the wish that it was written for, and each of two wishes is sent once", async () => {
    const p = await open({ claude: { reply: card(WEEKS), delayMs: 700 } });
    await sheet(p);
    await p.type("week numbers");
    await choose(p);
    await p.click("text=Let SIA Write It");
    await p.sees("SIA is writing");
    await p.click("[data-do=askLater]");
    await p.sees("saved among the suggestions");
    await sheet(p);
    await p.type("A red button that prints the month");
    await choose(p);
    await p.sees("SIA is still writing out something else that you asked for.");
    await p.sees("You did not send what SIA wrote for you earlier, “Week numbers”.");
    assert.equal(await p.evaluate(`document.querySelector("[data-in=cardTitle]")`), null);
    await p.key("Meta+Enter");
    assert.deepEqual((await orders(p, 2)).map((o) => o.title), ["Week numbers", "A red button that prints the month"]);
  });

  it("words added after SIA wrote its draft go along with it, and its draft and the person's own words can both be sent", async () => {
    const p = await open({ claude: { reply: card(WEEKS) } });
    await sheet(p);
    await p.type("week numbers");
    await p.click("text=Let SIA Write It");
    assert.equal(await valueOf(p, "[data-in=cardTitle]"), "Week numbers");
    await p.click("text=Use My Own Words Instead");
    await p.click("text=Use What SIA Wrote");
    await p.click("#asktext");
    await p.key("ArrowDown");
    await p.type(", never on Sundays");
    await p.sees("You changed your own words after SIA wrote this. They go along, below the issue.");
    const words = await valueOf(p, "#asktext");
    await p.key("Meta+Enter");
    const [{ title, body }] = await orders(p);
    assert.deepEqual([title, body.trim()], ["Week numbers", `Beside each week.\n\n## In my own words\n\n${words}`]);
  });

  it("a note of SIA's does not keep the person from sending their own words", async () => {
    const p = await open({ config: { github: { kind: "gh", repo: "me/orders" }, picking: { goal_repo: "me/goal" }, projects: { "my-app": { repo: "me/my-app" } } }, issues: [], gh: { repos: { "me/orders": {}, "me/goal": {} } }, claude: { reply: card({ kind: "note", title: "Which calendar?", body: "Ask it." }) } });
    await sheet(p);
    await p.type("my own words");
    await choose(p);
    await p.click("text=Let SIA Write It");
    await p.sees("Which calendar?");
    await p.click("text=Use My Own Words Instead");
    await p.sees("SIA wrote “Which calendar?” for this. Use What SIA Wrote");
    await p.click("[data-do=askSend]");
    const filed = () => readFileSync(join(p.bin, "gh-calls.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l).argv).find((a) => a[1] === "create");
    for (const end = Date.now() + 25_000; !filed() && Date.now() < end;) await wait(50);
    assert.deepEqual(filed()?.slice(2, 4), ["--repo=me/orders", "--title=My own words"]);
  });
});
