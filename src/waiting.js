// Pure functions, shared by the page and the local server: what a click asks SIA for, and whether that may be handed to it.
import { TITLE_MAX } from "./chat.js";
import { labelOf } from "./model.js";

export const TEXT_MAX = 8000;
export const ORDER_BODY_MAX = 20000;
/** Which commands an item takes: an answer for a question, a verdict for an approval, none for a kind from a newer SIA. */
export const TAKES = { question: ["answer"], approval: ["accept", "reject"] };
/** A record that SIA could not read is shown, and takes nothing. */
export const takesOf = (item) => (item.damaged ? [] : labelOf(TAKES, item.kind, []));
export const OLD_SIA = "This SIA is too old for the console to know what waits for you. To update it, run in the folder you cloned SIA into: git fetch --tags, then sia switch-kernel <tag> --repo . with the newest release's tag.";

const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const isNumber = (v) => Number.isSafeInteger(v) && v >= 0;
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
  if (text.length > TEXT_MAX) return `${what} is too long (more than ${TEXT_MAX} characters).`;
  if (text.includes("\0")) return `${what} contains a character that cannot be passed on.`;
  if (text.startsWith("-")) return `${what} cannot start with "-": the command line would read it as an option.`;
  return null;
}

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
  /** Words that may be left out: the argument list without them, or with them after `...before`. */
  const maybe = (error, args, text, what, ...before) => (error || isEmpty(text) ? done(error, args) : done(textProblem(text, what), [...args, ...before, text]));
  switch (action) {
    case "answer":
      return done(number() ?? textProblem(b.text, "The answer"), ["answer", String(b.n), b.text]);
    case "accept":
      return maybe(number(), ["accept", String(b.n)], b.note, "The note");
    case "reject":
      return done(number() ?? textProblem(b.reason, "The reason for rejecting"), ["reject", String(b.n), b.reason]);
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
/** What a home that keeps its own issues calls a project of which it knows no folder. */
export const isOwn = (target) => target.startsWith("local/") && PROJECT.test(target.slice(6));
/**
 * What `sia` is asked with to connect a project that the person named: { args } or { error }. `target` is its folder in a home that keeps its own
 * issues (`local`), or SIA's own name for one that it has, and else its repository on GitHub. `name`, `check` and `same` are what the person answered. A page shows the same words where they
 * have to be typed.
 */
export function onboard(given, { local }) {
  const { target, name, check, same } = isObj(given) ? given : {}, isIt = typeof target === "string" && (local ? isOwn(target) || (isFolder(target) && !target.includes("\0") && target.length <= TEXT_MAX) : REPO.test(target));
  if (!isIt) return { error: local ? "Write the whole path of the folder. It begins with / or with ~/." : "Write the repository as owner/name." };
  if (!isEmpty(name) && !PROJECT.test(name)) return { error: "The name of a project has small letters, digits and hyphens, such as my-app." };
  const problem = isEmpty(check) ? null : textProblem(check, "The command");
  return problem ? { error: problem } : { args: ["project", "onboard", target, ...(isEmpty(name) ? [] : [`--name=${name}`]), ...(isEmpty(check) ? [] : [`--check=${check}`]), ...(same === true ? ["--same"] : [])] };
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
  if (title.length > TITLE_MAX) return { error: `The title is too long (more than ${TITLE_MAX} characters).` };
  if (!text) return { error: "The Order needs a body." };
  if (text.length > ORDER_BODY_MAX) return { error: `The body is too long (more than ${ORDER_BODY_MAX} characters).` };
  return { repo: place.id, where: place.where, title, body: text };
}

export const isKernelChange = (r) => typeof r.kernel_waiting === "string";

/** The actions on one inbox item. */
export const ON_ITEM = Object.values(TAKES).flat();
/** The actions on one Order, and the pause: what came to SIA with them. */
export const ON_ORDER = ["approve", "drop", "hold", "back", "first", "pause"];
