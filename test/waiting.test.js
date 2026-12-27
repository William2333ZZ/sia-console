import { test } from "node:test";
import assert from "node:assert/strict";
import { siaCommand, orderRequest, TEXT_MAX } from "../src/waiting.js";

const NASTY = `<img src=x onerror=alert(1)> $(rm -rf ~) ; \`id\` && echo "hi" | cat > /tmp/x 'q' \\ & <script>fetch('/api/waiting/stop')</script>`;
const place = (repo) => ({ id: repo, name: repo, where: repo, labels: [] });
const PLACES = ["o/sia", "o/console"].map(place);

test("the fixed command set: each action maps to exactly one argument list", () => {
  assert.deepEqual(siaCommand("answer", { n: 12, text: "Use SQLite." }), { args: ["answer", "12", "Use SQLite."] });
  assert.deepEqual(siaCommand("accept", { n: 14 }), { args: ["accept", "14"] });
  assert.deepEqual(siaCommand("accept", { n: 14, note: "  " }), { args: ["accept", "14"] });
  assert.deepEqual(siaCommand("accept", { n: 14, note: "go ahead" }), { args: ["accept", "14", "go ahead"] });
  assert.deepEqual(siaCommand("reject", { n: 13, reason: "keep the clause" }), { args: ["reject", "13", "keep the clause"] });
  assert.deepEqual(siaCommand("stop", { confirm: true }), { args: ["stop"] });
  assert.deepEqual(siaCommand("start", { confirm: true }), { args: ["service", "start"] });
  assert.deepEqual(siaCommand("resume", { n: 315 }), { args: ["resume", "315"] });
  assert.deepEqual(siaCommand("answer", { n: 12, text: NASTY }), { args: ["answer", "12", NASTY] }, "text is one unchanged argument");
  assert.deepEqual(siaCommand("approve", { order: "#4" }), { args: ["approve", "4"] }, "SIA's own Order without the mark");
  assert.deepEqual(siaCommand("approve", { order: "my-app#4", note: NASTY }), { args: ["approve", "my-app#4", "--note", NASTY] });
  assert.deepEqual([siaCommand("drop", { order: "#4" }), siaCommand("drop", { order: "#4", reason: "too big" })], [{ args: ["order", "drop", "4"] }, { args: ["order", "drop", "4", "too big"] }]);
  for (const move of ["hold", "back", "first"]) assert.deepEqual(siaCommand(move, { order: "my-app#4" }), { args: ["order", move, "my-app#4"] });
  assert.deepEqual([siaCommand("pause", { paused: true }), siaCommand("pause", { paused: true, why: "holidays" }), siaCommand("pause", { paused: false })], [{ args: ["pause"] }, { args: ["pause", "holidays"] }, { args: ["unpause"] }]);
  for (const order of [undefined, 4, "4", "", "#", "#0", "#4 --note x", "--home#4", "a b#4", "../x#4", ["#4"], "#4\n"]) for (const move of ["approve", "drop", "hold", "back", "first"]) assert.match(siaCommand(move, { order }).error, /name of the Order/, JSON.stringify([move, order]));
  for (const [move, body] of [["drop", { order: "#4", reason: "x".repeat(TEXT_MAX + 1) }], ["pause", {}], ["pause", { paused: "yes" }]]) assert.ok(siaCommand(move, body).error, JSON.stringify([move, body]));
});

test("no words can pose as an option: with a dash in front, as in a list, they get a blank before it", () => {
  assert.deepEqual(
    [siaCommand("answer", { n: 1, text: "- one\n- two" }), siaCommand("reject", { n: 1, reason: "--home /tmp/elsewhere" }), siaCommand("accept", { n: 1, note: "--yes" }), siaCommand("approve", { order: "#4", note: "-y" }), siaCommand("drop", { order: "#4", reason: "-x" }), siaCommand("pause", { paused: true, why: "--now" })].map((c) => c.args),
    [["answer", "1", " - one\n- two"], ["reject", "1", " --home /tmp/elsewhere"], ["accept", "1", " --yes"], ["approve", "4", "--note", " -y"], ["order", "drop", "4", " -x"], ["pause", " --now"]],
  );
});

test("the command set refuses: other commands, non-integer numbers, missing text, missing confirmation", () => {
  for (const action of ["inbox", "abandon", "approve", "config", "", "__proto__", "constructor"]) assert.ok(siaCommand(action, { n: 1, text: "x", confirm: true }).error, action);
  for (const n of ["12", 1.5, -1, NaN, null, undefined, "1; rm -rf /", [1], 2 ** 60]) {
    for (const action of ["answer", "accept", "reject", "resume"]) assert.ok(siaCommand(action, { n, text: "x", reason: "x", confirm: true }).error, `${action} ${String(n)}`);
  }
  for (const text of ["", "   ", undefined, 5, "a\0b", "x".repeat(TEXT_MAX + 1)]) {
    assert.ok(siaCommand("answer", { n: 1, text }).error, `answer ${String(text).slice(0, 20)}`);
    assert.ok(siaCommand("reject", { n: 1, reason: text }).error, `reject ${String(text).slice(0, 20)}`);
  }
  assert.ok(siaCommand("accept", { n: 1, note: 5 }).error);
  for (const body of [{}, { confirm: "true" }, { confirm: 1 }, null, "x"]) for (const action of ["stop", "start"]) assert.match(siaCommand(action, body).error, /confirmation/);
});

test("an Order from the form: only to a registered project, where the form said, with a one-line title and a body", () => {
  const order = (over = {}) => ({ repo: "o/console", where: "o/console", title: "t", body: "b", ...over });
  assert.deepEqual(orderRequest(order({ title: "  Add a legend ", body: " What: a legend\n" }), PLACES), { repo: "o/console", where: "o/console", title: "Add a legend", body: "What: a legend" });
  for (const bad of [{ repo: "evil/repo" }, { repo: undefined }, { title: "" }, { title: "a\nb" }, { body: " " }, { title: "t".repeat(201) }]) assert.ok(orderRequest(order(bad), PLACES).error, JSON.stringify(bad));
  assert.ok(orderRequest(null, PLACES).error);
  assert.ok(orderRequest(order(), []).error);
  for (const where of [undefined, null, "o/other"]) assert.deepEqual([orderRequest(order({ where }), PLACES).moved, /now go to o\/console/.test(orderRequest(order({ where }), PLACES).error)], [true, true], String(where));
  assert.match(orderRequest({ repo: "sia", where: "me/orders", title: "t", body: "b" }, [{ id: "sia", name: "SIA itself", where: null, labels: [] }]).error, /now go to this SIA home, not to me\/orders/);
});
