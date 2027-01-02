// A person gets finished work into their folder with one click, in a real browser. `sia`, the window for choosing a folder and the one that shows a folder are stand-ins.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { CHROME } from "./chrome.js";
import { opener, tempDir } from "./start.js";
import { at, issue, line, open, run } from "./window.js";

const FOLDER = "/Users/ann/My App";
/** A home that keeps its own issues, with my-app connected from a folder. #1 and #2 are finished, and `bring` is what the stand-in for SIA says is not in that folder yet. */
const begin = ({ bring = { runs: ["a-0001", "a-0002"] }, hash = "#/p/my-app", sia = {}, folder = FOLDER, ...more } = {}) => open({
  sia: { items: [], bring: { "my-app": bring }, ...sia }, hash, lines: [line("default", ["my-app"], { delivers: "copy" })],
  config: { projects: { "my-app": { repo: "local/my-app", branch: "main", check: ["make"], folder, goal: "A calendar for everybody." } } },
  issues: [1, 2].map((n) => issue(n, { state: "closed", state_reason: "completed", closed_at: new Date(Date.now() - 3e5).toISOString() })), runs: [run(1, 1, "succeeded"), run(2, 2, "succeeded")], ...more,
});
const brought = (p) => p.asked("project").filter((a) => /^project (bring|leave-out|offer) /.test(a));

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

  await it("what came in can be looked at with one more click, and only the first time the page says that nobody else sees it", async () => {
    const folder = join(tempDir(), "My App"), ONLY = "What came in is on this computer only. SIA publishes nothing. When others should see it, publish it the way you always do.";
    mkdirSync(folder);
    opener.fresh();
    const p = await begin({ folder, hash: "#/i/%231", bring: { runs: ["a-0001"], out: ["a-0002"] } });
    await p.click("text=Bring It In");
    await p.sees(`“Order 1” is in ${folder} now.`);
    await p.sees(ONLY);
    await p.evaluate(`document.querySelector("main [data-do=openFolder]").click()`); // a script is no person
    await p.click("main [data-do=openFolder]");
    await p.until(`!document.querySelector("main [aria-disabled]")`);
    assert.deepEqual(opener.calls().map((c) => c.argv.at(-1)), [folder], "one click, one window");
    assert.ok(!/did not open/.test(await p.says()) && await p.evaluate(`document.activeElement.dataset.do === "openFolder"`), "nothing is said, and the button keeps the focus");
    opener.does({ fails: "no window server" });
    await p.key("Enter");
    await p.sees(`Your folder did not open. It is at ${folder}.`);
    await p.evaluate(`location.hash = "#/p/my-app"`);
    await p.sees("Connected to SIA");
    assert.doesNotMatch(await p.says(), /did not open|on this computer only/, "that was said of the click");
    rmSync(folder, { recursive: true });
    await p.click("main [data-do=openFolder]");
    await p.sees(`There is no folder at ${folder} any more.`);
    mkdirSync(folder);
    opener.does({ fails: "no window server", takes: 1500 });
    const before = opener.calls().length;
    await p.click("main [data-do=openFolder]");
    await p.until(`document.querySelector("main [data-do=openFolder][aria-disabled]")`);
    await p.click("main [data-do=openFolder]");
    await p.evaluate(`location.hash = "#/i/%232"`);
    await p.sees("Not in your folder as SIA made it");
    await p.sees(`Not opened Your folder did not open. It is at ${folder}.`);
    assert.equal(opener.calls().length, before + 1, "a second click while it opens asks for nothing");
    await p.click("text=Bring It In…");
    await p.click("text=Bring It In");
    await p.sees(`“Order 2” is in ${folder} now.`);
    assert.ok(!(await p.says()).includes(ONLY), "the second time they know it");
    assert.deepEqual(p.faults.filter((f) => !/status of (409|502)/.test(f)), []);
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

  await it("a change that does not fit any more is left out with one click, and nothing else happens; Undo takes that back, there or later on its own page", async () => {
    const p = await begin({ bring: { runs: ["a-0002"], takes: 600, stuck: [{ run: "a-0001", files: ["src/list.js"] }] } });
    await p.sees("1 finished change does not fit your folder any more");
    await p.sees("In src/list.js");
    await p.click("[data-do=leaveOut]");
    await p.sees("Leaving It Out…");
    await p.sees("“Order 1” is left out. SIA does not offer it any more.");
    await p.sees("1 finished change is not in your folder yet");
    assert.doesNotMatch(await p.says(), /not fit/);
    await p.click("text=Undo");
    await p.sees("Undoing…");
    await p.sees("1 finished change does not fit your folder any more");
    assert.doesNotMatch(await p.says(), /Left out|left out\.|Undo/);
    await p.click("[data-do=leaveOut]");
    await p.sees("is left out.");
    await p.evaluate(`location.hash = "#/i/%231"`);
    await p.sees("Not in your folder as SIA made it");
    p.script({ items: [], bring: { "my-app": { runs: ["a-0001"], takes: 600 } } });
    await p.click("text=Bring It In…");
    await p.sees("Looking…");
    await p.sees("Not in your folder yet");
    await p.click("[data-do=bring]");
    await p.sees(`“Order 1” is in ${FOLDER} now.`);
    assert.doesNotMatch(await p.says(), /Not in your folder/);
    assert.deepEqual([brought(p), p.faults], [["leave-out my-app a-0001", "offer my-app a-0001", "leave-out my-app a-0001", "offer my-app a-0001", "bring my-app"].map((x) => `project ${x} --json`), []]);
  });

  await it("what was left out takes along what builds on it: that says so, leads there, and fits again once the other one is offered", async () => {
    const p = await begin({ hash: "#/i/%231", bring: { runs: ["a-0001", "a-0002"], on: { "a-0002": ["a-0001"] } } });
    await p.click("[data-do=leaveOut]");
    await p.sees("“Order 1” is left out. SIA does not offer it any more. “Order 2” builds on it, and does not fit without it.");
    await p.evaluate(`location.hash = "#/i/%232"`);
    await p.sees("It builds on Order 1, which is not in your folder. Bring that in too, and it fits.");
    await p.click("[data-key^=stuck] a");
    await at(p, "#/i/#1");
    await p.click("text=Bring It In…");
    await p.sees("and with it 1 more that is finished: Order 2");
    await p.click("text=Bring In Both");
    await p.sees(`“Order 1” and “Order 2” are in ${FOLDER} now.`);
    assert.deepEqual([brought(p), p.faults], [["leave-out my-app a-0001", "offer my-app a-0001", "bring my-app"].map((x) => `project ${x} --json`), []]);
  });

  await it("what does not fit any more is asked for again with one click: its text stands in the sheet, and why", async () => {
    const p = await begin({ bring: { runs: [], stuck: [{ run: "a-0001", files: ["src/list.js"] }] } });
    await p.click("text=Ask for It Again…");
    await p.sees("Ask for Something");
    assert.equal(await p.evaluate(`document.querySelector("#sheet textarea").value`), "Order 1.\n\nSIA did this once (#1), and that change does not fit my files any more. Do it again, from the project as it is now.\n\nText 1");
    assert.deepEqual([brought(p), p.faults], [[], []]);
  });

  await it("the words of when it is done go into their own fields, and a text that nobody changed is not kept as something unsent", async () => {
    const p = await begin({ bring: { runs: [], stuck: [{ run: "a-0001", files: ["src/list.js"] }] }, issues: [issue(1, { title: "Bread costs 3", body: "Bread costs 3. It was 2.\n\nDone when:\n- It costs 3.\n- A test proves it.", state: "closed", state_reason: "completed", closed_at: new Date(Date.now() - 3e5).toISOString() })], runs: [run(1, 1, "succeeded")] });
    await p.click("text=Ask for It Again…");
    await p.sees("Ask for Something");
    assert.match(await p.evaluate(`document.querySelector("#sheet textarea").value`), /^Bread costs 3\.\n\nSIA did this once .*\n\nIt was 2\.$/);
    assert.deepEqual(await p.evaluate(`[...document.querySelectorAll("[data-in=askWhen]")].map((e) => e.value)`), ["It costs 3.", "A test proves it."]);
    await p.key("Escape");
    await p.click("text=Ask for It Again…");
    assert.doesNotMatch(await p.says(), /You did not send/);
    assert.deepEqual(p.faults, []);
  });

  await it("SIA does not leave it out: why stands where the person looks, on the project's page and on its own", async () => {
    const no = "SIA has no copy of my-app yet.", stuck = [{ run: "a-0001", files: ["src/list.js"] }];
    for (const hash of ["#/p/my-app", "#/i/%231"]) {
      const p = await begin({ hash, bring: { runs: ["a-0002"], no, stuck } });
      await p.sees("fit your folder any more");
      await p.click("[data-do=leaveOut]");
      await p.sees(no);
      assert.match(await p.says(), /not fit[^]*Leave It Out/);
      assert.deepEqual(p.faults, []);
    }
  });

  await it("a change that fits is left out on its own page, and the other one stays out until the person brings it in", async () => {
    const p = await begin({ hash: "#/i/%231" });
    await p.sees("and with it 1 more that is finished");
    await p.click("text=Leave It Out");
    await p.sees("“Order 1” is left out.");
    await p.evaluate(`location.hash = "#/"`);
    await p.sees("1 finished change is not in your folder yet");
    assert.deepEqual(brought(p), ["project leave-out my-app a-0001 --json"]);
  });

  await it("the folder was moved while finished work waits: every place that has that work offers to choose where it is now", async () => {
    const p = await begin({ hash: "#/", bring: { runs: ["a-0001"] } });
    await p.sees("1 finished change is not in your folder yet");
    p.script({ items: [], bring: { "my-app": { runs: null } } });
    await p.click("text=Bring It In");
    for (const hash of ["#/", "#/i/%231", "#/p/my-app"]) {
      await p.evaluate(`location.hash = ${JSON.stringify(hash)}`);
      await p.sees("So nobody can tell which finished work is there.");
      await p.sees("Choose Its Folder…");
      assert.doesNotMatch(await p.says(), /Nothing Waits for You|Bring It In|Nothing changed|sia project folder/);
    }
    assert.deepEqual(p.faults, []);
  });

  await it("the start of the page has the button too, and says there what came of it", async () => {
    const p = await begin({ hash: "#/", bring: { runs: ["a-0001"], branch: "main" } });
    await p.sees("adds it to your branch main");
    await p.click("text=Bring It In");
    await p.sees("In your branch main");
    await p.evaluate(`location.hash = "#/i/%231"`);
    await p.sees("is on another branch now.");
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
    await p.until(`!document.body.innerText.includes("src/list.js")`, 20_000);
  });

  await it("who goes on to another page while SIA brings it in hears by a notice what came of it", async () => {
    const p = await begin({ bring: { runs: ["a-0001", "a-0002"], takes: 1500 } });
    await p.click("text=Bring In Both");
    await p.sees("Bringing Them In…");
    await p.evaluate(`location.hash = "#/"`);
    await p.sees("What was finished for my-app is in your folder now What came in is on this computer only. SIA publishes nothing. When others should see it, publish it the way you always do.");
  });

  const TRIES = "SIA tries the tests now with all of this together, and says on Today when they do not pass.", tried = (p) => p.asked("project").filter((a) => /^project try my-app/.test(a));
  await it("what nobody tested together with the person's newer commits SIA tries by itself: the page says so, and a card on Today says that it failed", async () => {
    const p = await begin({ hash: "#/", bring: { runs: ["a-0001"], untested: true }, sia: { tries: { make: { passed: false, says: "It did not pass: exit code 1. Its last lines:\nbread costs 2", takes: 2500 } } } });
    await p.click("text=Bring It In");
    await p.sees(`“Order 1” is in ${FOLDER} now. ${TRIES}`);
    await p.sees("The Tests of my-app They did not pass when SIA tried them");
    await p.sees("The tests do not pass with all of this together. What SIA finished did pass them in its own copy.");
    assert.doesNotMatch(await p.says(), /SIA tries the tests now/, "that is over");
    await p.click("text=See what SIA found");
    await p.sees("bread costs 2");
    assert.deepEqual([tried(p), p.faults], [["project try my-app --json"], []]);
  });

  await it("a try without a result is no pass: one that took too long waits on Today, and of one that broke off the card says so", async () => {
    const p = await begin({ hash: "#/", bring: { runs: ["a-0001"], untested: true }, sia: { tries: { make: { passed: null, says: "It was not done after 900 seconds, and a Run gives it no more." } } } });
    await p.click("text=Bring It In");
    await p.sees("The Tests of my-app SIA tried them just now, and it is not known yet whether they pass.");
    await p.sees("SIA could not find out whether the tests pass with all of this together.");
    const other = await begin({ bring: { runs: ["a-0001"], untested: true }, sia: { tries: { make: "Traceback (most recent call last):" } }, kept: { "projects/my-app/passed.json": { check: ["make"], at: Date.now() / 1000 - 600 } } });
    await other.sees("The tests of this project pass SIA tried them 10 min ago.");
    await other.click("text=Bring It In");
    await other.sees("SIA could not find out whether the tests pass with all of this together.");
    assert.deepEqual([tried(p).length, tried(other).length, p.faults, other.faults], [1, 1, [], []]);
  });

  await it("who went on to another page meanwhile hears that in the notice", async () => {
    const p = await begin({ bring: { runs: ["a-0001"], takes: 1500, untested: true }, sia: { tries: { make: { passed: true, takes: 60_000 } } } });
    await p.click("text=Bring It In");
    await p.sees("Bringing It In…");
    await p.evaluate(`location.hash = "#/"`);
    await p.sees(`What was finished for my-app is in your folder now ${TRIES}`);
    assert.deepEqual(p.faults, []);
  });

  await it("what a Run tested just as it came in is not tried again, and the page says nothing of tests", async () => {
    const p = await begin({ bring: { runs: ["a-0001"], untested: false } });
    await p.click("text=Bring It In");
    await p.sees(`“Order 1” is in ${FOLDER} now.`);
    assert.doesNotMatch(await p.says(), /tries the tests/);
    assert.deepEqual([tried(p), p.faults], [[], []]);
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
