// 纯函数：视图模型 -> HTML 字符串。所有文本都经过转义。

export function esc(v) {
  return String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

const svg = (body) =>
  `<svg class="icon" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${body}</svg>`;

export const ICONS = {
  approval: svg('<path d="M20 6 9 17l-5-5"/>'),
  question: svg('<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.4-1 .9-1 1.7"/><path d="M12 17h.01"/>'),
  busy: svg('<circle cx="12" cy="12" r="6" fill="currentColor"/>'),
  idle: svg('<circle cx="12" cy="12" r="6"/>'),
  clock: svg('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),
  inbox: svg('<path d="M4 13l2-8h12l2 8v6H4z"/><path d="M4 13h5l1 2h4l1-2h5"/>'),
};

const empty = (text) => `<p class="empty">${esc(text)}</p>`;
const orderRef = (id) => (id === null || id === undefined ? "" : `<span class="tag mono">#${esc(id)}</span>`);

export function renderHeader(vm) {
  const ver = vm.version ? `<span class="pill mono">${esc(vm.version)}</span>` : `<span class="pill muted">版本未知</span>`;
  const kernel = vm.kernelVersion ? `<span class="pill mono">Kernel ${esc(vm.kernelVersion)}</span>` : `<span class="pill muted">Kernel 未知</span>`;
  const asOf = vm.asOf ? `<span class="muted small">数据截至 ${esc(vm.asOf)}</span>` : "";
  return `<div class="brand"><h1>SIA 总览</h1><p class="muted small">Agency 当前状态</p></div><div class="meta">${ver}${kernel}${asOf}</div>`;
}

export function renderPending(p) {
  if (!p.count) {
    return `<div class="hero-head">${ICONS.inbox}<h2>没有等你处理的事</h2></div>${empty("所有 Line 都在自己往前走。")}`;
  }
  const waited = p.oldestWaited ? `<p class="hero-sub">${ICONS.clock}<span>最早的一项已等 <strong class="num">${esc(p.oldestWaited)}</strong></span></p>` : "";
  const rows = p.items
    .map(
      (i) => `<li class="pending-item kind-${i.kind}"><span class="kind">${ICONS[i.kind]}<span>${esc(i.kindLabel)}</span></span><span class="pending-title">${esc(i.title)}</span><span class="pending-meta">${orderRef(i.orderId)}${i.waited ? `<span class="muted small">已等 ${esc(i.waited)}</span>` : ""}</span></li>`,
    )
    .join("");
  return `<div class="hero-head"><p class="hero-count num">${p.count}</p><h2>项等你处理</h2></div>${waited}<ul class="pending-list">${rows}</ul>`;
}

export function renderSeats(s) {
  const head = `<div class="card-head"><h2>席位</h2><p class="muted"><span class="num">${s.busy}</span> / <span class="num">${s.total}</span> 在忙</p></div>`;
  if (!s.total) return `${head}${empty("还没有席位。")}`;
  const rows = s.items
    .map((i) => {
      const state = `<span class="state ${i.busy ? "is-busy" : "is-idle"}">${i.busy ? ICONS.busy : ICONS.idle}<span>${esc(i.stateLabel)}</span></span>`;
      const work = i.busy
        ? `<span class="seat-work">${orderRef(i.orderId)} ${esc(i.orderTitle)}</span><span class="seat-detail">${i.program ? `<span class="tag">${esc(i.program)}</span>` : ""}${i.station ? `<span class="tag">Station：${esc(i.station)}</span>` : ""}</span>`
        : `<span class="seat-work muted">没有在做的 Order</span>`;
      return `<li class="seat"><span class="seat-name">${esc(i.name)}</span>${state}${work}</li>`;
    })
    .join("");
  return `${head}<ul class="seat-list">${rows}</ul>`;
}

export function renderCapacity(c) {
  const head = `<div class="card-head"><h2>Capacity</h2></div>`;
  if (!c) return `${head}${empty("暂无用量数据。")}`;
  const reset = c.resetsAt ? `${esc(c.resetsAt)} 重置${c.resetsIn ? `（还有 ${esc(c.resetsIn)}）` : ""}` : "重置时间未知";
  return `${head}<p class="big num">${c.percent}<span class="unit">%</span></p><p class="muted">${c.windowDays} 天窗口已用 · <span class="level level-${c.level.key}">${esc(c.level.label)}</span></p><div class="meter" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${c.percent}" aria-label="Capacity 已用"><div class="meter-fill level-${c.level.key}" style="width:${c.percent}%"></div></div><p class="small muted">${reset}</p>`;
}

export function renderOrders(o) {
  const head = `<div class="card-head"><h2>未关闭的工作项</h2></div>`;
  if (!o.known) return `${head}${empty("暂无工作项数据。")}`;
  const cell = (k, n) => `<li class="prio prio-${k}"><span class="prio-label mono">${k.toUpperCase()}</span><span class="prio-n num">${n}</span></li>`;
  return `${head}<ul class="prio-list">${cell("p0", o.p0)}${cell("p1", o.p1)}${cell("p2", o.p2)}</ul><p class="small muted">共 <span class="num">${o.total}</span> 项</p>`;
}

export function renderReleases(r) {
  const head = `<div class="card-head"><h2>最近换上的版本</h2><p class="muted small"><span class="num">${r.count}</span> 条</p></div>`;
  if (!r.count) return `${head}${empty("还没有换上过版本。")}`;
  const rows = r.items
    .map((i) => `<li class="release"><span class="mono release-ver">${esc(i.version)}</span><span class="release-sum">${esc(i.summary)}</span><span class="release-meta">${orderRef(i.orderId)}<span class="muted small num">${esc(i.at ?? "时间未知")}</span></span></li>`)
    .join("");
  return `${head}<ol class="release-list">${rows}</ol>`;
}

/** 整页：返回各区块的 HTML，main.js 负责放进对应容器。 */
export function renderOverview(vm) {
  return {
    header: renderHeader(vm),
    pending: renderPending(vm.pending),
    seats: renderSeats(vm.seats),
    capacity: renderCapacity(vm.capacity),
    orders: renderOrders(vm.orders),
    releases: renderReleases(vm.releases),
  };
}
