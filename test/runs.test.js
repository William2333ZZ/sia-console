import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildConsole } from "../src/model.js";
import { listRuns, runFlow } from "../src/runs.js";
import { renderNoLines, renderRun, renderRuns } from "../src/pages.js";
import { renderConsole } from "../src/render.js";

const evil = `<img src=x onerror="alert(1)">`;
const AT = "2026-12-14T10:00:00+08:00";
const at = (min) => new Date(Date.parse("2026-12-14T01:00:00Z") + min * 60000).toISOString();
/** Stations one after another, two minutes each; the last one is open when the Run is live. */
const RUN = (id, state, stations, over = {}) => {
  const live = state === "running" || state === "waiting";
  return { id, item: 7, title: `Work ${id}`, agency: "sia", seat: 1, state, started: at(0), ended: live ? null : at(stations.length * 2), stations: stations.map((station, i) => ({ station, start: at(i * 2), end: live && i === stations.length - 1 ? null : at(i * 2 + 2) })), ...over };
};
const vmOf = (runs, over = {}) => buildConsole({ generated_at: AT, window: { start: "2026-12-14T09:00:00+08:00", end: AT }, run_stats: { total: 295 }, seats: [{ id: 1, state: "idle", segments: [] }], runs, ...over }, { clock: Date.parse(AT) });
const flowOf = (run) => runFlow(vmOf([run]).runs[0]);
const nodes = (flow) => flow.nodes.map((s) => `${s.label}:${s.stateLabel}`);

test("the list: live Runs first, then the newest; picking Runs are apart; a tab shows only when it has Runs or is asked for", () => {
  const vm = vmOf([
    RUN("a-1", "succeeded", ["implement"], { started: at(1) }),
    RUN("a-2", "failed", ["implement"], { started: at(9) }),
    RUN("a-3", "running", ["implement"], { started: at(0) }),
    RUN("a-4", "succeeded", ["pick"], { title: "" }),
    RUN("a-5", "succeeded", ["implement"], { category: "picking" }),
  ]);
  const all = listRuns(vm.runs);
  assert.deepEqual(all.items.map((r) => r.id), ["a-3", "a-2", "a-1"]);
  assert.deepEqual(all.tabs.map((t) => `${t.label} ${t.count}`), ["All work 3", "Running 1", "Succeeded 1", "Failed 1", "Picking 2"]);
  assert.deepEqual(listRuns(vm.runs, "failed").items.map((r) => r.id), ["a-2"]);
  assert.deepEqual(listRuns(vm.runs, "picking").items.map((r) => r.id).sort(), ["a-4", "a-5"]);
  assert.ok(listRuns(vm.runs, "stopped").tabs.some((t) => t.on && t.label === "Stopped" && t.count === 0));
  assert.equal(listRuns(vm.runs, "nonsense").show, "", "an unknown tab is all work");
  assert.deepEqual(listRuns([]).tabs.map((t) => t.label), ["All work"]);
});

test("a state the console does not know still has a tab and a row", () => {
  const vm = vmOf([RUN("a-1", "resting", ["implement"])]);
  const html = renderRuns(vm, listRuns(vm.runs));
  assert.match(html, /show=resting"[^>]*>resting/);
  assert.match(html, /class="run-state rs-unknown"/);
});

test("the flow always shows the four Stations; the ones not reached are said to be not reached, not done", () => {
  assert.deepEqual(nodes(flowOf(RUN("a-1", "running", ["implement", "review"]))), ["Implement:Done", "Review:Working here now", "Check:Not yet", "Deliver:Not yet"]);
  assert.deepEqual(nodes(flowOf(RUN("a-1", "failed", ["implement", "review", "check"]))), ["Implement:Done", "Review:Done", "Check:Failed here", "Deliver:Not reached"]);
  assert.deepEqual(nodes(flowOf(RUN("a-1", "stopped", ["implement"])))[0], "Implement:Stopped here");
  assert.deepEqual(nodes(flowOf(RUN("a-1", "succeeded", ["implement", "review", "land"]))), ["Implement:Done", "Review:Done", "Check:Not recorded", "Deliver:Done"], "a Station under 15 seconds may be missing from the data");
});

test("a Station missing before the furthest one reached is not recorded, in every state: the exporter leaves out short steps", () => {
  for (const [state, here] of [["running", "Working here now"], ["waiting", "Waiting here"], ["failed", "Failed here"], ["stopped", "Stopped here"], ["abandoned", "Abandoned here"], ["succeeded", "Done"], ["ended", "Ended here"], ["resting", "Visited"]])
    assert.deepEqual(nodes(flowOf(RUN("a-1", state, ["implement", "review", "land"]))).slice(2), ["Check:Not recorded", `Deliver:${here}`], state);
  assert.deepEqual(nodes(flowOf(RUN("a-1", "running", ["implement", "review", "land", "implement"]))).slice(1), ["Review:Done", "Check:Not recorded", "Deliver:Sent back"], "the furthest one reached counts, not the last one");
});

test("a Station whose last visit sent the work back is not shown as passed, in every state", () => {
  for (const state of ["running", "waiting", "failed", "stopped", "succeeded", "resting"]) {
    const flow = flowOf(RUN("a-1", state, ["implement", "review", "implement"]));
    assert.equal(nodes(flow)[1], "Review:Sent back", state);
    assert.equal(flow.nodes[1].state, "back");
  }
  assert.equal(nodes(flowOf(RUN("a-1", "running", ["implement", "review", "implement", "review", "check"])))[1], "Review:Done", "the last visit let it through");
  const html = renderRun(vmOf([RUN("a-1", "running", ["implement", "review", "implement"])]), "a-1");
  assert.match(html, /class="node is-back"/);
  assert.equal(html.match(/<svg class="icon"[^>]*><path d="M5 12l5 5 9-11"\/><\/svg><span>Done/g), null, "no tick on the Station that sent it back, nor on the one at work");
});

test("Deliver is not done while the Kernel's checks after it still run or have failed", () => {
  assert.equal(nodes(flowOf(RUN("a-1", "running", ["implement", "review", "land", "check"])))[3], "Deliver:Visited");
  assert.equal(nodes(flowOf(RUN("a-1", "failed", ["implement", "review", "land", "check"])))[3], "Deliver:Visited");
  assert.equal(nodes(flowOf(RUN("a-1", "succeeded", ["implement", "review", "land", "check"])))[3], "Deliver:Done");
});

test("with an unknown Run state no Station is said to be done or not reached", () => {
  for (const state of ["resting", "", "constructor"]) {
    const all = nodes(flowOf(RUN("a-1", state, ["implement", "review"])));
    assert.deepEqual(all, ["Implement:Visited", "Review:Visited", "Check:Not recorded", "Deliver:Not recorded"], state);
  }
});

test("a state named like a built-in is shown as its own word, with the mark for unknown", () => {
  for (const state of ["constructor", "toString", "__proto__"]) {
    const vm = vmOf([RUN("a-1", state, ["implement"], { category: state, line: state })], { paused: [state], feed: [{ kind: state, text: "x" }], decisions: [{ kind: state, subject: "x" }], seats: [{ id: 1, harness: state, state: "busy", models: { implementer: "m" }, current: { station: state }, segments: [] }] });
    assert.equal(vm.runs[0].stateLabel, state);
    const html = [renderRuns(vm, listRuns(vm.runs)), renderRun(vm, "a-1"), ...Object.values(renderConsole(vm))].join("");
    assert.doesNotMatch(html, /native code|\[object|undefined/);
    assert.match(html, /class="run-state rs-unknown"/);
  }
});

test("an abandoned Run has a proper name and its own mark", () => {
  const vm = vmOf([RUN("a-1", "abandoned", ["implement"])]);
  const html = renderRuns(vm, listRuns(vm.runs));
  assert.match(html, /show=abandoned"[^>]*>Abandoned/);
  assert.match(html, /class="run-state rs-abandoned"/);
});

test("work sent back is counted per pair of Stations, with every visit's time added up", () => {
  const flow = flowOf(RUN("a-1", "succeeded", ["implement", "review", "implement", "review", "check", "implement", "review", "check", "land"]));
  assert.deepEqual(flow.returns.map((r) => `${r.from}>${r.to} ${r.count}`), ["Review>Implement 1", "Check>Implement 1"]);
  assert.equal(flow.returnCount, 2);
  assert.deepEqual([flow.nodes[0].visits, flow.nodes[0].ms], [3, 6 * 60000]);
  assert.deepEqual(flow.steps.map((s) => s.backFrom).filter(Boolean), ["Review", "Check"]);
});

test("the Kernel's checks after the Run's turn to land are the normal order, not work sent back", () => {
  assert.equal(flowOf(RUN("a-1", "succeeded", ["implement", "review", "land", "check"])).returnCount, 0);
  assert.equal(flowOf(RUN("a-1", "succeeded", ["implement", "review", "land", "implement", "land"])).returnCount, 1);
});

test("waiting is told apart from the Stations, and waiting in between hides no way back", () => {
  const flow = flowOf(RUN("a-1", "waiting", ["implement", "review", "wait", "implement", "wait"]));
  assert.deepEqual(flow.aside.map((a) => [a.label, a.count, a.ms > 0]), [["Waiting", 2, true]]);
  assert.equal(flow.nodes[0].stateLabel, "Waiting here");
  assert.equal(flow.returnCount, 1);
});

test("a picking Run is one Station; an unknown Station is added at the end with its own name", () => {
  assert.deepEqual(nodes(flowOf(RUN("a-1", "succeeded", ["pick"]))), ["Pick:Done"]);
  assert.deepEqual(flowOf(RUN("a-1", "running", ["implement", "polish"])).nodes.map((s) => s.station), ["implement", "review", "check", "land", "polish"]);
  assert.deepEqual(nodes(flowOf(RUN("a-1", "running", []))), ["Implement:Not yet", "Review:Not yet", "Check:Not yet", "Deliver:Not yet"]);
});

test("with a Line pack, a Run on that Line shows the Line's Stations and colours", () => {
  const line = { line: "x", name: "X", stations: [{ id: "cut", label: "Cut", color: "#112233", icon: "circle" }, { id: "sew", label: "Sew", color: "#445566", icon: "square" }] };
  const vm = vmOf([RUN("a-1", "running", ["cut"]), RUN("a-2", "running", ["implement"])], { line });
  if (!vm.line) return assert.fail("the test's Line pack must be valid");
  assert.deepEqual(runFlow(vm.runs[0], vm.line).nodes.map((s) => s.label), ["Cut", "Sew"]);
  assert.deepEqual(runFlow(vm.runs[1], vm.line).nodes.map((s) => s.station), ["implement", "review", "check", "land"]);
});

test("the Run page: state, times, result, a link to the Order, and no button", () => {
  const vm = vmOf([RUN("a-0061", "succeeded", ["implement", "review", "implement", "land"], { ref: "https://github.com/o/app/issues/7", result: "Added it.", link: "https://github.com/o/app/pull/9" })]);
  const html = renderRun(vm, "a-0061");
  assert.match(html, /<h1 id="run-title" tabindex="-1">Work a-0061<\/h1>/);
  assert.match(html, /href="https:\/\/github\.com\/o\/app\/issues\/7"[^>]*>#7</);
  assert.match(html, /Review: <\/span>back to Implement, once/);
  assert.match(html, /back from Review/);
  assert.match(html, /Added it\./);
  assert.match(html, /href="https:\/\/github\.com\/o\/app\/pull\/9"/);
  assert.match(html, /href="#\/runs">/);
  assert.doesNotMatch(html, /<button|<form|<input|<textarea/);
});

test("a Run that is not in the data says so and what to do; so do an empty list and an empty Lines page", () => {
  assert.match(renderRun(vmOf([]), "a-0001"), /This Run is not in the current data\.[\s\S]*last 1 h[\s\S]*href="#\/results"/);
  const vm = vmOf([]);
  assert.match(renderRuns(vm, listRuns(vm.runs)), /No Runs here yet\.[\s\S]*approve the Order/);
  assert.match(renderRuns(vm, listRuns(vm.runs, "failed")), /No Runs under “Failed”[\s\S]*href="#\/runs"/);
  assert.match(renderRuns(vm, listRuns(vm.runs)), /Runs seen in the last 1 h\. SIA has started 295 in all\./);
  assert.match(renderNoLines(), /No Line to show\.[\s\S]*A Line is/);
  assert.match(renderRun(vmOf([RUN("a-1", "running", [])]), "a-1"), /No Station records\./);
});

test("Runs that ended before the window are listed after the newer ones, each with a working page", () => {
  const old = (id, day, state = "succeeded") => RUN(id, state, ["implement", "review"], { started: `2026-12-${day}T09:00:00+08:00`, ended: `2026-12-${day + 1}T10:30:00+08:00` });
  const vm = vmOf([RUN("a-0009", "running", ["implement"])], { older_runs: [old("a-0008", 12), old("a-0007", 10, "abandoned"), RUN("a-0009", "failed", []), null, { title: "no id" }] });
  assert.deepEqual(vm.runs.map((r) => r.id), ["a-0009", "a-0008", "a-0007"]);
  assert.equal(vm.runs[0].state, "running", "the Run in the window is the newer record");
  const html = renderRuns(vm, listRuns(vm.runs));
  assert.match(html, /href="#\/runs\/a-0007"/);
  assert.match(html, /The newest 3 of the 295 Runs SIA has started\./);
  assert.doesNotMatch(html, /seen in the last/);
  const page = renderRun(vm, "a-0007");
  assert.match(page, /<h1[^>]*>Work a-0007</);
  assert.match(page, /Abandoned here/);
  assert.match(page, /Dec 10 09:00/);
  assert.match(page, /<dt>Ended<\/dt><dd>Dec 11 10:30</, "an hour without its day would read as today");
  assert.match(renderRun(vm, "a-0001"), /keeps the newest 3 Runs/);
  const few = vmOf([RUN("a-0009", "running", ["implement"])], { older_runs: [old("a-0008", 12)], run_stats: { total: 2 } });
  assert.match(renderRuns(few, listRuns(few.runs)), /All 2 Runs SIA has started\./);
  const unknown = vmOf([], { older_runs: [old("a-0008", 12)], run_stats: { total: null } });
  assert.match(renderRuns(unknown, listRuns(unknown.runs)), /The newest Runs on record; how many there were in all is not known\./);
});

test("the steps of a Run that went on for days say which day", () => {
  const day = (d, h) => `2026-12-${d}T${h}:00:00+08:00`;
  const over = { started: day(12, "09"), ended: day(14, "09"), stations: [{ station: "implement", start: day(12, "09"), end: day(12, "10") }, { station: "review", start: day(12, "10"), end: day(12, "11") }, { station: "implement", start: day(14, "08"), end: day(14, "09") }] };
  const html = renderRun(vmOf([RUN("a-1", "succeeded", [], over)]), "a-1");
  assert.match(html.split("Step by step")[1], /Dec 12 09:00[\s\S]*Dec 12 10:00[\s\S]*Dec 14 08:00/);
  assert.doesNotMatch(renderRun(vmOf([RUN("a-1", "succeeded", ["implement", "review"])]), "a-1").split("Step by step")[1], /Dec/, "one day needs no date");
});

test("everything from the data is escaped in the list and on the Run page, and a script address is not a link", () => {
  const vm = vmOf([RUN(evil, evil, ["implement", evil, "implement"], { title: evil, agency: evil, seat: evil, result: evil, ref: "javascript:alert(1)", link: "javascript:alert(1)" })], { line: undefined });
  for (const html of [renderRuns(vm, listRuns(vm.runs)), renderRun(vm, evil), renderRun(vm, `${evil}?`)]) {
    assert.ok(!html.includes("<img"));
    assert.match(html, /&lt;img/);
    assert.doesNotMatch(html, /href="javascript/);
  }
});

test("the example data: every Run draws its page, and versions known only from releases are listed as results", () => {
  const data = JSON.parse(readFileSync(new URL("../design/live-example.json", import.meta.url), "utf8"));
  const vm = buildConsole(data, { clock: Date.parse(data.generated_at) });
  assert.equal(vm.runs.length, data.runs.length);
  for (const r of vm.runs) assert.match(renderRun(vm, r.id), /class="nodes"/, r.id);
  assert.equal(vm.deliverables.items.filter((d) => d.kind === "version").length, data.releases.length);
  assert.ok(vm.deliverables.today.every((t) => t.count === 0), "the count per Agency today still counts deliverables only");
});
