// "Ask for Something…" in a real browser: which project a wish is for, and what the page says once it is there.
import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { CHROME } from "./chrome.js";
import { put } from "./start.js";
import { issue, open } from "./window.js";

const PROJECTS = { shop: { repo: "local/shop" }, "my-app": { repo: "local/my-app" }, garden: { repo: "local/garden" } };
const without = (name) => Object.fromEntries(Object.entries(PROJECTS).filter(([p]) => p !== name));
/** A home that keeps its own issues, with three projects. `connected` says which ones it has from now on. */
async function begin(more = {}) {
  const p = await open({ sia: { items: [] }, config: { projects: PROJECTS }, runs: [], issues: [issue(2)], ...more });
  const isFor = (name) => p.until(`document.querySelector("[data-in=askProject]")?.value === ${JSON.stringify(name)}`);
  return { ...p, isFor, go: (hash, sees) => p.evaluate(`location.hash = ${JSON.stringify(hash)}`).then(() => p.sees(sees)), closed: () => p.until(`!document.querySelector("dialog")`),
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

  await it("a form with words keeps its own project, and takes the page's when its own is no longer connected", async () => {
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
    await p.isFor("my-app");
    assert.equal(await p.evaluate(`document.querySelector("#asktext").value`), "A bill on one page");
    assert.deepEqual([p.calls(), p.faults], [[], []]);
  });
});
