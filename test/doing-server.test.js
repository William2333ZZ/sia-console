// What goes on at the stations: when SIA is asked for it, and what is taken from its answer (server/doing.js). With the fake `sia` it is in desk-server.test.js.
import { test } from "node:test";
import assert from "node:assert/strict";
import { chmodSync } from "node:fs";
import { join } from "node:path";
import { doingReader } from "../server/doing.js";
import { put, tempDir } from "./start.js";

const LIVE = { runs: [{ id: "a-0001", state: "running" }] };
const STEP = { does: "reads", about: ["src/app.js"], at: 1000.25 };
const NEWS = { steps: 3, going: [STEP], last: [], since: null, todo: [] };
const answer = (now = NEWS) => JSON.stringify({ at_work: [{ run: "a-0001", station: "Implement", now }] });
const settled = () => new Promise((ok) => setImmediate(ok));

/** The reader with a `sia` that answers when the test says so, and with a time of its own in seconds. */
function reader() {
  const root = tempDir(), bin = join(root, "bin/sia"), asked = [];
  put(bin, "#!/bin/sh\n");
  chmodSync(bin, 0o755);
  let clock = 100, release;
  const read = doingReader({ home: root, env: {}, now: () => clock * 1000, run: ({ args }) => new Promise((ok, fail) => { asked.push(args.join(" ")); release = { ok, fail }; }) });
  return {
    asked,
    read: ({ live = LIVE, setup = null } = {}) => read({ sia: bin, setup }, live),
    says: (out) => (release.ok(out), settled()),
    fails: (code) => (release.fail(Object.assign(new Error("it failed"), { code })), settled()),
    pass: (seconds) => (clock += seconds),
    anotherKernel: () => put(join(root, "kernel/kernels/current.json"), { version: "k2" }),
  };
}

test("it waits for nobody: what was heard last is there at once, and the next answer is there for the next read", async () => {
  const r = reader();
  assert.deepEqual(r.read(), { at: null, runs: {} });
  await r.says(answer());
  assert.deepEqual(r.read(), { at: 100_000, runs: { "a-0001": { steps: 3, going: [{ does: "reads", about: ["src/app.js"], at: 1_000_250 }], last: [], since: null, todo: [] } } });
  assert.deepEqual(r.asked, ["status --json"]);
});

test("it asks at most every ten seconds, and never twice at once", async () => {
  const r = reader();
  r.read();
  await r.says(answer());
  r.pass(9);
  r.read();
  assert.equal(r.asked.length, 1);
  r.pass(1);
  r.read();
  assert.equal(r.asked.length, 2);
  r.pass(25);
  r.read();
  assert.equal(r.asked.length, 2, "the second one still runs");
});

test("it asks nothing while no Run is at work, nothing is known of the Runs, or the home is not set up", () => {
  const r = reader();
  for (const live of [null, {}, { runs: [] }, { runs: [{ id: "a-0001", state: "waiting" }, { id: "a-0002", state: "succeeded" }] }]) r.read({ live });
  r.read({ setup: { text: "It lacks a folder." } });
  assert.deepEqual(r.asked, []);
});

test("a SIA that does not know the command is asked once, and again when another Kernel answers for the home", async () => {
  const r = reader();
  r.read();
  await r.fails(2);
  r.pass(3600);
  assert.deepEqual(r.read(), { at: null, runs: {} });
  assert.equal(r.asked.length, 1);
  r.anotherKernel();
  r.read();
  await r.says(answer());
  assert.deepEqual([r.asked.length, r.read().runs["a-0001"].steps], [2, 3]);
});

test("what went wrong once is asked again after the rest, and nothing old is shown for it", async () => {
  const r = reader();
  r.read();
  await r.says(answer());
  r.pass(10);
  r.read();
  await r.fails(1);
  assert.deepEqual(r.read(), { at: null, runs: {} });
  r.pass(10);
  r.read();
  await r.says(answer());
  assert.equal(r.read().runs["a-0001"].steps, 3);
});

test("what was heard longer than half a minute ago is not what goes on now", async () => {
  const r = reader();
  r.read();
  await r.says(answer());
  r.pass(29);
  assert.equal(r.read({ live: null }).at, 100_000);
  r.pass(1);
  assert.equal(r.read().at, null);
});

test("a Run of which nothing is known is left out, a new word stands for something else, and a list without its state is for later", async () => {
  const r = reader();
  r.read();
  await r.says(answer(null));
  assert.deepEqual(r.read().runs, {});
  r.pass(10);
  r.read();
  await r.says(answer({ steps: 0, going: [{ does: "dreams", about: [], at: null }, { does: "toString", about: [], at: null }], last: [], since: 7, todo: [{ text: "A", state: "done" }, { text: "B", state: "now" }, { text: "C", state: "blocked" }] }));
  const news = r.read().runs["a-0001"];
  assert.deepEqual([news.going.map((x) => x.does), news.since, news.todo.map((x) => x.state)], [["other", "other"], 7000, ["done", "now", "later"]]);
});

test("an answer that it cannot read is no news", async () => {
  const { going, ...without } = NEWS;
  for (const out of ["", "a-0001 implement", "null", "[]", "{}", JSON.stringify({ at_work: [{ run: 1, now: null }] }), answer(without), answer({ ...NEWS, going: [{ ...STEP, about: "src/app.js" }] }), answer({ ...NEWS, since: "10:00" })]) {
    const r = reader();
    r.read();
    await r.says(out);
    assert.deepEqual(r.read(), { at: null, runs: {} }, out);
  }
});
