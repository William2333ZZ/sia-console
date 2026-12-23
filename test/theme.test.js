import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { THEME_KEY, normalizeTheme, toggleTheme, loadTheme, saveTheme, themeButton } from "../src/theme.js";

const memory = (init = {}) => {
  const m = new Map(Object.entries(init));
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), m };
};
const DENIED = { getItem() { throw new Error("denied"); } };

test("Paper unless Ink was picked: nothing stored, a strange value and no storage are all Paper; the system's preference has no say", () => {
  assert.equal(loadTheme(memory()), "light");
  assert.equal(loadTheme(memory({ [THEME_KEY]: "banana" })), "light");
  assert.equal(loadTheme(undefined), "light");
  assert.equal(loadTheme(DENIED), "light");
  assert.equal(normalizeTheme("dark"), "dark");
  assert.equal(normalizeTheme(undefined), "light");
});

test("a choice made before this look still holds, in both directions: same key, same values", () => {
  assert.equal(THEME_KEY, "sia-theme");
  assert.equal(loadTheme(memory({ "sia-theme": "dark" })), "dark");
  assert.equal(loadTheme(memory({ "sia-theme": "light" })), "light");
});

test("the script that runs before the first paint picks the same look as the module, so the page never flashes the other one", () => {
  const init = readFileSync(new URL("../src/theme-init.js", import.meta.url), "utf8");
  for (const localStorage of [memory(), memory({ [THEME_KEY]: "dark" }), memory({ [THEME_KEY]: "light" }), memory({ [THEME_KEY]: "banana" }), DENIED]) {
    const document = { documentElement: { dataset: {} } };
    runInNewContext(init, { localStorage, document });
    assert.equal(document.documentElement.dataset.theme, loadTheme(localStorage));
  }
  assert.match(readFileSync(new URL("../index.html", import.meta.url), "utf8"), /<html lang="en" data-theme="light">[\s\S]*theme-init\.js/);
});

test("one click changes the look, and the choice is there after a reload", () => {
  const s = memory();
  let t = toggleTheme(loadTheme(s));
  assert.equal(t, "dark");
  assert.equal(saveTheme(s, t), true);
  assert.equal(s.m.get(THEME_KEY), "dark");
  assert.equal(loadTheme(s), "dark");
  t = toggleTheme(t);
  saveTheme(s, t);
  assert.equal(loadTheme(s), "light");
});

test("a storage that cannot be written breaks nothing", () => {
  assert.equal(saveTheme({ setItem() { throw new Error("full"); } }, "light"), false);
  assert.doesNotThrow(() => saveTheme(undefined, "light"));
});

test("the button says the look that a click brings; its label starts with that word and says which one is on", () => {
  assert.equal(themeButton("light").text, "Ink");
  assert.equal(themeButton("dark").text, "Paper");
  for (const [t, now] of [["light", "Paper"], ["dark", "Ink"]]) {
    const { text, label } = themeButton(t);
    assert.ok(label.startsWith(text));
    assert.ok(label.endsWith(`Now: ${now}.`));
  }
});
