import { buildConsole, resolveSource, validateData, toggleSelection, clearSelection, pickRun } from "./model.js";
import { renderConsole } from "./render.js";
import { loadTheme, saveTheme, toggleTheme, themeButton } from "./theme.js";

export const POLL_MS = 5000;
const slots = ["banner", "header", "filters", "timeline", "pipelines", "detail", "decisions", "feed", "deliverables"];

let selection = {};
let runId = null; // 选中的 Run；只有再点同一段或 Esc 才清掉，5 秒一次的刷新不动它
let lastText = null; // 上一次读到的原始文本；没变就什么都不做
let lastSource = null;
let lastData = null;
const painted = {}; // 每个区块上一次写进页面的 HTML；没变的区块不碰

/** 量时间轴的实际宽度和刻度字号，交给 renderConsole 按像素给“现在”让位。 */
function measureAxis() {
  const slot = document.querySelector('[data-slot="timeline"]');
  const ticks = slot?.querySelector(".ticks");
  if (ticks) return { axisPx: ticks.getBoundingClientRect().width, fontPx: parseFloat(getComputedStyle(ticks).fontSize) };
  return { axisPx: slot ? slot.clientWidth : 0, fontPx: 0 };
}

function paint(retry = true) {
  if (lastSource === null) return;
  const measure = measureAxis();
  const html = renderConsole(buildConsole(lastData, { selection, source: lastSource, runId }), measure);
  const active = document.activeElement;
  const focusKey = active?.dataset?.seg ? `[data-seg="${CSS.escape(active.dataset.seg)}"]` : active?.dataset?.group ? `[data-group="${CSS.escape(active.dataset.group)}"][data-value="${CSS.escape(active.dataset.value)}"]` : active?.dataset?.clear ? "[data-clear]" : null;
  for (const key of slots) {
    if (painted[key] === html[key]) continue;
    const el = document.querySelector(`[data-slot="${key}"]`);
    if (!el) continue;
    el.innerHTML = html[key];
    painted[key] = html[key];
    if (key === "banner" || key === "detail" || key === "pipelines") el.hidden = html[key] === "";
  }
  if (focusKey) document.querySelector(focusKey)?.focus();
  // 第一次画时还没有时间轴可量；画完后宽度变了就按实际宽度再画一次
  const after = measureAxis();
  if (retry && Math.abs(after.axisPx - measure.axisPx) > 1) paint(false);
}

let resizeTimer = 0;
globalThis.addEventListener?.("resize", () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => paint(), 100);
});

async function fetchJson(url) {
  const res = await fetch(`${url}?t=${Date.now()}`, { cache: "no-store" });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const text = await res.text();
  try {
    return { text, json: JSON.parse(text) };
  } catch (err) {
    // 读到了但不是合法 JSON：与“读不到”区分开。
    return { text, json: null, parseError: err.message };
  }
}

async function tick() {
  let live = null;
  let liveError = "";
  let liveParseError = "";
  let text = "";
  try {
    const r = await fetchJson("./data/live.json");
    live = r.json;
    text = r.text;
    liveParseError = r.parseError ?? "";
  } catch (err) {
    liveError = err.message;
    text = `error:${err.message}`;
  }
  if (text === lastText) return;
  let sample = null;
  let sampleFailed = false;
  // 只在 live 不可用（读不到或格式不对）时才读样例。
  if (liveError || liveParseError || !validateData(live).ok) {
    try {
      const r = await fetchJson("./data/sample.json");
      if (r.parseError) throw new Error(`格式不对：${r.parseError}`);
      sample = r.json;
    } catch (err) {
      sampleFailed = true;
      console.warn("样例数据也读不到：", err.message);
    }
  }
  const { data, source } = resolveSource({ live, liveError, liveParseError, sample });
  // 样例没读到时不记下文本，下次轮询会重试（样例可能随后恢复）。
  lastText = sampleFailed ? null : text;
  lastData = data;
  lastSource = source;
  if (source.warnings?.length) console.warn("数据校验提示：", ...source.warnings);
  paint();
}

let theme = loadTheme(globalThis.localStorage);
function applyTheme() {
  document.documentElement.dataset.theme = theme;
  const btn = document.getElementById("theme-toggle");
  if (!btn) return;
  const b = themeButton(theme);
  btn.textContent = b.text;
  btn.setAttribute("aria-label", b.label);
  btn.setAttribute("aria-pressed", String(b.pressed));
}
applyTheme();

document.addEventListener("click", (e) => {
  if (e.target.closest?.("#theme-toggle")) {
    theme = toggleTheme(theme);
    saveTheme(globalThis.localStorage, theme);
    applyTheme();
    return;
  }
  const seg = e.target.closest?.(".seg[data-run]");
  if (seg) {
    runId = pickRun(runId, seg.dataset.run);
    paint();
    return;
  }
  const btn = e.target.closest?.("button[data-group], button[data-clear]");
  if (!btn || btn.disabled) return;
  selection = btn.dataset.clear ? clearSelection() : toggleSelection(selection, btn.dataset.group, btn.dataset.value);
  paint();
});

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && runId !== null) {
    runId = null;
    paint();
    return;
  }
  const seg = e.target.closest?.(".seg[data-run]");
  if (seg && (e.key === "Enter" || e.key === " ")) {
    e.preventDefault();
    runId = pickRun(runId, seg.dataset.run);
    paint();
  }
});

async function loop() {
  try {
    await tick();
  } catch (err) {
    console.warn("刷新失败：", err.message);
  }
  setTimeout(loop, POLL_MS);
}

loop();
