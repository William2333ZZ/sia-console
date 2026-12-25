import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { PAGES, parseRoute, projectHref, routeHref, runHref } from "../src/route.js";
import { renderHomeNeeds, renderNav, renderNeedsFigures, renderNow, renderRun, renderRuns, renderSteps } from "../src/pages.js";
import { buildConsole } from "../src/model.js";
import { figures } from "../src/home.js";
import { focusKeyOf, focusPath } from "../src/focus.js";
import { needsSummary, initialWaiting } from "../src/waiting.js";
import { listRuns } from "../src/runs.js";
import { renderWaiting } from "../src/render.js";

const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
const NONE = { state: "ok", count: 0, items: [], resumable: 0, problem: "" };
const FIGS = { busy: null, inFlight: null, waiting: null, version: null };
const bar = (page, { needs = NONE, figs = FIGS, vm = null, ...more } = {}) => renderNav({ page, run: "", show: "", ...more }, { needs, figs, vm });
/** What the menu says beside each page's name. */
const counts = (html) => Object.fromEntries([...html.matchAll(/href="#\/(\w*)"[\s\S]*?<\/a>/g)].map((m) => [m[1] || "home", /class="nav-c">([^<]*)</.exec(m[0])?.[1] ?? ""]));
const route = (page) => ({ page, run: "", project: "", show: "" });

test("every address that the page writes is read back as the same page, Run, project and tab", () => {
  for (const p of PAGES) assert.deepEqual(parseRoute(routeHref({ page: p.id })), route(p.id));
  assert.deepEqual(parseRoute(runHref("a-0315")), { ...route("runs"), run: "a-0315" });
  assert.deepEqual(parseRoute(runHref("a/1 ?&#")), { ...route("runs"), run: "a/1 ?&#" });
  assert.deepEqual(parseRoute(routeHref({ page: "runs", show: "failed" })), { ...route("runs"), show: "failed" });
  assert.deepEqual(parseRoute(projectHref("my-app")), { ...route("projects"), project: "my-app" });
});

test("an empty, unknown or malformed address is Home, never an error", () => {
  for (const h of ["", "#", "#/", undefined, null, "#/nowhere", "#top", "#/home/x"]) assert.equal(parseRoute(h).page, "home", String(h));
  assert.equal(parseRoute("#/runs/%E0%A4%A").run, "%E0%A4%A", "a broken escape is kept as it is");
  assert.equal(parseRoute("#/factory/a-1").run, "", "only Runs has a page per Run");
});

test("the menu numbers every page in its order, names it, and marks the one that is open", () => {
  const html = bar("factory");
  assert.deepEqual([...html.matchAll(/<a class="nav-item[^"]*" href="([^"]*)"[^>]*><span class="nav-n" aria-hidden="true">(\d\d)<\/span><span class="nav-name">([^<]*)</g)].map((m) => m.slice(1)), PAGES.map((p, i) => [routeHref({ page: p.id }), `0${i + 1}`, p.label]));
  assert.deepEqual([...html.matchAll(/href="([^"]*)" aria-current="page"/g)].map((m) => m[1]), ["#/factory"]);
  assert.match(bar("runs", { run: "a-1" }), /href="#\/runs" aria-current="page"/, "a Run's page belongs to Runs");
  const shell = read("../index.html");
  const eyebrows = shell.split("<section class=\"page\"").slice(1).map((part) => [/data-page="(\w+)"/.exec(part)[1], /class="eyebrow-id">(\d\d)</.exec(part)?.[1]]).filter(([, no]) => no);
  assert.deepEqual(eyebrows, PAGES.map((p, i) => [p.id, `0${i + 1}`]), "a page's own number is the one in the menu");
});

test("the menu counts only what the data knows; before the data there is no count at all", () => {
  assert.deepEqual(counts(bar("home", { needs: { ...NONE, state: "loading" } })), { home: "", factory: "", runs: "", needs: "", results: "", lines: "", projects: "" });
  const seats = [{ id: 1, state: "busy", segments: [] }, { id: 2, state: "idle", segments: [] }];
  const vm = buildConsole({ window: { start: "2026-12-14T09:00:00Z", end: "2026-12-14T10:00:00Z" }, records: "read", seats, run_stats: { total: 295 }, version: { current: 12 } }, { source: { kind: "live", contact: "live", reason: "" } });
  assert.deepEqual(counts(bar("home", { vm, figs: figures(vm, NONE) })), { home: "", factory: "1/2 busy", runs: "295", needs: "clear", results: "v12", lines: "", projects: "0" });
  const bare = buildConsole({ warnings: ["config.json is not valid JSON"] });
  assert.deepEqual(counts(bar("home", { vm: bare, figs: figures(bare, NONE) })), { home: "", factory: "", runs: "", needs: "clear", results: "", lines: "", projects: "" });
});

test("the menu says how many things wait; what is not known is said to be unknown, never clear", () => {
  const needs = (over) => bar("home", { needs: { ...NONE, ...over } });
  const said = (over) => counts(needs(over)).needs;
  assert.equal(said({ count: 3 }), "3 open");
  assert.equal(said({ count: 140 }), "140 open");
  assert.equal(said({ count: 3, problem: "x" }), "3+ open", "at least that many");
  assert.equal(said({ problem: "x" }), "unknown");
  assert.equal(said({ state: "lost", count: 2 }), "unknown");
  for (const state of ["loading", "offline", "setup"]) assert.equal(said({ state }), "", state);
  assert.match(needs({ count: 1 }), /class="nav-item is-alert" href="#\/needs"/, "it stands out");
  for (const over of [{ problem: "x" }, { state: "lost" }]) assert.match(needs(over), /class="nav-item is-alert is-unknown" href="#\/needs"/, "so does not knowing, with a mark of its own");
  assert.doesNotMatch(needs({}), /is-alert/);
});

test("what needs you: open inbox items and question issues; not loaded, no server and not set up are told apart", () => {
  const data = { setup: null, inbox: { items: [{ n: 1, kind: "question", about: "Order #5", text: "\nWhich colour?\nBlue or red." }, { n: 2, kind: "approval", about: "spec", text: "" }, { n: 3, kind: "new", about: "", text: "" }], decided: [], handedUp: [], pastScreen: [] }, questions: { repo: "o/g", list: [{ number: 5, title: "Which first?" }] }, runs: [{ n: 9 }] };
  const of = (d, more = {}) => needsSummary({ ...initialWaiting(), available: true, data: d, ...more });
  assert.deepEqual(of(data), {
    state: "ok",
    count: 4,
    items: [{ kind: "Question", from: "", text: "Which colour?" }, { kind: "Approval", from: "", text: "spec" }, { kind: "Other", from: "", text: "Item 3" }, { kind: "Question issue", from: "#5", text: "Which first?" }],
    resumable: 1,
    problem: "",
  });
  assert.equal(needsSummary(initialWaiting()).state, "loading");
  assert.equal(needsSummary({ ...initialWaiting(), available: false }).state, "offline");
  assert.equal(of({ setup: { text: "x", command: "y" }, inbox: null, questions: null, runs: [] }).state, "setup");
  assert.match(of({ ...data, inbox: { error: "no such program" } }).problem, /inbox could not be read: no such program/);
  assert.match(of({ ...data, inbox: { old: true, printed: "x" } }).problem, /sia switch-kernel/);
  assert.match(of({ ...data, questions: { repo: "o/g", error: "HTTP 502" } }).problem, /Question issues could not be read: HTTP 502/);
});

test("the page has one section per address, only Home open before the script runs, each with one h1", () => {
  const html = read("../index.html");
  const sections = [...html.matchAll(/<section class="page[^>]*data-page="(\w+)"([^>]*)>/g)];
  assert.deepEqual(sections.map((m) => m[1]).sort(), [...PAGES.map((p) => p.id), "run", "project", "locked"].sort());
  assert.deepEqual(sections.filter((m) => !/\bhidden\b/.test(m[2])).map((m) => m[1]), ["home"]);
  assert.equal((html.match(/<h1 /g) ?? []).length, PAGES.length + 1, "a Run's page and a project's write their own");
});

test("a redraw can find what had the keyboard focus again: a heading by its id, a link by its address, a block by its key", () => {
  const el = (tagName, more = {}) => ({ id: "", tagName, dataset: {}, getAttribute: () => null, ...more });
  const key = (e) => focusKeyOf(e, (s) => `<${s}>`);
  assert.equal(key(el("H1", { id: "run-title" })), "#<run-title>");
  assert.equal(key(el("A", { getAttribute: () => "#/runs/a-1" })), 'a[href="<#/runs/a-1>"]');
  assert.equal(key(el("LI", { dataset: { seg: "1:a|b" } })), '[data-seg="<1:a|b>"]');
  assert.equal(key(el("BUTTON", { dataset: { group: "harness", value: "codex" } })), '[data-group="<harness>"][data-value="<codex>"]');
  assert.equal(key(el("P")), null);
  assert.equal(key(el("BUTTON", { dataset: { range: "30" } })), '[data-range="<30>"]');
  assert.equal(key(el("BUTTON", { dataset: { more: "1" } })), "[data-more]");
  assert.equal(key(el("BUTTON", { dataset: { copy: "3" } })), '[data-copy="<3>"]');
  assert.equal(key(el("BUTTON", { dataset: { w: "ask", n: "7" } })), '[data-w="<ask>"][data-n="<7>"]');
  assert.match(renderRun({ runs: [], notices: [] }, "a-1"), /<h1 class="run-title" id="run-title" tabindex="-1">/, "the heading that gets the focus has that id");
});

/** An element as focusPath sees it: its keys, the thing around it with that thing's neighbours, and its section's title. */
const inPage = (dataset, { spot = null, before = null, after = null, title = "" } = {}) => {
  const li = (key) => (key ? { dataset: { spot: key } } : null);
  const around = spot && { ...li(spot), previousElementSibling: li(before), nextElementSibling: li(after) };
  const section = { querySelector: () => (title ? { id: title } : null) };
  return { id: "", tagName: "BUTTON", dataset, getAttribute: () => null, closest: (selector) => (selector === "[data-spot]" ? around : section) };
};

test("what a click removes hands the keyboard focus on: to what took its place, its item, the next one, the one before, then the section's title", () => {
  const path = (...args) => focusPath(inPage(...args), (s) => s);
  assert.deepEqual(path({ w: "stop" }, { title: "controls-title" }), ['[data-w="stop"]', '[data-w="cancel"][data-of="stop"]', "#controls-title"], "Stop asks first; the focus is on Cancel, never on Yes");
  assert.deepEqual(path({ w: "abandon", n: "3" }, { spot: "run-3" }).slice(0, 2), ['[data-w="abandon"][data-n="3"]', '[data-w="cancel"][data-n="3"][data-of="abandon"]']);
  for (const w of ["cancel", "confirm"]) assert.equal(path({ w, n: "3", of: "abandon" }, { spot: "run-3" })[1], '[data-w="abandon"][data-n="3"]', w);
  const spots = ["item-9", "item-8", "item-10"].map((s) => `[data-spot="${s}"]`);
  assert.deepEqual(path({ w: "accept", n: "9" }, { spot: "item-9", after: "item-8", before: "item-10", title: "waiting-title" }), ['[data-w="accept"][data-n="9"]', ...spots, "#waiting-title"]);
  assert.deepEqual(path({ spot: "item-9" }, { spot: "item-9", title: "waiting-title" }), [spots[0], spots[0], "#waiting-title"], "the item itself, once it has the focus");
  assert.deepEqual(path({ clear: "1" }), ["[data-clear]", "[data-group]"]);
  assert.deepEqual(path({ more: "12" }), ["[data-more]", "li:nth-child(13) > .rrow"], "the first row that was not there before");
});

test("the pages write every place that the keyboard focus is sent to", () => {
  const home = { dir: "/h", local: true, sia: "sia" };
  const item = (n) => ({ n, kind: "question", run: "a-1", order: null, about: "", text: "Which?", triage: "", digest: "d" });
  const data = { setup: null, home, gh: true, inbox: { items: [item(9)], decided: [], handedUp: [], pastScreen: [] }, questions: null, orders: [], runs: [{ n: 3, id: "a-0003", why: "stopped", item: null, title: "" }], runsError: null, places: [{ id: "p", name: "p", where: "p", labels: [] }] };
  const html = (over) => renderWaiting({ ...initialWaiting(), available: true, data, ...over });
  for (const id of ["waiting-title", "controls-title", "order-title"]) assert.match(html(), new RegExp(`<h2 class="sub-title" id="${id}" tabindex="-1">`));
  for (const spot of ["item-9", "run-3"]) assert.match(html(), new RegExp(`<li [^>]*data-spot="${spot}" tabindex="-1">`));
  assert.match(html({ confirm: { action: "stop" } }), /data-w="cancel" data-of="stop"/);
  assert.match(html({ confirm: { action: "abandon", n: 3 } }), /data-w="cancel" data-n="3" data-of="abandon"/);
  const runs = Array.from({ length: 14 }, (_, i) => ({ id: `a-${i}`, state: "succeeded", started: "2026-12-10T10:00:00+08:00", ended: "2026-12-10T10:10:00+08:00" }));
  const vm = buildConsole({ runs });
  const list = renderRuns(vm, listRuns(vm.runs), 12);
  assert.match(list, /data-more="12"/);
  assert.equal(list.match(/<li><a class="rrow"/g).length, 12, "a row is an item with one link");
  const main = read("../src/main.js");
  const [noted, replaced, given] = ["const path = active ? focusPath(active, CSS.escape) : null;", "el.innerHTML = value;", "if (path) refocus(el, path);"].map((x) => main.indexOf(x));
  assert.ok(noted > 0 && noted < replaced && replaced < given, "the way out is noted before the block is replaced");
  assert.match(/function refocus[\s\S]*?\n}/.exec(main)[0], /pageTitle\(\)\?\.focus\(\{ preventScroll: true \}\);\n}$/, "and at the last there is always the page's title");
});

test("the page has a place for data problems above every page, apart from the banner whose age changes every few seconds", () => {
  const html = read("../index.html");
  assert.match(html, /<main[^>]*>\s*<div data-unlocked>\s*<div data-slot="banner" hidden><\/div>\s*<div data-slot="notices" hidden><\/div>/);
  assert.match(read("../src/main.js"), /notices: renderNotices\(vm\.notices, route\.page\)/);
});

test("only main.js touches the page; theme-init.js is the one exception", () => {
  const dir = new URL("../src/", import.meta.url);
  const users = readdirSync(dir).filter((f) => f.endsWith(".js") && /(?<![.\w])(document|window|location|history)\.\w/.test(readFileSync(new URL(f, dir), "utf8").replace(/^\s*(\/\/|\*|\/\*).*$/gm, "")));
  assert.deepEqual(users.filter((f) => f !== "theme-init.js"), ["main.js"]);
});

test("a title too long for the big type takes the smaller one; a Chinese letter counts for two", () => {
  const cls = (title) => /<h1 class="([^"]*)"/.exec(renderRun(buildConsole({ runs: [{ id: "a-1", title }] }), "a-1"))[1];
  assert.equal(cls("Fix the search"), "run-title");
  assert.equal(cls("x".repeat(60)), "run-title");
  assert.equal(cls("x".repeat(61)), "run-title is-long");
  assert.equal(cls("修".repeat(30)), "run-title");
  assert.equal(cls("修".repeat(31)), "run-title is-long");
});

test("Needs you says how many are open and how many of them are Orders to approve; nothing while that is not known", () => {
  const text = (needs) => renderNeedsFigures(needs, figures(null, needs)).replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
  const items = [{ kind: "Question" }, { kind: "Order to approve" }, { kind: "Failed Order" }];
  assert.equal(text(NONE), "0 open");
  assert.equal(text({ ...NONE, count: 3, items }), "3 open 2 Orders to approve");
  assert.equal(text({ ...NONE, count: 2, items: items.slice(0, 2) }), "2 open 1 Order to approve");
  assert.equal(text({ ...NONE, count: 1, items: [{ kind: "Question" }] }), "1 open");
  assert.equal(text({ ...NONE, state: "lost", count: 1 }), "— open");
  for (const state of ["loading", "offline"]) assert.equal(text({ ...NONE, state }), "");
});

test("a page's words from the data are escaped on Home too", () => {
  const evil = "<img src=x onerror=alert(1)>";
  const needs = { ...NONE, count: 1, items: [{ kind: evil, from: evil, text: evil }], problem: evil };
  const html = renderHomeNeeds(needs) + renderNow(null, { tone: "on", text: evil, why: evil }, FIGS) + renderSteps([{ id: "x", title: evil, state: "next", text: evil, command: evil }], { sia: evil });
  assert.ok(!html.includes("<img"));
  assert.ok(html.match(/&lt;img/g).length >= 8);
});
