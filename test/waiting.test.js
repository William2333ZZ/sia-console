import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseInbox, siaCommand, orderRequest, resumableRuns, initialWaiting, clickWaiting, applyWaitingResult, confirmText, TEXT_MAX } from "../src/waiting.js";
import { renderWaiting } from "../src/render.js";

const NASTY = `<img src=x onerror=alert(1)> $(rm -rf ~) ; \`id\` && echo "hi" | cat > /tmp/x 'q' \\ & <script>fetch('/api/waiting/stop')</script>`;
// The shape the real Kernel prints: blank first line, a blank line between items, an optional trailing section.
const INBOX = `
【第 12 项】问题（工作项 console#82；尝试 a-0315）
Which database should I use?

## Options
  1. Postgres
  2. SQLite
  ▸ 分诊 Agent 的建议：SQLite
回答：sia answer 12 "你的回答"

【第 14 项】请批准：选活提出的工作项（尝试 a-0316）
Approve the spec "Legend for the timeline"?
批准：sia accept 14 ["说明"]；不批准：sia reject 14 "原因"

【第 13 项】请批准：修改已锁定的任务单（尝试 a-0315）
Change ticket 2: drop the dark-mode clause.
批准：sia accept 13 ["说明"]；不批准：sia reject 13 "原因"

分诊 Agent 直接决定了的（不用你处理）：
【分诊 7】问题（尝试 a-0300）：用哪个端口 → 8790
`;
const DATA = (over = {}) => ({ configFile: "/home/o/.sia-console/config.json", missing: [], inbox: { ...parseInbox(INBOX), raw: INBOX }, questions: { repo: "o/goal", list: [] }, runs: [], runsError: null, repos: ["o/sia", "o/console"], ...over });
const state = (over = {}, data = {}) => ({ ...initialWaiting(), available: true, data: DATA(data), ...over });
const buttons = (html) => [...html.matchAll(/<button\b[^>]*>/g)].map((m) => m[0]);

test("the listing is parsed from what `sia inbox` printed: question, approval, amendment, newest first", () => {
  const { items, decided } = parseInbox(INBOX);
  assert.deepEqual(items.map((i) => [i.n, i.kind, i.act, i.run, i.runN]), [[14, "approval", "verdict", "a-0316", 316], [13, "amendment", "verdict", "a-0315", 315], [12, "question", "answer", "a-0315", 315]]);
  assert.equal(items[2].title, "问题（工作项 console#82；尝试 a-0315）");
  assert.equal(items[2].text, "Which database should I use?\n\n## Options\n  1. Postgres\n  2. SQLite\n  ▸ 分诊 Agent 的建议：SQLite");
  assert.equal(items[0].text, 'Approve the spec "Legend for the timeline"?');
  assert.equal(decided, "分诊 Agent 直接决定了的（不用你处理）：\n【分诊 7】问题（尝试 a-0300）：用哪个端口 → 8790", "already decided: kept apart, never an item");
});

// What the Kernel prints since 2026-12-13, as quoted in work item #86 (the item texts are elided there too).
const INBOX_EN = `3 waiting for you:

[item 366] Please approve: Order that picking says another Order did; please close it (Run a-0583)
...
Approve: sia accept 366 ["note"]; reject: sia reject 366 "reason"

[item 369] Question (Run 588 (picking) raised this for you to decide; ...; Run a-0588)
...
Answer: sia answer 369 "your answer"
`;
// The same two items in the markers the older Kernel printed (the shape in the README, from real output).
const INBOX_ZH = `
【第 366 项】请批准：选活提出的工作项（尝试 a-0583）
...
批准：sia accept 366 ["说明"]；不批准：sia reject 366 "原因"

【第 369 项】问题（工作项 console#82；尝试 a-0588）
...
回答：sia answer 369 "你的回答"
`;

test("the English inbox and the old Chinese one give the same items: number, kind, Run, text, the command each takes", () => {
  const fields = (text) => parseInbox(text).items.map((i) => [i.n, i.kind, i.act, i.run, i.runN, i.text]);
  const expected = [[369, "question", "answer", "a-0588", 588, "..."], [366, "approval", "verdict", "a-0583", 583, "..."]];
  assert.deepEqual(fields(INBOX_EN), expected);
  assert.deepEqual(fields(INBOX_ZH), expected);
  for (const text of [INBOX_EN, INBOX_ZH]) assert.deepEqual([parseInbox(text).decided, parseInbox(text).unread], ["", ""], "nothing left over");
  const en = parseInbox(INBOX_EN).items;
  assert.equal(en[0].title, "Question (Run 588 (picking) raised this for you to decide; ...; Run a-0588)");
  assert.equal(en[1].title, "Please approve: Order that picking says another Order did; please close it (Run a-0583)");
  // The panel gives each the controls its last line names, and the Run it came from.
  const html = renderWaiting(state({}, { inbox: { ...parseInbox(INBOX_EN), raw: INBOX_EN } }));
  assert.match(html, /<span class="w-kind wk-question">Question<\/span><b class="mono">#369<\/b><span class="muted">asked by Run a-0588<\/span>/);
  assert.match(html, /<span class="w-kind wk-approval">Approval<\/span><b class="mono">#366<\/b><span class="muted">asked by Run a-0583<\/span>/);
  const of = (n) => buttons(html).filter((b) => b.includes(`data-n="${n}"`)).map((b) => /data-w="(\w+)"/.exec(b)[1]);
  assert.deepEqual([of(369), of(366)], [["answer"], ["accept", "reject"]]);
  assert.doesNotMatch(html, /could not be read/);
  // The English markers are as strict as the Chinese ones: the last line must name this item.
  const p = (s) => parseInbox(s).items.map((i) => [i.n, i.kind, i.act, i.run]);
  assert.deepEqual(p('[item 5] Question (Run a-0001)\r\nwhy?\r\nAnswer: sia answer 5 "your answer"\r\n'), [[5, "question", "answer", "a-0001"]]);
  assert.deepEqual(p('[item 5] Question\nwhy?\nAnswer: sia answer 50 "your answer"\n'), [[5, "question", null, ""]]);
  assert.deepEqual(p("[item 5] Question (Run 12 (picking) asked)\nwhy?\n"), [[5, "question", null, ""]], "a Run is only `Run a-N`");
  assert.deepEqual(p('[item 5] Something new (Run a-0002)\nhm\nApprove: sia accept 5 ["note"]; reject: sia reject 5 "reason"\n'), [[5, "other", "verdict", "a-0002"]]);
  const mid = parseInbox('[item 5] Question\nAnswer: sia answer 5 "x"\nand then more\n').items[0];
  assert.deepEqual([mid.act, mid.text], [null, 'Answer: sia answer 5 "x"\nand then more']);
});

test("the inbox of a home without the triage Agent, as SIA's kernel/decision.py prints it, gives the same items", () => {
  const text = `2 items wait for you:

[Item 1] Question (Order #3; Run a-0002)
Which database should I use?
Answer: sia answer 1 "your answer"

[Item 2] Please approve: a new Kernel (Run a-0004)
It changes the limits.
Approve: sia accept 2 ["note"]; reject: sia reject 2 "reason"
`;
  const { items, decided, unread } = parseInbox(text);
  assert.deepEqual(items.map((i) => [i.n, i.kind, i.act, i.run, i.text]), [[2, "approval", "verdict", "a-0004", "It changes the limits."], [1, "question", "answer", "a-0002", "Which database should I use?"]]);
  assert.deepEqual([decided, unread], ["", ""]);
  assert.equal(parseInbox("1 items wait for you:\n\n[Item 1] Question (; Run a-0002)\nx\n").unread, "");
});

test("what the triage Agent decided is kept apart in English too", () => {
  const section = 'Decided directly by the triage agent (the latest 1; if you disagree, change it: sia overrule <number> "reason"):\n[triage 7] approve: Which port? (Run a-0300; small)';
  assert.deepEqual(parseInbox(`Nothing waits for your answer or approval.\n\n${section}\n`), { items: [], decided: section, unread: "" });
});

test("nothing waiting, in either language, is an empty list and not unread text", () => {
  for (const none of ["", undefined, "没有等你处理的事。\n", "Nothing waits for your answer or approval.\n", "Nothing is waiting for your answer or approval.\n", "\n\n"]) {
    assert.deepEqual(parseInbox(none), { items: [], decided: "", unread: "" }, String(none));
    const html = renderWaiting(state({}, { inbox: { ...parseInbox(none), raw: String(none ?? "") } }));
    assert.match(html, /Nothing is waiting on you\./);
    assert.doesNotMatch(html, /could not be read/);
  }
});

test("text that is not in the Kernel's markers is kept and shown with a note, never dropped", () => {
  for (const odd of ["#5 question a-0001\nfoo", "[5] 问题", " 【第 5 项】问题", "【第5项】问题", "[item5] Question", "[ITEM 5] Question", "2 items are waiting:", "Nothing waits."]) {
    const parsed = parseInbox(`${odd}\n`);
    assert.deepEqual(parsed, { items: [], decided: "", unread: odd.trim() }, odd);
    const html = renderWaiting(state({}, { inbox: { ...parsed, raw: "" } }));
    assert.ok(html.includes(`<b>Part of the inbox could not be read.</b>`) && html.includes(`<div class="w-raw"><pre>${odd.trim()}</pre></div>`), odd);
    assert.doesNotMatch(html, /Nothing is waiting on you/, "unread text may be something waiting");
  }
  // Unknown text before the first item is kept next to the items that were read; it gets no controls.
  const mixed = parseInbox(`A new kind of header ${NASTY}\n\n${INBOX_EN}`);
  assert.deepEqual([mixed.items.map((i) => i.n), mixed.unread], [[369, 366], `A new kind of header ${NASTY}`]);
  const html = renderWaiting(state({}, { inbox: { ...mixed, raw: "" } }));
  assert.match(html, /data-item="369"[\s\S]*data-item="366"[\s\S]*Part of the inbox could not be read/);
  assert.doesNotMatch(html, /<img|<script/);
  assert.deepEqual([...new Set(buttons(html).map((b) => /data-n="(\d+)"/.exec(b)?.[1]).filter(Boolean))], ["369", "366"]);
});

test("parsing is strict on the Kernel's markers: a missing Run, no closing command line, a repeated number", () => {
  // Only a decided section: nothing is waiting.
  assert.deepEqual(parseInbox("\n分诊 Agent 直接决定了的：\n【分诊 1】x\n"), { items: [], decided: "分诊 Agent 直接决定了的：\n【分诊 1】x", unread: "" });
  // Kind comes from the header; the actions come from the last line, and only when it names this item.
  const p = (s) => parseInbox(s).items.map((i) => [i.n, i.kind, i.act, i.run]);
  assert.deepEqual(p('【第 5 项】问题（尝试 a-0001）\r\nwhy?\r\n回答：sia answer 5 "你的回答"\r\n'), [[5, "question", "answer", "a-0001"]]);
  assert.deepEqual(p("【第 5 项】问题\nwhy?\n"), [[5, "question", null, ""]], "no closing command line: no actions");
  assert.deepEqual(p('【第 5 项】问题\nwhy?\n回答：sia answer 50 "你的回答"\n'), [[5, "question", null, ""]], "a command line for another item does not count");
  assert.deepEqual(p('【第 5 项】请批准：别的什么（尝试 a-0002）\nok?\n批准：sia accept 5 ["说明"]；不批准：sia reject 5 "原因"\n'), [[5, "approval", "verdict", "a-0002"]]);
  assert.deepEqual(p("【第 5 项】新种类（尝试 a-0002）\nhm\n"), [[5, "other", null, "a-0002"]]);
  // A command line in the middle of the text is text; only the last line counts.
  const mid = parseInbox('【第 5 项】问题\n回答：sia answer 5 "x"\nand then more\n').items[0];
  assert.deepEqual([mid.act, mid.text], [null, '回答：sia answer 5 "x"\nand then more']);
  // A marker inside the decided section is not an item.
  assert.deepEqual(parseInbox("【第 5 项】问题\nq\n\n分诊 Agent 直接决定了的：\n【第 6 项】问题\n").items.map((i) => i.n), [5]);
  assert.deepEqual(parseInbox("【第 5 项】问题（尝试 a-1）\n\n【第 5 项】问题（尝试 a-2）\n").items.map((i) => i.run), ["a-1"]);
});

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

test("an Order from the form: only to a registered project, with a one-line title and a body", () => {
  const repos = ["o/sia", "o/console"];
  assert.deepEqual(orderRequest({ repo: "o/console", title: "  Add a legend ", body: " What: a legend\n" }, repos), { repo: "o/console", title: "Add a legend", body: "What: a legend" });
  for (const bad of [{ repo: "evil/repo", title: "t", body: "b" }, { title: "t", body: "b" }, { repo: "o/sia", title: "", body: "b" }, { repo: "o/sia", title: "a\nb", body: "b" }, { repo: "o/sia", title: "t", body: " " }, { repo: "o/sia", title: "t".repeat(201), body: "b" }, null])
    assert.ok(orderRequest(bad, repos).error, JSON.stringify(bad));
  assert.ok(orderRequest({ repo: "o/sia", title: "t", body: "b" }, []).error);
});

test("Runs offered for Resume and Abandon: stopped ones, and waiting ones with no open item", () => {
  const live = { runs: [{ id: "a-0315", state: "waiting", item: 82, title: "Panel" }, { id: "a-0317", state: "waiting" }, { id: "a-0310", state: "stopped", item: 7, title: "Old" }, { id: "a-0318", state: "running" }, { id: "a-0300", state: "succeeded" }, { id: "weird", state: "stopped" }, null] };
  const { items } = parseInbox(INBOX);
  assert.deepEqual(resumableRuns(live, items), [{ n: 317, id: "a-0317", why: "answered", item: null, title: "" }, { n: 310, id: "a-0310", why: "stopped", item: 7, title: "Old" }]);
  assert.deepEqual(resumableRuns(live, []).map((r) => r.n), [317, 315, 310]);
  assert.deepEqual(resumableRuns(live, null).map((r) => r.n), [310], "inbox unreadable: only stopped Runs");
  assert.deepEqual(resumableRuns(live, [{ n: 1, runN: null }]).map((r) => r.n), [310], "an item with no Run stated: only stopped Runs");
  for (const empty of [null, {}, { runs: "x" }, { runs: [] }]) assert.deepEqual(resumableRuns(empty, []), []);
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
  assert.deepEqual(clickWaiting(typed, { action: "answer", n: "12" }).request, { action: "answer", body: { n: 12, text: NASTY } });
  assert.deepEqual(clickWaiting(typed, { action: "accept", n: "14" }).request, { action: "accept", body: { n: 14 } });
  assert.deepEqual(clickWaiting(typed, { action: "accept", n: "13" }).request, { action: "accept", body: { n: 13, note: "keep it" } });
  assert.deepEqual(clickWaiting(typed, { action: "reject", n: "13" }).request, { action: "reject", body: { n: 13, reason: "keep it" } });
  assert.deepEqual(clickWaiting(typed, { action: "resume", n: "315" }).request, { action: "resume", body: { n: 315 } });
  const empty = clickWaiting(typed, { action: "reject", n: "14" });
  assert.equal(empty.request, null);
  assert.match(empty.state.notice, /reason for rejecting is empty/);
  assert.match(clickWaiting(state(), { action: "answer", n: "12" }).state.notice, /answer is empty/);
  assert.equal(clickWaiting(state({ busy: true, drafts: { "reply:12": "x" } }), { action: "answer", n: "12" }).request, null, "one command at a time");
  assert.equal(clickWaiting(typed, { action: "approve", n: "12" }).request, null);
  // Only the action the Kernel said the item takes, and only for an item that is in the list.
  for (const [action, n] of [["accept", "12"], ["reject", "12"], ["answer", "13"], ["answer", "99"], ["accept", "99"]]) {
    const r = clickWaiting({ ...typed, drafts: { [`reply:${n}`]: "x" } }, { action, n });
    assert.equal(r.request, null, `${action} ${n}`);
    assert.match(r.state.notice, /does not take that action/);
  }
});

test("the Order form posts the typed Order to the chosen project and refuses an incomplete one", () => {
  const typed = state({ drafts: { "order:title": "Add a legend", "order:body": "What: a legend" } });
  assert.deepEqual(clickWaiting(typed, { action: "order" }).request, { action: "order", body: { repo: "o/sia", title: "Add a legend", body: "What: a legend" } });
  assert.equal(clickWaiting({ ...typed, drafts: { ...typed.drafts, "order:repo": "o/console" } }, { action: "order" }).request.body.repo, "o/console");
  assert.equal(clickWaiting({ ...typed, drafts: { ...typed.drafts, "order:repo": "evil/repo" } }, { action: "order" }).request, null);
  assert.match(clickWaiting(state(), { action: "order" }).state.notice, /needs a title/);
});

test("after an action the item leaves the list and the command's result line is shown; a failure keeps it", () => {
  const typed = state({ busy: true, drafts: { "reply:12": "Use SQLite." } });
  const ok = applyWaitingResult(typed, { action: "answer", body: { n: 12, text: "Use SQLite." } }, { ok: true, result: "answered #12" });
  assert.deepEqual(ok.data.inbox.items.map((i) => i.n), [14, 13]);
  assert.deepEqual([ok.busy, ok.result, ok.drafts], [false, { ok: true, text: "answered #12" }, {}]);
  const html = renderWaiting(ok);
  assert.match(html, /<p class="w-result is-ok" role="status"><b>Done:<\/b> answered #12<\/p>/);
  assert.doesNotMatch(html, /data-item="12"/);

  const failed = applyWaitingResult(typed, { action: "answer", body: { n: 12, text: "x" } }, { ok: false, error: "item 12 is <not> open" });
  assert.equal(failed.data.inbox.items.length, 3);
  assert.equal(failed.drafts["reply:12"], "Use SQLite.");
  assert.match(renderWaiting(failed), /<b>Failed:<\/b> item 12 is &lt;not&gt; open/);

  const runs = state({}, { runs: [{ n: 315, id: "a-0315", why: "stopped", item: null, title: "" }] });
  assert.deepEqual(applyWaitingResult(runs, { action: "abandon", body: { n: 315, confirm: true } }, { ok: true, result: "abandoned" }).data.runs, []);
  const filed = applyWaitingResult(state({ drafts: { "order:title": "t", "order:body": "b", "order:repo": "o/console" } }), { action: "order", body: {} }, { ok: true, result: "Filed o/console#42.", url: "https://github.com/o/console/issues/42" });
  assert.deepEqual(filed.drafts, { "order:repo": "o/console" });
  assert.match(renderWaiting(filed), /<a href="https:\/\/github\.com\/o\/console\/issues\/42" target="_blank" rel="noopener noreferrer">Filed o\/console#42\.<\/a>/);
  assert.doesNotMatch(renderWaiting({ ...filed, result: { ok: true, text: "x", url: "javascript:alert(1)" } }), /<a /);
  const listed = applyWaitingResult(initialWaiting(), { action: "list", body: {} }, { ok: true, data: DATA() });
  assert.deepEqual([listed.available, listed.data.inbox.items.length], [true, 3]);
});

test("the panel lists each item with its number, kind, Run and full text, and the controls its kind takes", () => {
  const html = renderWaiting(state());
  assert.match(html, /<h2>Waiting on you<\/h2>/);
  assert.ok(html.indexOf('data-item="14"') < html.indexOf('data-item="13"') && html.indexOf('data-item="13"') < html.indexOf('data-item="12"'), "newest first");
  assert.match(html, /<span class="w-kind wk-question">Question<\/span><b class="mono">#12<\/b><span class="muted">asked by Run a-0315<\/span>/);
  assert.match(html, /<span class="w-kind wk-approval">Approval<\/span><b class="mono">#14<\/b>/);
  assert.match(html, /<span class="w-kind wk-amendment">Amendment<\/span><b class="mono">#13<\/b>/);
  assert.match(html, /<p class="w-title">问题（工作项 console#82；尝试 a-0315）<\/p><div class="w-text">Which database should I use\?\n\n## Options\n {2}1\. Postgres\n {2}2\. SQLite\n {2}▸ 分诊 Agent 的建议：SQLite<\/div>/);
  const of = (n) => buttons(html).filter((b) => b.includes(`data-n="${n}"`)).map((b) => /data-w="(\w+)"/.exec(b)[1]);
  assert.deepEqual(of(12), ["answer"]);
  assert.deepEqual(of(14), ["accept", "reject"]);
  assert.deepEqual(of(13), ["accept", "reject"]);
  assert.match(html, /<textarea data-w-draft="reply:12"/);
  assert.match(html, /What <code>sia inbox<\/code> printed/);
  assert.doesNotMatch(renderWaiting(state({}, { inbox: { items: [], decided: "", raw: "" } })), /[一-鿿]/, "the panel's own text is English");
  assert.ok(!buttons(html).some((b) => /approv/i.test(b)), "no control approves an Order");
  // What the triage Agent already decided is shown apart, as text, with no controls.
  const decided = /<details class="w-raw"><summary>Already decided by the triage Agent \(not waiting on you\)<\/summary><pre>([^<]*)<\/pre><\/details>/.exec(html);
  assert.match(decided[1], /【分诊 7】/);
  assert.doesNotMatch(html, /data-item="7"|data-n="7"/);
  // An item whose last line names no command gets no controls at all, whatever its kind.
  for (const text of ["【第 9 项】新种类（尝试 a-0002）\nhm\n", "【第 9 项】问题（尝试 a-0002）\nhm\n", "【第 9 项】请批准：x\nhm\n"]) {
    const odd = renderWaiting(state({}, { inbox: { ...parseInbox(text), raw: text } }));
    assert.match(odd, /data-item="9"[\s\S]*there is nothing to click here/);
    assert.deepEqual(buttons(odd).filter((b) => b.includes('data-n="9"')), [], text);
    assert.doesNotMatch(odd, /data-w-draft="reply:9"/);
  }
  assert.match(renderWaiting(state({}, { inbox: { ...parseInbox("【第 9 项】新种类\nhm\n"), raw: "" } })), /<span class="w-kind wk-other">Other<\/span>/);
});

test("text with HTML and shell metacharacters is shown literally, wherever it comes from", () => {
  const parsed = parseInbox(`【第 21 项】问题 ${NASTY}（尝试 a-0400）\n${NASTY}\n回答：sia answer 21 "你的回答"\n\n分诊 Agent 直接决定了的：\n${NASTY}\n`);
  assert.deepEqual([parsed.items[0].title, parsed.items[0].text, parsed.items[0].act], [`问题 ${NASTY}（尝试 a-0400）`, NASTY, "answer"]);
  const st = state(
    { drafts: { "reply:21": NASTY, "order:title": NASTY, "order:body": `</textarea>${NASTY}` }, result: { ok: true, text: NASTY }, notice: NASTY },
    { inbox: { ...parsed, raw: NASTY }, questions: { repo: "o/goal", list: [{ number: 5, title: NASTY, url: "https://github.com/o/goal/issues/5" }] }, runs: [{ n: 400, id: "a-0400", why: "stopped", item: 82, title: NASTY }], repos: ["o/sia"] },
  );
  const html = renderWaiting(st);
  assert.doesNotMatch(html, /<img|<script|onerror=alert\(1\)>/);
  assert.equal(html.split("&lt;img src=x onerror=alert(1)&gt; $(rm -rf ~) ; `id` &amp;&amp; echo &quot;hi&quot; | cat &gt; /tmp/x &#39;q&#39; \\ &amp; &lt;script&gt;").length - 1, 11, "item title and text, decided, raw, draft, question title, Run title, order title and body, result, notice");
  assert.equal(html.split("</textarea>").length - 1, 2, "typed text cannot close its box");
  assert.match(html, /<a href="https:\/\/github\.com\/o\/goal\/issues\/5" target="_blank" rel="noopener noreferrer">#5<\/a>/);
  // The item's text never becomes a control or an attribute: the only buttons are the panel's own.
  assert.deepEqual([...new Set(buttons(html).map((b) => /data-w="([^"]*)"/.exec(b)[1]))].sort(), ["abandon", "answer", "order", "refresh", "resume", "stop"]);
  // A question link that is not a GitHub issue address is not made a link.
  assert.doesNotMatch(renderWaiting(state({}, { questions: { repo: "o/goal", list: [{ number: 5, title: "t", url: "javascript:alert(1)" }] } })), /<a /);
});

test("375 and 1440 wide: the panel's text wraps instead of scrolling sideways, and the fields never exceed the panel", () => {
  const css = readFileSync(new URL("../src/styles/app.css", import.meta.url), "utf8");
  const start = css.indexOf("/* Waiting on you");
  const own = css.slice(start, css.indexOf("\n:focus-visible", start));
  assert.ok(start > 0 && own.length > 0);
  assert.match(own, /\.waiting \{[^}]*grid-column: 1 \/ -1;[^}]*min-width: 0/);
  for (const cls of ["w-text", "w-meta", "w-hint", "w-error", "w-setup", "w-result", "w-confirm", "w-raw pre"]) assert.match(own, new RegExp(`\\.${cls} \\{[^}]*overflow-wrap: anywhere`), cls);
  assert.match(own, /\.w-text \{[^}]*white-space: pre-wrap/);
  assert.match(own, /\.w-actions \{[^}]*flex-wrap: wrap/);
  assert.match(own, /\.waiting textarea, \.waiting input, \.waiting select \{\s*width: 100%; min-width: 0/);
  assert.doesNotMatch(own, /white-space: nowrap|overflow-x|min-width: (?!0)/);
  assert.doesNotMatch(own, /animation|transition/, "nothing moves, so there is nothing to stop for reduced motion");
});

test("Stop and Abandon show what will happen and a confirmation button instead of acting", () => {
  const runs = [{ n: 315, id: "a-0315", why: "stopped", item: 82, title: "Panel" }, { n: 317, id: "a-0317", why: "answered", item: null, title: "" }];
  const idle = renderWaiting(state({}, { runs }));
  assert.match(idle, /<button type="button" class="btn" data-w="stop">Stop<\/button>/);
  assert.match(idle, /Run <span class="mono">315<\/span><\/b><span class="w-kind">Stopped<\/span>/);
  assert.match(idle, /Run <span class="mono">317<\/span><\/b><span class="w-kind">All answers in<\/span>/);
  assert.deepEqual(buttons(idle).filter((b) => /data-n="31[57]"/.test(b)).map((b) => /data-w="(\w+)" data-n="(\d+)"/.exec(b).slice(1).join(" ")), ["resume 315", "abandon 315", "resume 317", "abandon 317"]);
  assert.doesNotMatch(idle, /data-w="confirm"/);

  const stop = renderWaiting(clickWaiting(state({}, { runs }), { action: "stop" }).state);
  assert.match(stop, /<div class="w-confirm" role="alert"><p>Stop SIA\? This runs `sia stop`/);
  assert.match(stop, /<button type="button" class="btn btn-primary" data-w="confirm" data-of="stop">Yes, stop<\/button>/);
  assert.doesNotMatch(stop, /data-w="stop"/);

  const abandon = renderWaiting(clickWaiting(state({}, { runs }), { action: "abandon", n: "315" }).state);
  assert.match(abandon, /Abandon Run 315\? This runs `sia abandon 315`/);
  assert.match(abandon, /data-w="confirm" data-n="315" data-of="abandon">Yes, abandon Run 315</);
  assert.match(abandon, /data-w="abandon" data-n="317"/, "only the Run that was clicked asks");
});

test("the panel says so when it is not set up, cannot read something, is empty, or has no server", () => {
  const unset = renderWaiting(state({}, { missing: ["siaHome", "siaBin"], inbox: null }));
  assert.match(unset, /<b>Not set up:<\/b> add <code>siaHome<\/code> and <code>siaBin<\/code> to <code>\/home\/o\/\.sia-console\/config\.json<\/code>, then restart <code>npm start<\/code>\./);
  assert.match(unset, /<code>siaHome<\/code> is the absolute path of the SIA home directory, for example <code>&quot;siaHome&quot;: &quot;\/home\/you\/sia-home&quot;<\/code>\./);
  assert.match(unset, /<code>siaBin<\/code> is the absolute path of the sia program, for example <code>&quot;siaBin&quot;: &quot;[^&]+&quot;<\/code>\./);
  const half = renderWaiting(state({}, { missing: ["siaBin"], inbox: null }));
  assert.match(half, /<b>Not set up:<\/b> add <code>siaBin<\/code> to /);
  assert.doesNotMatch(half, /siaHome/, "only what is missing is asked for");
  assert.doesNotMatch(unset, /data-w="(stop|resume|abandon|answer|accept|reject)"/);
  assert.match(unset, /data-w="order"/, "an Order can still be placed");
  assert.match(renderWaiting(state({}, { inbox: { error: "cannot run /x/sia (no such program)" } })), /The inbox could not be read:<\/b> cannot run \/x\/sia/);
  assert.match(renderWaiting(state({}, { inbox: { items: [], decided: "", raw: "没有等你处理的事。\n" } })), /Nothing is waiting on you\./);
  assert.match(renderWaiting(state({}, { questions: { repo: "o/goal", error: "HTTP 502" } })), /Open questions in o\/goal<\/h3><p class="w-error">Could not be read: HTTP 502/);
  assert.match(renderWaiting(state({}, { runsError: "/x/live.json does not exist" })), /The Runs could not be read: \/x\/live\.json does not exist/);
  assert.match(renderWaiting(state({}, { repos: [] })), /No project is registered/);
  assert.match(renderWaiting({ ...initialWaiting(), available: false }), /needs the local server/);
  assert.doesNotMatch(renderWaiting({ ...initialWaiting(), available: false }), /<button|<textarea/);
  assert.match(renderWaiting(initialWaiting()), /Loading…/);
  const busy = renderWaiting(state({ busy: true }));
  assert.ok(buttons(busy).length > 0 && buttons(busy).every((b) => b.includes(" disabled")), "nothing can be clicked while a command runs");
});
