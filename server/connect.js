// Connects a project that the person named, with `sia project onboard … --json`. In no other way does the console have SIA change its config.
import { isDeepStrictEqual } from "node:util";
import { onboard } from "../src/waiting.js";
import { fits, listOf, text, textOrNull, yesOrNo } from "./shape.js";
import { UNKNOWN, runSia } from "./sia.js";

/** SIA makes its own copy of the project first. One that is stopped half-way leaves more to put right than one that takes long. */
const CONNECT_MS = 5 * 60 * 1000;
/** What the page can ask the person for. SIA's own words for a thing that it does not know are shown as a reason why not. */
const NEEDS = ["check", "name", "same", "public"];
const SAID = { name: textOrNull, repo: textOrNull, connected: yesOrNo, steps: listOf({ text, change: yesOrNo, undo: text, note: yesOrNo }), needs: textOrNull, says: text };
/** `needs: "terminal"` is the console's own word: this SIA says nothing in data, so the person types the command. */
const TOO_OLD = { name: "", repo: "", connected: false, steps: [], needs: "terminal", says: "This SIA is too old to connect a project from this page." };
const OTHER_STEPS = "What SIA would do is not what this page showed any more. Nothing was connected; read it again.";
const NO_REASON = "SIA cannot connect this project, and did not say why.";

/** SIA's answer as docs/design.md has it. null: SIA said something else. */
function heardFrom(printed) {
  let said;
  try {
    said = JSON.parse(printed);
  } catch {
    return null;
  }
  if (!fits(said, SAID)) return null;
  const { name, repo, connected, steps, needs, says } = said;
  return { name: name ?? "", repo: repo ?? "", connected, steps: steps.map(({ text, change, undo, note }) => ({ text, change, undo, note })), needs: NEEDS.includes(needs) ? needs : "", says };
}

/**
 * Returns { look, connect }. Each takes what the server knows of its home and what the person gave, { target, name, check, same }, and gives
 * { status, said }, { status, error } or all three. `said` is SIA's answer. look() changes nothing. connect() takes the `steps` that the page
 * showed too, and connects only when SIA would still do just these.
 */
export function connector({ home, env, waitMs, run = runSia }) {
  async function ask({ sia, setup }, given, { dry }) {
    if (setup) return { status: 409, error: `${setup.text} ${setup.command}` };
    const { args, error } = onboard(given);
    if (error) return { status: 400, error };
    const e = await run({ bin: sia, home, env, args: [...args, "--json", ...(dry ? ["--dry-run"] : [])], waitMs: waitMs ?? (dry ? undefined : CONNECT_MS) })
      .then((printed) => ({ printed, message: "SIA answered with something that this page does not know" }), (e) => e);
    const why = String(e.message).replace(/\.$/, "");
    if (e.late) return { status: 504, error: dry ? `${why}.` : `${why}. Whether the project is connected is not known.` };
    const heard = heardFrom(e.printed), said = heard && { ...heard, says: heard.needs || e.code ? heard.says || NO_REASON : "" }; // so without `needs`, `says` is always why not
    if (said) return dry || !e.code ? { status: 200, said } : { status: 502, said, error: said.says };
    return e.code === UNKNOWN ? { status: 200, said: TOO_OLD } : { status: 502, error: `${why}.` };
  }

  const look = (known, given) => ask(known, given, { dry: true });
  async function connect(known, given) {
    const now = await look(known, given);
    if (!now.said) return now;
    if (!now.said.steps.length || !isDeepStrictEqual(now.said.steps, given.steps)) return { status: 409, said: now.said, error: OTHER_STEPS };
    return ask(known, given, { dry: false });
  }
  return { look, connect };
}
