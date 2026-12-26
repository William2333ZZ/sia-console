// What goes on at a station right now, in words: the steps that are under way and the ones that are over. No sentence says who does them.
// Pure functions, and no HTML.
import { and } from "./desk-issue.js";

/** Every kind of step: its words while it goes on and once it is over, what follows where it has no subject, and what stands before one. A kind
 *  without that has a subject that means nothing to a reader, such as the name of a tool. */
export const DOES = {
  reads: ["Reading", "Read", " a file", " "],
  changes: ["Changing", "Changed", " a file", " "],
  searches: ["Looking", "Looked", " through the files", " for "],
  runs: ["Running", "Ran", " a command", ": "],
  waits: ["Waiting", "Waited", " for a command", " for: "],
  guide: ["Reading", "Read", " the instructions"],
  other: ["Working", "Worked", " on it"],
};

const LONG = 36;
/** A long path without its first folders: the name of the file says the most. */
export function shortPath(path) {
  const parts = path.split("/");
  while (parts.length > 1 && parts.join("/").length + 2 > LONG) parts.shift();
  return path.length <= LONG || parts.length === path.split("/").length ? path : `…/${parts.join("/")}`;
}

const GLOB = /(^|\/)\*|\*\*/; // no regular expression begins with a star or has two together
/** Files by their names, as in "src/*.js". */
function filesLike(glob) {
  const parts = glob.split("/").filter((x) => !/^\**$/.test(x)), last = parts.at(-1);
  return !last ? [] : /\/\**$/.test(glob) ? [`files in ${last}`] : [last.includes("*") ? `files like ${last}` : last];
}
/** What of a regular expression is no text: a group that may be missing, one that looks around, letters behind a stroke, sets of characters, how often, and "anything". */
const SPECIAL = /\([^()]*\)[?*]|\(\?[a-z]*[:=!)]|\(\?<[=!]|\(\?P?<\w+>|\\x[\da-f]{2}|\\u[\da-f]{4}|\\[a-z\d]|\[\^?\]?(?:\\.|[^\]\\])*(?:\]|$)|\{\d*,?\d*\}|\.[*+?]+/gi;
const wordsIn = (pattern) => pattern.replace(/…$/, "").replace(SPECIAL, "\n").replace(/\\(.)/g, (_, c) => (/[-./ ]/.test(c) ? c : "\n")).split(/[\n|()^$*+?]+/)
  .map((x) => x.replace(/^[^\p{L}\p{N}_@#]+|[^\p{L}\p{N}_]+$/gu, "").replace(/\s+/g, " ")).filter((x) => /[\p{L}\p{N}]{3}|\p{Script=Han}/u.test(x));
/** What a search looks for, in a reader's words. [] where its pattern has none. */
const sought = (pattern) => (GLOB.test(pattern) ? filesLike(pattern) : wordsIn(pattern).map((x) => `“${x}”`));

/** The pattern of a search as it was written, where it says more than the words that said() makes of it. Else "". */
export const patternOf = ({ does, about }) => (does === "searches" && about.some((p) => !sought(p).some((x) => x.replace(/[“”]|^files like /g, "") === p.replace(/^(\*\*\/)+/, ""))) ? about.join(" ") : "");

const NAMES = { reads: (x) => [shortPath(x)], changes: (x) => [shortPath(x)], searches: sought };
/** A step in words, with `most` of its subjects by name: "Reading src/app.js and 1 more". `over`: "Read src/app.js and 1 more". */
export function said({ does, about }, { over = false, most = 1 } = {}) {
  const [goes, went, bare, before] = DOES[does], names = before ? [...new Set(about.flatMap(NAMES[does] ?? ((x) => [x])))] : [], more = names.length - most;
  return `${over ? went : goes}${names.length ? before + and([...names.slice(0, most), ...(more > 0 ? [`${more} more`] : [])]) : bare}`;
}
