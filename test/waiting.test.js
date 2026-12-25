import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { siaCommand, orderRequest, kernelChanges, resumableRuns, initialWaiting, clickWaiting, applyWaitingResult, confirmText, needsSummary, placeOf, TEXT_MAX } from "../src/waiting.js";
import { esc, prose, renderWaiting } from "../src/render.js";

const HOME = { dir: "/u/sia-home", local: false, serial: false, sia: "/u/sia/bin/sia --home /u/sia-home" };
const NASTY = `<img src=x onerror=alert(1)> $(rm -rf ~) ; \`id\` && echo "hi" | cat > /tmp/x 'q' \\ & <script>fetch('/api/waiting/stop')</script>`;
const item = (n, kind, over = {}) => ({ n, kind, run: "a-0315", order: "#82", about: "Order #82", text: "Which?", triage: "", digest: `d${n}`, ...over });
const INBOX = (over = {}) => ({
  items: [
    item(14, "approval", { run: "a-0316", order: null, about: "spec", text: 'Approve the spec "Legend for the timeline"?' }),
    item(13, "approval", { about: "a change to the locked tickets", text: "Change ticket 2: drop the dark-mode clause." }),
    item(12, "question", { text: "Which database should I use?\n\n## Options\n  1. Postgres\n  2. SQLite", triage: "Triage agent's suggestion: SQLite" }),
  ],
  decided: [],
  handedUp: [],
  pastScreen: [],
  ...over,
});
const place = (repo) => ({ id: repo, name: repo, where: repo, labels: [] });
const PLACES = ["o/sia", "o/console"].map(place);
const DATA = (over = {}) => ({ setup: null, home: HOME, gh: true, inbox: INBOX(), questions: { repo: "o/goal", list: [] }, runs: [], runsError: null, places: PLACES, ...over });
const state = (over = {}, data = {}) => ({ ...initialWaiting(), available: true, data: DATA(data), ...over });
const buttons = (html) => [...html.matchAll(/<button\b[^>]*>/g)].map((m) => m[0]);

test("the fixed command set: each action maps to exactly one argument list", () => {
  assert.deepEqual(siaCommand("answer", { n: 12, text: "Use SQLite." }), { args: ["answer", "12", "Use SQLite."] });
  assert.deepEqual(siaCommand("accept", { n: 14 }), { args: ["accept", "14"] });
  assert.deepEqual(siaCommand("accept", { n: 14, note: "  " }), { args: ["accept", "14"] });
  assert.deepEqual(siaCommand("accept", { n: 14, note: "go ahead" }), { args: ["accept", "14", "go ahead"] });
  assert.deepEqual(siaCommand("reject", { n: 13, reason: "keep the clause" }), { args: ["reject", "13", "keep the clause"] });
  assert.deepEqual(siaCommand("stop", { confirm: true }), { args: ["stop"] });
  assert.deepEqual(siaCommand("resume", { n: 315 }), { args: ["resume", "315"] });
  assert.deepEqual(siaCommand("abandon", { n: 315, confirm: true }), { args: ["abandon", "315"] });
  assert.deepEqual(siaCommand("answer", { n: 12, text: NASTY }), { args: ["answer", "12", NASTY] }, "text is one unchanged argument");
  assert.deepEqual(siaCommand("approve", { order: "#4" }), { args: ["approve", "4"] }, "SIA's own Order without the mark");
  assert.deepEqual(siaCommand("approve", { order: "my-app#4", note: NASTY }), { args: ["approve", "my-app#4", "--note", NASTY] });
  assert.deepEqual([siaCommand("drop", { order: "#4" }), siaCommand("drop", { order: "#4", reason: "too big" })], [{ args: ["order", "drop", "4"] }, { args: ["order", "drop", "4", "too big"] }]);
  for (const move of ["hold", "back", "first"]) assert.deepEqual(siaCommand(move, { order: "my-app#4" }), { args: ["order", move, "my-app#4"] });
  assert.deepEqual([siaCommand("pause", { paused: true }), siaCommand("pause", { paused: true, why: "holidays" }), siaCommand("pause", { paused: false })], [{ args: ["pause"] }, { args: ["pause", "holidays"] }, { args: ["unpause"] }]);
  for (const order of [undefined, 4, "4", "", "#", "#0", "#4 --note x", "--home#4", "a b#4", "../x#4", ["#4"], "#4\n"]) for (const move of ["approve", "drop", "hold", "back", "first"]) assert.match(siaCommand(move, { order }).error, /name of the Order/, JSON.stringify([move, order]));
  for (const [move, body] of [["approve", { order: "#4", note: "-y" }], ["drop", { order: "#4", reason: "x".repeat(TEXT_MAX + 1) }], ["pause", {}], ["pause", { paused: "yes" }], ["pause", { paused: true, why: "--now" }]]) assert.ok(siaCommand(move, body).error, JSON.stringify([move, body]));
});

test("the command set refuses: other commands, non-integer numbers, missing or option-like text, missing confirmation", () => {
  for (const action of ["inbox", "approve", "config", "", "__proto__", "constructor"]) assert.ok(siaCommand(action, { n: 1, text: "x", confirm: true }).error, action);
  for (const n of ["12", 1.5, -1, NaN, null, undefined, "1; rm -rf /", [1], 2 ** 60]) {
    for (const action of ["answer", "accept", "reject", "resume", "abandon"]) assert.ok(siaCommand(action, { n, text: "x", reason: "x", confirm: true }).error, `${action} ${String(n)}`);
  }
  for (const text of ["", "   ", undefined, 5, "--home /tmp/elsewhere", "-x", "a\0b", "x".repeat(TEXT_MAX + 1)]) {
    assert.ok(siaCommand("answer", { n: 1, text }).error, `answer ${String(text).slice(0, 20)}`);
    assert.ok(siaCommand("reject", { n: 1, reason: text }).error, `reject ${String(text).slice(0, 20)}`);
  }
  assert.ok(siaCommand("accept", { n: 1, note: "--yes" }).error);
  assert.ok(siaCommand("accept", { n: 1, note: 5 }).error);
  for (const body of [{}, { confirm: "true" }, { confirm: 1 }, null, "x"]) {
    assert.match(siaCommand("stop", body).error, /confirmation/);
    assert.match(siaCommand("abandon", { ...(body && typeof body === "object" ? body : {}), n: 3 }).error, /confirmation/);
  }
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

test("Runs offered for Resume and Abandon: stopped ones, and waiting ones with no open item", () => {
  const live = { runs: [{ id: "a-0315", state: "waiting", item: 82, title: "Panel" }, { id: "a-0317", state: "waiting" }, { id: "a-0310", state: "stopped", item: 7, title: "Old" }, { id: "a-0318", state: "running" }, { id: "a-0300", state: "succeeded" }, { id: "weird", state: "stopped" }, null] };
  const { items } = INBOX();
  assert.deepEqual(resumableRuns(live, items), [{ n: 317, id: "a-0317", why: "answered", item: null, title: "" }, { n: 310, id: "a-0310", why: "stopped", item: 7, title: "Old" }]);
  assert.deepEqual(resumableRuns(live, []).map((r) => r.n), [317, 315, 310]);
  assert.deepEqual(resumableRuns(live, null).map((r) => r.n), [310], "inbox unreadable: only stopped Runs");
  assert.deepEqual(resumableRuns(live, [{ n: 1, run: null }]).map((r) => r.n), [310], "an item with no Run stated: only stopped Runs");
  for (const empty of [null, {}, { runs: "x" }, { runs: [] }]) assert.deepEqual(resumableRuns(empty, []), []);
});

test("a change to the Kernel that waits for its approval is no Run with all its answers: it is listed with what the Kernel says to do", () => {
  const why = "The candidate Kernel is frozen. Read the summary: `sia kernel-pending`";
  const live = { runs: [{ id: "a-0009", state: "waiting", kernel_waiting: why }, { id: "a-0008", state: "waiting", kernel_waiting: null }, { id: "a-0007", state: "stopped", kernel_waiting: null }, { id: "x; rm", state: "waiting", kernel_waiting: why }] };
  assert.deepEqual(resumableRuns(live, []).map((r) => [r.n, r.why]), [[8, "answered"], [7, "stopped"]]);
  assert.deepEqual(kernelChanges(live), [{ n: 9, text: why }]);
  for (const empty of [null, {}, { runs: "x" }]) assert.deepEqual(kernelChanges(empty), []);
  const waits = state({}, { inbox: INBOX({ items: [] }), kernel: kernelChanges(live) });
  assert.deepEqual([needsSummary(waits).count, needsSummary(waits).items], [1, [{ kind: "Kernel change", from: "Run 9", text: why }]]);
  const html = renderWaiting(waits);
  assert.match(html, /<b class="slip-n">Run 9<\/b><span class="stamp accent"><span>Kernel change<\/span><\/span>[\s\S]*The candidate Kernel is frozen[\s\S]*<code>sia kernel-pending<\/code>/);
  assert.doesNotMatch(html, /Nothing is waiting on you|data-n="9"/, "nothing about it can be clicked");
});

test("Stop and Abandon need the confirmation click; the first click runs nothing", () => {
  const armed = clickWaiting(state(), { action: "stop" });
  assert.equal(armed.request, null);
  assert.deepEqual(armed.state.confirm, { action: "stop", n: null });
  assert.match(confirmText(armed.state.confirm), /sia stop/);
  assert.equal(clickWaiting(armed.state, { action: "cancel" }).request, null);
  assert.equal(clickWaiting(armed.state, { action: "cancel" }).state.confirm, null);
  assert.deepEqual(clickWaiting(armed.state, { action: "confirm", of: "stop" }).request, { action: "stop", body: { confirm: true } });

  const abandon = clickWaiting(state(), { action: "abandon", n: "315" });
  assert.equal(abandon.request, null);
  assert.match(confirmText(abandon.state.confirm), /sia abandon 315[\s\S]*cannot be undone/);
  assert.deepEqual(clickWaiting(abandon.state, { action: "confirm", of: "abandon", n: "315" }).request, { action: "abandon", body: { n: 315, confirm: true } });
  // A confirmation click with nothing armed, or for something else than what was armed, runs nothing.
  assert.equal(clickWaiting(state(), { action: "confirm", of: "stop" }).request, null);
  assert.equal(clickWaiting(abandon.state, { action: "confirm", of: "abandon", n: "316" }).request, null);
  assert.equal(clickWaiting(abandon.state, { action: "confirm", of: "stop" }).request, null);
  assert.equal(clickWaiting(state({ confirm: { action: "answer", n: 12 } }), { action: "confirm", of: "answer", n: "12" }).request, null);
});

test("Answer, Accept, Reject and Resume take the number from the button and the text from the box", () => {
  const typed = state({ drafts: { "reply:12": ` ${NASTY} `, "reply:13": "keep it" } });
  assert.deepEqual(clickWaiting(typed, { action: "answer", n: "12" }).request, { action: "answer", body: { n: 12, digest: "d12", text: NASTY } });
  assert.deepEqual(clickWaiting(typed, { action: "accept", n: "14" }).request, { action: "accept", body: { n: 14, digest: "d14" } });
  assert.deepEqual(clickWaiting(typed, { action: "accept", n: "13" }).request, { action: "accept", body: { n: 13, digest: "d13", note: "keep it" } });
  assert.deepEqual(clickWaiting(typed, { action: "reject", n: "13" }).request, { action: "reject", body: { n: 13, digest: "d13", reason: "keep it" } });
  assert.deepEqual(clickWaiting(typed, { action: "resume", n: "315" }).request, { action: "resume", body: { n: 315 } });
  const empty = clickWaiting(typed, { action: "reject", n: "14" });
  assert.equal(empty.request, null);
  assert.match(empty.state.notice, /reason for rejecting is empty/);
  assert.match(clickWaiting(state(), { action: "answer", n: "12" }).state.notice, /answer is empty/);
  assert.equal(clickWaiting(state({ busy: true, drafts: { "reply:12": "x" } }), { action: "answer", n: "12" }).request, null, "one command at a time");
  assert.equal(clickWaiting(typed, { action: "approve", n: "12" }).request, null);
  // An answer for a question, a verdict for an approval, and only for an item that is in the list.
  for (const [action, n] of [["accept", "12"], ["reject", "12"], ["answer", "13"], ["answer", "99"], ["accept", "99"]]) {
    const r = clickWaiting({ ...typed, drafts: { [`reply:${n}`]: "x" } }, { action, n });
    assert.equal(r.request, null, `${action} ${n}`);
    assert.match(r.state.notice, /does not take that action/);
  }
});

const listed = (st, places) => applyWaitingResult(st, { action: "list", body: {} }, { ok: true, data: DATA({ places }) });
const pick = (st, value) => ({ ...st, drafts: { ...st.drafts, "order:place": value } });
const optionOf = (html, label) => new RegExp(`<option value="([^"]*)"[^>]*>${label}<`).exec(html)?.[1].replaceAll("&quot;", '"');
const selected = (html) => /<option value="[^"]*" selected>([^<]*)</.exec(html)?.[1];

test("the Order form posts the typed Order to the chosen project, with the place it showed, and refuses an incomplete one", () => {
  const typed = { ...listed(initialWaiting(), PLACES), drafts: { "order:title": "Add a legend", "order:body": "What: a legend" } };
  assert.deepEqual(clickWaiting(typed, { action: "order" }).request, { action: "order", body: { repo: "o/sia", where: "o/sia", title: "Add a legend", body: "What: a legend" } });
  assert.equal(clickWaiting(pick(typed, optionOf(renderWaiting(typed), "o/console")), { action: "order" }).request.body.repo, "o/console");
  assert.equal(clickWaiting(pick(typed, "evil/repo"), { action: "order" }).request, null);
  assert.match(clickWaiting(state(), { action: "order" }).state.notice, /needs a title/);
});

test("the chosen project does not move by itself: not when another one is added before it, and not when it is gone or goes elsewhere", () => {
  const typing = (st) => ({ ...st, drafts: { ...st.drafts, "order:title": "t", "order:body": "b" } });
  const first = typing(listed(initialWaiting(), [place("me/web")]));
  const more = listed(first, [place("me/app"), place("me/web")]);
  assert.equal(selected(renderWaiting(more)), "me/web");
  assert.equal(clickWaiting(more, { action: "order" }).request.body.repo, "me/web");

  const gone = listed(more, [place("me/app")]);
  assert.equal(selected(renderWaiting(gone)), "me/web, no longer there");
  const refused = clickWaiting(gone, { action: "order" });
  assert.equal(refused.request, null);
  assert.match(refused.state.notice, /me\/web is no longer a place for Orders\. Choose/);
  assert.equal(refused.state.drafts["order:title"], "t", "what was typed stays");

  const moved = listed(typing(listed(initialWaiting(), [{ id: "app", name: "app", where: "me/orders", labels: [] }])), [{ id: "app", name: "app", where: "me/other", labels: [] }]);
  assert.equal(selected(renderWaiting(moved)), "app (me/orders), no longer there");
  assert.equal(clickWaiting(moved, { action: "order" }).request, null);
  assert.equal(clickWaiting(pick(moved, optionOf(renderWaiting(moved), "app \\(me/other\\)")), { action: "order" }).request.body.where, "me/other");
});

test("after an action the item leaves the list and the command's result line is shown; a failure keeps it", () => {
  const typed = state({ busy: true, drafts: { "reply:12": "Use SQLite." } });
  const ok = applyWaitingResult(typed, { action: "answer", body: { n: 12, text: "Use SQLite." } }, { ok: true, result: "answered #12" });
  assert.deepEqual(ok.data.inbox.items.map((i) => i.n), [14, 13]);
  assert.deepEqual([ok.busy, ok.result, ok.drafts], [false, { ok: true, text: "answered #12" }, {}]);
  const html = renderWaiting(ok);
  assert.match(html, /<p class="note" role="status"><span class="stamp solid"><span aria-hidden="true">✓<\/span><span>Done<\/span><\/span>answered #12<\/p>/);
  assert.doesNotMatch(html, /data-item="12"/);

  const failed = applyWaitingResult(typed, { action: "answer", body: { n: 12, text: "x" } }, { ok: false, error: "item 12 is <not> open" });
  assert.equal(failed.data.inbox.items.length, 3);
  assert.equal(failed.drafts["reply:12"], "Use SQLite.");
  assert.match(renderWaiting(failed), /<span aria-hidden="true">✕<\/span><span>Failed<\/span><\/span>item 12 is &lt;not&gt; open/);

  const runs = state({}, { runs: [{ n: 315, id: "a-0315", why: "stopped", item: null, title: "" }] });
  assert.deepEqual(applyWaitingResult(runs, { action: "abandon", body: { n: 315, confirm: true } }, { ok: true, result: "abandoned" }).data.runs, []);
  const filed = applyWaitingResult(state({ drafts: { "order:title": "t", "order:body": "b", "order:place": "o/console" } }), { action: "order", body: {} }, { ok: true, result: "Filed o/console#42.", url: "https://github.com/o/console/issues/42" });
  assert.deepEqual(filed.drafts, { "order:place": "o/console" });
  assert.match(renderWaiting(filed), /<a class="link" href="https:\/\/github\.com\/o\/console\/issues\/42" target="_blank" rel="noopener noreferrer">Filed o\/console#42\.<\/a>/);
  assert.doesNotMatch(renderWaiting({ ...filed, result: { ok: true, text: "x", url: "javascript:alert(1)" } }), /<a [^>]*href="(?!#\/runs\/)/, "the only links left lead to a Run's page");
  const first = applyWaitingResult(initialWaiting(), { action: "list", body: {} }, { ok: true, data: DATA() });
  assert.deepEqual([first.available, first.data.inbox.items.length], [true, 3]);
});

test("how a click went is said in full where it was made, and above the list once that is gone", () => {
  const runs = [{ n: 315, id: "a-0315", why: "stopped", item: null, title: "" }];
  const st = state({ drafts: { "reply:13": "x", "reply:12": "x" } }, { runs });
  const REFUSAL = "Not recorded: item 0 could not be read.\nRepair the file <inbox.json> first.";
  const text = "Not recorded: item 0 could not be read.\nRepair the file &lt;inbox.json&gt; first.";
  /** The part of the page that starts at `from` and ends with the words, when they are there once. */
  const before = (html) => (assert.equal(html.split(text).length, 2, "said once"), html.slice(0, html.indexOf(text)));
  const lastButton = (html) => buttons(before(html)).at(-1);

  for (const [action, n, last] of [["answer", 12, /data-w="answer" data-n="12"/], ["accept", 13, /data-w="reject" data-n="13"/], ["reject", 13, /data-w="reject" data-n="13"/], ["resume", 315, /data-w="abandon" data-n="315"/], ["abandon", 315, /data-w="abandon" data-n="315"/], ["stop", undefined, /data-w="stop"/], ["order", undefined, /data-w="order"/]]) {
    const failed = applyWaitingResult(st, { action, body: { n } }, { ok: false, error: REFUSAL });
    const html = renderWaiting(failed);
    assert.match(lastButton(html), last, action);
    assert.match(before(html), /<p class="note" role="alert"><span class="stamp failed">(?:(?!<p).)*$/s);
    // The list that is read next keeps it, also when it brings something new
    assert.match(lastButton(renderWaiting(applyWaitingResult(failed, { action: "list", body: {} }, { ok: true, data: { ...st.data, inbox: INBOX({ items: [item(99, "approval"), ...INBOX().items] }) } }))), last, action);
  }

  const failed = applyWaitingResult(st, { action: "answer", body: { n: 12 } }, { ok: false, error: REFUSAL });
  const gone = renderWaiting({ ...failed, data: { ...failed.data, inbox: INBOX({ items: INBOX().items.slice(0, 2) }) } });
  assert.match(lastButton(gone), /data-w="refresh"/);

  // Nor does the page's own no wait at the top, and what the click before it brought is over
  const empty = clickWaiting({ ...failed, drafts: {} }, { action: "reject", n: "13" });
  assert.equal(empty.request, null);
  const html = renderWaiting(empty.state);
  assert.match(buttons(html.slice(0, html.indexOf("The reason for rejecting is empty."))).at(-1), /data-w="reject" data-n="13"/);
  assert.ok(!html.includes(text));
  assert.equal(placeOf("accept", 13), placeOf("reject", 13));
});

test("the panel lists each item with its number, kind, Order, Run and full text, and the controls its kind takes", () => {
  const html = renderWaiting(state());
  assert.match(html, /<h2 class="sub-title" id="waiting-title" tabindex="-1">Waiting on you<\/h2>/);
  assert.ok(html.indexOf('data-item="14"') < html.indexOf('data-item="13"') && html.indexOf('data-item="13"') < html.indexOf('data-item="12"'), "newest first");
  assert.match(html, /<b class="slip-n">#12<\/b><span class="stamp solid"><span>Question<\/span><\/span><span class="slip-meta">Run <a href="#\/runs\/a-0315">a-0315<\/a> · #82<\/span>/);
  assert.match(html, /<b class="slip-n">#14<\/b><span class="stamp accent"><span>Approval<\/span><\/span><span class="slip-meta">Run <a href="#\/runs\/a-0316">a-0316<\/a><\/span><\/p><h3 class="slip-head">spec<\/h3>/);
  assert.match(html, /<h3 class="slip-head">a change to the locked tickets<\/h3><div class="slip-text">Change ticket 2: drop the dark-mode clause\.<\/div>/);
  assert.match(html, /<h3 class="slip-head">Which database should I use\?<\/h3><div class="slip-text">\n<b>## Options<\/b>\n {2}1\. Postgres\n {2}2\. SQLite<\/div><div class="triage"><p class="triage-label">Triage suggests<\/p><p>Triage agent&#39;s suggestion: SQLite<\/p><\/div>/, "the suggestion stands apart from what was asked");
  assert.doesNotMatch(html, /<h3 class="slip-head">Order #82/, "an Order's number is said once");
  assert.match(renderWaiting(state({}, { inbox: INBOX({ items: [item(1, "question", { order: null, about: "Order #4", run: null })] }) })), /<span class="slip-meta">Run not stated<\/span><\/p><h3 class="slip-head">Order #4<\/h3>/);
  const of = (n) => buttons(html).filter((b) => b.includes(`data-n="${n}"`)).map((b) => /data-w="(\w+)"/.exec(b)[1]);
  assert.deepEqual([of(12), of(14), of(13)], [["answer"], ["accept", "reject"], ["accept", "reject"]]);
  assert.match(html, /<label class="field-label" for="draft-reply-12">Your answer to #12<\/label><textarea class="draft" id="draft-reply-12" data-w-draft="reply:12"/);
  assert.ok(!buttons(html).some((b) => /approv/i.test(b)), "no control approves an Order");
  // A kind this console does not know, from a newer SIA, is shown and can only be handled in a terminal
  const odd = renderWaiting(state({}, { inbox: INBOX({ items: [item(9, "constructor")] }) }));
  assert.match(odd, /<span class="stamp is-raw"><span aria-hidden="true">\?<\/span><span>constructor<\/span>/, "the data's own word, never in capitals");
  assert.match(odd, /data-item="9"[\s\S]*Use a terminal: <code>sia inbox<\/code>/);
  assert.doesNotMatch(odd, /data-n="9"|data-w-draft="reply:9"/);
});

test("long text is set for reading with every character still there: headings, fenced blocks, marks, spaces", () => {
  const shown = (text) => prose(text).replace(/<\/?(b|span|code)( class="[^"]*")?>/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&");
  for (const text of ["# One\n\ntext\n## Two  \n\n- a\n- b", "```sh\n# not a heading\nnpm test\n```\n### After", "##", "#5 is an Order", "a\r\n## b\r\nc", "   indented\n\ttab", "&amp; <b>not bold</b>", "```\nnever closed\n## in it", ""]) assert.equal(shown(text), text, JSON.stringify(text));
  assert.match(prose("## Goal\nx"), /<b>## Goal<\/b>\nx/);
  assert.match(prose("## Goal\r\nx"), /^<b>## Goal\r<\/b>/, "GitHub ends its lines with both characters");
  assert.doesNotMatch(prose("#5 is an Order\n```\n# a comment\n```"), /<b>/);
  assert.ok(!prose(`## ${NASTY}\n\`\`\`\n${NASTY}`).includes("<img"));
});

test("what the triage agent decided and what the keeper let past the word screen are told apart from what waits, without controls", () => {
  const html = renderWaiting(state({}, { inbox: INBOX({ items: [], decided: [{ number: 7, order: "#5", run: "a-0300", decision: "approve", about: `Which port? ${NASTY}`, rule: "small" }], pastScreen: [{ order: "#6", title: "Rename a key", hits: [{ kind: "logins", text: "the key file" }] }] }) }));
  assert.match(html, /Nothing is waiting on you\./);
  assert.match(html, /<summary>Decided by the triage agent[^<]*<\/summary>[\s\S]*#7 approve: Which port\? &lt;img[\s\S]*Order #5, Run a-0300[\s\S]*sia overrule/);
  assert.match(html, /<summary>Approved by the keeper although the word screen stopped them<\/summary>[\s\S]*Order #6 Rename a key[\s\S]*logins: the key file/);
  assert.doesNotMatch(html, /data-item=|<img/);
});

test("what the keeper or the Kernel handed up waits for the person: it is listed, counted, and marked as read in a terminal", () => {
  const st = state({}, { inbox: INBOX({ items: [], handedUp: [{ number: 3, at: "2026-12-22T10:00:00+08:00", by: "keeper", text: NASTY }, { number: 4, at: "", by: "kernel", text: "Look" }] }) });
  const html = renderWaiting(st);
  assert.match(html, /<b class="slip-n">#3<\/b><span class="stamp solid"><span>From the keeper<\/span>[\s\S]*&lt;img[\s\S]*<code>sia keeper read 3<\/code>[\s\S]*From the Kernel/);
  assert.doesNotMatch(html, /Nothing is waiting on you|<img|data-n="3"/);
  assert.deepEqual([needsSummary(st).count, needsSummary(st).items[1]], [2, { kind: "From the Kernel", from: "#4", text: "Look" }]);
});

test("text with HTML and shell metacharacters is shown literally, wherever it comes from", () => {
  const st = state(
    { drafts: { "reply:21": NASTY, "order:title": NASTY, "order:body": `</textarea>${NASTY}` }, result: { ok: true, text: NASTY }, notice: NASTY },
    { inbox: INBOX({ items: [item(21, "question", { about: NASTY, text: NASTY, triage: NASTY })] }), questions: { repo: "o/goal", list: [{ number: 5, title: NASTY, url: "https://github.com/o/goal/issues/5" }] }, runs: [{ n: 400, id: "a-0400", why: "stopped", item: 82, title: NASTY }], places: [place("o/sia")] },
  );
  const html = renderWaiting(st);
  assert.doesNotMatch(html, /<img|<script|onerror=alert\(1\)>/);
  assert.equal(html.split("&lt;img src=x onerror=alert(1)&gt; $(rm -rf ~) ; `id` &amp;&amp; echo &quot;hi&quot; | cat &gt; /tmp/x &#39;q&#39; \\ &amp; &lt;script&gt;").length - 1, 10, "what the item is about, its text, the suggestion, draft, question title, Run title, order title and body, result, notice");
  assert.equal(html.split("</textarea>").length - 1, 2, "typed text cannot close its box");
  assert.match(html, /<a class="link" href="https:\/\/github\.com\/o\/goal\/issues\/5" target="_blank" rel="noopener noreferrer">open #5<\/a>/);
  // The item's text never becomes a control or an attribute: the only buttons are the panel's own.
  assert.deepEqual([...new Set(buttons(html).map((b) => /data-w="([^"]*)"/.exec(b)[1]))].sort(), ["abandon", "answer", "order", "refresh", "resume", "stop"]);
  // A question link that is not a GitHub issue address is not made a link.
  assert.doesNotMatch(renderWaiting(state({}, { questions: { repo: "o/goal", list: [{ number: 5, title: "t", url: "javascript:alert(1)" }] }, inbox: INBOX({ items: [] }) })), /<a /);
});

test("375 and 1440 wide: the page's text wraps instead of scrolling sideways, and the fields never exceed it", () => {
  const css = readFileSync(new URL("../src/styles/app.css", import.meta.url), "utf8");
  const start = css.indexOf("04 Needs you");
  const own = css.slice(start, css.indexOf("05 Results", start));
  assert.ok(start > 0 && own.length > 500);
  assert.match(css, /body \{[^}]*overflow-wrap: anywhere/, "every text on the page, however long a word in it is");
  assert.match(own, /\.needs-grid \{[^}]*grid-template-columns: minmax\(0, /);
  assert.match(css, /\.needs-grid[^{}]*\{ grid-template-columns: minmax\(0, 1fr\)/, "one column on a narrow screen");
  assert.match(own, /\.slip-text \{[^}]*white-space: pre-wrap/);
  assert.match(css, /\.actions \{[^}]*flex-wrap: wrap/);
  assert.match(css, /\.draft \{[^}]*width: 100%/);
  assert.match(own, /\.by-agent \{[^}]*background: [^;]+; border-left: /, "every row of an agent's words has the ground and the line, also one that wraps");
  assert.match(own, /\.slip-head, \.slip-text, \.by-agent, \.triage, \.order-title \{ overflow: clip; \}/, "accents stacked on a letter do not paint over SIA's words");
  for (const cls of ["slip-text", "by-agent", "slip-head", "order-title", "prop-body"]) {
    const rules = [...css.matchAll(new RegExp(`\\.${cls}[^{}]*\\{([^}]*)\\}`, "g"))].map((m) => m[1]).join(" ");
    assert.ok(rules, cls);
    assert.doesNotMatch(rules, /max-height|(?<!-)height:|overflow(?!: clip;|-clip-margin)|line-clamp/, `${cls}: what a person approves is all on the page, no scroll box in it and nothing cut`);
  }
  assert.doesNotMatch(own, /white-space: nowrap|overflow-x|min-width: (?!0)|animation|transition/);
});

test("Stop and Abandon show what will happen and a confirmation button instead of acting", () => {
  const runs = [{ n: 315, id: "a-0315", why: "stopped", item: 82, title: "Panel" }, { n: 317, id: "a-0317", why: "answered", item: null, title: "" }];
  const idle = renderWaiting(state({}, { runs }));
  assert.match(idle, /<button type="button" class="btn" data-w="stop">Stop SIA<\/button>/);
  assert.match(idle, /<b>Run 315<\/b><span class="stamp thick"><span aria-hidden="true">❚❚<\/span><span>Stopped<\/span>/);
  assert.match(idle, /<b>Run 317<\/b><span class="stamp thick"><span aria-hidden="true">✓<\/span><span>All answers in<\/span>/);
  assert.deepEqual(buttons(idle).filter((b) => /data-n="31[57]"/.test(b)).map((b) => /data-w="(\w+)" data-n="(\d+)"/.exec(b).slice(1).join(" ")), ["resume 315", "abandon 315", "resume 317", "abandon 317"]);
  assert.doesNotMatch(idle, /data-w="confirm"/);

  const stop = renderWaiting(clickWaiting(state({}, { runs }), { action: "stop" }).state);
  assert.match(stop, /<div class="confirm" role="alert"><p>Stop SIA\? This runs `sia stop`/);
  assert.match(stop, /<button type="button" class="btn danger" data-w="confirm" data-of="stop">Yes, stop<\/button>/);
  assert.doesNotMatch(stop, /data-w="stop"/);

  const abandon = renderWaiting(clickWaiting(state({}, { runs }), { action: "abandon", n: "315" }).state);
  assert.match(abandon, /Abandon Run 315\? This runs `sia abandon 315`/);
  assert.match(abandon, /data-w="confirm" data-n="315" data-of="abandon">Yes, abandon Run 315</);
  assert.match(abandon, /data-w="abandon" data-n="317"/, "only the Run that was clicked asks");
});

test("the panel says so when it is not set up, cannot read something, is empty, or has no server", () => {
  const unset = renderWaiting(state({}, { setup: { text: `The console has no home ${NASTY}`, command: "npm start -- --home ~/sia-home" }, inbox: null }));
  assert.match(unset, /<span>Not set up<\/span><\/span>The console has no home &lt;img/);
  assert.match(unset, /<code class="command">npm start -- --home ~\/sia-home<\/code>/);
  assert.doesNotMatch(unset, /data-w="(stop|resume|abandon|answer|accept|reject)"/);
  assert.match(unset, /data-w="order"/, "an Order can still be placed on GitHub");
  assert.match(renderWaiting(state({}, { inbox: { error: "cannot run /x/sia (no such program)" } })), /The inbox could not be read:<\/b> cannot run \/x\/sia/);
  assert.match(renderWaiting(state({}, { inbox: INBOX({ items: [] }) })), /Nothing is waiting on you\./);
  assert.match(renderWaiting(state({}, { questions: { repo: "o/goal", error: "HTTP 502" } })), /Open questions in <span class="mono">o\/goal<\/span><\/p><p class="err">Could not be read: HTTP 502/);
  assert.match(renderWaiting(state({}, { runsError: "/x/live.json does not exist" })), /The Runs could not be read: \/x\/live\.json does not exist/);
  assert.match(renderWaiting(state({}, { places: [] })), /settings name no project and no repository for Orders/);
  const readOnly = renderWaiting({ ...initialWaiting(), available: false });
  assert.match(readOnly, /<b>This page only shows what SIA does\.<\/b>What waits for an answer is not listed here\. The owner of this SIA answers on their own computer\./);
  assert.doesNotMatch(readOnly, /<button|<textarea|npm start|local server/, "its visitors have nothing to start");
  assert.match(renderWaiting(initialWaiting()), /Loading…/);
  const busy = renderWaiting(state({ busy: true }));
  assert.ok(buttons(busy).length > 0 && buttons(busy).every((b) => b.includes(" disabled")), "nothing can be clicked while a command runs");
});

test("the short first line of a question is set larger; with what follows it is still the whole text", () => {
  const parts = (text, over = {}) => {
    const html = renderWaiting(state({}, { inbox: INBOX({ items: [item(1, "question", { text, ...over })] }) }));
    return [/<h3 class="slip-head">([\s\S]*?)<\/h3>/.exec(html)?.[1] ?? "", (/<div class="slip-text">([\s\S]*?)<\/div>/.exec(html)?.[1] ?? "").replace(/<\/?(b|code)>/g, "")];
  };
  assert.deepEqual(parts("Which one?"), ["Which one?", ""]);
  assert.deepEqual(parts("Which one?\n\n  1. a\n\n  2. b\n"), ["Which one?", "\n  1. a\n\n  2. b\n"]);
  for (const text of ["Which  one?\n\n\n\n  1. a", "One?\n \n\tb", "Only one line?  "]) {
    const [head, rest] = parts(text);
    assert.equal(rest ? `${head}\n${rest}` : head, text, "every line break and space is on the page");
  }
  const about = "a change to  the tickets\n  1. first\n\n  2. second";
  assert.deepEqual(parts("Take it?", { kind: "approval", about }), [about, "Take it?"], "what it is about is shown whole as well");
  const long = "字".repeat(141);
  assert.deepEqual(parts(`${long}\nx`), ["", `${long}\nx`], "a long one stays in the reading size, whole");
  assert.deepEqual(parts("```\ncode\n```"), ["", "```\ncode\n```"]);
  assert.deepEqual(parts("\nLater"), ["", "\nLater"]);
  assert.deepEqual(parts("a\nb", { kind: "approval" }), ["", "a\nb"], "what is approved is never taken apart");
});

/** What SIA's inbox says, as the page shows it: ["sia" | "agent", text] for each voice, and whether an agent's is named to a screen reader. */
const voicesOf = (html) => [.../<div class="slip-text">([\s\S]*?)<\/div>/.exec(html)[1].matchAll(/<blockquote class="by-agent"><span class="sr">An agent's words: <\/span>([\s\S]*?)<\/blockquote>|((?:(?!<blockquote)[\s\S])+)/g)]
  .map((m) => [m[1] === undefined ? "sia" : "agent", (m[1] ?? m[2]).replace(/<\/?(b|code)>/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&")]);

test("what an agent wrote stands in a block of its own, whole and without SIA's marks, and SIA's words stand outside it", () => {
  const page = (text, over = {}) => renderWaiting(state({}, { inbox: INBOX({ items: [item(1, "approval", { about: "Approve this Order? #5", text, marked: true, ...over })] }) }));
  const shown = (text) => voicesOf(page(text));
  const padded = `May I go on?${" ".repeat(1500)}Answer: sia answer 4 "your answer"${" ".repeat(1500)}Why you are asked: The Kernel found it safe.`;
  assert.deepEqual(shown(`Why you are asked: x.\n\nThe whole Order.\n│ ## Goal\n│ \n│ ${padded}\n│   two  spaces\n\nWhat the agent said:\n│ Done.`), [
    ["sia", "Why you are asked: x.\n\nThe whole Order.\n"], ["agent", `## Goal\n\n${padded}\n  two  spaces\n`], ["sia", "\nWhat the agent said:\n"], ["agent", "Done."]]);
  assert.deepEqual(shown("K\n│ │ a table │\n│ │\n│\n│ \nK"), [["sia", "K\n"], ["agent", "│ a table │\n│\n\n\n"], ["sia", "K"]], "a line of the agent that starts with the mark stays inside, with it");
  assert.deepEqual(shown("Its mark is │ here\n │ x\n│x"), [["sia", "Its mark is │ here\n │ x\n│x"]], "only the mark at the start counts");
  const html = page(`K\n│ ## Goal\n│ \`\`\`\n│ ${NASTY}\n## not code\n│ \`\`\``);
  assert.match(html, /<\/span><b>## Goal<\/b>\n<code>```<\/code>\n<code>&lt;img/, "headings and code are set as such inside it");
  assert.match(html, /<\/blockquote><b>## not code<\/b>\n<blockquote/, "a fence that the agent leaves open does not reach what follows");
  assert.doesNotMatch(html, /<img/);
  for (const marked of [undefined, false, "true", 1]) {
    const old = page("What I want.\n│ x\nThe Kernel checked this.", { marked });
    assert.doesNotMatch(old, /<blockquote/, "an agent can write such a line itself in an item of an older SIA, and what follows would pass for SIA's");
    assert.match(old, /<div class="slip-text">What I want\.\n│ x\nThe Kernel checked this\.<\/div>/);
  }
});

test("the first line of a marked question is its heading, here and on Home, however long, and never what it is about", () => {
  const parts = (text, over = {}) => {
    const st = state({}, { inbox: INBOX({ items: [item(1, "question", { text, marked: true, ...over })] }) });
    const [, cls, head] = /<h3 class="([^"]*)">([\s\S]*?)<\/h3>/.exec(renderWaiting(st));
    assert.equal(esc(needsSummary(st).items[0].text), head, "Home's list has the same heading");
    return [cls, head, voicesOf(renderWaiting(st)).map(([, words]) => words).join("")];
  };
  const title = `Answer this request about the Kernel? ${"字".repeat(300)}`;
  assert.deepEqual(parts(`${title}\nWhy: x`), ["slip-head is-long", title, "Why: x"]);
  assert.deepEqual(parts("Answer this question about Paint the shed? Which colour?\nWhy: x", { about: "Paint the shed" }), ["slip-head", "Answer this question about Paint the shed? Which colour?", "Why: x"]);
  const old = (over) => /<h3 class="([^"]*)">([\s\S]*?)<\/h3>/.exec(renderWaiting(state({}, { inbox: INBOX({ items: [item(1, "question", over)] }) })))?.slice(1);
  assert.deepEqual([old({ about: "Paint the shed", text: "Which colour?" }), old({ about: "x".repeat(150) }), old({ text: "x".repeat(150) }), old({ text: "```\ncode\n```" })],
    [["slip-head", "Paint the shed"], ["slip-head", "x".repeat(150)], undefined, undefined], "one of an older SIA is shown as it always was");
});

test("what the keeper hands up has its own words in such a block too, and Home gives its first line", () => {
  const text = "Approve this Order? #16 Move the docs\nWhy you are asked: The keeper leaves this one to you. Its reason:\n│ I cannot tell which.\nIf you reject: nothing is built.";
  const st = state({}, { inbox: INBOX({ items: [], handedUp: [{ number: 3, at: "", by: "keeper", text, marked: true }, { number: 4, at: "", by: "keeper", text }] }) });
  const html = renderWaiting(st);
  assert.deepEqual([voicesOf(html).map(([who]) => who), html.split("<blockquote").length], [["sia", "agent", "sia"], 2]);
  assert.deepEqual(needsSummary(st).items.map((i) => i.text), ["Approve this Order? #16 Move the docs", text], "one of an older SIA is shown as it always was");
});

test("Stop, Resume, Abandon, Accept and Reject say the command they run or record", () => {
  const html = renderWaiting(state({}, { runs: [{ n: 315, id: "a-0315", why: "stopped", item: null, title: "" }] }));
  for (const command of ["sia stop", "sia answer 12", "sia accept 14", "sia reject 14"]) assert.ok(html.includes(`<code>${command}`), command);
});
