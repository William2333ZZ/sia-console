// What goes on at the stations right now, from `sia status --json`. SIA takes it out of what its programs print, and that takes a while. So it is
// asked beside the answer to a page, which gets what was heard last.
import { DOES } from "../src/now.js";
import { fits, listOf, number, text, texts } from "./shape.js";
import { kernelOf, runSia } from "./sia.js";

const REST_MS = 10 * 1000;
/** What was heard longer ago is not what goes on now. Nobody asks while no page is looked at. */
const HOLDS_MS = 30 * 1000;
/** What `sia` ends with when it does not know a command or an option. */
const UNKNOWN = 2;
const NOTHING = { at: null, runs: {} };

const time = (v) => v === null || Number.isFinite(v);
const steps = listOf({ does: text, about: texts, at: time });
const NOW = { steps: number, going: steps, last: steps, since: time, todo: listOf({ text, state: text }) };
const AT_WORK = { at_work: listOf({ run: text, now: (v) => v === null || fits(v, NOW) }) };
const ms = (seconds) => (seconds === null ? null : Math.round(seconds * 1000));
const step = ({ does, about, at }) => ({ does: Object.hasOwn(DOES, does) ? does : "other", about, at: ms(at) });

/** By Run: { steps, going, last, since, todo }, as docs/design.md has it. A Run of which nothing is known is not in it. Throws when SIA said something else. */
function heardFrom(out) {
  const said = JSON.parse(out);
  if (!fits(said, AT_WORK)) throw new Error("sia status --json answered with something this console cannot read.");
  return Object.fromEntries(said.at_work.filter((x) => x.now).map(({ run, now: { steps, going, last, since, todo } }) => [run, {
    steps, going: going.map(step), last: last.map(step), since: ms(since),
    todo: todo.map(({ text, state }) => ({ text, state: ["done", "now"].includes(state) ? state : "later" })),
  }]));
}

/**
 * Returns read(known, live): { at, runs }, what was heard last and when it was asked. It asks again beside that when a Run is at work and it
 * did so ten seconds ago, one at a time. A SIA that does not know the command is not asked again until another Kernel answers for the home.
 */
export function doingReader({ home, env, now = Date.now, run = runSia }) {
  let heard = NOTHING;
  let next = -Infinity;
  let tooOld = null;

  async function ask(bin, kernel) {
    const at = now();
    try {
      heard = { at, runs: heardFrom(await run({ bin, home, env, args: ["status", "--json"] })) };
    } catch (e) {
      heard = NOTHING;
      if (e.code === UNKNOWN) tooOld = kernel;
    }
    next = at + REST_MS;
  }

  return ({ sia, setup }, live) => {
    const works = !setup && Array.isArray(live?.runs) && live.runs.some((r) => r.state === "running");
    const kernel = works && now() >= next ? kernelOf({ bin: sia, home }) : null;
    if (kernel && kernel !== tooOld) {
      next = Infinity;
      ask(sia, kernel);
    }
    return now() - heard.at < HOLDS_MS ? heard : NOTHING;
  };
}
