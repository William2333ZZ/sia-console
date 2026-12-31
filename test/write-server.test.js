// "Let SIA Write It" over HTTP, with the fake `sia`: what SIA is given and what it says, and that no answer gets lost. What a person sees of it is in
// test/write-page.test.js.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { chmodSync, copyFileSync, existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { request } from "./request.js";
import { put, start, tempDir } from "./start.js";

const closing = [];
after(() => Promise.all(closing.map((close) => close())));
const PROJECTS = { github: { kind: "local" }, projects: { "my-app": { repo: "local/my-app" } } }, WISH = [{ text: "Sort the list by date" }];
const lines = (file) => (existsSync(file) ? readFileSync(file, "utf8").trim().split("\n").map((l) => JSON.parse(l)) : []);
const isThere = (pid) => { try { return process.kill(pid, 0); } catch { return false; } };
async function until(check) {
  for (const end = Date.now() + 15_000; !(await check()); await new Promise((ok) => setTimeout(ok, 20))) assert.ok(Date.now() < end, "timed out");
}

/** The server on a home with one project. `given()` is each talk that SIA got, and `calls()` how it was called for that. */
async function boot(sia = {}, { config = PROJECTS, more } = {}) {
  const bin = tempDir("sia-fakes-");
  put(join(bin, "node"), `#!/bin/sh\nexec "${process.execPath}" "$@"\n`);
  copyFileSync(new URL("./fakes/sia.cjs", import.meta.url), join(bin, "sia"));
  for (const name of ["node", "sia"]) chmodSync(join(bin, name), 0o755);
  put(join(bin, "sia-script.json"), sia);
  const { PATH } = process.env;
  process.env.PATH = `${bin}:/usr/bin:/bin`; // the server takes it at its start
  const s = await start({ config, more, settings: { exportSeconds: 0, siaBin: join(bin, "sia") } }).finally(() => (process.env.PATH = PATH));
  closing.push(s.close);
  const answer = async (asks) => { const r = await asks; return [r.status, r.json()]; };
  const write = (more = {}) => answer(request(s.port, { method: "POST", path: "/api/write", body: { id: "a-1", project: "my-app", line: null, talk: WISH, ...more }, headers: { Origin: `http://127.0.0.1:${s.port}`, "Content-Type": "application/json" } }));
  return { ...s, write, written: (id = "a-1") => answer(request(s.port, { path: `/api/write/${id}` })), given: () => lines(join(bin, "sia-writes.jsonl")), calls: () => lines(join(bin, "sia-calls.jsonl")).map((c) => c.argv.slice(2).join(" ")).filter((c) => c.startsWith("order")) };
}

test("SIA gets the talk and whom it is about, and says the next thing: a question or a draft; no word of it stands in a command line", async () => {
  const draft = { title: "The newest first", body: "## What\n\nSorted by date." }, s = await boot({ write: { says: [{ question: "By which date?" }, { ...draft, more: "not for the page" }] } });
  assert.deepEqual(await s.write(), [200, { question: "By which date?" }]);
  const talk = [...WISH, { question: "By which date?" }, { text: "When it was made \u{1F600}" }];
  assert.deepEqual(await s.write({ id: "a-2", project: "sia", line: "website", talk }), [200, draft]);
  assert.deepEqual(s.given().map(({ pid, ...g }) => g), [{ project: "my-app", line: null, talk: WISH }, { project: null, line: "website", talk }], "what is about SIA itself names no project");
  assert.deepEqual(s.calls(), ["order write --project my-app --json", "order write --json"]);
});

test("why SIA cannot write comes in its own words, and what is no answer is said to be none", async () => {
  const s = await boot({ write: { says: [{ why: "The plan of this program is used up until 18:00." }, "Here is your issue:", JSON.stringify({ title: "Only a title" })] } });
  assert.deepEqual(await s.write(), [200, { why: "The plan of this program is used up until 18:00." }]);
  for (const [id, talk] of [["a-2", [...WISH, { question: "?" }, ...WISH]], ["a-3", [...WISH, { question: "?" }, ...WISH, { question: "?" }, ...WISH]]]) assert.deepEqual(await s.write({ id, talk }), [200, { why: "SIA answered with something that this page does not know." }], id);
  assert.deepEqual(await s.write({ id: "a-4", talk: [{ question: "?" }] }), [200, { why: "The talk has to end with what the person says." }]);
  const broken = await boot({ fail: { order: "error: the disk is full" } });
  assert.deepEqual(await broken.write(), [200, { why: "error: the disk is full." }]);
  const slow = await boot({ write: { takes: 5000 } }, { more: { waitMs: 700 } });
  assert.deepEqual(await slow.write(), [200, { why: "SIA did not answer in time." }]);
});

test("a SIA from before this says nothing of it, so the page says that SIA is the older one", async () => {
  const s = await boot({ oldWrite: true });
  assert.deepEqual(await s.write(), [200, { why: "This SIA is older than this page, and cannot write an issue yet. An update of SIA brings that." }]);
});

test("a tab that lost its request gets the answer by the id of it for an hour, and a request that comes twice is one", async () => {
  const s = await boot({ write: { takes: 1000 } }), first = s.write();
  await until(async () => (await s.written())[0] === 202);
  const [again, [status, said]] = await Promise.all([s.write(), first]);
  assert.deepEqual([status, again, await s.written(), s.given().length], [200, [200, said], [200, said], 1]);
  assert.equal((await s.written("a-2"))[0], 404);
  await s.tell({ rests: 3590 });
  assert.equal((await s.written())[0], 200);
  await s.tell({ rests: 20 });
  assert.deepEqual(await s.written(), [404, { error: "What SIA wrote is not there any more. Let SIA write it again." }]);
});

test("two wishes are written at the same time, and each gets its own answer", async () => {
  const s = await boot({ write: { takes: 1500 } }), both = Promise.all(["Bigger letters", "A dark look"].map((text, k) => s.write({ id: `b-${k}`, talk: [{ text }] })));
  await until(() => s.given().length === 2);
  assert.deepEqual([(await s.written("b-0"))[0], (await s.written("b-1"))[0]], [202, 202]);
  assert.deepEqual((await both).map(([, { title }]) => title), ["Draft of Bigger letters", "Draft of A dark look"]);
});

test("what no page sends, and a project that SIA does not have, never get to SIA", async () => {
  const s = await boot();
  for (const more of [{ id: undefined }, { id: "" }, { id: "../a" }, { id: "x".repeat(81) }, { id: 5 }, { project: null }, { line: 5 }, { talk: "x" }, { talk: undefined }]) assert.equal((await s.write(more))[0], 400, JSON.stringify(more));
  assert.deepEqual(await s.write({ talk: [{ text: "x".repeat(70_000) }] }), [400, { error: "This is longer than the page can send. Say it shorter." }]);
  assert.deepEqual(await s.write({ project: "shop" }), [409, { error: "SIA does not work on this project any more. Choose another one." }]);
  assert.deepEqual([s.calls(), (await s.written())[0]], [[], 404]);
});

test("the server ends while SIA writes, and nothing of it goes on", async () => {
  const s = await boot({ write: { takes: 60_000 } }), writes = s.write().catch(() => null);
  await until(() => s.given().length === 1);
  const [{ pid }] = s.given();
  assert.ok(isThere(pid));
  await s.close();
  await writes;
  await until(() => !isThere(pid));
});
