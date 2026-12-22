import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

const dir = new URL("../src/styles/", import.meta.url);
const read = (name) => readFileSync(new URL(name, dir), "utf8");
const app = () => read("app.css");

test("除 tokens.css 外，样式文件里没有十六进制颜色值、颜色函数或颜色名", () => {
  const files = readdirSync(dir).filter((f) => f.endsWith(".css") && f !== "tokens.css");
  assert.ok(files.includes("app.css"));
  for (const f of files) {
    const css = read(f);
    assert.doesNotMatch(css, /#[0-9a-fA-F]{3,8}\b/, `${f} 不应有十六进制颜色`);
    assert.doesNotMatch(css, /\b(rgba?|hsla?|hwb|lab|lch|oklab|oklch|color-mix)\(/, `${f} 不应有颜色函数`);
    assert.doesNotMatch(css, /:\s*(white|black|red|green|blue|gray|grey|orange|yellow|purple|pink)\b/i, `${f} 不应有颜色名`);
  }
});

test("app.css 里没有像素字面值，断点用 em", () => {
  assert.doesNotMatch(app(), /\d\s*px\b/);
  for (const m of app().matchAll(/@media[^{]*\(\s*(?:min|max)-width\s*:\s*([^)]+)\)/g)) assert.match(m[1].trim(), /^[\d.]+em$/);
});

test("app.css 只引用 tokens.css 里定义了的变量（自定义的 --at 除外，它由渲染写在元素上）", () => {
  const defined = new Set([...read("tokens.css").matchAll(/--([\w-]+)\s*:/g)].map((m) => m[1]));
  const local = new Set([...app().matchAll(/--([\w-]+)\s*:/g)].map((m) => m[1]));
  for (const m of app().matchAll(/var\(--([\w-]+)/g)) {
    assert.ok(defined.has(m[1]) || local.has(m[1]) || m[1] === "at", `未定义的变量 --${m[1]}`);
  }
});

test("动画时长在 tokens.css 里，并且有 prefers-reduced-motion 分支停掉动画", () => {
  const css = app();
  assert.doesNotMatch(css, /animation:[^;]*\b\d+(\.\d+)?m?s\b/, "动画时长应来自变量");
  const m = /@media \(prefers-reduced-motion: reduce\) \{([\s\S]*?)\n\}/.exec(css);
  assert.ok(m, "应有减少动效分支");
  assert.match(m[1], /animation: none/);
  for (const k of ["beat", "caret", "is-live::before", "is-live::after"]) assert.ok(m[1].includes(k), `${k} 应在减少动效里停掉`);
  assert.match(m[1], /is-live::before \{ display: none/, "减少动效时扫光不显示");
});

test("扫光和亮边都是动画，且都用变量时长", () => {
  const css = app();
  assert.match(css, /\.seg\.is-live::before[^}]*animation: sweep var\(--dur-sweep\)/);
  assert.match(css, /\.seg\.is-live::after[^}]*animation: edge var\(--dur-beat\)/);
});

test("窄屏“现在”线补段只在一栏时显示；很窄的段的刻痕每种 Station 深度不同", () => {
  const css = app();
  assert.match(css, /\.now-top \{[^}]*position: absolute/);
  assert.match(css, /@media \(min-width: 48em\) \{[^@]*\.now-top \{ display: none; \}/);
  for (const k of ["review", "check", "land", "pick", "wait", "triage", "unknown"]) assert.match(css, new RegExp(`\\.st-${k} > \\.seg-notch`), k);
});

test("a tooltip stays inside its Seat's row: the left edge is a valid length, and only one shows at a time", () => {
  const css = app();
  assert.match(css, /left: max\(calc\(var\(--at\) \* -1cqw\), min\(0rem,/, "min() of a plain 0 and a length is invalid, and the browser then drops the whole line");
  assert.match(css, /\.lanes:has\(\.seg:hover\) \.seg:not\(:hover\) \.seg-tip \{ display: none; \}/);
});

test("the icon bar: at the bottom on a narrow screen, a column on the left from 48em; its labels are never removed, only faded", () => {
  const css = app();
  const wide = css.slice(css.indexOf("@media (min-width: 48em)"), css.indexOf("@media (min-width: 69em)"));
  assert.match(css, /\.rail \{\s*position: fixed; inset: auto var\(--space-0\) var\(--space-0\)/);
  assert.match(wide, /\.rail \{ position: sticky;[^}]*flex-direction: column/);
  assert.match(wide, /\.rail-item:hover \.rail-label, \.rail-item:focus-visible \.rail-label \{ opacity: 1; \}/);
  assert.doesNotMatch(css, /\.rail-label[^{]*\{[^}]*(display: none|visibility: hidden)/, "a screen reader reads the label");
});

test("悬停/聚焦时整条道抬高，提示框才不会被下一条道盖住", () => {
  const css = app();
  assert.match(css, /\.lane \{ position: relative; \}/);
  assert.match(css, /\.lane:hover, \.lane:focus-within \{ z-index: 6; \}/);
});

test("色块是实色：不再有斜条纹、点阵之类的纹理压在字上；状态靠左端小图形", () => {
  const css = app();
  assert.doesNotMatch(css, /repeating-linear-gradient\([^)]*135deg/);
  assert.doesNotMatch(css, /radial-gradient\(var\(--stripe/);
  for (const k of ["implement", "review", "check", "land", "pick", "wait", "triage", "unknown"]) assert.match(css, new RegExp(`\\.st-${k} > \\.seg-mark|\\.st-${k} \\{ background-color`), k);
  // 同一个 Run 的底带是淡的，不是实心黑线
  assert.match(css, /\.run-span \{[^}]*opacity: var\(--run-opacity\)/);
});

test("默认深色且不看系统偏好：没有 prefers-color-scheme，浅色只由 data-theme=light 触发", () => {
  const all = read("tokens.css") + app();
  assert.doesNotMatch(all, /prefers-color-scheme/);
  assert.match(read("tokens.css"), /:root\[data-theme="light"\]/);
  assert.match(read("tokens.css"), /^:root \{\s+color-scheme: dark;/m);
});

test("布局：宽屏两栏的断点是 em，约 1100px；窄屏一栏", () => {
  const css = app();
  const m = /@media \(min-width: ([\d.]+)em\) \{\s*\.factory \{ grid-template-columns: minmax\(0, 3fr\)/.exec(css);
  assert.ok(m, "宽屏应是 3fr + 侧栏两栏");
  assert.ok(Number(m[1]) * 16 >= 1050 && Number(m[1]) * 16 <= 1150, `断点 ${m[1]}em 应约 1100px`);
  assert.match(css, /\.factory \{\s*display: grid; gap: var\(--space-4\);\s*grid-template-columns: minmax\(0, 1fr\);/);
});

test("页面在画出来之前就设好主题：theme-init.js 是外部经典脚本，排在样式之后、模块之前", () => {
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const init = html.indexOf("theme-init.js");
  assert.ok(init > html.indexOf("app.css") && init < html.indexOf('type="module"'));
  assert.doesNotMatch(html, /<script[^>]*src="[^"]*theme-init\.js"[^>]*(defer|async|type="module")/);
  const js = readFileSync(new URL("../src/theme-init.js", import.meta.url), "utf8");
  assert.doesNotMatch(js, /matchMedia|prefers-color-scheme/);
});

test("页面没有外链资源、没有内联脚本", () => {
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  assert.doesNotMatch(html, /(src|href)="https?:/);
  assert.doesNotMatch(html, /<script(?![^>]*\bsrc=)/);
  assert.doesNotMatch(read("app.css") + read("tokens.css"), /url\(|@import/);
});

test("页面只读 data/live.json 和样例，live.json 已在 .gitignore", () => {
  const ign = readFileSync(new URL("../.gitignore", import.meta.url), "utf8");
  assert.match(ign, /^data\/live\.json$/m);
  const main = readFileSync(new URL("../src/main.js", import.meta.url), "utf8");
  assert.match(main, /data\/live\.json/);
  assert.match(main, /data\/sample\.json/);
  assert.match(main, /POLL_MS = 5000/);
});

// ---- 自己实现的 WCAG 对比度 ----
const lin = (c) => ((c /= 255) <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
function luminance(hex) {
  const h = hex.replace("#", "");
  const [r, g, b] = [0, 2, 4].map((i) => lin(parseInt(h.slice(i, i + 2), 16)));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

function vars(block) {
  return Object.fromEntries([...block.matchAll(/--([\w-]+):\s*(#[0-9a-fA-F]{6})\s*;/g)].map((m) => [m[1], m[2]]));
}
function schemes() {
  const css = read("tokens.css");
  const lightStart = css.indexOf('[data-theme="light"]');
  assert.ok(lightStart > 0, "应有浅色配色");
  const dark = vars(css.slice(0, lightStart)); // 深色是默认
  assert.ok(dark.bg && dark.surface, "默认（深色）要定义 bg / surface");
  return { dark, light: { ...dark, ...vars(css.slice(lightStart)) } };
}

test("默认是深色：:root 里的底色比浅色那套暗", () => {
  const s = schemes();
  assert.ok(luminance(s.dark.bg) < 0.05);
  assert.ok(luminance(s.light.bg) > 0.8);
});

test("对比度函数自检", () => {
  assert.ok(Math.abs(contrast("#000000", "#ffffff") - 21) < 1e-9);
  assert.ok(Math.abs(contrast("#777777", "#777777") - 1) < 1e-9);
});

test("明暗两套：正文/背景及关键组合对比度 >= 4.5", () => {
  const surfaces = ["bg", "surface", "surface-sunken", "surface-raised"];
  const pairs = [
    ...surfaces.flatMap((s) => [["text", s], ["text-muted", s]]),
    ["banner-text", "banner-bg"],
    ["accent", "surface"], ["accent", "surface-sunken"], ["accent", "bg"],
    ["live", "bg"], ["live", "surface"],
    ["ok", "surface"], ["warn", "surface"], ["danger", "surface"], ["warn", "bg"],
    ["danger", "surface-sunken"],
    ["on-station", "accent"], ["on-accent", "accent"], ["on-badge", "badge"],
    ["accent", "surface-raised"], ["accent", "accent-soft"], ["text", "accent-soft"], ["text-muted", "accent-soft"],
    ...["text", "text-muted", "accent"].flatMap((c) => [[c, "rail-bg"], [c, "selected"]]),
    ["version", "surface"], ["warn", "surface-raised"], ["danger", "surface-raised"], ["live", "surface-raised"],
    ["run-a", "surface"], ["run-b", "surface"],
    ...["implement", "review", "check", "land", "pick", "wait", "triage", "unknown"].flatMap((k) => [[`st-${k}`, "surface"], ["on-station", `st-${k}`]]),
  ];
  const s = schemes();
  for (const name of ["light", "dark"]) {
    for (const [fg, bg] of pairs) {
      assert.ok(s[name][fg] && s[name][bg], `${name} 缺少变量 ${fg} 或 ${bg}`);
      const r = contrast(s[name][fg], s[name][bg]);
      assert.ok(r >= 4.5, `${name} ${fg}/${bg} = ${r.toFixed(2)}`);
    }
  }
});

test("七种 Station 的颜色互不相同（明暗两套）", () => {
  const s = schemes();
  for (const name of ["light", "dark"]) {
    const cols = ["implement", "review", "check", "land", "pick", "wait", "triage"].map((k) => s[name][`st-${k}`]);
    assert.equal(new Set(cols).size, cols.length, name);
  }
});
