// What goes on at the stations right now, the projects of which SIA takes no issues, the ones whose tests did not pass yet, and the programs that get
// no new work, from `sia status --json`. SIA takes the first out of what its programs print, and that takes a while. So it is asked when the server
// starts, and then beside the answer to a page, which gets what was heard last.
import { DOES } from "../src/now.js";
import { fits, listOf, maybe, number, oneOf, text, texts } from "./shape.js";
import { UNKNOWN, kernelOf, runSia } from "./sia.js";

/** How long it rests from one question to the next, while a Run is at work and while none is. Each one costs SIA about a second of a processor. */
const REST_MS = 10 * 1000;
const IDLE_REST_MS = 60 * 1000;
/** What was heard longer ago is not what goes on now. Nobody asks while no page is looked at. What SIA says of a project stands until it says otherwise. */
const HOLDS_MS = 30 * 1000;
const NOTHING = { at: null, runs: {} };

const time = (v) => v === null || Number.isFinite(v);
const steps = listOf({ does: text, about: texts, at: time });
const NOW = { steps: number, going: steps, last: steps, since: time, todo: listOf({ text, state: text }) };
const command = (v) => v === "" || /^sia \S/.test(v);
const STATUS = { at_work: listOf({ run: text, now: (v) => v === null || fits(v, NOW) }), closed_projects: maybe(listOf({ name: text, repo: text, since: Number.isFinite, why: text, settled_by: command })),
  tests_to_pass: maybe(listOf({ name: text, passed: oneOf(true, false, null), says: text, notes: texts, at: Number.isFinite })),
  held_programs: maybe(listOf({ name: text, kind: text, why: text, until: time, settled_by: command })) };
const ms = (seconds) => (seconds === null ? null : Math.round(seconds * 1000));
const step = ({ does, about, at }) => ({ does: Object.hasOwn(DOES, does) ? does : "other", about, at: ms(at) });

/** SIA's reason without the sentence that tells the command, which the page shows by itself, as this home types it. */
const reason = (why, settledBy) => (settledBy ? why.split(/(?<=\.) /).filter((sentence) => !sentence.includes(settledBy)).join(" ") : why);

/**
 * { runs, closed, tests, held }, as docs/design.md has them. `runs` by Run: { steps, going, last, since, todo }, without the Runs of which nothing is
 * known. `closed`: [{ name, repo, since, why, settledBy }], empty for a SIA that has no such list. `tests`: [{ name, passed, says, notes, at }], and `held`:
 * [{ name, kind, why, until, settledBy }], null for a SIA that has no such list. Throws when SIA said something else.
 */
function heardFrom(out) {
  const said = JSON.parse(out);
  if (!fits(said, STATUS)) throw new Error("sia status --json answered with something this console cannot read.");
  const runs = Object.fromEntries(said.at_work.filter((x) => x.now).map(({ run, now: { steps, going, last, since, todo } }) => [run, {
    steps, going: going.map(step), last: last.map(step), since: ms(since),
    todo: todo.map(({ text, state }) => ({ text, state: ["done", "now"].includes(state) ? state : "later" })),
  }]));
  const typed = (settledBy) => settledBy.replace(/^sia /, "");
  const closed = (said.closed_projects ?? []).map(({ name, repo, since, why, settled_by }) => ({ name, repo, since: ms(since), why: reason(why, settled_by), settledBy: typed(settled_by) }));
  const tests = said.tests_to_pass?.map(({ name, passed, says, notes, at }) => ({ name, passed, says, notes, at: ms(at) })) ?? null;
  const held = said.held_programs?.map(({ name, kind, why, until, settled_by }) => ({ name, kind, why, until: ms(until), settledBy: typed(settled_by) })) ?? null;
  return { runs, closed, tests, held };
}

/**
 * Returns { start, read, again }. start(known) asks at once, and gives a promise that is over when SIA answered or cannot be asked.
 * read(known, live) is { at, runs, closed, tests, held }, what was heard last and when it was asked, the last three being null while that is not known.
 * Beside that it asks again after its rest, one at a time. While no Run is at work it asks too, because a closed project can be why none is.
 * again(known) asks without the rest, because something was just done there. A SIA that does not know the command is not asked again until another
 * Kernel answers for the home.
 */
export function doingReader({ home, env, now = Date.now, run = runSia }) {
  let heard = NOTHING;
  let stands = { closed: null, tests: null, held: null };
  let last = -Infinity; // when it asked last; Infinity while it waits for the answer
  let asking = null; // the question that goes on
  let tooOld = null;

  async function ask(bin, kernel) {
    const at = now();
    try {
      const { runs, ...rest } = heardFrom(await run({ bin, home, env, args: ["status", "--json"] }));
      [heard, stands] = [{ at, runs }, rest];
    } catch (e) {
      heard = NOTHING;
      if (e.code === UNKNOWN) [tooOld, stands] = [kernel, { closed: [], tests: null, held: null }];
    }
    last = at;
  }

  async function start({ sia, setup }, live = null) {
    const works = Array.isArray(live?.runs) && live.runs.some((r) => r.state === "running");
    const kernel = !setup && now() >= last + (works ? REST_MS : IDLE_REST_MS) ? kernelOf({ bin: sia, home }) : null;
    if (!kernel || kernel === tooOld) return;
    last = Infinity;
    await (asking = ask(sia, kernel));
  }

  async function again(known) {
    await asking; // it may have looked before
    last = -Infinity;
    await start(known);
  }

  return {
    start,
    again,
    read(known, live) {
      start(known, live);
      return { ...(now() - heard.at < HOLDS_MS ? heard : NOTHING), ...stands };
    },
  };
}
