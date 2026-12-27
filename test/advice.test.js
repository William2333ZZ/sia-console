// Following what SIA advises, in a real browser: from a row, from the page of an issue, and on several things with one click.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { CHROME } from "./chrome.js";
import { QUESTION, open, run } from "./window.js";

const START = (number, order) => ({ number, kind: "approval", approval: "follow_up", run: null, order: `#${order}`, about: `Order ${order}`, text: `SIA wants to start Order ${order}.`, triage: "" });
const says = (of, answer, why, more = {}) => ({ item: typeof of === "number" ? of : null, order: typeof of === "string" ? of : null, answer, why, alone: "", at: new Date(Date.now() - 6e5).toISOString(), ...more });
const ITEMS = [START(24, 4), START(27, 7)], ADVICE = [says(24, "yes", "It is small and wanted."), says(27, "no", "Another change did that."), says("#8", "yes", "Only an old test stood in the way."), says("#9", "no", "Nothing is missing any more.")];
/** A home where 4 and 7 wait for a yes, and 8 and 9 failed. */
const home = (sia = {}, more = {}) => open({ issues: [4, 7, 8, 9], runs: [8, 9].map((n) => run(n, n, "failed", { result: "The check failed." })), sia: { items: ITEMS, advice: ADVICE, ...sia }, ...more });
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
const sheet = `document.querySelector("dialog[data-key=follow]")`, tick = (key) => `dialog [data-do=tick][data-id="${key}"]`;
const row = (p, key) => p.evaluate(`document.querySelector('.wait[data-issue="${key}"]')?.innerText.replace(/\\s+/g, " ") ?? null`);
/** What SIA was told, once it was told so many things, in no order. */
async function told(p, many) {
  for (const end = Date.now() + 20_000; p.calls().length < many && Date.now() < end; ) await wait(50);
  return p.calls().sort();
}

test("following SIA's advice in a browser", { skip: !CHROME && "there is no Chrome here", concurrency: 5, timeout: 110_000 }, async (t) => {
  const it = (name, f) => t.test(name, f);

  it("two clicks follow all of it: the sheet sends nothing, its button sends what is ticked, and each no takes SIA's reason along", async () => {
    const p = await home();
    await p.click("text=Follow SIA on 4…");
    await p.until(sheet);
    await p.sees("Follow SIA on 3"); // 8 is for a terminal
    assert.match(await p.evaluate(`${sheet}.querySelector("code").innerText`), /sia --home \S+ approve 8$/);
    await p.click("dialog [data-do=followAll]");
    await p.until(`!${sheet}`);
    await p.sees("Followed SIA on 3");
    for (const key of ["#4", "#7", "#9"]) assert.equal(await row(p, key), null, `${key} waits no more`);
    assert.match(await row(p, "#8"), /^Try it again\? .* SIA would say yes\. .* Say Yes… Look at It$/, "what goes in a terminal still waits");
    assert.deepEqual(p.calls(), [], "it can still be undone");
    assert.deepEqual(await told(p, 3), ["accept 24", "order drop 9 As SIA advised: Nothing is missing any more.", "reject 27 As SIA advised: Another change did that."]);
    assert.deepEqual(p.faults, []);
  });

  it("the keyboard alone: Y opens the sheet, Space takes a tick out, and what has none is not sent", async () => {
    const p = await home();
    await p.sees("Follow SIA on 4…");
    await p.key("y");
    await p.until(sheet);
    await p.evaluate(`document.querySelector('${tick("#7")}').focus()`);
    await p.key(" ");
    await p.sees("Follow SIA on 2");
    assert.deepEqual(await p.evaluate(`[document.activeElement.dataset.id, document.activeElement.getAttribute("role"), document.activeElement.getAttribute("aria-checked")]`), ["#7", "checkbox", "false"], "the keyboard stays where it was");
    await p.key(" ");
    await p.sees("Follow SIA on 3");
    await p.click(tick("#7"));
    await p.sees("Follow SIA on 2");
    await p.evaluate(`document.querySelector("dialog [data-do=followAll]").focus()`);
    await p.key("Enter");
    await p.sees("Followed SIA on 2");
    assert.deepEqual(await told(p, 2), ["accept 24", "order drop 9 As SIA advised: Nothing is missing any more."]);
    assert.match(await row(p, "#7"), / SIA would say no\./);
    await wait(1500);
    assert.deepEqual([p.calls().length, p.faults], [2, []]);
  });

  it("one Undo takes back all of them, and Redo does all of them again", async () => {
    const p = await home();
    await p.key("y");
    await p.click("dialog [data-do=followAll]");
    await p.sees("Followed SIA on 3");
    await p.click("text=Undo");
    await p.sees("Undone: Followed SIA on 3");
    for (const key of ["#4", "#7", "#9"]) assert.match(await row(p, key), / SIA would say/, `${key} waits again`);
    await wait(9500);
    assert.deepEqual(p.calls(), []);
    await p.key("Shift+Meta+z");
    await p.sees("Followed SIA on 3");
    assert.equal((await told(p, 3)).length, 3);
    await p.key("Meta+z");
    await p.sees("Too late to undo");
    assert.deepEqual(p.faults, []);
  });

  it("Undo while they go out one by one takes back what has not gone, says what became of each of the others, and Redo does only what was taken back", async () => {
    const p = await home({ refuse: { reject: "Item 27 is closed already." }, delayMs: { inbox: 1500 } }), notice = () => p.evaluate(`document.querySelector("#notice").innerText.replace(/\\s+/g, " ")`);
    await p.key("y");
    await p.click("dialog [data-do=followAll]");
    await p.sees("Your answer on #7 did not reach SIA."); // the first one. The second one is on its way by then
    assert.match(await notice(), /^Followed SIA on 3 .*Undo$/, "one of them still waits");
    await p.key("Meta+z");
    await p.sees("Undone: 1 of 3");
    assert.equal(await notice(), "Undone: 1 of 3 1 is on its way to SIA. 1 did not reach SIA.");
    await p.ran("accept 24");
    await wait(3000);
    assert.deepEqual(p.calls(), ["reject 27 As SIA advised: Another change did that.", "accept 24"], "the third one stays here");
    assert.match(await row(p, "#9"), / SIA would say no\./);
    await p.key("Meta+z");
    await p.sees("Nothing to undo");
    await p.key("Shift+Meta+z");
    await p.sees("Followed SIA on 1");
    assert.deepEqual(await told(p, 3), ["accept 24", "order drop 9 As SIA advised: Nothing is missing any more.", "reject 27 As SIA advised: Another change did that."]);
    await p.key("Meta+z");
    await p.sees("Too late to undo");
    assert.match(await notice(), /^Too late to undo (1 is on its way to SIA|SIA has 1 already)\.$/);
    assert.deepEqual(p.faults.filter((f) => !/status of 502/.test(f)), []);
  });

  it("a suggestion that needs the person's own look: a key on its row opens it and sends nothing, and on its page the same key counts", async () => {
    const p = await home({ items: [], advice: [says("#4", "no", "Another change did that.", { alone: "It changes who may approve." })] }, { hash: "#/next" });
    await p.sees("Needs your own look. It changes who may approve.");
    await wait(600);
    await p.evaluate(`document.querySelector('[data-issue="#4"] .main').focus()`);
    await p.key("d");
    await p.sees("What You Asked For");
    await p.goOn(600);
    assert.deepEqual([await p.evaluate(`document.querySelector("#notice").innerText.trim()`), p.calls()], ["", []]);
    await p.key("d");
    await p.sees("Dismissed");
    assert.deepEqual(await told(p, 1), ["order drop 4 As SIA advised: Another change did that."]);
    assert.deepEqual(p.faults, []);
  });

  it("Redo sends nothing for what asks something else by then, and says how many that are", async () => {
    const p = await home();
    await p.key("y");
    await p.click("dialog [data-do=followAll]");
    await p.click("text=Undo");
    await p.sees("Undone: Followed SIA on 3");
    const saw = `document.querySelector('.wait[data-issue="#7"]')?.dataset.saw`, before = await p.evaluate(saw);
    p.script({ items: [ITEMS[0], { ...ITEMS[1], text: "SIA wants to start Order 7 in another way." }], advice: ADVICE });
    await p.until(`${saw} !== ${JSON.stringify(before)}`);
    await p.key("Shift+Meta+z");
    await p.sees("Followed SIA on 2");
    await p.sees("1 changed meanwhile, and nothing was sent for it.");
    assert.deepEqual(await told(p, 2), ["accept 24", "order drop 9 As SIA advised: Nothing is missing any more."]);
  });

  it("a reason that is too long to send is told as that, with the name of its issue", async () => {
    const p = await home({ advice: ADVICE.map((a) => (a.item === 27 ? { ...a, why: "word ".repeat(1700) } : a)) });
    await p.key("y");
    await p.click("dialog [data-do=followAll]");
    await p.sees("Followed SIA on 2");
    const notice = await p.evaluate(`document.querySelector("#notice").innerText`), title = await p.evaluate(`document.querySelector('.wait[data-issue="#7"] [data-do=follow]').getAttribute("aria-label").replace("Say No: ", "")`);
    assert.ok(notice.includes(`Nothing was sent for “${title}”.`) && /too long/.test(notice), notice);
    assert.doesNotMatch(notice, /changed meanwhile/);
    assert.deepEqual(await told(p, 2), ["accept 24", "order drop 9 As SIA advised: Nothing is missing any more."]);
  });

  it("while SIA does not run, the notice says that it takes up a yes later, and a no to a Run, and says nothing like it after a no that ends the thing", async () => {
    const later = "SIA takes this up when it runs.", notice = (p) => p.evaluate(`document.querySelector("#notice").innerText`);
    const off = async (p) => { const file = join(p.root, "live.json"); writeFileSync(file, JSON.stringify({ ...JSON.parse(readFileSync(file, "utf8")), running: false })); await p.sees("SIA is not running."); return p; };
    const asks = { ...START(24, 4), approval: "delete", run: "a-0004", text: "May I delete the old list?" }, ran = await off(await open({ issues: [4], runs: [run(4, 4, "waiting")], sia: { items: [asks], advice: [says(24, "no", "The list is still used.")] } }));
    await ran.click(`.wait[data-issue="#4"] [data-do=follow]`);
    await ran.sees("You said no");
    assert.ok((await notice(ran)).includes(later), "the Run goes on with the reason");
    for (const [advice, says] of [[ADVICE.filter((a) => a.answer === "no"), false], [ADVICE, true]]) {
      const p = await off(await home({ advice }));
      await p.key("y");
      await p.click("dialog [data-do=followAll]");
      await p.sees(says ? "Followed SIA on 3" : "Followed SIA on 2");
      assert.equal((await notice(p)).includes(later), says);
      await p.key("Meta+z");
      await p.sees("Undone");
      await p.click(`.wait[data-issue="#7"] [data-do=follow]`);
      await p.sees("You said no");
      assert.equal((await notice(p)).includes(later), false, "one alone");
    }
  });

  it("when SIA refuses one of them, the others go on, and that one waits again and says why in its row", async () => {
    const p = await home({ refuse: { reject: "Item 27 is closed already." } });
    await p.key("y");
    await p.click("dialog [data-do=followAll]");
    assert.deepEqual(await told(p, 3), ["accept 24", "order drop 9 As SIA advised: Nothing is missing any more.", "reject 27 As SIA advised: Another change did that."]);
    await p.until(`document.querySelector('.wait[data-issue="#7"]')?.innerText.includes("Item 27 is closed already.")`);
    assert.match(await row(p, "#7"), / SIA would say no\. Another change did that\. This did not reach SIA: Item 27 is closed already\. /);
    for (const key of ["#4", "#9"]) assert.equal(await row(p, key), null);
    assert.deepEqual(p.faults.filter((f) => !/status of 502/.test(f)), []);
  });

  it("with the page's yes switched on, to try again is one of them, and no command stands in the sheet", async () => {
    const p = await home({}, { mayApprove: true });
    await p.click("text=Follow SIA on 4…");
    await p.until(sheet);
    assert.equal(await p.evaluate(`${sheet}.querySelectorAll("code").length`), 0);
    await p.click("dialog [data-do=followAll]");
    await p.sees("Followed SIA on 4");
    assert.deepEqual(await told(p, 4), ["accept 24", "approve 8", "order drop 9 As SIA advised: Nothing is missing any more.", "reject 27 As SIA advised: Another change did that."]);
  });

  it("from its row and from its page one click follows the advice on one thing", async () => {
    const p = await home();
    await p.click(`.wait[data-issue="#7"] [data-do=follow]`);
    await p.sees("Undo");
    assert.equal(await p.ran("reject"), "reject 27 As SIA advised: Another change did that.");
    await p.evaluate(`location.hash = "#/i/%234"`);
    await p.sees("SIA would say yes. It is small and wanted.");
    await p.click(".choices [data-do=follow]");
    assert.equal(await p.ran("accept"), "accept 24");
    assert.deepEqual(p.faults, []);
  });

  it("where SIA wants a look of the person's own, neither the sheet nor the row follows it, and its page does", async () => {
    const p = await home({ advice: ADVICE.map((a) => (a.item === 24 ? { ...a, alone: "It changes who may approve." } : a)) });
    await p.click("text=Follow SIA on 3…");
    await p.until(sheet);
    assert.equal(await p.evaluate(`${sheet}.innerText.includes("It is small and wanted.")`), false);
    await p.key("Escape");
    await p.until(`!${sheet}`);
    assert.match(await row(p, "#4"), /Needs your own look\. It changes who may approve\. .* Look at It$/);
    await p.click(`.wait[data-issue="#4"] .acts a`);
    await p.sees("Needs your own look. It changes who may approve.");
    await p.click(".choices [data-do=follow]");
    assert.equal(await p.ran("accept"), "accept 24");
  });

  /** Where the middle of a button is, and a press there or on what has the focus, without a look at what stands there by now. */
  const middle = (p, css) => p.evaluate(`(() => { const r = document.querySelector(${JSON.stringify(css)}).getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
  const clickAt = async (p, at, clickCount = 1) => { for (const type of ["mousePressed", "mouseReleased"]) await p.send("Input.dispatchMouseEvent", { type, ...at, button: "left", clickCount }); };
  const nothingDone = async (p, why) => { await wait(150); assert.deepEqual(await p.evaluate(`[document.querySelector("#notice").innerText, document.querySelector("#pop").innerText, document.querySelectorAll(".trouble").length]`), ["", "", 0], why); };
  /** The ways to press the button that SIA's advice turns round, each with the clock of the page held: at once it does nothing, and half a second later it does what it says. */
  for (const [where, hash, button, turned, done] of [
    ["on the page of an issue", "#/i/%234", ".choices .choice:nth-child(2)", `document.querySelector(".choices .choice:nth-child(2)").dataset.do === "follow"`, "You said no"],
    ["in its row", "#/", `.wait[data-issue="#4"] [data-do=follow]`, `document.querySelector('.wait[data-issue="#4"] [data-do=follow]').innerText === "Say No"`, "You said no"],
  ]) for (const way of ["a click", "a key", "Return"]) it(`${where}, ${way} counts only for the advice that stood there for half a second`, async () => {
    const p = await home({ items: [ITEMS[0]], advice: ADVICE.slice(0, 1) }, { hash });
    await p.until(`document.querySelector(${JSON.stringify(button)})`);
    await p.goOn(600);
    await p.evaluate(`document.querySelector(${JSON.stringify(way === "a click" ? "h1" : button)}).focus()`);
    await p.holdClock();
    p.script({ items: [ITEMS[0]], advice: [says(24, "no", "It would break the export.")] });
    await p.until(turned);
    const press = async () => (way === "a click" ? clickAt(p, await middle(p, button)) : p.key(way === "a key" ? "2" : "Enter"));
    await press();
    await nothingDone(p, "nobody has read why SIA would say no");
    await p.goOn(600);
    await press();
    await p.sees(done);
    assert.equal(await p.ran("reject"), "reject 24 As SIA advised: It would break the export.");
    assert.deepEqual(p.faults, []);
  });

  it("a new row that pushes the others down is not answered by a hand that stayed where it was", async () => {
    const p = await home({ items: [ITEMS[0]], advice: ADVICE }), button = (key) => `.wait[data-issue="${key}"] [data-do=follow]`;
    await p.until(`document.querySelector('${button("#4")}')`);
    await p.goOn(600);
    const hand = await middle(p, button("#4"));
    await p.holdClock();
    p.script({ items: ITEMS, advice: ADVICE });
    await p.until(`document.elementFromPoint(${hand.x}, ${hand.y}).closest('${button("#7")}')`);
    await clickAt(p, hand);
    await nothingDone(p, "the hand was at 4");
    await p.goOn(600);
    await clickAt(p, hand);
    await p.sees("You said no");
    assert.equal(await p.ran("reject"), "reject 27 As SIA advised: Another change did that.");
  });

  it("a key says nothing to the issue that the focus went to by itself, nor to a suggestion whose advice just came", async () => {
    const p = await home({ items: [ITEMS[0], ITEMS[1]], advice: ADVICE });
    await p.sees("Go Through All 4");
    await p.goOn(600);
    await p.evaluate(`document.querySelector('.wait[data-issue="#7"] .main').focus()`);
    await p.holdClock();
    p.tell.issues([4, 8, 9]);
    p.script({ items: [ITEMS[0]], advice: ADVICE });
    await p.until(`document.activeElement.closest("[data-issue]")?.dataset.issue === "#4"`);
    await p.key("1");
    await nothingDone(p, "the key was meant for 7");
    await p.goOn(600);
    await p.key("1");
    assert.equal(await p.ran("accept"), "accept 24");

    const q = await home({ items: [], advice: [] }, { issues: [4], runs: [], hash: "#/i/%234" });
    await q.sees("Dismiss");
    await q.holdClock();
    q.script({ items: [], advice: [says("#4", "no", "Another change did that.")] });
    await q.sees("SIA would say no.");
    await q.key("d");
    await nothingDone(q, "the reason went along unread");
    await q.goOn(600);
    await q.key("d");
    assert.equal(await q.ran("order drop"), "order drop 4 As SIA advised: Another change did that.");
    assert.deepEqual([p.faults, q.faults], [[], []]);
  });

  for (const [how, size, twice] of [
    ["double click", [1440, 900], async (p, at) => { await clickAt(p, at); await wait(120); await clickAt(p, at, 2); }],
    ["double tap", [390, 844], async (p, { x, y }) => {
      const now = Date.now() / 1000; // each tap says when it was: on a busy machine the second one comes late, and would be a tap of its own
      for (const at of [now, now + 0.12]) { await p.send("Input.dispatchTouchEvent", { type: "touchStart", timestamp: at, touchPoints: [{ x, y }] }); await p.send("Input.dispatchTouchEvent", { type: "touchEnd", timestamp: at + 0.02, touchPoints: [] }); await wait(120); }
    }],
  ]) it(`a ${how} on Follow SIA on 6 opens the sheet as it is, and on its button follows once and leaves Undo there`, async () => {
    const orders = [4, 5, 6, 7, 8, 9], p = await home({ items: orders.map((n) => START(20 + n, n)), advice: orders.map((n) => says(20 + n, n % 2 ? "no" : "yes", `This is reason ${n}, and it says a little more, in one or two short sentences.`)) }, { issues: orders, runs: [], size });
    await p.until(`document.querySelector("[data-do=followAsk]")`);
    if (how === "double tap") await p.send("Emulation.setTouchEmulationEnabled", { enabled: true });
    await p.goOn(600);
    await twice(p, await middle(p, "[data-do=followAsk]"));
    await wait(300);
    assert.deepEqual(await p.evaluate(`[...document.querySelectorAll("dialog [data-do=tick]")].map((e) => e.getAttribute("aria-checked"))`), orders.map(() => "true"));
    await twice(p, await middle(p, "dialog [data-do=followAll]"));
    await p.sees("Followed SIA on 6");
    await wait(300);
    assert.deepEqual(await p.evaluate(`[location.hash || "#/", !!document.querySelector("dialog"), !!document.querySelector("#notice [data-do=undo]")]`), ["#/", false, true]);
    assert.deepEqual(p.faults, []);
  });

  it("a menu that shows an advice follows no other one: nothing is sent, and the page says that it changed", async () => {
    const p = await home();
    await p.click(`.wait[data-issue="#4"] .main`, { button: "right" });
    await p.until(`document.querySelector("#pop [data-do=follow]")`);
    p.script({ items: ITEMS, advice: [says(24, "no", "It would break the export."), ...ADVICE.slice(1)] });
    await p.until(`document.querySelector('.wait[data-issue="#4"]').innerText.includes("SIA would say no.")`);
    await p.click("#pop [data-do=follow]");
    await p.sees("SIA advises something else by now. Nothing was sent; read it again.");
    await wait(9500);
    assert.deepEqual([p.calls(), p.faults], [[], []]);
  });

  it("while the sheet is open, what changed goes from it and what is new does not come in", async () => {
    const p = await home({ items: [ITEMS[0], ITEMS[1]] });
    await p.key("y");
    await p.sees("Follow SIA on 3");
    p.script({ items: [...ITEMS, { ...QUESTION, number: 30, order: null, run: null, kind: "approval", approval: "spec", text: "Is this spec right?" }], advice: [ADVICE[0], says(27, "yes", "It is needed after all."), ...ADVICE.slice(2), says(30, "yes", "The plan is clear.")] });
    await p.sees("Follow SIA on 2");
    assert.doesNotMatch(await p.evaluate(`${sheet}.innerText`), /Another change did that|It is needed after all|The plan is clear/);
    await p.click("dialog [data-do=followAll]");
    assert.deepEqual(await told(p, 2), ["accept 24", "order drop 9 As SIA advised: Nothing is missing any more."]);
  });

  it("at every width and in both looks nothing goes over the edge, each control has a name and its size, and the text is dark enough to read", async () => {
    const long = "SIA works out which file to repair from the first line of the error, and that line named the wrong one twice. ".repeat(3).slice(0, 300);
    const p = await home({ advice: [says(24, "yes", long), says(27, "no", `${"averylongwordwithoutaspace".repeat(6)}.`), ...ADVICE.slice(2)] });
    /** The controls that are too small, or have no name: [html]. `least`: how high each has to be. */
    const poor = (least) => `[...document.querySelectorAll(".waiting :is(button, .acts a), dialog button, .choices button")].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && (r.height < ${least} || r.width < ${least} || !(e.getAttribute("aria-label") || e.innerText).trim()); }).map((e) => e.outerHTML.slice(0, 120))`;
    /** The texts that stand out too little from the ground they are on: [words, ratio]. */
    const faint = `(() => { const paint = document.createElement("canvas").getContext("2d", { willReadFrequently: true }), over = (colours) => { paint.clearRect(0, 0, 1, 1); for (const c of colours) { paint.fillStyle = c; paint.fillRect(0, 0, 1, 1); } return [...paint.getImageData(0, 0, 1, 1).data]; };
      const light = (rgb) => { const [r, g, b] = rgb.map((v) => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
      return [...document.querySelectorAll(".wait.advised *, .waiting header *, .advice *, dialog *, .choices *")].filter((e) => !e.closest("svg, .sr, [disabled]") && [...e.childNodes].some((n) => n.nodeType === 3 && n.data.trim())).map((e) => { const grounds = []; for (let x = e; x; x = x.parentElement) grounds.unshift(getComputedStyle(x).backgroundColor);
        const below = light(over(["Canvas", ...grounds]).slice(0, 3)), ink = light(over(["Canvas", ...grounds, getComputedStyle(e).color]).slice(0, 3)); return [e.innerText.slice(0, 40), Math.round(100 * (Math.max(below, ink) + 0.05) / (Math.min(below, ink) + 0.05)) / 100]; }).filter(([, ratio]) => ratio < 4.5); })()`;
    /** What stands over the edge of the window, or has words that run out of it. */
    const wide = (w) => `[...document.querySelectorAll(".waiting *, .advice, .advice *, .choices *, dialog *")].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 1 && !e.closest("svg, .sr") && (r.right > ${w} + 1 || r.left < -1 || (e.clientWidth > 0 && e.scrollWidth > e.clientWidth + 1 && [...e.childNodes].some((n) => n.nodeType === 3 && n.data.trim()))); }).map((e) => e.outerHTML.slice(0, 120))`;
    const still = `!document.getAnimations().some((a) => a.playState === "running" && a.effect.getComputedTiming().endTime < Infinity)`;
    await p.sees("Follow SIA on 4…");
    for (const [w, h, room, least] of [[1440, 900, "mac", 28], [1024, 768, "mac", 28], [768, 1024, "pad", 28], [375, 812, "phone", 44]]) for (const look of ["light", "dark"]) {
      await p.size(w, h);
      await p.look(look);
      for (const [hash, there] of [["#/", ".wait.advised"], ["#/i/%234", ".advice"], ["#/i/%237", ".choices"], ["#/", "dialog"]]) {
        await p.evaluate(`location.hash = "${hash}"`);
        if (there === "dialog") { await p.until(`document.querySelector("[data-do=followAsk]")`); await p.click("[data-do=followAsk]"); }
        await p.until(`document.documentElement.dataset.room === "${room}" && document.querySelector("${there}") && ${still}`);
        const where = `${there} on ${hash} at ${w} ${look}`;
        assert.deepEqual(await p.evaluate(poor(least)), [], `a control of ${where}`);
        assert.deepEqual(await p.evaluate(wide(w)), [], `over the edge: ${where}`);
        assert.deepEqual(await p.evaluate(faint), [], `hard to read: ${where}`);
      }
      await p.key("Escape");
      await p.until(`!document.querySelector("dialog")`);
    }
    assert.deepEqual(p.faults, []);
  });
});
