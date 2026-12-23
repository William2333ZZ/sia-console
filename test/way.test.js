import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildConsole } from "../src/model.js";
import { renderConsole, renderWay } from "../src/render.js";
import { lineOfRun, runOnLine } from "../src/runs.js";
import { renderFirstRun, renderRun } from "../src/pages.js";
import { firstRun } from "../src/home.js";

const evil = `<img src=x onerror="alert(1)">`;
const AT = "2026-12-14T10:00:00+08:00";
const at = (min) => new Date(Date.parse("2026-12-14T01:00:00Z") + min * 60000).toISOString();
const KERNEL = (first) => [{ id: "check", station: "check", by: "kernel", back: { to: first, most: 2 } }, { id: "land", station: "land", by: "kernel", back: null }];
const DEFAULT = { name: "default", copy: null, agencies: ["my-app"], delivers: "copy", picks: false, keeper_approves: false, kernel_approves: false, triage_approves: [], purpose: "", stations: [
  { id: "implement", station: "implement", by: "agent", back: null },
  { id: "review", station: "review", by: "reviewer", back: { to: "implement", most: 2 } },
  ...KERNEL("implement"),
] };
const OWN = { ...DEFAULT, agencies: ["sia"], delivers: "version", stations: DEFAULT.stations.map((s) => (s.id === "check" ? { ...s, back: { ...s.back, most: null } } : s)) };
const PORT = { name: "page-port", copy: 2, agencies: ["shop", "admin"], delivers: "pr", picks: false, keeper_approves: false, kernel_approves: false, triage_approves: [], purpose: "Port one page.", stations: [
  { id: "plan", station: "page-plan", by: "agent", label: "Plan it", does: "Write the plan.", back: null },
  { id: "judge", station: "page-judge", by: "reviewer", label: "", does: "", back: { to: "plan", most: null } },
  ...KERNEL("plan"),
] };
const RUN = (state, stations, over = {}) => {
  const live = state === "running" || state === "waiting";
  return { id: "a-0001", item: 7, title: "Say hello", agency: "my-app", line: "default", line_copy: null, seat: 1, state, result: "Done. Merged", started: at(0), ended: live ? null : at(stations.length * 2), stations: stations.map((station, i) => ({ station, start: at(i * 2), end: live && i === stations.length - 1 ? null : at(i * 2 + 2) })), ...over };
};
const vmOf = (over = {}, source) => buildConsole({ generated_at: AT, window: { start: "2026-12-14T09:00:00+08:00", end: AT }, run_stats: { total: over.runs?.length ?? 0 }, seats: [{ id: 1, harness: "claude-code", state: "idle", segments: [] }], lines: [DEFAULT], ...over }, { clock: Date.parse(AT), ...(source ? { source } : {}) });
const WHOLE = ["implement", "review", "check", "land"];
const LIVE = { kind: "live", contact: "live", reason: "" };
const text = (html) => html.replace(/<[^>]*>/g, " ").replaceAll("&#39;", "'").replace(/\s+/g, " ").trim();
/** The cells of a drawing, a string for each. */
const cellsOf = (html) => [...html.matchAll(/<li class="way-cell[\s\S]*?<\/li>/g)].map((m) => m[0]);
const on = (run, over) => { const vm = vmOf({ runs: [run], ...over }); return runOnLine(vm.runs[0], lineOfRun(vm.runs[0], vm.lines)); };

test("the Lines page draws the Line that the projects use: who is at each Station, what it does, and the ways back", () => {
  const html = renderConsole(vmOf());
  const cells = cellsOf(html.lines).map(text);
  assert.deepEqual(cells.map((c) => c.split(".")[0]), [
    "○ You → Order You say what you want, and approve it",
    "■ An agent → 01 Implement Makes the change in a sandbox, on its own copy of the project",
    "□ Another agent → 02 Review Reads the finished change without the builder's notes",
    "▣ SIA's Kernel → 03 Check Runs the project's own check on exactly what will be merged",
    "▣ SIA's Kernel 04 Deliver Merges it into SIA's copy of the project",
  ]);
  assert.match(cells[2], /Fails: back to Implement, at most 2 times in a row$/, "the count starts again when the Kernel hands the work back");
  assert.match(cells[3], /SIA's settings name the command\. Fails, or clashes with newer work: back to Implement, at most 2 times$/);
  assert.match(text(html.lines), /Default Line Used by my-app · comes with SIA/);
  assert.match(text(html.lines), /After that the Run ends as failed, and nothing is delivered/);
  assert.equal(html.pipelines, "", "no word that there is no Line");
  assert.match(text(html["lines-figures"]), /^1 Line$/);
});

test("only the Kernel's cells are marked as the Kernel's, and a screen reader hears a list and no marks", () => {
  const html = renderConsole(vmOf()).lines;
  assert.deepEqual(cellsOf(html).map((c) => c.includes("is-kernel")), [false, false, false, true, true]);
  assert.match(html, /<ol class="way is-wide"[^>]*aria-label="The Stations of Default Line, in order">/);
  assert.equal([...html.matchAll(/[○■□▣→]/g)].length, [...html.matchAll(/<span[^>]*aria-hidden="true">[○■□▣→]<\/span>/g)].length);
});

test("SIA's own work: a version is put in place, and what sends the work back is a clash or a Kernel file", () => {
  const cells = cellsOf(renderConsole(vmOf({ lines: [OWN] })).lines).map(text);
  assert.match(cells[0], /^○ You → Order You say what you want, and approve it\. Nothing runs before that\.$/);
  assert.match(cells[3], /Clashes with a newer version, or touches the Kernel: back to Implement$/, "a Run has more than one such count, so no number");
  assert.doesNotMatch(cells[3], /Fails, or clashes/);
  assert.match(cells[4], /SIA's next version/);
  assert.match(text(renderConsole(vmOf({ lines: [OWN] })).lines), /Used by SIA itself/);
});

test("the Order's cell says who picks the work and who may approve it in this home", () => {
  const order = (over, home) => cellsOf(renderConsole(vmOf({ lines: [{ ...OWN, ...over }], ...home })).lines).map(text)[0];
  assert.equal(order({ picks: true }), "◆ SIA, or you → Order When nothing waits, SIA picks its next work from its goal and writes the Order itself. You can add your own. You approve it. Nothing runs before that.");
  for (const paused of [["picking"], ["claude", "picking"]]) assert.match(order({ picks: true }, { paused }), /writes the Order itself\. That is paused now\. You can add your own\./);
  for (const [picks, paused] of [[true, ["claude"]], [false, ["picking"]]]) assert.doesNotMatch(order({ picks }, { paused }), /paused/);
  assert.match(order({ picks: true, kernel_approves: true }), /You approve it\. The Kernel may approve some of those that SIA picked\. Nothing runs before that\.$/);
  assert.equal(order({ keeper_approves: true }), "○ You, or SIA for you → Order You say what you want. You approve it, or the keeper may do that for you. Nothing runs before that.");
  for (const odd of [{ picks: "yes", keeper_approves: "on", triage_approves: "sia" }, { picks: null, kernel_approves: true, triage_approves: [3] }]) assert.match(order(odd), /^○ You → Order You say what you want, and approve it\. Nothing runs before that\.$/);
});

test("the triage agent is never said to approve what the person asks for, only what a Run files, and only for the projects where that is so", () => {
  const order = (over) => cellsOf(renderConsole(vmOf({ lines: [{ ...PORT, ...over }] })).lines).map(text)[0];
  const asked = "○ You → Order You say what you want, and approve it. Nothing runs before that.";
  assert.equal(order({}), asked);
  assert.equal(order({ triage_approves: ["shop", "admin"] }), `${asked} A Run may file follow-up Orders, and the triage agent may approve those.`);
  assert.equal(order({ triage_approves: ["shop"] }), `${asked} A Run of shop may file follow-up Orders, and the triage agent may approve those.`);
});

test("SIA's own Line and the projects' are one Line by name, and the count says so", () => {
  const vm = renderConsole(vmOf({ lines: [DEFAULT, OWN, PORT] }));
  assert.equal([...vm.lines.matchAll(/class="line-title"/g)].length, 3);
  assert.match(text(vm["lines-figures"]), /^2 Lines$/);
});

test("the Lines page and the README do not say that every Order goes over a Line: a change to the Kernel does not", () => {
  for (const file of ["index.html", "README.md"]) {
    const says = readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
    assert.match(says, /The way an Order takes: [^|<]*SIA changes its own Kernel another way/, file);
    assert.doesNotMatch(says, /every Order takes/i, file);
  }
});

test("a Line of the home's own is drawn in its own words, and what it does not say is said to be missing", () => {
  const html = renderConsole(vmOf({ lines: [PORT] })).lines;
  const cells = cellsOf(html).map(text);
  assert.match(text(html), /^page-port Used by shop, admin · installed in this home Port one page\./);
  assert.equal(cells[1], "■ An agent → 01 Plan it Write the plan.");
  assert.equal(cells[2], "□ Another agent → 02 judge Its Line does not say what it does. Fails: back to Plan it", "no limit is made up either");
  assert.match(cells[4], /leaves the merge to you/);
  assert.equal(cells[5], "○ You Merge You read the pull request and merge it.");
});

test("a Line that cannot be read says why and is not drawn; one that no project uses now is not listed", () => {
  const broken = { ...PORT, stations: undefined, error: "Cannot read definition.json" };
  const html = renderConsole(vmOf({ lines: [broken, { ...DEFAULT, agencies: [] }] })).lines;
  assert.match(html, /<p class="err">Cannot read definition\.json\.<\/p>/);
  assert.match(renderConsole(vmOf({ lines: [{ ...broken, name: "" }] })).lines, /line-title">Line not known</);
  assert.doesNotMatch(html, /class="way|installed in|Default Line/);
});

test("data without `lines`, or with something else in it, says that the Line is not known; nothing is drawn from memory", () => {
  for (const lines of [undefined, null, "x", {}, []]) {
    const html = renderConsole(vmOf({ lines }));
    assert.equal(html.lines, "");
    assert.match(text(html.pipelines), /No Line to show The data does not say which Line your projects use/);
  }
  assert.doesNotThrow(() => renderConsole(vmOf({ lines: [null, 3, {}, { name: 1, stations: [null, {}, { id: "x" }] }] })));
  const strange = renderConsole(vmOf({ lines: [{ ...DEFAULT, stations: [{ id: "x", by: "robot", back: { to: "gone" } }] }] })).lines;
  assert.match(text(strange), /\? Not known who 01 x/);
  assert.doesNotMatch(strange, /way-back/);
});

test("every text of a Line is escaped", () => {
  const html = renderConsole(vmOf({ lines: [{ ...PORT, name: evil, purpose: evil, agencies: [evil, "b"], stations: [{ id: "a", by: "agent", label: evil, does: evil }, { id: "b", by: "reviewer", back: { to: "a", most: 1 } }, ...KERNEL("a")] }, { name: "x", agencies: ["a"], error: evil }] })).lines;
  assert.doesNotMatch(html, /<img/);
  assert.match(html, /but not twice in a row/);
});

test("a drawing goes side by side only where its cells and the words on its ways back have room", () => {
  const cell = (i, backs = []) => ({ id: `s${i}`, n: i + 1, who: "agent", name: `s${i}`, does: "", backs });
  const row = (n) => Array.from({ length: n }, (_, i) => cell(i));
  const back = (to, words) => [{ to, text: words }];
  assert.match(renderWay(row(6), "x"), /class="way is-wide"/);
  assert.match(renderWay(row(7), "x"), /class="way"/);
  assert.match(renderWay([cell(0), cell(1), cell(2, back(1, "w".repeat(60)))], "x"), /class="way"/);
  assert.match(renderWay([cell(0), cell(1), cell(2, back(0, "w".repeat(60)))], "x"), /class="way is-wide"/);
});

test("the ways back do not cross: the longest is the outermost, and each starts and ends over its own Stations", () => {
  const html = renderConsole(vmOf()).lines;
  const backs = [...html.matchAll(/class="way-back" style="--lane:(\d);left:([\d.]+)%;right:([\d.]+)%">([^<:]*)/g)].map((m) => m.slice(1));
  assert.deepEqual(backs, [["1", "20.00", "48.00", "Fails"], ["0", "20.00", "28.00", "Fails, or clashes with newer work"]]);
  assert.match(html, /--n:5;--lanes:2/);
});

const said = (o) => o.cells.map((c) => [c.name, c.stateLabel, c.took, ...c.backs.map((b) => b.text)].filter(Boolean).join(" | "));

test("a finished Run on its Line: what became of the work at each Station, and only the ways back it took", () => {
  const straight = on(RUN("succeeded", ["implement", "review", "check", "land"]));
  assert.deepEqual(said(straight), ["Order | Approved", "Implement | Done | 2 min", "Review | Passed | 2 min", "Check | Passed | 2 min", "Deliver | Done | 2 min"]);
  assert.equal(straight.says, "This Run ended at Deliver. The work never went back.");
  const round = on(RUN("succeeded", ["implement", "review", "implement", "review", "check", "implement", "review", "check", "land"]));
  assert.deepEqual(said(round).slice(1, 4), ["Implement | Done | 3 visits · 6 min", "Review | Passed | 3 visits · 6 min | Sent back to Implement once", "Check | Passed | 2 visits · 4 min | Sent back to Implement once"]);
  assert.equal(round.says, "This Run ended at Deliver. The work went back 2 times.");
});

test("a Run that goes on, waits, or failed: the drawing says where", () => {
  const now = on(RUN("running", ["implement", "review", "implement"]));
  assert.equal(now.says, "This Run is at Implement. The work went back once.");
  assert.deepEqual(now.cells.map((c) => c.state), ["done", "now", "back", "none", "none"]);
  assert.equal(on(RUN("waiting", ["implement", "wait"])).says, "This Run waits at Implement.");
  const failed = on(RUN("failed", ["implement", "review"]));
  assert.equal(failed.says, "This Run failed at Review.");
  assert.deepEqual(said(failed).slice(2), ["Review | Failed here | 2 min", "Check | Not reached", "Deliver | Not reached"]);
  const html = renderRun(vmOf({ runs: [RUN("running", ["implement", "review"])] }), "a-0001");
  assert.deepEqual(cellsOf(html).map((c) => c.includes('aria-current="step"')), [false, false, true, false, false]);
});

test("a Run that has no step yet, no Order or a Station that its Line does not have is still drawn", () => {
  const none = on(RUN("running", [], { item: null, line: "page-port", line_copy: 2, agency: "shop" }), { lines: [PORT] });
  assert.deepEqual(said(none), ["Order", "Plan it | Not yet", "judge | Not yet", "Check | Not yet", "Deliver | Not yet", "Merge | Not yet"]);
  assert.equal(none.says, "");
  const strange = on(RUN("failed", ["implement", "polish"]));
  assert.equal(strange.says, "This Run failed at Implement.");
});

test("a Run that found nothing to change says so: the Stations after it were not needed", () => {
  const o = on(RUN("succeeded", ["implement"], { no_delivery: "unchanged" }));
  assert.deepEqual(said(o), ["Order | Approved", "Implement | Done | 2 min", "Review | Not needed", "Check | Not needed", "Deliver | Not needed"]);
  assert.equal(o.says, "This Run ended at Implement. Nothing was changed, so the rest was not needed.");
  const late = on(RUN("succeeded", ["implement", "check"], { no_delivery: "unchanged", agency: "shop", line: "page-port", line_copy: 2 }), { lines: [{ ...PORT, stations: [{ id: "implement", by: "agent" }, { id: "look", by: "reviewer" }, ...KERNEL("implement")] }] });
  assert.deepEqual(said(late).slice(2), ["look | Not recorded", "Check | Passed | 2 min", "Deliver | Not needed", "Merge | Not needed"]);
});

test("a Run whose change was already in place did its work, and is not told as one without a change", () => {
  const run = RUN("succeeded", ["implement", "review", "check"], { no_delivery: "already", result: "main already has this Run's changes. There is nothing to merge." });
  const o = on(run);
  assert.deepEqual(said(o).map((s) => s.split(" | ").slice(0, 2).join(" | ")), ["Order | Approved", "Implement | Done", "Review | Passed", "Check | Passed", "Deliver | Not needed"]);
  assert.equal(o.says, "This Run ended at Check. The work never went back. The same change was already in place, so there was nothing to deliver.");
  const { says } = firstRun(vmOf({ runs: [run] }, LIVE));
  assert.equal(says, "SIA did the work, but the same change was already in place, so there was nothing to deliver. main already has this Run's changes. There is nothing to merge.");
  for (const odd of ["constructor", 3, true, null]) assert.match(on({ ...run, no_delivery: odd }).says, /never went back\.$/);
});

const PULL = { number: 4, url: "https://github.com/o/app/pull/4" };
const ASKS = { ...DEFAULT, delivers: "pr" };

test("a pull request that SIA left to the person: the Merge cell says so, and it is not told as merged", () => {
  const o = on(RUN("succeeded", WHOLE, { to_merge: PULL }), { lines: [ASKS] });
  assert.deepEqual([said(o).at(-1), o.cells.at(-1).state], ["Merge | Left to you", "wait"]);
  assert.match(o.says, /Merging pull request #4 is your step\.$/);
  assert.deepEqual(["running", "failed", "succeeded", "odd"].map((state) => said(on(RUN(state, WHOLE), { lines: [ASKS] })).at(-1)), ["Merge | Not yet", "Merge | Not reached", "Merge | Not needed", "Merge"]);
  const deliverables = [{ at: AT, agency: "my-app", kind: "pr", number: 4, left: true, summary: "Say hello", run: "a-0001", seat: 1, link: PULL.url }];
  const html = renderConsole(vmOf({ deliverables })).deliverables;
  assert.match(text(html), /#4 Say hello .*PR #4, left to you to merge/);
  assert.doesNotMatch(html, /Merged/);
});

test("a Run whose work is not known yet is on no Line, and its page claims none", () => {
  const vm = vmOf({ runs: [RUN("failed", [], { agency: "" })], lines: [DEFAULT, OWN] });
  assert.equal(lineOfRun(vm.runs[0], vm.lines), null);
  const html = renderRun(vm, "a-0001");
  assert.doesNotMatch(text(html), /On its Line|Default Line|SIA itself|Agency|Implement/);
});

test("an Order of a project's own queue is approved too, and keeps its name", () => {
  const run = RUN("succeeded", WHOLE, { item: null, order: "my-app#3", ref: "https://github.com/o/app/issues/3" });
  assert.equal(said(on(run))[0], "Order | Approved");
  assert.match(renderRun(vmOf({ runs: [run] }), "a-0001"), /<a href="https:\/\/github\.com\/o\/app\/issues\/3"[^>]*>my-app#3<\/a>/);
  assert.equal(said(on(RUN("succeeded", WHOLE, { item: null })))[0], "Order", "no Order is recorded");
});

test("a package's Station with the name of the Kernel's step is another cell, with its own state", () => {
  const line = { ...PORT, stations: [{ id: "page-port check", station: "look", by: "agent", label: "Check" }, ...KERNEL("page-port check")] };
  const o = on(RUN("failed", ["page-port check", "check"], { line: "page-port", line_copy: 2, agency: "shop" }), { lines: [line] });
  assert.deepEqual(said(o), ["Order | Approved", "Check | Done | 2 min", "Check | Failed here | 2 min", "Deliver | Not reached", "Merge | Not reached"]);
});

test("a Run's page has the drawing above the list of visits, and only when the data has the Line it went over", () => {
  const page = (run, over) => renderRun(vmOf({ runs: [run], ...over }), "a-0001");
  const html = page(RUN("succeeded", ["implement", "review", "implement", "review", "check", "land"]));
  assert.ok(html.indexOf('class="way') < html.indexOf('class="station'), "the visits stay, below");
  assert.equal([...html.matchAll(/<li class="station/g)].length, 6);
  assert.match(text(html), /On its Line Default Line → This Run ended at Deliver\. The work went back once\./);
  for (const [run, over] of [
    [RUN("succeeded", ["implement"]), { lines: undefined }],
    [RUN("succeeded", ["implement"], { line: "page-port", line_copy: 1 }), { lines: [PORT] }],
    [RUN("succeeded", ["implement"], { agency: "sia" }), {}],
    [RUN("succeeded", ["implement"], { agency: "sia", category: "kernel" }), { lines: [OWN] }],
    [RUN("succeeded", ["pick"], { agency: "sia", category: "picking" }), { lines: [OWN] }],
  ]) assert.doesNotMatch(page(run, over), /On its Line|class="way/);
});

const FAKE = [{ id: 1, harness: "fake-opencode", state: "idle", segments: [] }];

test("Home after the first Run: the Order, what became of it Station by Station, and the next step", () => {
  const first = firstRun(vmOf({ runs: [RUN("succeeded", WHOLE)] }, LIVE));
  assert.equal(first.says, "SIA took one Order from request to delivery in 8 min.");
  assert.equal(first.cells[0].does, "Say hello");
  assert.deepEqual(first.next.steps.map((s) => s.text), ["Done. Merged", "Tell the leader below what you want next. Nothing runs before you approve it."]);
  assert.match(firstRun(vmOf({ runs: [RUN("succeeded", WHOLE)] }, LIVE), { leader: false }).next.steps[1].text, /Write your next Order on Needs you/);
  const html = renderFirstRun(first);
  assert.match(text(html), /^What SIA did Open the Run → SIA took one Order/);
  assert.match(html, /href="#\/runs\/a-0001"/);
  const failed = firstRun(vmOf({ runs: [RUN("failed", ["implement", "review"], { result: "Failed: no tests" })] }, LIVE));
  assert.match(failed.says, /Then the Run failed/);
  assert.deepEqual([failed.next.title, failed.next.steps[0].text], ["What to do now", "Failed: no tests"]);
  assert.equal(firstRun(vmOf({ runs: [RUN("succeeded", ["implement", "review"])] }, LIVE)).says, "SIA's first Run succeeded in 4 min.", "no delivery is on record");
  const checked = firstRun(vmOf({ runs: [RUN("failed", ["implement", "review"], { result: "The check failed. In a terminal, sia status shows it." })] }, LIVE), { sia: "/x/bin/sia --home /h" });
  assert.deepEqual(checked.next.steps.map((s) => s.command), ["/x/bin/sia --home /h status", ""]);
});

test("Home after a first Run without a change says that nothing was changed, and why", () => {
  const { says, next } = firstRun(vmOf({ runs: [RUN("succeeded", ["implement"], { no_delivery: "unchanged", result: "There is no such typo." })] }, LIVE));
  assert.equal(says, "Nothing was changed. There is no such typo.");
  assert.deepEqual(next.steps.map((s) => s.text), ["Tell the leader below what you want next. Nothing runs before you approve it."]);
});

test("Home says that nothing runs before the person approves it, and what the keeper may do", () => {
  const step = (lines) => firstRun(vmOf({ runs: [RUN("succeeded", WHOLE)], lines }, LIVE)).next.steps.at(-1).text;
  assert.equal(step([DEFAULT, OWN]), "Tell the leader below what you want next. Nothing runs before you approve it.");
  assert.equal(step([DEFAULT, { ...OWN, keeper_approves: true }]), "Tell the leader below what you want next. Nothing runs before you approve it. For SIA's own work, the keeper may do that for you.");
});

test("Home after a first Run whose pull request waits for the person: the first step is to merge it, with its link", () => {
  const run = RUN("succeeded", WHOLE, { to_merge: PULL });
  const first = firstRun(vmOf({ runs: [run], lines: [ASKS] }, LIVE));
  assert.equal(first.says, "SIA took one Order from request to pull request #4 in 8 min. Merging it is your step.");
  assert.equal(first.next.title, "Merge pull request #4");
  assert.match(renderFirstRun(first), /<a class="link" href="https:\/\/github\.com\/o\/app\/pull\/4"[^>]*>Open pull request #4 on GitHub<\/a>/);
  for (const url of ["", "javascript:alert(1)", undefined]) {
    const html = renderFirstRun(firstRun(vmOf({ runs: [{ ...run, to_merge: { number: null, url } }], lines: [ASKS] }, LIVE)));
    assert.match(text(html), /Merge pull request Read the change/);
    assert.doesNotMatch(html, /javascript|Open pull/);
  }
});

test("Home after a first Run that failed before its work began says why, and draws no Line for it", () => {
  const first = firstRun(vmOf({ runs: [RUN("failed", [], { agency: "", result: "no branch main" })], lines: [DEFAULT, OWN] }, LIVE));
  assert.equal(first.says, "SIA's first Run failed before its work began.");
  const html = renderFirstRun(first);
  assert.match(text(html), /What to do now no branch main When that is settled/);
  assert.doesNotMatch(html, /class="way|SIA itself/);
});

test("the demo's home says that its agents are scripted, and how to go on with a project of one's own", () => {
  const { next } = firstRun(vmOf({ runs: [RUN("succeeded", WHOLE)], seats: FAKE }, LIVE), { program: "/u/sia/bin/sia" });
  assert.equal(next.steps.length, 1, "one thing to do");
  assert.match(next.steps[0].text, /Its two agents give fixed answers/);
  assert.equal(next.steps[0].command, "/u/sia/bin/sia start <your project's folder>");
  assert.match(firstRun(vmOf({ runs: [RUN("succeeded", WHOLE)], seats: FAKE }, LIVE)).next.steps[0].text, /in a terminal, in your clone of SIA\./, "the console does not know where SIA's program is");
  const html = renderFirstRun(firstRun(vmOf({ runs: [RUN("succeeded", WHOLE, { title: evil })], seats: FAKE }, LIVE), { program: evil }));
  assert.match(html, /&lt;img/);
  assert.doesNotMatch(html, /<img/);
});

test("that block is for the first Run only, and only when the data can tell it", () => {
  const done = RUN("succeeded", WHOLE);
  for (const [why, vm] of [
    ["no data", null],
    ["a second Run", vmOf({ runs: [done, { ...done, id: "a-0002" }] }, LIVE)],
    ["Runs that are not listed", vmOf({ runs: [done], run_stats: { total: 9 } }, LIVE)],
    ["still going", vmOf({ runs: [RUN("running", ["implement"])] }, LIVE)],
    ["older data", vmOf({ runs: [done], lines: undefined }, LIVE)],
    ["the connection is lost", vmOf({ runs: [done] }, { ...LIVE, contact: "lost" })],
  ]) assert.equal(firstRun(vm), null, why);
  assert.equal(renderFirstRun(null), "");
});
