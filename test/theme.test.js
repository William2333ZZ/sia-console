import { test } from "node:test";
import assert from "node:assert/strict";
import { THEME_KEY, normalizeTheme, toggleTheme, loadTheme, saveTheme, themeButton } from "../src/theme.js";

const memory = (init = {}) => {
  const m = new Map(Object.entries(init));
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), m };
};

test("默认深色：没存过、存了乱值、没有 storage 都是深色（系统偏好不参与）", () => {
  assert.equal(loadTheme(memory()), "dark");
  assert.equal(loadTheme(memory({ [THEME_KEY]: "banana" })), "dark");
  assert.equal(loadTheme(undefined), "dark");
  assert.equal(loadTheme({ getItem() { throw new Error("denied"); } }), "dark");
  assert.equal(normalizeTheme("light"), "light");
  assert.equal(normalizeTheme(undefined), "dark");
});

test("开关：深浅互换，选择记在 localStorage，刷新（再读一次）后还是它", () => {
  const s = memory();
  let t = loadTheme(s);
  t = toggleTheme(t);
  assert.equal(t, "light");
  assert.equal(saveTheme(s, t), true);
  assert.equal(s.m.get(THEME_KEY), "light");
  assert.equal(loadTheme(s), "light");
  t = toggleTheme(t);
  saveTheme(s, t);
  assert.equal(loadTheme(s), "dark");
});

test("写不进 storage 时不抛错", () => {
  assert.equal(saveTheme({ setItem() { throw new Error("full"); } }, "light"), false);
  assert.doesNotThrow(() => saveTheme(undefined, "light"));
});

test("开关按钮上的字和按下状态", () => {
  assert.deepEqual([themeButton("dark").text, themeButton("dark").pressed], ["Dark", false]);
  assert.deepEqual([themeButton("light").text, themeButton("light").pressed], ["Light", true]);
  assert.match(themeButton("dark").label, /Click for light\./);
});
