// What both the page and the server say, each in its own language: which command a click may lead to. The page says it before it
// sends anything, and the server decides. Here the same examples go to both.
import { test } from "node:test";
import assert from "node:assert/strict";
import { TEXT_MAX, ORDER_BODY_MAX, onboard, orderRequest, shellWord, siaCommand } from "../src/waiting.js";
import { inPython } from "./python.js";

const NASTY = `<img src=x> $(rm -rf ~) ; \`id\` && echo "hi" | cat > /tmp/x 'q' \\ & é 😀\n--flag`;
const TEXTS = ["x", NASTY, "", "   ", null, undefined, 5, ["x"], "--home /tmp", "-x", "a\0b", "x".repeat(TEXT_MAX), "x".repeat(TEXT_MAX + 1), "😀".repeat(TEXT_MAX), "😀".repeat(TEXT_MAX + 1)];

/** Each example as sent: what is undefined is not there. */
const sent = (v) => JSON.parse(JSON.stringify(v));

test("the page and the server make the same command of a click, or refuse it with the same words", () => {
  const numbers = [12, 0, "12", 1.5, -1, null, undefined, [1], true, 2 ** 60];
  const orders = ["#4", "my-app#4", undefined, 4, "4", "", "#", "#0", "#4 --note x", "--home#4", "a b#4", "../x#4", ["#4"], "#4\n", "#1234567890"];
  const cases = [
    ...["answer", "accept", "reject", "resume"].flatMap((action) => [...numbers.map((n) => [action, { n, text: "x", reason: "x" }]), ...TEXTS.map((t) => [action, { n: 1, text: t, reason: t, note: t }])]),
    ...["approve", "drop", "hold", "back", "first"].flatMap((action) => [...orders.map((order) => [action, { order }]), ...TEXTS.map((t) => [action, { order: "#4", note: t, reason: t }])]),
    ...["stop", "start"].flatMap((action) => [{}, { confirm: "true" }, { confirm: 1 }, { confirm: true }, null, "x", []].map((body) => [action, body])),
    ...[{}, { paused: "yes" }, { paused: false }, { paused: 1 }, ...TEXTS.map((why) => ({ paused: true, why }))].map((body) => ["pause", body]),
    ...["inbox", "config", "", "__proto__", "constructor", "order"].map((action) => [action, { n: 1, text: "x", confirm: true }]),
  ].map(sent);
  const theirs = inPython(`
from server.commands import Refused, sia_command
def of(action, body):
    try:
        return {"args": sia_command(action, body)}
    except Refused as e:
        return {"error": str(e)}
print(json.dumps([of(*c) for c in given]))`, cases);
  cases.forEach(([action, body], k) => assert.deepEqual(theirs[k], siaCommand(action, body), JSON.stringify([action, body]).slice(0, 120)));
});

test("they agree on how a project is connected", () => {
  const cases = [
    ...["/a/b", "~/a", "~", "a/b", "a/b\n", "-a/b", "", null, 5, "/a\0b", "/" + "x".repeat(TEXT_MAX), "/" + "😀".repeat(TEXT_MAX - 1), "a/b c", "https://github.com/a/b"].map((target) => ({ target })),
    ...["local/my-app", "local/", "local/My App", "local/a/b", "local/app\n", "local/-x", "Local/app"].map((target) => ({ target, check: "make test" })), // SIA's own name for one of which it knows no folder
    ...["app", "", null, "My App", "app\n", "-x"].flatMap((name) => ["/a", "a/b"].map((target) => ({ target, name, same: true }))),
    ...["/a/b", "~/a", "code/staged", "local/my-app"].map((target) => ({ target, from: "folder" })),
    ...TEXTS.flatMap((check) => ["/a", "a/b"].map((target) => ({ target, check, same: "yes" }))),
    null, "x",
  ].map(sent);
  const theirs = inPython(`
from server.commands import Refused, onboard
def of(given):
    try:
        return {"args": onboard(given)}
    except Refused as e:
        return {"error": str(e)}
print(json.dumps([of(c) for c in given]))`, cases);
  cases.forEach((given, k) => assert.deepEqual(theirs[k], onboard(given), JSON.stringify(given).slice(0, 120)));
  const asFolder = (target) => onboard({ target, from: "folder" });
  assert.deepEqual(asFolder("code/staged"), { error: "Write the whole path of the folder. It begins with / or with ~/." }, "what the person says is a folder is never looked for on GitHub");
  assert.deepEqual(onboard({ target: "staged" }), { error: "Write the whole path of the folder. It begins with / or with ~/. A repository on GitHub is written as owner/name." });
  assert.deepEqual(asFolder("~/code/staged").args, ["project", "onboard", "~/code/staged"]);
  assert.deepEqual(onboard({ target: "code/staged", from: "github" }).args, ["project", "onboard", "https://github.com/code/staged"], "and a repository for no folder that is there by chance");
});

test("they agree on where an Order may be filed, and with which words", () => {
  const places = [{ id: "sia", name: "SIA itself", where: null, labels: [] }, { id: "app", name: "app", where: "o/app", labels: ["project:app"] }];
  const order = { repo: "app", where: "o/app", title: " t ", body: " b\n" };
  const cases = [order, { ...order, repo: "sia", where: null }, { ...order, repo: "sia", where: undefined }, ...[undefined, null, "o/other"].map((where) => ({ ...order, where })), { ...order, repo: "sia" }, { ...order, repo: "x" }, { ...order, repo: undefined }, null, "x",
    ...["", "a\nb", "a\rb", "t".repeat(200), "t".repeat(201), "😀".repeat(200), "😀".repeat(201), 5].map((title) => ({ ...order, title })), ...["", " ", 5, "b".repeat(ORDER_BODY_MAX), "b".repeat(ORDER_BODY_MAX + 1), "😀".repeat(ORDER_BODY_MAX)].map((body) => ({ ...order, body }))].map(sent);
  const theirs = inPython(`
from server.commands import Refused, order_request
def of(body):
    try:
        asked = order_request(body, given["places"])
        return {"repo": asked["place"]["id"], "where": asked["place"]["where"], "title": asked["title"], "body": asked["body"]}
    except Refused as e:
        return {**({"moved": True} if e.status == 409 else {}), "error": str(e)}
print(json.dumps([of(c) for c in given["cases"]]))`, { places, cases });
  cases.forEach((body, k) => assert.deepEqual(theirs[k], orderRequest(body, places), JSON.stringify(body).slice(0, 120)));
});

test("they write a path into a command alike", () => {
  const words = ["/a/b-c", "/My Home/x", "it's", "~/x", "a\nb", "é", ""];
  assert.deepEqual(inPython("from server.commands import shell_word\nprint(json.dumps([shell_word(w) for w in given]))", words), words.map(shellWord));
});
