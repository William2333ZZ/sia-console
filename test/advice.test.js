// Following what SIA advises, in a real browser.
import { test } from "node:test";
import assert from "node:assert/strict";
import { CHROME } from "./chrome.js";
import { open, run } from "./window.js";

const START = (number, order) => ({ number, kind: "approval", approval: "follow_up", run: null, order: `#${order}`, about: `Order ${order}`, text: `SIA wants to start Order ${order}.`, triage: "" });
const says = (of, answer, why, more = {}) => ({ item: typeof of === "number" ? of : null, order: typeof of === "string" ? of : null, answer, why, alone: "", at: new Date(Date.now() - 6e5).toISOString(), ...more });
const ITEMS = [START(24, 4), START(27, 7)], ADVICE = [says(24, "yes", "It is small and wanted."), says(27, "no", "Another change did that."), says("#8", "yes", "Only an old test stood in the way."), says("#9", "no", "Nothing is missing any more.")];
/** A home where 4 and 7 wait for a yes, and 8 and 9 failed. */
const home = (sia = {}, more = {}) => open({ issues: [4, 7, 8, 9], runs: [8, 9].map((n) => run(n, n, "failed", { result: "The check failed." })), sia: { items: ITEMS, advice: ADVICE, ...sia }, ...more });
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));

test("following SIA's advice in a browser", { skip: !CHROME && "there is no Chrome here", concurrency: 5, timeout: 110_000 }, async (t) => {
  const it = (name, f) => t.test(name, f);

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

  it("a menu that shows an advice follows no other one: nothing is sent, and the page says that it changed", async () => {
    const p = await home();
    await p.click(`.wait[data-issue="#4"] .main`, { button: "right" });
    await p.until(`document.querySelector("#pop [data-do=follow]")`);
    p.script({ items: ITEMS, advice: [says(24, "no", "It would break the export."), ...ADVICE.slice(1)] });
    await p.until(`document.querySelector('.wait[data-issue="#4"]').innerText.startsWith("SIA would say no.")`);
    await p.click("#pop [data-do=follow]");
    await p.sees("SIA advises something else by now. Nothing was sent; read it again.");
    await wait(9500);
    assert.deepEqual([p.calls(), p.faults], [[], []]);
  });
});
