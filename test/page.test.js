// The page in a real browser on the real server; only `sia`, `gh` and `claude` are fakes. Skipped where there is no Chrome.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { chmodSync, copyFileSync, existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { CHROME, chrome } from "./chrome.js";
import { put, start, tempDir } from "./start.js";

/** The programs of one test, in a folder of its own. */
function fakes({ sia = {}, claude = null }) {
  const bin = tempDir("sia-fakes-");
  put(join(bin, "node"), `#!/bin/sh\nexec "${process.execPath}" "$@"\n`);
  for (const name of ["sia", ...(claude ? ["claude"] : [])]) copyFileSync(new URL(`./fakes/${name}.cjs`, import.meta.url), join(bin, name));
  for (const name of ["node", "sia", ...(claude ? ["claude"] : [])]) chmodSync(join(bin, name), 0o755);
  put(join(bin, "sia-script.json"), sia);
  if (claude) put(join(bin, "claude-script.json"), { sessionId: "s", exitCode: 0, ...claude });
  return bin;
}
const issue = (number, more = {}) => ({ number, title: `Order ${number}`, body: `Text ${number}`, labels: ["project:my-app"], state: "open", blocked_by: [], opened: new Date(Date.now() - number * 36e5).toISOString(), ...more });
const lock = { project: "my-app", locked_at: "2026-12-14T08:00:00+08:00" };
const QUESTION = { number: 14, kind: "question", run: "a-0005", order: "#5", about: "", text: "Which day starts a week?\n\nMost calendars let one choose.\n\nChoices:\n- Monday\n- Sunday", triage: "" };
const run = (n, order, state, more = {}) => ({ id: `a-${String(n).padStart(4, "0")}`, order: `#${order}`, title: `Order ${order}`, agency: "my-app", category: "line", line: "default", seat: 1, state, started: new Date(Date.now() - 6e5).toISOString(), ended: state === "waiting" ? null : new Date(Date.now() - 3e5).toISOString(), stations: [], ...more });

let browser;
const closing = [];
before(async () => { if (CHROME) browser = await chrome(); });
after(async () => { await browser?.close(); await Promise.all(closing.map((close) => close())); });

/** A home with Orders 2 and 3 up next, 4 not approved, a question about 5, and 6 that failed; its server; and the page of its link. */
async function open({ sia = { items: [QUESTION] }, claude = null, mayApprove, hash = "", runs = [run(5, 5, "waiting"), run(6, 6, "failed", { result: "The check failed: 3 tests." })], size = [1440, 900], config = {}, issues = [2, 3, 4, 5, 6] } = {}) {
  const root = tempDir(), bin = fakes({ sia, claude }), records = join(root, "sia-home/kernel/state"), now = new Date().toISOString();
  put(join(records, "local-queue.json"), { next: 7, prs: {}, issues: Object.fromEntries(issues.map((n) => [n, issue(n)])) });
  put(join(records, "items.json"), Object.fromEntries([2, 3, 5].map((n) => [n, { approved: true, lock }])));
  put(join(root, "live.json"), { generated_at: now, records: "read", window: { start: now, end: now }, agencies: ["sia", "my-app"], seats: [{ id: 1, harness: "cursor", state: "idle", segments: [] }], runs, older_runs: [], orders: runs.map((r) => ({ order: r.order, run: r.id, state: r.state, ended: r.ended })), desk: { asked: {}, alone: [], runs: [], notes: {}, whose: Object.fromEntries(runs.map((r) => [r.id, r.order])) } });
  const path = process.env.PATH;
  process.env.PATH = `${bin}:/usr/bin:/bin`; // the server takes it at its start
  const s = await start({ root, config: { parallel_attempts: 2, github: { kind: "local" }, projects: issues.length ? { "my-app": { repo: "me/my-app", goal: "A calendar for everybody." } } : {}, ...config }, settings: { liveJson: join(root, "live.json"), exportSeconds: 0, siaBin: join(bin, "sia") }, more: mayApprove === undefined ? {} : { mayApprove } }).finally(() => (process.env.PATH = path));
  let up = true;
  s.stop = async () => { if (up) { up = false; await s.close(); } };
  closing.push(s.stop);
  const page = await browser.page();
  await page.size(...size);
  await page.goto(s.link);
  await page.until(`document.querySelector("h1") && !document.querySelector(".intro[role=status]") && document.querySelector("main")`);
  if (hash) await page.evaluate(`location.hash = ${JSON.stringify(hash)}`);
  const says = () => page.evaluate("document.body.innerText"), sees = (text) => page.until(`document.body.innerText.replace(/\\s+/g, " ").includes(${JSON.stringify(text)})`), gone = (text) => page.until(`!document.body.innerText.replace(/\\s+/g, " ").includes(${JSON.stringify(text)})`);
  const calls = () => (existsSync(join(bin, "sia-calls.jsonl")) ? readFileSync(join(bin, "sia-calls.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l).argv.slice(2)).filter((a) => a[0] !== "inbox" && !a.includes("--help")).map((a) => a.join(" ")) : []);
  const ran = async (command) => { for (const end = Date.now() + 15000; !calls().some((c) => c.startsWith(command)); await new Promise((ok) => setTimeout(ok, 50))) if (Date.now() > end) throw new Error(`sia did not get "${command}", only ${JSON.stringify(calls())}`); return calls().find((c) => c.startsWith(command)); };
  return { ...s, ...page, page, bin, records, says, sees, gone, calls, ran, script: (next) => put(join(bin, "sia-script.json"), next) };
}
const at = (p, hash) => p.until(`decodeURIComponent(location.hash) === ${JSON.stringify(hash)}`);

test("the page in a browser", { skip: !CHROME && "there is no Chrome here", concurrency: 6, timeout: 100_000 }, async (t) => {
  const it = (name, f) => t.test(name, f);

  it("the key leaves the address; a click answers, Undo takes it back, a key answers again, and SIA gets it once", async () => {
    const p = await open();
    assert.equal(await p.evaluate("location.hash"), "#/");
    await p.sees("Which day starts a week?");
    await p.click("text=Monday");
    await p.sees("Undo");
    await p.gone("Which day starts a week?");
    await p.click("text=Undo");
    await p.sees("Which day starts a week?");
    assert.deepEqual(p.calls(), [], "nothing was sent");
    await p.evaluate(`location.hash = "#/i/%235"`);
    await p.sees("In your own words".replace("In", "Or in"));
    await p.key("2");
    await p.gone("Which day starts a week?");
    assert.equal(await p.ran("answer"), "answer 14 Sunday");
    await p.gone("Undo");
    assert.deepEqual(p.calls(), ["answer 14 Sunday"]);
    assert.deepEqual(p.faults, []);
  });

  it("what SIA refuses: why, on the page; the issue is back, the words are in their field, and Try Again sends them", async () => {
    const p = await open({ hash: "#/i/%235", sia: { items: [QUESTION], refuse: { answer: "Item 14 is closed already." } } });
    await p.click("#own");
    await p.type("The first of the two, please");
    await p.key("Meta+Enter");
    await at(p, "#/i/#6"); // the next one that waits
    await p.sees("Your answer on #5 did not reach SIA. Item 14 is closed already.");
    await p.evaluate(`location.hash = "#/i/%235"`);
    assert.equal(await p.until(`document.querySelector("#own")?.value`), "The first of the two, please");
    p.script({ items: [QUESTION] });
    await p.click("text=Try Again");
    assert.equal(await p.ran("answer"), "answer 14 The first of the two, please");
    await p.gone("did not reach SIA");
    assert.deepEqual(p.faults.filter((f) => !/status of 502/.test(f)), []);
  });

  it("Undo takes back the move that it names, until that one is sent, and never ends a pause", async () => {
    const p = await open({ hash: "#/i/%232" }), notice = () => p.evaluate(`document.querySelector("#notice").innerText.replace(/\\s+/g, " ")`);
    await p.key("x");
    await p.sees("Dropped #2");
    await p.key("p");
    await p.sees("You paused SIA");
    assert.doesNotMatch(await notice(), /Undo/, "a pause is sent at once");
    await p.key("Meta+z");
    await p.sees("Undone: Dropped #2");
    await p.key("Meta+z");
    await p.sees("Too late to undo.");
    assert.match(await p.says(), /You paused SIA/);
    await p.ran("pause");
    p.script({ items: [QUESTION], refuse: { order: "SIA is updating itself." } });
    await p.key("x");
    await p.hover("#notice .notice");
    assert.match(await notice(), /Dropped #2 .*Undo/);
    await p.sees("Your no on #2 did not reach SIA. SIA is updating itself.");
    assert.doesNotMatch(await notice(), /Undo/, "it is sent, and the notice still stands under the pointer");
    await p.key("Meta+z");
    await p.sees("Nothing to undo. It did not reach SIA");
    assert.deepEqual(p.calls().filter((c) => /pause/.test(c)), ["pause"]);
  });

  it("a server that goes away: since when, and what was clicked meanwhile did not arrive and can be put away", async () => {
    const p = await open();
    await p.sees("Which day starts a week?");
    await p.stop();
    await p.sees("does not answer. What you see is from");
    await p.click("text=Monday");
    await p.sees("Your answer on #5 did not reach SIA. The page's server does not answer. Nothing was sent.");
    await p.sees("Which day starts a week?");
    await p.click("text=Put Away");
    await p.gone("did not reach SIA");
    assert.deepEqual(p.faults.filter((f) => !/ERR_CONNECTION_REFUSED/.test(f)), []);
  });

  it("the keyboard alone: through the rows, into an issue, back, to the views, the menus, the finder and the sheet", async () => {
    const p = await open(), focus = () => p.evaluate("document.activeElement.innerText || document.activeElement.id");
    await p.sees("Which day starts a week?");
    for (const key of ["j", "j"]) await p.key(key);
    assert.match(await focus(), /did not|failed/i);
    await p.key("Enter");
    await p.until(`document.querySelector(".issue")`);
    await p.key("Escape");
    await at(p, "#/");
    for (const key of ["g", "n"]) await p.key(key);
    await p.until(`document.querySelector(".queue")`);
    await p.key("j");
    await p.key("Shift+F10");
    await p.until(`document.querySelector("#pop [role=menu]")`);
    await p.key("ArrowDown");
    assert.match(await focus(), /Keep for Later/);
    await p.key("Enter");
    await p.sees("waits among the suggestions");
    await p.key("Meta+z");
    await p.sees("Undone:");
    await p.key("Meta+k");
    await p.type("lines");
    await p.key("Enter");
    await p.until(`document.querySelector(".lines")`);
    await p.key("?");
    await p.sees("Keyboard Shortcuts");
    await p.key("Escape");
    await p.until(`!document.querySelector("dialog")`);
    await p.key("n");
    await p.type("my words come first");
    assert.equal(await p.until(`document.querySelector("#asktext")?.value`), "my words come first");
    await p.key("Escape");
    await p.until(`!document.querySelector("dialog")`);
    assert.deepEqual([p.calls(), p.faults], [[], []]);
  });

  it("asking, with the leader's help: its draft can be changed, SIA gets it, and its page is found under the new number", async () => {
    const card = JSON.stringify({ kind: "order", repo: "my-app", title: "Show the week number", body: "Beside each week.\n\nDone when: it is there." });
    const p = await open({ claude: { reply: `I wrote it down.\n\n\`\`\`sia-proposal\n${card}\n\`\`\`` } });
    await p.key("n");
    await p.type("I want to see the number of the week.");
    await p.click("text=Let SIA Write It");
    await p.until(`document.querySelector('[data-in=cardTitle]')?.value === "Show the week number"`);
    await p.click("[data-in=cardTitle]");
    await p.type(" in the calendar");
    await p.click("text=Send");
    await p.click("#notice a");
    assert.match(await p.ran("order add"), /--project=my-app --title=Show the week number in the calendar/);
    await p.until(`document.querySelector(".issue")?.innerText.includes("#7")`);
    await p.click("text=Do It…");
    await p.sees(`approve 7`);
    assert.ok(!p.calls().some((c) => c.startsWith("approve")), "the page says no yes of its own");
    assert.deepEqual(p.faults, []);
  });

  it("with the page's yes switched on: Do It puts it in line, and asking starts at once", async () => {
    const p = await open({ mayApprove: true, hash: "#/i/%234" });
    await p.click("text=Do It");
    await p.sees("#4 is up next");
    assert.equal(await p.ran("approve"), "approve 4");
    await p.key("n");
    await p.type("Something new");
    await p.key("Tab");
    await p.key("m"); // the project, by its first letter
    await p.sees("Keep for Later");
    await p.key("Meta+Enter");
    await p.ran("order add");
    assert.equal(await p.ran("approve 7"), "approve 7");
    assert.deepEqual(p.faults, []);
  });

  it("only a person's click counts, and a held key does nothing twice", async () => {
    const p = await open();
    await p.sees("Which day starts a week?");
    await p.evaluate(`[...document.querySelectorAll("[data-do=answer]")].forEach((b) => b.click()); dispatchEvent(new KeyboardEvent("keydown", { key: "p", bubbles: true }))`);
    assert.doesNotMatch(await p.says(), /Undo|You paused/);
    await p.key("p");
    await p.sees("You paused SIA");
    assert.match(await p.ran("pause"), /^pause/);
    await p.click("text=Start Again");
    await p.gone("You paused SIA");
    await p.ran("unpause");
    assert.deepEqual(p.faults, []);
  });

  it("a page without its key is locked and says nothing of the home; the right link opens it", async () => {
    const p = await open(), fresh = await browser.page();
    await fresh.goto(`${p.link.split("#")[0]}#key=wrong`);
    await fresh.until(`document.body.innerText.includes("This Page Is Locked")`);
    assert.doesNotMatch(await fresh.evaluate("document.body.innerText + document.title"), /my-app|week/);
    await fresh.key("n");
    assert.equal(await fresh.evaluate(`document.querySelector("dialog")`), null);
    await fresh.evaluate(`location.hash = ${JSON.stringify(new URL(p.link).hash)}`);
    await fresh.until(`document.body.innerText.includes("Which day starts a week?")`);
    assert.equal(await fresh.evaluate("location.hash"), "#/");
  });

  it("the look follows the system until the person chooses one, which holds after a reload; stopping SIA takes two clicks", async () => {
    const p = await open(), ground = () => p.evaluate("getComputedStyle(document.documentElement).backgroundColor");
    await p.look("light");
    const day = await ground();
    await p.look("dark");
    const night = await ground();
    assert.notEqual(night, day);
    await p.click("[data-do=app]");
    await p.click("text=Light");
    assert.equal(await ground(), day);
    await p.send("Page.reload");
    await p.sees("Which day starts a week?");
    assert.equal(await ground(), day);
    await p.click("[data-do=app]");
    await p.click("text=As the System");
    assert.equal(await ground(), night);
    await p.click("[data-do=app]");
    await p.click("text=Stop SIA");
    await p.sees("All work stops where it is");
    assert.deepEqual(p.calls(), []);
    await p.click("dialog [data-do=stop]");
    await p.sees("SIA stopped");
    assert.deepEqual([p.calls(), p.faults], [["stop"], []]);
  });

  it("a home without a project shows the one command that connects one", async () => {
    const p = await open({ issues: [], runs: [], sia: { items: [] }, hash: "#/" });
    await p.sees("Which project should SIA work on?");
    assert.match(await p.evaluate("document.querySelector('.typed code').innerText"), /sia --home \S+ start$/);
    assert.deepEqual(p.faults, []);
  });

  it("nothing goes over the edge or is cut, at any width, in both looks", async () => {
    const p = await open();
    const tooWide = `(() => { const cut = (e) => { const c = getComputedStyle(e); return c.overflowX === "hidden" && e.scrollWidth > e.clientWidth + 1 && c.textOverflow !== "ellipsis"; };
      return [...document.querySelectorAll("#app *")].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 1 && !e.closest("svg, .sr, .sidebar, .skip") && (r.right > innerWidth + 1 || cut(e)); }).map((e) => e.outerHTML.slice(0, 120)); })()`;
    for (const [w, h] of [[1440, 900], [1024, 768], [768, 1024], [375, 812]]) for (const look of ["light", "dark"]) {
      await p.size(w, h);
      await p.look(look);
      for (const hash of ["#/", "#/projects", "#/p/my-app", "#/next", "#/lines", "#/i/%234", "#/i/%235", "#/i/%236"]) {
        await p.evaluate(`location.hash = "${hash}"`);
        await p.until(`document.querySelector("main h1, .toolbar h1")`);
        assert.deepEqual(await p.evaluate(tooWide), [], `${hash} at ${w} ${look}`);
      }
    }
    assert.deepEqual(p.faults, []);
  });
});
