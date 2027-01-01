// How the page gets what SIA writes (src/writer.js), and that nothing of a talk is lost on the way. With a server and a browser it is in write-page.test.js.
import { test } from "node:test";
import assert from "node:assert/strict";
import { door } from "../src/key.js";
import { anew, hears, isFull, nextSaid } from "../src/writer.js";

const DRAFT = { title: "Sort by date", body: "All of it" }, WISH = { text: "Sort it" };
const form = (more = {}) => ({ id: "f", text: "Sort it", project: "my-app", writes: { id: "w-1", at: 0, text: "Sort it" }, ...more });
/** A server that gives these answers one after the other, and then the last one again. An answer is [status, what it says], or null when nobody answers. */
function server(...answers) {
  const asked = [], waits = [];
  const ask = async (url, { body } = {}) => { asked.push(body ? [url, body] : url); const [status, said] = (answers.length > 1 ? answers.shift() : answers[0]) ?? []; if (!status) throw new TypeError("Failed to fetch"); return typeof said === "string" ? new Response(said, { status }) : Response.json(said ?? {}, { status }); };
  return { ask, pause: async (ms) => void waits.push(ms), asked, waits };
}

test("SIA gets the whole talk with what the person said now, and the answer comes with that request", async () => {
  const s = server([200, DRAFT]), talk = [WISH, { question: "By which date?" }];
  assert.deepEqual(await nextSaid(s, form({ talk, line: { id: "website", name: "Website" }, writes: { id: "w-2", at: 0, text: "made" } }), true), DRAFT);
  assert.deepEqual([s.asked, s.waits], [[["/api/write", { id: "w-2", project: "my-app", line: "Website", talk: [...talk, { text: "made" }] }]], []]);
});

test("of its own drafts SIA gets only the last one, and all else as it was said", async () => {
  const s = server([200, DRAFT]), small = { question: "How small?" }, talk = [WISH, { question: "By which date?" }, { text: "made" }, DRAFT, { text: "Smaller" }, small, { text: "10 px" }, { ...DRAFT, body: "Small" }];
  await nextSaid(s, form({ talk, writes: { id: "w-2", at: 0, text: "And red" } }), true);
  assert.deepEqual(s.asked[0][1].talk, [...talk.slice(0, 3), ...talk.slice(4), { text: "And red" }]);
});

test("a talk is full once SIA would not take what comes next: more than 20 entries, or 60 KB of them", () => {
  const says = (n, x) => ({ ...form(), talk: [WISH, ...Array(n - 1).fill([x, { text: "so" }]).flat(), x] });
  assert.deepEqual([says(9, { question: "?" }), says(10, { question: "?" }), says(18, DRAFT), says(19, DRAFT)].map(isFull), [false, true, false, true]);
  const long = (body, reply) => isFull(form({ talk: [WISH, { ...DRAFT, body }], reply }));
  assert.deepEqual([long("x".repeat(59_000)), long("x".repeat(59_000), "y".repeat(1000)), long("€".repeat(20_000))], [false, true, true], "in bytes, with what is in the field");
  assert.equal(isFull(form()), false);
});

test("a new talk begins with everything that the person said in the one before, and with nothing of SIA's but its questions", () => {
  const a = form({ title: "Mine", doneWhen: ["It is sorted"], line: { id: "website", name: "Website" }, talk: [WISH, { question: "By which date?" }, { text: "made" }, DRAFT], reply: "Smaller", own: false, changed: true, why: "It did not answer.", writes: null });
  assert.deepEqual(anew(a), { id: "f", text: "Sort it\n\n> By which date?\n\nmade\n\nSmaller", project: "my-app", title: "Mine", doneWhen: ["It is sorted"], line: a.line });
});

test("what the person pressed on a locked page is over with the server's no, and nothing asks SIA once the page is open again", async () => {
  const asked = [], fetch = async (url) => { asked.push(url); return asked.length > 1 ? Response.json(DRAFT) : Response.json({ error: "This page opens only with its link." }, { status: 401 }); };
  const { ask } = door({ fetch, storage: () => ({ getItem: () => null }), pause: async () => {}, onLock() {}, onOther() {} });
  assert.deepEqual(await nextSaid({ ask, pause: async () => {} }, form(), true), { why: "This page opens only with its link." });
  assert.deepEqual(asked, ["/api/write"]);
});

test("a request that breaks off is not sent again: its answer is asked for until it is there, and so is that of one from before", async () => {
  const s = server(null, [202], null, [202], [200, DRAFT]);
  assert.deepEqual(await nextSaid(s, form(), true), DRAFT);
  assert.deepEqual(s.asked.slice(1), Array(4).fill("/api/write/w-1"));
  const cut = server([200, '{"title": "Sor'], [200, DRAFT]);
  assert.deepEqual([await nextSaid(cut, form(), true), cut.asked.length], [DRAFT, 2]);
  const before = server([202], [200, DRAFT]);
  assert.deepEqual([await nextSaid(before, form()), before.asked], [DRAFT, ["/api/write/w-1", "/api/write/w-1"]]);
});

test("what the server refuses or has no more is said as the reason, and a server that is gone is not waited for without end", async () => {
  assert.deepEqual(await nextSaid(server([409, { error: "Choose another one." }]), form(), true), { why: "Choose another one." });
  assert.deepEqual(await nextSaid(server([404, { error: "It is not there any more." }]), form()), { why: "It is not there any more." });
  const gone = server(null);
  assert.match((await nextSaid(gone, form(), true)).why, /does not answer/);
  assert.ok(gone.waits.reduce((a, b) => a + b) >= 10_000, "a server that begins again needs some seconds");
});

test("a draft of a next step says which issue it comes after and keeps the steps that are left, as the wish does", () => {
  const after = "This is the next step after shop#1, “Show the teas”.", left = "Later, not part of it:\n\n- Paying\n- Mails", form1 = (text) => ({ ...form(), text }), of = (text, said) => { const a = form1(text); hears(a, said); return a.talk.at(-1); };
  assert.equal(of(`A basket.\n\n${after}\n\n${left}`, DRAFT).body, `${after}\n\n${DRAFT.body}\n\n${left}`);
  assert.equal(of(`A basket.\n\n${after}`, DRAFT).body, `${after}\n\n${DRAFT.body}`, "the last step has none after it");
  const own = { ...DRAFT, body: "This is the next step after shop#1, “Show the teas”, and needs its list.\n\n## Later, not part of it\n- Paying" };
  for (const [text, said] of [[`A basket.\n\n${after}\n\n${left}`, own], ["A basket.", DRAFT], [`A basket.\n\n${after}\n\n${left}`, { question: "For whom?" }]]) assert.deepEqual(of(text, said), said);
  const a = form1(`A basket.\n\n${after}\n\n${left}`), asks = (said) => { a.writes = { text: "x" }; hears(a, said); return a.talk.at(-1).body; };
  asks({ question: "For whom?" });
  assert.match(asks(DRAFT), /- Mails$/, "a question comes before the first draft");
  assert.equal(asks(DRAFT), `${after}\n\n${DRAFT.body}`, "they have seen the list, and may have said that they do not want the rest");
});

test("an answer goes on in the talk; with a reason instead, the talk and the words that were sent stay as they were", () => {
  const a = form();
  hears(a, { question: "By which date?" });
  assert.deepEqual([a.talk, a.writes], [[WISH, { question: "By which date?" }], null]);
  Object.assign(a, { reply: " made ", writes: { id: "w-2", at: 0, text: "made" } });
  hears(a, { why: "Its plan is used up." });
  assert.deepEqual([a.talk.length, a.reply, a.why], [2, " made ", "Its plan is used up."]);
  Object.assign(a, { own: true, writes: { id: "w-3", at: 0, text: "made" } });
  hears(a, DRAFT);
  assert.deepEqual([a.talk.slice(2), a.reply, a.why, a.own], [[{ text: "made" }, DRAFT], "", "", false], "the draft is what they see");
});
