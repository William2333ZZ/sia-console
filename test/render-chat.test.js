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

test("an empty chat invites the owner to talk; a page opened without the server says how to start it", () => {
  assert.match(renderChatLog({ available: true, messages: [] }), /还没有对话/);
  const off = renderChatLog({ available: false, messages: [] });
  assert.match(off, /npm start/);
  assert.doesNotMatch(off, /<button/);
});

test("messages show who said it, the clock time and the text, escaped", () => {
  const html = renderChatLog({ available: true, messages: [owner(evil), leader(`回答 ${evil}`)] });
  assert.ok(!html.includes("<img"));
  assert.equal(html.match(/&lt;img/g).length, 2);
  assert.match(html, /class="msg msg-owner"[\s\S]*?<b>你<\/b>[\s\S]*?16:30/);
  assert.match(html, /class="msg msg-leader"[\s\S]*?<b>leader<\/b>/);
});

test("a leader message that failed says why", () => {
  const html = renderChatLog({ available: true, messages: [leader("", [], { error: `leader 没回上来：${evil}` })] });
  assert.match(html, /class="msg msg-leader has-error"/);
  assert.match(html, /leader 没回上来：&lt;img/);
});

test("an open card shows exactly what will be filed and where, and the two buttons", () => {
  const html = renderChatLog({ available: true, messages: [leader("看一下", [card("open", { title: evil, body: evil })])] });
  assert.match(html, /提议 · Order/);
  assert.match(html, /William2333ZZ\/sia/);
  assert.equal(html.match(/&lt;img/g).length, 2, "title and body, escaped");
  assert.match(html, /不点就不会提交/);
  assert.match(html, /先经过批准才开工/);
  assert.deepEqual(buttons(html), ['<button type="button" class="btn btn-primary" data-file="p-1">', '<button type="button" class="btn" data-discard="p-1">']);
});

test("a note card names the goal repo label", () => {
  const html = renderChatLog({ available: true, messages: [leader("", [card("open", { kind: "note", repo: "William2333ZZ/sia-goal", labels: ["from-owner"] })])] });
  assert.match(html, /提议 · 给 leader 的备注/);
  assert.match(html, /from-owner/);
  assert.doesNotMatch(html, /先经过批准才开工/);
});

test("a card being filed has its buttons disabled; a failed filing shows the reason and the buttons again", () => {
  const busy = renderChatLog({ available: true, messages: [leader("", [card("open")])], busyCards: new Set(["p-1"]) });
  assert.equal(buttons(busy).length, 2);
  assert.ok(buttons(busy).every((b) => b.includes(" disabled")));
  assert.match(busy, /正在处理/);
  const failed = renderChatLog({ available: true, messages: [leader("", [card("open", { error: "HTTP 502" })])] });
  assert.match(failed, /没提交成功：HTTP 502/);
  assert.equal(buttons(failed).length, 2);
});

test("filed, discarded and invalid cards have no buttons and say what happened in words", () => {
  const filed = renderChatLog({ available: true, messages: [leader("", [card("filed", { url: "https://github.com/William2333ZZ/sia/issues/42", number: 42 })])] });
  assert.deepEqual(buttons(filed), []);
  assert.match(filed, /已提交/);
  assert.match(filed, /<a href="https:\/\/github.com\/William2333ZZ\/sia\/issues\/42"[^>]*>#42<\/a>/);
  const sneaky = renderChatLog({ available: true, messages: [leader("", [card("filed", { url: "javascript:alert(1)", number: 1 })])] });
  assert.doesNotMatch(sneaky, /<a /);
  const gone = renderChatLog({ available: true, messages: [leader("", [card("discarded")])] });
  assert.deepEqual(buttons(gone), []);
  assert.match(gone, /已放弃，没有提交/);
  const bad = renderChatLog({ available: true, messages: [leader("", [{ id: "p-2", status: "invalid", reason: `仓库 ${evil} 不在允许的名单里` }])] });
  assert.deepEqual(buttons(bad), []);
  assert.match(bad, /不能提交：仓库 &lt;img/);
});

test("while the leader answers, its words appear as they come; a card being written is announced, not shown raw", () => {
  assert.equal(renderChatPending(null), "");
  assert.match(renderChatPending({ raw: "" }), /正在看目标、issue 和工厂状态/);
  const html = renderChatPending({ raw: `好的，${evil}` });
  assert.match(html, /好的，&lt;img/);
  assert.match(html, /class="caret"/);
  const drafting = renderChatPending({ raw: '我记下了。\n```sia-proposal\n{"kind":' });
  assert.match(drafting, /正在写一张提议卡/);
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
