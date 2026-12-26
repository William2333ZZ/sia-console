// Connects a project that the person named, with `sia project onboard … --json`. In no other way does the console have SIA change its config.
import { homedir } from "node:os";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { onboard } from "../src/waiting.js";
import { fits, listOf, maybe, oneOf, text, textOrNull, yesOrNo } from "./shape.js";
import { UNKNOWN, runSia } from "./sia.js";

/** SIA makes its own copy of the project first. One that is stopped half-way leaves more to put right than one that takes long. */
const CONNECT_MS = 5 * 60 * 1000;
const TRY_MS = 5 * 60 * 1000;
const TAKES_LONG = `The tests take longer than ${TRY_MS / 60_000} minutes. The first issue will show whether they pass.`;
/** What the page can ask the person for. SIA's own words for a thing that it does not know are shown as a reason why not. */
const NEEDS = ["check", "name", "same", "public", "commit"];
const SAID = { name: textOrNull, repo: textOrNull, connected: yesOrNo, steps: listOf({ text, change: yesOrNo, undo: text, note: yesOrNo }), needs: textOrNull, says: text, command: maybe(text) };
const TRIED = { passed: oneOf(true, false, null), says: text };
/** `needs: "terminal"` is the console's own word: this SIA says nothing in data, so the person types the command. */
const TOO_OLD = { name: "", repo: "", connected: false, steps: [], needs: "terminal", says: "This SIA is too old to connect a project from this page.", command: "" };
const OTHER_STEPS = "What SIA would do is not what this page showed any more. Nothing was changed; read it again.";
const NO_REASON = "SIA cannot connect this project, and did not say why.";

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
 * Returns { look, connect, tryTests }. Each takes what the server knows of its home and what the page sent. look() and connect() get what the person
 * gave, { target, name, check, same }, and give { status, said }, { status, error } or all three. `said` is SIA's answer. look() changes nothing.
 * connect() takes the `steps` that the page showed too, and connects only when SIA would still do just these. With `unsure` nobody knows whether it did.
 * With `tries` SIA has a command that tries the tests. tryTests() runs it for the project `name` and gives { status, passed, says } or { status, error }.
 * `passed` is null when nobody knows.
 */
export function connector({ home, env, waitMs, run = runSia }) {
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
    if (said) return dry || !e.code ? { status: 200, said } : { status: 502, said, error: said.says };
    return e.code === UNKNOWN ? { status: 200, said: TOO_OLD } : { status: 502, ...failed };
  }

  const look = (known, given) => ask(known, given, { dry: true });
  async function connect(known, given) {
    const now = await look(known, given);
    if (!now.said) return now;
    if (!now.said.steps.length || !isDeepStrictEqual(now.said.steps, given.steps)) return { status: 409, said: now.said, error: OTHER_STEPS };
    const done = await ask(known, given, { dry: false });
    return done.error ? done : { ...done, tries: await run({ bin: known.sia, home, env, args: ["project", "try", "--help"] }).then(() => true, () => false) };
  }

  async function tryTests({ home: at, sia, setup }, given) {
    if (setup) return notReady(setup);
    if (!at.projects.includes(given?.name)) return { status: 409, error: "SIA has no project of this name." };
    const e = await answerOf(sia, ["project", "try", given.name, "--json"], waitMs ?? TRY_MS);
    if (e.late) return { status: 200, passed: null, says: TAKES_LONG };
    const said = objectIn(e.printed, TRIED);
    return said ? { status: 200, passed: said.passed, says: said.says } : { status: 502, error: why(e) };
  }
  return { look, connect, tryTests };
}
