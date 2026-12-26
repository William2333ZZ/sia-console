// What a finished Run changed, from `sia changes <Run> --json`. That takes up to a second, and a change that is delivered stays as it is. So
// SIA is asked when a page wants it, and once for each Run.
import { fits, listOf, maybe, number, text, textOrNull, yesOrNo } from "./shape.js";
import { UNKNOWN, kernelOf, runSia } from "./sia.js";

/** How many changes are kept. One is about 300 KB at most. */
const KEPT = 50;
/** The page has nothing to say then. */
const NOTHING = { files: null, more: 0, why: null };

const count = (v) => v === null || number(v);
const CHANGE = { files: listOf({ path: text, how: text, plus: count, minus: count, diff: textOrNull, cut: yesOrNo }), more: number, why: maybe(text) };
const HOW = ["new", "changed", "deleted"];

/** The answer as docs/design.md has it. null: SIA said something else. */
function heardFrom(printed) {
  let said;
  try {
    said = JSON.parse(printed);
  } catch {
    return null;
  }
  if (!fits(said, CHANGE)) return null;
  return { files: said.files.map(({ path, how, plus, minus, diff, cut }) => ({ path, how: HOW.includes(how) ? how : "changed", plus, minus, diff, cut })), more: said.more, why: said.why ?? null };
}

/** Whether this is the name of a Run. An Order can get another Run, and then its change is another one. */
export const isRun = (v) => typeof v === "string" && /^a-\d{1,9}$/.test(v);

/**
 * Returns read(known, run), a promise of { files, more, why }. Pages that want the same one while SIA is at it wait for the same answer. Only a
 * change is kept: why there is none can be another thing later. A SIA that does not know the command is not asked again until another Kernel
 * answers for the home.
 */
export function changesReader({ home, env, run = runSia }) {
  const kept = new Map(); // by Run, the one that was wanted last at the end
  let tooOld = null;

  async function ask(bin, name) {
    const kernel = kernelOf({ bin, home });
    if (kernel === tooOld) return NOTHING;
    const { printed, code, message } = await run({ bin, home, env, args: ["changes", name, "--json"] }).then((out) => ({ printed: out, message: "SIA answered with something that this page does not know" }), (e) => e);
    const said = heardFrom(printed);
    if (said) return said;
    if (code !== UNKNOWN) return { ...NOTHING, why: `What changed could not be read: ${message.replace(/\.$/, "")}.` };
    tooOld = kernel;
    return NOTHING;
  }

  return ({ sia, setup }, name) => {
    if (setup) return NOTHING;
    const answer = kept.get(name) ?? ask(sia, name).then((said) => {
      if (!said.files?.length) kept.delete(name);
      return said;
    });
    kept.delete(name);
    kept.set(name, answer);
    if (kept.size > KEPT) kept.delete(kept.keys().next().value);
    return answer;
  };
}
