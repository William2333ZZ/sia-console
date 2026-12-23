import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  buildConsole, parseWindow, toPct, clipSegment, mergeSegments, buildTicks, nowPct, idleFor, formatDuration, formatMoment, formatDay, lastPart, dataNotices,
  deriveFilters, matchesSelection, toggleSelection, clearSelection, pruneSelection,
  buildDeliverables, safeLink, buildDecisions, buildFeed, buildCapacities, buildPaused, validateData, resolveSource, stationLabel, MIN_SEG_PCT,
  STATION_LABELS, LINE_LABELS,
} from "../src/model.js";

const read = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), "utf8"));
const live = read("../design/live-example.json");
const sample = read("./fixtures/factory.json");

const WIN = { start: "2026-12-10T10:00:00+08:00", end: "2026-12-10T12:00:00+08:00" };
const win = parseWindow(WIN);
const filterSeats = (seats, selection) => seats.filter((s) => matchesSelection(s, selection));
const seg = (start, end, extra = {}) => ({ run: "a-1", item: 5, title: "t", agency: "sia", category: "line", station: "implement", start, end, live: false, ...extra });

test("package.json：无依赖，写明 Node 版本", () => {
  const pkg = read("../package.json");
  for (const k of ["dependencies", "devDependencies", "peerDependencies", "optionalDependencies"]) assert.equal(pkg[k], undefined);
  assert.match(pkg.engines.node, /22/);
});

test("样例数据和设计参考数据都通过校验", () => {
  assert.deepEqual(validateData(sample), { ok: true, errors: [], warnings: [] });
  assert.equal(validateData(live).ok, true);
});

test("时间轴换算：窗口由数据定，不写死 60 分钟", () => {
  assert.equal(win.minutes, 120);
  assert.equal(toPct(win.start, win), 0);
  assert.equal(toPct(win.end, win), 100);
  assert.equal(toPct(Date.parse("2026-12-10T11:00:00+08:00"), win), 50);
  const w4 = parseWindow(live.window);
  assert.equal(w4.minutes, 240);
});

test("parseWindow：缺失、顺序反了、无效都返回 null", () => {
  assert.equal(parseWindow(undefined), null);
  assert.equal(parseWindow({ start: "x", end: "y" }), null);
  assert.equal(parseWindow({ start: WIN.end, end: WIN.start }), null);
  assert.equal(parseWindow([]), null);
});

test("clipSegment：窗口内、跨边界、窗口外、零长度、无效", () => {
  const c = clipSegment(seg("2026-12-10T10:30:00+08:00", "2026-12-10T11:00:00+08:00"), win);
  assert.deepEqual([c.left, c.width, c.clippedStart], [25, 25, false]);
  const l = clipSegment(seg("2026-12-10T09:00:00+08:00", "2026-12-10T10:30:00+08:00"), win);
  assert.deepEqual([l.left, l.width, l.clippedStart], [0, 25, true]);
  const r = clipSegment(seg("2026-12-10T11:30:00+08:00", "2026-12-10T13:00:00+08:00"), win);
  assert.deepEqual([r.left, r.width, r.clippedStart], [75, 25, false]);
  assert.equal(clipSegment(seg("2026-12-10T08:00:00+08:00", "2026-12-10T09:00:00+08:00"), win), null);
  assert.equal(clipSegment(seg("2026-12-10T12:30:00+08:00", "2026-12-10T13:00:00+08:00"), win), null);
  assert.equal(clipSegment(seg("2026-12-10T11:00:00+08:00", "2026-12-10T11:00:00+08:00"), win), null);
  assert.equal(clipSegment(seg("坏", "坏"), win), null);
  assert.equal(clipSegment(null, win), null);
  assert.equal(clipSegment(seg(WIN.start, WIN.end), null), null);
});

test("clipSegment：live 且没有 end 时画到 now；不是 live 又没有 end 的丢掉", () => {
  const now = Date.parse("2026-12-10T11:30:00+08:00");
  for (const end of [undefined, null, ""]) {
    const c = clipSegment(seg("2026-12-10T11:00:00+08:00", end, { live: true }), win, now);
    assert.deepEqual([c.endMs, c.left, c.width], [now, 50, 25]);
    assert.equal(clipSegment(seg("2026-12-10T11:00:00+08:00", end, { live: false }), win, now), null);
  }
  assert.equal(clipSegment(seg("2026-12-10T11:00:00+08:00", null, { live: true }), win), null);
  assert.equal(clipSegment(seg("2026-12-10T11:00:00+08:00", "坏", { live: true }), win, now), null);
});

test("进行中且没有 end 的段：在忙的产线最后一段贴着“现在”线", () => {
  const raw = { id: 1, state: "busy", segments: [seg("2026-12-10T11:00:00+08:00", null, { live: true }), seg("2026-12-10T10:10:00+08:00", null, { live: false })] };
  const vm = buildConsole({ window: WIN, generated_at: "2026-12-10T11:30:00+08:00", seats: [raw] });
  const s = vm.seats[0];
  assert.equal(s.segments.length, 1);
  assert.equal(s.segments[0].left + s.segments[0].width, vm.nowPct);
  assert.equal(vm.nowPct, 75);
  assert.deepEqual(validateData({ window: WIN, seats: [raw] }).warnings, ["seats[0].segments[1] has no end and is not live, dropped"]);
  assert.equal(validateData({ window: WIN, seats: [raw] }).ok, true);
});

test("分诊站：有名字，不是“未知”", () => {
  assert.equal(stationLabel("triage"), STATION_LABELS.triage);
  assert.equal(STATION_LABELS.triage, "Triage");
  const vm = buildConsole({ window: WIN, seats: [{ id: 1, segments: [seg("2026-12-10T10:10:00+08:00", "2026-12-10T10:40:00+08:00", { station: "triage" }), seg("2026-12-10T10:40:00+08:00", "2026-12-10T10:50:00+08:00", { station: "zzz" })] }] });
  assert.deepEqual(vm.seats[0].segments.map((x) => [x.stationLabel, x.known]), [[STATION_LABELS.triage, true], ["zzz", false]]);
});

test("很短的段：有最小宽度，不盖住相邻的段，也不越过“现在”线", () => {
  const w60 = parseWindow({ start: "2026-12-10T10:00:00+08:00", end: "2026-12-10T11:00:00+08:00" });
  assert.ok(w60);
  const mk = (id, segs, generated_at) => buildConsole({ window: { start: "2026-12-10T10:00:00+08:00", end: "2026-12-10T11:00:00+08:00" }, generated_at, seats: [{ id, segments: segs }] });
  // 30 秒 = 0.83%，不短于最小宽度 → 原样；10 秒 = 0.28% → 撑到最小宽度
  const a = mk(1, [seg("2026-12-10T10:10:00+08:00", "2026-12-10T10:10:10+08:00")], "2026-12-10T11:00:00+08:00").seats[0].segments[0];
  assert.equal(a.width, MIN_SEG_PCT);
  assert.equal(a.timeText, "10:10–10:10 (under 1 min)");
  // 紧挨着下一段：不能盖住它
  const b = mk(1, [seg("2026-12-10T10:10:00+08:00", "2026-12-10T10:10:10+08:00", { station: "implement" }), seg("2026-12-10T10:10:10+08:00", "2026-12-10T10:20:00+08:00", { station: "review" })], "2026-12-10T11:00:00+08:00").seats[0].segments;
  assert.ok(b[0].left + b[0].width <= b[1].left + 1e-9);
  assert.ok(b[0].width >= MIN_SEG_PCT - 1e-9);
  // 贴着“现在”线的短段：右端不超过现在线，也不盖住前一段
  const c = mk(1, [seg("2026-12-10T10:20:00+08:00", "2026-12-10T10:29:50+08:00"), seg("2026-12-10T10:29:50+08:00", "2026-12-10T10:30:00+08:00", { station: "check" })], "2026-12-10T10:30:00+08:00");
  const [before, short] = c.seats[0].segments;
  assert.ok(short.left + short.width <= c.nowPct + 1e-9);
  assert.ok(before.left + before.width <= short.left + 1e-9);
  assert.equal(short.width, MIN_SEG_PCT);
});

test("样例数据里有三种情形：进行中没有 end、分诊、30 秒的短段", () => {
  assert.equal(validateData(sample).ok, true);
  const raw = sample.seats.flatMap((s) => s.segments);
  assert.ok(raw.some((g) => g.live === true && (g.end === null || g.end === undefined)));
  assert.ok(raw.some((g) => g.station === "triage"));
  assert.ok(raw.some((g) => Date.parse(g.end) - Date.parse(g.start) === 30000));
  const vm = buildConsole(sample);
  const busy = vm.seats.find((s) => s.busy);
  const last = busy.segments[busy.segments.length - 1];
  assert.equal(last.live, true);
  assert.equal(last.left + last.width, vm.nowPct);
  assert.ok(vm.seats.flatMap((s) => s.segments).some((g) => g.station === "triage" && g.known));
});

test("mergeSegments：同 Run 同 Station 首尾相接的合并，不同的不合并", () => {
  const mk = (run, station, s, e, live = false) => ({ run, station, item: 1, startMs: s, endMs: e, live, raw: 1 });
  const out = mergeSegments([mk("a", "implement", 0, 1000), mk("a", "implement", 1500, 3000, true), mk("a", "review", 3000, 4000), mk("b", "review", 4000, 5000), mk("b", "review", 9000, 10000)]);
  assert.equal(out.length, 4);
  assert.deepEqual([out[0].startMs, out[0].endMs, out[0].live, out[0].raw], [0, 3000, true, 2]);
  assert.deepEqual(mergeSegments([]), []);
});

test("buildConsole：窗口之外的段被丢掉，窗口里的段与数据对得上", () => {
  const vm = buildConsole({
    window: WIN, generated_at: WIN.end,
    seats: [{ id: 1, state: "idle", segments: [seg("2026-12-10T08:00:00+08:00", "2026-12-10T09:00:00+08:00"), seg("2026-12-10T10:00:00+08:00", "2026-12-10T10:30:00+08:00", { station: "review" })] }],
  });
  assert.equal(vm.seats[0].segments.length, 1);
  assert.equal(vm.seats[0].segments[0].width, 25);
  assert.equal(vm.seats[0].segments[0].stationLabel, STATION_LABELS.review);
});

test("刻度：按窗口长度选步长，落在整点/整刻，用数据里的时区", () => {
  const t = buildTicks(win);
  assert.deepEqual(t.map((x) => x.label), ["10:00", "10:30", "11:00", "11:30", "12:00"]);
  assert.deepEqual(t.map((x) => x.pct), [0, 25, 50, 75, 100]);
  const t4 = buildTicks(parseWindow(live.window));
  assert.ok(t4.length >= 3 && t4.length <= 9);
  assert.equal(t4[0].label.slice(3), "00");
  assert.deepEqual(buildTicks(null), []);
});

test("“现在”线：在窗口内给位置，窗口外不画", () => {
  assert.equal(nowPct(Date.parse("2026-12-10T11:00:00+08:00"), win), 50);
  assert.equal(nowPct(Date.parse("2026-12-10T13:00:00+08:00"), win), null);
  assert.equal(nowPct(null, win), null);
});

test("空闲时长：从最后一段的结束算（用原始数据，不受裁剪）", () => {
  const now = Date.parse("2026-12-10T12:00:00+08:00");
  const r = idleFor([seg("2026-12-10T09:00:00+08:00", "2026-12-10T10:00:00+08:00"), seg("2026-12-10T09:00:00+08:00", "2026-12-10T11:15:00+08:00")], now);
  assert.equal(r.text, "45 min");
  assert.equal(idleFor([], now), null);
  assert.equal(idleFor(undefined, now), null);
  assert.equal(idleFor([seg("x", "y")], now), null);
  assert.equal(formatDuration(-1), null);
  assert.equal(formatDuration(30 * 1000), "under 1 min");
  assert.equal(formatDuration(3 * 3600 * 1000 + 20 * 60000), "3 h 20 min");
});

test("空闲席位的“现在在做什么”：空闲多久；没有任何段则不给时长", () => {
  const vm = buildConsole({
    window: WIN, generated_at: WIN.end,
    seats: [{ id: 1, state: "idle", segments: [seg("2026-12-10T10:00:00+08:00", "2026-12-10T11:30:00+08:00")] }, { id: 2, state: "idle", segments: [] }],
  });
  assert.equal(vm.seats[0].idle.text, "30 min");
  assert.equal(vm.seats[1].idle, null);
  assert.deepEqual(vm.seats.map((s) => s.idleLine), ["Idle 30 min (since 11:30)", "Idle · no work in the last 2 h"]);
});

test("在忙席位：current 的单号、标题、Station、模型、last_line；没写模型时按 Station 取角色模型", () => {
  const vm = buildConsole({
    window: WIN, generated_at: WIN.end,
    seats: [
      { id: 1, state: "busy", models: { implementer: "m-i", reviewer: "m-r" }, current: { item: 7, title: "活", station: "review", last_line: "跑测试" }, segments: [] },
      { id: 2, state: "busy", current: { item: 8, title: "x", station: "implement", model: "mm" }, segments: [] },
      { id: 3, state: "busy", current: null, segments: [] },
    ],
  });
  const [a, b, c] = vm.seats;
  assert.deepEqual([a.current.item, a.current.title, a.current.stationLabel, a.current.model, a.current.lastLine], [7, "活", STATION_LABELS.review, "m-r", "跑测试"]);
  assert.equal(b.current.model, "mm");
  assert.equal(c.current, null);
  assert.equal(vm.seatBusy, 3);
});

test("席位按 id 从小到大排，空闲的也在，不因忙闲调换", () => {
  const vm = buildConsole({ window: WIN, seats: [{ id: 10, state: "busy" }, { id: 2, state: "idle" }, { id: 1, state: "busy" }, { id: 3, state: "idle" }] });
  assert.deepEqual(vm.seats.map((s) => s.id), [1, 2, 3, 10]);
  const l = buildConsole(live);
  assert.deepEqual(l.seats.map((s) => s.id), [1, 2, 3, 4, 5, 6, 7, 8]);
});

test("产线标签组：line 为空或 default 是默认产线，android-to-harmony 是安卓转鸿蒙，picking 单列写“选活”", () => {
  const mk = (id, extra) => ({ id, segments: [{ run: "r", station: "implement", start: "2026-12-10T10:00:00+08:00", end: "2026-12-10T10:10:00+08:00", ...extra }] });
  const f = deriveFilters([
    mk(1, { category: "line" }),
    mk(2, { category: "line", line: "default" }),
    mk(3, { category: "line", line: "android-to-harmony" }),
    mk(4, { category: "picking" }),
    mk(5, { category: "line", line: "new-one" }),
  ]);
  const g = f.find((x) => x.key === "category");
  assert.equal(g.label, "Line");
  assert.deepEqual(g.options.map((o) => [o.value, o.label, o.count]), [
    ["android-to-harmony", LINE_LABELS["android-to-harmony"], 1], ["default", LINE_LABELS.default, 2], ["new-one", "new-one", 1], ["picking", STATION_LABELS.pick, 1],
  ]);
  assert.deepEqual([LINE_LABELS.default, LINE_LABELS["android-to-harmony"], LINE_LABELS.picking], ["Default Line", "Android to HarmonyOS", STATION_LABELS.pick]);
});

test("时间线的行叫“N 号 <Harness>”", () => {
  const vm = buildConsole(live);
  assert.deepEqual(vm.seats.map((s) => s.name), ["Seat 1 · Claude Code", "Seat 2 · Claude Code", "Seat 3 · Claude Code", "Seat 4 · Claude Code", "Seat 5 · Claude Code", "Seat 6 · Claude Code", "Seat 7 · Codex", "Seat 8 · Codex"]);
});

test("标签：从数据里现算，不写死 harness / 机器的名字", () => {
  const f = deriveFilters(live.seats);
  const keys = f.map((g) => g.key);
  assert.deepEqual(keys, ["harness", "model", "machine", "agency", "category"]);
  const h = f.find((g) => g.key === "harness");
  assert.deepEqual(h.options.map((o) => [o.value, o.count]), [["claude-code", 6], ["codex", 2]]);
  assert.equal(f.find((g) => g.key === "machine").options.length, 1);
});

test("标签：数据里出现 opencode 和另一台机器，自己多出标签并能筛选", () => {
  const seats = structuredClone(live.seats);
  seats[3].harness = "opencode";
  seats[3].machine = "mac-mini-2";
  const f = deriveFilters(seats);
  assert.ok(f.find((g) => g.key === "harness").options.some((o) => o.value === "opencode" && o.label === "OpenCode"));
  assert.ok(f.find((g) => g.key === "machine").options.some((o) => o.value === "mac-mini-2"));
  assert.deepEqual(filterSeats(seats, { harness: ["opencode"] }).map((s) => s.id), [4]);
  assert.deepEqual(filterSeats(seats, { machine: ["mac-mini-2"] }).map((s) => s.id), [4]);
});

test("筛选：选 codex 只剩席位 7、8；同组或、不同组且、空选择=全部", () => {
  assert.deepEqual(filterSeats(live.seats, { harness: ["codex"] }).map((s) => s.id), [7, 8]);
  assert.deepEqual(filterSeats(live.seats, { harness: ["codex", "claude-code"] }).length, 8);
  assert.deepEqual(filterSeats(live.seats, { harness: ["codex"], machine: ["nowhere"] }), []);
  assert.deepEqual(filterSeats(live.seats, { harness: ["claude-code"], model: ["gpt-6.2-astra"] }), []);
  assert.equal(filterSeats(live.seats, {}).length, 8);
  assert.equal(filterSeats(live.seats, { harness: [] }).length, 8);
  assert.equal(matchesSelection(undefined, {}), true);
  const vm = buildConsole(live, { selection: { harness: ["codex"] } });
  assert.deepEqual(vm.seats.map((s) => s.id), [7, 8]);
  assert.equal(vm.seatTotal, 8, "how many there are does not change with a filter");
  assert.equal(vm.seatTotal, 8);
});

test("选择：切换、清除、数据变了以后去掉已不存在的选项", () => {
  let s = toggleSelection({}, "harness", "codex");
  s = toggleSelection(s, "harness", "claude-code");
  assert.deepEqual(s, { harness: ["codex", "claude-code"] });
  s = toggleSelection(s, "harness", "codex");
  s = toggleSelection(s, "harness", "claude-code");
  assert.deepEqual(s, {});
  assert.deepEqual(clearSelection(), {});
  const f = deriveFilters(live.seats);
  assert.deepEqual(pruneSelection({ harness: ["codex", "gone"], machine: ["gone"] }, f), { harness: ["codex"] });
  assert.equal(matchesSelection({ id: 1 }, null), true);
});

test("决策：在想排最前，其余按时间新的在上；未知种类原样显示", () => {
  const d = buildDecisions([
    { at: "2026-12-10T10:00:00+08:00", kind: "approved", subject: "A", by: "x" },
    { at: "2026-12-10T09:00:00+08:00", kind: "thinking", subject: "B" },
    { at: "2026-12-10T11:00:00+08:00", kind: "<怪>", subject: "C" },
    { at: "2026-12-10T08:00:00+08:00", kind: "thinking", subject: "D" },
  ], Date.parse("2026-12-10T12:00:00+08:00"));
  assert.deepEqual(d.items.map((i) => i.subject), ["B", "D", "C", "A"]);
  assert.equal(d.items[2].kindLabel, "<怪>");
  assert.equal(d.items[2].known, false);
  assert.equal(d.thinking, 2);
  assert.equal(buildDecisions(undefined).total, 0);
  assert.equal(buildDecisions([null, 3, "x"]).total, 0);
  const big = buildDecisions(live.decisions);
  assert.equal(big.items.length, 30);
  assert.equal(big.items.filter((i) => i.kind === "thinking").length, 6);
  assert.ok(big.items.some((i) => i.kind === "approved"));
});

test("事件流：新的在上，没有 seat 的也能显示", () => {
  const f = buildFeed([{ at: "2026-12-10T10:00:00+08:00", seat: 1, kind: "end", text: "a" }, { at: "2026-12-10T11:00:00+08:00", seat: null, kind: "zzz", text: "b" }]);
  assert.deepEqual(f.items.map((i) => i.text), ["b", "a"]);
  assert.equal(f.items[0].seat, null);
  assert.equal(f.items[0].kindLabel, "zzz");
  assert.equal(buildFeed(undefined).count, 0);
});

test("versions known only from releases are deliveries too, newest first, and at most 30 are listed", () => {
  const dv = buildDeliverables([], { releases: live.releases });
  assert.equal(dv.items[0].number, 203);
  assert.equal(dv.count, live.releases.length);
  const many = Array.from({ length: 40 }, (_, i) => ({ version: i, at: new Date(Date.parse(WIN.start) + i * 60000).toISOString() }));
  assert.deepEqual([buildDeliverables([], { releases: many }).items.length, buildDeliverables([], { releases: many }).count], [30, 40]);
  assert.equal(buildDeliverables([], { releases: "bad" }).count, 0);
});

test("最近交付：倒序、按 Agency 筛、今天计数按 generated_at 所在日", () => {
  const gen = "2026-12-10T12:00:00+08:00";
  const raw = [
    { at: "2026-12-09T23:59:00+08:00", agency: "sia", kind: "version", number: 1 },
    { at: "2026-12-10T00:01:00+08:00", agency: "sia", kind: "version", number: 2 },
    { at: "2026-12-10T08:00:00+08:00", agency: "console", kind: "pr", number: 3 },
    { at: "bad", agency: "x", kind: "zzz" },
  ];
  const all = buildDeliverables(raw, { nowIso: gen, now: toMsLocal(gen), agencies: ["sia", "console", "other"] });
  assert.deepEqual(all.items.slice(0, 3).map((i) => i.number), [3, 2, 1]);
  assert.deepEqual(all.today.map((t) => [t.label, t.count]), [["SIA", 1], ["console", 1], ["other", 0], ["x", 0]]);
  const only = buildDeliverables(raw, { selection: { agency: ["console"] }, nowIso: gen, now: toMsLocal(gen) });
  assert.equal(only.count, 1);
  assert.equal(only.today.find((t) => t.agency === "sia").count, 1); // 不受筛选影响
  assert.equal(buildDeliverables(undefined).count, 0);
  assert.equal(buildDeliverables("坏").count, 0);
  assert.equal(safeLink("javascript:alert(1)"), "");
});
const toMsLocal = (s) => Date.parse(s);

test("a change merged without GitHub is listed as merged, not as a pull request", () => {
  const dv = buildDeliverables([{ at: "2026-12-10T08:00:00+08:00", agency: "my-app", kind: "merge", number: null, summary: "Add a flag" }]);
  assert.equal(dv.items[0].text, "Merged");
});

test("Agency 选项也含窗口里没有产线、但有交付 / 在册的 Agency；选择不会被悄悄清掉", () => {
  const data = {
    seats: [{ id: 1, agency: "sia", segments: [] }],
    agencies: ["sia", "other"],
    deliverables: [{ at: "2026-12-10T08:00:00+08:00", agency: "console", kind: "pr", number: 3 }],
    generated_at: "2026-12-10T12:00:00+08:00",
  };
  const c = buildConsole(data, { selection: { agency: ["console"] } });
  const opts = c.filters.find((g) => g.key === "agency").options.map((o) => o.value);
  assert.deepEqual(opts, ["console", "other", "sia"]);
  assert.deepEqual(c.selection, { agency: ["console"] });
  assert.equal(c.deliverables.count, 1);
  assert.deepEqual(deriveFilters([], ["a"]).find((g) => g.key === "agency").options.map((o) => o.value), ["a"]);
  assert.deepEqual(deriveFilters([], [null, ""]), []);
});

test("套餐与暂停：按 harness 可有多个或没有；未知 harness 原样", () => {
  assert.equal(buildCapacities(undefined).length, 0);
  const c = buildCapacities([{ harness: "claude-code", percent: 55 }, { harness: "opencode", percent: 95 }, { percent: "x" }], Date.now());
  assert.deepEqual(c.map((x) => [x.harnessLabel, x.level]), [["Claude Code", "normal"], ["OpenCode", "critical"]]);
  assert.deepEqual(buildPaused(["picking", "别的", 3]).map((p) => p.label), [STATION_LABELS.pick, "别的"]);
  assert.deepEqual(buildPaused(undefined), []);
});

test("顶栏数字：版本、今天几版、累计 Run、几个在忙", () => {
  const vm = buildConsole(live);
  assert.equal(vm.version, 203);
  assert.equal(vm.runsTotal, 295);
  assert.equal(vm.seatTotal, 8);
  assert.equal(vm.seatBusy, 0);
  assert.deepEqual(vm.paused.map((p) => p.key), ["picking"]);
});

test("未知 Station 原样显示；缺栏目、空对象、乱输入不抛错", () => {
  assert.equal(stationLabel("review"), STATION_LABELS.review);
  assert.equal(stationLabel("teleport"), "teleport");
  for (const bad of [undefined, null, 5, "x", [], {}, { seats: "x", window: 3, decisions: {}, feed: 1, releases: null }]) {
    const vm = buildConsole(bad);
    assert.equal(vm.seats.length, 0);
    assert.equal(vm.window, null);
  }
  const vm = buildConsole({ window: WIN, seats: [{ id: 1, segments: [seg(WIN.start, "2026-12-10T10:30:00+08:00", { station: "teleport" })] }, null, 4] });
  assert.equal(vm.seats[0].segments[0].known, false);
  assert.equal(vm.seats[0].segments[0].stationLabel, "teleport");
});

test("校验：缺 window、seats 不是列表、席位缺 id 都报错", () => {
  assert.equal(validateData(null).ok, false);
  assert.equal(validateData({}).errors.length, 2);
  assert.equal(validateData({ window: WIN, seats: [{ name: "x" }] }).ok, false);
  assert.equal(validateData({ window: WIN, seats: [] }).ok, true);
});

test("the source: live data that is valid, else none, with the reason; nothing stands in for the factory's own data", () => {
  assert.deepEqual([resolveSource({ live }).source.kind, resolveSource({ live }).data], ["live", live]);
  const none = (what, ...why) => {
    const { data, source } = resolveSource({ live: null, ...what });
    assert.deepEqual([data, source.kind], [null, "none"]);
    for (const w of why) assert.match(source.reason, w);
    return source.reason;
  };
  none({ liveError: "HTTP 404" }, /cannot read data\/live\.json: HTTP 404$/);
  none({ live: { seats: 1 } }, /malformed/, /window/);
  none({ live: "坏" }, /malformed/);
  assert.doesNotMatch(none({ liveParseError: "Unexpected token" }, /not valid JSON/, /Unexpected token/), /cannot read/, "read, but not valid, is not the same as not read");
});

test("段标识：第一小段滑出窗口后，合并段的 segId 不变", () => {
  const raw = [
    seg("2026-12-10T09:50:00+08:00", "2026-12-10T10:10:00+08:00"),
    seg("2026-12-10T10:10:00+08:00", "2026-12-10T10:30:00+08:00"),
  ];
  const mk = (w) => ({ ...live, window: w, generated_at: "2026-12-10T12:00:00+08:00", seats: [{ ...live.seats[0], segments: raw }] });
  const ids = (w) => buildConsole(mk(w)).seats[0].segments.map((s) => s.segId);
  const before = ids({ start: "2026-12-10T09:40:00+08:00", end: "2026-12-10T11:40:00+08:00" });
  const after = ids({ start: "2026-12-10T10:15:00+08:00", end: "2026-12-10T12:15:00+08:00" });
  assert.equal(before.length, 1);
  assert.deepEqual(after, before);
  assert.match(before[0], new RegExp(`\\|${Date.parse("2026-12-10T09:50:00+08:00")}$`));
});

test("段标识：交错的段（同 Run 同 Station 之间夹着别的段）segId 不重复", () => {
  const raw = [
    seg("2026-12-10T10:00:00+08:00", "2026-12-10T10:10:00+08:00"),
    seg("2026-12-10T10:05:00+08:00", "2026-12-10T10:12:00+08:00", { run: "a-2" }),
    seg("2026-12-10T10:10:00+08:00", "2026-12-10T10:20:00+08:00"),
  ];
  const d = { ...live, window: { start: "2026-12-10T09:40:00+08:00", end: "2026-12-10T11:40:00+08:00" }, generated_at: "2026-12-10T12:00:00+08:00", seats: [{ ...live.seats[0], segments: raw }] };
  const ids = buildConsole(d).seats[0].segments.map((s) => s.segId);
  assert.equal(ids.length, 3);
  assert.equal(new Set(ids).size, 3);
  assert.match(ids[2], new RegExp(`\\|${Date.parse("2026-12-10T10:10:00+08:00")}$`));
});

test("段标识：窗口左端裁剪使排序改变的交错段，segId 也不重复", () => {
  const t = (hm) => `2026-12-10T${hm}:00+08:00`;
  const cases = [
    [seg(t("09:00"), t("09:45")), seg(t("09:20"), t("10:00")), seg(t("09:30"), t("09:50"), { run: "a-2" })],
    [seg(t("08:50"), t("09:50"), { run: "a-2" }), seg(t("09:00"), t("09:45")), seg(t("09:20"), t("10:00"))],
  ];
  for (const raw of cases) {
    const d = { ...live, window: { start: t("09:40"), end: t("11:40") }, generated_at: t("12:00"), seats: [{ ...live.seats[0], segments: raw }] };
    const ids = buildConsole(d).seats[0].segments.map((s) => s.segId);
    assert.equal(new Set(ids).size, ids.length);
  }
});

test("样例 runs：有带 result 和 link 的、failed 的、running 的", () => {
  for (const d of [sample, live]) {
    assert.ok(d.runs.some((r) => r.result && r.link));
    assert.ok(d.runs.some((r) => r.state === "failed" && r.result));
  }
  // running 的 Run 要与产线、live 段、current 一致，只在 fixtures/factory.json 里放（live-example 取自一刻全空闲的导出）。
  assert.ok(sample.runs.some((r) => r.state === "running"));
});

test("用 design/live-example.json：8 个席位，段数与数据一致（窗口内、去掉零长度）", () => {
  const vm = buildConsole(live);
  const w = parseWindow(live.window);
  for (const s of vm.seats) {
    const raw = live.seats.find((x) => x.id === s.id);
    const inWin = raw.segments.filter((g) => clipSegment(g, w));
    const covered = s.segments.reduce((n, g) => n + g.parts, 0);
    assert.equal(covered, inWin.length, `席位 ${s.id}`);
  }
});

test("known programs have proper names, a paused one too; an unknown one is shown as it is", () => {
  const vm = buildConsole({ window: WIN, seats: ["cursor", "mcode", "newcomer"].map((harness, id) => ({ id, harness, segments: [] })), paused: ["mcode", "picking", "newcomer"] });
  assert.deepEqual(vm.seats.map((s) => s.name), ["Seat 0 · Cursor", "Seat 1 · MiniMax Code", "Seat 2 · newcomer"]);
  assert.deepEqual(vm.paused.map((p) => p.label), ["MiniMax Code", "Pick", "newcomer"]);
});

test("a plan reading whose reset has passed is old: it has no level and is told apart from a current one", () => {
  const now = Date.parse("2026-12-22T09:54:07+08:00");
  const [passed, current, undated] = buildCapacities([
    { harness: "claude-code", percent: 95, window_days: 7, resets_at: "2026-12-19T22:00+08:00" },
    { harness: "claude-code", percent: 95, window_days: 7, resets_at: "2026-12-24T22:00+08:00" },
    { harness: "claude-code", percent: 95 },
  ], now);
  assert.deepEqual([passed.old, passed.level, passed.percent, passed.resetsAt], [true, "old", 95, "Dec 19 22:00"]);
  assert.deepEqual([current.old, current.level], [false, "critical"]);
  assert.equal(undated.old, false);
  const [tokens] = buildCapacities([{ harness: "opencode", tokens_today: 9, tokens_limit: 9, resets_at: "2026-12-19T22:00+08:00" }], now);
  assert.deepEqual([tokens.old, tokens.level], [true, "old"]);
});

test("the moment the data was written is read off its own text, whatever this computer's time zone is", () => {
  assert.deepEqual(formatMoment("2026-12-10T16:27:44+08:00"), { time: "16:27:44", zone: "+08:00" });
  assert.deepEqual(formatMoment("2026-12-10T16:27:44.123Z"), { time: "16:27:44", zone: "Z" });
  assert.deepEqual(formatMoment("2026-12-10T16:27"), { time: "16:27", zone: "" });
  for (const bad of [undefined, null, "", "yesterday", 5]) assert.equal(formatMoment(bad), null);
  assert.equal(formatDay("2026-12-03T23:59:00+08:00"), "3 December 2026");
  for (const bad of [undefined, "2026-13-01T00:00:00Z", "x"]) assert.equal(formatDay(bad), null);
});

test("the last part of the window ends where the window ends; a window that is not longer stays whole", () => {
  const part = lastPart(win, 30);
  assert.deepEqual([part.end, part.start, part.span, part.minutes], [win.end, win.end - 1800000, 1800000, 30]);
  for (const minutes of [null, undefined, 0, -5, 120, 600, "30"]) assert.equal(lastPart(win, minutes), win, String(minutes));
  assert.equal(lastPart(null, 30), null);
  const vm = buildConsole({ window: WIN, generated_at: "2026-12-10T11:45:00+08:00", seats: [{ id: 1, segments: [seg("2026-12-10T10:00:00+08:00", "2026-12-10T11:00:00+08:00"), seg("2026-12-10T11:15:00+08:00", "2026-12-10T11:45:00+08:00")] }] }, { range: 30 });
  assert.deepEqual([vm.view.minutes, vm.window.minutes, vm.nowPct], [30, 120, 50]);
  assert.deepEqual(vm.seats[0].segments.map((x) => [x.left, x.width, x.clippedStart]), [[0, 50, true]]);
});

test("a Run of another day says which day it started, where only times are shown", () => {
  const run = (id, started) => ({ id, started, ended: started, stations: [] });
  const vm = buildConsole({ generated_at: "2026-12-10T12:00:00+08:00", runs: [run("a-2", "2026-12-10T09:00:00+08:00"), run("a-1", "2026-12-09T09:00:00+08:00")] });
  assert.deepEqual(vm.runs.map((r) => r.startText), ["09:00", "Dec 9 09:00"]);
});

test("a problem with the plan readings is told where the plan readings are", () => {
  assert.deepEqual(dataNotices([], ["Cannot read plan.json"]).map((x) => x.pages), [["lines"]]);
});
