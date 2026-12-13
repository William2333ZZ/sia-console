// 纯函数：视图模型 -> HTML 字符串。所有文本都经过转义；数值一律先转成数字再写进样式。
import { PROPOSAL_KINDS, TITLE_MAX, streamingText } from "./chat.js";
import { KINDS, TEXT_MAX, ORDER_BODY_MAX, confirmText } from "./waiting.js";
import { formatClock } from "./model.js";

/** 纯转义。不改写内容：它也用在 data-* 这类当标识的属性值上。 */
export function esc(v) {
  return String(v ?? "")
    .replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

/** 显示用：把残留的旧叫法“席位 N” / “产线 N”（指时间线的行）写成“N 号”，其余“席位”写成“Agent”。只用在事件文本等显示点，不用在标识和原文上。 */
export const seatText = (v) => String(v ?? "").replace(/(?:席位|产线) ?(\d+)/g, "$1 号").replaceAll("席位", "Agent");
const n = (v) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
const empty = (text) => `<p class="empty">${esc(text)}</p>`;
const itemRef = (id) => (id === null || id === undefined ? "" : `<span class="ref mono">#${esc(id)}</span>`);
const verText = (v) => (typeof v === "number" ? `v${v}` : v === null || v === undefined || v === "" ? "—" : String(v));
const STATION_CLASS = ["implement", "review", "check", "land", "pick", "wait", "triage"];
const stationClass = (s) => (s.paint ? s.paint.cls : s.known && STATION_CLASS.includes(s.station) ? `st-${s.station}` : "st-unknown");
/** 有 Line 包时，色块的底色和字色来自数据（model 里已校验成 #rrggbb）；没有就空串。 */
const paintStyle = (s) => (s.paint?.style ? `${s.paint.style};` : "");
const DECISION_CLASS = ["thinking", "approved", "rejected", "answered"];
const decisionClass = (d) => (DECISION_CLASS.includes(d.kind) ? `dk-${d.kind}` : "dk-unknown");

export function renderSourceBanner(src) {
  if (!src) return "";
  const warns = Array.isArray(src.warnings) ? src.warnings : [];
  const warnLine = warns.length ? `<span class="banner-warn">数据有 ${warns.length} 处问题：${warns.slice(0, 3).map(esc).join("；")}${warns.length > 3 ? "……（全部见控制台）" : ""}</span>` : "";
  if (src.kind === "live") return warns.length ? `<p class="banner" role="status"><strong>数据校验提示</strong>${warnLine}</p>` : "";
  if (src.kind === "none") return `<p class="banner" role="status"><strong>没有可显示的数据</strong><span>原因：${esc(src.reason || "未知")}</span></p>`;
  return `<p class="banner" role="status"><strong>样例数据</strong><span>不是实时数据。原因：${esc(src.reason || "未知")}</span>${warnLine}</p>`;
}

/** 数据有多旧：超过 30 秒写一行小字，超过 5 分钟是一条警告。靠文字和图标区分，不只靠颜色。 */
export function renderAge(age) {
  if (!age) return "";
  const asOf = age.asOf ? `（${esc(age.asOf)}）` : "";
  if (age.level === "stale")
    return `<p class="banner banner-stale" role="alert"><span class="banner-icon" aria-hidden="true">${ICONS.alert}</span><strong>数据旧了</strong><span>数据是 ${esc(age.text)}前的${asOf}，之后没有更新过。下面显示的不是现在的情况。</span></p>`;
  return `<p class="age" role="status"><span class="age-icon" aria-hidden="true">${ICONS.clock}</span>数据是 ${esc(age.text)}前的</p>`;
}

export function renderHeader(vm) {
  const stat = (value, label, extra = "") =>
    `<div class="stat"><span class="stat-value"><b class="num">${value}</b>${extra}</span><span class="stat-label">${esc(label)}</span></div>`;
  const ver = vm.version === null || vm.version === undefined ? "—" : esc(verText(vm.version));
  const by = todayByAgency(vm.deliverables);
  const today = (vm.versionToday === null ? "" : `<em class="up num">今天 +${esc(vm.versionToday)}</em>`) + (by ? `<small class="today-by" title="今天各 Agency 交付的数量">${by}</small>` : "");
  const caps = vm.capacities.length
    ? vm.capacities
        .map(
          (c) =>
            c.tokens
              ? `<div class="quota"><div class="stat"><b class="num level-${esc(c.level)}">${esc(c.tokens.usedText)} / ${esc(c.tokens.limitText)}</b><span class="stat-label">${esc(c.harnessLabel)} 今天用了多少词元 / 上限${c.resetsAt ? ` · ${esc(c.resetsAt)} 重置` : ""}</span></div></div>`
              : `<div class="quota"><div class="stat"><b class="num level-${esc(c.level)}">${n(c.percent)}%</b><span class="stat-label">${esc(c.harnessLabel)} 套餐用量${c.windowDays ? ` · ${n(c.windowDays)} 天` : ""}${c.resetsAt ? ` · ${esc(c.resetsAt)} 重置` : ""}</span></div><div class="meter" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${n(c.percent)}" aria-label="${esc(c.harnessLabel)} 套餐已用"><i class="meter-fill level-${esc(c.level)}" style="width:${n(c.percent)}%"></i></div></div>`,
        )
        .join("")
    : `<div class="quota"><div class="stat"><b class="num muted">—</b><span class="stat-label">套餐用量：暂无</span></div></div>`;
  const paused = vm.paused.length
    ? `<div class="paused" role="status"><span class="paused-icon" aria-hidden="true">${ICONS.pause}</span><span>已暂停：${vm.paused.map((p) => `<b>${esc(p.label)}</b>`).join("、")}</span></div>`
    : "";
  return `<div class="brand"><i class="beat" aria-hidden="true"></i><h1>SIA · Agency</h1></div>${stat(ver, "当前版本", today)}${stat(vm.runsTotal === null ? "—" : esc(vm.runsTotal), "累计 Run")}${stat(`${esc(vm.seatBusy)}<span class="of">/${esc(vm.seatTotal)}</span>`, "在忙")}<div class="spacer"></div><div class="topbar-right">${caps}${paused}</div>`;
}

const svg = (body) =>
  `<svg class="icon" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${body}</svg>`;
export const ICONS = {
  pause: svg('<path d="M9 5v14M15 5v14"/>'),
  clock: svg('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),
  alert: svg('<path d="M12 3 2 20h20L12 3z"/><path d="M12 10v4M12 17v.5"/>'),
};

export function renderFilters(vm) {
  if (!vm.filters.length) return `<div class="filters-empty muted small">没有可选的标签。</div>`;
  const groups = vm.filters
    .map((g) => {
      const sel = vm.selection[g.key] ?? [];
      const chips = g.options
        .map((o) => {
          const on = sel.includes(o.value);
          return `<button type="button" class="chip${on ? " is-on" : ""}" aria-pressed="${on}" data-group="${esc(g.key)}" data-value="${esc(o.value)}">${on ? "✓ " : ""}${esc(o.label)}<span class="chip-n num">${n(o.count)}</span></button>`;
        })
        .join("");
      return `<div class="fgroup" role="group" aria-label="${esc(g.label)}"><span class="fgroup-label">${esc(g.label)}</span>${chips}</div>`;
    })
    .join("");
  const clear = `<button type="button" class="chip clear" data-clear="1"${vm.selectedCount ? "" : " disabled"}>清除</button>`;
  const status = vm.selectedCount ? `<span class="muted small" role="status">显示 <span class="num">${vm.seats.length}</span> / <span class="num">${vm.seatTotal}</span> 行</span>` : "";
  return `${groups}<div class="fgroup fgroup-end">${clear}${status}</div>`;
}

function renderSegment(s, key = "", selectedRun = null) {
  const selected = selectedRun !== null && selectedRun !== "" && s.run === selectedRun;
  const mark = s.showMark ? `<i class="seg-mark" aria-hidden="true"></i>` : `<i class="seg-notch" aria-hidden="true"></i>`;
  const lbl = s.showText ? `<span class="seg-text">${esc(s.stationLabel)}${s.showLong && s.item !== null ? ` ${itemRef(s.item)}` : ""}</span>` : "";
  const tipLines = [
    `<b>${esc(s.stationLabel)}${s.item !== null ? ` · #${esc(s.item)}` : ""}</b>`,
    s.title ? `<span>${esc(s.title)}</span>` : "",
    `<span class="mono">${esc(s.timeText)}${s.clippedStart ? " · 起点在窗口之前" : ""}</span>`,
    `<span class="mono muted">Run ${esc(s.run || "—")}${s.lineLabel ? ` · ${esc(s.lineLabel)}` : ""}${s.agency ? ` · ${esc(s.agency)}` : ""}</span>`,
    s.live ? `<span>进行中</span>` : "",
  ].join("");
  const aria = `${s.stationLabel}${s.item !== null ? ` #${s.item}` : ""} ${s.title} ${s.timeText}${s.live ? " 进行中" : ""}`;
  return `<li class="seg ${stationClass(s)} run-${esc(s.runTone)}${s.thin ? " seg-thin" : ""}${s.live ? " is-live" : ""}${s.clippedStart ? " clip-l" : ""}${s.clippedEnd ? " clip-r" : ""}${selected ? " is-selected" : ""}" style="${paintStyle(s)}left:${n(s.left)}%;width:${n(s.width)}%;--at:${n(s.left)}" tabindex="0" aria-label="${esc(aria)}${selected ? "（已选中，详情在右侧栏）" : ""}"${selected ? ' aria-current="true"' : ""} data-run="${esc(s.run)}" data-seg="${esc(key)}">${mark}${lbl}<span class="seg-tip" role="tooltip">${tipLines}</span></li>`;
}

function renderSay(seat) {
  if (seat.busy) {
    const c = seat.current;
    if (!c) return `<p class="say"><b>在忙</b><span class="muted"> · 没有当前任务的细节</span></p>`;
    const bits = [
      c.item !== null ? `<b class="mono">#${esc(c.item)}</b>` : "",
      c.title ? `<b>${esc(c.title)}</b>` : "",
      c.stationLabel ? `<span class="tag">${esc(c.stationLabel)}</span>` : "",
      c.model ? `<span class="mono muted">${esc(c.model)}</span>` : "",
      c.lastLine ? `<span class="mono last-line">${esc(c.lastLine)}</span><span class="caret" aria-hidden="true"></span>` : "",
    ].filter(Boolean);
    return `<p class="say">${bits.join('<span class="sep" aria-hidden="true"> · </span>')}</p>`;
  }
  const text = seat.state === "idle" || !seat.state ? seat.idleLine : `${seat.stateLabel} · ${seat.idleLine}`;
  return `<p class="say muted">${esc(text)}</p>`;
}

export function renderLane(seat, selectedRun = null) {
  const segs = seat.segments.map((s, i) => renderSegment(s, `${seat.id}:${s.segId ?? i}`, selectedRun)).join("");
  const runs = seat.runSpans.map((r) => `<li class="run-span run-${esc(r.tone)}${selectedRun !== null && r.run === selectedRun ? " is-selected" : ""}" style="left:${n(r.left)}%;width:${n(r.width)}%" aria-hidden="true"></li>`).join("");
  const marks = seat.marks
    .map((m) => `<li class="ship${m.left > 80 ? " ship-r" : ""}" style="left:${n(m.left)}%" data-v="${esc(verText(m.version))}" title="${esc(verText(m.version))} · ${esc(m.at ?? "")} 换上" aria-hidden="true"></li>`)
    .join("");
  const now = seat.now === null ? "" : `<i class="now" style="left:${n(seat.now)}%" aria-hidden="true"></i>`;
  const metaParts = [seat.harnessLabel, seat.machine, seat.agency].filter(Boolean);
  const meta = metaParts.map(esc).join(" · ");
  const hover = [metaParts.join(" · "), ...seat.models.map((m) => `${m.role}: ${m.model}`)].filter(Boolean).join("\n");
  return `<li class="lane ${seat.busy ? "is-busy" : "is-idle"}" data-seat="${esc(seat.id)}"><div class="who"${hover ? ` title="${esc(hover)}"` : ""}>${now ? now.replace('class="now"', 'class="now-top"') : ""}<b><i class="dot" aria-hidden="true"></i>${esc(seat.name)}<span class="state-text">${esc(seat.stateLabel)}</span></b><small>${meta}</small></div><div class="lane-body"><ul class="track">${runs}${segs}${marks}</ul>${now}${renderSay(seat)}</div></li>`;
}

/** 没量到时间轴时按这个宽度估（偏窄，宁可多让位也不叠字）。 */
export const DEFAULT_AXIS_PX = 320;
export const DEFAULT_FONT_PX = 11;

/**
 * 刻度给“现在”让位，按像素算：measure = { axisPx: 刻度行宽度, fontPx: 刻度字号 }。
 * 估算：“现在”两个汉字加字距约 2.2 倍字号（靠右时再加右内边距约 0.4 倍），刻度是等宽字符，每个约 0.6 倍字号，另留 0.5 倍字号的空隙。
 */
export function clashRange(nowPct, nowRight, label, measure = {}) {
  const axis = measure.axisPx > 0 ? measure.axisPx : DEFAULT_AXIS_PX;
  const f = measure.fontPx > 0 ? measure.fontPx : DEFAULT_FONT_PX;
  const half = (String(label).length * 0.6 * f) / 2;
  const gap = 0.5 * f;
  const toPct = (px) => (px / axis) * 100;
  if (nowRight) return [nowPct - toPct(2.6 * f + half + gap), nowPct + toPct(half)];
  return [nowPct - toPct(1.1 * f + half + gap), nowPct + toPct(1.1 * f + half + gap)];
}

export function renderTimeline(vm, measure = {}) {
  const win = vm.window ? `${esc(vm.window.from)} – ${esc(vm.window.to)} · ${n(vm.window.minutes)} 分钟` : "时间窗口未知";
  const head = `<div class="card-head"><h2>时间线</h2><p class="muted small">${win} · 每行是一个 Agent 的位置，每个色块是一站</p></div>`;
  if (!vm.window) return `${head}${empty("数据里没有有效的 window，画不出时间轴。")}`;
  if (!vm.seatTotal) return `${head}${empty("还没有 Agent。")}`;
  const hasNow = vm.nowPct !== null && vm.nowPct !== undefined;
  const nowRight = hasNow && vm.nowPct > 90;
  const nowLabel = hasNow ? `<span class="now-label${nowRight ? " now-label-r" : ""}" style="left:${n(vm.nowPct)}%">现在</span>` : "";
  const clashes = (t) => {
    const [lo, hi] = clashRange(vm.nowPct, nowRight, t.label, measure);
    return t.pct > lo && t.pct < hi;
  };
  const ticks = vm.ticks.filter((t) => !hasNow || !clashes(t)).map((t) => `<span style="left:${n(t.pct)}%">${esc(t.label)}</span>`).join("") + nowLabel;
  const lanes = vm.seats.length ? `<ul class="lanes">${vm.seats.map((s) => renderLane(s, vm.selectedRun ?? null)).join("")}</ul>` : empty("没有符合所选标签的行。");
  const swatches = (items) => items.map(({ cls, style, label }) => `<li><i class="swatch ${esc(cls)}"${style ? ` style="${style}"` : ""}><i class="seg-mark"></i></i><i class="swatch swatch-notch ${esc(cls)}"${style ? ` style="${style}"` : ""} title="窄段刻痕：${esc(label)}"><i class="seg-notch"></i></i>${esc(label)}</li>`).join("");
  const legendItems = vm.line
    ? swatches(vm.line.stations.map((s) => ({ ...s.paint, label: s.label }))) +
      `<li class="legend-group"><span class="muted">Kernel 的杂务</span></li>` +
      swatches(vm.line.chores.map((c) => ({ ...c.paint, label: c.label })))
    : swatches(LEGEND.map(([k, label]) => ({ cls: `st-${k}`, style: "", label })));
  const legend = legendItems + `<li><i class="swatch-ship"></i>换上新版本</li><li><i class="swatch-now"></i>现在</li>`;
  return `${head}<div class="board"><div class="axis"><div class="ticks" aria-hidden="true">${ticks}</div></div>${lanes}<ul class="legend">${legend}</ul></div>`;
}

const LEGEND = [
  ["implement", "实现"],
  ["review", "审查"],
  ["check", "检查"],
  ["land", "交付"],
  ["pick", "选活"],
  ["wait", "等决定"],
  ["triage", "分诊"],
];

/** Run 详情（只读，没有任何操作元素；再点同一段或按 Esc 收起）。没选中时返回空串。 */
export function renderDetail(d) {
  if (!d) return "";
  const head = `<div class="card-head"><h2>${esc(d.ordinal)}</h2><p class="muted small">再点一次或按 Esc 收起</p></div>`;
  if (d.missing) return `${head}<p class="empty">没有这次 Run 的详情。</p>`;
  const ticket = [
    d.item !== null ? `<b class="mono">#${esc(d.item)}</b>` : "",
    d.title ? `<span>${esc(seatText(d.title))}</span>` : "",
    d.ref.url ? `<a href="${esc(d.ref.url)}" target="_blank" rel="noopener noreferrer">打开单</a>` : d.ref.text ? `<span class="mono muted">${esc(d.ref.text)}</span>` : "",
  ].filter(Boolean);
  const row = (k, v) => `<div class="kv"><dt>${esc(k)}</dt><dd>${v}</dd></div>`;
  const stateBadge = `<span class="run-state rs-${d.stateKnown ? esc(d.state) : "unknown"}">${esc(d.stateLabel)}</span>`;
  const time = [d.startText ? `${esc(d.startText)} 起` : "", d.endText ? `${esc(d.endText)} 止` : "", d.totalText ? `共 ${esc(d.totalText)}` : ""].filter(Boolean).join(" · ");
  const bar = d.stations.length
    ? `<div class="stbar" role="img" aria-label="各站用时占比">${d.stations.map((s) => `<i class="${s.paint ? esc(s.paint.cls) : `st-${s.known ? esc(s.station) : "unknown"}`}" style="${s.paint?.style ? `${s.paint.style};` : ""}width:${n(s.pct)}%"></i>`).join("")}</div>` +
      `<ol class="stlist">${d.stations
        .map((s) => `<li><i class="swatch ${s.paint ? esc(s.paint.cls) : `st-${s.known ? esc(s.station) : "unknown"}`}"${s.paint?.style ? ` style="${s.paint.style}"` : ""}><i class="seg-mark"></i></i><span>${esc(s.label || "未知")}</span><span class="num muted">${esc(s.startText ?? "")}</span><b class="num">${esc(s.durationText)}</b></li>`)
        .join("")}</ol>`
    : `<p class="muted small">没有各站记录。</p>`;
  const link = d.link ? (d.link.url ? `<a href="${esc(d.link.url)}" target="_blank" rel="noopener noreferrer">${esc(d.link.text)}</a>` : `<span class="mono">${esc(d.link.text)}</span>`) : `<span class="muted">还没有交付</span>`;
  return `${head}<dl class="kvs">${row("单", ticket.length ? ticket.join(" · ") : '<span class="muted">没有单（如选活）</span>')}${row("Agency", esc(d.agency || "—"))}${row("Agent", esc(d.seat || "—"))}${row("产线", esc(d.line || "—"))}${row("状态", `${stateBadge}${time ? ` <span class="muted small">${time}</span>` : ""}`)}${row("结果", d.result ? esc(seatText(d.result)) : '<span class="muted">还没有结果</span>')}${row("交付", link)}</dl><h3 class="sub">各站用时</h3>${bar}`;
}

export function renderDecisions(d) {
  const head = `<div class="card-head"><h2>决策</h2><p class="muted small">由决策 Agent 处理，你只看</p></div>`;
  if (!d.items.length) return `${head}${empty("还没有决策记录。")}`;
  const rows = d.items
    .map((i) => {
      const when = i.kind === "thinking" && i.ago ? `已 ${i.ago}` : i.at ? i.at : "时间未知";
      const waited = i.waited ? `<span class="d-waited num">${esc(i.waited)}</span>` : "";
      const reason = i.reason ? `<p class="d-reason small muted" title="${esc(i.reason)}">${esc(i.reason)}</p>` : "";
      const full = [i.subject, i.at, i.waited, i.reason, i.by].filter(Boolean).join("\n");
      return `<li class="decision ${decisionClass(i)}" tabindex="0" title="${esc(full)}"><span class="dk">${esc(i.kindLabel || "未知")}</span><div class="d-body"><p class="d-subject">${esc(i.subject)}</p><p class="d-meta small muted"><span class="num">${esc(when)}</span>${waited}</p>${reason}</div></li>`;
    })
    .join("");
  const more = d.total > d.items.length ? `<p class="small muted">另有 ${d.total - d.items.length} 条较早的记录未列出。</p>` : "";
  return `${head}<ul class="decision-list">${rows}</ul>${more}`;
}

export function renderFeed(f) {
  const head = `<div class="card-head"><h2>正在发生</h2><p class="muted small">新的在上</p></div>`;
  if (!f.count) return `${head}${empty("暂时没有事件。")}`;
  const rows = f.items
    .map((e) => `<li class="ev"><b class="num">${esc(e.at ?? "--:--")}</b><span class="ev-kind">${esc(e.kindLabel)}</span><span class="ev-text">${e.seat === null ? "" : `<span class="muted">${esc(e.seatLabel)} · </span>`}${esc(seatText(e.text))}</span></li>`)
    .join("");
  return `${head}<ul class="feed-list">${rows}</ul>`;
}

/** “今天 各 Agency 交付了几个”，如 “SIA 3 · console 9”。没有任何 Agency 时为空串。 */
export function todayByAgency(dv) {
  const list = dv?.today ?? [];
  return list.map((t) => `${esc(t.label)} <span class="num">${n(t.count)}</span>`).join(" · ");
}

export function renderDeliverables(dv) {
  const filt = dv.filter.length ? ` · 只看 ${dv.filter.map(esc).join("、")}（随上方标签）` : "";
  const head = `<div class="card-head"><h2>最近交付</h2><p class="muted small dv-filter"><span class="num">${n(dv.count)}</span> 条${filt}</p></div>`;
  if (!dv.count) {
    if (!dv.filter.length) return `${head}${empty("还没有交付记录。")}`;
    const todayN = dv.today.filter((t) => dv.filter.includes(t.label)).reduce((s, t) => s + n(t.count), 0);
    return `${head}${empty(`${dv.filter.join("、")} 今天没有交付（今天 ${todayN} 个，最近也没有）。`)}`;
  }
  const rows = dv.items
    .map((i) => {
      const meta = [i.run ? `Run ${esc(i.run)}` : "", i.seat !== null ? esc(i.seatLabel) : ""].filter(Boolean).join(" · ");
      const link = i.link ? `<a class="dv-link" href="${esc(i.link)}" target="_blank" rel="noopener noreferrer">链接</a>` : "";
      return `<li class="dv"><span class="dv-at mono">${esc(i.at ?? "时间未知")}</span><span class="tag">${esc(i.agencyLabel || "未知")}</span><b class="dv-what">${esc(i.text)}</b><span class="dv-sum">${esc(seatText(i.summary))}</span><span class="dv-meta mono">${meta}</span>${link}</li>`;
    })
    .join("");
  return `${head}<ol class="dv-list">${rows}</ol>`;
}

// 状态不只靠颜色：每种状态一个不同的图形（对勾 / 半圆 / 禁止 / 空圈）加文字。
const PIPE_ICONS = {
  done: svg('<circle cx="12" cy="12" r="9"/><path d="M8 12.5l3 3 5-6"/>'),
  doing: svg('<circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor"/>'),
  blocked: svg('<circle cx="12" cy="12" r="9"/><path d="M6 6l12 12"/>'),
  todo: svg('<circle cx="12" cy="12" r="9" stroke-dasharray="3 3"/>'),
  unknown: svg('<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.4-1 .9-1 1.7M12 17h.01"/>'),
  arrow: svg('<path d="M5 12h14M13 6l6 6-6 6"/>'),
  arrowDown: svg('<path d="M12 5v14M6 13l6 6 6-6"/>'),
};
const stageNum = (id) => (id === "" ? "" : `阶段 ${esc(id)}`);

function renderFlow(p) {
  if (!p.flow.length) return `<p class="empty">没有这条产线的站数据。</p>`;
  const nameOf = (id) => p.flow.find((x) => x.id === id)?.name ?? id;
  const steps = p.flow
    .map((f, i) => {
      const state = f.ready
        ? `<span class="flow-state">${PIPE_ICONS.done}<span>已开通</span></span>`
        : `<span class="flow-state">${PIPE_ICONS[f.status === "unknown" ? "unknown" : "blocked"]}<span>${esc(f.status === "unknown" ? f.statusLabel : "未开通")}</span></span>`;
      const needs = !f.ready && f.needsStage ? `<small class="flow-needs">等${stageNum(f.needsStage)}</small>` : "";
      const who = f.who ? `<small class="flow-who tag">${esc(f.who)}</small>` : "";
      const back = f.backTo ? `<small class="flow-back">不合格 → 退回 ${esc(nameOf(f.backTo))}</small>` : "";
      const arrow = i < p.flow.length - 1 ? `<i class="flow-arrow" aria-hidden="true"><span class="arr-h">${PIPE_ICONS.arrow}</span><span class="arr-v">${PIPE_ICONS.arrowDown}</span></i>` : "";
      return `<li class="flow-step ${f.ready ? "is-ready" : "is-not-ready"}" data-flow="${esc(f.id)}"><div class="flow-box"><span class="flow-n num">${i + 1}</span><b class="flow-name">${esc(f.name)}</b>${who}${state}${needs}${back}</div>${arrow}</li>`;
    })
    .join("");
  return `<ol class="pipe-flow">${steps}</ol>`;
}

function renderStages(p) {
  const s = p.summary;
  if (!s.total) return `<p class="empty">没有阶段数据。</p>`;
  const cur = s.current ? `当前在 <b>阶段 ${esc(s.current.id)} ${esc(s.current.name)}</b>（${esc(s.current.statusLabel)}）` : "全部阶段已完成";
  const sum = `<p class="pipe-summary small" role="status"><span class="num">${s.done}</span>/<span class="num">${s.total}</span> 已完成 · <span class="num">${s.blocked}</span> 个被卡住 · ${cur}</p>`;
  const rows = p.stages
    .map((st) => {
      const who = st.who.length ? st.who.map((w) => `<span class="tag who-${esc(w.key)}">${esc(w.label)}</span>`).join("") : `<span class="muted small">未指定</span>`;
      const blocked = st.status === "blocked" ? `<span class="stage-blocked small"><b>卡在：</b>${esc(st.blockedBy || "原因未写明")}</span>` : "";
      const detail = `<dl class="stage-detail small"><div class="kv"><dt>完成判据</dt><dd>${st.doneWhen ? esc(st.doneWhen) : '<span class="muted">未写明</span>'}</dd></div><div class="kv"><dt>证据</dt><dd>${st.evidence ? esc(st.evidence) : '<span class="muted">暂无</span>'}</dd></div></dl>`;
      return `<li class="stage-item"><details class="stage ps-${esc(st.status)}" data-stage="${esc(st.id)}"><summary><span class="stage-id num">${esc(st.id)}</span><b class="stage-name">${esc(st.name)}</b><span class="stage-state">${PIPE_ICONS[st.status]}<span>${esc(st.statusLabel)}</span></span><span class="stage-who">${who}</span>${blocked}</summary>${detail}</details></li>`;
    })
    .join("");
  return `${sum}<ol class="pipe-stages">${rows}</ol>`;
}

function renderNeeds(p) {
  if (!p.needs.length) return `<p class="empty">没有需要负责人提供的事项。</p>`;
  const rows = p.needs
    .map((o) => {
      const mark = o.done ? `<span class="need-state">${PIPE_ICONS.done}<span>已提供</span></span>` : `<span class="need-state">${PIPE_ICONS.todo}<span>未提供</span></span>`;
      const why = o.why ? `<span class="need-why small">${o.done ? "" : "为什么非他不可："}${esc(o.why)}</span>` : "";
      const stage = o.stage ? `<span class="need-stage small">${o.done ? "对应" : "卡住"}${stageNum(o.stage)}</span>` : "";
      return `<li class="need ${o.done ? "is-done" : "is-open"}">${mark}<b class="need-item">${esc(o.item)}</b>${why}${stage}</li>`;
    })
    .join("");
  return `<ul class="needs">${rows}</ul>`;
}

/** 搭建进度 + 等负责人提供：在搭这条产线，不是产线本身，默认收起成一行汇总。 */
function renderBuild(p) {
  const s = p.summary;
  const sum = `搭建进度 <span class="num">${s.done}</span>/<span class="num">${s.total}</span> 已完成 · 等负责人提供 <span class="num">${p.needsOpen}</span> 项未给`;
  return `<details class="pipe-build"><summary>${sum}<span class="muted small"> · 点开看全部</span></summary><h4 class="sub">搭建进度</h4>${renderStages(p)}<h4 class="sub">等负责人提供（<span class="num">${p.needsOpen}</span> 项未给）</h4>${renderNeeds(p)}</details>`;
}

export function renderPipeline(p) {
  if (p.error !== null && p.error !== undefined) return `<article class="pipe" data-pipeline="${esc(p.name)}"><div class="pipe-head"><h3>${esc(p.agencyLabel)} · ${esc(p.lineLabel)}</h3></div><p class="empty pipe-error" role="status">读不到产线数据。<span class="muted small">${esc(p.error)}</span></p></article>`;
  const upd = p.updated ? `<span class="muted small">更新于 <span class="num">${esc(p.updated)}</span></span>` : "";
  return `<article class="pipe" data-pipeline="${esc(p.name)}"><div class="pipe-head"><h3>${esc(p.agencyLabel)} · ${esc(p.lineLabel)}</h3>${upd}</div><h4 class="sub">这条产线的站</h4>${renderFlow(p)}${renderBuild(p)}</article>`;
}

/** “产线”：有 Line 包时一行画出各站。正在跑的亮着（高亮边框 + “在跑”字样）；blocked 的发灰、虚线框，写 why。 */
export function renderLineBoard(line) {
  if (!line) return "";
  const head = `<div class="card-head"><h2>产线</h2><p class="muted small">${esc(line.lineLabel)}${line.name ? ` · ${esc(line.name)}` : ""}</p></div>`;
  const items = line.stations
    .map((s) => {
      const state = s.blocked ? "is-blocked" : s.running ? "is-running" : "is-idle";
      const text = s.blocked ? "卡住" : s.running ? "在跑" : "空着";
      const why = s.blocked && s.why ? `<span class="line-why">${esc(s.why)}</span>` : "";
      const swatch = s.blocked ? "" : `<i class="swatch ${esc(s.paint.cls)}"${s.paint.style ? ` style="${s.paint.style}"` : ""}><i class="seg-mark"></i></i>`;
      return `<li class="line-st ${state}" data-station="${esc(s.id)}"${s.running && !s.blocked ? ' aria-current="true"' : ""}>${swatch}<span class="line-name">${esc(s.label)}</span><span class="line-state">${text}</span>${why}</li>`;
    })
    .join('<li class="line-arrow" aria-hidden="true">→</li>');
  return `${head}<ol class="line-row">${items}</ol>`;
}

/** “产线”区块：没有 pipelines 时返回空串（页面隐藏）。 */
export function renderPipelines(vm) {
  if (!vm) return "";
  const head = `<div class="card-head"><h2>产线</h2><p class="muted small">${vm.filter.length ? `只看 ${vm.filter.map(esc).join("、")}（随上方标签）` : "每个 Agency 一块"}</p></div>`;
  if (!vm.items.length) return `${head}${empty(`${vm.filter.join("、")} 没有产线数据。`)}`;
  return `${head}${vm.items.map(renderPipeline).join("")}`;
}

/** 整页：返回各区块的 HTML，main.js 负责放进对应容器。 */
export function renderConsole(vm, measure = {}) {
  return {
    banner: renderAge(vm.age) + renderSourceBanner(vm.source),
    header: renderHeader(vm),
    filters: renderFilters(vm),
    timeline: renderTimeline(vm, measure),
    detail: renderDetail(vm.detail),
    pipelines: vm.line ? renderLineBoard(vm.line) : renderPipelines(vm.pipelines),
    decisions: renderDecisions(vm.decisions),
    feed: renderFeed(vm.feed),
    deliverables: renderDeliverables(vm.deliverables),
  };
}

// ---------- Waiting on you（这一块的界面文字是英文） ----------

const GITHUB_ISSUE = /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/issues\/\d+$/;
const issueLink = (url, text) => (GITHUB_ISSUE.test(url ?? "") ? `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(text)}</a>` : esc(text));
// A leading newline right after <textarea> is dropped by the HTML parser, so one is always written first.
const draftBox = (key, value, label, rows, off, max = TEXT_MAX) => `<textarea data-w-draft="${esc(key)}" rows="${rows}" maxlength="${max}" aria-label="${esc(label)}"${off}>\n${esc(value ?? "")}</textarea>`;
const wButton = (action, label, { n = "", primary = false, off = "", of = "" } = {}) =>
  `<button type="button" class="btn${primary ? " btn-primary" : ""}" data-w="${esc(action)}"${n === "" ? "" : ` data-n="${esc(n)}"`}${of ? ` data-of="${esc(of)}"` : ""}${off}>${esc(label)}</button>`;

function renderWaitingItem(it, st, off) {
  const kind = Object.hasOwn(KINDS, it.kind) ? it.kind : "other";
  const key = `reply:${it.n}`;
  const meta = `<p class="w-meta"><span class="w-kind wk-${kind}">${KINDS[kind]}</span><b class="mono">#${esc(it.n)}</b><span class="muted">${it.run ? `asked by Run ${esc(it.run)}` : "Run not stated"}</span></p>`;
  const body = `${it.title ? `<p class="w-title">${esc(it.title)}</p>` : ""}<div class="w-text">${esc(it.text)}</div>`;
  // The controls follow what the Kernel printed as the item's last line, not the console's guess at its kind.
  let controls = `<p class="w-hint">The inbox does not say which command this item takes, so there is nothing to click here. See what <code>sia inbox</code> printed below and use the terminal.</p>`;
  if (it.act === "answer") controls = `${draftBox(key, st.drafts[key], `Your answer to #${it.n}`, 2, off)}<div class="w-actions">${wButton("answer", "Send answer", { n: it.n, primary: true, off })}</div>`;
  if (it.act === "verdict")
    controls = `${draftBox(key, st.drafts[key], `Note for #${it.n}: optional to accept, required to reject`, 2, off)}<p class="w-hint">A note is optional to accept and required to reject.</p><div class="w-actions">${wButton("accept", "Accept", { n: it.n, primary: true, off })}${wButton("reject", "Reject", { n: it.n, off })}</div>`;
  return `<li class="w-item" data-item="${esc(it.n)}">${meta}${body}${controls}</li>`;
}

function renderConfirm(st, off) {
  const c = st.confirm;
  return `<div class="w-confirm" role="alert"><p>${esc(confirmText(c))}</p><div class="w-actions">${wButton("confirm", c.action === "stop" ? "Yes, stop" : `Yes, abandon Run ${c.n}`, { n: c.n ?? "", of: c.action, primary: true, off })}${wButton("cancel", "Cancel", { off })}</div></div>`;
}

function renderWaitingRuns(st, off) {
  const d = st.data;
  const stop = st.confirm?.action === "stop" ? renderConfirm(st, off) : `<div class="w-actions">${wButton("stop", "Stop", { off })}<span class="w-hint">Asks once before it runs <code>sia stop</code>.</span></div>`;
  const rows = d.runs
    .map((r) => {
      const what = [r.item !== null ? `#${r.item}` : "", r.title].filter(Boolean).join(" ");
      const act = st.confirm?.action === "abandon" && st.confirm.n === r.n ? renderConfirm(st, off) : `<div class="w-actions">${wButton("resume", "Resume", { n: r.n, primary: true, off })}${wButton("abandon", "Abandon", { n: r.n, off })}</div>`;
      return `<li class="w-item" data-run="${esc(r.n)}"><p class="w-meta"><b>Run <span class="mono">${esc(r.n)}</span></b><span class="w-kind">${r.why === "stopped" ? "Stopped" : "All answers in"}</span></p>${what ? `<div class="w-text">${esc(what)}</div>` : ""}${act}</li>`;
    })
    .join("");
  const none = d.runsError ? `<p class="w-error">The Runs could not be read: ${esc(d.runsError)}</p>` : `<p class="w-hint">No Run is stopped or waiting with all its answers.</p>`;
  const note = rows ? `<p class="w-hint">A Run whose answers are all in may already have resumed by itself; Resume then reports that there is nothing to do.</p>` : "";
  return `<h3 class="sub">Stop and resume</h3>${stop}${rows ? `<ul class="w-list">${rows}</ul>${note}` : none}`;
}

function renderOrderForm(st, off) {
  const repos = st.data.repos ?? [];
  if (!repos.length) return `<h3 class="sub">Place an Order</h3><p class="w-hint">No project is registered (<code>orderRepos</code> in the settings file is empty).</p>`;
  const chosen = st.drafts["order:repo"] ?? repos[0];
  const options = repos.map((r) => `<option value="${esc(r)}"${r === chosen ? " selected" : ""}>${esc(r)}</option>`).join("");
  const title = `<input type="text" data-w-draft="order:title" maxlength="${TITLE_MAX}" aria-label="Order title" placeholder="Title" value="${esc(st.drafts["order:title"] ?? "")}"${off}>`;
  return `<h3 class="sub">Place an Order</h3><div class="w-form"><select data-w-draft="order:repo" aria-label="Project"${off}>${options}</select>${title}${draftBox("order:body", st.drafts["order:body"], "Order body", 4, off, ORDER_BODY_MAX)}<p class="w-hint">Files the issue in the chosen project's repository with <code>gh</code>. It does not approve it: the Order still has to be approved before work starts.</p><div class="w-actions">${wButton("order", "File Order", { primary: true, off })}</div></div>`;
}

const SETUP_KEYS = { siaHome: "the SIA home directory", siaBin: "the sia program" };
const SETUP_EXAMPLES = { siaHome: `"siaHome": "/home/you/sia-home"`, siaBin: `"siaBin": "/home/you/sia-home/bin/sia"` };

/** The "Waiting on you" panel. Every piece of text from an item, a Run or an issue goes through esc(). */
export function renderWaiting(st) {
  const d = st.data;
  const open = d?.inbox?.items?.length ?? 0;
  const head = `<div class="card-head"><h2>Waiting on you</h2><p class="muted small">${d ? `<span class="num">${open}</span> open · ` : ""}${st.available === true ? wButton("refresh", "Refresh", { off: st.busy ? " disabled" : "" }) : ""}</p></div>`;
  if (st.available === false) return `${head}<p class="empty">This panel needs the local server: open the page with <code>npm start</code>.</p>`;
  if (!d) return `${head}<p class="empty">Loading…</p>`;
  const off = st.busy ? " disabled" : "";
  const result = st.result
    ? `<p class="w-result ${st.result.ok ? "is-ok" : "is-failed"}" role="status"><b>${st.result.ok ? "Done" : "Failed"}:</b> ${st.result.url ? issueLink(st.result.url, st.result.text) : esc(st.result.text)}</p>`
    : "";
  const notice = st.notice ? `<p class="w-error" role="alert">${esc(st.notice)}</p>` : "";
  const busy = st.busy ? `<p class="w-hint" role="status">Working…</p>` : "";
  const setup = d.missing.length
    ? `<p class="w-setup" role="status"><b>Not set up:</b> add ${d.missing.map((k) => `<code>${esc(k)}</code>`).join(" and ")} to <code>${esc(d.configFile)}</code>, then restart <code>npm start</code>. ${d.missing.map((k) => `<code>${esc(k)}</code> is the absolute path of ${SETUP_KEYS[k] ?? "that setting"}, for example <code>${esc(SETUP_EXAMPLES[k] ?? "")}</code>.`).join(" ")} Until then the inbox, Stop and Resume are not available.</p>`
    : "";
  let inbox = "";
  if (d.inbox?.error) inbox = `<p class="w-error"><b>The inbox could not be read:</b> ${esc(d.inbox.error)}</p>`;
  else if (d.inbox) {
    const raw = d.inbox.raw?.trim() ? `<details class="w-raw"><summary>What <code>sia inbox</code> printed</summary><pre>${esc(d.inbox.raw)}</pre></details>` : "";
    const decided = d.inbox.decided ? `<details class="w-raw"><summary>Already decided by the triage Agent (not waiting on you)</summary><pre>${esc(d.inbox.decided)}</pre></details>` : "";
    // Text the console does not recognise is shown in the open, never dropped: it may be something waiting.
    const unread = d.inbox.unread
      ? `<p class="w-error" role="alert"><b>Part of the inbox could not be read.</b> This is the text <code>sia inbox</code> printed that the console does not recognise; it has no controls, so use the terminal for it.</p><div class="w-raw"><pre>${esc(d.inbox.unread)}</pre></div>`
      : "";
    const none = unread ? "" : `<p class="empty">Nothing is waiting on you.</p>`;
    inbox = (open ? `<ul class="w-list">${d.inbox.items.map((it) => renderWaitingItem(it, st, off)).join("")}</ul>` : none) + unread + decided + raw;
  }
  const q = d.questions;
  const questions = !q
    ? ""
    : `<h3 class="sub">Open questions in ${esc(q.repo)}</h3>` +
      (q.error
        ? `<p class="w-error">Could not be read: ${esc(q.error)}</p>`
        : q.list.length
          ? `<ul class="w-list">${q.list.map((i) => `<li class="w-item"><p class="w-meta"><span class="w-kind">Question issue</span>${issueLink(i.url, `#${i.number}`)}</p><div class="w-text">${esc(i.title)}</div><p class="w-hint">Answered on GitHub: open the link.</p></li>`).join("")}</ul>`
          : `<p class="w-hint">No open question issues.</p>`);
  const runs = d.missing.length ? "" : renderWaitingRuns(st, off);
  return `${head}${result}${notice}${busy}${setup}${inbox}${questions}${runs}${renderOrderForm(st, off)}`;
}

// ---------- 和 leader 对话 ----------

function renderCard(p, busy) {
  const kind = Object.hasOwn(PROPOSAL_KINDS, p.kind) ? PROPOSAL_KINDS[p.kind] : null;
  const field = (name, value) => (value ? `<div><dt>${esc(name)}</dt><dd>${esc(value)}</dd></div>` : "");
  const fields = `<dl class="prop-fields">${field("发到", p.repo)}${field("标签", (p.labels ?? []).join("、"))}${field("标题", p.title)}</dl>${p.body ? `<div class="prop-body">${esc(p.body)}</div>` : ""}`;
  const head = `<p class="prop-kind">提议 · ${esc(kind ? kind.label : p.kind || "看不懂的卡片")}</p>`;
  if (p.status === "invalid") return `<article class="prop is-invalid">${head}${fields}<p class="prop-state">这张卡写得不对，不能提交：${esc(p.reason)}。可以让 leader 重写。</p></article>`;
  if (p.status === "discarded") return `<article class="prop is-discarded">${head}${fields}<p class="prop-state">已放弃，没有提交。</p></article>`;
  if (p.status === "filed") {
    const link = GITHUB_ISSUE.test(p.url ?? "") ? `<a href="${esc(p.url)}" target="_blank" rel="noopener noreferrer">#${esc(p.number)}</a>` : `#${esc(p.number)}`;
    return `<article class="prop is-filed">${head}${fields}<p class="prop-state">已提交：${link}</p></article>`;
  }
  const off = busy ? " disabled" : "";
  const note = `点“提交到 GitHub”才会在 ${esc(p.repo)} 开这个 issue，不点就不会提交。${kind?.target === "order" ? "提交后还要先经过批准才开工。" : ""}`;
  return `<article class="prop is-open">${head}${fields}<p class="prop-note">${note}</p>${p.error ? `<p class="prop-error">没提交成功：${esc(p.error)}</p>` : ""}${busy ? `<p class="prop-note">正在处理……</p>` : ""}<div class="prop-actions"><button type="button" class="btn btn-primary" data-file="${esc(p.id)}"${off}>提交到 GitHub</button><button type="button" class="btn" data-discard="${esc(p.id)}"${off}>不要</button></div></article>`;
}

function renderMessage(m, busyCards) {
  const who = m.role === "owner" ? "你" : "leader";
  const cls = `msg msg-${m.role === "owner" ? "owner" : "leader"}${m.error ? " has-error" : ""}`;
  const text = m.text ? `<p class="msg-text">${esc(m.text)}</p>` : "";
  const error = m.error ? `<p class="msg-error">${esc(m.error)}</p>` : "";
  const cards = (m.proposals ?? []).map((p) => renderCard(p, busyCards.has(p.id))).join("");
  return `<li class="${cls}"><p class="msg-meta"><b>${who}</b><time class="mono">${esc(formatClock(m.at) ?? "")}</time></p>${text}${error}${cards}</li>`;
}

/** 对话记录。available 为 false：页面不是由本地服务打开的，对话用不了。 */
export function renderChatLog({ available, messages, busyCards = new Set() }) {
  if (available === false) return `<li class="chat-empty">这里的对话要用 <code>npm start</code> 打开页面才能用（现在的页面不是由本地服务打开的）。</li>`;
  if (!messages.length) return `<li class="chat-empty">还没有对话。想让工厂做什么、改什么，直接说；leader 会先复述它的理解，要记下来的事会做成卡片，等你点了才提交。</li>`;
  return messages.map((m) => renderMessage(m, busyCards)).join("");
}

/** leader 正在回的那一条：字一段段出来；正在写的提议卡不显示原文。 */
export function renderChatPending(pending) {
  if (!pending) return "";
  const { text, drafting } = streamingText(pending.raw);
  const body = text ? `<p class="msg-text">${esc(text)}<i class="caret" aria-hidden="true"></i></p>` : `<p class="msg-text muted">正在看目标、issue 和工厂状态……<i class="caret" aria-hidden="true"></i></p>`;
  return `<div class="msg msg-leader is-pending"><p class="msg-meta"><b>leader</b><span>正在回</span></p>${body}${drafting ? `<p class="prop-note">正在写一张提议卡……</p>` : ""}</div>`;
}
