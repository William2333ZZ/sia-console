// SIA's inbox, read from `sia inbox --json` and checked once, here. The printed inbox is never taken apart: in it, what an
// agent wrote in a question can look like another item.
import { createHash } from "node:crypto";
import { OLD_SIA } from "../src/waiting.js";
import { runSia } from "./sia.js";

const PRINTED_MAX = 20000;
const REFUSED_BY_OLD_SIA = /unrecognized arguments: --json$/;

const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const text = (v) => typeof v === "string";
const textOrNull = (v) => v === null || text(v);
const number = (v) => Number.isSafeInteger(v) && v >= 0;
const maybe = (is) => (v) => v === undefined || is(v);
const listOf = (shape) => (v) => Array.isArray(v) && v.every((x) => fits(x, shape));
const fits = (v, shape) => isObj(v) && Object.entries(shape).every(([key, is]) => is(v[key]));

const INBOX = {
  items: listOf({ number, kind: text, run: textOrNull, order: textOrNull, about: text, text, triage: text, approval: maybe(textOrNull), damaged: maybe((v) => typeof v === "boolean") }),
  decided: listOf({ number, order: textOrNull, run: textOrNull, decision: text, about: text, rule: text }),
  handed_up: listOf({ number, at: text, by: text, text }),
  approved_past_screen: listOf({ order: text, title: text, hits: listOf({ kind: text, text }) }),
};

/** Stands for what the page showed: everything SIA says about one item, or an Order's [title, text]. A click carries it back, so that it counts only for that. */
export const digestOf = (shown) => createHash("sha256").update(JSON.stringify(shown)).digest("hex");

/**
 * What waits, newest first: { items: [{ n, kind, approval, run, order, about, text, triage, marked, damaged, digest }], decided, handedUp, pastScreen }.
 * `approval` is what an approval is for, in SIA's own word: "order", "follow_up" and others; null for a question, and from a SIA that does not say it.
 * `damaged` is a record that SIA could not read. It comes before the others, because SIA may take no answer until it is repaired.
 * A SIA that does not say so of its items gives one of them away by the number 0.
 * From a SIA without `--json`: { old: true, printed }, with nothing in it that can be answered from the page.
 * Throws when SIA fails or answers with something else. `sia` is { bin, home, env }.
 */
export async function readInbox(sia) {
  let out;
  try {
    out = await runSia({ ...sia, args: ["inbox", "--json"] });
  } catch (e) {
    if (!REFUSED_BY_OLD_SIA.test(e.message)) throw e;
    return { old: true, printed: (await runSia({ ...sia, args: ["inbox"] })).slice(0, PRINTED_MAX) };
  }
  let inbox = null;
  try {
    inbox = JSON.parse(out);
  } catch {}
  if (!fits(inbox, INBOX)) throw new Error("sia inbox --json answered with something this console cannot read. Update the console.");
  return {
    items: inbox.items.map((it) => ({ n: it.number, kind: it.kind, approval: it.approval ?? null, run: it.run, order: it.order, about: it.about, text: it.text, triage: it.triage, marked: it.marked === true, damaged: it.damaged ?? it.number === 0, digest: digestOf(it) })).sort((a, b) => b.damaged - a.damaged || b.n - a.n),
    decided: inbox.decided,
    handedUp: inbox.handed_up,
    pastScreen: inbox.approved_past_screen,
  };
}

/** Why a click on item `n` cannot count, or null when the item still is what the page showed. */
export function clickProblem(inbox, { n, digest }) {
  if (inbox.old) return OLD_SIA;
  const item = inbox.items.find((it) => it.n === n);
  if (!item) return `Item ${n} no longer waits for you. Nothing was sent.`;
  if (item.damaged) return "SIA could not read this item, so it takes no answer. Nothing was sent.";
  return item.digest === digest ? null : `Item ${n} is not what this page showed. Nothing was sent; read it again below.`;
}
