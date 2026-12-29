// What the records tell of a Line (src/floor.js). The data is made up; what the server makes of SIA's records is in desk.test.js.
import { test } from "node:test";
import assert from "node:assert/strict";
import { floorOf, hoursOf, isShared, knowsWork, linesOf, recordOf, stationOf, wayOf as wayIn, waysOf } from "../src/floor.js";
import { roundsAt } from "../src/desk-lines.js";
import { NOW, MIN, min, stateOf, empty, line, STEPS, wayOf, works, project, issue, question, mayStart, review, failed, working, queued, done, suggested, dropped } from "./page-state.js";

const LINE = line("default"), DAY = 1440;
const state = (issues, work, more = {}) => stateOf({ lines: [LINE], projects: [project("my-app")], issues, work, ...more });
const ways = (s, l = LINE) => waysOf(s, l);
const ends = (s) => Object.fromEntries(ways(s).map((w) => [w.id, w.end]));
/** The visits in short: "0 60-50 on", "1w 5-now". */
const short = (visits) => visits.map((v) => `${v.step ?? "?"}${v.wait ? (v.idle ? "i" : "w") : ""} ${(NOW - v.from) / MIN}-${v.to === null ? "now" : (NOW - v.to) / MIN}${v.out ? ` ${v.out}` : ""}`);
const straight = (n, at) => wayOf(n, [`0 ${at + 10} ${at + 5} on`, `1 ${at + 5} ${at + 1} on`, `2 ${at + 1} ${at} on`]);

test("how each way ended: off the Line, not worked, taken off, or not over", () => {
  const s = state(
    [done(1), failed(2, { begun: min(50), since: min(30) }), dropped(3), working(4, { begun: min(9) }), question(5, {}, { begun: min(20), since: min(5) })],
    works(straight(1, 60), wayOf(2, ["0 50 40 on", "1 40 30 failed"]), wayOf(3, ["0 30 20 stopped"]), wayOf(4, ["0 9 now"]), wayOf(5, ["0 20 5 asked", "0w 5 now"]), wayOf(6, ["0 90 80 failed"], { key: null }), wayOf(7, ["0 99 90"], { key: null })),
  );
  assert.deepEqual(ends(s), { "#1": "out", "#2": "failed", "#3": "off", "#4": null, "#5": null, "#6": "failed", "#7": "off" });
  assert.deepEqual(ways(s).filter((w) => w.end).map((w) => [w.id, (NOW - w.at) / MIN]).sort(), [["#1", 60], ["#2", 30], ["#3", 20], ["#6", 80], ["#7", 90]]);
  assert.deepEqual(ways(s).map((w) => w.title)[0], "Title 7", "one that is in no list has the title of its Run");
});

test("a Run that finished while its issue waits for the person is not off the Line", () => {
  const s = state([review(3, {}, { begun: min(50), since: min(20), step: 2 })], wayOf(3, ["0 50 40 on", "1 40 30 on", "2 30 20 on"]));
  assert.deepEqual([ends(s), short(ways(s)[0].visits).at(-1)], [{ "#3": null }, "2w 20-now"]);
});

test("what stands still has a visit that goes on: for the person, or until a place is free", () => {
  const last = (i, visits) => short(ways(state([i], wayOf(i.n, visits)))[0].visits).slice(-2);
  assert.deepEqual(last(failed(4, { begun: min(80), since: min(4) }), ["0 80 20 on", "1 20 4 failed"]), ["1 20-4 failed", "1w 4-now"]);
  assert.deepEqual(last(working(5, { begun: min(80), since: min(80) }), ["0 80 20 asked", "0w 20 now"]), ["0 80-20 asked", "0i 20-now"], "it has its answer already");
  assert.deepEqual(last(working(5, { begun: min(80), since: min(80) }), ["0 80 20 on", "1 20 4 stopped"]), ["1 20-4 stopped", "1i 4-now"], "SIA carries it on by itself");
  assert.deepEqual(last(working(5, { begun: min(2), since: min(2) }), ["0 80 20 on", "1 20 4 failed"]), ["0 80-20 on", "1 20-4 failed"], "of the new Run nothing is on record yet");
  assert.deepEqual(last(failed(4, { begun: min(2), since: min(1), step: 0 }), ["0 80 20 on", "1 20 4 failed"]), ["1 20-4 failed", "0w 1-now"], "the new Run did not come to a station");
  assert.deepEqual(last(review(3, {}, { begun: min(80), step: 2, since: min(4) }), ["1 20 4 asked", "1w 4 now"]), ["1 20-4 asked", "2w 4-now"], "the yes is the last thing that is missing");
});

test("what the person just took off the Line is over there, before SIA's records say it", () => {
  const visits = wayOf(5, ["0 8 now"]), s = state([dropped(5, { since: min(1) })], visits), next = state([suggested(5, { since: min(2) })], visits);
  assert.deepEqual([short(ways(s)[0].visits), short(ways(next)[0].visits), ends(s)], [["0 8-1 stopped"], ["0 8-2 stopped"], { "#5": "off" }]);
});

test("each time at a station: a question or a stop in the middle is none of its own, and one that went back is", () => {
  const rounds = (visits, k) => roundsAt(wayOf(5, visits), k, NOW).map((r) => [r.took, r.waited, r.out, r.asked, r.after?.step ?? null]);
  const visits = ["0 100 90 asked", "0w 90 70 on", "0 70 60 on", "1 60 50 back", "0 50 45 on", "1 45 40 asked", "1w 40 30 back", "0 30 20 stopped", "0 10 5 on", "1 5 now"];
  assert.deepEqual(rounds(visits, 0), [[20, 20, "on", false, null], [5, 0, "on", false, 1], [15, 0, "on", false, 1]]);
  assert.deepEqual(rounds(visits, 1), [[10, 0, "back", false, null], [5, 10, "back", true, null], [5, 0, null, false, null]]);
  assert.deepEqual([rounds(visits, 2), rounds(["0 9 8 failed", "0 7 now"], 0).length], [[], 2]);
  const anew = roundsAt([...wayOf(5, ["0 30 20 stopped"], { run: "a-1" }), ...wayOf(5, ["0 10 now"], { run: "a-2" })], 0, NOW);
  assert.deepEqual(anew.map((r) => [r.took, r.after?.out ?? null]), [[10, null], [10, "stopped"]], "a Run that was given up is a time of its own, and the next one comes after it");
});

test("what is on a Line now, and where: what needs the person first, then the work, what comes next, and what came off", () => {
  const s = state(
    [question(1, {}, { since: min(1) }), mayStart(2), working(5, { step: 1, since: min(30), begun: min(30) }), queued(6), done(10), done(11, { doneAt: min(DAY + 1) }), issue(12, "suggested"), question(13, {}, { key: "matter:13", begun: min(3) })],
    works(wayOf(1, ["0 30 1 asked", "0w 1 now"]), wayOf(5, ["0 30 25 on", "1 25 20 back", "0 20 10 on", "1 10 now"]), straight(10, 10)),
  );
  const f = floorOf(s, LINE);
  assert.deepEqual(f.here.map((y) => [y.i.key, y.k, short([y.at])[0], y.round.after]), [["#1", 0, "0w 1-now", null], ["#5", 1, "1 10-now", null]]);
  assert.deepEqual([f.next, f.asked, f.out].map((xs) => xs.map((i) => i.key)), [["#6"], ["#2"], ["#10"]]);
  const back = floorOf(state([working(5, { since: min(30), begun: min(30) })], wayOf(5, ["0 30 25 on", "1 25 20 back", "0 20 10 asked", "0w 10 5 on", "0 5 now"])), LINE).here[0];
  assert.equal(back.round.after.step, 1, "also after a question in the middle");
});

test("where the station is not known, or the Line has none, the issue is on the Line and at no station", () => {
  const i = working(5, { begun: min(8) }), at = (l, visits) => floorOf(state([i], visits, { lines: [l] }), l).here.map((y) => [y.k, y.at && y.at.step]);
  assert.deepEqual(at(LINE, wayOf(5, ["0 8 5 on", "? 5 now"])), [[null, null]]);
  assert.deepEqual(at(line("default", { steps: [] }), wayOf(5, ["? 8 now"])), [[0, null]]);
  assert.deepEqual([at(LINE, null), at(LINE, [])], [[[0, null]], [[0, null]]], "no work on record: the issue itself says where it is");
});

test("which Lines are shown, and which one has work of several projects", () => {
  const lines = [LINE, line("own"), line("free"), line("kernel")], s = stateOf({ lines, projects: [project("my-app"), project("other"), project("sia", { lines: ["own"] })], issues: [working(5, { project: "sia", line: "kernel" }), done(6, { line: "free" })], work: [] });
  assert.deepEqual([linesOf(s).map((l) => l.id), lines.map((l) => isShared(s, l))], [["default", "own", "kernel"], [true, false, false, false]]);
  assert.deepEqual([linesOf(empty()), linesOf(stateOf({ lines: [], projects: [project("my-app", { lines: [] })], issues: [] }))], [[], []]);
});

test("a Line that no project uses stays for a day after the last issue on it", () => {
  const over = (l, at) => stateOf({ lines: [LINE, l], projects: [project("my-app")], issues: [done(6, { line: l.id, doneAt: min(at) })], work: wayOf(6, [`0 ${at + 30} ${at} on`]).map((v) => ({ ...v, line: l.id })) });
  assert.deepEqual([over(line("kernel"), 20), over(line("kernel"), DAY - 1), over(line("kernel"), DAY + 1), over(line("kernel", { steps: [] }), 20)].map((s) => linesOf(s).map((l) => l.id)),
    [["default", "kernel"], ["default", "kernel"], ["default"], ["default"]], "a Line without a station has nothing to show of it");
});

test("nothing seen, and not known: whether the records of the work could be read", () => {
  const gap = [{ what: "runs", project: null, text: "Some of it could not be read.", since: null }], old = [{ ...gap[0], since: min(3) }];
  assert.deepEqual([empty(), empty({ work: null }), empty({ trouble: gap }), empty({ trouble: old })].map(knowsWork), [true, false, false, true]);
  assert.deepEqual([waysOf(empty({ work: null }), LINE), wayIn(state([working(5)], null), working(5))], [[], []]);
});

test("the way of one issue: its stations, how long it was at each, and nothing for what no record has", () => {
  const i = done(10), s = state([i, done(11)], works(wayOf(10, ["0 40 30 on", "1 30 20 back", "0 20 15 on", "1 15 10 on"]), wayOf(10, ["0 90 80 on"], { line: "own" })));
  assert.deepEqual(wayIn(s, i).map((x) => [x.name, x.state, x.rounds.map((r) => r.took)]), [["Implement", "done", [10, 5]], ["Review", "done", [10, 5]], ["Deliver", "done", []]], "what it did on another Line is not in it");
  assert.deepEqual(wayIn(s, done(11)), []);
  assert.deepEqual(wayIn(state([working(5)], wayOf(5, ["? 8 now"]), { lines: [line("default", { steps: [] })] }), working(5)), [], "a Line without its stations has no way to show");
});

const record = (...all) => { const r = recordOf(LINE, ways(state([], works(...all).map((w) => ({ ...w, key: null }))))); return Object.fromEntries(["straight", "again", "asked", "failed"].map((k) => [k, r[k].map((w) => w.id)])); };
const none = { straight: [], again: [], asked: [], failed: [] };

test("the record of a Line: straight through is one try at each station and no word from the person on the way", () => {
  const through = ["1 40 30 on", "2 30 29 on"];
  assert.deepEqual(record(straight(1, 100)), { ...none, straight: ["#1"] });
  assert.deepEqual(record(wayOf(2, ["0 60 50 on", "1 50 45 back", "0 45 40 on", ...through])), { ...none, again: ["#2"] }, "a station sent it back");
  assert.deepEqual(record(wayOf(3, ["0 60 50 failed", "0 45 40 on", ...through])), { ...none, again: ["#3"] }, "a Run did not work, and the next one did");
  assert.deepEqual(record(wayOf(4, ["0 60 50 stopped"], { run: "a-1" }), wayOf(4, ["0 45 40 on", ...through], { run: "a-2" })), { ...none, again: ["#4"] }, "it was stopped, and begun again");
  assert.deepEqual(record(wayOf(5, ["0 60 50 stopped", "0 45 40 on", ...through])), { ...none, straight: ["#5"] }, "it was stopped, and went on where it was");
  assert.deepEqual(record(wayOf(6, ["0 60 55 asked", "0w 55 45 on", "0 45 40 on", ...through])), { ...none, asked: ["#6"] }, "it asked in the middle");
  assert.deepEqual(record(wayOf(7, ["0 50 40 on", "1 40 35 asked", "1w 35 30 on", "2 30 29 on"])), { ...none, straight: ["#7"] }, "the yes at the end is no word on the way");
  assert.deepEqual(record(wayOf(8, ["0 60 55 asked", "0w 55 50 on", "0 50 48 on", "1 48 45 back", "0 45 40 on", ...through])), { ...none, again: ["#8"] }, "each one is in one group: it asked, and it was sent back");
  assert.deepEqual(record(wayOf(9, ["0 60 55 asked", "0w 55 50 on", "0 50 48 failed"])), { ...none, failed: ["#9"] });
});

test("the record of a Line: what SIA tries once more is not at its end", () => {
  const ended = (i) => recordOf(LINE, ways(state([i], wayOf(5, ["0 60 50 failed"])))).ended.length;
  assert.deepEqual([queued(5), queued(5, { lastTry: { why: null, handsOn: true } }), working(5, { begun: min(9), lastTry: { why: null, handsOn: true } })].map(ended), [1, 0, 0]);
});

test("the record of a Line: of the last twenty that came off with a change or did not work, and of no others", () => {
  assert.deepEqual(record(wayOf(1, ["0 60 50 nothing"]), wayOf(2, ["0 60 50 on", "1 50 40 stopped"]), wayOf(3, ["0 60 50"])), none, "it needed no change, the person took it off, nobody knows how it ended");
  const s = state([], works(...Array.from({ length: 25 }, (_, k) => straight(k + 1, 10 * (k + 1))), wayOf(30, ["0 9 8 nothing"])).map((w) => ({ ...w, key: null })));
  assert.deepEqual(recordOf(LINE, ways(s)).ended.map((w) => w.id), Array.from({ length: 20 }, (_, k) => `#${k + 1}`), "the newest first");
  assert.equal(ends(s)["#30"], "out", "what needed no change is finished all the same");
});

test("how long issues usually wait for the yes at the end, from five on", () => {
  const asked = (n, wait) => wayOf(n, [`0 ${300 + n} 290 on`, "1 290 280 asked", `1w 280 ${280 - wait} on`, `2 ${280 - wait} ${279 - wait} on`]), yes = (xs) => recordOf(LINE, ways(state([], works(...xs)))).yes;
  const all = [10, 20, 30, 40, 50].map((wait, k) => asked(k + 1, wait));
  assert.deepEqual([yes(all), yes(all.slice(1)), yes([...all, ...Array.from({ length: 6 }, (_, k) => straight(k + 11, 5))])], [30, null, null], "and nothing where most of them do not wait");
  assert.equal(yes([1, 2, 3, 4, 5].map((n) => wayOf(n, ["0 99 90 asked", "0w 90 50 on", "0 50 40 on", "2 40 39 on"]))), null, "a question in the middle is no yes at the end");
});

test("what a station let pass at the first try, what came back to it, and what it sent back lately", () => {
  const s = state([], works(straight(1, 100), straight(2, 200), wayOf(5, ["0 60 50 on", "1 50 45 asked", "1w 45 42 on", "1 42 40 back", "0 40 30 on", "1 30 25 back", "0 25 22 on", "1 22 20 on", "2 20 19 on"]), wayOf(7, ["0 9 8 on", "1 8 7 failed"])));
  const all = ways(s), { ended } = recordOf(LINE, all), at = (k) => { const x = stationOf(all, ended, k); return [x.saw, x.first, x.again, x.caught.map((c) => [c.way.id, c.times, c.last.out, (NOW - c.last.to) / MIN])]; };
  assert.deepEqual([at(0), at(1), at(2)], [[4, 4, 1, []], [4, 2, 0, [["#7", 1, "failed", 7], ["#5", 2, "back", 25]]], [3, 3, 0, []]]);
  const givenUp = ways(state([], works(wayOf(6, ["0 60 50 on", "1 50 45 stopped"], { run: "a-1" }), wayOf(6, ["0 40 30 on", "1 30 20 on", "2 20 19 on"], { run: "a-2" })).map((w) => ({ ...w, key: null }))));
  assert.deepEqual([0, 1].map((k) => { const x = stationOf(givenUp, givenUp, k); return [x.saw, x.first, x.again, x.caught.length]; }), [[1, 1, 1, 0], [1, 0, 0, 0]], "what was stopped there and begun again did not pass at the first try, and nothing sent it back");
  assert.deepEqual(stationOf(all, recordOf(LINE, all, 1).ended, 1).caught.map((c) => c.way.id), ["#7"], "what is older than the record is not lately");
  assert.deepEqual(stationOf([], [], 0), { saw: 0, first: 0, again: 0, caught: [] });
});

// ---------- the last hours ----------

const hours = (issues, work, l = LINE) => { const s = state(issues, work, { lines: [l] }); return hoursOf(s, l, waysOf(s, l)); };
const lanesOf = (h) => h.bands.map((b) => b.pieces.map((p) => `${p.way.id}:${p.lane}`));

test("the last hours: how far back they reach", () => {
  const reach = (...visits) => hours([working(5, { begun: min(4000), since: min(4000) })], wayOf(5, visits))?.hours;
  assert.deepEqual([reach("0 8 now"), reach("0 61 now"), reach("0 181 now"), reach("0 481 now"), reach("0 4000 now")], [1, 3, 8, 24, 24]);
  assert.equal(reach("0 4000 3990 stopped", "0 30 now"), 1, "a Run that was stopped for days: from when it went on");
  assert.equal(reach("0 4000 3990 asked", "0w 3990 50 on", "0 50 now"), 1, "and one that waited for days: from its answer");
  const over = (at) => hours([], straight(1, at));
  assert.deepEqual([over(20).hours, over(171).hours, over(DAY - 5).hours, over(DAY + 5)], [1, 8, 24, null], "with nothing in work, back to the last one that moved");
  assert.equal(hours([question(1, {}, { since: min(3000), begun: min(3010) })], wayOf(1, ["0 3010 3000 asked", "0w 3000 now"])), null, "what only waits for a day has moved nothing");
  assert.equal(hours([], []), null);
});

test("the last hours: a lane for each issue at a station at the same time, and the thin line to where it went next", () => {
  const h = hours([working(5, { begun: min(50) }), working(6, { begun: min(40) }), done(7)], works(wayOf(5, ["0 50 30 on", "1 30 20 back", "0 20 now"]), wayOf(6, ["0 40 now"]), wayOf(7, ["0 58 52 on", "1 52 51 on", "2 51 51 on"])));
  assert.deepEqual([lanesOf(h), h.lanes, h.bands.map((b) => [b.top, b.lanes])], [[["#7:0", "#5:0", "#6:1", "#5:0"], ["#7:0", "#5:0"], ["#7:0"]], 5, [[0, 2], [2, 1], [3, 1]]]);
  assert.deepEqual(h.joins.filter((j) => j.way.id === "#5").map((j) => [j.a, j.b, j.ka, j.kb, j.back, Math.round(j.x)]), [[0, 2, 0, 1, false, 50], [2, 0, 1, 0, true, 67]]);
  assert.deepEqual([h.joins.filter((j) => j.way.id === "#7").at(-1).b, h.out.map((o) => o.way.id)], [4, ["#7"]], "what came off goes down to the last lane");
});

test("the last hours: a station that took 8 seconds, beside one of 100 minutes, is there and covers no other", () => {
  const eight = 8 / 60, h = hours([working(5, { begun: min(110) })], works(wayOf(5, ["0 110 10 on", "1 10 now"]), wayOf(6, [`0 90 ${90 - eight} on`]), wayOf(7, [`0 ${90 - eight} ${90 - 2 * eight} on`]), wayOf(8, [`0 ${eight} 0 on`])).map((w) => (w.n === 5 ? w : { ...w, key: null })));
  assert.deepEqual(lanesOf(h)[0], ["#5:0", "#6:1", "#7:2", "#8:0"]);
  assert.ok(h.bands[0].pieces.every((p) => p.x <= 98.8 && p.y >= p.x && p.y <= 100), JSON.stringify(h.bands[0].pieces.map((p) => [p.x, p.y])));
});

test("the last hours: no line over the time in which a Run was stopped, and what is at no known station is in no lane", () => {
  const h = hours([working(5, { begun: min(50) })], wayOf(5, ["0 50 40 stopped", "1 20 10 on", "? 10 5 on", "0 5 now"]));
  assert.deepEqual([h.joins, h.bands.map((b) => b.pieces.length)], [[], [2, 1, 0]]);
});

test("the last hours: many that wait at a station take one lane together", () => {
  const many = Array.from({ length: 30 }, (_, k) => k + 10), h = hours([working(5), ...many.map((n) => failed(n, { begun: min(n * 90 + 5), since: min(n * 90), step: 0 }))], works(wayOf(5, ["0 8 now"]), ...many.map((n) => wayOf(n, [`0 ${n * 90 + 5} ${n * 90} failed`]))));
  assert.deepEqual([h.hours, h.bands[0].lanes <= 3, h.bands[0].more.ways.length, h.bands[0].more.x], [1, true, 29, 0]);
  assert.equal(hours([failed(1), failed(2)], works(wayOf(1, ["0 90 80 failed"]), wayOf(2, ["0 70 60 failed"]))).bands[0].more, null);
});

test("hundreds of finished Runs: the hours hold what moved in them, and the record the last twenty", () => {
  const s = state([working(5)], works(wayOf(5, ["0 8 now"]), ...Array.from({ length: 600 }, (_, k) => straight(k + 100, k * 45).map((w) => ({ ...w, key: null })))));
  const all = ways(s), h = hoursOf(s, LINE, all);
  assert.deepEqual([all.length, recordOf(LINE, all).ended.length, h.hours, h.out.length], [601, 20, 1, 2]);
});

test("with a fixed reach the hours are always one, and there are none where nothing moved in it", () => {
  const hour = (issues, work) => { const s = state(issues, work, { lines: [LINE] }); return hoursOf(s, LINE, waysOf(s, LINE), 1); };
  const old = hour([working(5)], works(wayOf(5, ["0 300 20 on", "1 20 now"])));
  assert.deepEqual([old.hours, old.bands[0].pieces[0].x, Math.round(old.bands[0].pieces[0].y)], [1, 0, 67], "what began before it is cut at its beginning");
  assert.equal(hour([failed(1)], works(wayOf(1, ["0 90 80 failed"]))), null);
  assert.equal(hours([failed(1)], works(wayOf(1, ["0 90 80 failed"]))).hours, 3, "a Line on its own page reaches back to it");
});
