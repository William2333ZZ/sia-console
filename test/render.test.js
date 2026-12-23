import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildConsole, STATION_LABELS, PAUSED_LABELS, DECISION_LABELS } from "../src/model.js";
import { renderConsole, clashRange, renderLane, renderTimeline, renderFilters, renderDecisions, renderFeed,renderHeader, renderSourceBanner, esc } from "../src/render.js";

const read = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), "utf8"));
const live = read("../design/live-example.json");
const WIN = { start: "2026-12-10T10:00:00+08:00", end: "2026-12-10T12:00:00+08:00" };
const evil = `<img src=x onerror="alert(1)">&'`;
const CJK = /[⺀-〿㐀-鿿＀-￯]/;

test("esc 转义五个字符，空值得空串", () => {
  assert.equal(esc(`<a href="x">&'</a>`), "&lt;a href=&quot;x&quot;&gt;&amp;&#39;&lt;/a&gt;");
  assert.equal(esc(null), "");
  assert.equal(esc(undefined), "");
});

test("两份数据都读不到：data 为 null 也能渲染，提示条写明原因（已转义）", () => {
  const html = renderConsole(buildConsole(null, { source: { kind: "none", reason: evil } }));
  assert.match(html.banner, /No data to show/);
  assert.ok(!html.banner.includes("<img"));
  assert.match(html.banner, /&lt;img/);
});

test("整页：真实数据渲染出 8 个席位按 1 到 8 排，段对得上", () => {
  const vm = buildConsole(live);
  const html = renderConsole(vm);
  const ids = [...html.timeline.matchAll(/data-seat="(\d+)"/g)].map((m) => Number(m[1]));
  assert.deepEqual(ids, [1, 2, 3, 4, 5, 6, 7, 8]);
  const segCount = vm.seats.reduce((n, s) => n + s.segments.length, 0);
  assert.equal([...html.timeline.matchAll(/class="seg /g)].length, segCount);
  assert.ok(segCount > 50);
});

test("选 codex 只渲染席位 7、8，标签按下状态可读", () => {
  const vm = buildConsole(live, { selection: { harness: ["codex"] } });
  const html = renderConsole(vm);
  assert.deepEqual([...html.timeline.matchAll(/data-seat="(\d+)"/g)].map((m) => m[1]), ["7", "8"]);
  assert.match(html.filters, /aria-pressed="true"[^>]*data-group="harness" data-value="codex"/);
  assert.match(html.filters, /Showing <span class="num">2<\/span> \/ <span class="num">8<\/span> Seats/);
});

test("filters: every group with a choice has its name; one option is no choice; Clear is off while nothing is selected", () => {
  const vm = buildConsole(live);
  const html = renderFilters(vm);
  for (const g of vm.filters) assert.equal(html.includes(`<span class="fgroup-label">${g.label}</span>`), g.options.length > 1, g.label);
  assert.ok(vm.filters.some((g) => g.options.length > 1) && vm.filters.some((g) => g.options.length === 1), "the example has both kinds");
  assert.match(html, /data-clear="1" disabled/);
  assert.equal(renderFilters(buildConsole({})), "");
  const one = buildConsole({ window: WIN, seats: [{ id: 1, machine: "m1" }] }, { selection: { machine: ["m1"] } });
  assert.match(renderFilters(one), /aria-pressed="true"[^>]*data-group="machine"/, "a selected option can always be taken back");
});

test("决策栏只读：没有按钮、链接、表单，也没有“等你处理”", () => {
  const vm = buildConsole(live);
  const html = renderDecisions(vm.decisions);
  assert.doesNotMatch(html, /<(button|a|input|form|select|textarea)\b/i);
  assert.doesNotMatch(Object.values(renderConsole(vm)).join(""), /Waiting on you|waiting for you/i);
  const badge = (kind) => html.search(new RegExp(`<span class="dk"><svg[^>]*>.*?</svg>${DECISION_LABELS[kind]}</span>`));
  assert.ok(badge("thinking") > 0, "a mark and the word");
  assert.match(html, /decision-maker/);
  assert.ok(badge("thinking") < badge("approved"));
  // 整页里唯一的按钮是标签栏的
  const all = renderConsole(vm);
  for (const k of ["timeline", "decisions", "feed", "deliverables", "header"]) assert.doesNotMatch(all[k], /<button/);
});

test("输出转义：标题、理由、模型、last_line、机器名里的 HTML 不会生效", () => {
  const vm = buildConsole({
    window: WIN, generated_at: WIN.end, version: { current: evil },
    seats: [{ id: 1, name: evil, harness: evil, machine: evil, agency: evil, models: { implementer: evil }, state: "busy",
      current: { item: 1, title: evil, station: evil, model: evil, last_line: evil },
      segments: [{ run: evil, item: 1, title: evil, agency: evil, category: evil, station: evil, start: WIN.start, end: WIN.end, live: true }] }],
    decisions: [{ at: WIN.start, kind: evil, subject: evil, reason: evil, by: evil }],
    feed: [{ at: WIN.start, seat: evil, kind: evil, text: evil }],
    releases: [{ version: evil, at: WIN.start, summary: evil }],
    paused: [evil],
    capacity: [{ harness: evil, percent: 10 }],
  }, { source: { kind: "none", reason: evil } });
  const html = Object.values(renderConsole(vm)).join("");
  assert.doesNotMatch(html, /<img/);
  assert.doesNotMatch(html, /onerror="/);
  assert.ok(html.includes("&lt;img src=x onerror=&quot;alert(1)&quot;&gt;"));
});

test("未知 Station / harness / 决策种类原样显示，不崩", () => {
  const vm = buildConsole({
    window: WIN, generated_at: WIN.end,
    seats: [{ id: 1, harness: "opencode", segments: [{ run: "r", station: "teleport", start: WIN.start, end: WIN.end }] }],
    decisions: [{ at: WIN.start, kind: "vetoed", subject: "s" }],
  });
  const html = renderConsole(vm);
  assert.match(html.timeline, /teleport/);
  assert.match(html.timeline, /st-unknown/);
  assert.match(html.timeline, /<small>OpenCode/);
  assert.match(html.decisions, /vetoed/);
});

test("正在进行的段带 is-live；很窄的段不写字但有完整提示", () => {
  const vm = buildConsole({
    window: WIN, generated_at: WIN.end,
    seats: [{ id: 1, state: "busy", current: { item: 3, title: "T", station: "implement", last_line: "ll" }, segments: [
      { run: "r", item: 3, title: "窄的", station: "check", start: "2026-12-10T10:00:00+08:00", end: "2026-12-10T10:01:00+08:00" },
      { run: "r", item: 3, title: "进行中", station: "implement", start: "2026-12-10T10:01:00+08:00", end: "2026-12-10T12:00:00+08:00", live: true },
    ] }],
  });
  const html = renderTimeline(vm);
  assert.match(html, /seg st-implement[^"]* is-live/);
  const narrow = html.match(/<li class="seg st-check[\s\S]*?<\/li>/)[0];
  assert.doesNotMatch(narrow, /seg-text/);
  assert.match(narrow, /窄的/);
  assert.match(narrow, /tabindex="0"/);
  assert.match(html, /ll/);
});

test("空闲产线只写一句：空闲多久（几点起）；没有活动写“这一小时没有活”", () => {
  const vm = buildConsole({ window: WIN, generated_at: WIN.end, seats: [
    { id: 1, state: "idle", segments: [{ run: "r", station: "review", start: WIN.start, end: "2026-12-10T11:00:00+08:00" }] },
    { id: 2, state: "idle", segments: [] },
  ] });
  const html = renderTimeline(vm);
  assert.match(html, /<p class="say muted">Idle 1 h \(since 11:00\)<\/p>/);
  assert.match(html, /<p class="say muted">Idle · no work in the last 2 h<\/p>/);
  assert.doesNotMatch(html, /Idle · Idle|no work in this window/);
  const hour = buildConsole({ window: { start: "2026-12-10T11:00:00+08:00", end: "2026-12-10T12:00:00+08:00" }, seats: [{ id: 1, state: "idle" }] });
  assert.match(renderTimeline(hour), /<p class="say muted">Idle · no work in the last hour<\/p>/);
});

test("叫法：时间线的行叫“N 号 Claude Code”，不叫席位也不叫产线 N；产线指 Line", () => {
  for (const data of [live, read("./fixtures/factory.json")]) {
    const all = Object.values(renderConsole(buildConsole(data))).join("");
    assert.match(all, /Seat 1 · Claude Code/);
    assert.match(all, /<h2>Timeline<\/h2>/);
    assert.match(all, /<span class="stat-label">Busy<\/span>/);
    assert.doesNotMatch(all, /Line timeline|Lines? busy/i);
  }
  // 界面自己的字没有中文：数据里没有中文时，整页一个中文字都没有
  const en = Object.values(renderConsole(buildConsole({
    window: WIN, generated_at: WIN.end, version: { current: 9, today: 2 }, run_stats: { total: 30 }, paused: ["picking"], agencies: ["sia", "console"],
    capacity: [{ harness: "claude-code", percent: 40, window_days: 7, resets_at: "2026-12-12T22:00+08:00" }, { harness: "codex", tokens_today: 10, tokens_limit: 100 }],
    seats: [
      { id: 1, harness: "claude-code", machine: "m1", agency: "sia", state: "busy", current: { item: 3, title: "T", station: "implement", last_line: "ll" },
        segments: [{ run: "a-0001", item: 3, title: "T", agency: "sia", station: "implement", start: WIN.start, end: WIN.end, live: true }] },
      { id: 2, harness: "codex", machine: "m2", agency: "console", state: "idle", segments: [{ run: "a-0002", item: 4, title: "U", station: "review", start: WIN.start, end: "2026-12-10T11:00:00+08:00" }] },
    ],
    decisions: [{ at: WIN.start, kind: "approved", subject: "s", reason: "r", waited_seconds: 12 }, { at: WIN.end, kind: "thinking", subject: "t" }],
    feed: [{ at: WIN.start, seat: 1, kind: "end", text: "done" }],
    releases: [{ version: 9, at: WIN.start, seat: 1, summary: "x" }],
    deliverables: [{ at: WIN.start, agency: "sia", kind: "version", number: 9, summary: "x", run: "a-0001", seat: 1 }, { at: WIN.start, agency: "console", kind: "pr", number: 2, summary: "y", run: "a-0002", seat: 2 }],
  }))).join("");
  assert.doesNotMatch(en, CJK);
  const all = Object.values(renderConsole(buildConsole(live))).join("");
  assert.match(all, /Seat 7 · Codex/);
  const shell = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  assert.match(shell, /aria-label="Timeline"/);
  assert.match(shell, /aria-label="Line"/);
  assert.doesNotMatch(shell, /Line timeline|Pipeline/);
  // 数据里的字原样显示（只转义）：“席位 3 做完”不改写
  const bare = renderTimeline(buildConsole({ window: WIN, seats: [{ id: 3 }], feed: [{ at: WIN.start, seat: 3, kind: "end", text: "席位 3 做完" }] }));
  assert.match(bare, /Seat 3/);
  const feed = renderFeed(buildConsole({ window: WIN, seats: [{ id: 3, harness: "codex" }], feed: [{ at: WIN.start, seat: 3, kind: "end", text: "席位 3 做完 <b>" }] }).feed);
  assert.match(feed, /Seat 3 · Codex · <\/span>席位 3 做完 &lt;b&gt;/);
  assert.doesNotMatch(feed, /3 号/);
  // 决策理由等原文不改字
  assert.match(renderConsole(buildConsole({ window: WIN, seats: [{ id: 1 }], decisions: [{ at: WIN.start, kind: "approved", subject: "席位 1", reason: "席位原因" }] })).decisions, /席位原因/);
});

test("esc 只转义；标签的 data-value 保留原值，含“席位”的值也能点回去", () => {
  assert.equal(esc("席位<&>"), "席位&lt;&amp;&gt;");
  const vm = buildConsole({ window: WIN, seats: [{ id: 1, machine: "席位机", name: "席位 1" }, { id: 2, machine: "m2" }] });
  const html = renderFilters(vm);
  assert.match(html, /data-value="席位机"/);
  assert.doesNotMatch(html, /data-value="产线机"/);
  assert.match(renderLane(vm.seats[0]), /Seat 1/);
  assert.doesNotMatch(renderLane(vm.seats[0]), /产线 \d/);
});

test("窄屏“现在”线：道名行里有一段 now-top 和下面的 now 接上", () => {
  const vm = buildConsole({ window: WIN, generated_at: "2026-12-10T11:30:00+08:00", seats: [{ id: 1 }] });
  const lane = renderLane(vm.seats[0]);
  assert.match(lane, /<div class="who"[^>]*><i class="now-top" style="left:75%"/);
  assert.match(lane, /<i class="now" style="left:75%"/);
  assert.doesNotMatch(renderLane(buildConsole({ window: WIN, generated_at: "2026-12-11T11:30:00+08:00", seats: [{ id: 1 }] }).seats[0]), /now-top/);
});

test("a finished Run's blocks stand back, except while the same Run is still at work on that Seat", () => {
  const seg = (run, station, from, to, live = false) => ({ run, station, start: `2026-12-10T${from}:00+08:00`, end: `2026-12-10T${to}:00+08:00`, live });
  const html = renderTimeline(buildConsole({ window: WIN, generated_at: WIN.end, seats: [
    { id: 1, state: "busy", segments: [seg("a-1", "implement", "10:00", "10:30"), seg("a-2", "implement", "10:40", "11:30"), seg("a-2", "review", "11:30", "12:00", true)] },
    { id: 2, segments: [seg("a-3", "implement", "10:00", "11:00")] },
  ] }));
  const past = [...html.matchAll(/<li class="seg ([^"]*)"[^>]*data-run="([^"]*)"/g)].map((m) => [m[2], / is-past/.test(m[1])]);
  assert.deepEqual(past, [["a-1", true], ["a-2", false], ["a-2", false], ["a-3", true]]);
  // Just resumed: the Seat's current Run has no open step yet, and is still the one at work
  const resumed = renderTimeline(buildConsole({ window: WIN, generated_at: WIN.end, seats: [{ id: 1, state: "busy", current: { run: "a-2", item: 2, title: "T" }, segments: [seg("a-1", "implement", "10:00", "10:30"), seg("a-2", "implement", "10:40", "11:30")] }] }));
  assert.deepEqual([...resumed.matchAll(/<li class="seg ([^"]*)"[^>]*data-run="([^"]*)"/g)].map((m) => [m[2], / is-past/.test(m[1])]), [["a-1", true], ["a-2", false]]);
});

test("an idle factory is calm: one line a Seat, and the sentence about it once, above them", () => {
  const seats = [1, 2, 3].map((id) => ({ id, harness: "claude-code", machine: "m1", agency: "sia", state: "idle", segments: [] }));
  const at = (list) => renderTimeline(buildConsole({ window: { start: "2026-12-10T11:00:00+08:00", end: WIN.end }, generated_at: WIN.end, seats: list }));
  const html = at(seats);
  assert.equal(html.match(/<p class="say/g).length, 1);
  assert.ok(html.indexOf("Idle · no work in the last hour") < html.indexOf('<ul class="lanes">'));
  assert.equal(html.match(/class="lane is-idle is-bare"/g).length, 3);
  assert.doesNotMatch(html, /class="legend"/, "nothing on the timeline to explain");
  assert.match(html, /<small>Claude Code · sia<\/small>/, "one machine for all: naming it on every line says nothing");
  assert.match(html, /title="[^"]* · m1 · sia"/, "it is still in the hover");
  assert.match(html, /The next Run shows up here by itself\./);
  const mixed = at([...seats, { id: 4, state: "busy", machine: "m2", segments: [{ run: "r", station: "check", start: "2026-12-10T11:30:00+08:00", end: WIN.end, live: true }] }]);
  assert.equal(mixed.match(/no work in the last hour/g).length, 3, "next to a busy Seat each idle one says it");
  assert.match(mixed, /<small>Claude Code · m1 · sia<\/small>/);
});

test("每条道：左边两行（名字+状态点、程序·机器·Agency 小字），模型只在悬停和当前活动那行", () => {
  const vm = buildConsole({ window: WIN, generated_at: WIN.end, seats: [{ id: 1, name: "产线 1", state: "busy", harness: "claude-code", machine: "m1", agency: "ag", models: { implementer: "opus-x", reviewer: "sonnet-y" },
    current: { item: 3, title: "T", station: "implement", last_line: "ll" }, segments: [] }] });
  const lane = renderLane(vm.seats[0]);
  const who = lane.match(/<div class="who"[^>]*>[\s\S]*?<\/div>/)[0];
  assert.match(who, /Claude Code · m1 · ag/);
  assert.equal([...who.matchAll(/<small/g)].length, 1, "小字只有一行");
  assert.doesNotMatch(who.replace(/ title="[^"]*"/, ""), /opus-x|sonnet-y/);
  assert.match(who, /title="[^"]*implementer: opus-x\nreviewer: sonnet-y"/);
  assert.match(lane.match(/<p class="say">[\s\S]*?<\/p>/)[0], /opus-x/);
});

test("色块：左端有状态小图形，不再有纹理；很窄的段不画小图形、改留顶边刻痕；进行中的段有扫光层的类；图例里每站只出现一次", () => {
  const vm = buildConsole({ window: WIN, generated_at: WIN.end, seats: [{ id: 1, state: "busy", segments: [
    { run: "r", station: "review", start: "2026-12-10T10:00:00+08:00", end: "2026-12-10T10:00:30+08:00" },
    { run: "r", station: "check", start: "2026-12-10T10:30:00+08:00", end: "2026-12-10T11:30:00+08:00" },
    { run: "r", station: "implement", start: "2026-12-10T11:30:00+08:00", end: "2026-12-10T12:00:00+08:00", live: true },
  ] }] });
  const html = renderTimeline(vm);
  const segs = [...html.matchAll(/<li class="seg [\s\S]*?<\/li>/g)].map((m) => m[0]);
  assert.equal(segs.length, 3);
  assert.doesNotMatch(segs[0], /seg-mark/);
  assert.match(segs[0], /seg-notch/, "很窄的段留刻痕，不只靠颜色");
  assert.doesNotMatch(segs[1], /seg-notch/);
  assert.match(segs[1], new RegExp(`seg-mark[\\s\\S]*seg-text">${STATION_LABELS.check}`));
  assert.match(segs[2], /is-live/);
  const legend = html.match(/<ul class="legend">[\s\S]*?<\/ul>/)[0];
  assert.deepEqual([...legend.matchAll(/<li><i class="swatch st-(\w+)"><i class="seg-mark"><\/i><\/i>([^<]+)<\/li>/g)].map((m) => [m[1], m[2]]), ["implement", "review", "check"].map((k) => [k, STATION_LABELS[k]]), "the Stations on the timeline, each once with its mark");
  assert.equal(legend.match(/<li/g).length, 3);
});

test("“现在”线：每条道一段、接成一条，轴上有“现在”两个字；不在窗口内就都不画", () => {
  const vm = buildConsole({ window: WIN, generated_at: "2026-12-10T11:30:00+08:00", seats: [{ id: 1 }, { id: 2 }] });
  const html = renderTimeline(vm);
  assert.equal([...html.matchAll(/<i class="now" style="left:75%"/g)].length, 2);
  assert.match(html, /<span class="now-label" style="left:75%">Now<\/span>/);
  const out = renderTimeline(buildConsole({ window: WIN, generated_at: "2026-12-11T11:30:00+08:00", seats: [{ id: 1 }] }));
  assert.doesNotMatch(out, /class="now"|now-label/);
});

test("“现在”标签：横排不折行、在刻度行里；贴右端时靠左放并让掉挤在一起的刻度；线画在色块下面", () => {
  const css = readFileSync(new URL("../src/styles/app.css", import.meta.url), "utf8");
  const rule = (sel) => css.match(new RegExp(`${sel.replace(/[.]/g, "\\.")}\\s*\\{([^}]*)\\}`))?.[1] ?? "";
  assert.match(rule(".ticks span"), /white-space:\s*nowrap/);
  assert.match(rule(".ticks .now-label-r"), /translateX\(-100%\)/);
  assert.match(rule(".now"), /z-index:\s*-1/);
  const html = renderTimeline(buildConsole({ window: WIN, generated_at: "2026-12-10T11:58:00+08:00", seats: [{ id: 1 }] }));
  const ticks = html.match(/<div class="ticks"[^>]*>(.*?)<\/div>/s)[1];
  assert.match(ticks, /<span class="now-label now-label-r"[^>]*>Now<\/span>/);
  assert.doesNotMatch(html.split('<ul class="lanes">')[1], /now-label/);
  assert.match(rule(".lane-body"), /isolation:\s*isolate/, "“现在”线的 z-index:-1 要靠 .lane-body 显式形成层叠上下文");
  const nowPct = Number(ticks.match(/now-label-r" style="left:([\d.]+)%/)[1]);
  // 按像素让位：窄屏多让、宽屏少让；任何宽度下都不叠字
  const vm = buildConsole({ window: WIN, generated_at: "2026-12-10T11:58:00+08:00", seats: [{ id: 1 }] });
  const kept = (m) => [...renderTimeline(vm, m).match(/<div class="ticks"[^>]*>(.*?)<\/div>/s)[1].matchAll(/<span style="left:([\d.]+)%">/g)].length;
  const labelsAt171 = (m) => labelsOf(m);
  function labelsOf(m) { return [...renderTimeline(vm, m).match(/<div class="ticks"[^>]*>(.*?)<\/div>/s)[1].matchAll(/<span style="left:([\d.]+)%">/g)].map((x) => Number(x[1])); }
  for (const axisPx of [171, 254, 343, 1024, 1400]) {
    const m = { axisPx, fontPx: 11 };
    // 让位下界本身不能比实际占宽小，与刻度恰好落在哪里无关
    assert.ok(clashRange(nowPct, true, "11:30", m)[0] <= nowPct - ((2.6 * 11 + (5 * 0.6 * 11) / 2) / axisPx) * 100 + 1e-9, `${axisPx}px：左侧让位小于实际占宽`);
    const labels = [...renderTimeline(vm, m).match(/<div class="ticks"[^>]*>(.*?)<\/div>/s)[1].matchAll(/<span style="left:([\d.]+)%">/g)].map((x) => Number(x[1]));
    // 门槛按实际占宽算：“现在”左端离线约 2.6×字号（4.4px 右内边距 + 两字宽），再加刻度半宽（5 字符 × 0.6 × 字号 / 2）
    const half = (5 * 0.6 * 11) / 2;
    const leftPx = 2.6 * 11 + half; // ≈ 45px
    if (axisPx === 171) assert.ok(!labelsAt171(m).includes(75), "11:30 离线约 40px，必须被让掉");
    for (const p of labels) assert.ok(p <= nowPct - (leftPx / axisPx) * 100 || p >= nowPct + (half / axisPx) * 100, `${axisPx}px：刻度 ${p}% 与“现在” ${nowPct}% 叠字`);
  }
  assert.ok(kept({ axisPx: 1400, fontPx: 11 }) >= kept({ axisPx: 254, fontPx: 11 }), "宽屏不比窄屏多藏刻度");
  assert.ok(kept({ axisPx: 254, fontPx: 22 }) <= kept({ axisPx: 254, fontPx: 11 }), "字号变大要多让位");
  // 居中时两侧都让位
  const mid = buildConsole({ window: WIN, generated_at: "2026-12-10T11:00:00+08:00", seats: [{ id: 1 }] });
  const [lo, hi] = clashRange(mid.nowPct, false, "11:00", { axisPx: 300, fontPx: 11 });
  assert.ok(mid.nowPct - lo > 0 && hi - mid.nowPct > 0 && Math.abs(mid.nowPct - lo - (hi - mid.nowPct)) < 1e-9);
});

test("决策栏：种类徽标 + 对象 + 时间 + 理由；等了多久有就显示、没有就不显示；“在想”最前且样式不同", () => {
  const d = buildConsole({ window: WIN, generated_at: WIN.end, decisions: [
    { at: "2026-12-10T10:10:00+08:00", kind: "approved", subject: "甲", reason: "理由很长".repeat(30), waited_seconds: 12 },
    { at: "2026-12-10T10:20:00+08:00", kind: "rejected", subject: "乙", reason: "r" },
    { at: "2026-12-10T11:58:00+08:00", kind: "thinking", subject: "丙", waited_seconds: 125 },
    { at: "2026-12-10T10:30:00+08:00", kind: "answered", subject: "丁", waited_seconds: -3 },
  ] }).decisions;
  const html = renderDecisions(d);
  assert.ok(html.indexOf("丙") < html.indexOf("甲"));
  assert.match(html, /decision dk-thinking/);
  assert.match(html, /for 2 min/);
  assert.match(html, /waited 12 s/);
  assert.match(html, /waited 2 min/);
  assert.equal([...html.matchAll(/class="d-waited/g)].length, 2, "只有甲和丙显示；乙缺失、丁是负数，都不显示");
  const li = html.match(/<li class="decision dk-approved"[\s\S]*?<\/li>/)[0];
  assert.match(li, /class="d-reason small muted" title="理由很长/);
  assert.match(li, /<p class="d-subject">甲<\/p>/);
  assert.doesNotMatch(html, /<(button|a)\b/);
});

test("发版标记出现在对应席位的道上", () => {
  const vm = buildConsole({ window: WIN, generated_at: WIN.end, seats: [{ id: 1 }, { id: 2 }], releases: [{ version: 9, at: "2026-12-10T11:00:00+08:00", seat: 2 }] });
  const html = renderTimeline(vm);
  const lane2 = html.slice(html.indexOf('data-seat="2"'));
  assert.match(lane2, /data-v="v9"/);
  assert.doesNotMatch(html.slice(html.indexOf('data-seat="1"'), html.indexOf('data-seat="2"')), /data-v=/);
});

test("空数据：每个区块都是空状态而不是报错", () => {
  const html = renderConsole(buildConsole({}));
  assert.match(html.timeline, /window/);
  assert.match(html.decisions, /No decisions yet\./);
  assert.match(html.feed, /No events yet\./);
  assert.match(html.deliverables, /No deliverables yet\./);
  assert.match(html.header, /Plan usage: none/);
  const seatsEmpty = renderTimeline(buildConsole({ window: WIN, seats: [] }));
  assert.match(seatsEmpty, /No Seats yet\./);
  const filteredOut = renderTimeline(buildConsole({ window: WIN, seats: [{ id: 1, harness: "a", machine: "m1" }, { id: 2, harness: "b", machine: "m2" }] }, { selection: { harness: ["a"], machine: ["m2"] } }));
  assert.match(filteredOut, /No Seat matches the selected filters\./);
});

test("顶栏：版本、今天、累计 Run、几个在忙、多个套餐、暂停", () => {
  const html = renderHeader(buildConsole(live));
  assert.match(html, /v203/);
  assert.match(html, /Today \+100/);
  assert.match(html, />295</);
  assert.match(html, /0<span class="of">\/8/);
  assert.match(html, /Claude Code plan usage/);
  assert.match(html, new RegExp(`Paused: <b>${PAUSED_LABELS.picking}</b>`));
  const two = renderHeader(buildConsole({ capacity: [{ harness: "claude-code", percent: 1 }, { harness: "codex", percent: 2 }] }));
  assert.equal([...two.matchAll(/class="stat quota"/g)].length, 2);
  assert.doesNotMatch(renderHeader(buildConsole({})), /Paused/);
});

test("事件流有内容", () => {
  const vm = buildConsole(live);
  assert.match(renderFeed(vm.feed), /ev/);
});

const DV = [
  { at: "2026-12-10T09:00:00+08:00", agency: "sia", kind: "version", number: 203, summary: "把 A 改成 B。", run: "a-0295", seat: 1, link: "" },
  { at: "2026-12-10T11:00:00+08:00", agency: "console", kind: "pr", number: 12, summary: "加最近交付", run: "a-0300", seat: 2, link: "https://github.com/x/y/pull/12" },
  { at: "2026-12-10T10:00:00+08:00", agency: "console", kind: "pr", number: 11, summary: "旧的 PR", run: "a-0299", seat: 2, link: "javascript:alert(1)" },
  { at: "2026-12-09T10:00:00+08:00", agency: "sia", kind: "version", number: 202, summary: "昨天的", run: "a-0290", seat: 1 },
];
const dvState = (selection = {}, extra = {}) =>
  buildConsole({ window: WIN, generated_at: WIN.end, agencies: ["sia", "console"], seats: [{ id: 1, agency: "sia" }, { id: 2, agency: "console" }], deliverables: DV, ...extra }, { selection });

test("最近交付：按时间倒序，写明时间、Agency、说明、Run、产线、链接", () => {
  const html = renderConsole(dvState()).deliverables;
  assert.match(html, /<h2>Recent deliverables<\/h2>/);
  const order = ["Merged PR #12", "Merged PR #11", "Installed v203", "Installed v202"].map((t) => html.indexOf(t));
  assert.ok(order.every((x) => x >= 0) && order.every((x, i) => i === 0 || order[i - 1] < x));
  assert.match(html, /Run a-0300 · Seat 2/);
  assert.match(html, /<span class="dv-sum">把 A 改成 B。<\/span>/, "数据里的说明原样显示");
  // 界面自己的字没有中文：说明不含中文时，这一块一个中文字都没有
  assert.doesNotMatch(renderConsole(dvState({}, { deliverables: DV.map((d) => ({ ...d, summary: "s" })) })).deliverables, CJK);
  assert.match(html, /<span class="tag">SIA<\/span>/);
  assert.match(html, /href="https:\/\/github.com\/x\/y\/pull\/12"/);
  assert.doesNotMatch(html, /javascript:/); // 非 http(s) 的链接不当链接
  assert.doesNotMatch(html, /<button|Recently installed/);
});

test("最近交付：随标签栏的 Agency 筛选联动", () => {
  const html = renderConsole(dvState({ agency: ["console"] })).deliverables;
  assert.match(html, /PR #12/);
  assert.doesNotMatch(html, /Installed v/);
  assert.match(html, /only console/);
  const sia = renderConsole(dvState({ agency: ["sia"] })).deliverables;
  assert.match(sia, /Installed v203/);
  assert.doesNotMatch(sia, /Merged PR/);
});

test("最近交付：这个 Agency 今天没有交付时给空状态", () => {
  const html = renderConsole(dvState({ agency: ["console"] }, { deliverables: [DV[0]] })).deliverables;
  assert.match(html, /console: no deliverables \(0 today/);
  assert.doesNotMatch(html, /<li class="dv"/);
});

test("最近交付：文本转义，缺栏目也不报错", () => {
  const html = renderConsole(dvState({}, { deliverables: [{ at: WIN.start, agency: evil, kind: "pr", number: 1, summary: evil, run: evil }, {}, "坏"] })).deliverables;
  assert.ok(!html.includes("<img"));
  assert.match(html, /&lt;img/);
  assert.match(renderConsole(dvState({}, { deliverables: "坏" })).deliverables, /No deliverables yet\./);
});

test("顶栏：今天各 Agency 交付了几个，不受筛选影响", () => {
  for (const sel of [{}, { agency: ["console"] }]) {
    const h = renderConsole(dvState(sel)).header;
    assert.match(h, /title="Deliverables per Agency today"/);
    assert.match(h, /SIA <span class="num">1<\/span> · console <span class="num">2<\/span>/);
  }
  assert.doesNotMatch(renderConsole(buildConsole({})).header, /today-by/);
  assert.match(renderConsole(dvState({}, { deliverables: [] })).header, /SIA <span class="num">0<\/span> · console <span class="num">0<\/span>/);
});

test("页面内容里没有表情符号（真实数据、样例数据、带选择的状态都查）", () => {
  const sample = read("./fixtures/factory.json");
  const states = [
    buildConsole(live),
    buildConsole(live, { selection: { harness: ["codex"] } }),
    buildConsole(sample),
    buildConsole({}),
  ];
  for (const vm of states) {
    const html = Object.values(renderConsole(vm)).join("");
    assert.doesNotMatch(html, /\p{Extended_Pictographic}/u);
  }
});

test("no data: every page says so, with the reason; the factory's own data has no such bar", () => {
  assert.match(renderSourceBanner({ kind: "none", reason: "HTTP 404" }), /No data to show[\s\S]*HTTP 404/);
  assert.equal(renderSourceBanner({ kind: "live", reason: "" }), "");
});

test("an old plan reading is not drawn as current usage", () => {
  const at = { generated_at: "2026-12-22T09:54:07+08:00", window: { start: "2026-12-22T08:54:07+08:00", end: "2026-12-22T09:54:07+08:00" }, seats: [{ id: 1, state: "idle", segments: [] }], run_stats: { total: 4 } };
  const html = renderHeader(buildConsole({ ...at, capacity: [{ harness: "claude-code", percent: 85, window_days: 7, resets_at: "2026-12-19T22:00+08:00" }] }));
  assert.match(html, /Claude Code plan usage: unknown since the reset on Dec 19 22:00/);
  assert.match(html, /last reading, before it: 85%/);
  assert.doesNotMatch(html, /role="progressbar"|resets Dec 19|<b class="num[^"]*">85%/);
  const tokens = renderHeader(buildConsole({ ...at, capacity: [{ harness: "opencode", tokens_today: 90, tokens_limit: 100, resets_at: "2026-12-19T22:00+08:00" }] }));
  assert.match(tokens, /last reading, before it: 90 \/ 100 tokens/);
});
