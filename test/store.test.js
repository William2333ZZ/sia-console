import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, readFileSync, readdirSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadChat, saveChat, emptyChat, step } from "../server/store.js";

const dir = () => mkdtempSync(join(tmpdir(), "sia-chat-"));
const owner = (id, text) => ({ id, role: "owner", at: "2026-12-11T16:30:00+08:00", text });
const leader = (id, text, proposals = []) => ({ id, role: "leader", at: "2026-12-11T16:30:05+08:00", text, proposals });
const card = (id, status) => ({ id, kind: "note", repo: "o/goal", labels: ["from-owner"], title: "t", body: "b", status });

test("no transcript yet is an empty chat with no session", () => {
  assert.deepEqual(loadChat(join(dir(), "chat.json")), emptyChat());
});

test("a saved chat loads back the same, written privately and without leftovers", () => {
  const d = dir();
  const file = join(d, "state", "chat.json");
  const chat = { version: 1, sessionId: "0b7f3a6e-1c2d-4e5f-8a9b-0c1d2e3f4a5b", messages: [owner("m1", "你好"), leader("m2", "在。", [card("p1", "filed")])] };
  saveChat(file, chat);
  assert.deepEqual(loadChat(file), chat);
  assert.deepEqual(readdirSync(join(d, "state")), ["chat.json"]);
  assert.equal(statSync(file).mode & 0o777, 0o600);
});

test("an unreadable transcript is kept aside and the chat starts empty", () => {
  const d = dir();
  const file = join(d, "chat.json");
  for (const bad of ["{oops", JSON.stringify({ messages: "x" }), JSON.stringify([1])]) {
    writeFileSync(file, bad);
    assert.deepEqual(loadChat(file), emptyChat());
    const aside = readdirSync(d).filter((f) => f.startsWith("chat.json.bad-"));
    assert.ok(aside.some((f) => readFileSync(join(d, f), "utf8") === bad), bad);
  }
});

test("after a crash, a half-filed card is offered again with a warning, and an unanswered message gets an apology", () => {
  const d = dir();
  const file = join(d, "chat.json");
  saveChat(file, { version: 1, sessionId: null, messages: [leader("m1", "卡", [card("p1", "filing")]), owner("m2", "还在吗")] });
  const chat = loadChat(file);
  const p = chat.messages[0].proposals[0];
  assert.equal(p.status, "open");
  assert.match(p.error, /Look whether it was filed before you file it again/);
  assert.equal(chat.messages.length, 3);
  assert.deepEqual([chat.messages[2].role, chat.messages[2].text], ["leader", ""]);
  assert.match(chat.messages[2].error, /Send it again/);
  saveChat(file, chat);
  assert.deepEqual(loadChat(file), chat, "once repaired and saved, loading again changes nothing");
});

test("cards move only along open → filing → filed, open → discarded, and back to open when filing fails", () => {
  const open = card("p", "open");
  const filing = step(open, "file");
  assert.equal(filing.status, "filing");
  assert.deepEqual(step(filing, "filed", { url: "u", number: 3 }), { ...open, status: "filed", url: "u", number: 3 });
  assert.equal(step(filing, "failed", { error: "e" }).status, "open");
  assert.equal(step(open, "discard").status, "discarded");
  for (const [s, e] of [["filed", "file"], ["discarded", "file"], ["invalid", "file"], ["filing", "file"], ["filing", "discard"], ["filed", "discard"], ["open", "filed"]]) {
    assert.equal(step(card("p", s), e), null, `${s} + ${e}`);
  }
});

test("a failed filing keeps its error until the next try", () => {
  const failed = step(step(card("p", "open"), "file"), "failed", { error: "network" });
  assert.equal(failed.error, "network");
  assert.equal(step(failed, "file").error, undefined);
});
