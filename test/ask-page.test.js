// "Ask for Something…" in a real browser: which project a wish is for, and what the page says once it is there.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { CHROME } from "./chrome.js";
import { put } from "./start.js";
import { issue, open } from "./window.js";
import { FIRST_TESTS } from "../src/work.js";

const PROJECTS = { shop: { repo: "local/shop" }, "my-app": { repo: "local/my-app" }, garden: { repo: "local/garden" } };
const ON_GITHUB = { github: { kind: "gh", repo: "ann/orders" }, projects: { shop: { repo: "ann/shop" }, garden: { repo: "local/garden", queue: "own" } } };
/** What this program was called with, each time. */
const said = (p, program) => { const file = join(p.bin, `${program}-calls.jsonl`); return existsSync(file) ? readFileSync(file, "utf8").trim().split("\n").map((l) => JSON.parse(l).argv) : []; };
const created = (p) => said(p, "gh").filter(([, does]) => does === "create");
const without = (name) => Object.fromEntries(Object.entries(PROJECTS).filter(([p]) => p !== name));
/** A home that keeps its own issues, with three projects. `connected` says which ones it has from now on. */
async function begin(more = {}) {
  const p = await open({ sia: { items: [] }, config: { projects: PROJECTS }, runs: [], issues: [issue(2)], ...more });
  const isFor = (name) => p.until(`document.querySelector("[data-in=askProject]")?.value === ${JSON.stringify(name)}`);
  const choose = (name) => p.evaluate(`{ const e = document.querySelector("[data-in=askProject]"); e.value = ${JSON.stringify(name)}; e.dispatchEvent(new Event("input", { bubbles: true })); }`);
  return { ...p, isFor, choose, go: (hash, sees) => p.evaluate(`location.hash = ${JSON.stringify(hash)}`).then(() => p.sees(sees)), closed: () => p.until(`!document.querySelector("dialog")`),
    connected: (projects) => put(join(p.records, "../config.json"), { parallel_attempts: 2, github: { kind: "local" }, projects }) };
}

test("asking for something in a browser", { skip: !CHROME && "there is no Chrome here", timeout: 300_000 }, async (t) => {
  const it = (name, f) => t.test(name, f);

  await it("an empty form is for the project of the page it is opened on, and never for the one from before", async () => {
    const p = await begin({ hash: "#/p/shop" });
    await p.key("n");
    await p.isFor("shop");
    await p.key("Escape");
    await p.closed();
    await p.go("#/p/my-app", "Up Next");
    await p.key("n");
    await p.isFor("my-app");
    await p.key("Escape");
    await p.closed();
    await p.go("#/", "Nothing Waits for You");
    await p.key("n");
    await p.isFor("");
    assert.deepEqual([p.calls(), p.faults], [[], []]);
  });

  await it("before the first wish Today asks for it, its button opens the form for that project, and with the wish Today is the whole factory", async () => {
    const p = await begin({ config: { projects: { shop: { repo: "local/shop" } } }, issues: [] });
    await p.sees("What should SIA do for shop?");
    assert.equal(await p.evaluate(`document.querySelector(".monitor")`), null);
    await p.click("main [data-do=ask]");
    await p.isFor("shop");
    await p.type("A bill on one page");
    await p.sees("SIA Also Gets");
    await p.click("[data-do=askSend]");
    await p.until(`document.querySelector(".monitor")`);
    await p.gone("What should SIA do for shop?");
    await p.ran("order add --project=shop --title=A bill on one page");
    assert.deepEqual(p.faults, []);
  });

  await it("a project without tests asks for its first ones in a click: the words are there, and once they are sent its card says so", async () => {
    const p = await begin({ hash: "#/p/shop", config: { projects: { ...PROJECTS, shop: { repo: "local/shop", check: ["true"] } } } }), sheet = `[document.querySelector("#asktext").value, ...[...document.querySelectorAll('[data-in="askWhen"]')].map((e) => e.value)]`;
    await p.click("text=Ask SIA for Tests…");
    await p.isFor("shop");
    assert.deepEqual(await p.evaluate(sheet), [FIRST_TESTS.text, ...FIRST_TESTS.doneWhen]);
    await p.key("Escape");
    await p.closed();
    await p.key("n");
    await p.isFor("shop");
    assert.deepEqual(await p.evaluate(sheet), [""], "what the page wrote is not kept as something that was begun");
    await p.key("Escape");
    await p.closed();
    await p.click("text=Ask SIA for Tests…");
    await p.isFor("shop");
    await p.click("[data-do=askSend]");
    await p.closed();
    await p.sees("You asked SIA for the first ones");
    await p.gone("Ask SIA for Tests…");
    await p.ran("approve 7");
    const [sent] = p.asked("order").filter((a) => a.startsWith("order add"));
    assert.deepEqual([/--project=shop --title=Write the first tests of this project /.test(`${sent} `), p.faults], [true, []], sent);
  });

  await it("a form with words keeps its own project, and waits for another one when its own is no longer connected", async () => {
    const p = await begin({ hash: "#/p/shop" });
    await p.key("n");
    await p.isFor("shop");
    await p.type("A bill on one page");
    await p.sees("SIA Also Gets");
    await p.key("Escape");
    await p.closed();
    await p.go("#/p/my-app", "Up Next");
    await p.key("n");
    await p.isFor("shop");
    await p.connected(without("shop"));
    await p.until(`!document.querySelector("[data-in=askProject] [value=shop]")`);
    await p.isFor("");
    await p.key("Escape");
    await p.closed();
    await p.key("n");
    await p.until(`document.querySelector("[data-in=askProject]")?.selectedOptions[0]?.text === "Choose a project"`);
    assert.deepEqual(await p.evaluate(`[document.querySelector("#asktext").value, document.querySelector("[data-do=askSend]").disabled]`), ["A bill on one page", true]);
    await p.choose("garden");
    await p.sees("SIA Also Gets");
    await p.click("[data-do=askSend]");
    await p.closed();
    await p.ran("approve 7");
    assert.deepEqual([p.asked("order").filter((a) => a.startsWith("order add")).map((a) => a.split(" ")[2]), p.faults], [["--project=garden"], []]);
  });

  await it("words about a folder go to no other project when it is taken off SIA, not even to the only one", async () => {
    const p = await begin({ config: ON_GITHUB, issues: [], gh: { repos: { "ann/orders": {} } }, hash: "#/p/garden" });
    await p.key("n");
    await p.isFor("garden");
    await p.type("Tomatoes in my garden");
    await p.sees("SIA Also Gets");
    await p.key("Escape");
    await p.closed();
    put(join(p.records, "../config.json"), { ...ON_GITHUB, projects: { shop: ON_GITHUB.projects.shop } });
    await p.go("#/projects", "Projects");
    await p.until(`!/garden/.test(document.querySelector("main").innerText)`);
    await p.key("n");
    await p.sees("Choose a project");
    await p.isFor("");
    await p.key("Meta+Enter");
    assert.deepEqual(await p.evaluate(`[document.querySelector("#asktext").value, /on GitHub/.test(document.querySelector("dialog").innerText)]`), ["Tomatoes in my garden", false]);
    assert.deepEqual([created(p), p.faults], [[], []]);
  });

  await it("the page of a wish becomes that of its issue, also for a tab that is loaded again", async () => {
    const p = await begin({ hash: "#/p/shop", size: [900, 300] });
    await p.key("n");
    await p.isFor("shop");
    await p.type("A bill on one page");
    await p.sees("SIA Also Gets");
    await p.click("[data-do=askSend]");
    await p.closed();
    await p.click(`main a[href^="#/i/ask"]`);
    await p.sees("you asked for it");
    await p.ran("approve 7");
    await p.evaluate("scrollTo(0, 60)");
    p.tell.issues([issue(2), issue(7, { title: "A bill on one page", labels: ["project:shop"] })]);
    await p.sees("Text 7");
    await p.evaluate(`location.hash = "#/"`);
    await p.until("scrollY === 0");
    await p.evaluate("history.back()");
    await p.sees("Text 7");
    assert.equal(await p.evaluate("scrollY"), 60, "where they were on it");
    await p.evaluate("{ window.old = true; location.reload(); }");
    await p.until(`!window.old && document.body.innerText.includes("Text 7")`);
    await p.evaluate("history.back()");
    await p.until(`document.querySelector("h1")?.innerText === "shop"`);
    assert.deepEqual(p.faults, []);
  });
});
