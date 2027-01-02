// Today is one screen. What only a browser can say of it: that all of it is in sight, and that one gets through its hour with the pointer and with keys.
import { test } from "node:test";
import assert from "node:assert/strict";
import { CHROME } from "./chrome.js";
import { issue, line, open, run } from "./window.js";

const ago = (min) => new Date(Date.now() - min * 6e4), iso = (min) => ago(min).toISOString();
const visits = (all) => ({ started: iso(all[0][1]), stations: all.map(([station, from, to]) => ({ station, start: iso(from), end: to === undefined ? null : iso(to) })) });
const on = (name, n, state, ...all) => run(n, n, state, { agency: name, line: name, ...visits(all), ended: state === "running" ? null : iso(all.at(-1)[2] ?? 0) });
const NAMES = ["tea-shop", "holiday-planner", "invoice-reader"], FOURTH = "walking-club"; // nothing goes over the Line of the fourth
/** Three Lines, on each of which one issue came off, one is at the second station and one at the first. */
const RUNS = NAMES.flatMap((name, k) => [on(name, 10 * k + 11, "running", ["implement", 14 - k]), on(name, 10 * k + 12, "running", ["implement", 30, 7], ["review", 7]), on(name, 10 * k + 13, "succeeded", ["implement", 55, 40], ["review", 40, 33], ["check", 33, 32], ["land", 32, 25])]);
const waits = [run(50, 14, "failed", { result: "The check failed: 3 tests.", agency: "tea-shop", line: "tea-shop" }), run(51, 24, "failed", { result: "The check failed.", agency: "holiday-planner", line: "holiday-planner" })];
const answers = Array.from({ length: 300 }, (_, k) => ({ from: (Date.now() - (300 - k) * 12_000) / 1000 - 11, to: (Date.now() - (300 - k) * 12_000) / 1000, run: "a-0011", role: "implementer", input: 0, cache_read: 9000, cache_write: 0, output: 400 + (k % 7) * 300 }));
const HOME = {
  issues: NAMES.flatMap((name, k) => [1, 2, 3, 4, 5].map((n) => issue(10 * k + 10 + n, { title: `The ${name} says how long it is open on a holiday, part ${n}`, labels: [`project:${name}`], state: n === 3 ? "closed" : "open" }))),
  runs: [...RUNS, ...waits], lines: [...NAMES, FOURTH].map((name) => line(name, [name])), config: { projects: Object.fromEntries([...NAMES, FOURTH].map((name) => [name, { repo: `me/${name}`, goal: "It answers in a minute." }])) }, sia: { items: [] },
  machine: { processor: [80, 100], memory: [22 * 2 ** 30, 32 * 2 ** 30, 1], disk: [212e9, 994e9] },
  hour: Array.from({ length: 340 }, (_, k) => [20 + (k % 50), 10 + (k % 40), 65]),
  kept: { [`token-log/${new Date().toLocaleDateString("en-CA")}.jsonl`]: answers.map((a) => JSON.stringify(a)).join("\n") },
};
/** Much to do: two Lines of the four are at rest, SIA takes no issues for a project, and eleven things wait, the first of them with a long reason. */
const WHY = "It changes how every order is counted, and the shop has counted them by hand until now. The two numbers do not agree for the last three months. Somebody who knows the shop has to say which of them is right, and what becomes of the old orders.";
const LATELY = Array.from({ length: 20 }, (_, k) => on("tea-shop", 80 + k, "succeeded", ["implement", 300 + 9 * k, 292 + 9 * k], ["land", 292 + 9 * k, 291 + 9 * k]));
const failures = Array.from({ length: 10 }, (_, k) => run(60 + k, 60 + k, "failed", { result: "The check failed: 3 tests.", agency: NAMES[k % 2], line: NAMES[k % 2] }));
const MUCH = { ...HOME, runs: [...RUNS.filter((r) => r.line !== "invoice-reader"), ...LATELY, ...failures], issues: [...HOME.issues, ...failures.map((r) => issue(Number(r.order.slice(1)), { labels: [`project:${r.agency}`] })), issue(70, { labels: ["project:tea-shop"] })],
  kept: { ...HOME.kept, "items.json": { 14: { approved: true, lock: { project: "tea-shop", locked_at: iso(90) } } } },
  sia: { items: [{ number: 114, kind: "approval", approval: "follow_up", run: null, order: "#70", about: "Count the orders by the till", text: "SIA wants to start Order 70: count the orders by the till and no longer by hand.", triage: "" }], advice: [{ item: 114, order: null, answer: "yes", why: WHY, alone: "It touches money.", at: iso(9) }], closed_projects: [{ name: "invoice-reader", repo: "me/invoice-reader", since: Date.now() / 1000 - 4 * 86400, why: "me/invoice-reader is a public repository, and SIA writes nothing there.", settled_by: "sia project public invoice-reader yes" }] } };
/** What of Today is cut or lies over something else, by its words. */
const CUT = `(() => {
  const text = (e) => e.textContent.trim().slice(0, 40), box = (q) => document.querySelector(q).getBoundingClientRect(), all = (q) => [...document.querySelectorAll(q)].filter((e) => e.checkVisibility());
  const wide = all(".stands, .line-today header > *, .rec .bands h3, .channel h3, .reads p, .reads span, .scale small, .you .btn").filter((e) => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== "inline").map(text);
  const parts = all(".line-today, .channel"), over = parts.filter((e, k) => k && e.getBoundingClientRect().top < parts[k - 1].getBoundingClientRect().bottom - 1).map(text);
  const tall = all(".channel").filter((e) => e.querySelector(".reads").offsetHeight > e.offsetHeight + 1).map(text);
  const under = [".rec", ".you", ".also"].filter((q) => box(q).bottom > innerHeight);
  const small = all("main *").filter((e) => [...e.childNodes].some((n) => n.nodeType === 3 && n.data.trim()) && parseFloat(getComputedStyle(e).fontSize) < 12).map(text);
  return { wide, over, tall, under, small, scrolls: document.documentElement.scrollHeight > innerHeight || document.documentElement.scrollWidth > innerWidth };
})()`;
const FINE = { wide: [], over: [], tall: [], under: [], small: [], scrolls: false };
const card = `document.querySelector(".then")?.innerText.replace(/\\s+/g, " ") ?? null`;

test("Today in a browser", { skip: !CHROME && "there is no Chrome here", timeout: 110_000 }, async (t) => {
  const p = await open({ ...HOME, size: [1920, 810] });
  await p.until(`document.querySelectorAll(".channel").length === 3 && document.querySelector(".strip .sum").getAttribute("d")`);

  /** Gives the window this size, and comes back once the page is drawn for it and what it moved has come to rest. */
  const fits = async (width, height) => { await p.size(width, height); await p.until(`innerWidth === ${width} && innerHeight === ${height}`); await p.evaluate(`new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)))`); await p.until(`!document.getAnimations().some((a) => a.playState === "running" && a.effect.getComputedTiming().endTime < Infinity)`); };

  await t.test("with three Lines at work and one at rest all of it is in sight on a screen of 1920 by 1080, in a window and in full screen, in the dark and in the light", async () => {
    assert.equal(await p.evaluate(`document.querySelectorAll(".rec .bands .goes").length`), 6, "two issues are in work on each Line");
    for (const [look, height] of [["dark", 810], ["light", 1080], ["light", 810]]) {
      await p.look(look);
      await fits(1920, height);
      assert.deepEqual(await p.evaluate(CUT), FINE, `${look}, ${height}`);
    }
    assert.ok(await p.evaluate(`[...document.querySelectorAll(".strip")].every((e) => e.offsetHeight >= 56)`), "a meter is high enough to be read");
  });

  await t.test("the stations, the meters and the times stand on one axis", async () => {
    const edges = await p.evaluate(`[".rec > .axis", ".scrub", ".strip", ".bands ol"].flatMap((q) => [...document.querySelectorAll(q)].filter((e) => e.checkVisibility()).map((e) => { const r = e.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.right)].join(); }))`);
    assert.equal(new Set(edges).size, 1, edges.join(" | "));
  });

  await t.test("the keys lead through the hour: a minute, a quarter of an hour, its beginning, and out again", async () => {
    assert.equal(await p.evaluate(card), null, "nothing lies over the hour before somebody asks");
    await p.evaluate(`document.querySelector("[role=slider]").focus()`);
    await p.until(`/^\\d+:\\d\\d, now/.test(${card})`);
    await p.key("ArrowLeft");
    await p.until(`/ 1 min ago/.test(${card})`);
    await p.key("PageUp"); await p.key("PageDown"); await p.key("PageDown"); await p.key("ArrowLeft"); await p.key("ArrowRight"); await p.key("ArrowLeft");
    await p.until(`/ 31 min ago/.test(${card})`);
    const { says, told } = await p.evaluate(`({ says: ${card}, told: document.querySelector("[role=slider]").getAttribute("aria-valuetext") })`);
    assert.match(says, /^\d+:\d\d, 31 min ago .*Deliver The tea-shop says .* tokens a second Processor \d+%, SIA’s work \d+% Memory 65%$/);
    assert.match(told, /31 min ago\. .*Deliver: The tea-shop says how long it is open on a holiday, part 3\. .*Memory 65%$/);
    await p.key("Home");
    await p.until(`/ 60 min ago/.test(${card})`);
    await p.key("End");
    await p.until(`/, now/.test(${card})`);
    await p.key("Escape");
    await p.until(`!document.querySelector(".then")`);
    assert.equal(await p.evaluate("location.hash"), "#/", "Escape leads out of the hour, and not to another page");
  });

  await t.test("a pointer over a meter draws one line through all of it, and takes it along when it goes", async () => {
    await p.hover(".channel .strip");
    await p.until(`/ 30 min ago/.test(${card})`);
    const [line, strip] = await p.evaluate(`[document.querySelector(".cross").getBoundingClientRect(), document.querySelector(".strip").getBoundingClientRect()].map((r) => ({ x: r.x, w: r.width, top: r.top, bottom: r.bottom }))`);
    assert.ok(Math.abs(line.x - strip.x - strip.w / 2) < strip.w / 100, `${line.x} is not the middle of ${strip.x} and ${strip.w}`);
    assert.ok(line.top < strip.top && line.bottom > strip.bottom, "it goes through more than this meter");
    await p.hover("h1");
    await p.until(`!document.querySelector(".then")`);
  });

  await t.test("a banner above it all makes the hour lower, and beside a column longer than the window the hour is no longer than that", async () => {
    await fits(1920, 900);
    p.tell.runs([...RUNS, ...waits], false);
    await p.until(`document.querySelector(".stands").innerText.startsWith("SIA stands still.")`);
    await p.evaluate(`document.querySelectorAll(".also details").forEach((e) => { e.open = true; })`);
    const { column, hour, high } = await p.evaluate(`({ column: document.querySelector(".also").getBoundingClientRect().bottom, hour: document.querySelector(".rec").getBoundingClientRect().bottom, high: innerHeight })`);
    assert.ok(column > high, `the column ends at ${column}`);
    assert.ok(hour <= high, `the hour ends at ${hour}`);
    await p.evaluate(`document.querySelectorAll(".also details").forEach((e) => { e.open = false; })`);
  });

  await t.test("what each finished issue did stands in one line under its title, and the offer to be told beside it, and all of it is in sight", async () => {
    const note = `# What changed\n\nThe page names the days on which it is closed, ${"takes them from one list, ".repeat(9)}and says so.\n`;
    p.tell.runs(RUNS, undefined, null, { desk: { asked: {}, alone: [], runs: [], notes: Object.fromEntries(RUNS.map((r) => [r.id, note])), whose: Object.fromEntries(RUNS.map((r) => [r.id, r.order])) } }); // nothing waits
    await p.evaluate(`{ Object.defineProperty(Notification, "permission", { configurable: true, get: () => "default" }); document.dispatchEvent(new Event("visibilitychange")); }`); // one that was never asked
    await p.until(`document.querySelector(".offer") && document.querySelectorAll(".so").length === 3`);
    for (const height of [1080, 810]) {
      await fits(1920, height);
      assert.deepEqual(await p.evaluate(`[...document.querySelectorAll(".so")].map((e) => e.scrollWidth > e.clientWidth && e.offsetHeight < 20)`), [true, true, true], "one line, cut at its end");
      assert.deepEqual(await p.evaluate(CUT), FINE, `${height}`);
    }
  });

  await t.test("a click on a part of the sentence opens the fold that it tells of, and new numbers leave that open", async () => {
    const isOpen = `document.querySelector("details[data-key=sAlsoNew]")?.open`;
    await fits(1920, 500);
    assert.equal(await p.evaluate(isOpen), false, "with little room what is new is one line");
    await p.click("text=3 finished");
    await p.until(isOpen);
    p.tell.runs([...RUNS.slice(1), ...waits]);
    await p.until(`document.querySelectorAll(".rec .bands .goes").length === 5`);
    assert.equal(await p.evaluate(isOpen), true);
  });

  await t.test("a navigation that the person folded away stays away when the page is drawn again and after a reload, and Today takes its room", async () => {
    const at = `({ nav: Boolean(document.querySelector(".sidebar")), left: document.querySelector(".rec")?.getBoundingClientRect().left, right: document.querySelector(".you")?.getBoundingClientRect().right })`;
    await fits(1920, 1080);
    const before = await p.evaluate(at);
    assert.ok(before.nav && before.left > 224);
    await p.click("[data-do=side]");
    await p.until(`!document.querySelector(".sidebar")`);
    const isAway = async (when) => { const { nav, left, right } = await p.evaluate(at); assert.deepEqual([nav, left < 40, right > 1880], [false, true, true], `${when}: from ${left} to ${right}`); };
    await fits(1919, 1080);
    await isAway("drawn again");
    await p.evaluate(`{ window.old = true; location.reload(); }`);
    await p.until(`!window.old && document.querySelector(".rec")`);
    await isAway("after a reload");
    await p.click("[data-do=side]");
    await p.until(`document.querySelector(".sidebar")`);
  });

  await t.test("a time on the axis never breaks and never runs into the word Now, whatever the clock says, shows wherever it has room, and has its line down through the hours", async () => {
    for (const [width, height] of [[1920, 810], [1440, 900], [1240, 800], [390, 844]]) {
      await fits(width, height);
      const seen = await p.evaluate(`(() => { const axis = [...document.querySelectorAll(".axis")].find((e) => e.checkVisibility() && e.querySelector("i")), i = axis.querySelector("i"), words = i.querySelector("span"), was = [i.style.left, words.textContent], now = axis.querySelector("b").getBoundingClientRect(), out = { over: [], torn: [], shown: [], room: [] };
        i.style.left = 0; words.textContent = "20:00"; const whole = words.getBoundingClientRect(); // no time is wider
        for (let k = 0; k < 900; k += 1) { const x = k / 10; i.style.left = x + "%"; const r = words.getBoundingClientRect(), from = i.getBoundingClientRect().left; if (r.width) out.shown.push(x); if (r.width && r.right > now.left - 2) out.over.push(x); if (r.height > whole.height) out.torn.push(x); if (now.left - from > whole.width + 12) out.room.push(x); }
        [i.style.left, words.textContent] = was; return { ...out, line: parseFloat(getComputedStyle(i, "::before").height), hours: axis.parentElement.querySelector(".bands").getBoundingClientRect().bottom - axis.getBoundingClientRect().top }; })()`);
      assert.deepEqual([seen.over, seen.torn], [[], []], `at ${width}`);
      assert.ok(seen.room.length > 500 && seen.room.every((x) => seen.shown.includes(x)), `at ${width} it shows up to ${seen.shown.at(-1)}%, and has room up to ${seen.room.at(-1)}%`);
      assert.ok(seen.line >= seen.hours - 1 && seen.hours > 90, `at ${width} the line is ${seen.line} high, the hours ${seen.hours}`);
    }
  });

  await t.test("in a narrow window each Line has its own axis, and nothing is wider than the window", async () => {
    for (const [width, height, room] of [[1100, 900, "mac"], [800, 900, "pad"], [390, 844, "phone"]]) {
      await fits(width, height);
      assert.equal(await p.evaluate("document.documentElement.dataset.room"), room);
      const seen = await p.evaluate(`({ axes: [...document.querySelectorAll(".plot > .axis")].filter((e) => e.checkVisibility()).length, slider: document.querySelector("[role=slider]").checkVisibility(), wide: document.documentElement.scrollWidth > innerWidth, first: document.querySelector(".you").getBoundingClientRect().top < document.querySelector(".rec").getBoundingClientRect().top })`);
      assert.deepEqual(seen, { axes: 3, slider: false, wide: false, first: true }, `${width}`);
    }
  });
});

test("Today of a home with much to do", { skip: !CHROME && "there is no Chrome here", timeout: 60_000 }, async () => {
  const p = await open({ ...MUCH, size: [1920, 810] }), column = `(() => { const lines = [...document.querySelectorAll(".you .waits-on")], of = (q) => [...document.querySelectorAll(q)]; return { end: Math.max(...of(".you, .also, .also > *").map((e) => e.getBoundingClientRect().bottom)), lines: lines.length, more: document.querySelector(".you .rest")?.innerText ?? "", parts: of(".also > *").map((e) => e.innerText.split("\\n")[0].trim()), all: of(".you [data-issue]").length }; })()`;
  await p.until(`document.querySelectorAll(".channel").length === 3 && document.querySelector(".you .closed") && document.querySelector(".you .look")`);
  assert.deepEqual(await p.evaluate(`[...document.querySelectorAll(".line-today")].map((e) => [e.innerText.split("\\n")[0], e.classList.contains("at-rest")])`), [["tea-shop", false], ["holiday-planner", false], ["invoice-reader", true], ["walking-club", true]]);
  for (const [height, least] of [[810, 3], [1080, 7]]) {
    await p.size(1920, height);
    await p.until(`innerHeight === ${height} && ${column}.lines >= ${least}`);
    const { end, lines, more, parts, all } = await p.evaluate(column);
    assert.ok(end <= height, `at ${height} the column ends at ${end}, with ${lines} lines`);
    assert.deepEqual([parts.map((x) => x.replace(/ ?\d+$/, "")), more], [["Decided by SIA Alone", "Also New", "Up Next", "Projects"], `Show ${11 - all} More`], "nothing is left out");
  }
  await p.size(1920, 810);
  await p.click(".you .rest button");
  await p.until(`${column}.all === 11`);
  assert.ok(await p.evaluate(`document.documentElement.scrollHeight - innerHeight`) > 150, "all that waits is longer than the window now");
  await p.evaluate("scrollTo(0, document.documentElement.scrollHeight)");
  const { top, bottom } = await p.until(`scrollY > 150 && (({ top, bottom }) => ({ top, bottom }))(document.querySelector(".rec").getBoundingClientRect())`);
  assert.ok(top >= 0 && bottom <= 810, `at the end of it the hour is still in sight: from ${top} to ${bottom}`);

  await p.evaluate("scrollTo(0, 0)");
  const heads = `[...document.querySelectorAll(".line-today > header")].map((e) => [e.offsetHeight, [...e.children].filter((x) => { const a = x.getBoundingClientRect(), b = e.getBoundingClientRect(); return a.top < b.bottom && a.bottom > b.top; }).map((x) => x.className || x.localName)])`;
  for (const [width, seen] of [[1920, ["h2", "marks", "small", "facts"]], [1240, ["h2", "marks", "facts"]]]) {
    await p.size(width, 900);
    await p.until(`innerWidth === ${width}`);
    const [first, ...others] = await p.evaluate(heads);
    assert.deepEqual(first, [28, seen], `at ${width} the words after the marks stand whole or not at all`);
    assert.ok(others.every(([height]) => height === 28));
  }
});
