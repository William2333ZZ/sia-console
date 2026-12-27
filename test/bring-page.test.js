// A person gets finished work into their folder with one click, in a real browser. `sia` and the window for choosing a folder are stand-ins.
import { test } from "node:test";
import assert from "node:assert/strict";
import { CHROME } from "./chrome.js";
import { at, issue, line, open, run } from "./window.js";

const FOLDER = "/Users/ann/My App";
/** A home that keeps its own issues, with my-app connected from a folder. #1 and #2 are finished, and `bring` is what the stand-in for SIA says is not in that folder yet. */
const begin = ({ bring = { runs: ["a-0001", "a-0002"] }, hash = "#/p/my-app", sia = {}, ...more } = {}) => open({
  sia: { items: [], bring: { "my-app": bring }, ...sia }, hash, lines: [line("default", ["my-app"], { delivers: "copy" })],
  config: { projects: { "my-app": { repo: "local/my-app", branch: "main", check: ["make"], folder: FOLDER, goal: "A calendar for everybody." } } },
  issues: [1, 2].map((n) => issue(n, { state: "closed", state_reason: "completed", closed_at: new Date(Date.now() - 3e5).toISOString() })), runs: [run(1, 1, "succeeded"), run(2, 2, "succeeded")], ...more,
});
const brought = (p) => p.asked("project").filter((a) => a.startsWith("project bring"));

test("getting finished work into the folder in a browser", { skip: !CHROME && "there is no Chrome here", timeout: 300_000 }, async (t) => {
  const it = (name, f) => t.test(name, f);

  await it("one click on the project's page brings all of it in, and every place says then that it is there", async () => {
    const p = await begin({ bring: { runs: ["a-0001", "a-0002"], takes: 600 } });
    await p.sees("2 finished changes are not in your folder yet");
    await p.sees("as commits on top of yours");
    await p.click("[data-key=donemy-app] summary");
    await p.sees("Not brought in");
    assert.equal(await p.evaluate("document.title"), "my-app · SIA", "it is not counted among what waits");
    await p.click("[data-do=bring]");
    await p.sees("Bringing Them In…");
    await p.sees(`“Order 1” and “Order 2” are in ${FOLDER} now.`);
    assert.doesNotMatch(await p.says(), /Not brought in|not in your folder/);
    await p.evaluate(`location.hash = "#/i/%231"`);
    await p.sees("In your folder");
    assert.doesNotMatch(await p.says(), /are in/, "that was said of the click");
    await p.evaluate(`location.hash = "#/p/my-app"`);
    await p.sees("Connected to SIA");
    assert.doesNotMatch(await p.says(), /In your folder|finished change/);
    assert.deepEqual([brought(p), p.faults], [["project bring my-app --json"], []]);
  });

  await it("the same button on an issue's page brings in the others too, and says so before", async () => {
    const p = await begin({ hash: "#/i/%231" });
    await p.sees("and with it 1 more that is finished: Order 2");
    await p.click("text=Bring In Both");
    await p.sees(`“Order 1” and “Order 2” are in ${FOLDER} now.`);
    await p.click("text=my-app");
    await at(p, "#/p/my-app");
    assert.doesNotMatch(await p.says(), /not in your folder/);
  });

  await it("a refusal stands there in SIA's words with the command, and the next click asks again", async () => {
    const no = "Your folder has changes that you did not commit, so nothing was changed there. Commit them first:\n    git -C '/Users/ann/My App' commit -a", p = await begin({ bring: { runs: ["a-0001"], no } });
    await p.click("text=Bring It In");
    await p.sees("Commit them first:");
    assert.equal(await p.evaluate(`document.querySelector("main .typed code").innerText`), "git -C '/Users/ann/My App' commit -a");
    p.script({ items: [], bring: { "my-app": { runs: ["a-0001"] } } });
    await p.click("text=Bring It In");
    await p.sees(`“Order 1” is in ${FOLDER} now.`);
    assert.doesNotMatch(await p.says(), /Commit them first/);
  });

  await it("a change that does not fit any more is left out with one click, the others come in, and later it comes after all", async () => {
    const p = await begin({ bring: { runs: ["a-0002"], takes: 600, stuck: [{ run: "a-0001", files: ["src/list.js"] }] } });
    await p.sees("1 finished change does not fit your folder any more");
    await p.sees("In src/list.js");
    await p.click("[data-run=a-0001]");
    await p.sees("Leaving It Out…");
    await p.sees(`“Order 2” is in ${FOLDER} now.`);
    await p.sees("“Order 1” is left out.");
    assert.doesNotMatch(await p.says(), /not fit|not in your folder/);
    await p.evaluate(`location.hash = "#/i/%232"`);
    await p.sees("In your folder");
    await p.evaluate(`location.hash = "#/i/%231"`);
    await p.sees("Not in your folder as SIA made it");
    p.script({ items: [], bring: { "my-app": { runs: ["a-0001"], takes: 600 } } });
    await p.click("text=Bring It In");
    await p.sees("Bringing It In…");
    await p.sees(`“Order 1” is in ${FOLDER} now.`);
    assert.doesNotMatch(await p.says(), /Not in your folder/);
    assert.deepEqual([brought(p), p.faults], [["project bring my-app --without a-0001 --json", "project bring my-app --with a-0001 --json"], []]);
  });

  await it("what does not fit any more is asked for again with one click: its text stands in the sheet, and why", async () => {
    const p = await begin({ bring: { runs: [], stuck: [{ run: "a-0001", files: ["src/list.js"] }] } });
    await p.click("text=Ask for It Again…");
    await p.sees("Ask for Something");
    assert.equal(await p.evaluate(`document.querySelector("#sheet textarea").value`), "Order 1.\n\nSIA did this once (#1), and that change does not fit my files any more. Do it again, from the project as it is now.\n\nText 1");
    assert.deepEqual([brought(p), p.faults], ["", []].map((x) => x || []));
  });

  await it("a change is left out and the others cannot come: why stands where the person looks", async () => {
    const no = "Nothing changed in your folder. SIA's work touches b.js, and what you have there is in no commit.", stuck = [{ run: "a-0001", files: ["src/list.js"] }];
    for (const hash of ["#/p/my-app", "#/i/%231"]) {
      const p = await begin({ hash, bring: { runs: ["a-0002"], no, stuck } });
      await p.sees("fit your folder any more");
      await p.click("[data-do=leaveOut]");
      await p.sees("“Order 1” is left out. Nothing changed in your folder. SIA's work touches b.js");
      assert.doesNotMatch(await p.says(), /not fit/);
      assert.deepEqual(p.faults, []);
    }
  });

  await it("a change that fits is left out on its own page, and only the other one comes in", async () => {
    const p = await begin({ hash: "#/i/%231" });
    await p.sees("“Leave It Out” adds only the other one.");
    await p.click("text=Leave It Out");
    await p.sees(`“Order 2” is in ${FOLDER} now. “Order 1” is left out.`);
    assert.deepEqual(brought(p), ["project bring my-app --without a-0001 --json"]);
  });

  await it("the start of the page has the button too, and says there what came of it", async () => {
    const p = await begin({ hash: "#/", bring: { runs: ["a-0001"], branch: "main" } });
    await p.sees("adds it to your branch main");
    await p.click("text=Bring It In");
    await p.sees("In your branch main");
    await p.evaluate(`location.hash = "#/i/%231"`);
    await p.sees("You see the change there once you switch to it.");
    assert.deepEqual(p.faults, []);
  });

  await it("on the page of the change itself the button leaves out that one alone", async () => {
    const p = await begin({ hash: "#/i/%231", bring: { runs: [], stuck: [{ run: "a-0001", files: ["src/list.js"] }, { run: "a-0002", files: ["README.md"] }] } });
    await p.sees("Your src/list.js is not as it was when SIA changed it");
    await p.click("text=Leave It Out");
    await p.sees("“Order 1” is left out.");
    await p.evaluate(`location.hash = "#/p/my-app"`);
    await p.sees("1 finished change does not fit your folder any more");
  });

  await it("what the person settled in a terminal is gone when they come back to the page, and not a minute later", async () => {
    const p = await begin({ bring: { runs: [], stuck: [{ run: "a-0001", files: ["src/list.js"] }] } });
    await p.sees("In src/list.js");
    p.script({ items: [], bring: { "my-app": { runs: [] } } });
    await p.evaluate(`dispatchEvent(new Event("focus"))`);
    await p.until(`!document.body.innerText.includes("src/list.js")`, 4000);
  });

  await it("who goes on to another page while SIA brings it in hears by a notice what came of it", async () => {
    const p = await begin({ bring: { runs: ["a-0001"], takes: 1500 } });
    await p.click("text=Bring It In");
    await p.sees("Bringing It In…");
    await p.evaluate(`location.hash = "#/"`);
    await p.sees("What was finished for my-app is in your folder");
  });

  await it("an older SIA says nothing of it, and neither does the page", async () => {
    const p = await begin({ sia: { oldBring: true } });
    for (const hash of ["#/p/my-app", "#/i/%231"]) {
      await p.evaluate(`location.hash = ${JSON.stringify(hash)}`);
      await p.sees(hash === "#/p/my-app" ? "Connected to SIA" : "What You Asked For");
      assert.doesNotMatch(await p.says(), /not in your folder yet|In your folder|Merged|Not brought in/);
    }
  });
});
