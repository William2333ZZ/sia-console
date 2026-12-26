// Connects a project that the person named, with `sia project onboard … --json`, tries its tests, and takes one off that they named, with `sia project
// remove`. In no other way does the console have SIA change its config.
import { homedir } from "node:os";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { onboard } from "../src/waiting.js";
import { fits, listOf, maybe, oneOf, text, textOrNull, texts, yesOrNo } from "./shape.js";
import { UNKNOWN, kernelOf, runSia, saidOf } from "./sia.js";
import { within } from "./within.js";

/** SIA makes its own copy of the project first. One that is stopped half-way leaves more to put right than one that takes long. */
const CONNECT_MS = 5 * 60 * 1000;
/** SIA has its own limit for the tests, and remembers what it found by then. So this one is only for a SIA that does not end. */
const TRY_MS = 60 * 60 * 1000;
const TRY_STOPPED = "The try was stopped after an hour, and nobody knows whether they would pass.";
/** How long one request waits for the end of a try. Some browsers give up on one that says nothing for a minute. */
const HOLD_MS = 20 * 1000;
/** What the page can ask the person for. SIA's own words for a thing that it does not know are shown as a reason why not. */
const NEEDS = ["check", "name", "same", "public", "commit"];
const SAID = { name: textOrNull, repo: textOrNull, connected: yesOrNo, steps: listOf({ text, change: yesOrNo, undo: text, note: yesOrNo }), needs: textOrNull, says: text, command: maybe(text) };
const TRIED = { passed: oneOf(true, false, null), says: text, notes: maybe(texts) };
/** `needs: "terminal"` is the console's own word: this SIA says nothing in data, so the person types the command. */
const TOO_OLD = { name: "", repo: "", connected: false, steps: [], needs: "terminal", says: "This SIA is too old to connect a project from this page.", command: "" };
const OTHER_STEPS = "What SIA would do is not what this page showed any more. Nothing was changed; read it again.";
const NO_REASON = "SIA cannot connect this project, and did not say why.";
const NO_REMOVE = "This SIA is too old to take a project off from this page. Nothing was changed.";
const NOT_HERE = "SIA has no project of this name.";

/** The object that SIA printed, or null when it printed something else. */
function objectIn(printed, shape) {
  try {
    const said = JSON.parse(printed);
    return fits(said, shape) ? said : null;
  } catch {
    return null;
  }
}
/** SIA's answer as docs/design.md has it, or null. */
function heardFrom(printed) {
  const said = objectIn(printed, SAID);
  if (!said) return null;
  const { name, repo, connected, steps, needs, says, command = "" } = said;
  return { name: name ?? "", repo: repo ?? "", connected, steps: steps.map(({ text, change, undo, note }) => ({ text, change, undo, note })), needs: NEEDS.includes(needs) ? needs : "", says, command };
}

/** A path that begins with ~/ goes on in the person's own folder. No shell is there to know that. */
const inFull = (given) => (String(given?.target).startsWith("~/") ? { ...given, target: join(homedir(), given.target.slice(2)) } : given);

/**
 * Returns { look, connect, tryTests, remove, trying }. The first four take what the server knows of its home and what the page sent.
 *   look, connect  get what the person gave, { target, name, check, same }, and give { status, said, tries }, { status, error } or all of it. `said` is
 *                  SIA's answer. look() changes nothing. connect() takes the `steps` that the page showed too, and connects only when SIA would still do
 *                  just these. With `unsure` nobody knows whether it did. `tries`: SIA can try the tests, and right after connecting it does
 *   tryTests       tries the tests of the project `name` and gives { status, passed, says, notes } or { status, error }. `passed` is null when nobody knows,
 *                  and `notes` is what SIA took from the person's folder first, or why it took nothing.
 *                  There is one try at a time for a project, and whoever asks meanwhile gets the end of that one. { goesOn: true } says that it takes
 *                  longer than `holdMs`. Who then asks with `goesOn` gets the end of it, and never begins another
 *   remove         takes the project `name` off SIA, and gives { status, result } or { status, error }, both in SIA's words
 *   trying()       the names of the projects whose tests are tried now
 * `changed(known)` is called when SIA has something new to say of its projects, and waited for before the page gets its answer.
 */
export function connector({ home, env, waitMs, holdMs = HOLD_MS, changed = async () => {}, run = runSia }) {
  const trying = new Map(), tried = new Map(); // by project: the end of the try that goes on, and what came of the last one
  let asked = { kernel: null, tries: null }; // whether SIA can try the tests, which one Kernel is asked once
  function canTry(sia) {
    const kernel = kernelOf({ bin: sia, home });
    if (kernel !== asked.kernel) {
      const mine = (asked = { kernel, tries: null });
      mine.tries = run({ bin: sia, home, env, args: ["project", "try", "--help"] }).then(() => true, (e) => { if (e.code !== UNKNOWN) mine.kernel = null; return false; });
    }
    return asked.tries;
  }

  /** What SIA printed, and what to say when that is no answer. */
  const answerOf = (sia, args, ms) => run({ bin: sia, home, env, args, waitMs: ms }).then((printed) => ({ printed, message: "SIA answered with something that this page does not know" }), (e) => e);
  const why = (e) => (e.late ? "SIA did not answer in time." : `${String(e.message).replace(/\.$/, "")}.`);
  const notReady = ({ text, command }) => ({ status: 409, error: `${text} ${command}` });

  async function ask({ home: at, sia, setup }, given, { dry }) {
    if (setup) return notReady(setup);
    const { args, error } = onboard(inFull(given), at);
    if (error) return { status: 400, error };
    const e = await answerOf(sia, [...args, "--json", ...(dry ? ["--dry-run"] : [])], waitMs ?? (dry ? undefined : CONNECT_MS));
    const failed = { error: why(e), ...(!dry && { unsure: true }) };
    if (e.late) return { status: 504, ...failed };
    const heard = heardFrom(e.printed), said = heard && { ...heard, says: heard.needs || e.code ? heard.says || NO_REASON : "" }; // so without `needs`, `says` is always why not
    if (said) return dry || !e.code ? { status: 200, said, tries: said.steps.length > 0 && (await canTry(sia)) } : { status: 502, said, error: said.says };
    return e.code === UNKNOWN ? { status: 200, said: TOO_OLD } : { status: 502, ...failed };
  }

  const look = (known, given) => ask(known, given, { dry: true });
  async function connect(known, given) {
    const now = await look(known, given);
    if (!now.said) return now;
    if (!now.said.steps.length || !isDeepStrictEqual(now.said.steps, given.steps)) return { status: 409, said: now.said, error: OTHER_STEPS };
    const done = await ask(known, given, { dry: false });
    if (done.error) return done;
    if (done.tries) beginTry(known, done.said.name); // now, so that it does not matter whether the page is still there
    await changed(known);
    return done;
  }

  /** The end of the try that goes on for this project, or else of a new one. */
  function beginTry(known, name) {
    if (!trying.has(name)) trying.set(name, tryOnce(known, name).then(async (end) => {
      tried.set(name, end);
      await changed(known);
      trying.delete(name);
      return end;
    }));
    return trying.get(name);
  }
  async function tryOnce({ sia }, name) {
    const e = await answerOf(sia, ["project", "try", name, "--json"], waitMs ?? TRY_MS);
    if (e.late) return { status: 200, passed: null, says: TRY_STOPPED, notes: [] };
    const said = objectIn(e.printed, TRIED);
    return said ? { status: 200, passed: said.passed, says: said.says, notes: said.notes ?? [] } : { status: 502, error: why(e) };
  }
  async function tryTests(known, given) {
    const { name, goesOn } = given ?? {};
    if (known.setup) return notReady(known.setup);
    if (!known.home.projects.includes(name)) return { status: 409, error: NOT_HERE };
    if (goesOn && !trying.has(name) && tried.has(name)) return tried.get(name);
    return within(holdMs, beginTry(known, name), { status: 200, goesOn: true });
  }

  async function remove(known, given) {
    if (known.setup) return notReady(known.setup);
    if (!known.home.projects.includes(given?.name)) return { status: 409, error: NOT_HERE };
    const e = await answerOf(known.sia, ["project", "remove", given.name], waitMs);
    if (e.late) return { status: 504, error: why(e), unsure: true };
    if (e.code === UNKNOWN) return { status: 409, error: e.printed.trim() || NO_REMOVE }; // SIA prints its reason, and an older one says on the error output that it does not know the command
    if (e.code !== undefined) return { status: 502, error: why(e) };
    tried.delete(given.name);
    await changed(known);
    return { status: 200, result: saidOf(e.printed) };
  }
  return { look, connect, tryTests, remove, trying: () => [...trying.keys()] };
}
