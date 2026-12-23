import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { normalizeTheme, toggleTheme, loadTheme, themeCookie, themeButton } from "../src/theme.js";

const COOKIES = [undefined, "", "sia-theme=dark", "sia-theme=light", "sia-theme=banana", "a=b; sia-theme=dark; c=d", "x-sia-theme=dark", "sia-theme=darker"];

test("Paper unless Ink was picked: no cookie and a strange value are Paper; the system's preference has no say", () => {
  assert.deepEqual(COOKIES.map(loadTheme), ["light", "light", "dark", "light", "light", "dark", "light", "light"]);
  assert.equal(normalizeTheme("dark"), "dark");
  assert.equal(normalizeTheme(undefined), "light");
});

test("the script that runs before the first paint picks the same look as the module, so the page never flashes the other one", () => {
  const init = readFileSync(new URL("../src/theme-init.js", import.meta.url), "utf8");
  for (const cookie of COOKIES.slice(1)) {
    const document = { cookie, documentElement: { dataset: {} } };
    runInNewContext(init, { document });
    assert.equal(document.documentElement.dataset.theme, loadTheme(cookie), cookie);
  }
  assert.match(readFileSync(new URL("../index.html", import.meta.url), "utf8"), /<html lang="en" data-theme="light">[\s\S]*theme-init\.js/);
});

test("one click changes the look, and the choice is there at the next start, on another port", () => {
  let t = toggleTheme(loadTheme(""));
  assert.equal(t, "dark");
  assert.match(themeCookie(t), /^sia-theme=dark; Path=\/; Max-Age=\d{8}; SameSite=Strict$/, "for this computer, on every port, for a year");
  assert.equal(loadTheme(themeCookie(t).split(";")[0]), "dark");
  t = toggleTheme(t);
  assert.equal(loadTheme(themeCookie(t).split(";")[0]), "light");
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
