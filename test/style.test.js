// The look, as far as a test can tell: DESIGN.md and tokens.css say the same, nothing has a value of its own, and text can be read.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const bare = (css) => css.replace(/\/\*[\s\S]*?\*\//g, "");
const [app, tokens, page, design] = [bare(read("src/styles/app.css")), bare(read("src/styles/tokens.css")), read("index.html"), read("DESIGN.md")];
const MARKUP = ["views", "trees", "change", "files", "lines", "meters", "today", "parts", "over", "connect", "shell", "main", "buttons"].map((f) => read(`src/${f}.js`)).join("\n") + page;

/** The names in one block of tokens.css */
const block = (selector) => Object.fromEntries([...tokens.split(`${selector} {`)[1].split("\n}")[0].matchAll(/--([\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
const BASE = block(":root"), PHONE = block(":root[data-room=phone]");

/** The front matter of DESIGN.md: groups of "name: value", where a value is a word or a short list in braces. */
function spec() {
  const out = {}, word = (x) => x.trim().replace(/^"|"$/g, "");
  let group;
  for (const line of design.split("\n---")[0].split("\n")) {
    const top = /^([\w-]+):\s*$/.exec(line), entry = /^ {2}([\w-]+):\s*(.+)$/.exec(line);
    if (top) out[(group = top[1])] = {};
    else if (entry) out[group][entry[1]] = entry[2].startsWith("{ ") ? Object.fromEntries(entry[2].slice(2, -2).split(/,\s(?=\w+:)/).map((p) => [p.slice(0, p.indexOf(":")), word(p.slice(p.indexOf(":") + 1))])) : word(entry[2]);
  }
  return out;
}
const SPEC = spec();
const px = (v) => v && `${Math.round(parseFloat(v) * (v.endsWith("rem") ? 16 : 1) * 100) / 100}px`;

test("DESIGN.md and tokens.css have the same names and values", () => {
  const has = {}, put = (name, value) => (has[name] = value);
  for (const [name, value] of Object.entries(SPEC.colors)) if (!name.endsWith("-dark")) put(name, `light-dark(${value}, ${SPEC.colors[`${name}-dark`]})`);
  for (const [name, value] of Object.entries(has)) assert.equal(BASE[name], value, name);
  for (const [name, t] of Object.entries(SPEC.typography)) {
    const [, weight, size, line, family] = /^(\d+) ([\d.]+rem)\/([\d.]+rem) var\(--(\w+)\)$/.exec((name.endsWith("-phone") ? PHONE : BASE)[`t-${name.replace("-phone", "")}`]);
    assert.deepEqual([weight, px(size), px(line), family], [t.fontWeight, t.fontSize, t.lineHeight, t.fontFamily ?? "sans"], name);
  }
  for (const [group, letter] of [["rounded", "r"], ["spacing", "s"], ["size", "z"]]) for (const [name, value] of Object.entries(SPEC[group])) assert.equal(px((name.endsWith("-phone") ? PHONE : BASE)[`${letter}-${name.replace("-phone", "")}`]), px(value), name);
  const group = { t: "typography", r: "rounded", s: "spacing", z: "size" };
  for (const name of Object.keys(BASE).filter((n) => !["sans", "serif", "mono", "float", "calm"].includes(n))) {
    const [, letter, rest] = /^([trsz])-(.+)$/.exec(name) ?? [];
    assert.ok(letter ? SPEC[group[letter]][rest] : SPEC.colors[name], `--${name} is not in DESIGN.md`);
  }
  for (const [ref, key, name] of design.matchAll(/\{(\w+)\.([\w-]+)\}/g)) assert.ok(SPEC[key]?.[name], `${ref} leads nowhere`);
});

test("no colour, text size or corner stands in app.css without a name, and every name is defined and used", () => {
  for (const [, prop, value] of app.matchAll(/([\w-]+):\s*([^;{}]+)[;}]/g)) {
    if (!prop.startsWith("mask")) assert.doesNotMatch(value, /#[0-9a-f]{3,8}\b|\b(rgba?|hsla?|oklch|color-mix)\(|^(white|black|red|green|blue)$/i, `${prop}: ${value}`);
    if (/^(font|font-size)$/.test(prop)) assert.doesNotMatch(value, /\d(px|rem|em)/, `${prop}: ${value}`);
    if (/^border(-\w+)*-radius$/.test(prop)) assert.doesNotMatch(value, /\d(px|rem|em|%)/, `${prop}: ${value}`);
  }
  const here = new Set([...app.matchAll(/[{;]\s*--([\w-]+):/g), ...tokens.matchAll(/--(way|pale):/g), ...MARKUP.matchAll(/--([\w-]+):\$/g)].map((m) => m[1])); // what one part of the page measures, what the place of a station gives, and what the views set on an element
  for (const [, name] of app.matchAll(/var\(--([\w-]+)/g)) assert.ok(BASE[name] || here.has(name), `--${name} is not defined`);
  for (const name of here) assert.ok(app.includes(`var(--${name}`), `--${name} is used nowhere`);
  for (const name of Object.keys(BASE)) assert.ok((app + tokens).includes(`var(--${name})`), `--${name} is used nowhere`);
});

test("every class with a style is one that the page writes", () => {
  const classes = new Set([...app.replace(/\{[^{}]*\}/g, "{}").matchAll(/\.([a-z][\w-]*)/g)].map((m) => m[1]));
  const made = ["question", "review", "failed", "working", "done"].map((k) => `k-${k}`); // `k-${kindOf(i)}`
  for (const c of classes) assert.ok(made.includes(c) || new RegExp(`(?<![\\w-])${c}(?![\\w-])`).test(MARKUP), `.${c} is on no element`);
});

// ---------- colours ----------

const channel = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
/** "#rrggbb" or "#rrggbbaa" over the ground under it, as three numbers from 0 to 1 */
const over = (hex, under = [1, 1, 1]) => { const [r, g, b, a = 1] = hex.slice(1).match(/../g).map((x) => parseInt(x, 16) / 255); return [r, g, b].map((v, k) => v * a + under[k] * (1 - a)); };
const light = (c) => 0.2126 * channel(c[0]) + 0.7152 * channel(c[1]) + 0.0722 * channel(c[2]);
const contrast = (a, b) => { const [x, y] = [light(a), light(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

const WAY = [1, 2, 3, 4, 5, 6, 7].map((k) => `way-${k}`);
/** How much of its full colour the pale one of a station has, as tokens.css mixes it: in the light, in the dark */
const PALE = [.../--pale: light-dark\((.*)\);/.exec(tokens)[1].matchAll(/var\(--way\) (\d+)%, var\(--canvas\)/g)].map((m) => m[1] / 100);

test("text has a contrast of 4.5 or more on every ground it stands on, in both looks", () => {
  assert.equal(Math.round(contrast([0, 0, 0], [1, 1, 1])), 21);
  const grounds = ["canvas", "ground", "group", "raised", "knob"], on = ["fill", "fill-2", "violet-soft"];
  for (const look of ["", "-dark"]) {
    const c = (name) => SPEC.colors[name + look], reads = (ink, least, ...under) => { const g = under.reduceRight((below, name) => over(c(name), below), [1, 1, 1]); assert.ok(contrast(over(c(ink), g), g) >= least, `${ink} on ${under.join(" on ")}${look}`); };
    for (const g of grounds) for (const ink of ["ink", "ink-2", "violet", "wait", "bad", "ok"]) assert.ok(contrast(over(c(ink), over(c(g))), over(c(g))) >= 4.5, `${ink} on ${g}${look}`);
    for (const ink of ["ink", "ink-2", "wait", "bad"]) { reads(ink, 4.5, "wait-soft"); reads(ink, 4.5, "fill", "wait-soft"); }
    for (const g of ["canvas", "ground"]) for (const ink of ["ink", "ink-2"]) { reads(ink, 4.5, "fill", g); reads(ink, 4.5, "fill-2", g); reads(ink, 4.5, "violet-soft", g); }
    for (const f of on) for (const g of ["canvas", "group", "raised"]) assert.ok(contrast(over(c("ink")), over(c(f), over(c(g)))) >= 4.5, `ink on ${f} on ${g}${look}`);
    reads("violet", 4.5, "fill-2", "ground");
    for (const g of ["ink", "ok", ...WAY]) reads("canvas", 4.5, g);
    reads(look ? "canvas" : "ink", 4.5, "lamp"); // the number and the sign on what is lit
    for (const g of ["canvas", "ground"]) for (const sign of ["ink", "edge", "wait-edge", ...WAY]) reads(sign, 3, g);
    for (const sign of ["ink", "wait-edge", "bad"]) reads(sign, 3, "wait-soft");
    for (const way of [...WAY, "ink-2"]) { // where work has been: its text, and the edge around it
      const full = over(c(way)), under = over(c("canvas")), share = PALE[look ? 1 : 0], pale = full.map((v, k) => v * share + under[k] * (1 - share));
      for (const ink of ["ink", "ink-2"]) assert.ok(contrast(over(c(ink)), pale) >= 4.5, `${ink} on the pale ${way}${look}`);
      assert.ok(contrast(full, pale) >= 3, `${way} around its pale one${look}`);
    }
  }
});

test("without a choice the look is the system's, and a choice holds before the first paint", async () => {
  assert.match(tokens, /:root \{\s*color-scheme: light dark;/);
  for (const look of ["light", "dark"]) assert.match(tokens, new RegExp(`:root\\[data-theme=${look}\\] \\{ color-scheme: ${look}; \\}`));
  assert.ok(page.indexOf("theme-init.js") > page.indexOf("app.css") && page.indexOf("theme-init.js") < page.indexOf("main.js"));
  const { themeIn } = await import("../src/kept.js"), init = read("src/theme-init.js");
  for (const cookie of ["", "sia-theme=dark", "a=1; sia-theme=light; b=2", "sia-theme=darker", "xsia-theme=dark"]) {
    const document = { cookie, documentElement: { dataset: {} } };
    new Function("document", init)(document);
    assert.equal(document.documentElement.dataset.theme ?? "system", themeIn(cookie), cookie);
  }
});

test("with less motion wanted nothing moves, and a text that somebody decides on keeps its lines", () => {
  assert.match(app, /prefers-reduced-motion: reduce\) \{ \*, ::before, ::after \{ animation: none !important; transition: none !important; \} \}/);
  assert.match(app, /\.text p, blockquote p \{ white-space: pre-wrap; \}/);
  assert.match(app, /\.typed code \{[^}]*overflow-wrap: anywhere/);
});

test("the page loads nothing from elsewhere and has no script or style in it", () => {
  for (const [, url] of page.matchAll(/(?:src|href)="([^"]*)"/g)) assert.match(url, /^(\.\/src\/(styles\/)?[a-z0-9-]+\.(js|css)|data:,)$/);
  assert.doesNotMatch(page, /<style|<script(?![^>]* src=)| on\w+=/);
  assert.doesNotMatch(app + tokens, /@import|url\(|@font-face/);
});
