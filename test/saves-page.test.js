// SIA works on what is in the person's folder now, or says that it does not see it, and one click changes that, in a real browser. The folder is a real one, and `sia` is a stand-in.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { CHROME } from "./chrome.js";
import { at, open } from "./window.js";
import { tempDir } from "./start.js";

const UNSEEN = "SIA does not see these changes. It works from the last saved version of this folder, and can save a new one itself each time before it uses the folder.";
const ON = "SIA saves a version of your folder each time before it uses the folder, so that it always works on what is there now.";
const OFF = "SIA saves no new versions of your folder now, and works from the last one that is there. The saved ones stay.";
/** A home with my-app connected from a folder of the person's, in which one file is not as it was saved. */
async function begin({ saves = false, waitMs, ...sia } = {}) {
  const folder = join(tempDir(), "My App"), git = (...args) => execFileSync("git", ["-C", folder, "-c", "user.name=ann", "-c", "user.email=ann@example.com", ...args], { env: { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_SYSTEM: "/dev/null" } });
  mkdirSync(folder);
  git("init", "-q", "-b", "main");
  writeFileSync(join(folder, "prices.txt"), "Bread 2\n");
  git("add", ".");
  git("commit", "-qm", "Start");
  writeFileSync(join(folder, "prices.txt"), "Bread 3\n");
  const p = await open({ waitMs, sia: { items: [], ...sia }, issues: [], runs: [], hash: "#/p/my-app", config: { projects: { "my-app": { repo: "local/my-app", branch: "main", check: ["make"], folder, saves, goal: "A calendar for everybody." } } } });
  return Object.assign(p, {
    turned: () => p.asked("project").filter((a) => a.startsWith("project saves ")), saved: () => JSON.parse(readFileSync(join(p.home, "kernel/config.json"), "utf8")).projects["my-app"].saves,
    /** What stands in the part of the page with this heading. */
    part: (title) => p.evaluate(`[...document.querySelectorAll("main section")].find((x) => x.querySelector("h2").innerText === ${JSON.stringify(title)})?.innerText.replace(/\\s+/g, " ")`),
    away: async () => { await p.evaluate(`location.hash = "#/next"`); await p.until(`document.querySelector("h1").innerText === "Up Next"`); },
    back: async () => { await p.evaluate(`location.hash = "#/p/my-app"`); await p.sees("Connected to SIA"); },
  });
}

test("whether SIA saves versions of the person's folder, in a browser", { skip: !CHROME && "there is no Chrome here", timeout: 300_000 }, async (t) => {
  const it = (name, f) => t.test(name, f);

  await it("what SIA does not see is said beside it, one click ends that, and the way back stands in the same place", async () => {
    const p = await begin({ stays: 600 });
    await p.sees("1 file not committed");
    await p.sees(`${UNSEEN} Let SIA Save Versions`);
    assert.doesNotMatch(await p.part("Connected to SIA"), /version/i);
    await p.click("[data-do=saves]");
    await p.sees("Turning It On…");
    await p.click("[data-do=saves]");
    await p.sees(`${ON} Stop Saving Versions`);
    assert.ok((await p.part("Worktrees")).includes(ON));
    assert.doesNotMatch(await p.part("Connected to SIA"), /version/i, "it is said once");
    assert.deepEqual([await p.evaluate("document.querySelector('dialog')"), p.turned(), p.saved()], [null, ["project saves my-app yes"], true]);
    await p.click("[data-do=saves]");
    await p.sees("Turning It Off…");
    await p.sees(`${UNSEEN} Let SIA Save Versions`);
    assert.deepEqual([p.turned(), p.saved(), p.faults], [["project saves my-app yes", "project saves my-app no"], false, []]);
  });

  await it("where it is on it stands under what SIA is connected to, and the keyboard turns it off and on again there", async () => {
    const p = await begin({ saves: true }), focus = () => p.evaluate("document.activeElement.innerText");
    await p.sees(`${ON} Open the Folder Change the Command… Stop Saving Versions Take It Off SIA…`);
    assert.doesNotMatch(await p.says(), /1 file (changed|not committed)|Worktrees/, "they are folded");
    await p.click("details[data-key=worktreesmy-app] summary");
    await p.sees("Your folder 1 file changed");
    assert.doesNotMatch(await p.evaluate(`document.querySelector("details[data-key=worktreesmy-app]").innerText`), /version/i);
    await p.evaluate(`document.querySelector("[data-do=saves]").focus()`);
    await p.key("Enter");
    await p.sees(OFF);
    assert.equal(await focus(), "Let SIA Save Versions");
    assert.ok((await p.part("Connected to SIA")).includes(OFF));
    assert.doesNotMatch(await p.part("Worktrees"), /version/i);
    await p.goOn(600);
    await p.key("Enter");
    await p.sees(ON);
    assert.deepEqual([await focus(), p.turned(), p.saved()], ["Stop Saving Versions", ["project saves my-app no", "project saves my-app yes"], true]);
    await p.click("[data-do=saves]");
    await p.sees(OFF);
    await p.away();
    await p.back();
    await p.sees(UNSEEN);
    assert.doesNotMatch(await p.says(), /The saved ones stay/, "that was said of the click");
    assert.deepEqual(p.faults, []);
  });

  await it("why SIA did not do it stands there in its words, and the next click asks again", async () => {
    const p = await begin({ fail: { project: "Traceback\nOSError: Another program writes there now" } });
    await p.click("[data-do=saves]");
    await p.sees(`${UNSEEN} OSError: Another program writes there now. Let SIA Save Versions`);
    assert.equal(p.saved(), false);
    p.script({ items: [] });
    await p.click("[data-do=saves]");
    await p.sees(ON);
    assert.doesNotMatch(await p.says(), /Another program/);
    p.script({ items: [], oldSaves: true });
    await p.click("[data-do=saves]");
    await p.sees(`${ON} This SIA is too old to save versions of your folder. Nothing was changed. Stop Saving Versions`);
  });

  await it("what nobody knows is not called a failure", async () => {
    const p = await begin({ waitMs: 2500, delayMs: { project: 6000 } });
    await p.click("[data-do=saves]");
    await p.sees(`${UNSEEN} SIA did not answer in time. Whether SIA saves versions of your folder now is not known. Let SIA Save Versions`);
  });

  await it("who went on to another page hears there what is so, and the page of the project says it in its own place", async () => {
    const p = await begin({ stays: 1200 }), notice = () => p.evaluate(`document.querySelector("#notice").innerText.replace(/\\s+/g, " ")`);
    await p.click("[data-do=saves]");
    await p.sees("Turning It On…");
    await p.away();
    await p.sees("SIA saves versions of your folder of my-app");
    p.script({ items: [], stays: 1200, fail: { project: "Traceback\nOSError: Another program writes there now" } });
    await p.back();
    assert.ok((await p.part("Connected to SIA")).includes(`${ON} Open the Folder Change the Command… Stop Saving Versions`));
    await at(p, "#/p/my-app");
    await p.click("[data-do=saves]");
    await p.away();
    await p.until(`document.querySelector("#notice").innerText.includes("Another program writes there now")`);
    assert.match(await notice(), /Your folder of my-app/);
    assert.equal(p.saved(), true);
  });
});
