// 纯函数：把示例数据（形状见 README）变成页面要显示的内容。不碰 DOM。

export const PROGRAM_LABELS = { "claude-code": "Claude Code", codex: "Codex" };
export const KIND_LABELS = { approval: "请批准", question: "问题" };
export const RELEASE_LIMIT = 12;

const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const list = (v) => (Array.isArray(v) ? v : []);
const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : null);

function toMs(iso) {
  const t = Date.parse(iso);
  return Number.isNaN(t) ? null : t;
}

/** 毫秒 -> “3 小时 20 分”这类中文时长。负数或非数字返回 null。 */
export function formatDuration(ms) {
  if (num(ms) === null || ms < 0) return null;
  const min = Math.floor(ms / 60000);
  if (min < 1) return "不到 1 分钟";
  if (min < 60) return `${min} 分钟`;
  const h = Math.floor(min / 60);
  if (h < 24) return min % 60 ? `${h} 小时 ${min % 60} 分` : `${h} 小时`;
  const d = Math.floor(h / 24);
  return h % 24 ? `${d} 天 ${h % 24} 小时` : `${d} 天`;
}

/** 距 now 过去了多久；时间无效返回 null。 */
export function elapsedSince(iso, now) {
  const t = toMs(iso);
  const n = typeof now === "number" ? now : toMs(now);
  if (t === null || n === null) return null;
  return formatDuration(n - t);
}

/** 距 now 还有多久（重置倒计时）。 */
export function remainingUntil(iso, now) {
  const t = toMs(iso);
  const n = typeof now === "number" ? now : toMs(now);
  if (t === null || n === null) return null;
  return formatDuration(t - n);
}

/** 显示用时间：取 ISO 串里写明的本地时间，不依赖运行环境时区。 */
export function formatDateTime(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(String(iso ?? ""));
  return m ? `${Number(m[2])} 月 ${Number(m[3])} 日 ${m[4]}:${m[5]}` : null;
}

export function capacityLevel(percent) {
  if (percent >= 90) return { key: "critical", label: "紧张" };
  if (percent >= 70) return { key: "high", label: "偏高" };
  return { key: "normal", label: "正常" };
}

export function buildCapacity(raw, now) {
  if (!isObj(raw)) return null;
  const used = num(raw.used_percent);
  if (used === null) return null;
  const percent = Math.min(100, Math.max(0, Math.round(used)));
  return {
    percent,
    windowDays: num(raw.window_days) ?? 7,
    level: capacityLevel(percent),
    resetsAt: formatDateTime(raw.resets_at),
    resetsIn: remainingUntil(raw.resets_at, now),
  };
}

export function buildSeats(raw) {
  const seats = list(raw).filter(isObj);
  const items = seats.map((s) => {
    const busy = s.state === "busy";
    return {
      id: String(s.id ?? ""),
      name: String(s.name ?? s.id ?? "席位"),
      busy,
      stateLabel: busy ? "在忙" : "空闲",
      orderId: busy && isObj(s.order) ? num(s.order.id) : null,
      orderTitle: busy && isObj(s.order) ? String(s.order.title ?? "") : "",
      program: busy ? (PROGRAM_LABELS[s.program] ?? (s.program ? String(s.program) : "")) : "",
      station: busy && s.station ? String(s.station) : "",
    };
  });
  return { total: items.length, busy: items.filter((i) => i.busy).length, items };
}

export function buildPending(raw, now) {
  const items = list(raw)
    .filter(isObj)
    .map((p) => ({
      id: String(p.id ?? ""),
      kind: p.kind === "question" ? "question" : "approval",
      kindLabel: KIND_LABELS[p.kind] ?? KIND_LABELS.approval,
      title: String(p.title ?? ""),
      orderId: num(p.order),
      since: toMs(p.since),
      waited: elapsedSince(p.since, now),
    }))
    .sort((a, b) => (a.since ?? Infinity) - (b.since ?? Infinity));
  const oldest = items.find((i) => i.since !== null) ?? null;
  return { count: items.length, items, oldestWaited: oldest ? oldest.waited : null };
}

export function buildReleases(raw, limit = RELEASE_LIMIT) {
  const items = list(raw)
    .filter(isObj)
    .map((r) => ({
      version: String(r.version ?? ""),
      summary: String(r.summary ?? ""),
      orderId: num(r.order),
      at: formatDateTime(r.at),
      ts: toMs(r.at),
    }))
    .sort((a, b) => (b.ts ?? -Infinity) - (a.ts ?? -Infinity))
    .slice(0, limit);
  return { count: items.length, items };
}

export function buildOrders(raw) {
  const o = isObj(raw) ? raw : {};
  const p0 = num(o.p0) ?? 0;
  const p1 = num(o.p1) ?? 0;
  const p2 = num(o.p2) ?? 0;
  return { p0, p1, p2, total: p0 + p1 + p2, known: isObj(raw) };
}

/** 总入口：任何缺失的栏目都得到安全的空值，不抛错。 */
export function buildOverview(data) {
  const d = isObj(data) ? data : {};
  const now = toMs(d.generated_at) ?? Date.now();
  return {
    version: d.version ? String(d.version) : null,
    kernelVersion: d.kernel_version ? String(d.kernel_version) : null,
    asOf: formatDateTime(d.generated_at),
    capacity: buildCapacity(d.capacity, now),
    seats: buildSeats(d.seats),
    pending: buildPending(d.pending, now),
    releases: buildReleases(d.releases),
    orders: buildOrders(d.open_orders),
  };
}
