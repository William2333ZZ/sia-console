// The marks of work blink while the time on the page goes on, and nothing else does. What the browser itself animates counts here, not the classes.
import { test } from "node:test";
import assert from "node:assert/strict";
import { CHROME } from "./chrome.js";
import { QUESTION, line, open, run } from "./window.js";

const ago = (min) => new Date(Date.now() - min * 6e4).toISOString();
const visits = (...all) => ({ started: ago(all[0][1]), stations: all.map(([station, from, to]) => ({ station, start: ago(from), end: to === undefined ? null : ago(to) })) });
const inWork = (n, ...all) => run(n, n, "running", { ...visits(...all), ended: null });
const RUNS = [inWork(2, ["implement", 40, 9], ["review", 9]), inWork(3, ["implement", 12]), inWork(7, ["land", 20, 5]), // between two stations: it stands still by itself
  // These wait for the person at the station where 3 is in work, more of them than are shown there
  run(5, 5, "waiting", visits(["implement", 50, 21], ["wait", 21])), ...[6, 9, 10, 11].map((n) => run(n, n, "failed", visits(["implement", 45, 35]))), run(8, 8, "succeeded", visits(["implement", 55, 41], ["land", 41, 40]))];
const HOME = { issues: [2, 3, 4, 5, 6, 7, 8, 9, 10, 11], runs: RUNS, lines: [line("default", ["my-app"]), line("docs", ["docs"])], config: { projects: { "my-app": { repo: "me/my-app" }, docs: { repo: "me/docs" } } } };

/** Whose marks blink now, by the issue, its station or its place in the navigation, and how far each is in its beat. */
const BEATS = `document.getAnimations().filter((a) => a.effect.getComputedTiming().endTime === Infinity).map((a) => { const e = a.effect.target, of = e.closest("[data-of], [data-issue], .steps > li, nav a"); return { of: of?.dataset.of ?? of?.dataset.issue ?? of?.querySelector("h2, h3, .goes").firstChild.data ?? e.outerHTML.slice(0, 80), at: a.effect.getComputedTiming().progress }; })`;
const blinking = async (p) => (await p.evaluate(BEATS)).map((b) => b.of).sort();
/** Waits until just these blink, as one. */
const beats = (p, ...of) => p.until(`(() => { const all = ${BEATS}; return all.map((b) => b.of).sort().join() === ${JSON.stringify(of.join())} && new Set(all.map((b) => b.at)).size < 2; })()`).catch(async (e) => assert.fail(`${of.join() || "nothing"} should blink as one, and it is ${JSON.stringify(await p.evaluate(BEATS))}. ${e.message.slice(0, 40)}`));
/** Whether a click on each mark in the view opens the issue that lies under it. A bar that just began is hardly wider than its mark. */
const opens = async (p) => assert.deepEqual(await p.evaluate(`document.getAnimations().filter((a) => a.animationName === "beat" && !a.effect.target.closest("nav")).map((a) => { const r = a.effect.target.getBoundingClientRect(); return !!document.elementFromPoint(r.right - 1, r.y + r.height / 2)?.closest("a[href^='#/i/']"); })`), [true, true]);
/** Goes to a view, and comes back once it stands there and its marks have found the common beat. */
const go = (p, hash) => p.evaluate(`new Promise((ok) => {
  const there = () => setTimeout(() => requestAnimationFrame(() => requestAnimationFrame(ok)));
  if (location.hash === ${JSON.stringify(hash)}) return there();
  addEventListener("hashchange", there, { once: true });
  location.hash = ${JSON.stringify(hash)};
})`);
/** The page reads five times a second, and not every five seconds. */
const OFTEN = `{ const later = setTimeout; window.setTimeout = (f, ms, ...more) => later(f, ms === 5000 ? 200 : ms, ...more); }`;

test("what is in work blinks", { skip: !CHROME && "there is no Chrome here", timeout: 110_000 }, async (t) => {
  const p = await open({ ...HOME, hash: "#/line/default", first: OFTEN });

  await t.test("in the hours, on the Lines, in the small tracks and on the way of an issue, and Lines in the navigation with them, all as one, and nothing else does", async () => {
    await beats(p, "#2", "#3", "Lines");
    await opens(p);
    await go(p, "#/lines");
    await beats(p, "#2", "#3", "Lines");
    await opens(p);
    await go(p, "#/");
    await beats(p, "#2", "#3", "Lines");
    await opens(p);
    await go(p, "#/i/%232");
    await beats(p, "Lines", "Review");
    for (const hash of ["#/next", "#/i/%235", "#/i/%238"]) { await go(p, hash); await beats(p, "Lines"); }
  });

  await t.test("Lines does in the sidebar, in the toolbar and at the bottom, where a click on its mark opens Lines, and it says how many are in work", async () => {
    for (const [nav, ...size] of [[".sidebar nav", 1440, 900], [".tabs.top", 800, 900], [".tabs.low", 390, 800]]) {
      await p.size(...size);
      await go(p, "#/");
      await p.until(`document.querySelector('${nav} a[href="#/lines"]')`);
      await beats(p, "#2", "#3", "Lines");
      const { says, told, ...mark } = await p.evaluate(`(() => { const e = document.querySelector("${nav} .goes"), r = e.getBoundingClientRect(), c = getComputedStyle(e, "::after"); return { says: e.closest("a").textContent, told: !!e.closest("[aria-live], [role=status], [role=alert]"), x: r.right - parseFloat(c.right) - parseFloat(c.width) / 2, y: r.y + r.height / 2 }; })()`);
      assert.deepEqual([says, told], ["Lines, 3 in work", false], nav);
      await p.goOn(600); // the page takes no click on what has only just come
      for (const type of ["mouseMoved", "mousePressed", "mouseReleased"]) await p.send("Input.dispatchMouseEvent", { type, ...mark, button: type === "mouseMoved" ? "none" : "left", clickCount: 1 });
      await p.until(`location.hash === "#/lines"`);
      await beats(p, "#2", "#3", "Lines");
    }
    await p.size(1440, 900);
  });

  await t.test("a redraw neither restarts nor shifts it, and a mark that comes later joins the others", async () => {
    await go(p, "#/line/default");
    await beats(p, "#2", "#3", "Lines");
    await p.evaluate(`window.first = document.getAnimations().map((a) => [a, a.startTime])`);
    p.tell.runs([...RUNS, inWork(4, ["implement", 1])]);
    await beats(p, "#2", "#3", "#4", "Lines");
    await p.evaluate(`dispatchEvent(new Event("resize"))`);
    assert.equal(await p.evaluate(`first.length === 3 && first.every(([a, start]) => document.getAnimations().includes(a) && a.startTime === start)`), true);
  });

  await t.test("with less motion asked for nothing moves, and each mark stands there in full", async () => {
    await p.evaluate(`window.marks = document.getAnimations().map((a) => a.effect.target)`);
    await p.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
    assert.deepEqual(await blinking(p), []);
    assert.deepEqual(await p.evaluate(`marks.map((e) => { const c = getComputedStyle(e, "::after"); return [c.content, c.opacity, parseFloat(c.width) > 0]; })`), Array(4).fill(['""', "1", true]));
    await p.send("Emulation.setEmulatedMedia", { features: [] });
    await beats(p, "#2", "#3", "#4", "Lines");
  });

  await t.test("it stops when the time stops, and begins again by itself", async () => {
    const items = [QUESTION], goes = async () => { p.script({ items }); p.tell.runs(RUNS, true); await beats(p, "#2", "#3", "Lines"); };
    p.tell.runs(RUNS, false);
    await beats(p);
    await goes();
    p.tell.runs(RUNS.slice(2), true); // all that is left in work stands between two stations
    await beats(p);
    await goes();
    p.tell.runs(RUNS, true, null, { capacity: [{ harness: "cursor", percent: 100, window_days: 7, resets_at: ago(-60) }] });
    await beats(p);
    await goes();
    p.script({ items, held_programs: [{ name: "cursor", label: "Cursor", kind: "login", why: "The login of Cursor does not work", until: null, settled_by: "sia cursor-login" }] });
    await beats(p);
    await goes();
    p.tell.runs(RUNS, true, null, { generated_at: ago(2) });
    await beats(p);
    assert.match(await p.says(), /No news of SIA.s work has come for a while/);
    p.tell.runs(RUNS, true, null, { warnings: ["events.jsonl: skipped 1 unreadable lines"] }); // that stops no work
    await beats(p, "#2", "#3", "Lines");
    assert.match(await p.says(), /Some of SIA.s records could not be read/);
    await p.stop();
    await beats(p);
    assert.match(await p.says(), /The page.s server does not answer/);
  });
  assert.deepEqual(p.faults.filter((f) => !/ERR_CONNECTION_REFUSED/.test(f)), []);
});
