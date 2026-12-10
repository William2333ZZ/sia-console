import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

const dir = new URL("../src/styles/", import.meta.url);
const read = (name) => readFileSync(new URL(name, dir), "utf8");

test("除 tokens.css 外，样式文件里没有十六进制颜色值", () => {
  const files = readdirSync(dir).filter((f) => f.endsWith(".css") && f !== "tokens.css");
  assert.ok(files.includes("app.css"));
  for (const f of files) {
    assert.doesNotMatch(read(f), /#[0-9a-fA-F]{3,8}\b/, `${f} 不应有十六进制颜色`);
  }
});

test("app.css 里没有像素字面值", () => {
  assert.doesNotMatch(read("app.css"), /\d\s*px\b/);
});

test("页面没有外链资源", () => {
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  assert.doesNotMatch(html, /(src|href)="https?:/);
  assert.doesNotMatch(read("app.css") + read("tokens.css"), /url\(|@import/);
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
  const darkStart = css.indexOf("prefers-color-scheme: dark");
  assert.ok(darkStart > 0, "应有暗色配色");
  const light = vars(css.slice(0, darkStart));
  return { light, dark: { ...light, ...vars(css.slice(darkStart)) } };
}

test("对比度函数自检", () => {
  assert.ok(Math.abs(contrast("#000000", "#ffffff") - 21) < 1e-9);
  assert.ok(Math.abs(contrast("#777777", "#777777") - 1) < 1e-9);
});

test("明暗两套：正文/背景及关键组合对比度 >= 4.5", () => {
  const pairs = [
    ["text", "bg"], ["text", "surface"], ["text", "surface-sunken"],
    ["text-muted", "bg"], ["text-muted", "surface"], ["text-muted", "surface-sunken"],
    ["alert-text", "alert-bg"], ["text", "alert-bg"],
    ["accent", "surface"], ["warn", "surface"], ["ok", "surface-sunken"],
  ];
  const s = schemes();
  for (const name of ["light", "dark"]) {
    for (const [fg, bg] of pairs) {
      const r = contrast(s[name][fg], s[name][bg]);
      assert.ok(r >= 4.5, `${name} ${fg}/${bg} = ${r.toFixed(2)}`);
    }
  }
});
