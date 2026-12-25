// SIA's inbox, read from `sia inbox --json` and checked once, here. The printed inbox is never taken apart: in it, what an
// agent wrote in a question can look like another item.
import { createHash } from "node:crypto";
import { OLD_SIA } from "../src/waiting.js";
import { runSia } from "./sia.js";

const REFUSED_BY_OLD_SIA = /unrecognized arguments: --json$/;

const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const text = (v) => typeof v === "string";
const textOrNull = (v) => v === null || text(v);
const number = (v) => Number.isSafeInteger(v) && v >= 0;
const maybe = (is) => (v) => v === undefined || is(v);
const listOf = (shape) => (v) => Array.isArray(v) && v.every((x) => fits(x, shape));
const fits = (v, shape) => isObj(v) && Object.entries(shape).every(([key, is]) => is(v[key]));

const yesOrNo = (v) => typeof v === "boolean", texts = (v) => Array.isArray(v) && v.every(text);
const oneOf = (...all) => (v) => all.includes(v), how = oneOf("stays", "out", "in");
/** What a request changes in an approved Order: SIA's comparison with the text that was approved, and with the one that stands there now when that is another one. */
const compared = listOf({ of: oneOf("approved", "now"), says: texts, whole: yesOrNo, parts: listOf({ under: texts, how, was: (v) => v === null || texts(v), pieces: listOf({ how, text }) }) });
const INBOX = {
  items: listOf({ number, kind: text, run: textOrNull, order: textOrNull, about: text, text, triage: text, approval: maybe(textOrNull), damaged: maybe(yesOrNo), change: maybe((v) => v === null || (compared(v) && v.length > 0)) }),
  handed_up: listOf({ number, at: text, by: text, text }),
};

/** Stands for what the page showed: everything SIA says about one item, or an Order's [title, text]. A click carries it back, so that it counts only for that. */
export const digestOf = (shown) => createHash("sha256").update(JSON.stringify(shown)).digest("hex");

/**
 * What waits, newest first: { items: [{ n, kind, approval, run, order, about, text, change, triage, marked, damaged, digest }], handedUp }.
 * `approval` is what an approval is for, in SIA's own word: "order", "follow_up" and others; null for a question, and from a SIA that does not say it.
 * `change` is what a request to change an Order does to its text, as `compared`; null for the others, and from a SIA that does not say it.
 * `damaged` is a record that SIA could not read. It comes before the others, because SIA may take no answer until it is repaired.
 * A SIA that does not say so of its items gives one of them away by the number 0.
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
