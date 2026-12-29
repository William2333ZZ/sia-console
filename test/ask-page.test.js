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
const ON_GITHUB = { github: { kind: "gh", repo: "ann/orders" }, projects: { shop: { repo: "ann/shop" }, garden: { repo: "local/garden", queue: "own" } } }, SESSION = "11111111-2222-4333-8444-555555555555";
/** What this program was called with, each time. */
const said = (p, program) => { const file = join(p.bin, `${program}-calls.jsonl`); return existsSync(file) ? readFileSync(file, "utf8").trim().split("\n").map((l) => JSON.parse(l).argv) : []; };
/** A reply of the leader with an issue in it. */
const card = (more) => `Here it is.\n\`\`\`sia-proposal\n${JSON.stringify({ kind: "order", ...more })}\n\`\`\``;
const created = (p) => said(p, "gh").filter(([, does]) => does === "create");
const tell = async (p, text) => { await p.click("#answer"); await p.type(text); await p.click("text=Tell SIA"); };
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
    await p.sees("What SIA Gets");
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
    await p.sees("What SIA Gets");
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
    await p.sees("What SIA Gets");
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
    await p.sees("What SIA Gets");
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

  await it("what SIA wrote on an earlier visit goes to the project that it was for, on whichever page it is opened", async () => {
    const reply = card({ repo: "garden", title: "Tomatoes by the wall", body: "Three of them." });
    const p = await begin({ config: ON_GITHUB, issues: [], gh: { repos: { "ann/orders": {} } }, claude: { sessionId: SESSION, reply }, hash: "#/p/garden" });
    await p.key("n");
    await p.isFor("garden");
    await p.type("Tomatoes");
    await p.click("text=Let SIA Write It");
    await p.sees("SIA Wrote This");
    await p.evaluate(`{ addEventListener("pagehide", () => sessionStorage.clear()); location.hash = "#/p/shop"; location.reload(); }`); // another tab, on another day
    await p.until(`document.querySelector("h1")?.innerText === "shop"`);
    await p.key("n");
    await p.sees("You did not send what SIA wrote for you earlier");
    await p.click("text=Open It");
    await p.sees("SIA Wrote This");
    await p.isFor("garden");
    assert.equal(await p.evaluate(`/on GitHub/.test(document.querySelector("dialog").innerText)`), false);
    assert.deepEqual([created(p), p.faults], [[], []]);
  });

  await it("a wish that turns out to be for a folder goes on in the talk that stays here, which gets the whole of it", async () => {
    const p = await begin({ config: ON_GITHUB, issues: [], gh: { repos: { "ann/orders": {} } }, claude: { sessionId: SESSION, reply: "Where should they stand?" }, hash: "#/p/shop" }), heard = () => said(p, "claude"), tells = (text) => tell(p, text);
    await p.key("n");
    await p.isFor("shop");
    await p.sees("It becomes an issue of ann/orders on GitHub.");
    await p.type("Plant tomatoes");
    await p.click("text=Let SIA Write It");
    await p.sees("Where should they stand?");
    await p.evaluate("{ window.old = true; location.reload(); }");
    await p.until(`!window.old && document.querySelector("h1")?.innerText === "shop"`);
    await p.key("n");
    await p.sees("Where should they stand?");
    await tells("By the wall");
    await p.until(`document.querySelector("#answer")?.value === ""`);
    assert.deepEqual([heard()[1].includes("--resume"), /Plant tomatoes/.test(heard()[1].join(" "))], [true, false], "one talk goes on without saying all of it again");
    await p.choose("garden");
    await p.gone("on GitHub");
    await tells("In the sun");
    await p.until(`document.querySelector("#answer")?.value === ""`);
    const [prompt] = heard()[2].slice(1);
    assert.deepEqual([heard()[2].includes("--resume"), /This is for the project garden\..*Plant tomatoes.*In the sun/s.test(prompt)], [false, true], prompt);
    put(join(p.bin, "claude-script.json"), { sessionId: SESSION.replace("1", "2"), exitCode: 0, reply: card({ repo: "garden", title: "Tomatoes by the wall", body: "Three of them." }) });
    await tells("Three will do");
    await p.sees("SIA Wrote This");
    await p.choose("shop");
    await p.sees("on GitHub");
    await tells("Not in the garden");
    await p.until(`document.querySelector("#answer")?.value === ""`);
    assert.match(heard()[4][1], /This is for the project shop\..*Plant tomatoes.*Not in the garden\s+The draft reads now:\s+# Tomatoes by the wall\s+Three of them\./s, "the draft goes along, as that talk never saw it");
    assert.deepEqual(p.faults, []);
  });

  await it("an answer about a long draft goes on in the same talk, also when the draft was what chose the project", async () => {
    const reply = card({ repo: "garden", title: "Tomatoes", body: "Water them. ".repeat(700) });
    const p = await begin({ claude: { sessionId: SESSION, reply } });
    await p.key("n");
    await p.isFor("");
    await p.type("Plant tomatoes");
    await p.click("text=Let SIA Write It");
    await p.sees("SIA Wrote This");
    await p.isFor("garden");
    await tell(p, "In the sun");
    await p.until(`document.querySelector("#answer")?.value === ""`);
    const prompt = said(p, "claude")[1][1];
    assert.deepEqual([said(p, "claude")[1].includes("--resume"), /This is for the project garden\. In the sun\n<\/owner-message>/.test(prompt), /Water them/.test(prompt)], [true, true, false], prompt.slice(-300));
    assert.deepEqual(p.faults, []);
  });
});
