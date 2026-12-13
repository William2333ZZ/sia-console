// 纯函数：把导出的数据（形状见 README“数据形状”）变成页面要显示的内容。不碰 DOM。
// 约定：任何栏目缺失或格式不对都得到安全的空值，不抛错；未知的 Station / harness / 决策种类原样显示。

export const STATION_LABELS = { implement: "实现", review: "审查", check: "检查", land: "交付", pick: "选活", wait: "等决定", triage: "分诊" };
export const HARNESS_LABELS = { "claude-code": "Claude Code", codex: "Codex", opencode: "OpenCode" };
/** Line（产线）的中文名。数据里 line 为空或 default 是默认产线；picking（选活）不是产线，是 Kernel 的杂务。 */
export const LINE_LABELS = { default: "默认产线", "android-to-harmony": "安卓转鸿蒙", picking: "选活" };
/** 一段 / 一次 Run 属于哪条 Line：category 是 picking 就是选活；category 是别的非 line 的值原样保留；否则取 line 字段，空 = default。 */
export function lineKey(category, line) {
  const c = str(category);
  if (c === "picking") return "picking";
  if (c !== "" && c !== "line") return c;
  const l = str(line).trim();
  return l === "" ? "default" : l;
}
export const lineLabel = (key) => LINE_LABELS[key] ?? str(key);
/** 时间线一行的名字：“1 号 Claude Code”（序号 + Harness 名）。 */
export const seatLabel = (id, harness) => `${str(id)} 号${harness ? ` ${harnessLabel(harness)}` : ""}`;
export const PAUSED_LABELS = { picking: "选活" };
export const DECISION_LABELS = { thinking: "在想", approved: "已批准", rejected: "已拒绝", answered: "已回答" };
export const DECISION_ORDER = ["thinking", "approved", "rejected", "answered"];
export const FEED_LABELS = { end: "完成", release: "换版", review: "审查", deliver: "交付" };
/** 哪个 Station 用哪个模型角色（current 没写模型时的兜底） */
export const STATION_ROLE = { implement: "implementer", review: "reviewer" };
export const FILTER_GROUPS = [
  { key: "harness", label: "Harness" },
  { key: "model", label: "模型" },
  { key: "machine", label: "机器" },
  { key: "agency", label: "Agency" },
  { key: "category", label: "产线" },
];
export const RELEASE_LIMIT = 12;
export const FEED_LIMIT = 30;
export const DECISION_LIMIT = 30;
export const THINKING_LIMIT = 6;
/** 段宽占整条横轴的百分比低于它就不写文字 */
export const MIN_LABEL_PCT = 6;
export const LONG_LABEL_PCT = 16;
/** 段宽低于它就去掉左右内边距（内边距合计约 8px，只有色块窄到这个程度才会把它撑宽：375 宽屏约 2.7%，1440 约 1%）；再宽的段保持内边距和左对齐 */
export const THIN_PCT = 3;
/** 段宽低于它连状态的小图形也不画（只剩颜色和悬停信息） */
export const MIN_MARK_PCT = 2;
/** 同一 Run、同一 Station 的相邻段，间隔不超过它（毫秒）就合成一段 */
export const MERGE_GAP_MS = 1000;
/** 段画出来的最小宽度（占横轴百分比），再短的段被撑到这么宽（不盖住相邻的段，也不越过“现在”线） */
export const MIN_SEG_PCT = 0.6;

const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const list = (v) => (Array.isArray(v) ? v : []);
const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const str = (v) => (v === null || v === undefined ? "" : String(v));

export function toMs(v) {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v !== "string") return null;
  const t = Date.parse(v);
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

export function elapsedSince(iso, now) {
  const t = toMs(iso);
  const n = toMs(now);
  return t === null || n === null ? null : formatDuration(n - t);
}

export function remainingUntil(iso, now) {
  const t = toMs(iso);
  const n = toMs(now);
  return t === null || n === null ? null : formatDuration(t - n);
}

/** 取 ISO 串里写明的本地时间 HH:MM，不依赖运行环境时区。 */
export function formatClock(iso) {
  const m = /T(\d{2}):(\d{2})/.exec(String(iso ?? ""));
  return m ? `${m[1]}:${m[2]}` : null;
}

export function formatDateTime(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(String(iso ?? ""));
  return m ? `${Number(m[2])} 月 ${Number(m[3])} 日 ${m[4]}:${m[5]}` : null;
}

// ---------- 时间轴 ----------

/** window -> {start, end, span}（毫秒）；起止无效或 end<=start 返回 null。 */
export function parseWindow(raw) {
  if (!isObj(raw)) return null;
  const start = toMs(raw.start);
  const end = toMs(raw.end);
  if (start === null || end === null || end <= start) return null;
  return { start, end, span: end - start, startIso: str(raw.start), minutes: Math.round((end - start) / 60000) };
}

/** 时刻 -> 横轴上的百分比（不裁剪，可能 <0 或 >100）。 */
export function toPct(ms, win) {
  return ((ms - win.start) / win.span) * 100;
}

const round2 = (n) => Math.round(n * 100) / 100;

/** 没有结束时间：缺、null 或空串。 */
const noEnd = (seg) => seg.end === undefined || seg.end === null || seg.end === "";

/** 一个段裁剪到窗口内；无效、完全在窗口外、零长度返回 null。
 *  `live: true` 且没有 end 时，用 now（数据的 generated_at，毫秒）当结束；不是 live 又没有 end 的返回 null。 */
export function clipSegment(seg, win, now = null) {
  if (!isObj(seg) || !win) return null;
  const s = toMs(seg.start);
  const e = seg.live === true && noEnd(seg) ? num(now) : toMs(seg.end);
  if (s === null || e === null || e <= s) return null;
  if (e <= win.start || s >= win.end) return null;
  const cs = Math.max(s, win.start);
  const ce = Math.min(e, win.end);
  const left = round2(toPct(cs, win));
  const width = round2(toPct(ce, win) - toPct(cs, win));
  return { startMs: cs, endMs: ce, left, width, clippedStart: s < win.start, clippedEnd: e > win.end };
}

/** 同一 Run、同一 Station、首尾相接（间隔 <= MERGE_GAP_MS）的相邻段合并；输入需已按开始时间排序。 */
export function mergeSegments(segs) {
  const out = [];
  for (const s of segs) {
    const prev = out[out.length - 1];
    if (prev && prev.run === s.run && prev.station === s.station && prev.item === s.item && s.startMs - prev.endMs <= MERGE_GAP_MS && s.startMs >= prev.startMs) {
      prev.endMs = Math.max(prev.endMs, s.endMs);
      prev.live = prev.live || s.live;
      prev.raw = prev.raw + s.raw;
    } else out.push({ ...s });
  }
  return out;
}

/** 刻度：选一个整点/整刻的步长，使刻度不超过 maxTicks 个。 */
export function buildTicks(win, maxTicks = 6) {
  if (!win) return [];
  const steps = [1, 5, 10, 15, 30, 60, 120, 180, 240, 360, 720, 1440];
  const spanMin = win.span / 60000;
  const step = (steps.find((s) => spanMin / s <= maxTicks) ?? 1440) * 60000;
  const off = offsetMs(win.startIso);
  const ticks = [];
  for (let t = Math.ceil((win.start + off) / step) * step - off; t <= win.end; t += step) {
    const pct = round2(toPct(t, win));
    ticks.push({ pct, label: clockOf(t + off) });
  }
  return ticks;
}

function offsetMs(iso) {
  const m = /([+-])(\d{2}):?(\d{2})$/.exec(String(iso ?? ""));
  return m ? (m[1] === "-" ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3])) * 60000 : 0;
}
function clockOf(shiftedMs) {
  const d = new Date(shiftedMs);
  return `${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}`;
}

/** “现在”线位置；不在窗口内返回 null。 */
export function nowPct(now, win) {
  if (!win || num(now) === null) return null;
  if (now < win.start || now > win.end) return null;
  return round2(toPct(now, win));
}

// ---------- 席位 ----------

export function harnessLabel(h) {
  return HARNESS_LABELS[h] ?? str(h);
}
export function stationLabel(st) {
  return STATION_LABELS[st] ?? str(st);
}
export const isKnownStation = (st) => Object.hasOwn(STATION_LABELS, st);

/** 裁剪之前先按“同 Run、同 Station、同 item、间隔 <= MERGE_GAP_MS”把原始小段串起来，
 *  返回 原始段 -> 这一串最早的真实开始时间；段标识用它，第一小段滑出窗口也不变。 */
function chainStarts(rawSegs, win, now) {
  const items = [];
  for (const raw of list(rawSegs)) {
    if (!isObj(raw) || !win) continue;
    const s = toMs(raw.start);
    const e = raw.live === true && noEnd(raw) ? num(now) : toMs(raw.end);
    if (s === null || e === null || e <= s) continue;
    // 排序与相邻判断用裁剪后的起止（与 cleanSegments 喂给 mergeSegments 的一致）；
    // 窗口外的段不会画，只按原始起止参与串联，它们排在可见段之外，不会夹在两个可见段之间。
    const clip = clipSegment(raw, win, now);
    items.push({ raw, s, a: clip ? clip.startMs : s, b: clip ? clip.endMs : e, hidden: !clip });
  }
  items.sort((x, y) => x.a - y.a || x.b - y.b);
  const out = new Map();
  // 与 mergeSegments 同一判断：只和排序后紧邻的上一串合并，中间夹了别的段就断开。
  let prev = null;
  for (const it of items) {
    const run = str(it.raw.run);
    const station = str(it.raw.station);
    const item = num(it.raw.item);
    // 前面全是窗口外的小段时，接上它的可见段按原始开始时间比（它在窗口左端被裁掉的那截不算间隔）。
    const gap = (prev && prev.hidden ? it.s : it.a) - (prev ? prev.end : 0);
    if (prev && prev.run === run && prev.station === station && prev.item === item && gap <= MERGE_GAP_MS) {
      prev.end = Math.max(prev.end, it.b);
      prev.hidden = prev.hidden && it.hidden;
    } else {
      prev = { run, station, item, start: it.s, end: it.b, hidden: it.hidden };
    }
    out.set(it.raw, prev.start);
  }
  return out;
}

function cleanSegments(rawSegs, win, now) {
  const rows = [];
  const starts = chainStarts(rawSegs, win, now);
  for (const raw of list(rawSegs)) {
    const clip = clipSegment(raw, win, now);
    if (!clip) continue;
    rows.push({
      run: str(raw.run),
      item: num(raw.item),
      title: str(raw.title),
      agency: str(raw.agency),
      category: str(raw.category),
      line: str(raw.line),
      station: str(raw.station),
      live: raw.live === true,
      startMs: clip.startMs,
      endMs: clip.endMs,
      clippedStart: clip.clippedStart,
      clippedEnd: clip.clippedEnd,
      realStart: starts.get(raw) ?? toMs(raw.start),
      raw: 1,
    });
  }
  rows.sort((a, b) => a.startMs - b.startMs || a.endMs - b.endMs);
  return mergeSegments(rows);
}

/** 最后一段的结束时间（用原始数据，不受窗口裁剪）。 */
export function lastEnd(rawSegs) {
  let best = null;
  for (const s of list(rawSegs)) {
    const e = isObj(s) ? toMs(s.end) : null;
    if (e !== null && (best === null || e > best)) best = e;
  }
  return best;
}

/** 空闲了多久：从最后一段的结束算到 now。没有任何段返回 null。 */
export function idleFor(rawSegs, now) {
  const e = lastEnd(rawSegs);
  const n = toMs(now);
  if (e === null || n === null) return null;
  return { since: e, text: formatDuration(Math.max(0, n - e)) };
}

/** 空闲道上那一句：有空闲时长就写“空闲 12 分钟（13:20 起）”，没有任何活动就写“空闲 · 这一小时没有活”。 */
export function idleSentence(idle, windowMinutes) {
  if (idle && idle.text) return `空闲 ${idle.text}${idle.at ? `（${idle.at} 起）` : ""}`;
  if (windowMinutes === 60) return "空闲 · 这一小时没有活";
  if (typeof windowMinutes === "number" && windowMinutes > 0) return `空闲 · 这 ${formatDuration(windowMinutes * 60000)}没有活`;
  return "空闲 · 窗口内没有活";
}

/** 等了多久才定：秒数 -> “等了 12 秒”；缺失、负数、非数字返回空串。 */
export function waitedText(sec) {
  if (num(sec) === null || sec < 0) return "";
  const s = Math.round(sec);
  if (s < 60) return `等了 ${s} 秒`;
  return `等了 ${formatDuration(s * 1000)}`;
}

/** 很短的段（60 分钟窗口里的 30 秒只有几个像素）在画面上的最小宽度。只改画出来的位置，悬停里的起止时间仍是真实的。 */
export function applyMinWidth(boxes, capRight = 100, minPct = MIN_SEG_PCT) {
  const E = 1e-9;
  const n = boxes.length;
  const l = boxes.map((b) => b.left);
  const r = boxes.map((b) => b.left + b.width);
  // 数据里两段“不相交”（首尾相接也算）；只有这样的两段，画出来也必须不相交。数据里本来就相交的两段不互相避让。
  const disjoint = (i, j) => r[i] <= l[j] + E || r[j] <= l[i] + E;
  const inCap = (i) => r[i] <= capRight + E;
  // 数据里重叠的两段，后一段画出的左端至少比前一段晚这么多（最小宽度的四分之一，1440 宽约 2px），前一段才有可悬停的露出。
  // 间隔跟着当前最小宽度走（压缩最小宽度时也等比变小），免得为守固定间隔把最小宽度压得比不要间隔时更窄。
  // 在给定最小宽度 minW 下排一遍；结果已取到 0.01。
  function layout(minW, gapRatio = 0.25) {
    const gap = minW * gapRatio;
    const out = boxes.map((b) => ({ left: b.left, width: b.width }));
    const short = boxes.map((b) => b.width < minW);
    // 向右：短段撑到最小宽度。先看夹在“前面不相交的段的右端”和“后面不相交的段的左端 / 上限”之间放不放得下：
    // 放得下就在原位撑，不够右边的空位就向左撑；放不下就向右撑，后面不相交的段让出（保持右端，窄到最小宽度为止，再窄就整体顺延）。
    for (let i = 0; i < n; i++) {
      let lo = Math.min(l[i], 0); // 不挪到横轴起点的左边
      for (let k = 0; k < i; k++) if (disjoint(i, k)) lo = Math.max(lo, out[k].left + out[k].width);
      const b = out[i];
      if (short[i]) {
        let hi = inCap(i) ? capRight : Infinity;
        for (let m = i + 1; m < n; m++) if (disjoint(i, m)) hi = Math.min(hi, l[m]);
        // 和别的段在数据里重叠的短段：向左撑不早于它重叠的段的真实开始，也不早于自己的真实开始（若后面有段与它重叠）；
        // 撑完左端若比前面重叠的段的左端晚不到可见间隔（会盖住或只露一条缝），就退回原位只向右撑。
        let floor = lo;
        let overlapsLater = false;
        for (let k = 0; k < n; k++) {
          if (k === i || disjoint(i, k)) continue;
          if (k < i) floor = Math.max(floor, l[k]);
          else overlapsLater = true;
        }
        if (overlapsLater) floor = Math.max(floor, l[i]);
        let left = hi - minW >= lo - E ? Math.max(floor, Math.min(l[i], hi - minW)) : l[i];
        // 左端不到“可见间隔”就先退回原位，免得前面重叠的段只露出一条缝。
        for (let k = 0; k < i; k++) if (!disjoint(i, k) && Math.abs(out[k].left - left) < gap) left = l[i];
        b.left = Math.max(lo, left);
        b.width = minW;
      } else if (lo > l[i]) {
        b.left = lo;
        b.width = Math.max(minW, r[i] - lo);
      }
      // 退回原位（或被前面不相交的段顶开）后左端仍和前面重叠的段的左端离得不到一个间隔：允许画得比真实开始晚（只晚不早），
      // 晚到比它晚一个间隔；短段保持最小宽度，被顶开的长段保持右端。这样前一段总有可悬停的露出。
      if (gap > 0 && (short[i] || Math.abs(b.left - l[i]) > E)) {
        const end = b.left + b.width;
        for (let pass = 0; pass <= i; pass++) {
          let pushed = false;
          for (let k = 0; k < i; k++) {
            if (!disjoint(i, k) && Math.abs(out[k].left - b.left) < gap - E) {
              b.left = out[k].left + gap;
              pushed = true;
            }
          }
          if (!pushed) break;
        }
        b.width = short[i] ? minW : Math.max(minW, end - b.left);
      }
    }
    // 向左：不越过上限（“现在”线或横轴右端）和后面不相交的段；先把长段削窄（不窄过最小宽度），不够再整体左移。
    const moved = boxes.map(() => false);
    for (let i = n - 1; i >= 0; i--) {
      if (!inCap(i)) continue;
      const b = out[i];
      const before = b.left;
      let limit = capRight;
      for (let m = i + 1; m < n; m++) if (disjoint(i, m)) limit = Math.min(limit, out[m].left);
      if (b.left + b.width > limit + E) {
        if (!short[i] && limit - b.left >= minW) b.width = limit - b.left;
        else {
          b.width = Math.max(minW, short[i] ? b.width : minW);
          b.left = limit - b.width;
        }
      }
      // 只有后面重叠的段被上限挤得向左挪了（贴“现在”线 / 横轴右端放不下），短段才再往左让出可见间隔（保持宽度），不然会被盖住。
      // 上限离得远、没有谁被挤动时不动，所以不会早于真实开始。
      if (short[i] && gap > 0) {
        for (let m = i + 1; m < n; m++) {
          if (moved[m] && !disjoint(i, m) && b.left > out[m].left - gap + E && out[m].left - gap >= Math.min(l[i], 0)) b.left = out[m].left - gap;
        }
      }
      if (Math.abs(b.left - before) > E) moved[i] = true;
    }
    return out.map((b) => {
      const left = round2(b.left);
      return { left, width: round2(round2(b.left + b.width) - left) };
    });
  }

  // 排出来的结果是否守住：不越过上限和横轴起点、原本不相交的段仍不相交。
  function fits(out) {
    for (let i = 0; i < n; i++) {
      if (out[i].left < Math.min(l[i], 0) - E) return false;
      if (inCap(i) && out[i].left + out[i].width > capRight + E) return false;
      for (let j = i + 1; j < n; j++) {
        if (!disjoint(i, j)) continue;
        const [a, c] = r[i] <= l[j] + E ? [out[i], out[j]] : [out[j], out[i]];
        if (a.left + a.width > c.left + E) return false;
      }
    }
    return true;
  }

  // 可悬停：数据里重叠的两段，后一段若是短段或被挪动过，画出的左端和前一段的左端至少差一个间隔（取到 0.01 的误差内）。
  function visible(out, minW) {
    const gap = minW / 4;
    for (let j = 0; j < n; j++) {
      if (!(boxes[j].width < minW || Math.abs(out[j].left - l[j]) > 0.011)) continue;
      for (let i = 0; i < j; i++) {
        if (!disjoint(i, j) && Math.abs(out[j].left - out[i].left) < gap - 0.011) return false;
      }
    }
    return true;
  }
  const good = (minW) => {
    const out = layout(minW);
    return fits(out) && visible(out, minW) ? out : null;
  };

  const full = layout(minPct);
  if (fits(full) && visible(full, minPct)) return full;
  // 退化规则：按最小宽度放不下（现在线太近、连续短段太密）时，把最小宽度压小到放得下的最大值（二分），最坏退回数据里的原位置。
  // 先只看“放得下”（不带间隔）：间隔是尽力而为，不为它把最小宽度压得比不要间隔时更窄。
  let lo = 0;
  let hi = minPct;
  for (let it = 0; it < 40; it++) {
    const mid = (lo + hi) / 2;
    if (fits(layout(mid, 0))) lo = mid;
    else hi = mid;
  }
  // 再看压小一点能不能换来可悬停（间隔跟着最小宽度变小）：换得来才压（最多压到一半），换不来就停在放得下的最大值。
  let vlo = 0;
  let vhi = minPct;
  for (let it = 0; it < 40; it++) {
    const mid = (vlo + vhi) / 2;
    if (good(mid)) vlo = mid;
    else vhi = mid;
  }
  const seen = vlo >= minPct / 2 ? good(vlo) : null;
  if (seen) return seen;
  const plain = layout(lo);
  return fits(plain) ? plain : layout(lo, 0);
}

// ---------- Line 包（--line console.json）：站名和颜色从数据来 ----------

/** Kernel 的杂务：选活、分诊、等决定。有 Line 包时单独一组，颜色固定，不由 Line 包定。 */
export const CHORE_STATIONS = ["pick", "triage", "wait"];

function hexColor(v) {
  const s = str(v).trim();
  const m = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.exec(s);
  if (!m) return null;
  const h = m[1].length === 3 ? [...m[1]].map((c) => c + c).join("") : m[1];
  return `#${h.toLowerCase()}`;
}

function luminance(hex) {
  const c = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}

/** 色块上的字用黑或白，取对比度高的那个（任何底色都 >= 4.5:1）。 */
export function inkFor(hex) {
  const l = luminance(hex);
  return (l + 0.05) / (0 + 0.05) >= (1.05) / (l + 0.05) ? "#000000" : "#ffffff";
}

/**
 * Line 包 -> 视图模型。没有 line、不是对象、没有可用的站：返回 null（页面和没给 --line 时一样）。
 * 站的字段：id、label（缺了用内置名，再缺用 id）、color（#rgb / #rrggbb，别的当没写，画成灰色）、state（blocked = 发灰）、why。
 * running：有 Agent 正在这一站（seats[].current.station）。
 */
export function buildLine(raw, rawSeats = []) {
  if (!isObj(raw) || !Array.isArray(raw.stations)) return null;
  const running = new Set(list(rawSeats).filter((s) => isObj(s) && s.state === "busy" && isObj(s.current)).map((s) => str(s.current.station)));
  const seen = new Set();
  const stations = [];
  for (const s of raw.stations.filter(isObj)) {
    const id = str(s.id ?? s.station).trim();
    if (!id || seen.has(id) || CHORE_STATIONS.includes(id)) continue;
    seen.add(id);
    const color = hexColor(s.color);
    const state = str(s.state);
    stations.push({
      id,
      label: str(s.label ?? s.name).trim() || STATION_LABELS[id] || id,
      color,
      ink: color ? inkFor(color) : null,
      state,
      blocked: state === "blocked",
      why: str(s.why),
      running: running.has(id),
    });
  }
  if (!stations.length) return null;
  const byId = new Map(stations.map((s) => [s.id, s]));
  const paintOf = (station) => {
    const id = str(station);
    if (CHORE_STATIONS.includes(id)) return { cls: `st-${id}`, style: "", label: STATION_LABELS[id], known: true };
    const s = byId.get(id);
    if (!s) return { cls: "st-unknown", style: "", label: stationLabel(id), known: false };
    if (!s.color) return { cls: "st-unknown", style: "", label: s.label, known: true };
    return { cls: "st-line", style: `background-color:${s.color};--on-station:${s.ink}`, label: s.label, known: true };
  };
  return {
    name: str(raw.name),
    lineKey: lineKey("", raw.line),
    lineLabel: lineLabel(lineKey("", raw.line)),
    stations: stations.map((s) => ({ ...s, paint: paintOf(s.id) })),
    chores: CHORE_STATIONS.map((id) => ({ id, label: STATION_LABELS[id], paint: paintOf(id) })),
    paintOf,
  };
}

function buildSegments(rawSegs, win, now, paintOf = null) {
  const segs = cleanSegments(rawSegs, win, now);
  const runs = [];
  const runIndex = new Map();
  const boxes = applyMinWidth(
    segs.map((s) => {
      const left = round2(toPct(s.startMs, win));
      return { left, width: round2(toPct(s.endMs, win) - left) };
    }),
    nowPct(now, win) ?? 100,
  );
  const items = segs.map((s, i) => {
    const { left, width } = boxes[i];
    if (!runIndex.has(s.run)) {
      runIndex.set(s.run, runs.length);
      runs.push({ run: s.run, item: s.item, title: s.title, startMs: s.startMs, endMs: s.endMs });
    }
    const r = runs[runIndex.get(s.run)];
    r.startMs = Math.min(r.startMs, s.startMs);
    r.endMs = Math.max(r.endMs, s.endMs);
    return {
      run: s.run,
      runTone: runIndex.get(s.run) % 2 ? "b" : "a",
      item: s.item,
      title: s.title,
      station: s.station,
      paint: paintOf ? paintOf(s.station) : null,
      stationLabel: paintOf ? paintOf(s.station).label : stationLabel(s.station),
      known: paintOf ? paintOf(s.station).known : isKnownStation(s.station),
      category: s.category,
      lineKey: lineKey(s.category, s.line),
      lineLabel: lineLabel(lineKey(s.category, s.line)),
      agency: s.agency,
      live: s.live,
      parts: s.raw,
      // 稳定标识：Run + Station + 数据里真实的开始时间（不受窗口裁剪、不随前面段的增减变化）。
      segId: `${s.run}|${s.station}|${s.realStart}`,
      left,
      width,
      showText: width >= MIN_LABEL_PCT,
      showMark: width >= MIN_MARK_PCT,
      showLong: width >= LONG_LABEL_PCT,
      thin: width < THIN_PCT,
      timeText: `${formatClockMs(s.startMs, win)}–${formatClockMs(s.endMs, win)}（${formatDuration(s.endMs - s.startMs)}）`,
      clippedStart: s.clippedStart,
      clippedEnd: s.clippedEnd,
    };
  });
  // 底带取这个 Run 画出来的各个框的外包：框已经按“原本不相交的段仍不相交”排过，
  // 所以时间上不相交的两个 Run，底带也不会叠在一起；框也不会跑出底带。
  const runSpans = runs.map((r) => {
    let lo = Infinity;
    let hi = -Infinity;
    items.forEach((it) => {
      if (it.run !== r.run) return;
      lo = Math.min(lo, it.left);
      hi = Math.max(hi, round2(it.left + it.width));
    });
    return { run: r.run, left: lo, width: round2(hi - lo), tone: runIndex.get(r.run) % 2 ? "b" : "a" };
  });
  return { items, runSpans };
}

function formatClockMs(ms, win) {
  return clockOf(ms + offsetMs(win.startIso));
}

function modelsOf(raw) {
  return isObj(raw) ? Object.entries(raw).filter(([, v]) => typeof v === "string" && v) : [];
}

export function buildCurrent(raw, seat, paintOf = null) {
  if (!isObj(raw)) return null;
  const station = str(raw.station);
  const role = STATION_ROLE[station];
  const fallback = role && isObj(seat.models) ? str(seat.models[role]) : "";
  return {
    item: num(raw.item ?? raw.order ?? raw.id),
    title: str(raw.title),
    station,
    stationLabel: station ? (paintOf ? paintOf(station).label : stationLabel(station)) : "",
    model: str(raw.model) || fallback,
    lastLine: str(raw.last_line),
  };
}

/** 一个席位的筛选属性：每组是字符串数组。 */
export function seatFacets(seat) {
  const segs = list(seat?.segments).filter(isObj);
  const uniq = (a) => [...new Set(a.filter((x) => x !== ""))];
  return {
    harness: uniq([str(seat?.harness)]),
    model: uniq(modelsOf(seat?.models).map(([, v]) => v)),
    machine: uniq([str(seat?.machine)]),
    agency: uniq([str(seat?.agency), ...segs.map((s) => str(s.agency))]),
    category: uniq(segs.map((s) => lineKey(s.category, s.line))),
  };
}

export function facetLabel(group, value) {
  if (group === "harness") return harnessLabel(value);
  if (group === "category") return lineLabel(value);
  return value;
}

/** 从数据里现算标签：只列出现过的值，不写死任何名字。 */
export function deriveFilters(seats, extraAgencies = []) {
  const groups = FILTER_GROUPS.map((g) => ({ ...g, options: new Map() }));
  for (const seat of list(seats)) {
    const f = seatFacets(seat);
    for (const g of groups) for (const v of f[g.key]) g.options.set(v, (g.options.get(v) ?? 0) + 1);
  }
  // 窗口里没有产线、但有交付 / 在册的 Agency 也要能选（产线数为 0）。
  const ag = groups.find((g) => g.key === "agency");
  if (ag) for (const a of list(extraAgencies)) if (str(a) && !ag.options.has(str(a))) ag.options.set(str(a), 0);
  return groups
    .map((g) => ({
      key: g.key,
      label: g.label,
      options: [...g.options.entries()]
        .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
        .map(([value, count]) => ({ value, label: facetLabel(g.key, value), count })),
    }))
    .filter((g) => g.options.length > 0);
}

/** 同组“或”、不同组“且”；空选择 = 全部。 */
export function matchesSelection(seat, selection) {
  const f = seatFacets(seat);
  for (const [group, wanted] of Object.entries(isObj(selection) ? selection : {})) {
    const w = list(wanted);
    if (!w.length) continue;
    const have = f[group] ?? [];
    if (!w.some((v) => have.includes(v))) return false;
  }
  return true;
}

export function filterSeats(seats, selection) {
  return list(seats).filter((s) => matchesSelection(s, selection));
}

export function toggleSelection(selection, group, value) {
  const cur = list(selection?.[group]);
  const next = cur.includes(value) ? cur.filter((v) => v !== value) : [...cur, value];
  const out = { ...(isObj(selection) ? selection : {}), [group]: next };
  if (!next.length) delete out[group];
  return out;
}

export const clearSelection = () => ({});

/** 数据刷新后，把已经不存在的选项从选择里去掉。 */
export function pruneSelection(selection, filters) {
  const out = {};
  for (const g of filters) {
    const keep = list(selection?.[g.key]).filter((v) => g.options.some((o) => o.value === v));
    if (keep.length) out[g.key] = keep;
  }
  return out;
}

function compareId(a, b) {
  const an = typeof a === "number";
  const bn = typeof b === "number";
  if (an && bn) return a - b;
  if (an !== bn) return an ? -1 : 1;
  return str(a) < str(b) ? -1 : str(a) > str(b) ? 1 : 0;
}

export function buildSeat(raw, ctx) {
  const { win, now, releases } = ctx;
  const id = isObj(raw) ? raw.id : null;
  const busy = raw.state === "busy";
  const { items, runSpans } = win ? buildSegments(raw.segments, win, now, ctx.paintOf ?? null) :{ items: [], runSpans: [] };
  const marks = releases
    .filter((r) => r.seat !== null && String(r.seat) === String(id) && r.ms !== null && win && r.ms >= win.start && r.ms <= win.end)
    .map((r) => ({ version: r.version, left: round2(toPct(r.ms, win)), at: r.at }));
  const idle = busy ? null : idleFor(raw.segments, now);
  return {
    id,
    name: seatLabel(id, raw.harness),
    harness: str(raw.harness),
    harnessLabel: raw.harness ? harnessLabel(raw.harness) : "",
    machine: str(raw.machine),
    agency: str(raw.agency),
    models: modelsOf(raw.models).map(([role, model]) => ({ role, model })),
    busy,
    state: str(raw.state),
    stateLabel: busy ? "在忙" : raw.state === "idle" || !raw.state ? "空闲" : str(raw.state),
    current: busy ? buildCurrent(raw.current, raw, ctx.paintOf ?? null) : null,
    idle: idle ? { text: idle.text, at: formatClockMs(idle.since, win ?? { startIso: "" }) } : null,
    idleLine: busy ? "" : idleSentence(idle ? { text: idle.text, at: formatClockMs(idle.since, win ?? { startIso: "" }) } : null, win?.minutes ?? null),
    hasSegments: list(raw.segments).length > 0,
    segments: items,
    runSpans,
    marks,
    now: win ? nowPct(now, win) : null,
  };
}

// ---------- 顶栏 ----------

/** 词元数的短写：1234 -> “1,234”，1200000 -> “1.2M”，12000 -> “12K”。 */
export function tokenText(v) {
  const x = Math.round(v);
  const short = (n, unit) => `${String(Math.round(n * 10) / 10)}${unit}`;
  if (x >= 1e9) return short(x / 1e9, "B");
  if (x >= 1e6) return short(x / 1e6, "M");
  if (x >= 1e4) return short(x / 1e3, "K");
  return x.toLocaleString("en-US");
}

export function buildCapacities(raw, now) {
  return list(raw)
    .filter(isObj)
    .map((c) => {
      // 今天用了多少词元 / 上限：只显示这两个数，不换算百分比
      const used = num(c.tokens_today);
      const cap = num(c.tokens_limit);
      if (used !== null && cap !== null && cap > 0 && used >= 0) {
        return {
          harness: str(c.harness),
          harnessLabel: c.harness ? harnessLabel(c.harness) : "套餐",
          percent: null,
          tokens: { used, limit: cap, usedText: tokenText(used), limitText: tokenText(cap) },
          level: used >= cap ? "critical" : "normal",
          windowDays: null,
          resetsAt: formatDateTime(c.resets_at),
          resetsIn: remainingUntil(c.resets_at, now),
        };
      }
      const p = num(c.percent ?? c.used_percent);
      if (p === null) return null;
      const percent = Math.min(100, Math.max(0, Math.round(p)));
      return {
        harness: str(c.harness),
        harnessLabel: c.harness ? harnessLabel(c.harness) : "套餐",
        percent,
        level: percent >= 90 ? "critical" : percent >= 70 ? "high" : "normal",
        windowDays: num(c.window_days),
        resetsAt: formatDateTime(c.resets_at),
        resetsIn: remainingUntil(c.resets_at, now),
      };
    })
    .filter(Boolean);
}

export function buildPaused(raw) {
  return list(raw)
    .filter((p) => typeof p === "string" && p)
    .map((p) => ({ key: p, label: PAUSED_LABELS[p] ?? p }));
}

// ---------- 决策 / 事件流 / 版本 ----------

export function buildDecisions(raw, now, limit = DECISION_LIMIT) {
  const all = list(raw)
    .filter(isObj)
    .map((d) => {
      const kind = str(d.kind);
      return {
        kind,
        known: Object.hasOwn(DECISION_LABELS, kind),
        kindLabel: DECISION_LABELS[kind] ?? kind,
        subject: str(d.subject),
        reason: str(d.reason),
        by: str(d.by),
        waited: waitedText(d.waited_seconds),
        ts: toMs(d.at),
        at: formatClock(d.at),
        ago: elapsedSince(d.at, now),
      };
    });
  const rank = (k) => (k === "thinking" ? 0 : 1);
  all.sort((a, b) => rank(a.kind) - rank(b.kind) || (b.ts ?? -Infinity) - (a.ts ?? -Infinity));
  // “在想”排最前，但最多列最新的几条，免得历史上的“在想”把已有结论的决策全挤掉。
  const thinking = all.filter((d) => d.kind === "thinking");
  const rest = all.filter((d) => d.kind !== "thinking");
  const items = [...thinking.slice(0, THINKING_LIMIT), ...rest].slice(0, limit);
  return { total: all.length, thinking: thinking.length, items };
}

export function buildFeed(raw, limit = FEED_LIMIT, names = new Map()) {
  const items = list(raw)
    .filter(isObj)
    .map((e) => ({
      kind: str(e.kind),
      kindLabel: FEED_LABELS[e.kind] ?? str(e.kind),
      seat: e.seat === null || e.seat === undefined ? null : e.seat,
      seatLabel: e.seat === null || e.seat === undefined ? "" : (names.get(str(e.seat)) ?? seatLabel(e.seat)),
      text: str(e.text),
      ts: toMs(e.at),
      at: formatClock(e.at),
    }))
    .sort((a, b) => (b.ts ?? -Infinity) - (a.ts ?? -Infinity));
  return { count: items.length, items: items.slice(0, limit) };
}

export function buildReleases(raw, limit = RELEASE_LIMIT) {
  const items = list(raw)
    .filter(isObj)
    .map((r) => ({
      version: num(r.version) ?? str(r.version),
      summary: str(r.summary),
      item: num(r.item),
      run: str(r.run),
      seat: r.seat === null || r.seat === undefined ? null : r.seat,
      ms: toMs(r.at),
      at: formatClock(r.at),
      date: formatDateTime(r.at),
    }))
    .sort((a, b) => (b.ms ?? -Infinity) - (a.ms ?? -Infinity));
  return { count: items.length, all: items, items: items.slice(0, limit) };
}

// ---------- 最近交付 ----------

export const DELIVERABLE_LIMIT = 30;
export const agencyLabel = (a) => (str(a).toLowerCase() === "sia" ? "SIA" : str(a));

/** 只放行 http(s) 链接；其余（javascript: 等）一律不当链接。 */
export const safeLink = (v) => (/^https?:\/\/\S+$/i.test(str(v)) ? str(v) : "");

/** 取 generated_at 所在那一天（按它自己的时区）的零点；没有时区信息就按本地。 */
export function dayStartMs(iso) {
  const s = str(iso);
  const m = s.match(/^(\d{4}-\d{2}-\d{2})T.*?([+-]\d{2}:\d{2}|Z)?$/);
  if (!m) return null;
  return toMs(`${m[1]}T00:00:00${m[2] ?? ""}`);
}

export function buildDeliverables(raw, { selection = {}, now = null, nowIso = "", agencies = [], limit = DELIVERABLE_LIMIT, names = new Map() } = {}) {
  const all = list(raw)
    .filter(isObj)
    .map((r) => {
      const kind = str(r.kind);
      const number = num(r.number);
      const agency = str(r.agency);
      const text = kind === "version" ? `换上第 ${number ?? "?"} 版` : kind === "pr" ? `合并了 PR${number === null ? "" : ` #${number}`}` : kind || "交付";
      return {
        ms: toMs(r.at),
        at: formatDateTime(r.at),
        agency,
        agencyLabel: agencyLabel(agency),
        kind,
        number,
        text,
        summary: str(r.summary),
        run: str(r.run),
        seat: r.seat === null || r.seat === undefined || r.seat === "" ? null : r.seat,
        seatLabel: r.seat === null || r.seat === undefined || r.seat === "" ? "" : (names.get(str(r.seat)) ?? seatLabel(r.seat)),
        link: safeLink(r.link),
      };
    })
    .sort((a, b) => (b.ms ?? -Infinity) - (a.ms ?? -Infinity));
  const wanted = list(selection?.agency);
  const shown = wanted.length ? all.filter((d) => wanted.includes(d.agency)) : all;
  // 今天各 Agency 交付了几个：不受筛选影响；今天 = generated_at 所在那天。
  const day0 = dayStartMs(nowIso) ?? (now === null ? null : new Date(now).setHours(0, 0, 0, 0));
  const today = new Map();
  for (const a of list(agencies)) if (str(a)) today.set(str(a), 0);
  for (const d of all) {
    if (!d.agency) continue;
    if (!today.has(d.agency)) today.set(d.agency, 0);
    if (day0 !== null && d.ms !== null && d.ms >= day0 && (now === null || d.ms <= now + 60000)) today.set(d.agency, today.get(d.agency) + 1);
  }
  const order = [...today.keys()].sort((a, b) => (a.toLowerCase() === "sia" ? -1 : b.toLowerCase() === "sia" ? 1 : a < b ? -1 : a > b ? 1 : 0));
  return {
    count: shown.length,
    total: all.length,
    items: shown.slice(0, limit),
    filter: wanted.map((a) => agencyLabel(a)),
    today: order.map((a) => ({ agency: a, label: agencyLabel(a), count: today.get(a) })),
  };
}

// ---------- 校验与回退 ----------

/** 校验导出数据：只检查页面离不开的部分（window 与 seats）；其余栏目缺了只是显示空状态。 */
export function validateData(raw) {
  const errors = [];
  const warnings = [];
  if (!isObj(raw)) return { ok: false, errors: ["顶层不是对象"], warnings };
  const win = parseWindow(raw.window);
  if (!win) errors.push("window 缺失，或起止时间无效");
  const now = toMs(raw.generated_at) ?? (win ? win.end : null);
  if (!Array.isArray(raw.seats)) errors.push("seats 缺失或不是列表");
  else
    raw.seats.forEach((s, i) => {
      if (!isObj(s) || (typeof s.id !== "number" && typeof s.id !== "string")) errors.push(`seats[${i}] 不是对象或缺 id`);
      else
        list(s.segments).forEach((g, j) => {
          const at = `seats[${i}].segments[${j}]`;
          if (!isObj(g)) return void warnings.push(`${at} 不是对象，已丢掉`);
          const st = toMs(g.start);
          if (noEnd(g)) {
            if (g.live !== true) warnings.push(`${at} 没有 end 且不是 live，已丢掉`);
            else if (st === null) warnings.push(`${at} 是 live 但 start 无法解析，已丢掉`);
            else if (now !== null && st >= now) warnings.push(`${at} 是 live 但 start 不早于 generated_at，已丢掉`);
            return;
          }
          const en = toMs(g.end);
          if (st === null || en === null) warnings.push(`${at} 的 start 或 end 无法解析，已丢掉`);
          else if (en <= st) warnings.push(`${at} 的 end 不晚于 start，已丢掉`);
        });
    });
  // warnings 总是返回：这类段被丢掉，但不让整份数据不合格。
  return { ok: errors.length === 0, errors, warnings };
}

/** 决定用哪份数据：live 合格用 live，否则退回样例并写明原因。 */
export function resolveSource({ live, liveError, liveParseError, sample }) {
  let reason;
  if (liveError) reason = `读不到 data/live.json：${liveError}`;
  else if (liveParseError) reason = `data/live.json 格式不对：不是合法 JSON（${liveParseError}）`;
  else {
    const v = validateData(live);
    if (v.ok) return { data: live, source: { kind: "live", reason: "", warnings: v.warnings } };
    reason = `data/live.json 格式不对：${v.errors.slice(0, 3).join("；")}`;
  }
  // 样例也不可用：给空状态，并如实写明原因。
  if (sample === null || sample === undefined) {
    return { data: null, source: { kind: "none", reason: `${reason}；样例数据 data/sample.json 也读不到或不可用` } };
  }
  return { data: sample, source: { kind: "sample", reason, warnings: validateData(sample).warnings } };
}

// ---------- 数据有多旧 ----------

export const AGE_SHOW_MS = 30 * 1000;
export const AGE_WARN_MS = 5 * 60 * 1000;

/** 数据（generated_at）离看页面的这一刻（clock，毫秒）多久：超过 30 秒是 old，超过 5 分钟是 stale；不超过、或算不出来，返回 null。 */
export function dataAge(generatedAt, clock) {
  const at = toMs(generatedAt);
  if (at === null || num(clock) === null) return null;
  const ms = clock - at;
  if (ms <= AGE_SHOW_MS) return null;
  return { level: ms > AGE_WARN_MS ? "stale" : "old", text: formatSpan(ms), asOf: formatDateTime(generatedAt) };
}

// ---------- Run 详情 ----------

/** Run 的状态：导出脚本写这五个值，其它值原样显示。 */
export const RUN_STATE_LABELS = { running: "在做", waiting: "等决定", succeeded: "做完", failed: "没做成", stopped: "停下", ended: "已结束" };

/** 秒级时长：不到 1 分钟写“N 秒”，其余同 formatDuration。 */
export function formatSpan(ms) {
  if (num(ms) === null || ms < 0) return null;
  return ms < 60000 ? `${Math.round(ms / 1000)} 秒` : formatDuration(ms);
}

/** 只放行 http(s) 链接；其余（含 javascript:）当纯文本。 */
export const safeUrl = (v) => (typeof v === "string" && /^https?:\/\/\S+$/i.test(v.trim()) ? v.trim() : "");

/** 交付链接的显示：PR 地址写“PR #N”，数字或 v 开头当版本号，其它原样。 */
export function linkInfo(v) {
  if (typeof v === "number" && Number.isFinite(v)) return { text: `v${v}`, url: "" };
  const s = str(v).trim();
  if (!s) return null;
  const url = safeUrl(s);
  if (url) {
    const pr = /\/pull\/(\d+)/.exec(url);
    return { text: pr ? `PR #${pr[1]}` : url, url };
  }
  return { text: /^\d+$/.test(s) ? `v${s}` : s, url: "" };
}

/** Run 编号 a-0315 -> “第 315 次 Run”；不是这个格式就原样写“Run <id>”。 */
export function runOrdinal(id) {
  const m = /^a-0*(\d+)$/.exec(str(id));
  return m ? `第 ${m[1]} 次 Run` : `Run ${str(id)}`;
}

/** 点了某一段：点的是已选中的 Run 就收起（null），点没有 Run 编号的段不动，否则选它。 */
export function pickRun(current, clicked) {
  const id = str(clicked);
  if (id === "") return current ?? null;
  return current === id ? null : id;
}

/** 选中的 Run -> 详情视图模型。没选返回 null；runs 里找不到返回 {missing: true}。 */
export function buildRunDetail(rawRuns, runId, now, win = null, names = new Map(), paintOf = null) {
  if (runId === null || runId === undefined || runId === "") return null;
  const id = str(runId);
  const raw = Array.isArray(rawRuns) ? rawRuns.find((r) => isObj(r) && str(r.id) === id) : null;
  if (!raw) return { id, ordinal: runOrdinal(id), missing: true };
  const clock = (iso) => formatClock(iso);
  const rows = list(raw.stations)
    .filter(isObj)
    .map((s) => {
      const st = toMs(s.start);
      const en = noEnd(s) ? num(now) : toMs(s.end);
      const ms = st !== null && en !== null && en >= st ? en - st : null;
      const paint = paintOf ? paintOf(s.station) : null;
      return { station: str(s.station), paint, label: paint ? paint.label : stationLabel(s.station), known: paint ? paint.known : isKnownStation(s.station), ms, startText: clock(s.start), endText: noEnd(s) ? "" : clock(s.end) };
    });
  const total = rows.reduce((a, r) => a + (r.ms ?? 0), 0);
  const stations = rows.map((r) => ({
    ...r,
    durationText: r.ms === null ? "时长未知" : formatSpan(r.ms),
    pct: total > 0 ? round2(((r.ms ?? 0) / total) * 100) : round2(100 / rows.length),
  }));
  const s0 = toMs(raw.started);
  const e0 = toMs(raw.ended);
  const spanEnd = e0 ?? num(now);
  const state = str(raw.state);
  const ref = str(raw.ref).trim();
  const seat = raw.seat === null || raw.seat === undefined || raw.seat === "" ? "" : (names.get(str(raw.seat)) ?? seatLabel(raw.seat));
  return {
    id,
    ordinal: runOrdinal(id),
    missing: false,
    item: num(raw.item),
    title: str(raw.title),
    ref: { text: ref, url: safeUrl(ref) },
    agency: str(raw.agency),
    seat,
    line: lineLabel(lineKey(raw.category, raw.line)),
    state,
    stateLabel: RUN_STATE_LABELS[state] ?? (state || "状态未知"),
    stateKnown: Object.hasOwn(RUN_STATE_LABELS, state),
    startText: clock(raw.started),
    endText: e0 === null ? "" : clock(raw.ended),
    totalText: s0 !== null && spanEnd !== null && spanEnd >= s0 ? formatSpan(spanEnd - s0) : null,
    stations,
    result: str(raw.result),
    link: linkInfo(raw.link),
  };
}

// ---------- 总入口 ----------

export const PIPE_STATUS_LABELS = { done: "已完成", doing: "进行中", blocked: "被卡住", todo: "未开始" };
export const PIPE_WHO_LABELS = { repo: "仓库", server: "服务器", owner: "负责人" };
export const FLOW_STATUS_LABELS = { ready: "已开通", not_ready: "未开通" };

const stageOrder = (a, b) => {
  const an = /^\d+$/.test(a.id);
  const bn = /^\d+$/.test(b.id);
  if (an && bn) return Number(a.id) - Number(b.id) || a.index - b.index;
  if (an !== bn) return an ? -1 : 1;
  return a.index - b.index; // 非数字编号保持文件里的顺序
};

/** 一个 Agency 的流水线 -> 视图模型。raw 是导出脚本放在 pipelines[名字] 下的东西；坏数据返回 { error }。 */
export function buildPipeline(name, raw) {
  const base = { name: str(name), agencyLabel: agencyLabel(name), lineLabel: lineLabel(lineKey("", isObj(raw) ? raw.line : "")) };
  if (!isObj(raw)) return { ...base, error: "格式不对" };
  if (raw.error !== undefined) return { ...base, error: str(raw.error) || "读不到" };
  if (!Array.isArray(raw.stages)) return { ...base, error: "缺少 stages 列表" };
  const stages = raw.stages
    .filter(isObj)
    .map((s, index) => {
      const status = str(s.status);
      const known = Object.hasOwn(PIPE_STATUS_LABELS, status);
      const whoRaw = Array.isArray(s.who) ? s.who : s.who ? [s.who] : [];
      return {
        index,
        id: str(s.id) || String(index),
        name: str(s.name) || `阶段 ${str(s.id) || index}`,
        status: known ? status : "unknown",
        statusLabel: known ? PIPE_STATUS_LABELS[status] : status || "状态未知",
        who: whoRaw.map(str).filter(Boolean).map((w) => ({ key: w, label: PIPE_WHO_LABELS[w] ?? w })),
        blockedBy: str(s.blocked_by),
        doneWhen: str(s.done_when),
        evidence: str(s.evidence),
      };
    })
    .sort(stageOrder);
  const count = (k) => stages.filter((s) => s.status === k).length;
  const current = stages.find((s) => s.status === "doing") ?? stages.find((s) => s.status === "blocked") ?? stages.find((s) => s.status !== "done") ?? null;
  const flow = list(raw.flow)
    .filter(isObj)
    .map((f, i) => {
      const status = str(f.status);
      const known = Object.hasOwn(FLOW_STATUS_LABELS, status);
      return {
        id: str(f.id) || String(i),
        name: str(f.name) || str(f.id) || `第 ${i + 1} 步`,
        ready: status === "ready",
        status: known ? status : "unknown",
        statusLabel: known ? FLOW_STATUS_LABELS[status] : status || "状态未知",
        needsStage: str(f.needs_stage),
        backTo: str(f.back_to),
        who: str(f.who),
      };
    });
  const needs = list(raw.owner_needs)
    .filter(isObj)
    .map((o) => ({ item: str(o.item), why: str(o.why), stage: str(o.stage), done: str(o.status) === "done", statusText: str(o.status) }));
  return {
    ...base,
    error: null,
    title: str(raw.title) || str(name),
    updated: str(raw.updated),
    stages,
    flow,
    needs,
    summary: {
      total: stages.length,
      done: count("done"),
      doing: count("doing"),
      blocked: count("blocked"),
      todo: count("todo"),
      current: current ? { id: current.id, name: current.name, status: current.status, statusLabel: current.statusLabel } : null,
    },
    needsOpen: needs.filter((o) => !o.done).length,
  };
}

/**
 * 所有 Agency 的流水线。没有 pipelines（缺、不是对象、空）返回 null（页面不画这个区块）。
 * selection.agency 有值时只留名字在其中的。
 */
export function buildPipelines(raw, selection) {
  if (!isObj(raw)) return null;
  const names = Object.keys(raw);
  if (!names.length) return null;
  const wanted = list(selection?.agency);
  const shown = wanted.length ? names.filter((n) => wanted.includes(n)) : names;
  return { total: names.length, filter: wanted.map(agencyLabel), items: shown.map((n) => buildPipeline(n, raw[n])) };
}

export function buildConsole(data, opts = {}) {
  const d = isObj(data) ? data : {};
  const win = parseWindow(d.window);
  const now = toMs(d.generated_at) ?? (win ? win.end : Date.now());
  const releases = buildReleases(d.releases);
  const rawSeats = list(d.seats).filter(isObj);
  const pipeNames = isObj(d.pipelines) ? Object.keys(d.pipelines) : [];
  const deliverAgencies = [...list(d.agencies), ...pipeNames, ...list(d.deliverables).filter(isObj).map((x) => x.agency)];
  const filters = deriveFilters(rawSeats, deliverAgencies);
  const selection = pruneSelection(opts.selection, filters);
  const names = new Map(rawSeats.map((s) => [str(s.id), seatLabel(s.id, s.harness)]));
  const line = buildLine(d.line, rawSeats);
  const paintOf = line ? line.paintOf : null;
  const ctx = { win, now, releases: releases.all, paintOf };
  const seats = rawSeats
    .slice()
    .sort((a, b) => compareId(a.id, b.id))
    .map((s) => ({ seat: s, vm: buildSeat(s, ctx) }));
  const shown = seats.filter(({ seat }) => matchesSelection(seat, selection)).map((x) => x.vm);
  const ver = isObj(d.version) ? d.version : {};
  // 顶层 runs 现在是“窗口内出现过的 Run”列表；累计数放在 run_stats。旧数据里 runs 是 {total, active} 对象，仍认。
  const runs = isObj(d.run_stats) ? d.run_stats : isObj(d.runs) ? d.runs : {};
  const selectedRun = opts.runId === undefined || opts.runId === null || opts.runId === "" ? null : String(opts.runId);
  return {
    selectedRun,
    detail: buildRunDetail(d.runs, selectedRun, now, win, names, paintOf),
    line,
    source: opts.source ?? { kind: "live", reason: "" },
    // 只对实时数据说新旧：样例数据的提示条已经写明它不是实时的。clock 是看页面的这一刻，由 main.js 给。
    age: (opts.source?.kind ?? "live") === "live" ? dataAge(d.generated_at, opts.clock) : null,
    asOf: formatDateTime(d.generated_at),
    version: num(ver.current) ?? (typeof d.version === "string" ? d.version : null),
    versionToday: num(ver.today),
    runsTotal: num(runs.total),
    runsActive: num(runs.active),
    seatTotal: seats.length,
    seatBusy: seats.filter((x) => x.vm.busy).length,
    capacities: buildCapacities(d.capacity, now),
    paused: buildPaused(d.paused),
    window: win ? { minutes: win.minutes, from: formatClockMs(win.start, win), to: formatClockMs(win.end, win) } : null,
    ticks: buildTicks(win),
    nowPct: win ? nowPct(now, win) : null,
    filters,
    selection,
    selectedCount: Object.values(selection).reduce((n, a) => n + a.length, 0),
    seats: shown,
    hiddenSeats: seats.length - shown.length,
    pipelines: buildPipelines(d.pipelines, selection),
    decisions: buildDecisions(d.decisions, now),
    feed: buildFeed(d.feed, FEED_LIMIT, names),
    releases: { count: releases.count, items: releases.items },
    deliverables: buildDeliverables(d.deliverables, { selection, now, nowIso: str(d.generated_at), agencies: list(d.agencies), names }),
  };
}
