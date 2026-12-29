// Opens the page in a real browser on the real server; only `sia`, `gh` and `claude` are fakes. For the tests of what a click does.
import { before, after } from "node:test";
import { chmodSync, copyFileSync, existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { CHROME, chrome } from "./chrome.js";
import { put, start, tempDir } from "./start.js";
import { asSiaAsks } from "./page-state.js";

/** The programs of one test, in a folder of its own. */
function fakes({ sia = {}, claude = null, gh = null }) {
  const bin = tempDir("sia-fakes-"), more = [...(claude ? ["claude"] : []), ...(gh ? ["gh"] : [])];
  put(join(bin, "node"), `#!/bin/sh\nexec "${process.execPath}" "$@"\n`);
  for (const name of ["sia", ...more]) copyFileSync(new URL(`./fakes/${name}.cjs`, import.meta.url), join(bin, name));
  for (const name of ["node", "sia", ...more]) chmodSync(join(bin, name), 0o755);
  put(join(bin, "sia-script.json"), sia);
  if (gh) put(join(bin, "gh-script.json"), gh);
  if (claude) put(join(bin, "claude-script.json"), { sessionId: "s", exitCode: 0, ...claude });
  return bin;
}
export const issue = (number, more = {}) => ({ number, title: `Order ${number}`, body: `Text ${number}`, labels: ["project:my-app"], state: "open", blocked_by: [], opened: new Date(Date.now() - number * 36e5).toISOString(), ...more });
const lock = { project: "my-app", locked_at: "2026-12-14T08:00:00+08:00" };
export const QUESTION = { number: 14, kind: "question", run: "a-0005", order: "#5", about: "", text: asSiaAsks("Which day starts a week?\n\nMost calendars let one choose.\n\nChoices:\n- Monday\n- Sunday"), triage: "", marked: true };
export const run = (n, order, state, more = {}) => ({ id: `a-${String(n).padStart(4, "0")}`, order: `#${order}`, title: `Order ${order}`, agency: "my-app", category: "line", line: "default", seat: 1, state, started: new Date(Date.now() - 6e5).toISOString(), ended: state === "waiting" ? null : new Date(Date.now() - 3e5).toISOString(), stations: [], ...more });

export let browser;
const closing = [];
before(async () => { if (CHROME) browser = await chrome(); });
after(async () => { await browser?.close(); await Promise.all(closing.map((close) => close())); });

const STATIONS = [["implement", "agent"], ["review", "reviewer"], ["check", "kernel"], ["land", "kernel"]].map(([id, by]) => ({ id, station: id, by, back: null }));
/** A Line as the data has it: line("default", ["my-app"]). */
export const line = (name, agencies, more = {}) => ({ name, copy: null, agencies, delivers: "merge", picks: false, keeper_approves: false, kernel_approves: false, triage_approves: [], purpose: "", stations: STATIONS, ...more });

/** `issues`: numbers, or what issue() gave. A home with Orders 2 and 3 up next, 4 not approved, a question about 5, and 6 that failed; its server; and the page of its link. `goal`: SIA's own, as the data has it. `kept`: more of SIA's records, by the name of the file. `machine`: what the computer says of itself (start.js), and `hour`: what was measured in the steps before now, [[processor, sia, memory], …]. */
export async function open({ sia = { items: [QUESTION] }, claude = null, gh = null, waitMs, hash = "", runs = [run(5, 5, "waiting"), run(6, 6, "failed", { result: "The check failed: 3 tests." })], size = [1440, 900], config = {}, lines, goal, kept = {}, issues = [2, 3, 4, 5, 6], first = "", machine, hour } = {}) {
  const root = tempDir(), bin = fakes({ sia, claude, gh }), records = join(root, "sia-home/kernel/state"), now = new Date().toISOString();
  /** What SIA's records say now. A test changes them under the open page. */
  const tell = { issues: (all) => put(join(records, "local-queue.json"), { next: 7, prs: {}, issues: Object.fromEntries(all.map((n) => (n.number ? [n.number, n] : [n, issue(n)]))) }),
    runs: (all, running, refused = null, more = {}) => put(join(root, "live.json"), { generated_at: new Date().toISOString(), running, refused, records: "read", window: { start: now, end: now }, agencies: ["sia", "my-app"], seats: [{ id: 1, harness: "cursor", state: "idle", segments: [] }], lines, runs: all, older_runs: [], orders: all.map((r) => ({ order: r.order, run: r.id, state: r.state, ended: r.ended })), desk: { asked: {}, alone: [], runs: [], notes: {}, goal, whose: Object.fromEntries(all.map((r) => [r.id, r.order])) }, ...more }) };
  tell.issues(issues);
  tell.runs(runs);
  put(join(records, "items.json"), Object.fromEntries([2, 3, 5].map((n) => [n, { approved: true, lock }])));
  for (const [name, data] of Object.entries(kept)) put(join(records, name), data);
  if (hour) put(join(root, "state/meters.json"), { last: Math.floor(Date.now() / 10_000) - 2, steps: hour });
  const path = process.env.PATH;
  process.env.PATH = `${bin}:/usr/bin:/bin`; // the server takes it at its start
  const s = await start({ root, config: { parallel_attempts: 2, github: { kind: "local" }, projects: issues.length ? { "my-app": { repo: "me/my-app", goal: "A calendar for everybody." } } : {}, ...config }, settings: { liveJson: join(root, "live.json"), exportSeconds: 0, siaBin: join(bin, "sia") }, more: { waitMs, machine } }).finally(() => (process.env.PATH = path));
  let up = true;
  s.stop = async () => { if (up) { up = false; await s.close(); } };
  closing.push(s.stop);
  const page = await browser.page();
  if (first) await page.send("Page.addScriptToEvaluateOnNewDocument", { source: first });
  await page.size(...size);
  await page.goto(s.link);
  await page.until(`document.querySelector("h1") && !document.querySelector(".intro[role=status]") && document.querySelector("main")`);
  // Comes back once the page has gone there: on a busy computer a key pressed right after it would come before that
  if (hash) await page.evaluate(`new Promise((ok) => { const from = location.hash; location.hash = ${JSON.stringify(hash)}; location.hash === from ? ok() : addEventListener("hashchange", () => setTimeout(ok), { once: true }); })`);
  const says = () => page.evaluate("document.body.innerText"), sees = (text) => page.until(`document.body.innerText.replace(/\\s+/g, " ").includes(${JSON.stringify(text)})`), gone = (text) => page.until(`!document.body.innerText.replace(/\\s+/g, " ").includes(${JSON.stringify(text)})`);
  const heard = () => (existsSync(join(bin, "sia-calls.jsonl")) ? readFileSync(join(bin, "sia-calls.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l).argv.slice(2)) : []), READS = ["inbox", "status", "changes"];
  /** What SIA was told to do, and how often it was only asked this. */
  const calls = () => heard().filter((a) => !READS.includes(a[0]) && !a.includes("--help")).map((a) => a.join(" ")), asked = (command) => heard().filter((a) => a[0] === command).map((a) => a.join(" "));
  const ran = async (command) => { for (const end = Date.now() + 15000; !calls().some((c) => c.startsWith(command)); await new Promise((ok) => setTimeout(ok, 50))) if (Date.now() > end) throw new Error(`sia did not get "${command}", only ${JSON.stringify(calls())}`); return calls().find((c) => c.startsWith(command)); };
  return { ...s, ...page, page, bin, records, says, sees, gone, calls, asked, ran, tell, script: (next) => put(join(bin, "sia-script.json"), next) };
}
export const at = (p, hash) => p.until(`decodeURIComponent(location.hash) === ${JSON.stringify(hash)}`);
