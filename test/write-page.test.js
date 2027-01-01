// "Let SIA Write It" in a real browser, on the real server with the fake `sia`: from a person's words to the issue that SIA gets.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { CHROME } from "./chrome.js";
import { browser, issue, open, run } from "./window.js";

const DRAFT = { title: "Show the week number", body: "Beside each week." }, OFFER = "[data-do=write]:not(:disabled)";
const valueOf = (p, css) => p.until(`(() => { const e = document.querySelector(${JSON.stringify(css)}); return e && { is: e.value }; })()`).then((x) => x.is);
const lines = (file) => (existsSync(file) ? readFileSync(file, "utf8").trim().split("\n").map((l) => JSON.parse(l)) : []);
/** The page with its sheet open, and a wish in it. `given()` is each talk that SIA got, and `order()` the issue that it was sent. */
async function wish(text, write = {}, more = {}) {
  const p = await open({ sia: { items: [], write }, runs: [], ...more });
  await p.key("n");
  await p.until(`document.activeElement?.id === "asktext"`);
  await p.type(text);
  await p.until(`document.querySelector("${OFFER}")`);
  const tells = async (words) => { await p.click("#answer"); await p.type(words); await p.key("Meta+Enter"); }, answers = (...says) => p.script({ items: [], write: { says, takes: 1500 } });
  const at = (id) => p.until(`document.activeElement?.id === "${id}"`), shut = async () => { await p.key("Escape"); await p.until(`!document.querySelector("dialog")`); };
  const again = async () => { await p.evaluate("{ window.old = true; location.reload(); }"); await p.until(`!window.old && document.querySelector("h1") && !document.querySelector(".intro[role=status]")`); await p.key("n"); };
  return { ...p, tells, answers, at, shut, again, writes: () => p.click(OFFER), given: () => lines(join(p.bin, "sia-writes.jsonl")).map((g) => g.talk),
    order: async () => { await p.until(`!document.querySelector("dialog")`); await p.ran("approve"); return lines(join(p.bin, "sia-orders.jsonl")).map((o) => [o.title, o.body.trim()]).at(-1); } };
}

/** Another tab of the same person's, with its sheet open: SIA's app opens one at each click. */
async function tabOf(p) {
  const tab = await browser.page(p.person);
  await tab.size(1440, 900);
  await tab.goto(p.link);
  await tab.until(`document.querySelector("[data-do=ask]")`);
  await tab.key("n");
  await tab.until(`document.activeElement?.id === "asktext"`);
  return { ...tab, sees: (text) => tab.until(`document.body.innerText.includes(${JSON.stringify(text)})`), offers: () => tab.evaluate(`[...document.querySelectorAll(".like [data-do=asideUse]")].map((b) => b.closest("p").innerText.split("“")[1].split("”")[0])`) };
}

test("SIA writes an issue from the person's words, in a browser", { skip: !CHROME && "there is no Chrome here", timeout: 300_000 }, async (t) => {
  const it = (name, f) => t.test(name, f);

  await it("a wish becomes a draft; the person changes it, and SIA gets it as it is then", async () => {
    const p = await wish("I want to see the number of the week.", { says: [DRAFT], takes: 1300 });
    await p.writes();
    await p.sees("SIA is writing… 1 s");
    assert.equal(await valueOf(p, "[data-in=cardTitle]"), DRAFT.title);
    await p.click("[data-in=cardTitle]");
    await p.type(" in the calendar");
    await p.click("text=Start");
    assert.deepEqual(await p.order(), ["Show the week number in the calendar", "Beside each week."]);
    assert.deepEqual([p.given(), p.faults], [[[{ text: "I want to see the number of the week." }]], []]);
  });

  await it("SIA asks, the person answers and says what should be different, and each time SIA gets all of it, with the draft as the person changed it", async () => {
    const second = { title: "The number of the week", body: "In small letters." }, p = await wish("week numbers", { says: [{ question: "From which day on?" }, DRAFT, second] });
    await p.writes();
    await p.sees("From which day on? Your answer to SIA");
    await p.tells("Monday");
    await p.sees("SIA Wrote This");
    await p.sees("What should be different?");
    await p.click("[data-in=cardBody]");
    await p.type(" On paper too.");
    await p.tells("Smaller");
    await p.until(`document.querySelector("[data-in=cardTitle]")?.value === "The number of the week"`);
    const asked = [{ text: "week numbers" }, { question: "From which day on?" }, { text: "Monday" }];
    assert.deepEqual(p.given().slice(1), [asked, [...asked, { ...DRAFT, body: "Beside each week. On paper too." }, { text: "Smaller" }]]);
    assert.equal(await valueOf(p, "#answer"), "");
    assert.doesNotMatch(await p.says(), /You did not send/, "SIA had their change, so nothing is set aside");
    await p.click("text=Use My Own Words Instead");
    await p.sees("SIA wrote “The number of the week” for this.");
    await p.click("text=Use What SIA Wrote");
    await p.click("#asktext");
    await p.key("ArrowDown");
    await p.type(", never on Sundays");
    await p.sees("What you wrote after SIA wrote this goes along, below the issue.");
    await p.key("Meta+Enter");
    assert.deepEqual(await p.order(), ["The number of the week", "In small letters.\n\n## In my own words\n\nweek numbers, never on Sundays"]);
    assert.deepEqual(p.faults, []);
  });

  await it("a wish that was too big goes on from its first finished step: one click asks for the next one, and SIA's draft still says which issue it comes after", async () => {
    const LATER = "## Later, not part of it\n\n", first = issue(7, { title: "Show the teas", state: "closed", body: `Each with its price.\n\n${LATER}- A basket\n- Paying` }), says = "This is the next step after #7, “Show the teas”.", given = `A basket.\n\n${says}\n\nLater, not part of it:\n\n- Paying`;
    const draft = { title: "A basket for the teas", body: `It keeps what was chosen.\n\n${LATER}- Paying` }, p = await open({ sia: { items: [], write: { says: [draft] } }, runs: [run(7, 7, "succeeded")], issues: [first], hash: "#/i/#7" });
    await p.sees("Still to come: A basket Paying Ask for the Next Step…");
    await p.click("[data-do=askNext]");
    assert.equal(await valueOf(p, "#asktext"), given);
    await p.click(OFFER);
    await p.sees("SIA Wrote This");
    await p.click("text=Start");
    await p.until(`!document.querySelector("dialog")`);
    await p.ran("approve");
    const [sent] = lines(join(p.bin, "sia-orders.jsonl"));
    assert.deepEqual([sent.title, sent.body.trim()], [draft.title, `${says}\n\n${draft.body}`]);
    assert.deepEqual(lines(join(p.bin, "sia-writes.jsonl")).map((g) => g.talk), [[{ text: given }]]);
    p.tell.issues([first, issue(8, { title: sent.title, body: sent.body })]);
    await p.sees("This was one step of a bigger wish. The next one is A basket for the teas, which is");
    assert.deepEqual([await p.evaluate(`document.querySelector("[data-do=askNext]")`), p.faults], [null, []]);
  });

  await it("their own title goes to SIA with the wish, and an answer that is still on its way is in the issue, below its question", async () => {
    const p = await wish("week numbers", { says: [{ question: "From which day on?" }] });
    await p.click("[data-in=askTitle]");
    await p.type(" for teachers");
    await p.writes();
    await p.sees("Your answer to SIA");
    p.answers({ question: "From which day on?" }, DRAFT);
    await p.tells("Monday");
    await p.sees("Your words From which day on? Monday Done when");
    await p.click("[data-do=askSend]");
    assert.deepEqual(await p.order(), ["Week numbers for teachers", "week numbers\n\n> From which day on?\n\nMonday\n\nDone when:\n- It does what you wrote.\n- A new test proves it, and all others still pass."]);
    assert.deepEqual([p.given()[0], p.faults], [[{ text: "week numbers\n\nIn short: Week numbers for teachers" }], []]);
  });

  await it("a draft is sent only once it was there for half a second, by the key and by a click, and while SIA writes the key sends nothing", async () => {
    const p = await wish("week numbers", { says: [DRAFT, { ...DRAFT, body: "Small." }], takes: 1500 }, { size: [1000, 440] }), isOpen = async (why) => assert.equal(await p.evaluate(`document.querySelector("dialog")?.open && !document.querySelector("#notice").innerText`), true, why);
    const start = () => p.evaluate(`(() => { const r = document.querySelector("[data-do=askSend]").getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
    await p.writes();
    await p.sees("SIA is writing");
    await p.goOn(600);
    await p.key("Meta+Enter");
    await isOpen("nobody knows yet what it would send");
    const was = await start();
    await p.holdClock();
    await p.sees("SIA Wrote This");
    await p.key("Meta+Enter");
    await isOpen("nobody has read the draft");
    assert.deepEqual(await start(), was, "the button stands where it stood");
    for (const type of ["mousePressed", "mouseReleased"]) await p.send("Input.dispatchMouseEvent", { type, ...was, button: "left", clickCount: 1 });
    await isOpen("nor before a click");
    await p.tells("Smaller");
    await p.key("Meta+Enter");
    await isOpen("a second press is for the same");
    await p.until(`document.querySelector("[data-in=cardBody]")?.value === "Small."`);
    await p.goOn(600);
    await p.key("Meta+Enter");
    assert.deepEqual([await p.order(), lines(join(p.bin, "sia-orders.jsonl")).length, p.faults], [[DRAFT.title, "Small."], 1, []]);
  });

  await it("the focus goes along: to the note that SIA writes, from there to its draft or to the field for the answer, and one area says the same", async () => {
    const p = await wish("week numbers", { says: [DRAFT, { question: "How small?" }, { why: "It did not answer in time." }], takes: 1000 }), tells = (text) => p.until(`document.querySelectorAll("dialog [role=status]").length === 1 && area.isConnected && area.textContent === ${JSON.stringify(text)}`);
    await p.evaluate(`window.area = document.querySelector("dialog [role=status]")`);
    assert.equal(await p.evaluate(`area.textContent`), "");
    await p.evaluate(`document.querySelector("${OFFER}").focus()`);
    await p.key("Enter");
    await p.at("writing");
    await tells("SIA is writing…");
    await p.at("wrote");
    await tells("SIA wrote a draft.");
    await p.tells("Smaller");
    await p.at("writing");
    await tells("SIA is writing…");
    await p.at("answer");
    await tells("SIA asks: How small?");
    await p.tells("10 px");
    await p.at("writing");
    await p.sees("It did not answer in time.");
    await p.at("answer");
    await tells("");
    assert.deepEqual([await valueOf(p, "#answer"), p.faults], ["10 px", []]);
  });

  await it("who writes somewhere else in the sheet meanwhile writes on there, and a draft that they write in is not taken from them", async () => {
    const p = await wish("week numbers", { says: [DRAFT, { title: "Smaller numbers", body: "Small." }], takes: 1500 }), goesOn = async (css, came, first = " and") => { await p.click(css); if (first) await p.type(first); await came(); await p.type(" on"); };
    await p.writes();
    await goesOn("[data-in=askTitle]", () => p.sees(`SIA wrote “${DRAFT.title}” for this.`));
    assert.equal(await valueOf(p, "[data-in=askTitle]"), "Week numbers and on", "their own title is still what is sent");
    await p.click("text=Use What SIA Wrote");
    await p.tells("Smaller");
    await goesOn("[data-in=cardBody]", () => p.sees("You did not send “Smaller numbers” yet."), "");
    assert.deepEqual([await valueOf(p, "[data-in=cardBody]"), await valueOf(p, "#answer")], ["Beside each week. on", "Smaller"], "they only stood in it until then, and it does not know of the wish");
    await p.click("text=Open It");
    await goesOn("#asktext", async () => {});
    assert.deepEqual([await valueOf(p, "[data-in=cardBody]"), await valueOf(p, "#asktext"), p.faults], ["Small.", "week numbers and on", []]);
  });

  await it("when the sheet is closed by then, a notice says that SIA has written it, or asks, or why not, and where that is", async () => {
    const p = await wish("week numbers", { says: [{ question: "From which day on?" }, DRAFT, { why: "It did not answer in time." }], takes: 1500 });
    for (const [says, tells] of [["SIA asks something about “week numbers” It is in Ask for Something.", "Monday"], [`SIA wrote “${DRAFT.title}” It is in Ask for Something.`, "Smaller"], ["SIA could not write “week numbers” Why is in Ask for Something, with your words."]]) {
      if (says.startsWith("SIA asks")) await p.writes();
      await p.sees("SIA is writing");
      await p.shut();
      await p.sees(says);
      await p.key("n");
      if (tells) await p.tells(tells);
    }
    await p.sees("It did not answer in time.");
    assert.deepEqual(p.faults, []);
  });

  await it("a page that is loaded again while SIA writes gets the draft, and a change that SIA did not know of is set aside", async () => {
    const p = await wish("week numbers", { says: [DRAFT, { title: "Smaller numbers", body: "Small." }], takes: 2500 });
    await p.writes();
    await p.sees("SIA is writing");
    await p.again();
    await p.sees("SIA is writing");
    await p.sees("SIA Wrote This");
    await p.tells("Smaller");
    await p.sees("SIA is writing");
    await p.click("[data-in=cardTitle]");
    await p.type(" in red");
    await p.again();
    await p.until(`document.querySelector("[data-in=cardTitle]")?.value === "Smaller numbers"`);
    await p.sees("You did not send “Show the week number in red” yet.");
    await p.click("[data-do=asideUse]");
    assert.equal(await valueOf(p, "#answer"), "Smaller", "that one does not know of it");
    assert.deepEqual([p.given().length, p.faults], [2, []], "it was asked for once each time");
  });

  await it("a closed tab leaves its wish to the next one, which goes on waiting for what SIA writes, and no tab takes one from another that is open", async () => {
    const p = await wish("Bigger letters", { takes: 2500 }), first = await tabOf(p);
    assert.deepEqual(await first.offers(), [], "the other tab is open");
    await first.type("A dark look");
    await first.click(OFFER);
    await first.sees("SIA is writing");
    await first.close();
    const second = await tabOf(p);
    assert.deepEqual(await second.offers(), ["A dark look"]);
    await second.sees("You did not send “Draft of A dark look” yet.");
    await second.evaluate("{ window.old = true; location.reload(); }");
    await second.until(`!window.old && document.querySelector("[data-do=ask]")`);
    await second.key("n");
    assert.deepEqual(await second.offers(), ["Draft of A dark look"], "once: it is this tab's own by now");
    await second.click("[data-do=asideUse]");
    await second.click("[data-in=cardTitle]");
    await second.type(" at night");
    await second.evaluate(`for (const type of ["pagehide", "pageshow"]) dispatchEvent(new PageTransitionEvent(type, { persisted: true }))`);
    const third = await tabOf(p);
    assert.deepEqual(await third.offers(), [], "that tab was left and is back");
    await second.close();
    const fourth = await tabOf(p);
    assert.deepEqual(await fourth.offers(), ["Draft of A dark look at night"]);
    await fourth.click("[data-do=asideDrop]");
    await fourth.close();
    assert.deepEqual([await (await tabOf(p)).offers(), p.given().length, p.faults], [[], 1, []]);
  });

  await it("a tab that ends without a word has the wish as well: from the moment that SIA was asked, and from the moment that it answered", async () => {
    const p = await wish("week numbers", { says: [DRAFT, { ...DRAFT, body: "Small." }], takes: 1500 }, { first: `addEventListener("pagehide", (e) => e.stopImmediatePropagation(), true)` });
    await p.writes();
    await p.sees("SIA is writing");
    await p.again();
    await p.sees("SIA is writing");
    await p.sees("SIA Wrote This");
    await p.rests(3700);
    await p.again();
    assert.deepEqual([await valueOf(p, "[data-in=cardTitle]"), await p.evaluate(`document.querySelector("dialog .wrong")`), p.given().length, p.faults], [DRAFT.title, null, 1, []], "SIA's page forgets it after an hour");
  });

  await it("two wishes at once: each gets its own draft, also the one that is not in the sheet, and one that was sent meanwhile gets it once it is taken back", async () => {
    const p = await wish("A dark look", { takes: 2500 });
    await p.writes();
    await p.key("Escape");
    await p.key("Meta+k");
    await p.type("Bigger letters");
    await p.sees("Ask for “Bigger letters”");
    await p.key("Enter");
    await p.until(`document.querySelector("${OFFER}")`);
    await p.writes();
    await p.sees("SIA is writing");
    await p.click("[data-do=askSend]");
    await p.sees("Undo");
    await p.key("n");
    await p.until(`document.querySelector("#asktext")?.value === ""`);
    await p.sees("You did not send “Draft of A dark look” yet.");
    await p.shut();
    await p.key("Meta+z");
    await p.sees("“Bigger letters” was not sent");
    await p.key("n");
    assert.equal(await valueOf(p, "[data-in=cardTitle]"), "Draft of Bigger letters");
    await p.click("[data-do=asideUse]");
    await p.until(`document.querySelector("[data-in=cardTitle]")?.value === "Draft of A dark look"`);
    assert.deepEqual([p.given().length, p.faults], [2, []]);
  });

  await it("SIA says why it cannot, the wish can still be sent as it is, and the next try can bring the draft", async () => {
    const p = await wish("week numbers", { says: [{ why: "Its plan is used up until 18:00." }] });
    await p.writes();
    await p.sees("Its plan is used up until 18:00. Let SIA Write It Again");
    await p.sees("What SIA Gets");
    p.script({ items: [], write: { says: [DRAFT] } });
    await p.writes();
    await p.sees("SIA Wrote This");
    await p.gone("used up");
    p.script({ items: [], write: { says: [DRAFT, { why: "It did not answer in time." }] } });
    await p.tells("Smaller");
    await p.sees("It did not answer in time.");
    assert.equal(await valueOf(p, "#answer"), "Smaller");
    p.script({ items: [] });
    await p.click("text=Tell SIA");
    await p.until(`document.querySelector("[data-in=cardTitle]")?.value === "Draft of week numbers"`);
    assert.deepEqual([p.given().at(-1), p.faults], [[{ text: "week numbers" }, DRAFT, { text: "Smaller" }], []]);
  });

  await it("a draft stays with the project that it was written for: for another one the sheet goes on with the person's words", async () => {
    const two = { "my-app": { repo: "me/my-app" }, shop: { repo: "me/shop" } }, p = await wish("week numbers", { says: [{ question: "From which day on?" }], takes: 1500 }, { hash: "#/p/my-app", config: { projects: two } });
    const choose = (name) => p.evaluate(`{ const e = document.querySelector("[data-in=askProject]"); e.value = "${name}"; e.dispatchEvent(new Event("input", { bubbles: true })); }`), all = "week numbers\n\n> From which day on?\n\nMonday";
    await p.writes();
    await p.sees("Your answer to SIA");
    p.answers({ question: "From which day on?" }, DRAFT);
    await p.tells("Monday");
    await p.sees("SIA is writing");
    await choose("shop");
    assert.equal(await valueOf(p, "#asktext"), all, "what they told SIA is theirs");
    await p.gone("SIA is writing");
    await p.sees(`You did not send “${DRAFT.title}” yet.`);
    p.script({ items: [] });
    await p.writes();
    await p.until(`document.querySelector("[data-in=cardTitle]")?.value.startsWith("Draft of week numbers")`);
    await p.click("[data-do=askSend]");
    await p.order();
    assert.deepEqual([lines(join(p.bin, "sia-orders.jsonl")).map((o) => o.project), lines(join(p.bin, "sia-writes.jsonl")).map((w) => w.project), p.given().at(-1), p.faults], [["shop"], ["my-app", "my-app", "shop"], [{ text: all }], []]);
    await p.key("n");
    await p.click("[data-do=asideUse]");
    assert.deepEqual([await valueOf(p, "[data-in=cardTitle]"), await valueOf(p, "[data-in=askProject]")], [DRAFT.title, "my-app"]);
  });

  await it("a talk as long as SIA takes one gives way to a new one with all that the person said, and the one before is still there", async () => {
    const asks = { question: "And then?" }, p = await wish("week numbers", { says: Array(10).fill(asks) });
    await p.writes();
    for (let k = 1; k < 10; k++) {
      await p.until(`document.querySelector("#answer")?.value === ""`);
      await p.tells(`${k} more`);
    }
    await p.sees("Let SIA Write It Again");
    p.answers(DRAFT);
    await p.writes();
    await p.sees("SIA Wrote This");
    await p.sees("You did not send “week numbers” yet.");
    const all = ["week numbers", ...Array.from({ length: 9 }, (_, k) => `> And then?\n\n${k + 1} more`)].join("\n\n");
    assert.deepEqual([p.given().length, p.given().at(-1), await valueOf(p, "#asktext"), p.faults], [11, [{ text: all }], all, []]);
  });

  await it("where the settings name repositories for the issues, nothing is offered that SIA could write for", async () => {
    const p = await open({ sia: { items: [] }, runs: [], settings: { orderRepos: ["me/orders"] } });
    await p.key("n");
    assert.equal(await p.evaluate(`document.querySelectorAll("dialog, [data-do=ask], [data-do=write]").length`), 0);
  });

  await it("a SIA from before this: the page says that an update brings it", async () => {
    const p = await wish("week numbers", {}, { sia: { items: [], oldWrite: true } });
    await p.writes();
    await p.sees("This SIA is older than this page, and cannot write an issue yet. An update of SIA brings that. Let SIA Write It Again");
    await p.goOn(600);
    await p.key("Meta+Enter");
    assert.equal((await p.order())[0], "Week numbers");
  });
});
