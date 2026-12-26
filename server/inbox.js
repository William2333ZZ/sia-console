// SIA's inbox, read from `sia inbox --json` and checked once, here. The printed inbox is never taken apart: in it, what an
// agent wrote in a question can look like another item.
import { createHash } from "node:crypto";
import { OLD_SIA } from "../src/waiting.js";
import { fits, listOf, maybe, number, oneOf, some, text, textOrNull, texts, yesOrNo } from "./shape.js";
import { runSia } from "./sia.js";

const REFUSED_BY_OLD_SIA = /unrecognized arguments: --json$/;

/** One line of an Order, by the words in it that stay, go out or come in. One that may fold has only words that stay, and only an empty line has an empty piece. */
const pieces = some(listOf({ how: oneOf("stays", "out", "in"), text: (v) => text(v) && !/[\r\n]/.test(v) }));
const line = (v) => fits(v, { far: yesOrNo, pieces }) && (!v.far || v.pieces.every((x) => x.how === "stays")) && (v.pieces.length === 1 || v.pieces.every((x) => x.text));
/** What a request changes in an approved Order: SIA's comparison with the text that was approved, and with the one that stands there now when that is another one. Without lines it says why. */
const compared = (v) => fits(v, { of: oneOf("approved", "now"), says: texts, lines: (all) => Array.isArray(all) && all.every(line) }) && v.says.length + v.lines.length > 0;
const INBOX = {
  items: listOf({ number, kind: text, run: textOrNull, order: textOrNull, about: text, text, triage: text, approval: maybe(textOrNull), damaged: maybe(yesOrNo), change: maybe((v) => v === null || some((all) => Array.isArray(all) && all.every(compared))(v)) }),
  handed_up: listOf({ number, at: text, by: text, text }),
};
/** An advice is a hint. One that is not understood, or gives no reason, counts as none, and what waits for the person is told all the same. */
const isAdvice = (v) => fits(v, { item: (n) => n === null || number(n), order: textOrNull, answer: oneOf("yes", "no"), why: (t) => text(t) && t.trim() !== "", alone: text, at: text }) && (v.item !== null || v.order !== null);

/** Stands for what the page showed: everything SIA says about one item, or an Order's [title, text]. A click carries it back, so that it counts only for that. */
export const digestOf = (shown) => createHash("sha256").update(JSON.stringify(shown)).digest("hex");

/**
 * What waits, newest first: { items: [{ n, kind, approval, run, order, about, text, change, triage, marked, damaged, digest }], handedUp, advice }.
 * `approval` is what an approval is for, in SIA's own word: "order", "follow_up" and others; null for a question, and from a SIA that does not say it.
 * `change` is what a request to change an Order does to its text, as `compared`; null for the others, and from a SIA that does not say it.
 * `damaged` is a record that SIA could not read. It comes before the others, because SIA may take no answer until it is repaired.
 * A SIA that does not say so of its items gives one of them away by the number 0.
 * `advice` is what SIA would answer: [{ item, order, answer, why, alone, at }], as SIA gives it, without what `isAdvice` leaves out, and [] from a SIA
 * that gives none. It is in no digest, so a click still counts when SIA changes its mind.
 * From a SIA without `--json`: { old: true }. Nothing of it can be answered from the page.
 * Throws when SIA fails or answers with something else. `sia` is { bin, home, env }.
 */
export async function readInbox(sia) {
  let out;
  try {
    out = await runSia({ ...sia, args: ["inbox", "--json"] });
  } catch (e) {
    if (!REFUSED_BY_OLD_SIA.test(e.message)) throw e;
    return { old: true };
  }
  let inbox = null;
  try {
    inbox = JSON.parse(out);
  } catch {}
  if (!fits(inbox, INBOX)) throw new Error("sia inbox --json answered with something this console cannot read. Update the console.");
  return {
    items: inbox.items.map((it) => ({ n: it.number, kind: it.kind, approval: it.approval ?? null, run: it.run, order: it.order, about: it.about, text: it.text, change: it.change ?? null, triage: it.triage, marked: it.marked === true, damaged: it.damaged ?? it.number === 0, digest: digestOf(it) })).sort((a, b) => b.damaged - a.damaged || b.n - a.n),
    handedUp: inbox.handed_up,
    advice: Array.isArray(inbox.advice) ? inbox.advice.filter(isAdvice) : [],
  };
}

/** Why a click on item `n` cannot count, or null when the item still is what the page showed. */
export function clickProblem(inbox, { n, digest }) {
  if (inbox.old) return OLD_SIA;
  const item = inbox.items.find((it) => it.n === n);
  if (!item) return `Item ${n} no longer waits for you. Nothing was sent.`;
  if (item.damaged) return "SIA could not read this item, so it takes no answer. Nothing was sent.";
  return item.digest === digest ? null : `Item ${n} is not what this page showed. Nothing was sent; read it again.`;
}
