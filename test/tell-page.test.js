// The browser tells the person of what waits while they do not see the page: the click that turns it on, the notice and the way back. What is
// told and what stays silent is in tell.test.js.
import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { CHROME } from "./chrome.js";
import { put } from "./start.js";
import { AWAY, QUESTION, at, open, run } from "./window.js";

const START = { number: 15, kind: "approval", approval: "follow_up", run: null, order: "#4", about: "Order 4", text: "SIA wants to start Order 4: add a week view.", triage: "" };
const HANDED = [{ number: 1, at: "2026-12-14T09:00:00+08:00", by: "keeper", text: "Two programs stand still." }];
const told = (p) => p.evaluate("told.map(({ title, body, open }) => [title, body, open])"), see = (p, yes) => p.evaluate(`seen(${yes})`), title = (p) => p.evaluate("document.title");
/** Lets the page read a few times. That counts as no look of the person, and SIA is asked for nothing. */
const again = async (p) => { const what = async () => [p.asked("status").length, p.asked("inbox").length, await p.evaluate(`/sia-visit=[^;]*/.exec(document.cookie)[0]`)]; await new Promise((ok) => setTimeout(ok, 600)); const before = await what(); await new Promise((ok) => setTimeout(ok, 1200)); assert.deepEqual(await what(), before); };
/** SIA writes its inbox anew, and so this server asks it. */
const says = (p, script) => { p.script(script); put(join(p.records, "../channel/inbox.json"), { items: [], n: Math.random() }); };
const turn = async (p) => { await p.click("[data-do=app]"); await p.click("[data-do=tell]"); };

test("the browser tells of what waits", { skip: !CHROME && "there is no Chrome here", concurrency: 4, timeout: 110_000 }, async (t) => {
  await Promise.all([
    t.test("off until a click, then one notice for what is new, and a click on it opens the issue", async () => {
      const p = await open({ first: AWAY });
      assert.equal(await title(p), "(2) Today · SIA");
      await see(p, false);
      says(p, { items: [QUESTION, START] });
      await p.until(`document.title === "(3) Today · SIA"`);
      assert.deepEqual([await told(p), await p.evaluate("asked")], [[], 0], "nobody asked for that");

      await see(p, true);
      await turn(p);
      await p.sees("SIA tells you when something waits It works while this page is open in a tab.");
      await see(p, false);
      await again(p);
      assert.deepEqual([await told(p), await p.evaluate("asked")], [[], 1], "what waited before is no news");

      says(p, { items: [QUESTION] });
      await p.until(`document.title === "(2) Today · SIA"`);
      says(p, { items: [QUESTION, START] });
      await p.until("told.length");
      says(p, { items: [QUESTION, { ...START, triage: "It is small, so yes." }] });
      await again(p);
      const once = ["May SIA start this?", "Order 4\nQuestion, my-app"];
      assert.deepEqual(await told(p), [[...once, true]], "once, whatever SIA advises");
      assert.ok(await p.evaluate("told[0].tag"), "without its tag the browser would show one for each open tab");
      assert.equal(await p.evaluate("told[0].onclick(), told[0].open"), false, "it is gone as soon as the person is back");
      await at(p, "#/i/#4");
      assert.equal(await p.evaluate("document.visibilityState"), "visible");
    }),
    t.test("another one while they are away makes one notice of both, and it goes when nothing of it waits any more", async () => {
      const p = await open({ first: AWAY });
      await turn(p);
      await p.sees("SIA tells you when something waits");
      await p.key("n");
      await p.until(`document.querySelector("dialog")`);
      await see(p, false);
      says(p, { items: [QUESTION, START] });
      await p.until("told.length === 1");
      says(p, { items: [QUESTION, START], handed_up: HANDED });
      await p.until("told.length === 2");
      const both = ["2 New Things Wait for You", "Order 4\nTwo programs stand still."];
      assert.deepEqual(await told(p), [["May SIA start this?", "Order 4\nQuestion, my-app", false], [...both, true]]);
      await p.evaluate("told[1].onclick()");
      await at(p, "#/");
      await p.until(`!document.querySelector("dialog")`);
      await see(p, false);
      says(p, { items: [QUESTION, { ...START, number: 16 }], handed_up: HANDED });
      await p.until("told.length === 3");
      says(p, { items: [QUESTION], handed_up: HANDED });
      await p.until("!told[2].open");
      assert.deepEqual((await told(p)).at(-1), ["May SIA start this?", "Order 4\nQuestion, my-app", false]);
      says(p, { items: [QUESTION, START], handed_up: HANDED });
      await p.until("told.length === 4 && told[3].open");
      assert.equal(await p.evaluate(`dispatchEvent(new Event("pagehide")), told[3].open`), false, "no page is left that a click could lead to");
    }),
    t.test("of two open tabs none tells what the person saw in the other", async () => {
      const p = await open({ first: AWAY }), saw = (what) => p.evaluate(`other.postMessage(${JSON.stringify(what)})`);
      await turn(p);
      await p.sees("SIA tells you when something waits");
      assert.deepEqual(await p.evaluate("[...new Set(heard.map((waits) => waits?.length))]"), [2], "it says what stands there, and nothing before it knows that");
      await see(p, false);
      await again(p);
      const said = await p.evaluate("heard.length");
      says(p, { items: [QUESTION, START] });
      await p.until("told.length === 1 && told[0].open");
      assert.equal(await p.evaluate("heard.length"), said, "nobody sees this one, so it says nothing");
      const { text } = START;
      await saw([`16 ${text}`]);
      says(p, { items: [QUESTION, START, { ...START, number: 16, order: "#7", about: "Order 7" }] });
      await p.until(`document.title === "(4) Today · SIA"`);
      await again(p);
      assert.deepEqual(await p.evaluate("told.map((x) => x.open)"), [true], "the one that nobody saw stands there still");
      await p.evaluate("often = 60_000, 0");
      await new Promise((ok) => setTimeout(ok, 1000)); // the last of the fast reads is over
      await saw([`15 ${text}`]);
      await p.until("!told[0].open");
    }),
    t.test("what they answered in a terminal is no news, although its Run waits for a moment yet", async () => {
      const p = await open({ first: AWAY });
      says(p, { items: [QUESTION, START] });
      await p.until(`document.title === "(3) Today · SIA"`);
      await turn(p);
      await p.sees("SIA tells you when something waits");
      await see(p, false);
      const before = p.asked("inbox").length;
      says(p, { items: [START] }); // it names no Run, so SIA could still ask something about the other one
      while (p.asked("inbox").length === before) await new Promise((ok) => setTimeout(ok, 50));
      await again(p);
      assert.deepEqual([await told(p), await title(p)], [[], "(3) Today · SIA"], "it may wait, so it is on the page, and that is no reason to call anybody");
    }),
    t.test("a second click turns it off, the browser keeps the choice, and where the browser says no the menu says so", async () => {
      const p = await open({ first: AWAY }), mark = async () => { await p.click("[data-do=app]"); const is = await p.evaluate(`document.querySelector("[data-do=tell]").ariaChecked`); await p.key("Escape"); return is; };
      assert.equal(await mark(), "false");
      await p.evaluate(`answers = "default"`);
      await turn(p);
      await p.sees("Not turned on Your browser asked you and got no answer.");
      await p.evaluate(`answers = "denied"`);
      await turn(p);
      await p.sees("Not turned on Your browser does not let this page show notices. You can change that in its settings for this page, which most browsers have behind the sign to the left of the address.");
      await p.click("[data-do=app]");
      await p.sees("Tell Me When Something Waits Your browser does not let this page show notices.");
      await p.evaluate(`answers = "granted"`);
      await p.click("[data-do=tell]");
      await p.sees("SIA tells you when something waits");
      assert.deepEqual([await mark(), await p.evaluate(`document.cookie.includes("sia-tell=on")`)], ["true", true]);
      await turn(p);
      await p.sees("SIA does not tell you any more");
      assert.deepEqual([await mark(), await p.evaluate(`document.cookie.includes("sia-tell=on")`)], ["false", false]);
      await see(p, false);
      says(p, { items: [QUESTION, START] });
      await p.until(`document.title === "(3) Today · SIA"`);
      assert.deepEqual(await told(p), []);
    }),
    t.test("offered once while something that they asked for is in work: a no lasts, a yes turns it on, and the menu has it after both", async () => {
      const offer = `document.querySelector(".offer")?.innerText.replace(/\\s+/g, " ") ?? null`, OFFER = "You need not watch this page. Leave it open in a tab, and SIA can tell you. Tell Me When Something Waits Don’t Tell Me";
      const begin = async () => { const p = await open({ first: AWAY, sia: { items: [] }, runs: [run(1, 1, "running")] }); await p.until(offer); assert.equal(await p.evaluate(offer), OFFER); return p; };
      const again = async (p) => { await p.evaluate("{ window.old = true; location.reload(); }"); await p.until(`!window.old && document.querySelector(".calm")`); return p.evaluate(offer); }; // as another tab, or later
      const no = await begin();
      await no.evaluate(`document.querySelector("[data-do=tellNot]").click()`); // a script is no person
      assert.equal(await no.evaluate(offer), OFFER);
      await no.click("text=Don’t Tell Me");
      await no.sees("SIA does not tell you The SIA menu has this whenever you want it.");
      assert.notEqual(await no.evaluate("document.activeElement.tagName"), "BODY", "who came with the keys goes on from there");
      assert.deepEqual([await no.evaluate(offer), await again(no), await no.evaluate("asked")], [null, null, 0], "the browser is not asked for a no");
      await turn(no);
      await no.sees("SIA tells you when something waits");

      const yes = await begin();
      await yes.evaluate(`answers = "default"`);
      await yes.click("text=Tell Me When Something Waits");
      await yes.sees("Not turned on Your browser asked you and got no answer.");
      assert.equal(await yes.evaluate(offer), OFFER, "nobody answered, so it stands there still");
      await yes.evaluate(`answers = "granted"`);
      await yes.click("text=Tell Me When Something Waits");
      await yes.sees("SIA tells you when something waits It works while this page is open in a tab.");
      assert.deepEqual([await yes.evaluate(offer), await again(yes)], [null, null]);
      await turn(yes);
      await yes.sees("SIA does not tell you any more");
      assert.equal(await again(yes), null, "who turned it off is not asked again");

      const barred = await begin();
      await barred.evaluate(`answers = "denied"`);
      await barred.click("text=Tell Me When Something Waits");
      await barred.sees("Not turned on Your browser does not let this page show notices.");
      assert.equal(await barred.evaluate(offer), null);
    }),
    t.test("what changed while nobody saw the page takes no click in the first half second after they are back", async () => {
      const p = await open({ first: AWAY, hash: "#/i/%233" }), button = `document.querySelector(".toolbar [data-do=hold]")`;
      await p.until(`${button}?.innerText === "Keep for Later"`);
      await see(p, false);
      p.tell.runs([run(3, 3, "running")]);
      await p.until(`${button}?.innerText === "Stop"`);
      await p.goOn(60_000);
      await p.holdClock();
      await see(p, true);
      const { x, y } = await p.evaluate(`${button}.getBoundingClientRect().toJSON()`), click = async () => { for (const type of ["mousePressed", "mouseReleased"]) await p.send("Input.dispatchMouseEvent", { type, x: x + 5, y: y + 5, button: "left", clickCount: 1 }); };
      await click();
      assert.equal(await p.evaluate(`document.querySelector("#notice").innerText`), "");
      await p.goOn(600);
      await click();
      await p.sees("Stopped. What was changed so far is kept");
    }),
  ]);
});
