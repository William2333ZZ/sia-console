// Four texts of SIA's agents that have a form, so that a page can use their parts: a question and the change note of a review, whose forms
// SIA's sia/kickoff.py asks for, and the findings of a review and an issue that SIA proposes, which SIA puts together itself. What a text
// does not say in its form is not known, and is never read out of its other words.

const BORDER = /^│ ?/; // SIA starts each line of an agent's with it, in the inbox
const HEADING = /^#{1,6}\s+(.*)$/;
const joined = (lines) => lines.join("\n").trim();
const orNull = (text) => text || null;

/**
 * The lines of a question, and SIA's own around them: why it asks, and what an answer does. SIA's title is not among them, nor the line
 * right before the question, which only announces it. They are told apart only where SIA says that it marked an agent's: an agent can
 * write the border too.
 */
function voicesIn({ text, marked }) {
  const lines = text.split("\n"), theirs = (l) => marked && BORDER.test(l), from = lines.findIndex(theirs);
  const said = lines.filter(theirs).map((l) => l.replace(BORDER, ""));
  return said.some((l) => l.trim()) ? { said, own: lines.filter((l, i) => i > 0 && i !== from - 1 && l.trim() && !theirs(l)) } : { said: lines, own: [] };
}

/** The choices: the "- " lines right after `Choices:`, each with the lines set in below it. null without that form. */
function choicesIn(lines) {
  const at = lines.findLastIndex((l) => /^Choices:\s*$/.test(l));
  if (at < 0) return null;
  const options = [];
  let end = at + 1;
  for (; end < lines.length; end++) {
    const [line, mark] = [lines[end], /^- +(?=\S)/.exec(lines[end])];
    if (mark) options.push(line.slice(mark[0].length).trim());
    else if (options.length && /^\s+\S/.test(line)) options.push(`${options.pop()} ${line.trim()}`);
    else if (line.trim()) break;
  }
  return options.length ? { options, before: lines.slice(0, at), after: lines.slice(end) } : null;
}

/** The question itself, the first paragraph or only its first question, and what stands after it. */
function split(lines) {
  let from = lines.findIndex((l) => l.trim() && !HEADING.test(l));
  if (from < 0) from = 0;
  const ends = lines.findIndex((l, i) => i > from && (!l.trim() || l.startsWith("Why: "))); // the second is how SIA's picking writes one
  const first = joined(lines.slice(from, ends < 0 ? undefined : ends));
  const rest = ends < 0 ? "" : joined(lines.slice(ends));
  const mark = /\?(?=\s)/.exec(first);
  return mark ? [first.slice(0, mark.index + 1), joined([first.slice(mark.index + 1).trim(), "", rest])] : [first, rest];
}

/**
 * A question of the inbox: { text, why, options, lean, whole, own }. `lean` is what the agent would take, the first of its choices, and
 * `whole` is all of its words. Without an agent's words in it, the text is SIA's first line. A question that gives no choices has none:
 * options is []. `own` is what SIA itself says around it, line by line.
 */
export function questionOf(item) {
  const { said, own } = voicesIn(item);
  const choices = choicesIn(said);
  const [text, why] = split(choices?.before ?? said);
  return { text: text || `Item ${item.n}`, why: orNull(joined([why, "", ...(choices?.after ?? [])])), options: choices?.options ?? [], lean: choices?.options[0] ?? null, whole: joined(said), own };
}

const SWAP = /^(Taken out|Put in)(?: under “(.*)”)?$/;
/** What the change of an approved Order takes out and puts in, as SIA compares the two texts itself: { changes: [{ under, out, put }], parts }, the parts without it. */
function changesIn(all) {
  const changes = [], parts = [];
  for (const part of all) {
    const [, says, under = null] = SWAP.exec(part.title) ?? [], last = changes.at(-1);
    if (!says) parts.push(part);
    else if (says === "Put in" && last?.put === null && last.under === under) last.put = part.text;
    else changes.push({ under, out: null, put: null, [says === "Put in" ? "put" : "out"]: part.text });
  }
  return { changes, parts };
}

const SAYS_MARKED = /\s*The text with a border [^│]*$/;
/**
 * A request of the inbox, which takes a yes or a no: { why, changes, parts, whole, own }. SIA begins with why it asks, and what a yes and a no do,
 * up to the first empty line. Then it announces each text of an agent's in the line before it: that is a part, { title, text }. `changes` is
 * what a change takes out and puts in, for each heading; [] where SIA does not say it. `own` is all that SIA says itself, without its own
 * headings, and `whole` all of the agents' words. `why` is the part that SIA announces as the reason, or else the one that the
 * first part has in its form, and it is not in the parts again. A request without an agent's words is `why` as it is, and so is one where
 * SIA did not mark them.
 */
export function requestOf({ text, marked }) {
  const cut = marked ? text.indexOf("\n\n") : -1;
  if (cut < 0) return { why: text, changes: [], parts: [], whole: text, own: [] };
  const own = text.slice(0, cut).split("\n"), body = text.slice(cut + 2), lines = body.split("\n"), found = [], theirs = (k) => k in lines && BORDER.test(lines[k]);
  lines.forEach((l, k) => {
    const says = l.replace(SAYS_MARKED, "").trim();
    if (theirs(k)) { if (!found.length) found.push({ title: null, lines: [] }); found.at(-1).lines.push(l.replace(BORDER, "")); }
    else if (says && theirs(k + 1)) found.push({ title: says.replace(/[.:]$/, ""), lines: [] });
    else if (says && !says.endsWith(":")) own.push(says);
    else found.at(-1)?.lines.push("");
  });
  if (!found.length) return { why: body, changes: [], parts: [], whole: body, own: text.slice(0, cut).split("\n") };
  const { changes, parts } = changesIn(found.map((x) => ({ title: x.title, text: joined(x.lines) }))), whole = parts.map((x) => x.text).join("\n\n");
  if (/^Why /.test(parts[0].title)) return { why: orNull(parts[0].text), changes, parts: parts.slice(1), whole, own };
  const { why, rest } = proposalOf(parts[0].text);
  return { why, changes, parts: [{ ...parts[0], text: rest }, ...parts.slice(1)], whole, own };
}

/** A text around one of its headings: [the lines before it, the lines under it, the lines after those], or null without it. */
function around(text, name) {
  const lines = text.split("\n");
  const at = lines.findIndex((l) => HEADING.exec(l)?.[1].trim().toLowerCase() === name.toLowerCase());
  if (at < 0) return null;
  const level = /^#+/.exec(lines[at])[0].length;
  const end = lines.findIndex((l, i) => i > at && HEADING.test(l) && /^#+/.exec(l)[0].length <= level);
  return [lines.slice(0, at), lines.slice(at + 1, end < 0 ? undefined : end), end < 0 ? [] : lines.slice(end)];
}
/** The lines under a heading of the note, or null without it. */
const section = (note, name) => around(note, name)?.[1] ?? null;
const firstLine = (lines) => lines?.map((l) => l.trim()).find((l) => l && !HEADING.test(l))?.replace(/^[-*+] +/, "") ?? null;

const COUNT = "(\\d{1,3}(?:,\\d{3})+|\\d+)";
const figure = (text) => (/^no/i.test(text) ? 0 : Number(text.replaceAll(",", "")));

/** The numbers of tests in the first line under "What ran": { passed, added, failed, names }, or null when it does not plainly say how many passed. */
function testsIn(line) {
  const passed = [...line.matchAll(new RegExp(`(?<![\\d.,])${COUNT} (?:tests? )?(?:have )?pass(?:ed)?\\b`, "g"))];
  if (passed.length !== 1 || /\b(?:not|of(?: the| all)?) \d|n't\b/.test(line)) return null; // "615 of 616", or two counts: which one is it?
  const added = [...line.matchAll(new RegExp(`(?<![\\d.,])(${COUNT}|none|no)(?: tests?)?(?: of (?:them|these|which))?(?: (?:is|are|was|were))? new\\b`, "gi"))];
  const failed = [...line.matchAll(new RegExp(`(?<![\\d.,])${COUNT}(?: tests?)? failed\\b`, "g"))];
  const one = (found) => (found.length === 1 ? figure(found[0][1]) : null);
  return { passed: one(passed), added: one(added), failed: one(failed), names: null };
}

const NOTHING = /^(?:[-*+] +)?(?:nothing|none)(?: else)?(?: was (?:left out|left undone|skipped))?(?:[.,:;] (?:all|everything)(?: of it)? (?:was|is) done)?\.?$/i;

/**
 * What a change note says: { says, tests, try, care, note }. `try` is how a person can see it for themselves. `care` is what did not run
 * or was not done; "" when the note says that it is nothing. SIA's own notes have the one heading, those of a project the other.
 */
export function noteOf(note) {
  if (!note) return { says: null, tests: null, try: null, care: null, note: null };
  const under = (name) => orNull(joined(section(note, name) ?? []));
  const ran = firstLine(section(note, "What ran"));
  const left = [under("What did not run"), under("What was not done")].filter(Boolean);
  return { says: firstLine(section(note, "What changed")), tests: ran && testsIn(ran), try: under("How to try it"), care: left.length ? left.filter((text) => !NOTHING.test(text)).join("\n\n") : null, note };
}

/** An issue that SIA proposed: { why, rest }, the reason that it begins with and the text without it. `why` is null when it gives none. A "Why" further down is of another issue, which the text copies in. */
export function proposalOf(text) {
  const [before, why, after] = around(text ?? "", "Why") ?? [[], [], []];
  return joined(why) && !joined(before) ? { why: joined(why), rest: joined(after) } : { why: null, rest: text };
}

const COPY = /^## Order (?:\u8349\u7a3f\u539f\u6587|draft \(original\))\s*$/; // SIA wrote it in Chinese first, and those issues are still there
/**
 * SIA ends the text of an issue that it proposed with its own draft, as data for its programs: { text, copy }, the text without it, and the
 * draft. `copy` is null where there is none. A later change to the text is not in it.
 */
export function copyOf(whole) {
  const lines = (whole ?? "").trimEnd().split("\n"), at = lines.findLastIndex((l) => COPY.test(l));
  return at < 0 || lines[at + 1] !== "```json" || lines.at(-1) !== "```" ? { text: whole, copy: null } : { text: joined(lines.slice(0, at)), copy: joined(lines.slice(at + 2, -1)) };
}

/**
 * What a reviewer found beside its Order. SIA files all of it as one issue: "1. ", the finding in one line, its text, an empty line, "2. "
 * and so on. Returns the findings without their texts; [] for a text of another form.
 */
export function findingsOf(text) {
  const lines = text.split("\n");
  const found = [];
  lines.forEach((line, i) => {
    const [, n, finding] = /^(\d+)\. +(\S.*)$/.exec(line) ?? [];
    if (Number(n) === found.length + 1 && !lines[i - 1]?.trim()) found.push(finding.trim()); // a list inside a text has no empty lines
  });
  return lines[0].startsWith("1. ") ? found : [];
}
