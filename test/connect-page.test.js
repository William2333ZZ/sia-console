// A person connects a project on the page, in a real browser. `sia`, `gh` and the window for choosing a folder are stand-ins.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { CHROME } from "./chrome.js";
import { chooser, tempDir } from "./start.js";
import { at, browser, line, open as page, run } from "./window.js";

const FOLDER = "/Users/ann/My App", ON_GITHUB = { github: { kind: "gh", repo: "ann/orders" } };
const REPOS = { mine: [["ann/calendar", false, 3], ["ann/shop", true, 1], ["ann/site", false, 90]].map(([nameWithOwner, isPrivate, days]) => ({ nameWithOwner, isPrivate, pushedAt: new Date(Date.now() - days * 864e5).toISOString() })), repos: { "ann/orders": {} } };
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
async function open(more) {
  const p = await page(more);
  return Object.assign(p, {
    does: (script) => p.script({ items: [], ...script }),
    /** Loaded again. Nothing of the old page is left then. */
    again: async () => { await p.evaluate("window.old = true; location.reload()"); await p.until(`!window.old && document.querySelector("h1") && !document.querySelector(".intro[role=status]")`); },
  });
}

/** The page with the sheet open: from the empty page, or from the SIA menu where there is a project already. `sia` is what the stand-in for SIA does. */
async function begin({ sia = {}, ...more } = {}) {
  chooser.fresh();
  const p = await open({ issues: [], runs: [], sia: { items: [], ...sia }, ...more });
  if (more.config?.projects) await p.click("[data-do=app]");
  await p.click(more.config?.projects ? "[role=menuitem][data-do=connect]" : ".invite [data-do=connect]");
  await p.until(`document.querySelector("dialog[data-key=connect]")`);
  return Object.assign(p, {
    projects: () => JSON.parse(readFileSync(join(p.home, "kernel/config.json"), "utf8")).projects ?? {},
    looked: () => p.asked("project").filter((a) => a.startsWith("project onboard ")).map((a) => a.replace(/^project onboard (https:\/\/github\.com\/)?/, "")),
    tried: () => p.asked("project").filter((a) => /^project try .*--json$/.test(a)),
    notice: () => p.evaluate(`(document.querySelector("#notice")?.innerText ?? "").replace(/\\s+/g, " ").trim()`),
    /** The sheet is gone, and the page under it stands. */
    shut: async () => { await p.key("Escape"); await p.until(`!document.querySelector("dialog")`); },
    field: () => p.evaluate(`document.querySelector("#connectfield").value`),
    /** What stands in the sheet in place of what stood in its field. */
    rewrite: async (text) => { await p.until(`document.activeElement.id === "connectfield"`); await p.evaluate(`document.activeElement.select()`); await p.goOn(600); await p.type(text); },
    /** Up to the plan of a folder with this command. */
    plan: async (check = "make") => { await p.choose(); await p.command(check); await p.key("Enter"); await p.sees("What SIA Will Do"); },
    focus: () => p.evaluate(`document.activeElement.id || document.activeElement.innerText`),
    onGitHub: () => p.click("[data-do=connectFrom][data-from=github]"),
    /** With Tab alone to the button that does this, and Return on it. */
    press: async (act) => {
      for (let n = 0; (await p.evaluate(`document.activeElement.dataset.do`)) !== act; n++) { assert.ok(n < 20, `Tab does not reach ${act}`); await p.key("Tab"); }
      await p.goOn(600);
      await p.key("Enter");
    },
    choose: async (path = FOLDER) => { chooser.does({ path }); await p.click("[data-do=connectFolder]"); },
    /** The answer that the project has tests, and the command that runs them. */
    command: async (text) => { await p.click("[data-do=connectHasTests]"); await p.write(text); },
    write: async (text) => { await p.until(`document.activeElement.id === "connectfield"`); await p.goOn(600); await p.type(text); },
  });
}

test("connecting a project in a browser", { skip: !CHROME && "there is no Chrome here", timeout: 600_000 }, async (t) => {
  const it = (name, f) => t.test(name, f);

  await it("a folder, the question about tests, the plan, Connect, and the first thing to ask for on the project's own page", async () => {
    const p = await begin();
    await p.choose();
    await p.sees("Does your project have tests?");
    await p.command("npm test");
    await p.key("Enter");
    await p.sees("What SIA Will Do");
    await p.sees(`SIA makes its own copy of the project: branch main, from the last commit of ${FOLDER}`);
    assert.deepEqual(p.projects(), {}, "nothing changes before the click");
    await p.evaluate(`{ window.titles = new Set(); new MutationObserver(() => titles.add(document.querySelector("h1")?.innerText)).observe(document.body, { childList: true, subtree: true, characterData: true }); }`);
    await p.click("[data-do=connectNow]");
    await p.sees("my-app is connected, and its tests pass."); // until then the button below it moves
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
    assert.match(await p.says(), /Where is your project\?/);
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
    assert.doesNotMatch(await p.says(), /owner\/name/, "the person said that it is a folder");
    assert.deepEqual(p.looked(), []);
    await p.rewrite("~/My App");
    await p.key("Enter");
    await p.sees("Does your project have tests?");
    assert.doesNotMatch(await p.says(), /Write the whole path/);
    assert.deepEqual([p.looked(), /My App ~\/My App/.test((await p.says()).replace(/\s+/g, " "))], [[`${p.root}/My App --json --dry-run`], true]);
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
    await p.sees("Does your project have tests?");
  });

  await it("a command that SIA refuses stands in its field again, with the reason above it", async () => {
    const p = await begin();
    await p.choose();
    await p.command("npm ci; npm test");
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
    await p.command("npm tset");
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
    await p.sees("Does your project have tests?");
  });

  const HOLDS = { files: 34, bytes: 1_234_567, out: [{ path: ".env", why: "secret" }, { path: "node_modules/", why: "made" }], more: 0 };
  for (const [how, config, byKey] of [["where SIA's own issues are here, by clicks", {}], ["where they are on GitHub, by clicks, beside another project", { ...ON_GITHUB, projects: { site: { repo: "ann/site", branch: "main", check: ["make"] } } }], ["where they are on GitHub, with the keyboard alone", ON_GITHUB, true]]) {
    await it(`a folder that has no first version, no tests and an .env becomes a project with a first issue at work, ${how}`, async () => {
      const p = await begin({ config, gh: REPOS, sia: { onboard: { holds: HOLDS, found: null } } }), does = (act) => (byKey ? p.press(act) : p.click(`dialog [data-do=${act}]`)), told = () => p.evaluate(`document.querySelector("dialog [role=status]").innerText`);
      const mine = () => p.projects()["my-app"];
      chooser.does({ path: FOLDER });
      await does("connectFolder");
      await p.sees("What Stays Out .env may hold a password or a key node_modules/ is made anew by a tool");
      assert.match(await told(), /Nothing was changed yet/);
      await p.sees("From then on it saves a version again each time before it uses the folder, so that it always works on what is there now.");
      assert.deepEqual([p.asked("project").filter((a) => !a.endsWith("--help")), mine()], [[`project onboard ${FOLDER} --json --dry-run`], undefined], "nothing is saved before the click");
      await does("connectCommit");
      await p.sees("Does your project have tests? Tests are small programs");
      assert.doesNotMatch(await p.says(), /sandbox|\bgit\b|packages|npm ci/, "who has none reads nothing about a command");
      assert.match(await told(), /Does your project have tests/);
      assert.deepEqual(p.asked("project").filter((a) => a.includes("first-commit")), [`project first-commit ${FOLDER} --json`]);
      await does("connectNoTests");
      await p.sees("as the project has no tests yet");
      await p.sees("SIA saves a version of your folder, as a commit there, each time before it uses what is in it");
      assert.doesNotMatch(await p.says(), /Then it runs/);
      assert.equal(mine(), undefined);
      await does("connectNow");
      await p.sees("my-app is connected. It has no tests yet. Only Review looks at each change before it goes in.");
      assert.match(await told(), /^my-app is connected/);
      await does("connectAsk");
      await p.until(`document.activeElement.id === "asktext"`);
      assert.equal(await p.evaluate(`document.querySelector("[data-in=askProject]").value`), "my-app");
      await p.type("Show the weather on the first page");
      await does("askSend");
      await at(p, "#/p/my-app");
      const issue = config.github ? "my-app#1" : "#7";
      await p.ran(`approve ${issue.replace(/^#/, "")}`);
      await p.sees("Show the weather on the first page");
      await p.sees("This project has no tests yet");
      p.tell.runs([run(1, 1, "running", { order: issue, title: "Show the weather on the first page", ended: null })], true);
      await p.sees("In Work");
      const own = JSON.parse(readFileSync(join(p.records, config.github ? "projects/my-app/local-queue.json" : "local-queue.json"), "utf8"));
      assert.deepEqual(Object.values(own.issues).map((i) => i.title), ["Show the weather on the first page"]);
      assert.deepEqual([mine().check, mine().saves, p.tried(), await p.evaluate(`/tests? pass/.test(document.body.innerText)`), p.faults], [["true"], true, [], false, []]);
      if (config.github) assert.doesNotMatch(readFileSync(join(p.bin, "gh-calls.jsonl"), "utf8"), /my-app|weather|My App/, "nothing about it goes to GitHub");
    });
  }

  await it("what goes into the first version is what the page showed: a file that came since then is shown first, and the person can take out more and look again", async () => {
    const p = await begin({ sia: { onboard: { holds: HOLDS } } }), saved = () => p.asked("project").filter((a) => a.startsWith("project first-commit"));
    await p.choose();
    await p.sees("34 files, 1.2 MB.");
    p.does({ onboard: { holds: { ...HOLDS, files: 35 } } });
    await p.click("[data-do=connectCommit]");
    await p.sees("35 files, 1.2 MB.");
    await p.sees("What goes in is not what this page showed any more. Nothing was saved; read it again.");
    p.does({ onboard: { holds: { ...HOLDS, files: 33 } } });
    await p.click("text=Look Again");
    await p.sees("33 files, 1.2 MB.");
    assert.doesNotMatch(await p.says(), /not what this page showed/);
    assert.deepEqual(saved(), []);
    await p.click("[data-do=connectCommit]");
    await p.sees("Does your project have tests?");
    assert.equal(saved().length, 1);
  });

  await it("where no first version could be saved the page says why in SIA's words, and the button is there again; who does not know it is told that", async () => {
    const p = await begin({ waitMs: 2500, sia: { onboard: { holds: HOLDS, cannot: "Another program writes there now." } } });
    await p.choose();
    await p.click("text=Save First Version");
    await p.sees("Another program writes there now.");
    p.does({ onboard: { holds: HOLDS, saves: 6000 } });
    await p.click("text=Save First Version");
    await p.sees("SIA saves the first version of My App…");
    assert.match(await p.evaluate(`document.querySelector("dialog [role=status]").innerText`), /SIA saves the first version/);
    await p.sees("SIA did not answer in time. Whether the first version was saved is not known.");
    const told = () => p.evaluate(`document.querySelector("dialog [role=status]").innerText`);
    assert.doesNotMatch(await told(), /Nothing was changed/, "a screen reader does not hear the opposite");
    p.does({ onboard: { holds: HOLDS, found: { check: "npm ci && npm test", where: "package.json" } } });
    await p.click("text=Save First Version");
    await p.sees("SIA suggests this command, going by package.json.");
    assert.equal(await p.field(), "npm ci && npm test");
    await p.click("[data-do=connectLook]");
    await p.sees("Then it runs npm ci && npm test once in its copy");
    assert.match(await told(), /Nothing was changed yet/);
    p.does({ onboard: { takes: 6000 } });
    await p.click("[data-do=connectNow]");
    await p.sees("SIA did not answer in time. Whether the project is connected is not known.");
    assert.doesNotMatch(await told(), /Nothing was changed/);
  });

  for (const [where, config] of [["on GitHub", ON_GITHUB], ["on this computer", {}]]) await it(`where SIA's own issues are ${where} both ways lead back to the question, and a computer without a window for choosing has a field`, async () => {
    const p = await begin({ config, gh: REPOS });
    await p.onGitHub();
    await p.write("ann/ca");
    await p.gone("ann/shop");
    await p.click("text=Back");
    await p.sees("Where is your project?");
    chooser.does({ fails: "no window server" });
    await p.click("[data-do=connectFolder]");
    await p.sees("Write the path of the folder instead.");
    await p.write("/Users/ann/other");
    await p.key("Enter");
    await p.sees("Does your project have tests?");
    await p.click("[data-do=connectOther]");
    await p.until(`document.activeElement.id === "connectfield"`);
    await p.click("text=Back");
    assert.deepEqual([await p.evaluate(`document.querySelectorAll("dialog .choice").length`), p.looked()], [2, ["/Users/ann/other --json --dry-run"]]);
  });

  await it("Back is there for a folder that SIA refuses too, and what was written for each way is there again", async () => {
    const p = await begin({ config: ON_GITHUB, gh: REPOS, sia: { onboard: { why: "It has a part that is another project" } } });
    const back = async () => { await p.click("text=Back"); await p.sees("Where is your project?"); }, folder = (does) => p.click(`[data-do=${does}][data-from=folder]`), stands = async (text) => { await p.until(`document.activeElement.id === "connectfield"`); assert.equal(await p.field(), text); };
    await p.choose();
    await p.sees("It has a part that is another project");
    await back();
    await p.onGitHub();
    await p.sees("ann/calendar");
    await p.write("ann/ca");
    await back();
    chooser.does({ fails: "no window server" });
    await folder("connectFolder");
    await p.write("/Users/ann/other");
    await back();
    await p.onGitHub();
    await stands("ann/ca");
    await p.gone("ann/shop");
    await back();
    await folder("connectFrom");
    await stands("/Users/ann/other");
    await back();
    await p.shut();
    await p.click("[data-do=app]");
    await p.click("[role=menuitem][data-do=connect]");
    await p.sees("Where is your project?");
    await folder("connectFrom");
    await stands("/Users/ann/other");
    assert.deepEqual(p.looked(), [`${FOLDER} --json --dry-run`], "and nothing was asked for that the person did not send");
    assert.equal(readFileSync(join(p.bin, "gh-calls.jsonl"), "utf8").split("\n").filter((l) => l.includes('"repo","list"')).length, 2, "GitHub is asked each time the person says that it is there, and for a folder never");
  });

  await it("what a person writes as the path of a folder is never looked for on GitHub, also for a project that SIA works on", async () => {
    const p = await begin({ config: { ...ON_GITHUB, projects: { "my-app": { repo: "local/my-app", branch: "main", check: ["make"], queue: "own", folder: `${tempDir("moved-")}-before` } } }, gh: REPOS, hash: "#/p/my-app" });
    const writes = async (path) => { await p.rewrite(path); await p.key("Enter"); await p.sees("Write the whole path of the folder. It begins with / or with ~/."); assert.equal(await p.field(), path); };
    chooser.does({ fails: "no window server" });
    await p.click("[data-do=connectFolder]");
    await writes("code/staged");
    assert.doesNotMatch(await p.says(), /owner\/name/, "here it cannot be a repository");
    await p.shut();
    await p.click("main [data-do=connectFolder]");
    await p.sees("The path of its folder");
    await writes("code/planted");
    assert.deepEqual(p.looked(), [], "SIA is asked for neither");
  });

  await it("a project without tests gets a command from its page once it has some, and SIA tries that", async () => {
    const p = await begin({ config: { github: { kind: "local" }, projects: { "my-app": { repo: "local/my-app", branch: "main", check: ["true"], folder: FOLDER } } }, hash: "#/p/my-app" });
    await p.shut();
    await p.click("text=Give It a Command…");
    await p.until(`document.activeElement.id === "connectfield"`);
    assert.equal(await p.field(), "");
    await p.write("make");
    await p.key("Enter");
    await p.sees("What SIA Will Do");
    await p.click("text=Change It");
    await p.sees("The tests of my-app pass.");
    await p.click("dialog [data-do=connectChange]");
    await p.click("dialog [data-do=connectNoTests]");
    await p.sees("as the project has no tests yet");
    await p.click("text=Change It");
    await p.sees("my-app has no tests yet. Only Review looks at each change before it goes in.");
    assert.deepEqual([p.tried().length, p.projects()["my-app"].check], [1, ["true"]]);
    await p.click("text=Done");
    await p.sees("This project has no tests yet");
    const moved = tempDir("moved-");
    p.does({ onboard: { moved: true } });
    writeFileSync(join(p.home, "kernel/config.json"), JSON.stringify({ github: { kind: "local" }, projects: { "my-app": { repo: "local/my-app", branch: "main", check: ["true"], folder: `${moved}-before` } } }));
    chooser.does({ path: moved });
    await p.click("main [data-do=connectFolder]");
    await p.sees("SIA works from this folder now, and brings its work there. my-app has no tests yet.");
    assert.deepEqual([p.tried().length, p.projects()["my-app"].folder], [1, moved], "with another folder it is still one, and nothing asks for more");
  });

  await it("the command that SIA found is not lost with It Has No Tests Yet, and later on SIA looks for one again", async () => {
    const found = (check) => ({ onboard: { found: check && { check, where: "package.json" } } }), p = await begin({ sia: found("npm test") });
    await p.choose();
    await p.click("[data-do=connectNoTests]");
    await p.sees("as the project has no tests yet");
    await p.click("text=Give It a Command");
    assert.equal(await p.field(), "npm test");
    await p.rewrite("make mine");
    await p.click("[data-do=connectNoTests]");
    await p.sees("as the project has no tests yet");
    await p.click("text=Give It a Command");
    assert.equal(await p.field(), "make mine", "what the person wrote is there again");
    await p.click("[data-do=connectNoTests]");
    await p.sees("as the project has no tests yet");
    await p.click("[data-do=connectNow]");
    await p.sees("my-app is connected. It has no tests yet.");
    p.does(found("npm run check"));
    await p.click("dialog [data-do=connectChange]");
    await p.until(`document.activeElement.id === "connectfield"`);
    assert.equal(await p.field(), "npm run check", "in the sheet");
    await p.shut();
    await p.evaluate(`location.hash = "#/p/my-app"`);
    await p.click("main [data-do=connectChange]");
    assert.equal(await p.field(), "npm run check", "what it asks stays while the sheet is closed");
    await p.again();
    p.does(found(null));
    await p.click("main [data-do=connectChange]");
    await p.until(`document.activeElement.id === "connectfield"`);
    assert.equal(await p.field(), "", "it sees no tests now");
    await p.again();
    p.does(found("make test"));
    await p.click("main [data-do=connectChange]");
    await p.until(`document.activeElement.id === "connectfield"`);
    assert.equal(await p.field(), "make test", "on the page of the project");
    await p.click("[data-do=connectLook]");
    await p.sees("tests each change with make test");
    assert.deepEqual(p.faults, []);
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
    await p.sees("Where is your project?");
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
    await p.command("make");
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
    await p.command("make");
    await p.key("Enter");
    await p.sees("What SIA Will Do");
    p.does({ onboard: { head: "777777777777" } });
    await p.click("[data-do=connectNow]");
    await p.sees("Nothing was changed; read it again.");
    await p.sees("777777777777");
    assert.deepEqual(p.projects(), {});
    await p.click("[data-do=connectNow]");
    await p.sees("my-app is connected, and its tests pass."); // until then the button below it moves
    await p.click("text=Open my-app");
    await at(p, "#/p/my-app");
  });

  await it("a failure is said in SIA's words, keeps what was given, and can be tried again", async () => {
    const p = await begin();
    await p.choose();
    await p.command("make");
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
    await p.command("make");
    await p.key("Enter");
    await p.click("[data-do=connectNow]");
    await p.sees("app-2 is connected, and its tests pass."); // until then the button below it moves
    await p.click("text=Open app-2");
    await at(p, "#/p/app-2");
    assert.equal(p.looked().at(-1), `${FOLDER} --name=app-2 --check=make --json`);
    assert.deepEqual(Object.keys(p.projects()), ["my-app", "app-2"]);
  });

  await it("the project that has the name is one click away, and there it can be taken off SIA", async () => {
    const p = await begin({ config: { github: { kind: "local" }, projects: { "my-app": { repo: "me/my-app", check: ["make"] } } } });
    await p.choose();
    await p.sees("already registered for me/my-app");
    await p.click("text=Open my-app");
    await at(p, "#/p/my-app");
    await p.sees("Take It Off SIA…");
    assert.equal(await p.evaluate(`document.querySelectorAll("dialog").length`), 0);
  });

  await it("where SIA cannot tell whether it is the same project, the person says it: the same one, or another with a name of its own", async () => {
    const p = await begin({ sia: { onboard: { parted: true } } }), upTo = async () => { await p.choose(); await p.command("make"); await p.key("Enter"); await p.sees("history parted from this folder's"); };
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
    await p.onGitHub();
    await p.sees("ann/calendar");
    assert.deepEqual(await p.evaluate(`[...document.querySelectorAll("[data-do=connectPick]")].map((e) => e.dataset.repo)`), ["ann/shop", "ann/calendar", "ann/site"]);
    await p.write("s");
    await p.key("Enter");
    await wait(200);
    assert.deepEqual(p.looked(), [], "two of them have an s in the name, and Return picks none");
    await p.type("hop");
    await p.gone("ann/site");
    await p.key("Enter");
    await p.command("npm test");
    await p.key("Enter");
    await p.sees("Everyone Can Read This Repository");
    assert.match(await p.evaluate(`document.querySelector("dialog .typed code").innerText`), /^\S+ --home \S+ project onboard https:\/\/github\.com\/ann\/shop '--check=npm test' --public$/);
    assert.equal(await p.evaluate(`document.querySelectorAll("dialog [data-do=connectNow]").length`), 0);
    await p.click("[data-do=connectOther]");
    await p.click("[data-repo='ann/calendar']");
    await p.sees("Does your project have tests?");
    await p.click("[data-do=connectOther]");
    await p.write("somebody/else");
    await p.click("[data-do=connectLook]");
    await p.sees("Does your project have tests?");
    assert.deepEqual(p.looked().map((a) => a.split(" ")[0]), ["ann/shop", "ann/shop", "ann/calendar", "somebody/else"]);
    assert.deepEqual(p.projects(), {});
  });

  await it("a repository can be written as its address, and what reads as owner/name but is not whole is the one that is left", async () => {
    const p = await begin({ config: ON_GITHUB, gh: REPOS });
    await p.onGitHub();
    await p.sees("ann/calendar");
    await p.write("https://github.com/ann/shop.git/");
    await p.gone("ann/calendar");
    assert.equal(await p.evaluate(`document.querySelectorAll("[data-do=connectPick]").length`), 1, "the list knows it");
    await p.click("[data-do=connectLook]");
    await p.sees("Does your project have tests?");
    await p.click("[data-do=connectOther]");
    await p.write("ann/cal");
    await p.gone("ann/shop");
    await p.key("Enter");
    await p.sees("Does your project have tests?");
    assert.deepEqual(p.looked().map((a) => a.split(" ")[0]), ["ann/shop", "ann/calendar"]);
  });

  await it("Return picks the only repository that is left, and none that nobody can have read yet", async () => {
    const p = await begin({ config: ON_GITHUB, gh: { ...REPOS, mineMs: 1500 } });
    await p.onGitHub();
    await p.write("shop");
    await p.sees("Reading your repositories…");
    await p.holdClock();
    await p.sees("Private. Changed");
    await p.key("Enter");
    await wait(200);
    assert.deepEqual(p.looked(), [], "the list came by itself just now");
    await p.goOn(600);
    await p.key("Enter");
    await p.sees("Does your project have tests?");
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
    await p.sees("Where is your project?");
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
    await p.command("make");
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
    await p.sees("Does your project have tests?");
    assert.equal(await p.evaluate(`document.querySelectorAll("dialog[open][data-key=connect]").length`), 1);
  });

  await it("on a phone nothing in it is cut or too wide, and each thing to press has room for a finger", async () => {
    const PATH = `/Users/ann/${"a-long-name-without-an-end-".repeat(8)}`;
    const LONG = "feature/a-branch-with-a-name-that-has-no-end-and-goes-on";
    const names = ["secret", "made", "large"].map((why) => ({ path: `${"a-folder-in-a-folder/".repeat(9)}${why}`, why }));
    const p = await begin({ size: [390, 844], config: ON_GITHUB, gh: REPOS, sia: { onboard: { holds: { ...HOLDS, out: names } } } }), small = () => p.evaluate(`[...document.querySelectorAll("dialog :is(button, input, summary)")].filter((e) => e.getClientRects().length && e.getBoundingClientRect().height < 44).map((e) => e.outerHTML.slice(0, 120))`);
    const wide = () => p.evaluate(`[...document.querySelectorAll("dialog *")].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 1 && !e.closest("svg") && (r.right > 391 || (getComputedStyle(e).overflowX === "hidden" && e.scrollWidth > e.clientWidth + 1)); }).map((e) => e.outerHTML.slice(0, 120))`);
    const fits = async (where) => assert.deepEqual([await small(), await wide()], [[], []], where);
    await fits("the question where it is");
    await p.onGitHub();
    await p.sees("ann/calendar");
    await fits("the repositories");
    await p.click("text=Back");
    await p.choose(PATH);
    await p.sees("What Stays Out");
    await fits("the first version");
    p.does({ onboard: { empty: true } });
    await p.click("[data-do=connectOther]");
    await p.choose(PATH);
    await p.sees("in a file .gitignore");
    await fits("commit");
    p.does({ onboard: { branch: LONG } });
    await p.click("text=Look Again");
    await p.sees("Does your project have tests?");
    await fits("whether it has tests");
    await p.click("[data-do=connectHasTests]");
    await p.sees("SIA tests each change with one command of yours, and takes the change only when that command ends without an error.");
    await fits("check");
    await p.write("x".repeat(300));
    await p.key("Enter");
    await p.sees("What SIA Will Do");
    await p.click("text=What Is So Already");
    await p.sees(`branch ${LONG}`);
    await fits("plan");
    const tries = { ["x".repeat(300)]: { passed: false, says: `Its last lines:\n    ${"y".repeat(300)}`, takes: 2500 } };
    p.does({ onboard: { branch: LONG }, tries });
    await p.click("[data-do=connectNow]");
    await p.sees("SIA now tries");
    await fits("while SIA tries");
    await p.sees("did not pass");
    p.does({ onboard: { branch: LONG, aside: `${LONG}-2` }, tries });
    await p.click("[data-do=connectAgain]");
    await p.sees(`is on the branch ${LONG}-2 now`);
    await fits("tries");
    await p.shut();
    await p.evaluate(`location.hash = "#/p/${Object.keys(p.projects())[0]}"`);
    await p.click("text=Take It Off SIA…");
    await fits("take off");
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
    assert.deepEqual([p.tried(), await p.evaluate(`document.querySelectorAll("[data-do=connectTry]").length`), p.faults], [["project try my-app --json"], 0, []]);
  });

  await it("tests that did not pass: what SIA says, the command to change, its plan, Change It, and one more try", async () => {
    const p = await begin({ sia: { tries: { "npm tset": { passed: false, says: "It did not pass: exit code 1. Its last lines:\n    Unknown command: tset" }, "npm test": { passed: true, says: "It passed. Its last lines:\n    # tests 0", takes: 3000 } } } });
    await p.plan("npm tset");
    await p.click("[data-do=connectNow]");
    await p.sees("my-app is connected, but its tests did not pass.");
    assert.match(await p.evaluate(`document.querySelector("dialog .printed").innerText`), /^\s*Unknown command: tset/);
    await p.click("dialog [data-do=connectChange]");
    assert.equal(await p.field(), "npm tset");
    await p.rewrite("npm test");
    await p.key("Enter");
    await p.sees("What SIA Will Do");
    assert.deepEqual(p.projects()["my-app"].check, ["npm", "tset"], "nothing changes before the click");
    await p.click("text=Change It");
    await p.sees("SIA now tries npm test once");
    await p.sees("The tests of my-app pass.");
    await p.sees("It passed. Its last lines: # tests 0 A command that finds no tests can pass too.");
    assert.deepEqual([p.looked().at(-1), p.tried().length, p.projects()["my-app"].check], [`${FOLDER} --name=my-app --check=npm test --json`, 2, ["npm", "test"]]);
    await p.click("text=Open my-app");
    await p.sees("What do you want from my-app?");
    assert.doesNotMatch(await p.says(), /The Tests of This Project/);
  });

  await it("a repair, one button, and it goes on: SIA takes the newer commits, and tries the same command again", async () => {
    const p = await begin({ sia: { onboard: { head: "111111111111" }, tries: { make: { passed: false, says: "No rule to make a target." } } } });
    await p.plan();
    await p.click("[data-do=connectNow]");
    await p.sees("my-app is connected, but its tests did not pass.");
    await p.sees("SIA tests its own copy of the project, made from your last commit. When you have repaired something, commit it, and then try again.");
    const before = p.looked().length;
    await p.click("dialog [data-do=connectAgain]");
    await p.until(`!document.querySelector("dialog [role=alert]")`);
    await p.until(`document.querySelector("dialog [role=alert]")`);
    await p.sees("my-app is connected, but its tests did not pass.");
    assert.equal(p.tried().length, 2, "the same command, once more");
    p.does({ onboard: { head: "111111111111", aside: "repair" }, tries: { make: { passed: false, says: "No rule to make a target." } } });
    await p.click("dialog [data-do=connectAgain]");
    await p.sees("is on the branch repair now. SIA works on main, and takes only what your main has");
    p.does({ onboard: { head: "222222222222" }, tries: { make: { passed: true } } });
    await p.click("dialog [data-do=connectAgain]");
    await p.sees("my-app is connected, and its tests pass.");
    await p.sees("It printed nothing. If your tests print something when you run them, this command does not run them.");
    assert.deepEqual([p.tried().length, p.looked().length], [4, before], "SIA takes the newer commits by itself, so it is only asked to try");
    await p.click("text=Open my-app");
    assert.deepEqual(p.faults, []);
  });

  await it("a folder that moved: SIA says at the step that it is gone, and the person chooses the new one there", async () => {
    const p = await begin({ sia: { tries: { make: { passed: false, says: "No." } } } });
    await p.plan();
    await p.click("[data-do=connectNow]");
    await p.sees("its tests did not pass.");
    p.does({ onboard: { moved: true }, tries: { make: { passed: false, says: "No." } } });
    await p.click("dialog [data-do=connectAgain]");
    await p.sees("that folder is not there any more.");
    chooser.does({ path: "/Users/ann/Gone" });
    p.does({ onboard: { why: "There is no folder /Users/ann/Gone." } });
    await p.click("dialog [data-do=connectFolder]");
    await p.sees("There is no folder /Users/ann/Gone.");
    p.does({ onboard: { parted: true, moved: true }, tries: { make: { passed: true } } });
    chooser.does({ path: "/Users/ann/Moved" });
    await p.click("dialog [data-do=connectFolder]");
    await p.sees("history parted from this folder's");
    await p.click("[data-do=connectSame]");
    await p.sees("my-app is connected, and its tests pass.");
    assert.deepEqual([p.projects()["my-app"].folder, p.projects()["my-app"].check], ["/Users/ann/Moved", ["make"]]);
  });

  await it("where SIA cannot read the folder of a project, its page has the button, and one choice connects the new one", async () => {
    const bring = (runs) => ({ bring: { "my-app": { runs } }, onboard: { moved: true }, tries: { make: { passed: true } } });
    const p = await begin({ sia: bring(null), config: { github: { kind: "local" }, projects: { "my-app": { repo: "local/my-app", branch: "main", check: ["make"], folder: FOLDER } } }, hash: "#/p/my-app" });
    await p.shut();
    await p.sees("SIA cannot read your folder");
    chooser.does({ path: "/Users/ann/Moved" });
    p.does(bring(["a-0001"]));
    await p.click("main [data-do=connectFolder]");
    await p.sees("The tests of my-app pass.");
    assert.deepEqual([p.projects()["my-app"].folder, p.projects()["my-app"].check], ["/Users/ann/Moved", ["make"]]);
    await p.click("text=Done");
    await p.sees("1 finished change is not in your folder yet");
    assert.doesNotMatch(await p.says(), /cannot read your folder/);
    assert.deepEqual(p.faults, []);
  });

  await it("where the folder of a project is gone, the button stands beside it on its page, and it goes once the new one is chosen", async () => {
    const moved = tempDir("moved-");
    const p = await begin({ sia: { onboard: { moved: true }, tries: { make: { passed: true } } }, config: { github: { kind: "local" }, projects: { "my-app": { repo: "local/my-app", branch: "main", check: ["make"], folder: `${moved}-before` } } }, hash: "#/p/my-app" });
    await p.shut();
    await p.sees("Your folder of my-app is no longer there");
    chooser.does({ path: moved });
    await p.click("main [data-do=connectFolder]");
    await p.sees("The tests of my-app pass.");
    await p.click("text=Done");
    await p.sees(`SIA works on its own copy of ${moved}`);
    await p.gone("no longer there");
    assert.deepEqual([p.projects()["my-app"].folder, p.faults], [moved, []]);
  });

  await it("a wrong folder for a project that SIA works on is no dead end, and never becomes a new project", async () => {
    const p = await begin({ sia: { tries: { make: { passed: false, says: "No." } } } });
    await p.plan();
    await p.click("[data-do=connectNow]");
    await p.sees("its tests did not pass.");
    p.does({ onboard: { moved: true }, tries: { make: { passed: false, says: "No." } } });
    await p.click("dialog [data-do=connectAgain]");
    await p.sees("that folder is not there any more.");
    p.does({ onboard: { moved: true, strange: "/Users/ann/Garden" }, tries: { make: { passed: true } } });
    chooser.does({ path: "/Users/ann/Garden" });
    await p.click("dialog [data-do=connectFolder]");
    await p.sees("This is not the folder of my-app");
    assert.doesNotMatch(await p.says(), /[Aa]nother name/);
    await p.shut();
    await p.evaluate(`location.hash = "#/p/my-app"`);
    await p.click("main [data-do=connectChange]");
    assert.equal(await p.field(), "make", "closing the sheet frees it");
    p.does({ onboard: { why: `There is no folder ${FOLDER}.` } });
    await p.key("Enter");
    await p.sees(`There is no folder ${FOLDER}.`);
    p.does({ onboard: { moved: true }, tries: { make: { passed: true } } });
    chooser.does({ path: "/Users/ann/Moved" });
    await p.click("dialog [data-do=connectFolder]");
    await p.sees("The tests of my-app pass.");
    assert.deepEqual([Object.keys(p.projects()), p.projects()["my-app"].folder, p.faults], [["my-app"], "/Users/ann/Moved", []]);
  });

  await it("what SIA found stands on the project's page after a reload and in a second tab, and goes when they pass", async () => {
    const p = await begin({ sia: { tries: { make: { passed: false, says: "It did not pass.\nNo rule to make a target.", takes: 2000 } } } });
    await p.plan();
    await p.click("[data-do=connectNow]");
    await p.click("text=Open my-app");
    await p.sees("SIA tries them now");
    await p.sees("The tests of my-app did not pass");
    await p.sees("They did not pass when SIA tried them");
    await p.sees("No rule to make a target.");
    await p.again();
    await at(p, "#/p/my-app");
    await p.sees("They did not pass when SIA tried them");
    const tab = await browser.page(p.person);
    await tab.goto(await p.evaluate("location.href"));
    await tab.until(`/No rule to make a target\./.test(document.body.innerText)`);
    p.does({ tries: { make: { passed: true } } });
    await tab.click("main [data-do=connectTry]");
    await tab.until(`/The tests of my-app pass/.test(document.querySelector("dialog")?.innerText)`);
    await p.gone("The Tests of This Project");
    await p.sees("The tests of this project pass");
    await p.again();
    await p.sees("The tests of this project pass");
    assert.deepEqual([p.tried().length, p.faults, tab.faults], [2, [], []]);
    await tab.close();
  });

  await it("a page that is loaded again while SIA connects loses nothing: SIA connects, tries, and the page says what it found", async () => {
    const p = await begin({ sia: { delayMs: { project: 300 }, onboard: { takes: 1500 }, tries: { make: { passed: false, says: "No rule.", takes: 1000 } } } });
    await p.plan();
    await p.click("[data-do=connectNow]");
    await p.sees("SIA connects my-app");
    await p.again();
    await p.until(`document.querySelector("a[href='#/p/my-app']")`);
    await p.evaluate(`location.hash = "#/p/my-app"`);
    await p.sees("They did not pass when SIA tried them");
    assert.equal(p.tried().length, 1);
  });

  await it("a project that nobody has tried yet has Try Them, and a SIA that does not say has no such card", async () => {
    const config = { github: { kind: "local" }, projects: { "my-app": { repo: "local/my-app", branch: "main", check: ["make"], folder: FOLDER } } }, kept = { "projects/my-app/tests.json": { check: ["make"], passed: null, says: "", notes: [], at: Date.now() / 1000 } };
    const p = await open({ issues: [], runs: [], config, kept, sia: { items: [], oldTests: true }, hash: "#/p/my-app" });
    await p.sees("Connected to SIA");
    assert.doesNotMatch(await p.says(), /The Tests of This Project/);
    const now = await open({ issues: [], runs: [], config, kept, sia: { items: [] }, hash: "#/p/my-app" });
    await now.sees("Nobody has tried them yet.");
    await now.click("text=Try Them");
    await now.sees("The tests of my-app pass.");
    await now.click("text=Done");
    await now.gone("The Tests of This Project");
  });

  await it("what was written for one project stays when another one is changed, and when the window for choosing answers later", async () => {
    const make = (name) => ({ repo: `local/${name}`, branch: "main", check: ["make", name], folder: `/Users/ann/${name}` });
    const p = await begin({ config: { github: { kind: "local" }, projects: { one: make("one"), two: make("two") } } }), change = async (name) => { await p.evaluate(`location.hash = "#/p/${name}"`); await p.until(`document.querySelector("h1").innerText === "${name}"`); await p.click("main [data-do=connectChange]"); };
    await p.choose("/Users/ann/three");
    await p.command("make three");
    await p.shut();
    await change("one");
    assert.equal(await p.field(), "make one");
    await p.rewrite("make first");
    await p.shut();
    await change("two");
    assert.equal(await p.field(), "make two");
    await p.rewrite("make second");
    await p.shut();
    await change("one");
    assert.equal(await p.field(), "make first");
    await p.shut();
    await p.click("[data-do=app]");
    await p.click("[role=menuitem][data-do=connect]");
    assert.equal(await p.field(), "make three");
    await p.again();
    await p.evaluate(`location.hash = "#/p/one"`);
    await p.click("main [data-do=connectChange]");
    assert.equal(await p.field(), "make one", "a new page begins with what SIA has");
  });

  await it("opened from the menu it begins anew: an old refusal does not come back, and on All Projects the button for it stands under the list", async () => {
    const p = await begin({ sia: { onboard: { why: "The disk was not there." } } });
    await p.choose();
    await p.sees("The disk was not there.");
    await p.shut();
    await p.evaluate(`location.hash = "#/projects"`);
    await p.click("main .acts [data-do=connect]");
    await p.sees("Where is your project?");
    assert.doesNotMatch(await p.says(), /The disk was not there/);
    assert.deepEqual(p.faults, []);
  });

  await it("a command that SIA refused for a connected project is not taken for the one in force when the sheet opens again", async () => {
    const p = await begin({ config: { github: { kind: "local" }, projects: { "my-app": { repo: "local/my-app", branch: "main", check: ["make"], folder: FOLDER } } }, hash: "#/p/my-app" });
    await p.shut();
    await p.click("main [data-do=connectChange]");
    await p.rewrite("make | tee log");
    await p.key("Enter");
    await p.until(`document.querySelector("dialog input")?.getAttribute("aria-invalid") === "true"`);
    await p.shut();
    await p.click("main [data-do=connectChange]");
    assert.equal(await p.field(), "make");
    assert.equal(await p.evaluate(`document.querySelectorAll("dialog [role=alert]").length`), 0);
    assert.deepEqual(p.faults, []);
  });

  await it("a folder that is chosen after Try Again was pressed counts", async () => {
    const p = await begin({ sia: { onboard: { why: "The disk was not there." } } });
    await p.choose();
    await p.sees("The disk was not there.");
    chooser.does({});
    await p.click("[data-do=connectFolder]");
    await p.click("text=Try Again");
    await wait(600);
    p.does({});
    chooser.does({ path: "/Users/ann/Other" });
    await p.sees("Does your project have tests?");
    assert.equal(p.looked().at(-1), "/Users/ann/Other --json --dry-run");
  });

  await it("once the person said in the terminal that everyone may read there, the page goes on by itself, and Look Again after it was made private", async () => {
    const p = await begin({ config: ON_GITHUB, gh: REPOS, sia: { onboard: { public: true } } });
    const upTo = async (repo) => { await p.click(`[data-repo='${repo}']`); await p.command("make"); await p.key("Enter"); await p.sees("Everyone Can Read This Repository"); };
    await p.onGitHub();
    await upTo("ann/shop");
    writeFileSync(join(p.home, "kernel/config.json"), JSON.stringify({ ...ON_GITHUB, projects: { shop: { repo: "ann/shop", branch: "main", check: ["make"], public: "ann/shop" } } }));
    await p.sees("shop is connected, and its tests pass.");
    await p.click("text=Open shop");
    await at(p, "#/p/shop");
    await p.click("[data-do=app]");
    await p.click("[role=menuitem][data-do=connect]");
    await p.onGitHub();
    await p.sees("SIA works on it already");
    await upTo("ann/site");
    p.does({ onboard: { answers: [{ connected: true, steps: [{ text: "SIA puts a label there", change: true, undo: "", note: false }] }, 0] } });
    writeFileSync(join(p.home, "kernel/config.json"), JSON.stringify({ ...ON_GITHUB, projects: { shop: { repo: "ann/shop", branch: "main", check: ["make"], public: "ann/shop" }, site: { repo: "ann/site", branch: "main", check: ["make"], public: "ann/site" } } }));
    await p.sees("SIA puts a label there");
    await wait(300);
    assert.deepEqual(p.looked().filter((a) => !a.includes("--dry-run")), [], "what SIA would change waits for a click");
    await p.click("[data-do=connectOther]");
    p.does({ onboard: { public: true } });
    await upTo("ann/calendar");
    p.does({});
    await p.click("text=Look Again");
    await p.sees("What SIA Will Do");
    await p.click("[data-do=connectOther]");
    await p.click("a.pick[href='#/p/shop']");
    await p.until(`!document.querySelector("dialog")`);
    await at(p, "#/p/shop");
    assert.deepEqual(p.faults, []);
  });

  await it("a repository on GitHub becomes a project of a home that keeps its own issues: what is asked for stays here, and what SIA made is a pull request there", async () => {
    const pull = "https://github.com/ann/shop/pull/12", p = await begin({ gh: { ...REPOS, repos: { "ann/shop": { pulls: { 12: { state: "OPEN", mergedAt: null, closedAt: null } } } } }, lines: [line("default", ["shop"], { delivers: "pr" })] });
    await p.sees("Where is your project?");
    await p.onGitHub();
    await p.click("[data-repo='ann/shop']");
    await p.command("npm test");
    await p.key("Enter");
    await p.sees("What SIA Will Do");
    assert.match(await p.evaluate(`document.querySelector("dialog").textContent`), /Its Orders are kept on this computer\. Only its branches and pull requests go to GitHub/);
    assert.deepEqual(p.projects(), {}, "nothing changes before the click");
    await p.click("[data-do=connectNow]");
    await p.sees("shop is connected, and its tests pass.");
    assert.deepEqual(p.projects(), { shop: { repo: "ann/shop", branch: "main", check: ["npm", "test"] } });
    await p.click("[data-do=connectAsk]");
    await p.until(`document.querySelector("[data-in=askProject]")?.value === "shop" && document.activeElement.id === "asktext"`);
    await p.type("A calendar starts on Monday");
    await p.sees("SIA Also Gets");
    assert.doesNotMatch(await p.evaluate(`document.querySelector("dialog").textContent`), /on GitHub|into your folder/, "the issue stays here, and nothing comes into a folder");
    await p.click("[data-do=askSend]");
    await p.ran("approve 7");
    assert.match(p.asked("order").find((a) => a.startsWith("order add")), /^order add --project=shop --title=A calendar starts on Monday /);
    const list = join(p.records, "local-queue.json"), queue = JSON.parse(readFileSync(list, "utf8"));
    queue.issues[7].state = "closed";
    writeFileSync(list, JSON.stringify(queue));
    p.tell.runs([run(1, 7, "succeeded", { agency: "shop", to_merge: { number: 12, url: pull }, link: pull })]);
    await p.evaluate(`location.hash = "#/i/#7"`);
    await p.sees("SIA left pull request #12 to you to merge.");
    assert.deepEqual(await p.evaluate(`[...new Set([...document.querySelectorAll("main [data-url], main a[href^='https:']")].map((e) => e.dataset.url ?? e.href))]`), [pull]);
    for (const hash of ["#/i/#7", "#/p/shop", "#/"]) {
      await p.evaluate(`location.hash = ${JSON.stringify(hash)}`);
      await wait(200);
      assert.doesNotMatch((await p.says()).replace(/\s+/g, " "), /Bring (It|Them|All)|your folder|own copy, and you/i, hash);
    }
    const github = readFileSync(join(p.bin, "gh-calls.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l).argv.slice(0, 2).join(" "));
    assert.deepEqual([github.filter((a) => /issue/.test(a)), p.faults], [[], []], "no issue of it is on GitHub");
  });

  await it("where this computer is not signed in to GitHub, SIA's line that repairs it stands there once, and the same button goes on after it", async () => {
    const signedOut = { ...REPOS, mineError: "To get started with GitHub CLI, please run:  gh auth login\nAlternatively, populate the GH_TOKEN environment variable." };
    const p = await begin({ gh: signedOut, sia: { onboard: { answers: [{ says: "SIA reaches ann/shop with the program gh, and it is not logged in to GitHub.", command: "gh auth login" }, 2] } } }), lines = () => p.evaluate(`[...document.querySelectorAll("dialog .typed code")].map((e) => e.innerText)`);
    await p.onGitHub();
    await p.sees("this computer is not signed in to GitHub");
    assert.deepEqual(await lines(), ["gh auth login"]);
    await p.write("ann/shop");
    await p.key("Enter");
    await p.sees("SIA reaches ann/shop with the program gh, and it is not logged in to GitHub.");
    assert.deepEqual([await lines(), await p.field()], [["gh auth login"], "ann/shop"]);
    p.does({});
    await p.click("dialog [data-do=connectLook]");
    await p.sees("Does your project have tests?");
  });

  await it("who was not signed in to GitHub signs in, and Try Again lists the repositories in the same sheet", async () => {
    const p = await begin({ config: ON_GITHUB, gh: { ...REPOS, mineError: "To get started with GitHub CLI, please run:  gh auth login\nAlternatively, populate the GH_TOKEN environment variable." } });
    await p.onGitHub();
    await p.sees("this computer is not signed in to GitHub");
    assert.equal(await p.evaluate(`document.querySelector("dialog .typed code").innerText`), "gh auth login");
    writeFileSync(join(p.bin, "gh-script.json"), JSON.stringify(REPOS));
    await p.click("dialog [data-do=connectRepositories]");
    await p.sees("ann/calendar");
    assert.doesNotMatch(await p.says(), /not signed in/);
  });

  await it("a project gets its goal on its own page: the words stay until SIA has them or the person drops them, and the page shows the goal at once", async () => {
    const config = { github: { kind: "local" }, projects: { "my-app": { repo: "local/my-app", branch: "main", check: ["make"], folder: FOLDER } } };
    const p = await open({ issues: [], runs: [], config, sia: { items: [] }, hash: "#/p/my-app" }), given = () => p.asked("project").filter((a) => a.startsWith("project goal"));
    const field = () => p.evaluate(`(({ id, value, selectionStart }) => [id, value, selectionStart])(document.activeElement)`), asks = async (label) => { await p.click(`text=${label}`); await p.until(`document.activeElement.id === "goalfield"`); await p.goOn(600); }, closed = () => p.until(`!document.querySelector("dialog")`), long = "x".repeat(4001);
    await asks("Give It a Goal…");
    await p.key("Meta+Enter");
    await p.type(long);
    await p.click("dialog [data-do=goalSave]");
    await p.sees("must be a text of at most 4000 characters.");
    assert.deepEqual(given().map((a) => a.length), [`project goal my-app ${long}`.length], "nothing is not sent");
    await p.key("Escape");
    await closed();
    await asks("Give It a Goal…");
    assert.deepEqual(await field(), ["goalfield", long, long.length], "who closed it without a word finds theirs again");
    await p.click("text=Cancel");
    await closed();
    await asks("Give It a Goal…");
    assert.deepEqual(await field(), ["goalfield", "", 0]);
    await p.type("- For everybody\n- Opens at once");
    await p.key("Meta+Enter");
    await closed();
    await p.sees("SIA knows what you want from my-app");
    assert.equal(await p.evaluate(`document.querySelector(".goaltext").innerText`), "- For everybody\n- Opens at once", "in the lines in which it was written");
    writeFileSync(join(p.home, "kernel/config.json"), JSON.stringify({ ...config, projects: { "my-app": { ...config.projects["my-app"], goal: "For my family." } } })); // in a terminal, say
    await p.sees("For my family.");
    await asks("Change the Goal…");
    assert.deepEqual([await field(), given().length, p.faults.filter((f) => !/status of 409/.test(f))], [["goalfield", "For my family.", 14], 2, []]);
  });

  await it("words for a goal are kept until SIA has them: through a reload, beside those for another project, and beside a goal that came from elsewhere", async () => {
    const with_ = (goal) => ({ github: { kind: "local" }, projects: { "my-app": { repo: "local/my-app", branch: "main", check: ["make"], folder: FOLDER, ...(goal && { goal }) }, other: { repo: "local/other", branch: "main", check: ["make"], folder: "/Users/ann/other" } } });
    const p = await open({ issues: [], runs: [], config: with_(""), sia: { items: [] }, hash: "#/p/my-app" }), given = () => p.asked("project").filter((a) => a.startsWith("project goal")), elsewhere = (goal) => writeFileSync(join(p.home, "kernel/config.json"), JSON.stringify(with_(goal))); // in a terminal, say
    const field = () => p.evaluate(`document.querySelector("#goalfield").value`), saves = () => p.evaluate(`!document.querySelector("dialog [data-do=goalSave]").disabled`), closed = () => p.until(`!document.querySelector("dialog")`), another = (says) => /another goal/.test(says), has = (text) => p.until(`document.querySelector("#goalfield").value === ${JSON.stringify(text)}`), long = `For all. ${"x".repeat(4001)}`;
    const asks = async (name, label = "Give It a Goal…") => { await p.evaluate(`location.hash = "#/p/${name}"`); await p.click(`text=${label}`); await p.until(`document.activeElement.id === "goalfield"`); await p.goOn(600); };
    await asks("my-app");
    await p.type("For my family");
    await p.key("Escape");
    await closed();
    await asks("other");
    assert.equal(await field(), "", "each has its own");
    await p.type("For the club");
    await p.again();
    await asks("other");
    assert.equal(await field(), "For the club");
    await p.click("text=Cancel");
    await closed();
    await asks("my-app");
    elsewhere("For my friends.");
    await p.sees("SIA has got another goal for my-app since you began to write. “Save” puts your words in its place.");
    assert.deepEqual([await field(), await p.evaluate(`document.querySelector("dialog blockquote").innerText.trim()`), given()], ["For my family", "For my friends.", []]);
    await p.click("dialog [data-do=goalSave]");
    await p.sees("SIA knows what you want from my-app");
    await asks("my-app", "Change the Goal…");
    elsewhere("For everybody.");
    await has("For everybody."); // nobody wrote in it yet
    assert.deepEqual([await saves(), another(await p.says())], [false, false]);
    await p.type(" So");
    await p.type("on.");
    assert.deepEqual([await field(), await saves(), another(await p.says())], ["For everybody. Soon.", true, false]);
    elsewhere("For everybody. Soon."); // the same words, so they are no draft any more
    await p.until(`document.querySelector("dialog [data-do=goalSave]").disabled`);
    elsewhere("For all.");
    await has("For all.");
    assert.equal(another(await p.says()), false);
    await p.type(` ${"x".repeat(4001)} \n`);
    await p.click("dialog [data-do=goalSave]");
    await p.sees("must be a text of at most 4000 characters.");
    elsewhere(long);
    await p.gone("must be a text of at most 4000 characters.");
    assert.deepEqual([await field() === long, await saves()], [true, false]);
    await p.type(" No.");
    await p.click("text=Cancel");
    await closed();
    await asks("my-app", "Change the Goal…");
    assert.equal(await field() === long, true);
    await p.key("Escape");
    await closed();
    await asks("other");
    assert.equal(await field(), "", "what was dropped does not come back");
    assert.deepEqual([given().map((a) => a.slice(0, 40)), p.faults.filter((f) => !/status of 409/.test(f))], [["project goal my-app For my family", "project goal my-app For all. xxxxxxxxxxxxx".slice(0, 40)], []]);
  });

  await it("a goal that SIA is getting can no longer be cancelled, and what comes of it is said wherever the person is by then", async () => {
    const config = { github: { kind: "local" }, projects: { "my-app": { repo: "local/my-app", branch: "main", check: ["make"], folder: FOLDER }, other: { repo: "local/other", branch: "main", check: ["make"], folder: "/Users/ann/other" } } }, long = "x".repeat(4001);
    const p = await open({ issues: [], runs: [], config, sia: { items: [], delayMs: { project: 1500 } }, hash: "#/p/my-app" }), field = () => p.evaluate(`document.querySelector("#goalfield").value`), closed = () => p.until(`!document.querySelector("dialog")`);
    const asks = async (name, label = "Give It a Goal…") => { await p.evaluate(`location.hash = "#/p/${name}"`); await p.click(`text=${label}`); await p.until(`document.activeElement.id === "goalfield"`); await p.goOn(600); }, saves = async (text) => { await p.type(text); await p.key("Meta+Enter"); await p.sees("Saving…"); };
    await asks("my-app");
    await saves(long);
    assert.doesNotMatch(await p.says(), /Cancel/);
    await p.key("Escape");
    await closed();
    await asks("other");
    await p.type("For the club");
    await p.sees("must be a text of at most 4000 characters.");
    assert.equal(await p.evaluate(`document.querySelector("dialog .wrong")`), null, "it is not about the one whose sheet is open");
    await p.key("Escape");
    await p.key("Escape");
    await closed();
    await asks("my-app");
    assert.equal(await field(), long, "SIA took none of it");
    await p.key("Meta+Enter");
    await p.sees("Saving…");
    writeFileSync(join(p.home, "kernel/config.json"), JSON.stringify({ ...config, projects: { ...config.projects, "my-app": { ...config.projects["my-app"], goal: long } } }));
    await p.sees("SIA knows what you want from my-app");
    await closed();
    await asks("other");
    assert.equal(await field(), "For the club");
    await saves(" and its guests");
    await p.key("Escape");
    await closed();
    await asks("my-app", "Change the Goal…");
    await p.type(" More.");
    await p.sees("SIA knows what you want from other");
    assert.equal(await field(), `${long} More.`, "its sheet is still open");
    await p.key("Escape");
    await p.evaluate(`location.hash = "#/p/other"`);
    await p.sees("For the club and its guests");
  });

  await it("where the page's server does not answer, nobody claims that SIA has the goal or lacks it, and the words stay", async () => {
    const config = { github: { kind: "local" }, projects: { "my-app": { repo: "local/my-app", branch: "main", check: ["make"], folder: FOLDER, goal: "A calendar." } } };
    const p = await open({ issues: [], runs: [], config, sia: { items: [] }, hash: "#/p/my-app" });
    await p.click("text=Change the Goal…");
    await p.until(`document.activeElement.id === "goalfield"`);
    await p.goOn(600);
    await p.type(" For everybody.");
    await p.stop();
    await p.click("dialog [data-do=goalSave]");
    await p.sees("The page’s server does not answer. Whether SIA has the goal of my-app is not known.");
    assert.equal(await p.evaluate(`document.querySelector("#goalfield").value`), "A calendar. For everybody.");
  });

  await it("a project is taken off on its own page: what stays is said first, SIA's reason when it refuses, and the rest of the page goes on", async () => {
    const config = { github: { kind: "local" }, projects: { "my-app": { repo: "local/my-app", branch: "main", check: ["make"], folder: FOLDER }, other: { repo: "local/other", branch: "main", check: ["make"], folder: "/Users/ann/other" } } };
    const p = await open({ issues: [2], runs: [], config, sia: { items: [] }, hash: "#/p/my-app" }), removed = () => p.asked("project").filter((a) => a.startsWith("project remove"));
    await p.click("text=Take It Off SIA…");
    await p.sees("Nothing is deleted.");
    assert.deepEqual(removed(), []);
    await p.click("text=Cancel");
    await p.click("text=Take It Off SIA…");
    await p.click("dialog [data-do=takeOff]");
    await p.sees("SIA is not finished with my-app: approved #2.");
    await p.sees("Wait until they are finished, or open each one and choose “Drop” in its menu “…”.");
    p.tell.issues([]);
    await p.click("dialog [data-do=takeOff]");
    await p.sees("Connecting it again goes on from there, and asks for its test command.");
    await at(p, "#/projects");
    await p.until(`!document.querySelector("a[href='#/p/my-app']")`);
    await p.click("text=Done");
    await p.until(`!document.querySelector("dialog")`);
    assert.deepEqual([Object.keys(JSON.parse(readFileSync(join(p.home, "kernel/config.json"), "utf8")).projects), removed().length], [["other"], 2]);
    p.tell.issues([4]);
    await p.sees("Not connected any more, 1 kept for later.");
    await p.evaluate(`location.hash = "#/i/%234"`);
    await p.sees("my-app is not connected any more");
    assert.doesNotMatch(await p.says(), /approve 4|SIA itself, #4/);
  });

  await it("a button that is off looks the same under the mouse, and in large text a step begins at its beginning", async () => {
    const p = await begin({ size: [390, 844] });
    await p.choose();
    await p.click("[data-do=connectHasTests]");
    await p.until(`document.activeElement.id === "connectfield"`);
    const looks = () => p.evaluate(`(() => { const c = getComputedStyle(document.querySelector("dialog [data-do=connectLook]")); return [c.backgroundColor, c.color, c.opacity]; })()`), before = await looks(), hand = await p.evaluate(`(() => { const r = document.querySelector("dialog [data-do=connectLook]").getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
    await p.send("Input.dispatchMouseEvent", { type: "mouseMoved", ...hand });
    await wait(300);
    assert.deepEqual([await looks(), await p.evaluate(`document.querySelector("dialog [data-do=connectLook]").matches(":hover:disabled")`)], [before, true]);
    await p.write("npm ci; npm test");
    await p.evaluate(`document.documentElement.style.fontSize = "200%"`);
    await p.key("Enter");
    await p.sees("With ;, a test that fails would not count");
    await p.until(`document.activeElement.id === "connectfield"`);
    assert.deepEqual(await p.evaluate(`[document.querySelector("dialog .inside").scrollTop, document.querySelector("dialog .inside").scrollHeight > document.querySelector("dialog .inside").clientHeight]`), [0, true]);
  });

  await it("where nobody knows whether the tests pass, the page says that and why, and an older SIA is not asked", async () => {
    const p = await begin({ sia: { tries: { make: { passed: null, says: "The program that keeps the tests apart did not start." } } } });
    await p.plan();
    await p.click("[data-do=connectNow]");
    await p.sees("my-app is connected. Not known yet whether its tests pass. The program that keeps the tests apart did not start.");
    assert.equal(await p.evaluate(`document.querySelectorAll("dialog input").length`), 0);
    const old = await begin({ sia: { oldTry: true, oldTests: true } });
    await old.plan();
    await old.click("[data-do=connectNow]");
    await at(old, "#/p/my-app");
    await old.until(`!document.querySelector("dialog")`);
    assert.deepEqual([await old.notice(), old.tried()], ["my-app is connected", []]);
    assert.doesNotMatch(await old.says(), /The Tests of|tests pass/);
  });

  await it("closing the sheet loses nothing", async () => {
    const p = await begin();
    await p.choose();
    await p.command("make");
    await p.key("Escape");
    await p.until(`!document.querySelector("dialog")`);
    await p.click("text=Connect a Project…");
    await p.sees("SIA tests each change with one command of yours");
    assert.equal(await p.evaluate(`document.querySelector("#connectfield").value`), "make");
  });
});
