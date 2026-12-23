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

test("the icon bar: at the bottom on a narrow screen, a column on the left from 48em; the label under each icon always shows", () => {
  const css = app();
  const wide = css.slice(css.indexOf("@media (min-width: 48em)"), css.indexOf("@media (min-width: 69em)"));
  assert.match(css, /\.rail \{\s*position: fixed; inset: auto var\(--space-0\) var\(--space-0\)/);
  assert.match(wide, /\.rail \{ position: sticky;[^}]*flex-direction: column/);
  assert.doesNotMatch(css, /\.rail-label[^{]*\{[^}]*(display: none|visibility: hidden|opacity|position: absolute)/, "nobody has to hover to learn what an icon means");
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
  for (const k of ["implement", "review", "check", "land", "pick", "wait", "triage", "unknown"]) assert.match(css, new RegExp(`\\.st-${k} > \\.seg-mark|\\.st-${k} \\{ --fill`), k);
  // 同一个 Run 的底带是淡的，不是实心黑线
  assert.match(css, /\.run-span \{[^}]*opacity: var\(--run-opacity\)/);
});

test("默认深色且不看系统偏好：没有 prefers-color-scheme，浅色只由 data-theme=light 触发", () => {
  const all = read("tokens.css") + app();
  assert.doesNotMatch(all, /prefers-color-scheme/);
  assert.match(read("tokens.css"), /:root\[data-theme="light"\]/);
  assert.match(read("tokens.css"), /^:root \{\s+color-scheme: dark;/m);
});

test("layout: the numbers stand in a strip above the timeline, which takes the full width until a Run is selected", () => {
  const css = app();
  assert.match(css, /\.factory \{\s*display: grid; gap: var\(--space-4\);\s*grid-template-columns: minmax\(0, 1fr\);/);
  const m = /@media \(min-width: ([\d.]+)em\) \{\s*\.factory:has\(> \.detail:not\(\[hidden\]\)\) \{ grid-template-columns: minmax\(0, 1fr\) var\(--side-width\)/.exec(css);
  assert.ok(m, "two columns only with a selected Run");
  assert.ok(Number(m[1]) * 16 >= 1050 && Number(m[1]) * 16 <= 1150, `the breakpoint ${m[1]}em should be about 1100px`);
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const at = (x) => html.indexOf(x);
  assert.ok(at('data-slot="header"') > 0 && at('data-slot="header"') < at('data-slot="filters"') && at('data-slot="filters"') < at('<div class="factory">'));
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

test("页面只读 data/live.json", () => {
  const main = readFileSync(new URL("../src/main.js", import.meta.url), "utf8");
  assert.match(main, /data\/live\.json/);
  assert.doesNotMatch(main, /sample/);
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

const FILLS = ["triage", "implement", "review", "check", "land", "pick"];
const INKS = ["accent", "ok", "warn", "danger", "info"];
const both = (check) => { for (const [name, v] of Object.entries(schemes())) check(name, (k) => { assert.ok(v[k], `${name} has no --${k}`); return v[k]; }); };
const number = (name) => Number(new RegExp(`--${name}: ([\\d.]+);`).exec(read("tokens.css"))[1]);
/** What is seen where `over` lies on `under` at that opacity. */
const mix = (over, under, k) => "#" + [1, 3, 5].map((i) => Math.round(parseInt(over.slice(i, i + 2), 16) * k + parseInt(under.slice(i, i + 2), 16) * (1 - k)).toString(16).padStart(2, "0")).join("");

test("明暗两套：正文/背景及关键组合对比度 >= 4.5", () => {
  const surfaces = ["bg", "surface", "surface-sunken", "surface-raised", "hover", "rail-bg"];
  const pairs = [
    ...["text", "text-muted", ...INKS].flatMap((ink) => surfaces.map((s) => [ink, s])),
    // a tinted area carries its own ink, the text, the muted text and, for a link in it, the accent
    ...INKS.flatMap((k) => [k, "text", "text-muted"].map((ink) => [ink, `${k}-soft`])),
    ["accent", "ok-soft"], ["accent", "warn-soft"], ["text-muted", "tag-bg"],
    ["on-accent", "accent-fill"], ["on-accent", "accent-fill-hover"], ["on-warn", "warn-fill"],
    ["run-a", "surface"], ["run-b", "surface"],
    ...[...FILLS, "unknown"].map((k) => ["on-station", `st-${k}`]),
  ];
  both((name, v) => {
    for (const [fg, bg] of pairs) {
      const r = contrast(v(fg), v(bg));
      assert.ok(r >= 4.5, `${name} ${fg}/${bg} = ${r.toFixed(2)}`);
    }
  });
});

test("a finished Run's blocks stand back, and the words on them stay readable, whatever color a Line pack brings", () => {
  const past = number("past-opacity");
  assert.ok(past < 0.5, "they stand back");
  assert.match(app(), /\.seg\.is-past \{ background: var\(--surface\); color: var\(--text\);/);
  both((name, v) => {
    for (const fill of [...[...FILLS, "unknown"].map((k) => v(`st-${k}`)), "#ffffff", "#000000"]) {
      const r = contrast(v("text"), mix(fill, v("surface"), past));
      assert.ok(r >= 4.5, `${name} text on a past ${fill} = ${r.toFixed(2)}`);
    }
  });
});

test("a fill is never a text color, and every text color is one the contrast tables know", () => {
  const known = ["text", "text-muted", ...INKS, "ink", "on-accent", "on-warn", "on-station"];
  for (const m of app().matchAll(/(?<![\w-])color: var\(--([\w-]+)\)/g)) assert.ok(known.includes(m[1]), `color: var(--${m[1]})`);
  for (const m of app().matchAll(/--ink: var\(--([\w-]+)\); --soft: var\(--([\w-]+)\)/g)) assert.ok(m[2] === `${m[1]}-soft` || (m[1] === "text-muted" && m[2] === "surface-raised"), m[0]);
  assert.match(app(), /\.st-wait \{ --fill: var\(--warn-soft\); --on-station: var\(--warn\); \}/, "Waiting is amber: a person is asked");
});

test("a line or a mark without words is still seen: 3 to 1 against the card. Four vivid fills are paler than that on white, and stand with words", () => {
  // Vivid fills that carry dark words cannot also be dark. A block has its mark and words on it, a Run's bar the time beside it.
  const pale = { dark: [], light: ["triage", "implement", "review", "check"] };
  both((name, v) => {
    for (const k of ["live", "warn", "danger", "info", "accent"]) assert.ok(contrast(v(k), v("surface")) >= 3, `${name} ${k}`);
    assert.deepEqual(FILLS.filter((f) => contrast(v(`st-${f}`), v("surface")) < 3), pale[name], `${name}: the fills under 3 to 1`);
  });
  assert.match(app(), /\.stbar \.st-wait \{ box-shadow: inset 0 0 0 var\(--border-width\) var\(--warn\); \}/, "Waiting is hollow, so its edge has to be seen");
});

// ---- color blindness: Machado, Oliveira and Fernandes 2009, severity 1, on linear RGB; distance in OKLab x 100 ----
const SEEN = {
  "full color": [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
  protan: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
  deutan: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.01182, 0.04294, 0.968881]],
};
const dot = (row, v) => row[0] * v[0] + row[1] * v[1] + row[2] * v[2];
function oklab(hex, eye) {
  const v = [1, 3, 5].map((i) => lin(parseInt(hex.slice(i, i + 2), 16)));
  const rgb = SEEN[eye].map((row) => Math.min(1, Math.max(0, dot(row, v))));
  const lms = [[0.4122214708, 0.5363325363, 0.0514459929], [0.2119034982, 0.6806995451, 0.1073969566], [0.0883024619, 0.2817188376, 0.6299787005]].map((row) => Math.cbrt(dot(row, rgb)));
  return [[0.2104542553, 0.793617785, -0.0040720468], [1.9779984951, -2.428592205, 0.4505937099], [0.0259040371, 0.7827717662, -0.808675766]].map((row) => dot(row, lms));
}
const distance = (a, b, eye) => 100 * Math.hypot(...oklab(a, eye).map((x, i) => x - oklab(b, eye)[i]));

test("any two Stations can stand side by side, also in a Run's bar without words: told apart in full color, and with red or green blindness", () => {
  const css = app();
  const fillOf = (k) => new RegExp(`\\.st-${k} \\{ --fill: var\\(--([\\w-]+)\\)`).exec(css)[1];
  assert.match(css, /\.stbar i \{[^}]*background: var\(--fill\)/);
  assert.doesNotMatch(css, /\.stbar \.st-[\w-]+ \{[^}]*background/, "the bar has the same fills as the timeline, so what is measured here is what is drawn");
  const stations = [...FILLS, "wait"];
  both((name, v) => {
    for (const [i, a] of stations.entries()) for (const b of stations.slice(i + 1)) for (const [eye, least] of [["full color", 15], ["protan", 8], ["deutan", 8]]) {
      const d = distance(v(fillOf(a)), v(fillOf(b)), eye);
      assert.ok(d >= least, `${name} ${a}/${b} ${eye}: ${d.toFixed(1)}`);
    }
  });
});

test("the axis and the lanes share their columns and the gap between them, so a time stands over its line", () => {
  const rules = [...app().matchAll(/^\s*([^{}\n]*\.(?:axis|lane)(?![\w-])[^{}\n]*) \{([^}]*)\}/gm)].filter((m) => /(?:^|[\s;])(?:gap|column-gap|grid-template-columns|padding(?:-inline)?):/.test(m[2]));
  assert.ok(rules.length >= 2);
  for (const m of rules) assert.equal(m[1].trim(), ".axis, .lane", m[0]);
  assert.match(rules[0][2], /gap: var\(--space-1\) var\(--space-3\)/);
});

test("the Paused cell is as wide as its words and wraps when they need more than the strip has", () => {
  const css = app();
  assert.match(css, /\.stat-paused \{ flex-basis: auto;/);
  assert.match(css, /\.paused \{[^}]*white-space: normal/);
  assert.doesNotMatch(css, /\.stat-paused \{[^}]*(?:flex-grow: 0|(?<!-)width)/);
});
