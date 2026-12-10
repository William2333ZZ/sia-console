import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildPipeline, buildPipelines, buildConsole } from "../src/model.js";
import { renderPipeline, renderPipelines, renderConsole } from "../src/render.js";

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

test("各状态的呈现：文字 + 不同图形，不只靠颜色", () => {
  const html = renderPipeline(buildPipeline("harmony", PIPE));
  for (const t of ["已完成", "进行中", "被卡住", "未开始"]) assert.ok(html.includes(t), t);
  for (const k of ["ps-done", "ps-doing", "ps-blocked", "ps-todo"]) assert.ok(html.includes(k), k);
  // 四种状态图形各不相同
  const icons = new Set([...html.matchAll(/class="stage-state">(<svg.*?<\/svg>)/g)].map((m) => m[1]));
  assert.equal(icons.size, 4);
  assert.match(html, /卡在：<\/b>没有 SDK/);
});

test("谁来做：仓库 / 服务器 / 负责人，未知的原样显示", () => {
  const html = renderPipeline(buildPipeline("harmony", PIPE));
  for (const t of ["仓库", "服务器", "负责人", "robot"]) assert.ok(html.includes(t), t);
});

test("点开看完成判据和证据（只读的 details），文本被转义", () => {
  const html = renderPipeline(buildPipeline("harmony", PIPE));
  assert.match(html, /<details class="stage ps-done"[^>]*>/);
  assert.ok(html.includes("完成判据") && html.includes("证据") && html.includes("docs/RECON.md 第 5 节"));
  assert.ok(html.includes("&lt;b&gt;装好&lt;/b&gt;"));
  assert.doesNotMatch(html, /<b>装好/);
  assert.doesNotMatch(html, /<button|<input|<form/);
});

test("汇总一行：完成几个、卡住几个、当前在哪", () => {
  const html = renderPipeline(buildPipeline("harmony", PIPE));
  const line = /<p class="pipe-summary[^>]*>(.*?)<\/p>/.exec(html)[1].replace(/<[^>]+>/g, "");
  assert.equal(line, "2/5 已完成 · 1 个被卡住 · 当前在 阶段 4 分析（进行中）");
});

test("这条产线的站：已开通 / 未开通有文字和图形区别，未开通写明等哪个阶段；带箭头；who 与退回可选", () => {
  const html = renderPipeline(buildPipeline("harmony", PIPE));
  assert.match(html, /<h3>harmony · 安卓转鸿蒙<\/h3>/);
  assert.match(html, /这条产线的站/);
  assert.doesNotMatch(html, /转译流程|走得到|走不到/);
  assert.match(html, /is-ready[\s\S]*已开通/);
  assert.match(html, /is-not-ready[\s\S]*未开通[\s\S]*等阶段 6/);
  assert.match(html, /flow-who[^>]*>Agent</);
  assert.match(html, /不合格 → 退回 需求材料/);
  assert.equal((html.match(/flow-back/g) ?? []).length, 1); // 只有写了 back_to 的站有退回
  assert.equal((html.match(/flow-who/g) ?? []).length, 1); // 没写 who 的站照旧能画
  assert.equal((html.match(/class="flow-arrow"/g) ?? []).length, 2); // 3 步 2 个箭头
  const ready = /is-ready.*?<\/svg>/.exec(html)[0];
  const not = /is-not-ready.*?<\/svg>/.exec(html)[0];
  assert.notEqual(ready.match(/<svg.*<\/svg>/)[0], not.match(/<svg.*<\/svg>/)[0]);
  assert.match(html, /怪步骤[\s\S]*weird/); // 未知状态原样显示，且按走不到处理
});

test("没写 line 的产线叫默认产线；搭建进度和等负责人提供默认收起成一行汇总，站在它们上面", () => {
  assert.match(renderPipeline(buildPipeline("x", { stages: [] })), /<h3>x · 默认产线<\/h3>/);
  const html = renderPipeline(buildPipeline("harmony", PIPE));
  const sum = /<details class="pipe-build">/.exec(html);
  assert.ok(sum && !/<details class="pipe-build" open/.test(html));
  assert.ok(html.indexOf("pipe-flow") < html.indexOf("pipe-build"));
  assert.match(html, /<summary>搭建进度 <span class="num">2<\/span>\/<span class="num">5<\/span> 已完成 · 等负责人提供 <span class="num">1<\/span> 项未给/);
});

test("等负责人提供：已给的打勾划掉，没给的写为什么和卡住哪个阶段；措辞不催办", () => {
  const html = renderPipeline(buildPipeline("harmony", PIPE));
  assert.match(html, /need is-done[\s\S]*已提供/);
  assert.match(html, /need is-open[\s\S]*未提供[\s\S]*绑定开发者账号[\s\S]*卡住阶段 6/);
  assert.doesNotMatch(html, /请你|请您|麻烦|催/);
});

test("缺数据与坏数据：不崩，页面写读不到产线数据", () => {
  for (const raw of [{ error: "读不到 x" }, null, "str", [], {}, { stages: "no" }]) {
    const html = renderPipeline(buildPipeline("harmony", raw));
    assert.ok(html.includes("读不到产线数据"), JSON.stringify(raw));
  }
  assert.ok(renderPipeline(buildPipeline("harmony", { error: "读不到 <x>" })).includes("读不到 &lt;x&gt;"));
});

test("只有 stages：流程和等待列表给出空状态，阶段里的坏项被跳过", () => {
  const p = buildPipeline("h", { stages: [{ id: "1", name: "a", status: "done" }, 3, null, { status: "???" }] });
  assert.equal(p.stages.length, 2);
  const html = renderPipeline(p);
  assert.ok(html.includes("没有这条产线的站数据") && html.includes("没有需要负责人提供的事项"));
  assert.ok(html.includes("???"));
});

test("没有 pipelines：vm 为 null，区块为空串（页面隐藏）", () => {
  for (const v of [undefined, null, {}, [], "x"]) {
    assert.equal(buildPipelines(v), null);
    assert.equal(renderPipelines(buildPipelines(v)), "");
  }
  assert.equal(renderConsole(buildConsole(data(undefined))).pipelines, "");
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
  // 选中的 Agency 没有产线：说明而不是空白
  const none = renderPipelines(buildPipelines(raw, { agency: ["nope"] }));
  assert.ok(none.includes("没有产线数据"));
});

test("每个 Agency 一块；多个 Agency 都显示；区块带标题“产线”", () => {
  const html = renderPipelines(buildPipelines({ a: PIPE, b: PIPE }, {}));
  assert.equal((html.match(/<article class="pipe"/g) ?? []).length, 2);
  assert.ok(html.includes("<h2>产线</h2>") && !html.includes("流水线"));
});

test("窄屏类名与样式：流程链和阶段默认竖排，≥ 48em 才横排；不出横向滚动", () => {
  const html = renderPipeline(buildPipeline("harmony", PIPE));
  assert.ok(html.includes('class="pipe-flow"') && html.includes('class="pipe-stages"'));
  assert.ok(html.includes("arr-v") && html.includes("arr-h")); // 竖排用向下的箭头
  const css = readFileSync(new URL("../src/styles/app.css", import.meta.url), "utf8");
  assert.match(css, /\.pipe-flow \{ display: flex; flex-direction: column;/);
  const wide = /@media \(min-width: 48em\) \{([\s\S]*?)\n\}/.exec(css)[1];
  assert.match(wide, /\.pipe-flow \{ flex-direction: row;/);
  assert.match(wide, /\.pipe-stages \{ grid-template-columns: repeat\(auto-fill/);
  assert.match(css, /\.pipe-stages \{[^}]*grid-template-columns: minmax\(0, 1fr\)/);
  assert.doesNotMatch(css.slice(css.indexOf(".pipelines[hidden]"), css.indexOf(":focus-visible")), /white-space: nowrap|overflow-x|min-width: \d/);
  // 长英文 / 路径不撑出盒子（未做浏览器实测，只能断言样式）
  assert.match(css, /\.flow-name \{[^}]*overflow-wrap: anywhere/);
  assert.match(css, /\.stage-detail dd[^{]*\{[^}]*overflow-wrap: anywhere/);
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
