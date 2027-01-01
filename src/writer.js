// SIA writes an issue from the person's words. The talk about it is one list, which the form has (`ask` in over.js) and SIA gets whole each time:
// { text } is what the person said, first the wish and then an answer or what should be different, { question } what SIA asked, and { title, body } its draft, as
// the person has changed it since. SIA adds the next entry, so the list of a form always ends with one of SIA's.
// While SIA writes, the form has `writes`: { id, at, text }, the name of the request, when it began and what the person said in it.

import { comesAfter, stepsIn, listed } from "./work.js";

const TALK_MAX = 20, TALK_BYTES = 60_000; // entries, and all of them together. SIA takes 20 and 64 KB
const LOOK_MS = 1500, LOOKS = 8; // how often it is asked for again, and how often in vain

const isDraft = (x) => x.title !== undefined;
/** The last draft of SIA's, or undefined. */
export const draftOf = (a) => a.talk?.findLast(isDraft);
/** The wish as the person has it, which is how a talk begins: their words, with the title and the lines that they wrote themselves. */
export function wishOf({ text, title, doneWhen }) {
  const lines = doneWhen?.filter((w) => w.trim()).map((w) => `- ${w.trim()}`) ?? [];
  return [text.trim(), title?.trim() && `In short: ${title.trim()}`, lines.length && `Done when:\n${lines.join("\n")}`].filter(Boolean).join("\n\n");
}
/** What SIA gets once the person says this: all that was said, and of its own drafts the last one. */
function whole(a, text) {
  const last = a.talk?.findLastIndex(isDraft);
  return [...(a.talk ?? []).filter((x, k) => !isDraft(x) || k === last), { text }];
}
/** Nothing can be said to SIA about it any more. The next talk begins with the wish as it is now (`anew`). */
export function isFull(a) {
  const talk = whole(a, a.reply?.trim() ?? "");
  return talk.length > TALK_MAX || new TextEncoder().encode(JSON.stringify(talk)).length > TALK_BYTES;
}
/**
 * What the person told SIA and its draft does not know of, or all of it where their own words are sent. An answer stands below its question. One that is on its way
 * counts, and with `inField` also what they write now.
 */
export function toldSia(a, inField = true) {
  const talk = [...(a.talk ?? []), { text: a.writes?.text ?? (inField ? a.reply?.trim() : "") }], from = a.own ? 0 : Math.max(0, talk.findLastIndex(isDraft));
  return talk.flatMap(({ text }, k) => (k > from && text ? [talk[k - 1].question?.replace(/^/gm, "> "), text] : [])).filter(Boolean).join("\n\n");
}
/** Everything that the person wrote and SIA's draft does not know of: a wish that is another one by now, and what they told SIA since. */
export const wroteSince = (a, inField = true) => [wishOf(a) !== a.talk[0].text && wishOf(a), toldSia(a, inField)].filter(Boolean).join("\n\n");
/** All that the person said about the wish, in their own words. */
export const ownWords = (a) => [a.text.trim(), toldSia({ ...a, own: true })].filter(Boolean).join("\n\n");
/** The same wish before anything of it was SIA's: what the person told it is part of their words now. */
export const anew = ({ id, project, line, title, doneWhen, ...a }) => ({ id, text: ownWords(a), project, line, title, doneWhen });

/**
 * What SIA says to a form that has `writes`: { question }, { title, body }, or { why } when nothing came of it. `first`: it does not have the request yet. The answer
 * to one from before is asked for by its id, as after a reload, or when the browser gave up on the request. `pause(ms)` ends after that long.
 */
export async function nextSaid({ ask, pause }, a, first) {
  const { id, text } = a.writes, looks = () => ask(`/api/write/${id}`);
  let next = first ? () => ask("/api/write", { body: { id, project: a.project, line: a.line?.name ?? null, talk: whole(a, text) } }) : looks;
  for (let lost = 0; lost < LOOKS; next = looks) {
    const res = await next().catch(() => null), said = await res?.json().catch(() => null);
    if (said && res.status !== 202) return said.error ? { why: said.error } : said;
    lost = said ? 0 : lost + 1;
    await pause(LOOK_MS);
  }
  return { why: "The page’s server does not answer. What SIA wrote did not get here." };
}

/** A draft of a next step says which issue it comes after and lists what is left of the wish, as the wish does. By the one the page finds the step, by the other the steps
 *  after it (work.js). `again`: the person has seen a draft before, and may have said since that they do not want the rest. */
function placed(said, wish, again) {
  if (!said.title) return said;
  const [sentence, words] = comesAfter(wish) ?? [], left = again ? [] : stepsIn(wish);
  return { ...said, body: [words && !said.body.includes(words) && sentence, said.body, left.length && !stepsIn(said.body).length && listed(left)].filter(Boolean).join("\n\n") };
}
/** Puts it into the form. When nothing came of it, the words that the person sent stay in their field. */
export function hears(a, said) {
  const { text } = a.writes, came = said.why === undefined;
  Object.assign(a, { writes: null, why: said.why ?? "" }, came && { talk: [...(a.talk ?? []), { text }, placed(said, a.text, a.talk?.some((x) => x.title))], reply: "" }, said.title && { own: false, changed: false });
}
