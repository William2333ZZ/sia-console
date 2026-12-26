// A person connects a project on the page, in a real browser. `sia`, `gh` and the window for choosing a folder are stand-ins.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { CHROME } from "./chrome.js";
import { chooser } from "./start.js";
import { at, open } from "./window.js";

const FOLDER = "/Users/ann/My App", ON_GITHUB = { github: { kind: "gh", repo: "ann/orders" } };
const REPOS = { mine: [["ann/calendar", false, 3], ["ann/shop", true, 1], ["ann/site", false, 90]].map(([nameWithOwner, isPrivate, days]) => ({ nameWithOwner, isPrivate, pushedAt: new Date(Date.now() - days * 864e5).toISOString() })), repos: { "ann/orders": {} } };
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));

/** The page with the sheet open: from the empty page, or from the SIA menu where there is a project already. `sia` is what the stand-in for SIA does. */
async function begin({ sia = {}, ...more } = {}) {
  chooser.fresh();
  const p = await open({ issues: [], runs: [], sia: { items: [], ...sia }, ...more });
  if (more.config?.projects) await p.click("[data-do=app]");
  await p.click(more.config?.projects ? "[role=menuitem][data-do=connect]" : ".invite [data-do=connect]");
  await p.until(`document.querySelector("dialog[data-key=connect]")`);
  return Object.assign(p, {
    does: (script) => p.script({ items: [], ...script }),
    projects: () => JSON.parse(readFileSync(join(p.home, "kernel/config.json"), "utf8")).projects ?? {},
    looked: () => p.asked("project").filter((a) => a.startsWith("project onboard ")).map((a) => a.replace("project onboard ", "")),
    tried: () => p.asked("project").filter((a) => /^project try .*--json$/.test(a)),
    notice: () => p.evaluate(`(document.querySelector("#notice")?.innerText ?? "").replace(/\\s+/g, " ").trim()`),
    /** The sheet is gone, and the page under it stands. */
    shut: async () => { await p.key("Escape"); await p.until(`!document.querySelector("dialog")`); },
    field: () => p.evaluate(`document.querySelector("#connectfield").value`),
    /** What stands in the sheet in place of what stood in its field. */
    rewrite: async (text) => { await p.until(`document.activeElement.id === "connectfield"`); await p.evaluate(`document.activeElement.select()`); await p.goOn(600); await p.type(text); },
    /** Up to the plan of a folder with this command. */
    plan: async (check = "make") => { await p.choose(); await p.write(check); await p.key("Enter"); await p.sees("What SIA Will Do"); },
    focus: () => p.evaluate(`document.activeElement.id || document.activeElement.innerText`),
    choose: async (path = FOLDER) => { chooser.does({ path }); await p.click("[data-do=connectFolder]"); },
    write: async (text) => { await p.until(`document.activeElement.id === "connectfield"`); await p.goOn(600); await p.type(text); },
  });
}

test("connecting a project in a browser", { skip: !CHROME && "there is no Chrome here", timeout: 300_000 }, async (t) => {
  const it = (name, f) => t.test(name, f);

  await it("a folder, the one question, the plan, Connect, and the first thing to ask for on the project's own page", async () => {
    const p = await begin();
    await p.choose();
    await p.sees("SIA tests each change with one command of yours");
    await p.write("npm test");
    await p.key("Enter");
    await p.sees("What SIA Will Do");
    await p.sees(`SIA makes its own copy of the project: branch main, from the last commit of ${FOLDER}`);
    assert.deepEqual(p.projects(), {}, "nothing changes before the click");
    await p.evaluate(`{ window.titles = new Set(); new MutationObserver(() => titles.add(document.querySelector("h1")?.innerText)).observe(document.body, { childList: true, subtree: true, characterData: true }); }`);
    await p.click("[data-do=connectNow]");
    await p.click("text=Open my-app");
    await at(p, "#/p/my-app");
    await p.until(`!document.querySelector("dialog") && document.activeElement.innerText === "my-app"`);
    assert.deepEqual((await p.evaluate("[...titles]")).filter((t) => t !== "my-app" && t !== "Which project should SIA work on?" && t !== "Today"), [], "its page never stands there without the project");
    assert.deepEqual(p.looked(), [`${FOLDER} --json --dry-run`, `${FOLDER} --check=npm test --json --dry-run`, `${FOLDER} --check=npm test --json --dry-run`, `${FOLDER} --check=npm test --json`]);
    assert.deepEqual(p.projects(), { "my-app": { repo: "local/my-app", branch: "main", check: ["npm", "test"], folder: FOLDER } });
    await p.click("main [data-do=ask]");
    await p.until(`document.activeElement.id === "asktext"`);
    assert.equal(await p.evaluate(`document.querySelector("[data-in=askProject]").value`), "my-app", "and the first thing can be asked for");
    assert.deepEqual(p.faults, []);
  });

  await it("Cancel in the window for choosing changes nothing, and a second click on it says where it is", async () => {
    const p = await begin();
    chooser.does({});
    await p.click("[data-do=connectFolder]");
    await p.click("[data-do=connectFolder]");
    await p.sees("open already. It may stand behind this one.");
    chooser.does({ cancel: true });
    await wait(300);
    assert.match(await p.says(), /Choose the folder of your project/);
    assert.deepEqual([p.looked(), chooser.calls().length, p.faults.filter((f) => !/status of 409/.test(f))], [[], 1, []]);
  });

  await it("where that window does not open, the person writes the path", async () => {
    const p = await begin();
    chooser.does({ fails: "no window server" });
    await p.click("[data-do=connectFolder]");
    await p.sees("did not open (no window server). Write the path of the folder instead.");
    await p.write("ann/shop");
    await p.key("Enter");
    await p.sees("Write the whole path of the folder. It begins with / or with ~/.");
    assert.doesNotMatch(await p.says(), /owner\/name/, "a repository is no project of this home");
    assert.deepEqual(p.looked(), []);
    await p.rewrite("~/My App");
    await p.key("Enter");
    await p.sees("SIA tests each change with one command of yours");
    assert.doesNotMatch(await p.says(), /Write the whole path/);
    assert.deepEqual([p.looked(), /My App ~\/My App/.test((await p.says()).replace(/\s+/g, " "))], [[`${homedir()}/My App --json --dry-run`], true]);
  });

  await it("a page that is loaded again while the window for choosing is open: the next click opens another one, and the first is gone", async () => {
    const p = await begin(), runs = (pid) => { try { return process.kill(pid, 0); } catch { return false; } };
    chooser.does({});
    await p.click("[data-do=connectFolder]");
    for (const end = Date.now() + 5000; !chooser.calls().length; await wait(20)) assert.ok(Date.now() < end);
    await p.evaluate("location.reload()");
    await p.click(".invite [data-do=connect]");
    await p.click("[data-do=connectFolder]");
    for (const end = Date.now() + 5000; chooser.calls().length < 2; await wait(20)) assert.ok(Date.now() < end);
    assert.deepEqual(chooser.calls().map((c) => runs(c.pid)), [false, true]);
    chooser.does({ path: FOLDER });
    await p.sees("SIA tests each change with one command of yours");
  });

  await it("a command that SIA refuses stands in its field again, with the reason above it", async () => {
    const p = await begin();
    await p.choose();
    await p.write("npm ci; npm test");
    await p.key("Enter");
    await p.sees("With ;, a test that fails would not count. Join the steps with &&");
    assert.equal(await p.field(), "npm ci; npm test");
    assert.ok(await p.evaluate(`!!(document.querySelector("dialog [role=alert]").compareDocumentPosition(document.querySelector("#connectfield")) & Node.DOCUMENT_POSITION_FOLLOWING)`));
    await p.rewrite("npm ci && npm test");
    await p.key("Enter");
    await p.sees("tests each change with npm ci && npm test");
    assert.equal(p.looked().at(-1), `${FOLDER} --check=npm ci && npm test --json --dry-run`);
  });

  await it("a typing mistake that is seen in the plan is put right from there, and what else was given stays", async () => {
    const p = await begin({ config: { github: { kind: "local" }, projects: { "my-app": { repo: "me/my-app", check: ["make"] } } } });
    await p.choose();
    await p.write("app-2");
    await p.key("Enter");
    await p.write("npm tset");
    await p.key("Enter");
    await p.sees("tests each change with npm tset");
    await p.click("text=Change the Command");
    assert.equal(await p.field(), "npm tset");
    await p.rewrite("npm test");
    await p.key("Enter");
    await p.sees("tests each change with npm test");
    await p.click("text=Change the Name");
    assert.equal(await p.field(), "app-2");
    await p.rewrite("app-3");
    await p.key("Enter");
    await p.sees("What SIA Will Do");
    assert.equal(p.looked().at(-1), `${FOLDER} --name=app-3 --check=npm test --json --dry-run`);
  });

  await it("a folder without a commit: the reason, the line that makes one, and a button that looks again", async () => {
    const p = await begin({ sia: { onboard: { empty: true } } });
    await p.choose();
    await p.sees("has no commit yet");
    assert.equal(await p.evaluate(`document.querySelector("dialog .typed code").innerText`), `cd '${FOLDER}' && git init && git add -A && git commit --allow-empty -m 'First commit'`);
    assert.equal(await p.evaluate(`document.querySelector("dialog [data-do=copy]").dataset.copy`), `cd '${FOLDER}' && git init && git add -A && git commit --allow-empty -m 'First commit'`);
    p.does({});
    await p.click("text=Look Again");
    await p.sees("SIA tests each change with one command of yours");
  });

  await it("a note of SIA's keeps its lines, and each command in it is read and copied as one", async () => {
    const p = await begin({ sia: { onboard: { behind: true } } });
    await p.plan();
    const commands = await p.evaluate(`[...document.querySelectorAll(".will .typed")].map((e) => [e.querySelector("code").innerText, e.querySelector("[data-do=copy]").dataset.copy])`);
    assert.deepEqual(commands.map(([shown, copied]) => [shown.split(" ").includes("pull"), shown.includes("\n"), shown === copied]), [[true, false, true], [false, false, true]]);
    p.does({ onboard: { why: "It cannot be done:\none\ntwo" } });
    await p.click("[data-do=connectNow]");
    await p.sees("It cannot be done:");
    assert.match(await p.evaluate(`document.querySelector("dialog [role=alert]").innerText`), /done:\none\ntwo/);
  });

  await it("an answer for a project that the person left is dropped", async () => {
    const p = await begin({ sia: { delayMs: { project: 1200 } } });
    await p.choose("/p/first");
    await p.sees("SIA looks at your project…");
    await p.click("[data-do=connectOther]");
    await p.sees("Choose the folder of your project");
    await wait(1800);
    assert.doesNotMatch(await p.says(), /first|check command/);
    p.does({ onboard: { why: "/p/second has no commit yet" } });
    await p.choose("/p/second");
    await p.sees("/p/second has no commit yet");
    assert.deepEqual(p.looked().map((a) => a.split(" ")[0]), ["/p/first", "/p/second"]);
  });

  await it("Connect takes no click that nobody could have meant, and none that a script made", async () => {
    const p = await begin();
    await p.choose();
    await p.write("make");
    await p.holdClock();
    await p.key("Enter");
    await p.sees("What SIA Will Do");
    const hand = await p.evaluate(`(() => { const r = document.querySelector("[data-do=connectNow]").getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
    const press = async () => { for (const type of ["mousePressed", "mouseReleased"]) await p.send("Input.dispatchMouseEvent", { type, ...hand, button: "left", clickCount: 1 }); };
    await press();
    await p.goOn(600);
    await p.evaluate(`document.querySelector("[data-do=connectNow]").click()`);
    await wait(300);
    assert.deepEqual([p.looked().length, p.projects()], [2, {}]);
    await press();
    await p.sees("my-app is connected");
  });

  await it("when SIA would do something else by the click, the page shows that, and connects at the next one", async () => {
    const p = await begin();
    await p.choose();
    await p.write("make");
    await p.key("Enter");
    await p.sees("What SIA Will Do");
    p.does({ onboard: { head: "777777777777" } });
    await p.click("[data-do=connectNow]");
    await p.sees("Nothing was changed; read it again.");
    await p.sees("777777777777");
    assert.deepEqual(p.projects(), {});
    await p.click("[data-do=connectNow]");
    await p.click("text=Open my-app");
    await at(p, "#/p/my-app");
  });

  await it("a failure is said in SIA's words, keeps what was given, and can be tried again", async () => {
    const p = await begin();
    await p.choose();
    await p.write("make");
    await p.key("Enter");
    await p.sees("What SIA Will Do");
    p.does({ onboard: { breaks: "The copy could not be made: no space is left" } });
    await p.click("[data-do=connectNow]");
    await p.sees("The copy could not be made: no space is left");
    p.does({});
    await p.click("text=Try Again");
    await p.sees("What SIA Will Do");
    assert.equal(p.looked().at(-1), `${FOLDER} --check=make --json --dry-run`);
  });

  await it("another name, when SIA has a project of this one; and then the project's own page is of that name", async () => {
    const p = await begin({ config: { github: { kind: "local" }, projects: { "my-app": { repo: "me/my-app", check: ["make"] } } } });
    await p.choose();
    await p.sees("already registered for me/my-app");
    await p.write("My App");
    await p.key("Enter");
    await p.sees("small letters, digits and hyphens");
    await p.evaluate(`document.activeElement.select()`);
    await p.write("app-2");
    await p.key("Enter");
    await p.write("make");
    await p.key("Enter");
    await p.click("[data-do=connectNow]");
    await p.click("text=Open app-2");
    await at(p, "#/p/app-2");
    assert.equal(p.looked().at(-1), `${FOLDER} --name=app-2 --check=make --json`);
    assert.deepEqual(Object.keys(p.projects()), ["my-app", "app-2"]);
  });

  await it("where SIA cannot tell whether it is the same project, the person says it: the same one, or another with a name of its own", async () => {
    const p = await begin({ sia: { onboard: { parted: true } } }), upTo = async () => { await p.choose(); await p.write("make"); await p.key("Enter"); await p.sees("history parted from this folder's"); };
    await upTo();
    await p.click("[data-do=connectSame]");
    await p.sees("What SIA Will Do");
    assert.equal(p.looked().at(-1), `${FOLDER} --check=make --same --json --dry-run`);
    await p.click("[data-do=connectOther]");
    await upTo();
    await p.click("[data-do=connectAnother]");
    await p.write("app-2");
    await p.key("Enter");
    await p.sees("What SIA Will Do");
    assert.equal(p.looked().at(-1), `${FOLDER} --name=app-2 --check=make --json --dry-run`);
  });

  await it("on GitHub the person finds their repository by a part of its name, and one that everyone can read needs a word that only a terminal takes", async () => {
    const p = await begin({ config: ON_GITHUB, gh: REPOS, sia: { onboard: { public: true } } });
    await p.sees("ann/calendar");
    assert.deepEqual(await p.evaluate(`[...document.querySelectorAll("[data-do=connectPick]")].map((e) => e.dataset.repo)`), ["ann/shop", "ann/calendar", "ann/site"]);
    await p.write("s");
    await p.key("Enter");
    await wait(200);
    assert.deepEqual(p.looked(), [], "two of them have an s in the name, and Return picks none");
    await p.type("hop");
    await p.gone("ann/site");
    await p.key("Enter");
    await p.write("npm test");
    await p.key("Enter");
    await p.sees("Everyone Can Read This Repository");
    assert.match(await p.evaluate(`document.querySelector("dialog .typed code").innerText`), /^\S+ --home \S+ project onboard ann\/shop '--check=npm test' --public$/);
    assert.equal(await p.evaluate(`document.querySelectorAll("dialog [data-do=connectNow], dialog [data-do=connectLook]").length`), 0);
    await p.click("[data-do=connectOther]");
    await p.click("[data-repo='ann/calendar']");
    await p.sees("SIA tests each change with one command of yours");
    await p.click("[data-do=connectOther]");
    await p.write("somebody/else");
    await p.click("[data-do=connectLook]");
    await p.sees("SIA tests each change with one command of yours");
    assert.deepEqual(p.looked().map((a) => a.split(" ")[0]), ["ann/shop", "ann/shop", "ann/calendar", "somebody/else"]);
    assert.deepEqual(p.projects(), {});
  });

  await it("a repository can be written as its address, and what reads as owner/name but is not whole is the one that is left", async () => {
    const p = await begin({ config: ON_GITHUB, gh: REPOS });
    await p.sees("ann/calendar");
    await p.write("https://github.com/ann/shop.git/");
    await p.gone("ann/calendar");
    assert.equal(await p.evaluate(`document.querySelectorAll("[data-do=connectPick]").length`), 1, "the list knows it");
    await p.click("[data-do=connectLook]");
    await p.sees("SIA tests each change with one command of yours");
    await p.click("[data-do=connectOther]");
    await p.write("ann/cal");
    await p.gone("ann/shop");
    await p.key("Enter");
    await p.sees("SIA tests each change with one command of yours");
    assert.deepEqual(p.looked().map((a) => a.split(" ")[0]), ["ann/shop", "ann/calendar"]);
  });

  await it("Return picks the only repository that is left, and none that nobody can have read yet", async () => {
    const p = await begin({ config: ON_GITHUB, gh: { ...REPOS, mineMs: 700 } });
    await p.write("shop");
    await p.sees("Reading your repositories…");
    await p.holdClock();
    await p.sees("Private. Changed");
    await p.key("Enter");
    await wait(200);
    assert.deepEqual(p.looked(), [], "the list came by itself just now");
    await p.goOn(600);
    await p.key("Enter");
    await p.sees("SIA tests each change with one command of yours");
    assert.deepEqual(p.looked(), ["ann/shop --json --dry-run"]);
  });

  await it("a SIA that is too old for it: the page says so and shows the command", async () => {
    const p = await begin({ sia: { oldOnboard: true } });
    await p.choose();
    await p.sees("too old to connect a project from this page");
    assert.match(await p.evaluate(`document.querySelector("dialog .typed code").innerText`), /sia --home \S+ start$/);
    p.does({});
    await p.key("Escape");
    await p.until(`!document.querySelector("dialog")`);
    await p.click(".invite [data-do=connect]");
    await p.sees("Choose the folder of your project");
  });

  await it("a project that SIA works on already: nothing to connect, and one button opens it", async () => {
    const p = await begin({ config: { github: { kind: "local" }, projects: { "my-app": { repo: "local/my-app", branch: "main", check: ["make"], folder: FOLDER } } } });
    await p.choose();
    await p.sees("There is nothing to connect");
    await p.click("[data-do=connectOpen]");
    await at(p, "#/p/my-app");
    await p.until(`!document.querySelector("dialog")`);
    assert.deepEqual(p.looked(), [`${FOLDER} --json --dry-run`]);
  });

  await it("who closes the sheet while SIA connects stays where they are, and hears of it", async () => {
    const p = await begin();
    await p.choose();
    await p.write("make");
    await p.key("Enter");
    await p.sees("What SIA Will Do");
    p.does({ delayMs: { project: 400 } });
    await p.click("[data-do=connectNow]");
    await p.sees("SIA connects my-app");
    assert.equal(await p.evaluate(`document.querySelectorAll("dialog button:not([data-do=shut], :disabled)").length`), 0, "nothing else can be begun over it");
    await p.key("Escape");
    await p.sees("my-app is connected");
    assert.deepEqual([await p.evaluate("location.hash"), await p.evaluate(`document.querySelectorAll("dialog").length`)], ["#/", 0]);
  });

  await it("who closed the sheet hears that it is not known, where SIA or the page's server did not answer, and not that it failed", async () => {
    const p = await begin({ waitMs: 2500 }), heard = () => p.evaluate(`document.querySelector("#notice").innerText.replace(/\\s+/g, " ")`);
    const go = async () => { await p.click("[data-do=connectNow]"); await p.sees("SIA connects my-app"); await p.key("Escape"); await p.until(`!document.querySelector("dialog")`); };
    await p.plan();
    p.does({ onboard: { takes: 6000 } });
    await go();
    await p.sees("Whether my-app is connected is not known");
    assert.doesNotMatch(await heard(), /is not connected/);
    await p.click(".invite [data-do=connect]");
    await go();
    await p.stop();
    await p.until(`/server does not answer/.test(document.querySelector("#notice").innerText)`);
    assert.match(await heard(), /^Whether my-app is connected is not known/);
  });

  await it("when another page connected the project first, only that stands there", async () => {
    const p = await begin(), config = join(p.home, "kernel/config.json"), other = () => writeFileSync(config, JSON.stringify({ github: { kind: "local" }, projects: { "my-app": { repo: "local/my-app", branch: "main", check: ["make"], folder: FOLDER } } }));
    await p.plan();
    other();
    await p.click("[data-do=connectNow]");
    await p.sees("SIA works on this project already");
    assert.doesNotMatch(await p.says(), /Nothing was changed|not what this page showed/);
    assert.deepEqual(p.looked().filter((a) => !a.includes("--dry-run")), []);
  });

  await it("who closes the sheet while they choose a folder gets it back with the folder", async () => {
    const p = await begin();
    chooser.does({});
    await p.click("[data-do=connectFolder]");
    await wait(300);
    await p.key("Escape");
    await p.until(`!document.querySelector("dialog")`);
    chooser.does({ path: FOLDER });
    await p.sees("SIA tests each change with one command of yours");
    assert.equal(await p.evaluate(`document.querySelectorAll("dialog[open][data-key=connect]").length`), 1);
  });

  await it("on a phone nothing in it is cut or too wide, and each thing to press has room for a finger", async () => {
    const PATH = `/Users/ann/${"a-long-name-without-an-end-".repeat(8)}`;
    const p = await begin({ size: [390, 844] }), small = () => p.evaluate(`[...document.querySelectorAll("dialog :is(button, input, summary)")].filter((e) => e.getBoundingClientRect().height < 44).map((e) => e.outerHTML.slice(0, 120))`);
    const wide = () => p.evaluate(`[...document.querySelectorAll("dialog *")].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 1 && !e.closest("svg") && (r.right > 391 || (getComputedStyle(e).overflowX === "hidden" && e.scrollWidth > e.clientWidth + 1)); }).map((e) => e.outerHTML.slice(0, 120))`);
    const fits = async (where) => assert.deepEqual([await small(), await wide()], [[], []], where);
    await fits("choose");
    await p.choose(PATH);
    await p.sees("SIA tests each change with one command of yours");
    await fits("check");
    await p.write("x".repeat(300));
    await p.key("Enter");
    await p.sees("What SIA Will Do");
    for (const fold of ["What Is So Already", "How to Take It Back"]) await p.click(`text=${fold}`);
    await fits("plan");
    p.does({ tries: { ["x".repeat(300)]: { passed: false, says: `Its last lines:\n    ${"y".repeat(300)}` } } });
    await p.click("[data-do=connectNow]");
    await p.sees("did not pass");
    await fits("tries");
  });

  await it("once a project is connected SIA tries its tests: nobody has to wait for it, and what came of it is said once", async () => {
    const p = await begin({ sia: { tries: { "npm test": { passed: true, takes: 6000 } } } });
    await p.plan("npm test");
    await p.click("[data-do=connectNow]");
    await p.sees("my-app is connected. SIA now tries npm test once on its copy. This uses none of your plan. You do not have to wait for it.");
    await p.click("text=Open my-app");
    await at(p, "#/p/my-app");
    assert.doesNotMatch(await p.says(), /The tests of my-app/, "it goes on");
    await p.sees("The tests of my-app pass");
    assert.deepEqual([p.tried(), await p.evaluate(`document.querySelectorAll("[data-do=connectChange]").length`), p.faults], [["project try my-app --json"], 0, []]);
  });

  await it("tests that did not pass: what SIA says, the command to change, its plan, Change It, and one more try", async () => {
    const p = await begin({ sia: { tries: { "npm tset": { passed: false, says: "It did not pass: exit code 1. Its last lines:\n    Unknown command: tset" }, "npm test": { passed: true, takes: 3000 } } } });
    await p.plan("npm tset");
    await p.click("[data-do=connectNow]");
    await p.sees("my-app is connected, but its tests did not pass.");
    assert.match(await p.evaluate(`document.querySelector("dialog [role=alert]").innerText`), /Its last lines:\n\s*Unknown command: tset/);
    assert.equal(await p.field(), "npm tset");
    assert.equal(await p.evaluate(`document.querySelector("dialog [data-do=connectLook]").disabled`), true, "the same command is no change");
    await p.rewrite("npm test");
    await p.key("Enter");
    await p.sees("What SIA Will Do");
    assert.deepEqual(p.projects()["my-app"].check, ["npm", "tset"], "nothing changes before the click");
    await p.click("text=Change It");
    await p.sees("my-app is connected. SIA now tries npm test once");
    await p.sees("my-app is connected, and its tests pass.");
    assert.deepEqual([p.looked().at(-1), p.tried().length, p.projects()["my-app"].check], [`${FOLDER} --check=npm test --json`, 2, ["npm", "test"]]);
    await p.click("text=Open my-app");
    await p.sees("What do you want from my-app?");
    assert.doesNotMatch(await p.says(), /Change the Command/);
  });

  await it("who left before the tests were through hears that they did not pass, and changes the command from the project's page", async () => {
    const p = await begin({ sia: { tries: { make: { passed: false, says: "No rule to make a target.", takes: 6000 } } } });
    await p.plan();
    await p.click("[data-do=connectNow]");
    await p.click("text=Open my-app");
    await p.sees("The tests of my-app did not pass");
    await p.sees("They did not pass when SIA tried them");
    await p.click("text=Change the Command…");
    await p.sees("No rule to make a target.");
    await p.rewrite("make all");
    await p.shut();
    await p.click("text=Change the Command…");
    assert.equal(await p.field(), "make all", "closing the sheet loses nothing");
    await p.shut();
    await p.evaluate("window.old = true; location.reload()");
    await p.until(`!window.old && document.querySelector("h1")?.innerText === "my-app"`);
    assert.doesNotMatch(await p.says(), /did not pass|Change the Command/, "nothing of it is kept");
  });

  await it("where nobody knows whether the tests pass, the page says that and why, and an older SIA is not asked", async () => {
    const p = await begin({ sia: { tries: { make: { passed: null, says: "The program that keeps the tests apart did not start." } } } });
    await p.plan();
    await p.click("[data-do=connectNow]");
    await p.sees("my-app is connected. Not known yet whether its tests pass. The program that keeps the tests apart did not start.");
    assert.equal(await p.evaluate(`document.querySelectorAll("dialog input").length`), 0);
    const old = await begin({ sia: { oldTry: true } });
    await old.plan();
    await old.click("[data-do=connectNow]");
    await at(old, "#/p/my-app");
    await old.until(`!document.querySelector("dialog")`);
    assert.deepEqual([await old.notice(), old.tried()], ["my-app is connected", []]);
    assert.doesNotMatch(await old.says(), /tests/);
  });

  await it("closing the sheet loses nothing", async () => {
    const p = await begin();
    await p.choose();
    await p.write("make");
    await p.key("Escape");
    await p.until(`!document.querySelector("dialog")`);
    await p.click("text=Connect a Project…");
    await p.sees("SIA tests each change with one command of yours");
    assert.equal(await p.evaluate(`document.querySelector("#connectfield").value`), "make");
  });
});
