// Pure functions: what a click asks SIA for, and whether that may be handed to it. The server decides it once more, in server/commands.py; the
// same examples go to both in test/rules.test.js.
import { labelOf } from "./model.js";

export const TEXT_MAX = 8000;
export const TITLE_MAX = 200;
export const ORDER_BODY_MAX = 20000;
/** Which commands an item takes: an answer for a question, a verdict for an approval, none for a kind from a newer SIA. */
export const TAKES = { question: ["answer"], approval: ["accept", "reject"] };
/** A record that SIA could not read is shown, and takes nothing. */
export const takesOf = (item) => (item.damaged ? [] : labelOf(TAKES, item.kind, []));

const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const isNumber = (v) => Number.isSafeInteger(v) && v >= 0;
/** In characters, as the server counts them. JavaScript's own number counts an emoji as two. */
const lengthOf = (text) => [...text].length;
const isEmpty = (v) => v === undefined || v === null || (typeof v === "string" && !v.trim());
const ORDER = /^(?:[a-z0-9][a-z0-9-]*)?#[1-9]\d{0,8}$/;
/** A repository on GitHub, and the name of a project. Neither can pose as an option of a command. */
export const REPO = /^[A-Za-z0-9][A-Za-z0-9-]*\/[A-Za-z0-9._-]+$/;
export const PROJECT = /^[a-z0-9][a-z0-9-]*$/;

/** A word as a person has to type it in a shell. For the commands that a page shows; the console runs none through a shell. */
export const shellWord = (text) => (/^[\w./:@%+=~-]+$/.test(text) ? text : `'${text.replaceAll("'", `'\\''`)}'`);

/** null when the text may be handed to the command as one argument; otherwise why not. */
function textProblem(text, what) {
  if (typeof text !== "string" || !text.trim()) return `${what} is empty.`;
  if (lengthOf(text) > TEXT_MAX) return `${what} is too long (more than ${TEXT_MAX} characters).`;
  if (text.includes("\0")) return `${what} contains a character that cannot be passed on.`;
  if (text.startsWith("-")) return `${what} cannot start with "-": the command line would read it as an option.`;
  return null;
}
/** The person's own words may begin with a dash, as a list does: with a blank before it, it is no option. */
const asWords = (text) => (typeof text === "string" && text.startsWith("-") ? ` ${text}` : text);

/**
 * The fixed set of `sia` commands the console may run. Returns { args } (an argument list, to follow
 * `--home <home>`) or { error }. Numbers must be integers; text is one argument, never interpreted.
 */
export function siaCommand(action, body) {
  const b = isObj(body) ? body : {};
  const number = () => (isNumber(b.n) ? null : "The number must be a whole number.");
  const order = () => (typeof b.order === "string" && ORDER.test(b.order) ? null : "The name of the Order must look like #4 or my-app#4.");
  const name = String(b.order).replace(/^#/, ""); // SIA's own are written without the mark, as in `sia approve 4`
  const confirmed = (what) => (b.confirm === true ? null : `${what} needs the confirmation click.`);
  const done = (error, args) => (error ? { error } : { args });
  const words = (args, text, what, error = null) => done(error ?? textProblem(asWords(text), what), [...args, asWords(text)]);
  /** Words that may be left out: the argument list without them, or with them after `...before`. */
  const maybe = (error, args, text, what, ...before) => (error || isEmpty(text) ? done(error, args) : words([...args, ...before], text, what));
  switch (action) {
    case "answer":
      return words(["answer", String(b.n)], b.text, "The answer", number());
    case "accept":
      return maybe(number(), ["accept", String(b.n)], b.note, "The note");
    case "reject":
      return words(["reject", String(b.n)], b.reason, "The reason for rejecting", number());
    case "stop":
      return done(confirmed("Stop"), ["stop"]);
    case "start":
      return done(confirmed("Start"), ["service", "start"]);
    case "resume":
      return done(number(), ["resume", String(b.n)]);
    case "approve":
      return maybe(order(), ["approve", name], b.note, "The note", "--note");
    case "drop":
      return maybe(order(), ["order", "drop", name], b.reason, "The reason");
    case "hold":
    case "back":
    case "first":
      return done(order(), ["order", action, name]);
    case "pause":
      if (typeof b.paused !== "boolean") return { error: "Say whether to pause or to go on." };
      return b.paused ? maybe(null, ["pause"], b.why, "The reason") : { args: ["unpause"] };
    default:
      return { error: "Not a command the console runs." };
  }
}

/** Whether this names a folder: by its whole path, or from the person's own folder on. */
export const isFolder = (target) => /^~?\//.test(target);
/** Whether a project with this `repo` in its settings is a folder on this computer. Nothing about such a project goes to GitHub. */
export const isHere = (repo) => /^local\//i.test(repo);
/** What SIA calls a project that is a folder on this computer. */
export const isOwn = (target) => target.startsWith("local/") && PROJECT.test(target.slice(6));
/** Whether this names a repository on GitHub. */
export const isRepo = (target) => REPO.test(target) && !isHere(target);
/** The command of a project that has no tests yet. */
export const NO_TESTS = "true";
/**
 * What `sia` is asked with to connect a project that the person named: { args } or { error }. `target` is its folder, or SIA's own name for one that it
 * has, or its repository on GitHub. With `from: "folder"` it is a folder and nothing else, so that nobody looks for its name on GitHub. `name`, `check`
 * and `same` are what the person answered. A repository goes by its address: SIA takes `ann/shop` for a folder where it finds one of that name.
 * A page shows the same words where they have to be typed.
 */
export function onboard(given) {
  const { target, from, name, check, same } = isObj(given) ? given : {}, folder = from === "folder", onGitHub = !folder && typeof target === "string" && isRepo(target);
  const isIt = typeof target === "string" && ((isFolder(target) && !target.includes("\0") && lengthOf(target) <= TEXT_MAX) || onGitHub || (!folder && isOwn(target)));
  if (!isIt) return { error: `Write the whole path of the folder. It begins with / or with ~/.${folder ? "" : " A repository on GitHub is written as owner/name."}` };
  if (!isEmpty(name) && !PROJECT.test(name)) return { error: "The name of a project has small letters, digits and hyphens, such as my-app." };
  const problem = isEmpty(check) ? null : textProblem(check, "The command");
  return problem ? { error: problem } : { args: ["project", "onboard", onGitHub ? `https://github.com/${target}` : target, ...(isEmpty(name) ? [] : [`--name=${name}`]), ...(isEmpty(check) ? [] : [`--check=${check}`]), ...(same === true ? ["--same"] : [])] };
}

const atPlace = (where) => where ?? "this SIA home";

/**
 * An Order typed into the form: { repo, where, title, body } or { error }. `repo` is the id of one of the places an Order can go
 * to, `where` the place the form showed for it. `moved` with an error: that project's Orders go somewhere else by now.
 */
export function orderRequest(body, places) {
  const b = isObj(body) ? body : {};
  const title = typeof b.title === "string" ? b.title.trim() : "";
  const text = typeof b.body === "string" ? b.body.trim() : "";
  const place = places.find((p) => p.id === b.repo);
  if (!place) return { error: "Choose one of the registered projects." };
  if (place.where !== b.where) return { moved: true, error: `Orders for ${place.name} now go to ${atPlace(place.where)}${b.where === undefined ? "" : `, not to ${atPlace(b.where)}`}. Nothing was filed; choose the project again.` };
  if (!title) return { error: "The Order needs a title." };
  if (/[\r\n]/.test(title)) return { error: "The title must be one line." };
  if (lengthOf(title) > TITLE_MAX) return { error: `The title is too long (more than ${TITLE_MAX} characters).` };
  if (!text) return { error: "The Order needs a body." };
  if (lengthOf(text) > ORDER_BODY_MAX) return { error: `The body is too long (more than ${ORDER_BODY_MAX} characters).` };
  return { repo: place.id, where: place.where, title, body: text };
}

export const isKernelChange = (r) => typeof r.kernel_waiting === "string";
