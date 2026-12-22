import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { PAGES, parseRoute, routeHref, runHref } from "../src/route.js";
import { renderNav, renderRun } from "../src/pages.js";
import { focusKeyOf } from "../src/focus.js";
import { needsSummary, initialWaiting } from "../src/waiting.js";

const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
const NONE = { state: "ok", count: 0, items: [], resumable: 0, problem: "" };
const route = (page) => ({ page, run: "", show: "" });

test("every address that the page writes is read back as the same page, Run and tab", () => {
  for (const p of PAGES) assert.deepEqual(parseRoute(routeHref({ page: p.id })), route(p.id));
  assert.deepEqual(parseRoute(runHref("a-0315")), { page: "runs", run: "a-0315", show: "" });
  assert.deepEqual(parseRoute(runHref("a/1 ?&#")), { page: "runs", run: "a/1 ?&#", show: "" });
  assert.deepEqual(parseRoute(routeHref({ page: "runs", show: "failed" })), { page: "runs", run: "", show: "failed" });
});

test("an empty, unknown or malformed address is Home, never an error", () => {
  for (const h of ["", "#", "#/", undefined, null, "#/nowhere", "#top", "#/home/x"]) assert.equal(parseRoute(h).page, "home", String(h));
  assert.equal(parseRoute("#/runs/%E0%A4%A").run, "%E0%A4%A", "a broken escape is kept as it is");
  assert.equal(parseRoute("#/factory/a-1").run, "", "only Runs has a page per Run");
});

test("the icon bar links every page, names it, and marks the one that is open", () => {
  const html = renderNav(route("factory"), { needs: NONE, hasLines: true });
  for (const p of PAGES) assert.match(html, new RegExp(`href="${routeHref({ page: p.id })}"[^>]*>.*?<span class="rail-label">${p.label}</span>`), p.id);
  assert.deepEqual([...html.matchAll(/href="([^"]*)" aria-current="page"/g)].map((m) => m[1]), ["#/factory"]);
  assert.match(renderNav({ page: "runs", run: "a-1", show: "" }, { needs: NONE, hasLines: false }), /href="#\/runs" aria-current="page"/, "a Run's page belongs to Runs");
});

test("Lines is in the bar only when there is a Line, or when its address is open", () => {
  assert.doesNotMatch(renderNav(route("home"), { needs: NONE, hasLines: false }), /#\/lines/);
  assert.match(renderNav(route("lines"), { needs: NONE, hasLines: false }), /#\/lines/);
});

test("the badge counts what waits, in words too; what could not be read shows as !, not as nothing", () => {
  const bar = (needs) => renderNav(route("home"), { needs: { ...NONE, ...needs }, hasLines: false });
  assert.doesNotMatch(bar({}), /badge/);
  assert.match(bar({ count: 3 }), /<span class="badge num" aria-hidden="true">3<\/span><span class="sr">, 3 waiting<\/span>/);
  assert.match(bar({ count: 140 }), />99\+<\/span><span class="sr">, 140 waiting/);
  assert.match(bar({ problem: "x" }), /class="badge"[^>]*>!<\/span><span class="sr">, could not be read in full/);
});

test("what needs you: open inbox items and question issues; not loaded, no server and not set up are told apart", () => {
  const data = { setup: null, inbox: { items: [{ n: 1, kind: "question", title: "Question (Run a-1)", text: "\nWhich colour?\nBlue or red." }, { n: 2, kind: "approval", title: "Please approve: x", text: "" }, { n: 3, kind: "new", title: "", text: "" }], unread: "" }, questions: { repo: "o/g", list: [{ number: 5, title: "Which first?" }] }, runs: [{ n: 9 }] };
  const of = (d, more = {}) => needsSummary({ ...initialWaiting(), available: true, data: d, ...more });
  assert.deepEqual(of(data), {
    state: "ok",
    count: 4,
    items: [{ kind: "Question", text: "Which colour?" }, { kind: "Approval", text: "Please approve: x" }, { kind: "Other", text: "Item 3" }, { kind: "Question issue", text: "Which first?" }],
    resumable: 1,
    problem: "",
  });
  assert.equal(needsSummary(initialWaiting()).state, "loading");
  assert.equal(needsSummary({ ...initialWaiting(), available: false }).state, "offline");
  assert.equal(of({ setup: { text: "x", command: "y" }, inbox: null, questions: null, runs: [] }).state, "setup");
  assert.match(of({ ...data, inbox: { error: "no such program" } }).problem, /inbox could not be read: no such program/);
  assert.match(of({ ...data, inbox: { items: [], unread: "???" } }).problem, /Part of the inbox/);
  assert.match(of({ ...data, questions: { repo: "o/g", error: "HTTP 502" } }).problem, /Question issues could not be read: HTTP 502/);
});

test("the page has one section per address, only Home open before the script runs, each with one h1", () => {
  const html = read("../index.html");
  const sections = [...html.matchAll(/<section class="page[^>]*data-page="(\w+)"([^>]*)>/g)];
  assert.deepEqual(sections.map((m) => m[1]).sort(), [...PAGES.map((p) => p.id), "run"].sort());
  assert.deepEqual(sections.filter((m) => !/\bhidden\b/.test(m[2])).map((m) => m[1]), ["home"]);
  assert.equal((html.match(/<h1 /g) ?? []).length, PAGES.length, "the Run page writes its own");
});

test("a redraw can find what had the keyboard focus again: a heading by its id, a link by its address, a block by its key", () => {
  const el = (tagName, more = {}) => ({ id: "", tagName, dataset: {}, getAttribute: () => null, ...more });
  const key = (e) => focusKeyOf(e, (s) => `<${s}>`);
  assert.equal(key(el("H1", { id: "run-title" })), "#<run-title>");
  assert.equal(key(el("A", { getAttribute: () => "#/runs/a-1" })), 'a[href="<#/runs/a-1>"]');
  assert.equal(key(el("LI", { dataset: { seg: "1:a|b" } })), '[data-seg="<1:a|b>"]');
  assert.equal(key(el("BUTTON", { dataset: { group: "harness", value: "codex" } })), '[data-group="<harness>"][data-value="<codex>"]');
  assert.equal(key(el("P")), null);
  assert.match(renderRun({ runs: [], notices: [] }, "a-1"), /<h1 id="run-title" tabindex="-1">/, "the heading that gets the focus has that id");
});

test("the page has a place for data problems above every page, apart from the banner whose age changes every few seconds", () => {
  const html = read("../index.html");
  assert.match(html, /<main[^>]*>\s*<div data-slot="banner" hidden><\/div>\s*<div data-slot="notices" hidden><\/div>/);
  assert.match(read("../src/main.js"), /notices: renderNotices\(vm\.notices, route\.page\)/);
});

test("only main.js touches the page; theme-init.js is the one exception", () => {
  const dir = new URL("../src/", import.meta.url);
  const users = readdirSync(dir).filter((f) => f.endsWith(".js") && /(?<![.\w])(document|window|location|history)\.\w/.test(readFileSync(new URL(f, dir), "utf8").replace(/^\s*(\/\/|\*|\/\*).*$/gm, "")));
  assert.deepEqual(users.filter((f) => f !== "theme-init.js"), ["main.js"]);
});

test("the notices file names what was adapted and carries the licence texts; the page never shows the name", () => {
  const notices = read("../THIRD_PARTY_NOTICES.md");
  for (const owner of ["Copyright (C) 2026 Tencent", "Copyright (c) 2026 Harness UI contributors", "Copyright (c) 2026 cocofhu"]) assert.ok(notices.includes(owner), owner);
  assert.equal(notices.match(/Permission is hereby granted, free of charge/g).length, 3);
  for (const f of ["../index.html", "../src/pages.js", "../src/render.js", "../src/home.js", "../src/main.js"]) assert.doesNotMatch(read(f), /loopforge|tencent/i, f);
});
