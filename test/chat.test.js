import { test } from "node:test";
import assert from "node:assert/strict";
import { parseReply, streamingText, PROPOSAL_KINDS, TITLE_MAX } from "../src/chat.js";

const repos = { goalRepo: "William2333ZZ/sia-goal", places: [{ id: "William2333ZZ/sia", name: "William2333ZZ/sia", where: "William2333ZZ/sia", labels: [] }] };
const block = (obj) => "```sia-proposal\n" + (typeof obj === "string" ? obj : JSON.stringify(obj, null, 2)) + "\n```";

test("a reply without a proposal block is returned as it is", () => {
  assert.deepEqual(parseReply("你好。\n\n工厂在跑。", repos), { text: "你好。\n\n工厂在跑。", proposals: [] });
});

test("a note goes to the goal repo with the from-owner label, and the block leaves the text", () => {
  const out = parseReply(`我记下了。\n\n${block({ kind: "note", title: "下周先做安卓转鸿蒙", body: "主人说：下周先做安卓转鸿蒙。" })}`, repos);
  assert.equal(out.text, "我记下了。");
  assert.deepEqual(out.proposals, [
    { kind: "note", repo: "William2333ZZ/sia-goal", where: "William2333ZZ/sia-goal", labels: ["from-owner"], title: "下周先做安卓转鸿蒙", body: "主人说：下周先做安卓转鸿蒙。", status: "open" },
  ]);
});

test("the leader cannot pick the repo or labels of a goal-repo card", () => {
  const [p] = parseReply(block({ kind: "goal", repo: "evil/repo", labels: ["approved"], title: "改目标", body: "把第 2 条提前" }), repos).proposals;
  assert.equal(p.repo, "William2333ZZ/sia-goal");
  assert.deepEqual(p.labels, ["from-owner"]);
  assert.equal(p.status, "open");
});

test("an Order must name a repo on the allowlist", () => {
  const ok = parseReply(block({ kind: "order", repo: "William2333ZZ/sia", title: "t", body: "b" }), repos).proposals[0];
  assert.deepEqual([ok.status, ok.repo, ok.labels], ["open", "William2333ZZ/sia", []]);
  for (const repo of [undefined, "", "evil/repo", "William2333ZZ/sia-goal", " William2333ZZ/sia", "william2333zz/sia", "William2333ZZ/sia --label approved"]) {
    const p = parseReply(block({ kind: "order", repo, title: "t", body: "b" }), repos).proposals[0];
    assert.equal(p.status, "invalid", String(repo));
    assert.ok(p.reason);
  }
});

test("broken cards are kept as invalid with a reason, never as open", () => {
  const cases = [
    "{not json",
    JSON.stringify(["note"]),
    JSON.stringify({ kind: "merge-pr", title: "t", body: "b" }),
    JSON.stringify({ kind: "note", title: "", body: "b" }),
    JSON.stringify({ kind: "note", title: "two\nlines", body: "b" }),
    JSON.stringify({ kind: "note", title: "x".repeat(TITLE_MAX + 1), body: "b" }),
    JSON.stringify({ kind: "note", title: "t", body: "   " }),
    JSON.stringify({ kind: "note", title: "t", body: 42 }),
    JSON.stringify({ kind: "toString", title: "t", body: "b" }),
  ];
  for (const c of cases) {
    const out = parseReply(`看这里\n${block(c)}`, repos);
    assert.equal(out.text, "看这里");
    assert.equal(out.proposals.length, 1, c);
    assert.equal(out.proposals[0].status, "invalid", c);
    assert.match(out.proposals[0].reason, /\S/);
  }
});

test("a card that was cut off is invalid and does not show as text", () => {
  const out = parseReply('好的。\n```sia-proposal\n{"kind": "note", "title": "t"', repos);
  assert.equal(out.text, "好的。");
  assert.equal(out.proposals[0].status, "invalid");
});

test("several cards come out in order; a body may hold a code fence inside the JSON string", () => {
  const out = parseReply(`${block({ kind: "note", title: "a", body: "```\ncode\n```" })}\n中间\n${block({ kind: "goal", title: "b", body: "c" })}`, repos);
  assert.deepEqual(out.proposals.map((p) => [p.kind, p.title, p.status]), [["note", "a", "open"], ["goal", "b", "open"]]);
  assert.equal(out.proposals[0].body, "```\ncode\n```");
  assert.equal(out.text, "中间");
});

test("every kind names a target and a label shown on the card", () => {
  for (const [k, v] of Object.entries(PROPOSAL_KINDS)) {
    assert.ok(["goal", "order"].includes(v.target), k);
    assert.match(v.label, /\S/);
  }
});

test("while streaming, a card being written is hidden and flagged", () => {
  assert.deepEqual(streamingText("你好"), { text: "你好", drafting: false });
  assert.deepEqual(streamingText('我记下了。\n```sia-proposal\n{"kind": "no'), { text: "我记下了。", drafting: true });
  assert.deepEqual(streamingText("我记下了。\n``"), { text: "我记下了。\n", drafting: false });
  assert.deepEqual(streamingText(`a\n${block({ kind: "note", title: "t", body: "b" })}\nb`), { text: "a\n\nb", drafting: false });
  assert.deepEqual(streamingText("```\ncode\n```\nafter"), { text: "```\ncode\n```\nafter", drafting: false });
});
