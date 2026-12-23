import { test } from "node:test";
import assert from "node:assert/strict";
import { renderChatLog, renderChatPending } from "../src/render.js";
import { applyChatEvent, replaceCard } from "../src/chat.js";

const evil = `<img src=x onerror="alert(1)">&'`;
const AT = "2026-12-11T16:30:05+08:00";
const owner = (text) => ({ id: "m1", role: "owner", at: AT, text });
const leader = (text, proposals = [], extra = {}) => ({ id: "m2", role: "leader", at: AT, text, proposals, ...extra });
const card = (status, extra = {}) => ({ id: "p-1", kind: "order", repo: "William2333ZZ/sia", labels: [], title: "给时间线加图例", body: "做什么：图例\n验收：看得到", status, ...extra });
const buttons = (html) => [...html.matchAll(/<button\b[^>]*>/g)].map((m) => m[0]);

test("an empty chat invites the owner to talk; a page that only shows says where the chat is", () => {
  assert.match(renderChatLog({ available: true, messages: [] }), /No messages yet\./);
  const off = renderChatLog({ available: false, messages: [] });
  assert.match(off, /This page only shows what SIA does\. The owner of this SIA talks to the leader on their own computer\./);
  assert.doesNotMatch(off, /<button|npm start/);
});

test("messages show who said it, the clock time and the text, escaped", () => {
  const html = renderChatLog({ available: true, messages: [owner(evil), leader(`回答 ${evil}`)] });
  assert.ok(!html.includes("<img"));
  assert.equal(html.match(/&lt;img/g).length, 2);
  assert.match(html, /<li class="msg is-owner">[\s\S]*?<b class="msg-who">You<\/b>[\s\S]*?16:30/);
  assert.match(html, /<li class="msg is-leader">[\s\S]*?<b class="msg-who">Leader<\/b>/);
});

test("a leader message that failed says why", () => {
  const html = renderChatLog({ available: true, messages: [leader("", [], { error: `leader did not reply: ${evil}` })] });
  assert.match(html, /<li class="msg is-leader">[\s\S]*<p class="err">leader did not reply: &lt;img/);
});

test("an open card shows exactly what will be filed and where, and the two buttons", () => {
  const html = renderChatLog({ available: true, messages: [leader("看一下", [card("open", { title: evil, body: evil })])] });
  assert.match(html, /Proposal · Order/);
  assert.match(html, /William2333ZZ\/sia/);
  assert.equal(html.match(/&lt;img/g).length, 2, "title and body, escaped");
  assert.match(html, /Nothing is filed until you click\./);
  assert.match(html, /An Order still needs approval before work starts\./);
  assert.deepEqual(buttons(html), ['<button type="button" class="btn small primary" data-file="p-1">', '<button type="button" class="btn small" data-discard="p-1">']);
});

test("a note card names the goal repo label", () => {
  const html = renderChatLog({ available: true, messages: [leader("", [card("open", { kind: "note", repo: "William2333ZZ/sia-goal", labels: ["from-owner"] })])] });
  assert.match(html, /Proposal · Note for leader/);
  assert.match(html, /from-owner/);
  assert.doesNotMatch(html, /needs approval before work starts/);
});

test("a card being filed has its buttons disabled; a failed filing shows the reason and the buttons again", () => {
  const busy = renderChatLog({ available: true, messages: [leader("", [card("open")])], busyCards: new Set(["p-1"]) });
  assert.equal(buttons(busy).length, 2);
  assert.ok(buttons(busy).every((b) => b.includes(" disabled")));
  assert.match(busy, /Working…/);
  const failed = renderChatLog({ available: true, messages: [leader("", [card("open", { error: "HTTP 502" })])] });
  assert.match(failed, /Not filed: HTTP 502/);
  assert.equal(buttons(failed).length, 2);
});

test("filed, discarded and invalid cards have no buttons and say what happened in words", () => {
  const filed = renderChatLog({ available: true, messages: [leader("", [card("filed", { url: "https://github.com/William2333ZZ/sia/issues/42", number: 42 })])] });
  assert.deepEqual(buttons(filed), []);
  assert.match(filed, /<span aria-hidden="true">✓<\/span><span>Filed<\/span>/);
  assert.match(filed, /<a class="prop-link" href="https:\/\/github.com\/William2333ZZ\/sia\/issues\/42"[^>]*>William2333ZZ\/sia#42<\/a>/);
  const sneaky = renderChatLog({ available: true, messages: [leader("", [card("filed", { url: "javascript:alert(1)", number: 1 })])] });
  assert.doesNotMatch(sneaky, /<a /);
  const gone = renderChatLog({ available: true, messages: [leader("", [card("discarded")])] });
  assert.deepEqual(buttons(gone), []);
  assert.match(gone, /<span>Discarded<\/span><\/span><span class="hint">Not filed\.<\/span>/);
  const bad = renderChatLog({ available: true, messages: [leader("", [{ id: "p-2", status: "invalid", reason: `repo ${evil} is not on the allowed list` }])] });
  assert.deepEqual(buttons(bad), []);
  assert.match(bad, /<span>Cannot be filed<\/span>[\s\S]*This card is malformed: repo &lt;img/);
});

test("while the leader answers, its words appear as they come; a card being written is announced, not shown raw", () => {
  assert.equal(renderChatPending(null), "");
  assert.match(renderChatPending({ raw: "" }), /Reading the factory's state…/);
  const html = renderChatPending({ raw: `好的，${evil}` });
  assert.match(html, /好的，&lt;img/);
  assert.match(html, /class="caret"/);
  const drafting = renderChatPending({ raw: '我记下了。\n```sia-proposal\n{"kind":' });
  assert.match(drafting, /Writing a proposal card…/);
  assert.doesNotMatch(drafting, /sia-proposal|kind/);
});

test("the reply stream adds the owner's message, grows the pending text, then settles into the leader's message", () => {
  let s = { messages: [], pending: { raw: "" } };
  s = applyChatEvent(s, { type: "owner", message: owner("在吗") });
  s = applyChatEvent(s, { type: "delta", text: "在" });
  s = applyChatEvent(s, { type: "delta", text: "。" });
  assert.deepEqual(s.pending, { raw: "在。" });
  s = applyChatEvent(s, { type: "done", message: leader("在。") });
  assert.deepEqual([s.messages.map((m) => m.text), s.pending], [["在吗", "在。"], null]);
  assert.equal(applyChatEvent(s, { type: "mystery" }), s);
});

test("a card answer from the server replaces that card only", () => {
  const msgs = [leader("a", [card("open"), { ...card("open"), id: "p-2" }])];
  const out = replaceCard(msgs, card("filed", { url: "u" }));
  assert.deepEqual(out[0].proposals.map((p) => [p.id, p.status]), [["p-1", "filed"], ["p-2", "open"]]);
  assert.equal(msgs[0].proposals[0].status, "open", "the input is not changed");
});

test("a card's body is all there, long or short, set for reading; and a card says what a click does", () => {
  const body = `## What\n${"很长的一行 ".repeat(200)}\n\n\`\`\`\nnpm test\n\`\`\``;
  const html = renderChatLog({ available: true, messages: [leader("", [card("open", { body, where: "o/r" })])] });
  const shown = /<div class="prop-body">([\s\S]*?)<\/div>/.exec(html)[1];
  assert.equal(shown.replace(/<\/?(b|code)>/g, ""), body);
  assert.match(html, /"File on GitHub" opens this issue in o\/r\. Nothing is filed until you click\./);
});
