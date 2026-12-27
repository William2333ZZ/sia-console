import { test } from "node:test";
import assert from "node:assert/strict";
import { streamingText } from "../src/chat.js";

const block = (card) => "```sia-proposal\n" + JSON.stringify(card, null, 2) + "\n```";

test("while streaming, a card being written is hidden and flagged", () => {
  assert.deepEqual(streamingText("你好"), { text: "你好", drafting: false });
  assert.deepEqual(streamingText('我记下了。\n```sia-proposal\n{"kind": "no'), { text: "我记下了。", drafting: true });
  assert.deepEqual(streamingText("我记下了。\n``"), { text: "我记下了。\n", drafting: false });
  assert.deepEqual(streamingText(`a\n${block({ kind: "note", title: "t", body: "b" })}\nb`), { text: "a\n\nb", drafting: false });
  assert.deepEqual(streamingText("```\ncode\n```\nafter"), { text: "```\ncode\n```\nafter", drafting: false });
});
