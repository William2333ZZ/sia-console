// What a request changes in an approved Order: both texts in one, line by line, as SIA compared them. Only SIA says which lines may fold, and
// nothing here judges a line. The words in the lines are an agent's and stand as they were written; what the page says of them has a frame.
import { esc, icon, many } from "./parts.js";

export const TOLD = { out: ["del", "Taken out"], in: ["ins", "Put in"] };
/** A button takes as much room as so many lines. */
const FEW = 3;

/** What nobody can see, what turns the signs after it around, and what draws a line through a sign, a frame around it or into the lines beside it. */
const UNSEEN = /(?![ \t])[\p{C}\p{Z}\p{Default_Ignorable_Code_Point}\p{Me}\u2800\u0334-\u0338\u20d0-\u20f0]|(?<=\p{M}{3})\p{M}/gu;
/** An agent's text as it was written, with a name for each sign in it that nobody can see. */
export const written = (text) => esc(text).replace(UNSEEN, (c) => `<code class="sign">U+${c.codePointAt(0).toString(16).toUpperCase().padStart(4, "0")}</code>`);
/** Words that change. Where there are only blanks, or none at all, the page says so. */
const changed = (text) => {
  if (/[^ \t]/.test(text)) return written(text);
  const tabs = text.split("\t").length - 1, blanks = text.length - tabs, says = [tabs && many(tabs, "tab"), blanks && many(blanks, "blank")].filter(Boolean).join(", ");
  return `<small class="sign">${says || "empty line"}</small>${text && `<span class="gap">${esc(text)}</span>`}`;
};
const label = (how) => `<small class="how">${TOLD[how][1]} </small>`, STAYS = `<small class="sr">Stays </small>`;

const HEADING = /^#{1,6}(?:[ \t]|$)/, ITEM = /^([ \t]*)(?:[-*+]|\d{1,9}[.)])[ \t]/;
function row(pieces, html) {
  const text = pieces.map((x) => x.text).join(""), item = ITEM.exec(text);
  return HEADING.test(text) ? `<h3>${html}</h3>` : `<p${item ? ` class="item" style="--deep:${Math.min(item[1].length, 16)}"` : ""}>${html}</p>`;
}
const whole = (draw) => ({ pieces }) => row(pieces, draw(pieces.map((x) => x.text).join("")));
const mixed = ({ pieces }) => row(pieces, pieces.map(({ how, text }) => (TOLD[how] ? `<${TOLD[how][0]}>${label(how)}${changed(text)}</${TOLD[how][0]}>` : `${STAYS}${written(text)}`)).join(""));

const kindOf = ({ far, pieces: [{ how }, ...rest] }) => (rest.some((x) => x.how !== how) ? "mixed" : how === "stays" && far ? "far" : how);
/** Lines of one kind that stand together are one block. */
function linesOf(ui, key, lines) {
  const blocks = [];
  for (const line of lines) { const kind = kindOf(line); if (blocks.at(-1)?.kind === kind) blocks.at(-1).lines.push(line); else blocks.push({ kind, lines: [line] }); }
  return `<div class="lines">${blocks.map(({ kind, lines }, n) => {
    if (kind === "mixed") return lines.map(mixed).join("");
    if (TOLD[kind]) return `<${TOLD[kind][0]} class="block">${label(kind)}${lines.map(whole(changed)).join("")}</${TOLD[kind][0]}>`;
    const all = () => STAYS + lines.map(whole(written)).join(""), id = esc(`${key}.${n}`), open = ui.open.has(`${key}.${n}`);
    if (kind !== "far" || lines.length <= FEW) return all();
    return `<button type="button" class="btn plain small unfold" data-key="u${id}" data-do="${open ? "shut" : "open"}" data-open="${id}" aria-expanded="${open}">${open ? "Show Less" : `Show ${lines.length} Lines That Stay`}</button>${open ? all() : ""}`;
  }).join("")}</div>`;
}

/** One comparison: what SIA says of it, and then its lines. */
export const comparisonOf = (ui, key, { says, lines }) => says.map((text) => `<p class="wrong care">${icon("failed")}<span>${written(text)}</span></p>`).join("") + (lines.length ? linesOf(ui, key, lines) : "");
