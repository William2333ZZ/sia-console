// What goes on at the stations: when SIA is asked for it, and what is taken from its answer (server/doing.js). With the fake `sia` it is in desk-server.test.js.
import { test } from "node:test";
import assert from "node:assert/strict";
import { chmodSync } from "node:fs";
import { join } from "node:path";
import { doingReader } from "../server/doing.js";
import { put, tempDir } from "./start.js";

const STEP = { does: "reads", about: ["src/app.js"], at: 1000.25 };
const LIVE = { runs: [{ id: "a-0001", state: "running" }] };
const NEWS = { steps: 3, going: [STEP], last: [], since: null, todo: [] };
const answer = (now = NEWS, more = {}) => JSON.stringify({ at_work: [{ run: "a-0001", station: "Implement", now }], ...more });
const PUBLIC = { name: "my-app", repo: "someone/my-app", since: 1798284401.17, why: "someone/my-app is a public repository, so everyone could read what SIA writes there, and SIA writes nothing. If everyone may read what SIA writes there, say so with `sia project public my-app yes`", settled_by: "sia project public my-app yes" };
const SILENT = { name: "other", repo: "someone/other", since: 1798284500, why: "Cannot find out whether someone/other is private. It timed out, so SIA writes nothing there for now", settled_by: "" };
const CLOSED = [{ name: "my-app", repo: "someone/my-app", since: 1798284401170, why: "someone/my-app is a public repository, so everyone could read what SIA writes there, and SIA writes nothing.", settledBy: "project public my-app yes" }];
const FAILED = { name: "my-app", passed: false, says: "It did not pass: exit code 1.", notes: ["SIA took nothing from /me/my-app: that folder is not there any more"], at: 1798284401.17 };
const settled = () => new Promise((ok) => setImmediate(ok));

/** The reader with a `sia` that answers when the test says so, and with a time of its own in seconds. */
function reader() {
  const root = tempDir(), bin = join(root, "bin/sia"), asked = [];
  put(bin, "#!/bin/sh\n");
  chmodSync(bin, 0o755);
  let clock = 100, release;
  const { start, read, again } = doingReader({ home: root, env: {}, now: () => clock * 1000, run: ({ args }) => new Promise((ok, fail) => { asked.push(args.join(" ")); release = { ok, fail }; }) });
  return {
    asked,
    start: ({ setup = null } = {}) => start({ sia: bin, setup }),
    again: () => again({ sia: bin, setup: null }),
    read: ({ live = LIVE, setup = null } = {}) => read({ sia: bin, setup }, live),
    says: (out) => (release.ok(out), settled()),
    fails: (code) => (release.fail(Object.assign(new Error("it failed"), { code })), settled()),
    pass: (seconds) => (clock += seconds),
    anotherKernel: () => put(join(root, "kernel/kernels/current.json"), { version: "k2" }),
  };
}

test("it waits for nobody: what was heard last is there at once, and the next answer is there for the next read", async () => {
  const r = reader();
  assert.deepEqual(r.read(), { at: null, runs: {}, closed: null, tests: null, held: null }, "which projects are closed is not known, and that is not none");
  await r.says(answer());
  assert.deepEqual(r.read(), { at: 100_000, runs: { "a-0001": { steps: 3, going: [{ does: "reads", about: ["src/app.js"], at: 1_000_250 }], last: [], since: null, todo: [] } }, closed: [], tests: null, held: null });
  assert.deepEqual(r.asked, ["status --json"]);
});

test("at the start it asks before anybody reads, and tells when that is over: also when it cannot ask, and when that goes wrong", async () => {
  const r = reader();
  let over = false;
  r.start().then(() => (over = true));
  await settled();
  r.read();
  assert.deepEqual([r.asked, over], [["status --json"], false]);
  await r.says(answer(null, { closed_projects: [PUBLIC] }));
  assert.deepEqual([over, r.read().closed, r.asked.length], [true, CLOSED, 1]);
  await reader().start({ setup: { text: "It lacks a folder." } });
  const broken = reader(), end = broken.start();
  await broken.fails(1);
  await end;
  assert.equal(broken.read().closed, null);
});

test("while a Run is at work it asks at most every ten seconds, and never twice at once", async () => {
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

test("while none is, or nothing is known of the Runs, it asks at once and then once a minute", async () => {
  for (const live of [null, {}, { runs: [] }, { runs: [{ id: "a-0001", state: "waiting" }, { id: "a-0002", state: "succeeded" }] }]) {
    const r = reader();
    r.read({ live });
    assert.equal(r.asked.length, 1);
    await r.says(answer());
    r.pass(59);
    r.read({ live });
    assert.equal(r.asked.length, 1, JSON.stringify(live));
    r.pass(1);
    r.read({ live });
    assert.equal(r.asked.length, 2);
  }
});

test("when a Run starts, it asks ten seconds after the last time and not at the end of the minute", async () => {
  const r = reader(), none = { live: { runs: [] } };
  r.read(none);
  await r.says(answer());
  r.pass(9);
  r.read();
  assert.equal(r.asked.length, 1);
  r.pass(1);
  r.read(none);
  assert.equal(r.asked.length, 1);
  r.read();
  assert.equal(r.asked.length, 2);
});

test("it asks nothing while the home is not set up", () => {
  const r = reader();
  r.read({ setup: { text: "It lacks a folder." } });
  assert.deepEqual(r.asked, []);
});

test("a SIA that does not know the command is asked once, and again when another Kernel answers for the home", async () => {
  const r = reader();
  r.read();
  await r.fails(2);
  r.pass(3600);
  assert.deepEqual(r.read(), { at: null, runs: {}, closed: [], tests: null, held: null });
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
  assert.deepEqual(r.read(), { at: null, runs: {}, closed: [], tests: null, held: null });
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
  assert.equal(r.read().at, 100_000);
  r.pass(1);
  assert.equal(r.read().at, null);
});

test("the projects of which SIA takes no issues: since when, why, and the command that ends it, which the reason does not tell a second time", async () => {
  const r = reader();
  r.read();
  await r.says(answer(null, { closed_projects: [PUBLIC, SILENT] }));
  assert.deepEqual(r.read().closed, [...CLOSED, { name: "other", repo: "someone/other", since: 1798284500000, why: SILENT.why, settledBy: "" }]);
  r.pass(10);
  r.read();
  await r.says(answer(null, { closed_projects: [] }));
  assert.deepEqual(r.read().closed, []);
});

test("the projects whose tests did not pass yet: what SIA found and when; one that nobody tried is among them, and a SIA without the list says nothing", async () => {
  const r = reader();
  r.read();
  await r.says(answer(null, { tests_to_pass: [FAILED, { name: "other", passed: null, says: "", notes: [], at: 1798284500 }] }));
  assert.deepEqual(r.read().tests, [{ name: "my-app", passed: false, says: "It did not pass: exit code 1.", notes: FAILED.notes, at: 1798284401170 }, { name: "other", passed: null, says: "", notes: [], at: 1798284500000 }]);
  r.pass(3600);
  r.read();
  await r.fails(1);
  assert.equal(r.read().tests.length, 2, "that holds until SIA says otherwise");
  r.pass(10);
  r.read();
  await r.says(answer(null, { tests_to_pass: [] }));
  assert.deepEqual(r.read().tests, []);
  r.anotherKernel();
  r.pass(60);
  r.read();
  await r.says(answer(null));
  assert.equal(r.read().tests, null);
});

test("the programs that get no new work: why, until when, and the command that changes it; that holds as the other two do", async () => {
  const LOGIN = { name: "cursor", label: "Cursor", kind: "login", why: "The login of Cursor does not work", until: null, settled_by: "sia cursor-login" };
  const r = reader();
  r.read();
  await r.says(answer(null, { held_programs: [LOGIN, { ...LOGIN, name: "codex", kind: "quota", until: 1798284500.5, settled_by: "" }] }));
  const HELD = [{ name: "cursor", kind: "login", why: "The login of Cursor does not work", until: null, settledBy: "cursor-login" }, { name: "codex", kind: "quota", why: "The login of Cursor does not work", until: 1798284500500, settledBy: "" }];
  assert.deepEqual(r.read().held, HELD);
  r.pass(3600);
  r.read();
  await r.fails(1);
  assert.deepEqual(r.read().held, HELD, "that holds until SIA says otherwise");
  r.pass(10);
  r.read();
  await r.says(answer(null));
  assert.equal(r.read().held, null, "a SIA without the list says nothing");
  for (const wrong of [{ until: "18:00" }, { why: null }, { settled_by: "rm -r ~" }, { settled_by: undefined }]) {
    r.pass(60);
    r.read();
    await r.says(answer(null, { held_programs: [{ ...LOGIN, ...wrong }] }));
    assert.equal(r.read().held, null, JSON.stringify(wrong));
  }
});

test("after something was done it asks at once, and not a second time beside a question that goes on", async () => {
  const r = reader();
  r.read();
  await r.says(answer(null, { tests_to_pass: [FAILED] }));
  let over = false;
  r.again().then(() => (over = true));
  await settled();
  assert.deepEqual([r.asked.length, over], [2, false]);
  r.again();
  await settled();
  assert.equal(r.asked.length, 2, "what goes on may have looked before it was done");
  await r.says(answer(null, { tests_to_pass: [FAILED] }));
  await settled();
  assert.deepEqual([r.asked.length, over], [3, true]);
  await r.says(answer(null, { tests_to_pass: [] }));
  assert.deepEqual(r.read().tests, []);
});

test("that a project is closed holds until SIA says otherwise: not for a while alone, and not when it cannot answer once", async () => {
  const r = reader();
  r.read();
  await r.says(answer(null, { closed_projects: [PUBLIC] }));
  r.pass(3600);
  assert.deepEqual(r.read(), { at: null, runs: {}, closed: CLOSED, tests: null, held: null });
  await r.fails(1);
  assert.deepEqual(r.read().closed, CLOSED);
  r.pass(10);
  r.read();
  await r.fails(2);
  assert.deepEqual(r.read().closed, [], "a SIA that does not know the command says nothing of it");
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
  for (const out of ["", "a-0001 implement", "null", "[]", "{}", JSON.stringify({ at_work: [{ run: 1, now: null }] }), answer(without), answer({ ...NEWS, going: [{ ...STEP, about: "src/app.js" }] }), answer({ ...NEWS, since: "10:00" }),
    ...[{ since: null }, { since: "4 days" }, { why: undefined }, { settled_by: undefined }, { settled_by: null }, { settled_by: "rm -r ~" }].map((wrong) => answer(null, { closed_projects: [{ ...PUBLIC, ...wrong }] })), answer(null, { closed_projects: null }), ...[{ passed: "no" }, { says: null }, { at: null }, { name: undefined }].map((wrong) => answer(null, { tests_to_pass: [{ ...FAILED, ...wrong }] }))]) {
    const r = reader();
    r.read();
    await r.says(out);
    assert.deepEqual(r.read(), { at: null, runs: {}, closed: null, tests: null, held: null }, out);
  }
});
