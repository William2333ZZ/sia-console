import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildPipeline, buildPipelines, buildConsole, PIPE_STATUS_LABELS, PIPE_WHO_LABELS, FLOW_STATUS_LABELS, LINE_LABELS } from "../src/model.js";
import { renderPipeline, renderLinesSide, renderConsole } from "../src/render.js";
import { renderNav } from "../src/pages.js";
import { figures } from "../src/home.js";

const PIPE = {
  agency: "harmony",
  line: "android-to-harmony",
  title: "Android → HarmonyOS 自动化产线",
  updated: "2026-12-10",
  stages: [
    { id: "10", name: "知识回流", status: "todo", who: ["repo"], done_when: "回流", evidence: "" },
    { id: "2", name: "网关", status: "done", who: ["server", "owner"], done_when: "能调通", evidence: "docs/G.md" },
    { id: "0", name: "安装", status: "done", who: ["repo"], done_when: "<b>装好</b>", evidence: "docs/RECON.md 第 5 节" },
    { id: "6", name: "构建", status: "blocked", who: ["server"], blocked_by: "没有 SDK", done_when: "出包", evidence: "" },
    { id: "4", name: "分析", status: "doing", who: ["owner", "robot"], done_when: "确认", evidence: "" },
  ],
  flow: [
    { id: "intake", name: "需求材料", status: "ready", needs_stage: "" },
    { id: "code", name: "编码、审查与构建", status: "not_ready", needs_stage: "6", who: "Agent", back_to: "intake" },
    { id: "odd", name: "怪步骤", status: "weird", needs_stage: "" },
  ],
  owner_needs: [
    { item: "网关", why: "只有他能开通", stage: "2", status: "done" },
    { item: "SDK 权限", why: "绑定开发者账号", stage: "6", status: "open" },
  ],
};
const data = (pipelines) => ({ window: { start: "2026-12-10T09:00:00+08:00", end: "2026-12-10T10:00:00+08:00" }, seats: [], pipelines });
const text = (html) => html.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
const linesOf = (raw, selection = {}) => renderConsole(buildConsole(data(raw), { selection })).pipelines;

test("阶段按编号数值排序（10 排在 6 后面），汇总数字正确", () => {
  const p = buildPipeline("harmony", PIPE);
  assert.deepEqual(p.stages.map((s) => s.id), ["0", "2", "4", "6", "10"]);
  assert.deepEqual({ ...p.summary, current: undefined }, { total: 5, done: 2, doing: 1, blocked: 1, todo: 1, current: undefined });
  assert.equal(p.summary.current.id, "4"); // 优先“进行中”
  assert.equal(p.needsOpen, 1);
});

test("当前阶段：没有进行中取被卡住的；都做完则为 null", () => {
  const s = (status) => ({ id: "1", name: "x", status });
  assert.equal(buildPipeline("a", { stages: [s("done"), { ...s("blocked"), id: "2" }, { ...s("todo"), id: "3" }] }).summary.current.id, "2");
  assert.equal(buildPipeline("a", { stages: [s("done")] }).summary.current, null);
});

test("each state of a stage has its word and its own mark, so it does not hang on colour", () => {
  const html = renderPipeline(buildPipeline("harmony", PIPE));
  assert.deepEqual(PIPE_STATUS_LABELS, { done: "Done", doing: "In progress", blocked: "Blocked", todo: "Not started" });
  const marks = Object.values(PIPE_STATUS_LABELS).map((t) => new RegExp(`<span aria-hidden="true">(.)</span><span>${t}</span>`).exec(html)?.[1]);
  assert.ok(marks.every(Boolean));
  assert.equal(new Set(marks).size, 4);
  assert.match(html, /<dt>Blocked on<\/dt><dd>没有 SDK<\/dd>/);
});

test("谁来做：仓库 / 服务器 / 负责人，未知的原样显示", () => {
  const html = renderPipeline(buildPipeline("harmony", PIPE));
  assert.deepEqual(PIPE_WHO_LABELS, { repo: "Repo", server: "Server", owner: "Owner" });
  for (const t of [PIPE_WHO_LABELS.repo, PIPE_WHO_LABELS.server, PIPE_WHO_LABELS.owner, "robot"]) assert.ok(html.includes(t), t);
});

test("a stage opens to what it takes to be done and the evidence, for reading only, escaped", () => {
  const html = renderPipeline(buildPipeline("harmony", PIPE));
  assert.match(html, /<details class="stage" data-stage="0">/);
  assert.match(html, /<details class="stage" data-stage="4" open>/, "the one in progress is open");
  assert.match(html, /<details class="stage" data-stage="6" open>/, "and the blocked one, with its why");
  assert.ok(html.includes("<dt>Done when</dt>") && html.includes("<dt>Evidence</dt>") && html.includes("docs/RECON.md 第 5 节"));
  assert.ok(html.includes("&lt;b&gt;装好&lt;/b&gt;"));
  assert.doesNotMatch(html, /<b>装好/);
  assert.doesNotMatch(html, /<button|<input|<form/);
});

test("the sum in a line: how many are done, how many are blocked, and where it is now", () => {
  const html = text(renderPipeline(buildPipeline("harmony", PIPE)));
  assert.match(html, /Stages 2 of 5 done 1 blocked, now at stage 4, 分析 \(In progress\)\./);
});

test("the flow: which Stations are open, which wait for a stage, who works there and where work goes back to", () => {
  const html = renderPipeline(buildPipeline("harmony", PIPE));
  assert.ok(text(html).includes(`harmony · ${LINE_LABELS["android-to-harmony"]} · updated 2026-12-10`));
  assert.deepEqual(FLOW_STATUS_LABELS, { ready: "Open", not_ready: "Not open" });
  const row = (id) => new RegExp(`<li([^>]*) data-flow="${id}">([\\s\\S]*?)</li>`).exec(html);
  assert.equal(row("intake")[1], "");
  assert.match(text(row("intake")[2]), /^01 ✓ 需求材料 Open$/);
  assert.equal(row("code")[1], ' class="is-off"');
  assert.match(text(row("code")[2]), /^02 · 编码、审查与构建 Not open · waits for stage 6 · when it fails, back to 需求材料 · Agent$/);
  assert.match(text(row("odd")[2]), /^03 \? 怪步骤 weird$/, "an unknown state is shown as it is, and not as open");
  assert.ok(html.indexOf("Flow") < html.indexOf("Stages"));
});

test("a Line without a name of its own is the default Line", () => {
  assert.ok(text(renderPipeline(buildPipeline("x", { stages: [] }))).includes(`x · ${LINE_LABELS.default}`));
});

test("what only the person can give: given or not, why, and which stage it blocks; the words do not nag", () => {
  const vm = buildConsole(data({ harmony: PIPE }));
  const html = renderLinesSide(vm);
  assert.match(text(html), /^Only you can give 1 open 网关 ✓ Given 只有他能开通 · for stage 2 SDK 权限 ◐ Not given 绑定开发者账号 · blocks stage 6/);
  assert.doesNotMatch(html, /请你|请您|麻烦|催|please|urgent|asap|remind/i);
  const two = text(renderLinesSide(buildConsole(data({ a: PIPE, b: PIPE }))));
  assert.match(two, /Only you can give 2 open 网关 ✓ Given a · [\s\S]*网关 ✓ Given b · /, "with several Lines each row says whose it is");
});

test("the menu counts what the Lines still want, and only when the data says so", () => {
  const nav = (raw) => {
    const vm = buildConsole(data(raw));
    return renderNav({ page: "home" }, { needs: { state: "ok", count: 0, problem: "" }, figs: { busy: null, version: null }, vm });
  };
  assert.match(nav({ harmony: PIPE }), /Lines<\/span><span class="nav-c">1 open</);
  assert.match(nav(undefined), /Lines<\/span><\/a>/);
  assert.match(nav({ a: { error: "x" } }), /Lines<\/span><\/a>/, "a Line that cannot be read is not one that wants nothing");
});

test("no filter of a page changes a count in the menu or in the head of Lines", () => {
  const raw = {
    ...data({ harmony: PIPE, other: { ...PIPE, agency: "other" } }), version: { current: 9 }, run_stats: { total: 30 }, agencies: ["harmony", "other"],
    seats: [
      { id: 1, harness: "claude-code", machine: "m1", agency: "harmony", state: "busy", current: { item: 1, title: "t", station: "implement" } },
      { id: 2, harness: "codex", machine: "m2", agency: "other", state: "busy", current: { item: 2, title: "u", station: "review" } },
    ],
    runs: [{ id: "a-1", item: 1, agency: "harmony", seat: 1, state: "running", started: "2026-12-10T09:00:00+08:00" }],
  };
  const needs = { state: "ok", count: 2, items: [], problem: "" };
  const seen = (selection) => {
    const vm = buildConsole(raw, { selection });
    return [text(renderNav({ page: "home" }, { needs, figs: figures(vm, needs), vm })), text(renderConsole(vm)["lines-figures"])];
  };
  const all = seen({});
  assert.match(all[0], /Factory 2\/2 busy [\s\S]*Runs 30 [\s\S]*Needs you 2 open [\s\S]*Results v9 [\s\S]*Lines 2 open/);
  for (const selection of [{ agency: ["harmony"] }, { agency: ["nobody"] }, { harness: ["codex"] }, { machine: ["m1"] }]) assert.deepEqual(seen(selection), all, JSON.stringify(selection));
});

test("missing or broken data breaks nothing: the page says that the Line's data cannot be read", () => {
  for (const raw of [{ error: "读不到 x" }, null, "str", [], {}, { stages: "no" }]) {
    const html = renderPipeline(buildPipeline("harmony", raw));
    assert.ok(html.includes("Cannot read the Line's data."), JSON.stringify(raw));
  }
  assert.ok(renderPipeline(buildPipeline("harmony", { error: "读不到 <x>" })).includes("读不到 &lt;x&gt;"));
});

test("with stages only, the flow and what is needed say that there is nothing; broken entries are left out", () => {
  const p = buildPipeline("h", { stages: [{ id: "1", name: "a", status: "done" }, 3, null, { status: "???" }] });
  assert.equal(p.stages.length, 2);
  const html = renderPipeline(p);
  assert.ok(html.includes("No Station data for this Line."));
  assert.ok(html.includes("???"));
  assert.match(renderLinesSide(buildConsole(data({ h: { stages: [{ id: "1", name: "a", status: "done" }] } }))), /0 open[\s\S]*Nothing is needed from you\./);
});

test("without pipelines the page says what a Line is and what would be here, and asks for nothing", () => {
  for (const v of [undefined, null, {}, [], "x"]) assert.equal(buildPipelines(v), null);
  assert.match(linesOf(undefined), /No Line to show[\s\S]*A Line is a set of Stations[\s\S]*show here/);
  assert.doesNotMatch(renderLinesSide(buildConsole(data(undefined))), /Only you can give/);
});

test("按 Agency 筛选：选了某个 Agency 只显示它的产线；Agency 标签里有它", () => {
  const raw = { harmony: PIPE, other: { ...PIPE, title: "另一条" } };
  assert.equal(buildPipelines(raw, {}).items.length, 2);
  assert.deepEqual(buildPipelines(raw, { agency: ["other"] }).items.map((i) => i.name), ["other"]);
  const vm = buildConsole(data(raw), { selection: { agency: ["harmony"] } });
  assert.deepEqual(vm.pipelines.items.map((i) => i.name), ["harmony"]);
  const agencyGroup = vm.filters.find((g) => g.key === "agency");
  assert.ok(agencyGroup.options.some((o) => o.value === "harmony"));
  const html = renderConsole(vm).pipelines;
  assert.ok(html.includes("data-pipeline=\"harmony\"") && !html.includes("data-pipeline=\"other\""));
  // The chosen Agency has no Line: said, not left empty
  assert.ok(linesOf({ a: PIPE, nope: { error: "x" } }, { agency: ["a"] }).includes('data-pipeline="a"'));
  assert.match(renderConsole({ ...vm, pipelines: buildPipelines(raw, { agency: ["nope"] }) }).pipelines, /nope: no Line data\./);
});

test("every Agency's Line is on the page, one after another", () => {
  const html = linesOf({ a: PIPE, b: PIPE });
  assert.equal((html.match(/<article data-pipeline=/g) ?? []).length, 2);
  assert.ok(!html.includes("流水线") && !html.includes("Pipeline"));
});

test("on a narrow screen a row's note goes under its name, and nothing on the page asks for more width than there is", () => {
  const css = readFileSync(new URL("../src/styles/app.css", import.meta.url), "utf8");
  const small = /@media \(max-width: 40em\) \{([\s\S]*?)\n\}/.exec(css)[1];
  assert.match(small, /\.flow-note \{ grid-column: 2 \/ -1; text-align: left; \}/);
  assert.match(small, /\.stage-body \{ grid-template-columns: minmax\(0, 1fr\)/);
  const lines = css.slice(css.indexOf("06 Lines"), css.indexOf("footer ----"));
  assert.ok(lines.length > 500);
  assert.doesNotMatch(lines, /white-space: nowrap|overflow-x|min-width/);
  assert.match(css, /body \{[^}]*overflow-wrap: anywhere/, "a long word or path breaks anywhere on the page");
});

test("design/live-example.json 里的样例：11 个阶段、7 步流程、6 条等待，四种状态都有", () => {
  const ex = JSON.parse(readFileSync(new URL("../design/live-example.json", import.meta.url), "utf8"));
  const p = buildPipeline("harmony", ex.pipelines.harmony);
  assert.equal(p.error, null);
  assert.equal(p.stages.length, 11);
  assert.equal(p.flow.length, 7);
  assert.equal(p.needs.length, 6);
  assert.deepEqual(new Set(p.stages.map((s) => s.status)), new Set(["done", "doing", "blocked", "todo"]));
  assert.ok(p.flow.some((f) => f.ready) && p.flow.some((f) => !f.ready));
  assert.ok(p.needs.some((o) => o.done) && p.needs.some((o) => !o.done));
});
