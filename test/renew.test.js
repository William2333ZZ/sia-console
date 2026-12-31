// SIA is updated while its page is open. The server of a page that a click opened asks SIA for the newer one, which SIA puts in its place (its own tests
// have that part). Each tab then loads itself again, once that takes nothing from the person.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { chmodSync, copyFileSync, cpSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { CHROME } from "./chrome.js";
import { ROOT } from "./python.js";
import { request } from "./request.js";
import { chooser, put, start, tempDir } from "./start.js";
import { AWAY, QUESTION, at, issue, line, open, run } from "./window.js";

const closing = [];
after(() => Promise.all(closing.map((close) => close())));
const DAY = ["--until-unused", "1440"], sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));

/** The server on a home whose `sia` is this one. `renewals()` says how often SIA was asked for its page. */
async function boot(sia, argv = DAY, more = {}) {
  const bin = join(tempDir("sia-fakes-"), "bin"), { PATH } = process.env;
  put(join(bin, "node"), `#!/bin/sh\nexec "${process.execPath}" "$@"\n`);
  copyFileSync(new URL("./fakes/sia.cjs", import.meta.url), join(bin, "sia"));
  for (const name of ["node", "sia"]) chmodSync(join(bin, name), 0o755);
  const script = (next) => put(join(bin, "sia-script.json"), next);
  script(sia);
  process.env.PATH = `${bin}:/usr/bin:/bin`; // the server takes it at its start
  const s = await start({ argv, settings: { exportSeconds: 0, siaBin: join(bin, "sia") }, ...more }).finally(() => (process.env.PATH = PATH));
  closing.push(s.close);
  const calls = () => (existsSync(join(bin, "sia-calls.jsonl")) ? readFileSync(join(bin, "sia-calls.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l).argv.slice(2).join(" ")) : []);
  return {
    ...s, script, sia: join(bin, "sia"), renewals: () => calls().filter((c) => c === "open --renew").length,
    does: (path, body = {}) => request(s.port, { method: "POST", path, body, headers: { Origin: `http://127.0.0.1:${s.port}`, "Content-Type": "application/json" } }),
    updates: (name) => put(join(s.home, "kernel/kernels/current.json"), { current: name }),
  };
}

test("a page that a click opened asks SIA for its page, and again once the home has another SIA", async () => {
  const s = await boot({});
  await s.tell({ rests: 59 });
  assert.equal(s.renewals(), 0, "it has only just started");
  await s.tell({ rests: 2 });
  await s.tell({ rests: 1000 });
  assert.equal(s.renewals(), 1, "this is the page of that SIA");
  s.updates("k2");
  await s.tell({ rests: 0 });
  await s.tell({ rests: 1000 });
  assert.equal(s.renewals(), 2);
  put(join(s.sia, "../../kernel/console.py"), "COMMIT = another");
  await s.tell({ rests: 0 });
  await s.tell({ rests: 1000 });
  assert.equal(s.renewals(), 3, "a copy of SIA that was updated where it is, for a home with no Kernel of its own");
});

test("it does not while the person is at something, nor for a tab that is not there any more", async () => {
  const s = await boot({ delayMs: { stop: 1500 } });
  const going = s.does("/api/waiting/stop", { confirm: true });
  await sleep(300);
  await s.tell({ rests: 1000 });
  assert.equal(s.renewals(), 0, "SIA is still at what the person clicked");
  await going;
  await s.tell({ rests: 30 });
  assert.equal(s.renewals(), 0, "that was half a minute ago");
  await s.does("/api/desk", {});
  await s.tell({ rests: 31 });
  assert.equal(s.renewals(), 1, "that an open tab reads is nothing that the person does");
  s.updates("k2");
  await s.tell({ ticks: 121 });
  await s.tell({ rests: 1000 });
  assert.equal(s.renewals(), 1, "the next page would live on for nobody");
  await s.does("/api/desk", {});
  await s.tell({ rests: 0 });
  assert.equal(s.renewals(), 2, "a tab is there again");
});

test("nor while SIA writes an issue or tries the tests of a project, also when the request is over", async () => {
  const s = await boot({ tries: { make: { passed: true, takes: 1500 } }, write: { takes: 1500 } }, DAY, { config: { github: { kind: "local" }, projects: { "my-app": { repo: "local/my-app", check: ["make"], folder: "/Users/ann/My App" } } }, more: { holdMs: 100 } });
  const tries = async (more) => (await s.does("/api/connect/try", { name: "my-app", ...more })).json();
  assert.deepEqual(await tries(), { goesOn: true });
  await s.tell({ rests: 1000 });
  assert.equal(s.renewals(), 0, "the tests still run");
  while ((await tries({ goesOn: true })).goesOn);
  const writes = s.does("/api/write", { id: "a-1", project: "my-app", line: null, talk: [{ text: "A list of what comes next" }] });
  while ((await s.does("/api/desk", {}), await request(s.port, { path: "/api/write/a-1" })).status !== 202);
  await s.tell({ rests: 1000 });
  assert.equal(s.renewals(), 0, "SIA still writes");
  assert.equal((await writes).status, 200);
  await s.tell({ rests: 61 });
  assert.equal(s.renewals(), 1);
});

test("a page in a terminal does not: the person starts that one anew", async () => {
  const s = await boot({}, []);
  assert.deepEqual(await s.tell({ rests: 1000 }), { looks: false });
  assert.equal(s.renewals(), 0);
});

test("the page that takes its place has its key, and only a key of this home", async () => {
  const s = await boot({}), keyOf = ({ link }) => link.split("#key=")[1], key = keyOf(s), again = async (given) => { const next = await start({ root: s.root, key: given, argv: ["--keep-key"] }); closing.push(next.close); return next; };
  const next = await again(key);
  assert.equal(keyOf(next), key);
  assert.equal((await request(next.port, { path: "/api/export", headers: { "X-SIA-Key": key } })).status, 200);
  for (const given of ["", "x", `${key}x`, key.replace(/^./, (c) => (c === "0" ? "1" : "0"))]) {
    const other = await again(given);
    assert.match(keyOf(other), /^[0-9a-f]{12}-[\w-]{43}$/);
    assert.notEqual(keyOf(other), given);
  }
});

test("an open tab in a browser", { skip: !CHROME && "there is no Chrome here", concurrency: 4, timeout: 100_000 }, async (t) => {
  /** The page of a newer SIA, in the place of the one that is open. */
  async function update(p, name = "newer") {
    const from = join(tempDir("sia-newer-"), "files"), path = process.env.PATH;
    for (const name of ["server", "src", "test", "tools", "index.html"]) cpSync(join(ROOT, name), join(from, name), { recursive: true });
    writeFileSync(join(from, "index.html"), readFileSync(join(from, "index.html"), "utf8").replace("</head>", `<meta name="page" content="${name}"></head>`));
    await (p.now?.close ?? p.stop)();
    process.env.PATH = `${p.bin}:/usr/bin:/bin`; // the server takes it at its start
    const starts = start({ root: p.root, from, key: p.link.split("#key=")[1], argv: ["--port", String(p.port), "--keep-key"] });
    process.env.PATH = path;
    p.now = await starts;
    closing.push(p.now.close);
  }
  const long = Array.from({ length: 60 }, (_, i) => `Line ${i} of what this is about.`).join("\n\n");
  const is = (name) => `Boolean(document.querySelector("meta[content=${name}]"))`, isNewer = is("newer"), reads = (p) => p.evaluate(`performance.getEntriesByType("resource").filter((e) => e.name.endsWith("/api/desk")).length`);
  /** The tab has asked the server that is there now. */
  const asksIt = async (p) => { const n = await reads(p); await p.until(`performance.getEntriesByType("resource").filter((e) => e.name.endsWith("/api/desk") && e.responseStatus === 200).length > ${n}`); };

  const it = (name, f) => t.test(name, f);
  const see = (p, yes) => p.evaluate(`seen(${yes})`);
  /** The person goes away, and the tab does not load itself again while they are. */
  const stays = async (p, why) => {
    await see(p, false);
    await p.goOn(31_000);
    await asksIt(p);
    await asksIt(p);
    assert.equal(await p.evaluate(isNewer), false, why);
  };

  await Promise.all([it("it loads the newer page once nobody did anything there for a while, and stands as before, with what was written", async () => {
    const p = await open({ hash: "#/i/%235", size: [900, 420], issues: [2, 3, 4, issue(5, { body: long }), 6] });
    await p.click("#own");
    await p.type("The first of the two");
    await update(p);
    await p.goOn(301_000);
    await asksIt(p);
    await asksIt(p);
    assert.equal(await p.evaluate(isNewer), false, "the person writes on in that field when they are back");
    await p.evaluate("document.activeElement.blur()");
    await p.click("text=Read All");
    const height = await p.evaluate("document.documentElement.scrollHeight");
    await p.evaluate("scrollTo(0, 900)");
    await p.goOn(270_000);
    await asksIt(p);
    assert.equal(await p.evaluate(isNewer), false, "the person can still be reading");
    assert.doesNotMatch(await p.says(), /does not answer/, "that another server came is nothing for them");
    await p.goOn(301_000);
    await p.until(isNewer);
    await p.until("scrollY === 900");
    assert.deepEqual([await p.evaluate("document.documentElement.scrollHeight"), await p.evaluate("decodeURIComponent(location.hash)"), await p.evaluate(`document.querySelector("#own").value`)], [height, "#/i/#5", "The first of the two"]);
    await p.evaluate("window.once = true; scrollTo(0, 0)");
    await p.goOn(301_000);
    await asksIt(p);
    await asksIt(p);
    assert.deepEqual(await p.evaluate("[window.once, scrollY]"), [true, 0]);
    await p.evaluate("location.reload()");
    await p.until(`!window.once && document.body.innerText.includes("Read All")`);
    assert.equal(await p.evaluate("scrollY"), 0, "the person loads it again, and it begins anew");
    await p.click("text=Monday");
    assert.equal(await p.ran("answer"), "answer 14 Monday", "and all works as before");
    assert.deepEqual(p.faults.filter((f) => !/ERR_CONNECTION|status of 401/.test(f)), []);
  }),

  it("one that nobody sees loads it at its next look, but for what the person would miss when they are back, and tells what came meanwhile", async () => {
    const HOLDS = `if (history.state?.was) { const asks = fetch, held = new Promise((ok) => (window.reads = ok)); window.fetch = async (...all) => { await held; return asks(...all); }; }`;
    const p = await open({ first: `${AWAY}\n${HOLDS}` });
    await p.click("[data-do=app]");
    await p.click("[data-do=tell]");
    await p.sees("SIA tells you when something waits");
    await update(p);
    await p.click("[data-do=app]");
    await stays(p, "a menu");
    await see(p, true);
    await p.key("Escape");
    await p.key("n");
    await p.until(`document.querySelector("dialog[open]")`);
    await stays(p, "a sheet");
    await see(p, true);
    await p.key("Escape");
    await p.until(`!document.querySelector("dialog[open]")`);
    await p.evaluate(`location.hash = "#/i/%232"`);
    await p.sees("Text 2");
    while (!(await p.says()).includes("Dropped #2")) { await p.goOn(600); await p.key("x"); } // on a busy computer something can have moved just then, and the page takes no key
    await stays(p, "what can still be undone");
    p.script({ items: [QUESTION], handed_up: [{ number: 1, at: "2026-12-14T09:00:00+08:00", by: "keeper", text: "Two programs stand still." }] });
    put(join(p.records, "../channel/inbox.json"), { items: [], n: 1 });
    await p.until("told.length");
    assert.match(await p.ran("order"), /^order drop 2/);
    await p.until(`!document.body.innerText.includes("Undo")`);
    await stays(p, "a notice that they did not see");
    await see(p, true);
    await see(p, false);
    await asksIt(p);
    await asksIt(p);
    assert.equal(await p.evaluate(isNewer), false, "they may be back in a moment");
    await p.goOn(31_000);
    await p.until(isNewer);
    p.script({ items: [QUESTION, { ...QUESTION, number: 15, run: "a-0003", order: "#3" }] });
    put(join(p.records, "../channel/inbox.json"), { items: [], n: 2 });
    const desk = () => request(p.port, { method: "POST", path: "/api/desk", body: {}, headers: { Origin: `http://127.0.0.1:${p.port}`, "Content-Type": "application/json", "X-SIA-Key": p.link.split("#key=")[1] } });
    while (!(await desk()).text.includes("a-0003")) await sleep(100);
    await p.evaluate("reads()");
    await p.until("told.length");
    assert.match(await p.evaluate("told[0].body"), /Order 3/, "that came between the last look of the page before and the first one of this");
  }),

  it("the place in what a finished issue changed is there again once that is read, unless they did something meanwhile", async () => {
    const files = [{ path: "src/a.js", how: "new", plus: 300, minus: 0, diff: `@@ -0,0 +1,300 @@\n${Array.from({ length: 300 }, (_, i) => `+line ${i}`).join("\n")}`, cut: false }];
    const sia = (takes) => ({ items: [QUESTION], changes: { "a-0002": { run: "a-0002", order: "#2", files, more: 0 } }, delayMs: { changes: takes } });
    const p = await open({
      hash: "#/i/%236", size: [900, 600], sia: sia(700), issues: [issue(2, { state: "closed", state_reason: "completed", closed_at: new Date(Date.now() - 3e5).toISOString() }), 3, 4, 5, 6],
      runs: [run(2, 2, "succeeded"), ...[4, 6].map((n) => run(n, n, "failed", { result: "The check failed: 3 tests." })), run(5, 5, "waiting")],
    });
    const again = async (name) => { await p.evaluate("scrollTo(0, 3000)"); await update(p, name); await p.goOn(301_000); await p.until(is(name)); };
    await p.sees("The check failed: 3 tests.");
    await p.evaluate(`location.hash = "#/i/%233"`);
    await p.sees("Text 3");
    await p.evaluate(`location.hash = "#/i/%232"`);
    await p.click("button.file");
    await p.sees("line 299");
    await again("newer");
    await p.until("scrollY === 3000");
    p.script(sia(3000));
    await again("newest");
    await p.sees("Order 2");
    await p.evaluate("history.back()"); // as with the browser's own button, which the page hears of in no other way
    await at(p, "#/i/#3");
    await p.evaluate("history.forward()");
    await p.sees("line 299");
    await asksIt(p);
    assert.equal(await p.evaluate("scrollY < 3000"), true, "they are somewhere else by now");
    await p.evaluate(`location.hash = "#/i/%235"`);
    await p.click("text=Monday");
    await at(p, "#/i/#4"); // the way through what waits goes on too: 6 comes first in it, and they looked at that before
  }),

  it("why a click did nothing is there when they are back, and stays until they go on", async () => {
    const p = await open({
      first: AWAY, hash: "#/p/my-app", lines: [line("default", ["my-app"], { delivers: "copy" })],
      sia: { items: [], bring: { "my-app": { runs: ["a-0001"], no: "Commit your changes first.", takes: 1500 } }, refuse: { service: "SIA did not start: no login." } },
      config: { projects: { "my-app": { repo: "local/my-app", branch: "main", check: ["make"], folder: "/Users/ann/My App", goal: "A calendar." } } },
      issues: [issue(1, { state: "closed", state_reason: "completed", closed_at: new Date(Date.now() - 3e5).toISOString() })], runs: [run(1, 1, "succeeded")],
    });
    await p.sees("Bring It In");
    await update(p);
    await asksIt(p);
    await p.click("text=Bring It In");
    await stays(p, "SIA is still at it");
    await p.sees("Commit your changes first.");
    await stays(p, "why it is not in their folder");
    await see(p, true);
    await p.click("text=Bring It In");
    await p.sees("Bringing It In");
    await p.evaluate(`location.hash = "#/"`);
    await see(p, false);
    await p.goOn(31_000);
    await p.until(`document.querySelector("#notice").innerText.includes("my-app is not in your folder")`);
    p.tell.runs([], false);
    await see(p, true);
    await p.sees("SIA is not running");
    await p.click(".banner [data-do=start]");
    await p.sees("SIA did not start: no login.");
    await stays(p, "why SIA did not start");
    p.tell.runs([], true);
    await p.until(isNewer);
  }),

  it("one that waits for SIA to write an issue loads the newer page all the same, and gets the answer there", async () => {
    const p = await open({ first: AWAY, sia: { items: [], write: { takes: 12_000 } } });
    await update(p);
    await asksIt(p);
    await p.key("n");
    await p.until(`document.activeElement?.id === "asktext"`);
    await p.type("week numbers");
    await p.click("[data-do=write]:not(:disabled)");
    await p.sees("SIA is writing");
    await p.key("Escape");
    await p.until(`!document.querySelector("dialog")`);
    await see(p, false);
    await p.goOn(31_000);
    await p.until(isNewer);
    await see(p, true);
    await p.until(`document.querySelector("[data-do=ask]")`);
    await p.key("n");
    await p.sees("SIA is writing");
    await p.until(`document.querySelector("[data-in=cardTitle]")?.value === "Draft of week numbers"`);
  }),

  it("a project that they began to connect is there when they are back", async () => {
    chooser.does({ path: "/Users/ann/My App" });
    const p = await open({ first: AWAY, issues: [], runs: [], sia: { items: [] } });
    await p.click(".invite [data-do=connect]");
    await p.click("[data-do=connectFolder]");
    await p.click("[data-do=connectHasTests]");
    await p.until(`document.activeElement.id === "connectfield"`);
    await p.goOn(600);
    await p.type("npm test");
    await p.key("Enter");
    await p.sees("What SIA Will Do");
    await p.key("Escape");
    await p.until(`!document.querySelector("dialog")`);
    await update(p);
    await stays(p, "SIA's plan stands in a sheet that is shut");
    await see(p, true);
    await p.click(".invite [data-do=connect]");
    await p.sees("What SIA Will Do");
    await p.click("[data-do=connectNow]");
    await p.sees("my-app is connected, and its tests pass.");
    await p.key("Escape");
    await see(p, false);
    await p.goOn(31_000);
    await p.until(isNewer);
  })]);
});
