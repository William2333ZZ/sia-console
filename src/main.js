import { buildOverview } from "./model.js";
import { renderOverview } from "./render.js";

const slots = ["header", "pending", "seats", "capacity", "orders", "releases"];

function paint(data) {
  const html = renderOverview(buildOverview(data));
  for (const key of slots) {
    const el = document.querySelector(`[data-slot="${key}"]`);
    if (el) el.innerHTML = html[key];
  }
}

async function load() {
  try {
    const res = await fetch("./data/sample.json");
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    paint(await res.json());
  } catch (err) {
    document.querySelector('[data-slot="pending"]').innerHTML =
      `<h2>数据加载失败</h2><p class="empty">请用静态服务打开本页（见 README），而不是直接双击 index.html。</p>`;
    console.warn("加载示例数据失败：", err.message);
  }
}

load();
