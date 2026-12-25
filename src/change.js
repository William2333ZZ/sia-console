// What a request changes in an approved Order: each part of the text in which anything changes, whole, with the changes in their place, as SIA
// compared the two texts itself. All words in it are an agent's. They stand as they were written, and what changes is never folded.
import { esc, icon } from "./parts.js";

const SAYS = { out: "Taken out", in: "Put in", moved: "Moved", stays: "Stays" }, TAG = { out: "del", in: "ins" };
/** How many lines stay open on each side of a change, and how many a button holds at least. */
const NEAR = 3, FOLDS = 7;

/** A sign that nobody can see, or that turns the ones after it around, stands there by its number. Else a person could say yes to words that they never saw. */
const UNSEEN = /\r(?!\n|$)|(?![\n\r\t\u200c\u200d\ufe00-\ufe0f])[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\p{Default_Ignorable_Code_Point}]/gu;
const written = (text) => esc(text).replace(UNSEEN, (c) => `<code>U+${c.codePointAt(0).toString(16).toUpperCase().padStart(4, "0")}</code>`);

// ---- The lines of a part.
/** How deep a line stands: 0 for a paragraph or the words over a list, more for an item and for what is inside of one. */
const ITEM = /^(\s*)((?:[-*+]|\d+[.)])\s+)?/;
const depth = (text) => { const [, blank, item] = ITEM.exec(text); return blank || item ? blank.length + 1 : 0; };
/** The pieces as lines, [{ bits: [{ how, text, row }], empty, changed, deep, loose }]. A line that stays and is far too long is cut into rows of about `wide` letters, so that its middle can fold too. `loose`: right under an item, so it can go on with that item or begin something new. */
function linesOf(pieces, wide) {
  const lines = [];
  for (const { how, text } of pieces) text.split("\n").forEach((line, k) => {
    if (k || !lines.length) lines.push({ bits: [] });
    const row = how === "stays" && line.length > 6 * wide;
    if (line) lines.at(-1).bits.push(...(row ? line.match(new RegExp(`[^]{1,${wide}}(?:\\s|$)|[^]{${wide}}`, "gu")) : [line]).map((text) => ({ how, text, row })));
  });
  lines.forEach((l, k) => {
    const up = lines[k - 1];
    l.empty = !l.bits.some((b) => b.text.trim());
    l.changed = l.bits.some((b) => b.how !== "stays");
    l.deep = l.empty ? 0 : depth(l.bits[0].text);
    l.loose = !l.empty && !l.deep && Boolean(up && !up.empty && (up.deep || up.loose));
  });
  return lines;
}
/**
 * Which bits a button may hold, in groups. Never what changes, or what stands near it, or the words over a list in which something changes: they say
 * what the change is about. And nothing under a line that changes, or under another heading than before: its words stay, but they can mean something else now.
 */
function foldsOf(lines, moved) {
  const full = lines.filter((l) => !l.empty), bits = full.flatMap((l) => l.bits), open = new Set(), folds = [];
  bits.forEach((b, k) => { for (let d = -NEAR; d <= NEAR; d++) if (bits[k + d]?.how !== "stays") open.add(b); });
  const keep = (l) => l.changed || l.bits.forEach((b) => open.add(b));
  let over = moved ? -1 : null, below = 0;
  for (const l of full) {
    const under = over !== null && (l.deep > over || l.loose);
    if (under) keep(l);
    over = under ? (l.changed ? Math.min(over, l.deep) : over) : l.changed ? l.deep : null;
  }
  for (const l of full.reverse()) if (l.changed || l.deep < below) { keep(l); below = l.loose ? 1 : l.deep; }
  let group = null;
  for (const b of bits) if (open.has(b)) group = null; else if (group) group.push(b); else folds.push((group = [b]));
  return folds.filter((g) => g.length >= FOLDS);
}

// ---- What stands on the page.
const label = (how) => `<small class="${how === "stays" ? "sr" : "how"}">${SAYS[how]} </small>`;
/** Words that change inside of a line. The blanks around them are no change. */
const inLine = ({ how, text }) => { const words = text.trim(), at = text.indexOf(words); return `${written(text.slice(0, at))}${words && `<${TAG[how]}>${label(how)}${written(words)}</${TAG[how]}>`}${written(text.slice(at + words.length))}`; };
/** The headings that a part stands under. A heading can have any name, so the page's own words for one without a name look unlike a name. */
const place = (names) => names.map((name, k) => `${k ? `${icon("go")}<span class="sr">, and under it </span>` : ""}${name.trim() ? `<b>${written(name)}</b>` : "<i>a heading without words</i>"}`).join("");
const standsAt = (names) => (names.length ? `under ${place(names)}` : "before the first heading");
const WHOLE = { in: "A new part", out: "The whole part goes out" };

function partOf(ui, key, { under, how, was, pieces }) {
  const lines = linesOf(pieces, ui.room === "phone" ? 50 : 110), held = new Map(), out = [], whole = TAG[how] ? how : null;
  foldsOf(lines, was !== null).forEach((bits, n) => {
    const id = `${key}.${n}`, shown = ui.open.has(id), says = shown ? "Show Less" : `Show ${bits.some((b) => b.row) ? "About " : ""}${bits.length} Lines That Stay`;
    const button = `<button type="button" class="btn plain small unfold" data-key="u${esc(id)}" data-do="${shown ? "shut" : "open"}" data-open="${esc(id)}" aria-expanded="${shown}">${says}</button>`;
    bits.forEach((b, k) => held.set(b, { shown, button: k ? "" : button }));
  });
  let said = null, gap = "";
  /** What changes in the same way, line after line, stands as one block. */
  const put = (kind, html) => {
    const last = out.at(-1);
    if (kind && last?.kind === kind) last.html += gap + html;
    else out.push({ kind: null, html: gap }, { kind, html });
    gap = "";
  };
  put(whole, `<h3>${under.length ? place(under) : "<i>Before the first heading</i>"}${whole ? `<small> ${WHOLE[how]}</small>` : ""}</h3>`);
  if (was) put("moved", `<p>This part stood ${standsAt(was)}. With a yes it stands ${standsAt(under)}.</p>`);
  if (lines.every((l) => l.empty)) put(whole, `<p class="note">This heading has no words of its own.</p>`);
  for (const l of lines) {
    if (l.empty) { gap += "<p></p>"; continue; }
    const kind = l.bits.every((b) => b.how === l.bits[0].how) ? TAG[l.bits[0].how] && l.bits[0].how : null, [, blank, item] = ITEM.exec(l.bits[0].text);
    let html = "";
    const end = () => { if (html) put(kind, `<p${item ? ` class="item" style="--deep:${Math.min(blank.length, 16)}"` : ""}>${html}</p>`); html = ""; };
    for (const b of l.bits) {
      const fold = held.get(b);
      if (fold?.button) { if (!fold.shown) end(); put(null, fold.button); }
      if (fold && !fold.shown) { gap = ""; continue; }
      html += kind ? written(b.text) : b.how !== "stays" ? inLine(b) : `${said === "stays" ? "" : label("stays")}${written(b.text)}`;
      said = b.how;
    }
    end();
  }
  return `<div class="part" data-key="p${esc(key)}">${out.map(({ kind, html }) => (kind ? `<${TAG[kind] ?? "div"} class="block">${label(kind)}${html}</${TAG[kind] ?? "div"}>` : html)).join("")}</div>`;
}

/** Whether a comparison has all that changes. Without a part and without a word of SIA's about that, nobody can say so. */
export const isEnough = ({ says, whole, parts }) => whole && says.length + parts.length > 0;
/** One comparison: what SIA says of it, and then its parts. */
export function comparisonOf(ui, key, x) {
  const says = x.says.length || isEnough(x) ? x.says : ["This comparison is not enough. Read the whole new text."];
  return says.map((text) => (isEnough(x) && !x.parts.length ? `<p>${written(text)}</p>` : `<p class="wrong care">${icon("failed")}<span>${written(text)}</span></p>`)).join("") + x.parts.map((p, k) => partOf(ui, `${key}.${x.of}.${k}`, p)).join("");
}
