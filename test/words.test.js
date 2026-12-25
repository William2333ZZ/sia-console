// What a person wrote and what SIA wrote stays on the page, and an answer reaches the question that it was given to, in a real browser.
import { test } from "node:test";
import assert from "node:assert/strict";
import { CHROME } from "./chrome.js";
import { QUESTION, open } from "./window.js";

const OLD = { ...QUESTION, number: 15, text: "Which day may the old calendars be deleted?\n\nThey cannot be brought back.\n\nChoices:\n- Never\n- Monday" };
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
const notice = (p) => p.evaluate(`document.querySelector("#notice").innerText.replace(/\\s+/g, " ")`);

test("words and answers in a browser", { skip: !CHROME && "there is no Chrome here", concurrency: 5, timeout: 110_000 }, async (t) => {
  const it = (name, f) => t.test(name, f);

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

  it("Try Again… in the menu of a failed row shows its command", async () => {
    const p = await open();
    await p.click(".row.failed .main", { button: "right" });
    await p.until(`document.querySelector("#pop [role=menu]")`);
    await p.click("#pop [data-do=type]");
    await p.until(`/approve 6/.test(document.querySelector("#pop .card")?.innerText)`);
    const [card, row] = await p.evaluate(`["#pop .pop", ".row.failed"].map((css) => { const r = document.querySelector(css).getBoundingClientRect(); return [r.top, r.bottom]; })`);
    assert.ok(Math.abs(card[0] - row[1]) < 40 || Math.abs(card[1] - row[0]) < 40, `the card stands at its row: ${card}, ${row}`);
  });
});
