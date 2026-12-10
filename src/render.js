// 纯函数：视图模型 -> HTML 字符串。所有文本都经过转义；数值一律先转成数字再写进样式。

/** 纯转义。不改写内容：它也用在 data-* 这类当标识的属性值上。 */
export function esc(v) {
  return String(v ?? "")
    .replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

/** 显示用：把残留的旧叫法“席位”写成“产线”。只用在产线名字和事件文本这两处显示点，不用在标识和原文上。 */
export const seatText = (v) => String(v ?? "").replaceAll("席位", "产线");
const n = (v) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
const empty = (text) => `<p class="empty">${esc(text)}</p>`;
const itemRef = (id) => (id === null || id === undefined ? "" : `<span class="ref mono">#${esc(id)}</span>`);
const verText = (v) => (typeof v === "number" ? `v${v}` : v === null || v === undefined || v === "" ? "—" : String(v));
const STATION_CLASS = ["implement", "review", "check", "land", "pick", "wait", "triage"];
const stationClass = (s) => (s.known && STATION_CLASS.includes(s.station) ? `st-${s.station}` : "st-unknown");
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
            `<div class="quota"><div class="stat"><b class="num level-${esc(c.level)}">${n(c.percent)}%</b><span class="stat-label">${esc(c.harnessLabel)} 套餐用量${c.windowDays ? ` · ${n(c.windowDays)} 天` : ""}${c.resetsAt ? ` · ${esc(c.resetsAt)} 重置` : ""}</span></div><div class="meter" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${n(c.percent)}" aria-label="${esc(c.harnessLabel)} 套餐已用"><i class="meter-fill level-${esc(c.level)}" style="width:${n(c.percent)}%"></i></div></div>`,
        )
        .join("")
    : `<div class="quota"><div class="stat"><b class="num muted">—</b><span class="stat-label">套餐用量：暂无</span></div></div>`;
  const paused = vm.paused.length
    ? `<div class="paused" role="status"><span class="paused-icon" aria-hidden="true">${ICONS.pause}</span><span>已暂停：${vm.paused.map((p) => `<b>${esc(p.label)}</b>`).join("、")}</span></div>`
    : "";
  return `<div class="brand"><i class="beat" aria-hidden="true"></i><h1>SIA · Agency</h1></div>${stat(ver, "当前版本", today)}${stat(vm.runsTotal === null ? "—" : esc(vm.runsTotal), "累计 Run")}${stat(`${esc(vm.seatBusy)}<span class="of">/${esc(vm.seatTotal)}</span>`, "产线在忙")}<div class="spacer"></div><div class="topbar-right">${caps}${paused}</div>`;
}

const svg = (body) =>
  `<svg class="icon" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${body}</svg>`;
export const ICONS = {
  pause: svg('<path d="M9 5v14M15 5v14"/>'),
  clock: svg('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),
};

export function renderFilters(vm) {
  if (!vm.filters.length) return `<div class="filters-empty muted small">没有可选的产线标签。</div>`;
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
  const status = vm.selectedCount ? `<span class="muted small" role="status">显示 <span class="num">${vm.seats.length}</span> / <span class="num">${vm.seatTotal}</span> 条产线</span>` : "";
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
    `<span class="mono muted">Run ${esc(s.run || "—")}${s.category ? ` · ${esc(s.category)}` : ""}${s.agency ? ` · ${esc(s.agency)}` : ""}</span>`,
    s.live ? `<span>进行中</span>` : "",
  ].join("");
  const aria = `${s.stationLabel}${s.item !== null ? ` #${s.item}` : ""} ${s.title} ${s.timeText}${s.live ? " 进行中" : ""}`;
  return `<li class="seg ${stationClass(s)} run-${esc(s.runTone)}${s.thin ? " seg-thin" : ""}${s.live ? " is-live" : ""}${s.clippedStart ? " clip-l" : ""}${s.clippedEnd ? " clip-r" : ""}${selected ? " is-selected" : ""}" style="left:${n(s.left)}%;width:${n(s.width)}%;--at:${n(s.left)}" tabindex="0" aria-label="${esc(aria)}${selected ? "（已选中，详情在右侧栏）" : ""}"${selected ? ' aria-current="true"' : ""} data-run="${esc(s.run)}" data-seg="${esc(key)}">${mark}${lbl}<span class="seg-tip" role="tooltip">${tipLines}</span></li>`;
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
  return `<li class="lane ${seat.busy ? "is-busy" : "is-idle"}" data-seat="${esc(seat.id)}"><div class="who"${hover ? ` title="${esc(hover)}"` : ""}>${now ? now.replace('class="now"', 'class="now-top"') : ""}<b><i class="dot" aria-hidden="true"></i>${esc(seatText(seat.name))}<span class="state-text">${esc(seat.stateLabel)}</span></b><small>${meta}</small></div><div class="lane-body"><ul class="track">${runs}${segs}${marks}</ul>${now}${renderSay(seat)}</div></li>`;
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
  const head = `<div class="card-head"><h2>产线时间线</h2><p class="muted small">${win} · 每个色块是一站</p></div>`;
  if (!vm.window) return `${head}${empty("数据里没有有效的 window，画不出时间轴。")}`;
  if (!vm.seatTotal) return `${head}${empty("还没有产线。")}`;
  const hasNow = vm.nowPct !== null && vm.nowPct !== undefined;
  const nowRight = hasNow && vm.nowPct > 90;
  const nowLabel = hasNow ? `<span class="now-label${nowRight ? " now-label-r" : ""}" style="left:${n(vm.nowPct)}%">现在</span>` : "";
  const clashes = (t) => {
    const [lo, hi] = clashRange(vm.nowPct, nowRight, t.label, measure);
    return t.pct > lo && t.pct < hi;
  };
  const ticks = vm.ticks.filter((t) => !hasNow || !clashes(t)).map((t) => `<span style="left:${n(t.pct)}%">${esc(t.label)}</span>`).join("") + nowLabel;
  const lanes = vm.seats.length ? `<ul class="lanes">${vm.seats.map((s) => renderLane(s, vm.selectedRun ?? null)).join("")}</ul>` : empty("没有符合所选标签的产线。");
  const legend = LEGEND.map(([k, label]) => `<li><i class="swatch st-${k}"><i class="seg-mark"></i></i><i class="swatch swatch-notch st-${k}" title="窄段刻痕：${esc(label)}"><i class="seg-notch"></i></i>${esc(label)}</li>`).join("") + `<li><i class="swatch-ship"></i>换上新版本</li><li><i class="swatch-now"></i>现在</li>`;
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
    ? `<div class="stbar" role="img" aria-label="各站用时占比">${d.stations.map((s) => `<i class="st-${s.known ? esc(s.station) : "unknown"}" style="width:${n(s.pct)}%"></i>`).join("")}</div>` +
      `<ol class="stlist">${d.stations
        .map((s) => `<li><i class="swatch st-${s.known ? esc(s.station) : "unknown"}"><i class="seg-mark"></i></i><span>${esc(s.label || "未知")}</span><span class="num muted">${esc(s.startText ?? "")}</span><b class="num">${esc(s.durationText)}</b></li>`)
        .join("")}</ol>`
    : `<p class="muted small">没有各站记录。</p>`;
  const link = d.link ? (d.link.url ? `<a href="${esc(d.link.url)}" target="_blank" rel="noopener noreferrer">${esc(d.link.text)}</a>` : `<span class="mono">${esc(d.link.text)}</span>`) : `<span class="muted">还没有交付</span>`;
  return `${head}<dl class="kvs">${row("单", ticket.length ? ticket.join(" · ") : '<span class="muted">没有单（如选活）</span>')}${row("Agency", esc(d.agency || "—"))}${row("产线", esc(d.seat || "—"))}${row("状态", `${stateBadge}${time ? ` <span class="muted small">${time}</span>` : ""}`)}${row("结果", d.result ? esc(seatText(d.result)) : '<span class="muted">还没有结果</span>')}${row("交付", link)}</dl><h3 class="sub">各站用时</h3>${bar}`;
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
    .map((e) => `<li class="ev"><b class="num">${esc(e.at ?? "--:--")}</b><span class="ev-kind">${esc(e.kindLabel)}</span><span class="ev-text">${e.seat === null ? "" : `<span class="muted">产线 ${esc(e.seat)} · </span>`}${esc(seatText(e.text))}</span></li>`)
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
      const meta = [i.run ? `Run ${esc(i.run)}` : "", i.seat !== null ? `产线 ${esc(i.seat)}` : ""].filter(Boolean).join(" · ");
      const link = i.link ? `<a class="dv-link" href="${esc(i.link)}" target="_blank" rel="noopener noreferrer">链接</a>` : "";
      return `<li class="dv"><span class="dv-at mono">${esc(i.at ?? "时间未知")}</span><span class="tag">${esc(i.agencyLabel || "未知")}</span><b class="dv-what">${esc(i.text)}</b><span class="dv-sum">${esc(seatText(i.summary))}</span><span class="dv-meta mono">${meta}</span>${link}</li>`;
    })
    .join("");
  return `${head}<ol class="dv-list">${rows}</ol>`;
}

/** 整页：返回各区块的 HTML，main.js 负责放进对应容器。 */
export function renderConsole(vm, measure = {}) {
  return {
    banner: renderSourceBanner(vm.source),
    header: renderHeader(vm),
    filters: renderFilters(vm),
    timeline: renderTimeline(vm, measure),
    detail: renderDetail(vm.detail),
    decisions: renderDecisions(vm.decisions),
    feed: renderFeed(vm.feed),
    deliverables: renderDeliverables(vm.deliverables),
  };
}
