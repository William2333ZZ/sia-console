// What a finished Run changed: when SIA is asked for it, what is kept of its answers, and what the page gets (server/changes.js).
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { chmodSync, copyFileSync, existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { changesReader } from "../server/changes.js";
import { request } from "./request.js";
import { put, start, tempDir } from "./start.js";

const FILE = { path: "src/app.py", how: "changed", plus: 1, minus: 1, diff: "@@ -1 +1 @@\n-a\n+b", cut: false };
const CHANGE = { run: "a-0002", order: "#2", files: [FILE], more: 0 };
const NOTHING = { files: null, more: 0, why: null };
const COULD_NOT = (why) => ({ ...NOTHING, why: `What changed could not be read: ${why}.` });

// ---------- on the server, with the fake `sia` ----------

const closing = [];
after(() => Promise.all(closing.map((close) => close())));

/** The server on a home whose `sia` is this one. `asked()` is each Run that SIA was asked for. */
async function boot(sia) {
  const bin = tempDir("sia-fakes-");
  put(join(bin, "node"), `#!/bin/sh\nexec "${process.execPath}" "$@"\n`);
  copyFileSync(new URL("./fakes/sia.cjs", import.meta.url), join(bin, "sia"));
  for (const name of ["node", "sia"]) chmodSync(join(bin, name), 0o755);
  put(join(bin, "sia-script.json"), sia);
  const { PATH } = process.env;
  process.env.PATH = `${bin}:/usr/bin:/bin`; // the server takes it at its start
  const s = await start({ settings: { exportSeconds: 0, siaBin: join(bin, "sia") } }).finally(() => (process.env.PATH = PATH));
  closing.push(s.close);
  const calls = () => (existsSync(join(bin, "sia-calls.jsonl")) ? readFileSync(join(bin, "sia-calls.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l).argv.slice(2)) : []);
  return { ask: (body) => request(s.port, { method: "POST", path: "/api/changes", body, headers: { Origin: `http://127.0.0.1:${s.port}`, "Content-Type": "application/json" } }), asked: () => calls().filter(([c]) => c === "changes").map((c) => c.join(" ")) };
}

test("two pages that look at one issue, and one that comes later: SIA is asked once, and all have the whole change", async () => {
  const s = await boot({ changes: { "a-0002": { ...CHANGE, more: 3 } }, delayMs: { changes: 300 } });
  const both = await Promise.all([s.ask({ run: "a-0002" }), s.ask({ run: "a-0002" })]);
  for (const r of [...both, await s.ask({ run: "a-0002" })]) assert.deepEqual([r.status, r.json()], [200, { files: [FILE], more: 3, why: null }]);
  assert.deepEqual(s.asked(), ["changes a-0002 --json"]);
});

test("why there is no change comes with any exit code, and a Kernel that does not know the command is no fault", async () => {
  const none = (why, code) => ({ run: null, order: null, files: [], more: 0, why, code });
  const s = await boot({ changes: { "a-0002": none("Run 2 ended without a change.", 0), "a-0003": none("git diff-tree failed: it is broken", 1), "a-0004": none("There is no Order #4.", 2), "a-0005": "" } });
  for (const [run, why] of [["a-0002", "Run 2 ended without a change."], ["a-0003", "git diff-tree failed: it is broken"], ["a-0004", "There is no Order #4."]]) assert.deepEqual((await s.ask({ run })).json(), { files: [], more: 0, why }, run);
  assert.deepEqual((await s.ask({ run: "a-0005" })).json(), COULD_NOT("SIA answered with something that this page does not know"));
  const old = await boot({ oldChanges: true });
  for (const run of ["a-0002", "a-0002", "a-0003"]) assert.deepEqual((await old.ask({ run })).json(), NOTHING);
  assert.equal(old.asked().length, 1);
});

test("only the name of a Run gets to SIA: no Order, no option and nothing else", async () => {
  const s = await boot({ changes: { "a-0002": CHANGE } });
  for (const run of ["2", "#2", "my-app#2", "--help", "a-", "a-1 --home", "a-0002\n", "A-0002", "", 2, null, ["a-0002"], undefined]) assert.equal((await s.ask({ run })).status, 400, JSON.stringify(run));
  assert.equal((await s.ask("null")).status, 400);
  assert.equal((await s.ask({ run: "a-0002", more: "x".repeat(70_000) })).status, 400, "larger than a page ever asks");
  assert.deepEqual(s.asked(), []);
});

// ---------- the reader by itself ----------

/** The reader with a `sia` that answers each Run as the test says: a value is printed, an Error is how it failed. */
function reader(says = () => CHANGE) {
  const root = tempDir(), bin = put(join(root, "bin/sia"), "#!/bin/sh\n"), asked = [];
  const read = changesReader({ home: root, env: {}, run: async ({ args: [, name] }) => {
    asked.push(name);
    const said = says(name);
    if (said instanceof Error) throw said;
    return typeof said === "string" ? said : JSON.stringify(said);
  } });
  return { asked, read: (name = "a-0002", setup = null) => read({ sia: bin, setup }, name), anotherKernel: () => put(join(root, "kernel/kernels/current.json"), { version: "k2" }) };
}
const failed = (message, more) => Object.assign(new Error(message), { printed: "", ...more });

test("it keeps the changes that were wanted last, and not all of them", async () => {
  const r = reader(), names = Array.from({ length: 50 }, (_, k) => `a-${100 + k}`);
  for (const name of names) await r.read(name);
  await r.read(names[0]);
  await r.read("a-0999");
  assert.equal(r.asked.length, 51);
  await r.read(names[0]);
  assert.equal(r.asked.length, 51, "it was wanted again, so another one went");
  await r.read(names[1]);
  assert.equal(r.asked.at(-1), names[1]);
});

test("what went wrong, and why there is no change, is asked again when a person looks again", async () => {
  let says = failed("sia changes did not finish in 60 seconds", { late: true });
  const r = reader(() => says);
  assert.deepEqual(await r.read(), COULD_NOT("sia changes did not finish in 60 seconds"));
  says = failed("Broken.", { code: 1 });
  assert.deepEqual(await r.read(), COULD_NOT("Broken"));
  says = { ...CHANGE, files: [], why: "Run 2 is not over yet." };
  assert.deepEqual(await r.read(), { files: [], more: 0, why: "Run 2 is not over yet." });
  says = CHANGE;
  assert.deepEqual((await r.read()).files, [FILE]);
  assert.equal(r.asked.length, 4);
});

test("a Kernel that does not know the command is asked once, and again when another one answers for the home", async () => {
  let says = failed("invalid choice: 'changes'", { code: 2 });
  const r = reader(() => says);
  for (const name of ["a-0002", "a-0003"]) assert.deepEqual(await r.read(name), NOTHING);
  assert.equal(r.asked.length, 1);
  says = CHANGE;
  r.anotherKernel();
  assert.deepEqual((await r.read()).files, [FILE]);
});

test("a home that is not set up is not asked", async () => {
  const r = reader();
  assert.deepEqual([await r.read("a-0002", { text: "It lacks a folder." }), r.asked], [NOTHING, []]);
});

test("a file that is not text has no numbers, a new word for what happened stands for a change, and nothing else goes to the page", async () => {
  const r = reader(() => ({ ...CHANGE, files: [{ ...FILE, plus: null, minus: null, diff: null, mode: "x" }, { ...FILE, how: "renamed" }] }));
  assert.deepEqual((await r.read()).files, [{ ...FILE, plus: null, minus: null, diff: null }, FILE]);
});

test("an answer with a part that is not as it should be is not shown", async () => {
  for (const said of ["{}", "[]", "null", "1 file changed", { ...CHANGE, files: null }, { ...CHANGE, more: "3" }, { ...CHANGE, why: 3 }, ...[{ path: 1 }, { plus: "1" }, { minus: -1 }, { diff: 3 }, { cut: null }, { how: null }].map((bad) => ({ ...CHANGE, files: [{ ...FILE, ...bad }] }))]) assert.equal((await reader(() => said).read()).files, null, JSON.stringify(said));
});
