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

/** Without a title that only says that it is a question, which the page says itself. */
const untitled = (lines) => { const at = lines.findIndex((l) => l.trim()); return /^#+\s+questions?\s*[:.]?\s*$/i.test(lines[at]) ? lines.slice(at + 1) : lines; };

/** How a question begins, and what stands after that. It begins with its title, or else with its first paragraph or only the first question in it. */
function split(lines) {
  const from = Math.max(0, lines.findIndex((l) => l.trim())), title = HEADING.exec(lines[from]);
  if (title) return [title[1].trim(), joined(lines.slice(from + 1))];
  const ends = lines.findIndex((l, i) => i > from && (!l.trim() || l.startsWith("Why: "))); // the second is how SIA's picking writes one
  const first = joined(lines.slice(from, ends < 0 ? undefined : ends));
  const rest = ends < 0 ? "" : joined(lines.slice(ends));
  const mark = /\?(?=\s)/.exec(first);
  return mark ? [first.slice(0, mark.index + 1), joined([first.slice(mark.index + 1).trim(), "", rest])] : [first, rest];
}

/**
 * A question of the inbox: { text, why, options, whole, own }. `whole` is all of the agent's words. Without any in it, the text is SIA's
 * first line. A question that gives no choices has none: options is []. Which one the agent would take is not known, unless its words say
 * so. `own` is what SIA itself says around it, line by line.
 */
export function questionOf(item) {
  const voices = voicesIn(item), said = untitled(voices.said), choices = choicesIn(said);
  const [text, why] = split(choices?.before ?? said);
  return { text: text || `Item ${item.n}`, why: orNull(joined([why, "", ...(choices?.after ?? [])])), options: choices?.options ?? [], whole: joined(said), own: voices.own };
}

const SAYS_MARKED = /\s*The text with a border [^│]*$/;
/**
 * A request of the inbox, which takes a yes or a no: { why, parts, whole, own }. SIA begins with why it asks, and what a yes and a no do, up
 * to the first empty line. Then it announces each text of an agent's in the line before it: that is a part, { title, text }. `own` is all
 * that SIA says itself, without its own headings, and `whole` all of the agents' words. `why` is the part that SIA announces as the reason,
 * or else the one that the first part has in its form, and it is not in the parts again. A request without an agent's words is `why` as it
 * is, and so is one where SIA did not mark them.
 */
export function requestOf({ text, marked }) {
  const cut = marked ? text.indexOf("\n\n") : -1;
  if (cut < 0) return { why: text, parts: [], whole: text, own: [] };
  const own = text.slice(0, cut).split("\n"), body = text.slice(cut + 2), lines = body.split("\n"), found = [], theirs = (k) => k in lines && BORDER.test(lines[k]);
  lines.forEach((l, k) => {
    const says = l.replace(SAYS_MARKED, "").trim();
    if (theirs(k)) { if (!found.length) found.push({ title: null, lines: [] }); found.at(-1).lines.push(l.replace(BORDER, "")); }
    else if (says && theirs(k + 1)) found.push({ title: says.replace(/[.:]$/, ""), lines: [] });
    else if (says && !says.endsWith(":")) own.push(says);
    else found.at(-1)?.lines.push("");
  });
  if (!found.length) return { why: body, parts: [], whole: body, own: text.slice(0, cut).split("\n") };
  const parts = found.map((x) => ({ title: x.title, text: joined(x.lines) })), whole = parts.map((x) => x.text).join("\n\n");
  if (/^Why /.test(parts[0].title)) return { why: orNull(parts[0].text), parts: parts.slice(1), whole, own };
  const { why, rest } = proposalOf(parts[0].text);
  return { why, parts: [{ ...parts[0], text: rest }, ...parts.slice(1)], whole, own };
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

/** The words that nothing was left out, and the reason that may follow them. */
const NOTHING = /^(?:[-*+] +)?(?:nothing|none)(?: else)?(?: was (?:left out|left undone|skipped))?(?:\.?|[.,:;] (?<why>[^\n]+(?:\n(?![-*+] |\d+\. )[^\n]+)*))$/i;
/** A reason with one of these words may name something that was left out after all. */
const TAKES_BACK = /\b(?:but|except|however|only|apart|besides|although|though|yet|still|not|cannot|without|no|never|later|skipped|missing|failed)\b|n't\b/i;
const leftNothing = (text) => { const said = NOTHING.exec(text); return said !== null && !TAKES_BACK.test(said.groups.why ?? ""); };

/**
 * What a change note says: { says, tests, try, care, note }. `try` is how a person can see it for themselves. `care` is what did not run
 * or was not done; "" when the note says that it is nothing. SIA's own notes have the one heading, those of a project the other.
 */
export function noteOf(note) {
  if (!note) return { says: null, tests: null, try: null, care: null, note: null };
  const under = (name) => orNull(joined(section(note, name) ?? []));
  const ran = firstLine(section(note, "What ran"));
  const left = [under("What did not run"), under("What was not done")].filter(Boolean);
  return { says: firstLine(section(note, "What changed")), tests: ran && testsIn(ran), try: under("How to try it"), care: left.length ? left.filter((text) => !leftNothing(text)).join("\n\n") : null, note };
}

// A yes can have a note, and so can another try. SIA puts it at the end of the text, in a section of its own with a sentence around it for its stations (kernel/desks.py, with_note).
// One that stands before other text came with that text, as a part of an older issue does.
const LAST_NOTE = /\n*^## Note from the approval\n\n((?:(?!^## Note from the approval$)[\s\S])+?)\n\n\((The decision maker|SIA) wrote this when approving the Order\.[^\n]*\)\s*(?![\s\S])/m;
/** The text of an issue that had a yes without these notes, and the notes in the order they came: { text, notes: [{ by: "you" | "sia", says }] }. Before a yes nobody added any. */
export function notesIn(body) {
  const notes = [];
  let text = String(body ?? "").replace(/\r\n/g, "\n"); // as GitHub's editor ends a line
  for (let last; (last = LAST_NOTE.exec(text)); text = text.slice(0, last.index)) notes.unshift({ by: last[2] === "SIA" ? "sia" : "you", says: last[1] });
  return { text, notes };
}

/** An issue that SIA proposed: { why, rest }, the reason that it begins with and the text without it. `why` is null when it gives none. A "Why" further down is of another issue, which the text copies in. */
export function proposalOf(text) {
  const [before, why, after] = around(text ?? "", "Why") ?? [[], [], []];
  return joined(why) && !joined(before) ? { why: joined(why), rest: joined(after) } : { why: null, rest: text };
}

/** Which condition of SIA's own goal it says that it serves, such as "B1.6": in the Kernel's words of now, and of before. null: none. */
export const servesOf = (text) => /^(?:The draft says that it serves condition (B\d+\.\d+) of SIA's goal\.|Serves: (B\d+\.\d+))$/m.exec(text ?? "")?.slice(1).find(Boolean) ?? null;

const COPY = /^## Order (?:\u8349\u7a3f\u539f\u6587|draft \(original\))\s*$/; // SIA wrote it in Chinese first, and those issues are still there
/**
 * SIA ends the text of an issue that it proposed with its own draft, as data for its programs: { text, copy }, the text without it, and the
 * draft. `copy` is null where there is none. A later change to the text is not in it. Nobody has to read the copy, so it is one only when all of
 * it is data: no other words can stand there out of sight.
 */
export function copyOf(whole) {
  const lines = (whole ?? "").trimEnd().split("\n"), at = lines.findLastIndex((l) => COPY.test(l)), copy = joined(lines.slice(at + 2, -1));
  return at >= 0 && lines[at + 1] === "```json" && lines.at(-1) === "```" && isData(copy) ? { text: joined(lines.slice(0, at)), copy } : { text: whole, copy: null };
}
function isData(text) {
  try { return text.startsWith("{") && Boolean(JSON.parse(text)); } catch { return false; }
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
