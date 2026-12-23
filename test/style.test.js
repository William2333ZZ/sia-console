import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { LINE_PATTERNS, STATION_LABELS } from "../src/model.js";

const dir = new URL("../src/styles/", import.meta.url);
const read = (name) => readFileSync(new URL(name, dir), "utf8");
const app = () => read("app.css");
const page = () => readFileSync(new URL("../index.html", import.meta.url), "utf8");
const markup = () => page() + ["render.js", "pages.js", "model.js", "main.js"].map((f) => readFileSync(new URL(`../src/${f}`, import.meta.url), "utf8")).join("");
/** The declarations of the first rule with exactly this selector. */
const rule = (selector) => {
  const at = app().split("\n").find((l) => l.trim().startsWith(`${selector} {`));
  assert.ok(at, `there is a rule ${selector}`);
  return at;
};
const LINE_PATTERN_CLASSES = Array.from({ length: LINE_PATTERNS }, (_, i) => `st-p${i}`);
/** The styles inside the media rule for screens up to `em`. */
const upTo = (em) => new RegExp(`@media \\(max-width: ${em}em\\) \\{([\\s\\S]*?)\\n\\}`).exec(app())[1];

test("no colour is written outside tokens.css: no hex value, no colour function, no colour name", () => {
  const files = readdirSync(dir).filter((f) => f.endsWith(".css") && f !== "tokens.css");
  assert.ok(files.includes("app.css"));
  for (const f of files) {
    const css = read(f);
    assert.doesNotMatch(css, /#[0-9a-fA-F]{3,8}\b/, `${f} has a hex colour`);
    assert.doesNotMatch(css, /\b(rgba?|hsla?|hwb|lab|lch|oklab|oklch|color-mix)\(/, `${f} has a colour function`);
    assert.doesNotMatch(css, /:\s*(white|black|red|green|blue|gray|grey|orange|yellow|purple|pink)\b/i, `${f} has a colour name`);
  }
});

test("no length is written in app.css either, in px or in rem; breakpoints are in em", () => {
  assert.doesNotMatch(app(), /\d\s*(?:px|rem)\b/);
  const breaks = [...app().matchAll(/@media[^{]*\(\s*(?:min|max)-width\s*:\s*([^)]+)\)/g)];
  assert.ok(breaks.length >= 3);
  for (const m of breaks) assert.match(m[1].trim(), /^[\d.]+em$/);
});

test("app.css uses only variables that exist, and tokens.css defines only variables that are used", () => {
  const tokens = read("tokens.css");
  const defined = new Set([...tokens.matchAll(/--([\w-]+)\s*:/g)].map((m) => m[1]));
  const local = new Set([...app().matchAll(/--([\w-]+)\s*:/g)].map((m) => m[1]));
  // --at (a bar's place) and --fill (a Line pack's colour) are written on the element
  for (const m of app().matchAll(/var\(--([\w-]+)/g)) assert.ok(defined.has(m[1]) || local.has(m[1]) || ["at", "fill"].includes(m[1]), `undefined --${m[1]}`);
  for (const k of defined) assert.ok((app() + tokens).includes(`var(--${k}`), `--${k} is not used`);
});

test("every class with a style is one that the pages write", () => {
  const html = markup();
  const composed = [...Object.keys(STATION_LABELS).map((k) => `st-${k}`), ...LINE_PATTERN_CLASSES, "is-done", "is-todo"]; // `st-${station}`, `st-p${n}`, `is-${state}`
  const classes = new Set([...app().replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/\.([a-z][\w-]*)/g)].map((m) => m[1]));
  for (const c of classes) assert.ok(composed.includes(c) || new RegExp(`(?<![\\w-])${c}(?![\\w-])`).test(html), `.${c} is on no element`);
});

test("text is at least 12px, reading text at least 14px, and every size comes from the scale", () => {
  const rem = (name) => Number(new RegExp(`--text-${name}: (?:clamp\\()?([\\d.]+)rem`).exec(read("tokens.css"))[1]);
  for (const m of read("tokens.css").matchAll(/--text-([\w-]+):/g)) assert.ok(rem(m[1]) >= 0.75, `--text-${m[1]}`);
  for (const k of ["body", "read", "lead", "chat"]) assert.ok(rem(k) >= 0.875, `--text-${k}`);
  for (const m of app().matchAll(/font-size: ([^;}]+)/g)) assert.match(m[1], /^(?:var\(--text-[\w-]+\)|max\(0\.9em, var\(--text-label\)\))/, m[0]);
  for (const m of app().matchAll(/font: (?!inherit)([^;}]+)/g)) assert.match(m[1], /^\d00 var\(--text-[\w-]+\)\/[\d.]+ var\(--(?:sans|display|mono)\)$/, m[0]);
  for (const [selector, size] of [[".msg-text", "lead"], [".slip-text", "read"], [".prop-body", "body"], [".page-desc", "read"], [".now-say", "body"], [".note", "body"], [".err", "body"]]) assert.match(rule(selector), new RegExp(`font-size: var\\(--text-${size}\\)`), selector);
});

test("how long things move is in tokens.css, and with less motion wanted nothing moves", () => {
  const css = app();
  assert.doesNotMatch(css, /(?:animation|transition):[^;]*\b\d+(\.\d+)?m?s\b/);
  const m = /@media \(prefers-reduced-motion: reduce\) \{([\s\S]*?)\n\}/.exec(css);
  assert.ok(m);
  const moving = [...css.replace(m[0], "").matchAll(/^\s*([^{}\n]+) \{[^}]*?(animation|transition):/gm)];
  assert.ok(moving.length >= 2);
  for (const [, selector, what] of moving) assert.ok(m[1].includes(`${selector.trim()} { ${what}: none`), `${selector} still has its ${what}`);
});

test("a tooltip stays inside its Seat's row: the left edge is a valid length, and only one shows at a time", () => {
  const css = app();
  assert.match(css, /left: max\(calc\(var\(--at\) \* -1cqw\), min\(var\(--sp-0\),/, "min() of a plain 0 and a length is invalid, and the browser then drops the whole line");
  assert.match(read("tokens.css"), /--sp-0: 0rem;/);
  assert.match(rule(".ftrack"), /container-type: inline-size/);
  assert.match(css, /\.fmap:has\(\.fbar:hover\) \.fbar:not\(:hover\) \.ftip \{ display: none; \}/);
});

test("the Seat under the pointer or with the focus lies over the next ones, or they would cover its tooltip", () => {
  assert.match(rule(".frow"), /position: relative/);
  assert.match(app(), /\.frow:hover, \.frow:focus-within \{ z-index: 6; \}/);
});

test("the name SIA keeps its line, however long the path of the home beside it is", () => {
  assert.match(rule(".brand-mark"), /flex: none/, "text here may break anywhere, so it would give way first");
  assert.match(rule(".brand-sub"), /min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap/);
});

test("the menu is one line across the page, three columns on a narrow one, and its words always show", () => {
  assert.match(rule(".nav"), /display: flex; justify-content: space-between/);
  assert.match(upTo("68.75"), /\.nav \{ display: grid; grid-template-columns: repeat\(3, minmax\(0, 1fr\)\)/);
  assert.doesNotMatch(app(), /\.nav-(?:name|item)[^{:]*\{[^}]*(display: none|visibility: hidden|opacity|position: absolute)/);
});

test("on a phone the menu's counts are out of sight, not gone: a screen reader says them, and two marks tell that something waits from not knowing", () => {
  const phone = upTo("40");
  const css = (selector) => new RegExp(`${selector.replace(/[.>+]/g, "\\$&")} \\{([^}]*)\\}`).exec(phone)?.[1] ?? "";
  assert.match(css(".nav-c"), /position: absolute;[^}]*overflow: hidden; clip-path: inset\(50%\)/);
  assert.doesNotMatch(app(), /\.nav-c[^{]*\{[^}]*(?:display: none|visibility: hidden)/, "either would keep the words from a screen reader");
  assert.match(css(".is-alert > .nav-name::after"), /content: "";[^}]*background: var\(--accent\)/, "a filled square: something waits");
  assert.match(css(".is-unknown > .nav-name::after"), /content: "\?";[^}]*background: none; color: var\(--accent\)/, "a question mark: nobody knows");
  assert.ok(phone.indexOf(".is-unknown > .nav-name::after") > phone.indexOf(".is-alert > .nav-name::after"), "the later rule wins");
});

test("Paper is the default whatever the system prefers; only data-theme=dark brings Ink", () => {
  const tokens = read("tokens.css");
  assert.doesNotMatch(tokens + app(), /prefers-color-scheme/);
  assert.match(tokens, /^:root \{\s+color-scheme: light;/m);
  assert.match(tokens, /:root\[data-theme="dark"\] \{\s+color-scheme: dark;/);
  assert.match(page(), /<html lang="en" data-theme="light">/);
});

test("Factory: a short head, then what is shown, then the timeline, which has the full width", () => {
  const html = page();
  const factory = html.slice(html.indexOf('data-page="factory"'), html.indexOf('data-page="runs"'));
  const order = ["is-short", 'data-slot="factory-figures"', 'data-slot="factory-state"', 'data-slot="factory-window"', 'data-slot="range"', 'data-slot="filters"', 'data-slot="timeline"', 'data-slot="seats"'].map((x) => factory.indexOf(x));
  assert.ok(order.every((at, i) => at > (order[i - 1] ?? 0)), String(order));
  assert.doesNotMatch(factory, /class="columns"/);
});

test("the look is set before the page is drawn: theme-init.js is a classic script after the styles and before the module", () => {
  const html = page();
  const init = html.indexOf("theme-init.js");
  assert.ok(init > html.indexOf("app.css") && init < html.indexOf('type="module"'));
  assert.doesNotMatch(html, /<script[^>]*src="[^"]*theme-init\.js"[^>]*(defer|async|type="module")/);
  const js = readFileSync(new URL("../src/theme-init.js", import.meta.url), "utf8");
  assert.doesNotMatch(js, /matchMedia|prefers-color-scheme/);
});

test("the page loads nothing from elsewhere, no font file, and has no inline script", () => {
  const html = page();
  assert.doesNotMatch(html, /(src|href)="https?:/);
  assert.doesNotMatch(html, /<script(?![^>]*\bsrc=)/);
  assert.doesNotMatch(app() + read("tokens.css"), /url\(|@import|@font-face/);
});

test("the page reads data/live.json only", () => {
  const main = readFileSync(new URL("../src/main.js", import.meta.url), "utf8");
  assert.match(main, /data\/live\.json/);
  assert.doesNotMatch(main, /sample/);
  assert.match(main, /POLL_MS = 5000/);
});

// ---- WCAG contrast ----
const lin = (c) => ((c /= 255) <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const channels = (hex) => [1, 3, 5].map((i) => lin(parseInt(hex.slice(i, i + 2), 16)));
const luminance = (hex) => channels(hex).reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0);
export function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const vars = (block) => Object.fromEntries([...block.matchAll(/--([\w-]+):\s*(#[0-9a-fA-F]{6})\s*;/g)].map((m) => [m[1], m[2]]));
const blocks = () => read("tokens.css").split(':root[data-theme="dark"]').map(vars);
function schemes() {
  const [paper, ink] = blocks();
  return { paper, ink: { ...paper, ...ink } };
}
const both = (check) => { for (const [name, v] of Object.entries(schemes())) check(name, (k) => { assert.ok(v[k], `${name} has no --${k}`); return v[k]; }); };

test("the contrast function is right", () => {
  assert.ok(Math.abs(contrast("#000000", "#ffffff") - 21) < 1e-9);
  assert.ok(Math.abs(contrast("#777777", "#777777") - 1) < 1e-9);
});

test("Paper is light and Ink is dark, and Ink sets every colour that is not the same on both", () => {
  const [paper, ink] = blocks();
  assert.ok(luminance(paper.paper) > 0.8 && luminance(ink.paper) < 0.05);
  assert.deepEqual(Object.keys(paper).filter((k) => !ink[k]), ["danger-fill", "danger-fill-hover", "on-danger"], "the red button is the same on both");
});

const GROUNDS = ["paper", "surface", "wash"];
/** Every colour that words are set in, with every ground they are set on. */
const TEXT_ON = {
  ink: [...GROUNDS, "btn", "btn-hover", "accent-inv"],
  "ink-2": GROUNDS,
  "ink-3": GROUNDS,
  accent: GROUNDS,
  danger: GROUNDS,
  paper: ["ink"],
  "on-accent": ["accent", "accent-strong"],
  "on-danger": ["danger-fill", "danger-fill-hover"],
  "danger-inv": ["ink"],
  "panel-fg": ["panel"],
  "panel-muted": ["panel"],
  "panel-accent": ["panel"],
  "panel-danger": ["panel"],
  panel: ["panel-fg", "panel-accent"],
};

test("all text has a contrast of 4.5 or more on every ground it stands on, in both looks", () => {
  both((name, v) => {
    for (const [text, grounds] of Object.entries(TEXT_ON)) for (const ground of grounds) {
      const r = contrast(v(text), v(ground));
      assert.ok(r >= 4.5, `${name} ${text} on ${ground} = ${r.toFixed(2)}`);
    }
  });
});

test("every text colour in app.css is one that the contrast table knows", () => {
  const css = app().replace('.eyebrow-id::after { content: "/"; margin-left: var(--sp-10); color: var(--rule-strong);', ""); // a stroke between two words, not a word
  const used = new Set([...css.matchAll(/(?<![\w-])color: var\(--([\w-]+)\)/g)].map((m) => m[1]));
  for (const k of used) assert.ok(TEXT_ON[k], `color: var(--${k})`);
  for (const k of Object.keys(TEXT_ON)) assert.ok(used.has(k), `no text is set in --${k}`);
});

// ---- colours as eyes see them: Machado, Oliveira and Fernandes 2009, severity 1, on linear RGB; distance in OKLab x 100 ----
const SEEN = {
  "full colour": [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
  protan: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
  deutan: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.01182, 0.04294, 0.968881]],
};
const dot = (row, v) => row[0] * v[0] + row[1] * v[1] + row[2] * v[2];
function oklab(hex, eye) {
  const rgb = SEEN[eye].map((row) => Math.min(1, Math.max(0, dot(row, channels(hex)))));
  const lms = [[0.4122214708, 0.5363325363, 0.0514459929], [0.2119034982, 0.6806995451, 0.1073969566], [0.0883024619, 0.2817188376, 0.6299787005]].map((row) => Math.cbrt(dot(row, rgb)));
  return [[0.2104542553, 0.793617785, -0.0040720468], [1.9779984951, -2.428592205, 0.4505937099], [0.0259040371, 0.7827717662, -0.808675766]].map((row) => dot(row, lms));
}
const distance = (a, b, eye) => 100 * Math.hypot(...oklab(a, eye).map((x, i) => x - oklab(b, eye)[i]));

test("failed is red and violet is not: told apart in full colour and with red or green blindness, and a failed state has a mark and a word too", () => {
  both((name, v) => {
    for (const [red, violet] of [["danger", "accent"], ["panel-danger", "panel-accent"], ["danger-inv", "accent-inv"], ["danger-fill", "accent"]]) for (const [eye, least] of [["full colour", 15], ["protan", 8], ["deutan", 8]]) {
      const d = distance(v(red), v(violet), eye);
      assert.ok(d >= least, `${name} ${red}/${violet} ${eye}: ${d.toFixed(1)}`);
    }
  });
  assert.match(rule(".stamp.failed"), /color: var\(--danger\)/);
  assert.match(rule(".stamp.act"), /background: var\(--accent\)/, "what waits for the person is a filled violet stamp");
});

const TONES = ["strong", "mid", "light"];
const SETS = ["tl", "live"]; // finished work, and the Run at work now

test("Stations are told apart without colour: three tones far enough apart in lightness, and a pattern for each of the others", () => {
  both((name, v) => {
    for (const set of SETS) for (const [i, a] of [...TONES.map((t) => v(`${set}-${t}`)), v("surface")].entries()) for (const [j, b] of [...TONES.map((t) => v(`${set}-${t}`)), v("surface")].entries()) {
      if (j <= i) continue;
      assert.ok(contrast(a, b) >= 1.5, `${name} ${set} ${i}/${j} = ${contrast(a, b).toFixed(2)}`);
      for (const [eye, least] of [["full colour", 10], ["protan", 8], ["deutan", 8]]) assert.ok(distance(a, b, eye) >= least, `${name} ${set} ${i}/${j} ${eye}: ${distance(a, b, eye).toFixed(1)}`);
    }
  });
  const drawn = Object.keys(STATION_LABELS).concat("unknown").map((k) => rule(`.st-${k}`).replace(/^\S+ /, ""));
  assert.equal(new Set(drawn).size, drawn.length, "no two Stations are drawn the same way");
  for (const [k, tone] of [["implement", "strong"], ["review", "mid"], ["check", "light"]]) assert.match(rule(`.st-${k}`), new RegExp(`background: var\\(--${tone}\\);`));
  for (const k of ["land", "triage", "wait"]) assert.match(rule(`.st-${k}`), /linear-gradient\(/, `${k} has a pattern: its tone is another Station's`);
  for (const k of ["pick", "unknown"]) assert.match(rule(`.st-${k}`), /background: var\(--surface\)/, `${k} is hollow`);
});

test("a bar is seen: 3 to 1 against the panel, or it has an edge that is", () => {
  both((name, v) => {
    for (const set of SETS) for (const tone of ["strong", "mid", "edge"]) assert.ok(contrast(v(`${set}-${tone}`), v("surface")) >= 3, `${name} ${set}-${tone} = ${contrast(v(`${set}-${tone}`), v("surface")).toFixed(2)}`);
    for (const k of ["accent", "danger"]) assert.ok(contrast(v(k), v("surface")) >= 3, `${name} ${k}`);
  });
  for (const k of ["check", "pick", "triage", "line"]) assert.match(rule(`.st-${k}`), /inset 0 0 0 var\(--line\) var\(--edge\)/, k);
  assert.match(rule(".st-unknown"), /outline: var\(--line\) dashed var\(--edge\)/);
});

test("the Run at work now stands out: a deeper set of tones and a violet outline; finished work stands back", () => {
  both((name, v) => {
    for (const tone of ["strong", "mid"]) assert.ok(contrast(v(`live-${tone}`), v("surface")) >= 1.3 * contrast(v(`tl-${tone}`), v("surface")), `${name} ${tone}`);
  });
  assert.match(rule(".fbar"), /--strong: var\(--live-strong\)/);
  assert.match(app(), /\.fbar\.is-past, \.sw, \.st-bar i \{ --strong: var\(--tl-strong\)/);
  assert.match(app(), /\.fbar\.is-live, \.sw\.is-live \{ outline: var\(--line-2\) solid var\(--accent\)/);
});

/** What is seen of `under` through a colour with an opacity, #rrggbbaa. */
const through = (veil, under) => {
  const k = parseInt(veil.slice(7), 16) / 255;
  return "#" + [1, 3, 5].map((i) => Math.round(parseInt(veil.slice(i, i + 2), 16) * k + parseInt(under.slice(i, i + 2), 16) * (1 - k)).toString(16).padStart(2, "0")).join("");
};

test("a finished Run's blocks stand back whatever colour a Line pack brings, and at work they have that colour in full", () => {
  assert.match(rule(".st-line"), /background: var\(--pattern\), linear-gradient\(var\(--veil\), var\(--veil\)\), var\(--fill, var\(--mid\)\);/, "the veil lies on the pack's colour, under the pattern");
  assert.match(rule(".fbar"), /--veil: transparent;/);
  assert.match(app(), /\.fbar\.is-past, \.sw, \.st-bar i \{[^}]*--veil: var\(--tl-veil\);/);
  const veils = [...read("tokens.css").matchAll(/--tl-veil: (#[0-9a-f]{8});/g)].map((m) => m[1]);
  assert.equal(veils.length, 2, "one for Paper and one for Ink");
  for (const [i, [name, v]] of Object.entries(schemes()).entries()) {
    for (const fill of ["#000000", "#ffffff", "#ff0000", "#00ff00", "#0000ff", "#ffff00", "#aa66cc", "#336699", v["live-strong"]]) {
      const seen = through(veils[i], fill);
      assert.ok(contrast(seen, v.surface) <= contrast(v["tl-strong"], v.surface), `${name}: a past ${fill} stands out more than the console's own finished work, ${contrast(seen, v.surface).toFixed(2)}`);
      assert.ok(distance(seen, v.surface, "full colour") <= 0.75 * distance(fill, v.surface, "full colour") || contrast(fill, v.surface) < 1.5, `${name}: a past ${fill} stands back from the same colour at work`);
    }
  }
});

test("a Line pack's Stations differ by pattern, not only by colour: each pattern is drawn once, and shows on any colour", () => {
  const drawn = LINE_PATTERN_CLASSES.map((c) => /--pattern: (.*); \}/.exec(rule(`.${c}`))[1]);
  assert.equal(new Set(drawn).size, LINE_PATTERNS);
  for (const [i, p] of drawn.entries()) {
    assert.match(p, /var\(--surface\)/, `st-p${i} has clear parts, for a dark colour`);
    assert.match(p, /var\(--edge\)/, `st-p${i} has dark lines, for a pale colour`);
    assert.doesNotMatch(p, /--fill|--accent/, `st-p${i} does not lean on a hue`);
  }
  assert.doesNotMatch(app(), new RegExp(`\\.st-p${LINE_PATTERNS} `));
});

test("the times stand over their lines: rows, lines and axis are laid out from the same widths", () => {
  assert.match(rule(".frow"), /grid-template-columns: var\(--row-label\) minmax\(0, 1fr\); gap: var\(--row-gap\)/);
  assert.match(rule(".fgrid, .faxis"), /margin-left: calc\(var\(--row-label\) \+ var\(--row-gap\)\)/);
  assert.match(rule(".fmap"), /padding: var\(--sp-10\) var\(--sp-20\) 0/);
  assert.match(app(), /\.fgrid \{ position: absolute; inset: var\(--sp-10\) var\(--sp-20\) var\(--axis\); \}/);
  assert.match(upTo("40"), /\.fmap \{ padding-inline: var\(--sp-10\); \}\s*\.fgrid \{ inset-inline: var\(--sp-10\); \}/);
});

test("what a person decides on is never cut: no height limit and no line limit on it", () => {
  for (const m of app().matchAll(/^\s*([^{}\n]*\.(?:slip|order|prop|confirm|triage|run-row)[^{}\n]*) \{([^}]*)\}/gm)) assert.doesNotMatch(m[2], /max-height|line-clamp|text-overflow/, m[1]);
});

test("text from the data that a person reads or decides on keeps its line breaks and spaces, headings too", () => {
  for (const selector of [".slip-head", ".slip-text", ".order-title", ".run-row-title", ".prop-title", ".prop-body", ".settled li", ".result"]) assert.match(rule(selector), /white-space: pre-wrap/, selector);
});

test("the console's own labels may be in capitals; a word of the data inside one is as the data wrote it", () => {
  assert.match(app(), /\.is-raw[^{]*\{ letter-spacing: 0; text-transform: none; \}/, "wherever it stands");
});
