import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildConsole, buildLines, formatClock, formatDateTime, formatDuration, formatSpan, harnessLabel, isOld, labelOf, lineOfRun, linkInfo, stationLabel, toMs } from "../src/model.js";

const at = (m) => `2026-12-14T10:${String(m).padStart(2, "0")}:00+08:00`;
const live = (over = {}) => ({ generated_at: at(59), records: "read", seats: [{ id: 1, harness: "claude-code", segments: [] }], runs: [], older_runs: [], ...over });
const run = (over = {}) => ({ id: "a-0001", order: "#4", title: "Sort", agency: "my-app", category: "line", line: "default", state: "running", started: at(10), stations: [], ...over });
const one = (over) => buildConsole(live({ runs: [run(over)] })).runs[0];

test("package.json: no dependencies, and the Node version is written down", () => {
  const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
  assert.deepEqual([pkg.dependencies, pkg.devDependencies], [undefined, undefined]);
  assert.ok(pkg.engines.node);
});

test("times are read off their own text, whatever this computer's time zone is, and what is no time is null", () => {
  assert.deepEqual([formatClock("2026-12-14T23:05:09-08:00"), formatDateTime("2026-12-04T23:05:09-08:00")], ["23:05", "Dec 4 23:05"]);
  assert.deepEqual([formatClock("x"), formatDateTime(null), toMs("soon"), toMs(NaN), toMs({})], [null, null, null, null, null]);
  assert.deepEqual([30_000, 60_000, 3_600_000, 5_400_000, 90_000_000, -1, "x"].map(formatDuration), ["under 1 min", "1 min", "1 h", "1 h 30 min", "1 d 1 h", null, null]);
  assert.deepEqual([0, 12_000, 60_000].map(formatSpan), ["under 1 s", "12 s", "1 min"]);
});

test("known names have words of their own; an unknown one is shown as it is, also one that every object has", () => {
  assert.deepEqual(["opencode", "new-agent", "constructor"].map(harnessLabel), ["OpenCode", "new-agent", "constructor"]);
  assert.deepEqual(["land", "polish", "toString"].map(stationLabel), ["Deliver", "polish", "toString"]);
  assert.equal(labelOf({}, "valueOf", "none"), "none");
});

test("whatever the data is, nothing is thrown", () => {
  for (const data of [null, [], "x", {}, { runs: 5, lines: "x", seats: {}, capacity: [null, 3], paused: "x", warnings: [4] }, { runs: [null, 4, { id: "" }, { id: 1, stations: [null, "x"], started: "?" }] }]) assert.ok(buildConsole(data), JSON.stringify(data));
});

test("a Run: how long each visit took, what it chose for SIA, and links that are http only", () => {
  const visits = [{ station: "implement", start: at(10), end: at(20) }, { station: "review", start: at(20) }, { station: "check", start: "?", end: at(30) }];
  assert.deepEqual(one({ stations: visits }).stations.map((s) => s.ms), [600_000, 39 * 60_000, null], "one that is not over lasts until the data was written");
  assert.deepEqual([one({ category: "picking" }).picking, one({ stations: [{ station: "pick", start: at(1), end: at(2) }] }).picking, one({ stations: [] }).picking], [true, true, false]);
  assert.deepEqual([one({ order: undefined, item: 7 }).order, one({ order: undefined }).order, one({ state: "odd" }).stateLabel, one({ state: "" }).stateLabel], ["#7", "", "odd", "State unknown"]);
  assert.deepEqual([one({ no_delivery: "unchanged" }).noDelivery, one({ no_delivery: "constructor" }).noDelivery], ["unchanged", ""]);
  assert.deepEqual(one({ to_merge: { number: 3, url: "javascript:alert(1)" } }).toMerge, { name: "pull request #3", url: "" });
  assert.deepEqual(one({ ref: "javascript:alert(1)" }).url, "");
  assert.deepEqual(["https://github.com/o/r/pull/12", "https://x.org/a", "javascript:alert(1)", 8, "8", "", null].map(linkInfo), [{ text: "pull request #12", url: "https://github.com/o/r/pull/12" }, { text: "https://x.org/a", url: "https://x.org/a" }, { text: "javascript:alert(1)", url: "" }, { text: "v8", url: "" }, { text: "v8", url: "" }, null, null]);
});

test("a Run that is in the window and among the older ones is there once, as the window has it", () => {
  const { runs } = buildConsole(live({ runs: [run({ state: "succeeded" })], older_runs: [run(), run({ id: "a-0000" })] }));
  assert.deepEqual(runs.map((r) => [r.id, r.state]), [["a-0001", "succeeded"], ["a-0000", "running"]]);
});

test("a Line: its steps with what each does, in the Line's own words where it has some; a Run finds the copy that it went over", () => {
  const stations = [{ id: "implement", station: "implement", by: "agent" }, { id: "polish", by: "agent", label: "Polish", does: "Makes it shine." }, { id: "land", station: "land", by: "kernel" }];
  const lines = buildLines([{ name: "default", delivers: "pr", stations }, { name: "default", copy: 2, delivers: "version", stations }, { name: "odd", error: "its file cannot be read", stations }, { name: "", stations: [] }, 5]);
  assert.deepEqual(lines[0].stations.map((s) => [s.name, s.who, s.does]), [["Implement", "agent", "Makes the change in a sandbox, on its own copy of the project."], ["Polish", "agent", "Makes it shine."], ["Deliver", "kernel", "Opens a pull request on GitHub and leaves the merge to you."]]);
  assert.match(lines[1].stations[0].does, /on a copy of SIA itself/);
  assert.deepEqual(buildLines([{ name: "default", delivers: "merge", copies: true, stations }])[0].stations.map((s) => s.does.includes("folder on this computer")), [false, false, true], "a Line of both kinds of project says both ways out");
  assert.deepEqual(lines.slice(2).map((l) => [l.label, l.error, l.stations.length]), [["odd", "its file cannot be read", 0], ["Line not known", "The data has no Stations for it", 0]]);
  assert.equal(lineOfRun(one({}), lines), lines[0]);
  assert.equal(lineOfRun(one({ agency: "sia", line_copy: 2 }), lines), lines[1]);
  assert.equal(lineOfRun(one({ line: "odd" }), lines), lines[2], "a Line that cannot be read is still the one that the Run is on");
  for (const over of [{ line: "gone" }, { line_copy: 9 }, { agency: "" }, { category: "picking" }]) assert.equal(lineOfRun(one(over), lines), null, JSON.stringify(over));
  assert.deepEqual([buildLines(undefined), lineOfRun(one({}), null)], [null, null], "the data does not say which there are");
});

test("only a problem that can hide work makes a gap; each is told once, in plain words, with its own text kept", () => {
  const of = (warnings, over) => buildConsole(live({ warnings, ...over }));
  assert.deepEqual([of([]).gap, of(["Cannot read plan.json: x"]).gap, of(["Cannot read events.jsonl: x"]).gap, of(["something new"]).gap, of([], { records: "unreadable" }).gap], [false, false, true, true, true]);
  assert.deepEqual([of([]).seatsKnown, of(["Cannot read config.json: x"]).seatsKnown], [true, false]);
  const { notices } = of(["events.jsonl line 3", "events.jsonl line 9", "Line package x: bad"]);
  assert.deepEqual(notices.map((n) => n.raw), [["events.jsonl line 3", "events.jsonl line 9"], ["Line package x: bad"]]);
  assert.equal(buildConsole({ warnings: ["Cannot read events.jsonl: denied"] }).records, "unreadable", "an older exporter says it only so");
});

test("data is old after 30 seconds, and only where its age can be told", () => {
  const ms = Date.parse(at(59));
  assert.deepEqual([isOld(at(59), ms + 30_000), isOld(at(59), ms + 31_000), isOld(at(59), ms - 5000), isOld(null, ms), isOld(at(59), null)], [false, true, false, false, false]);
});

test("a reading of a plan whose reset has passed is old, and one without a percentage is none", () => {
  const { capacities } = buildConsole(live({ capacity: [{ harness: "codex", percent: 101.2, resets_at: at(58) }, { harness: "cursor", percent: 71, resets_at: "2026-12-15T10:00:00+08:00" }, { harness: "fake", tokens_today: 5, tokens_limit: 10 }] }), { clock: Date.parse(at(59)) });
  assert.deepEqual(capacities, [{ harness: "codex", harnessLabel: "Codex", percent: 100, old: true }, { harness: "cursor", harnessLabel: "Cursor", percent: 71, old: false }]);
});
