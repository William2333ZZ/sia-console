// Gathers everything that src/desk.js makes the page's state of, and answers at once; only the first answer waits a moment (FIRST_MS). The
// folders of the projects are looked at beside that, one project after the other, only while a page asks: the state holds what the last look saw.
import { desk } from "../src/desk.js";
import { digestOf } from "./inbox.js";

const REST_MS = 30 * 1000;
/** How long the first answer waits for what SIA says of its projects: a card on top that comes later pushes away what a person is about to click. */
const FIRST_MS = 3000;

/** Stands for all that the state says. When it was made and when the lists were read is no news, and what goes on right now is told with every answer. */
const tagOf = (state) => digestOf({ ...state, now: null, here: null, projects: state.projects.map((p) => ({ ...p, at: null })) });

/** The end of `what`, or of this time. */
function within(ms, what) {
  let timer;
  return Promise.race([what, new Promise((ok) => (timer = setTimeout(ok, ms)))]).finally(() => clearTimeout(timer));
}

/**
 * Returns { start, read, answer }. start(known) asks what goes on before a page does. read(known, visit) is the state, from what the server
 * knows of its home. answer(known, { visit, have }) is what the page gets: the state with its `tag`, or { same: true, now, here } when `have`
 * is the tag of just this state. `lists`, `looks` and `doing` are those of issues.js, worktrees.js and doing.js, able(known) says what the
 * console can have this home's SIA do.
 */
export function deskReader({ lists, looks, doing = { start: async () => {}, read: () => undefined }, able = async () => ({}), now = Date.now, restMs = REST_MS, firstMs = FIRST_MS }) {
  const trees = new Map(); // project -> { answer, error, at }: the last answer, when it came, and why there is no newer one
  let next = -Infinity;
  let started = null; // the first question of what goes on
  let waited = null; // the first answer's wait for it, which is over for all the others

  async function lookAround(projects, live) {
    for (const id of projects) {
      try {
        trees.set(id, { answer: await looks.look(id, live), error: null, at: now() });
      } catch (e) {
        trees.set(id, { answer: null, at: null, ...trees.get(id), error: e.message });
      }
    }
  }

  async function read(known, visit) {
    const { home, sia, places, goalRepo } = known;
    const [{ issues, live, inbox, pause, pulls }, can] = await Promise.all([lists.read({ home, sia }), able(known), (waited ??= within(firstMs, started))]);
    const projects = issues.projects.map((p) => p.id);
    if (now() >= next) {
      next = Infinity;
      lookAround(projects, live).finally(() => (next = now() + restMs));
    }
    const seen = projects.filter((id) => trees.has(id)).map((id) => [id, trees.get(id)]);
    return desk({ issues, live, inbox, trees: Object.fromEntries(seen), pulls, home: { local: home.local, about: home.about, places, goalRepo, command: known.typed, setup: known.setup, chooser: known.chooser }, pause, able: can, doing: doing.read(known, live), visit, now: now() });
  }

  async function answer(known, { visit, have }) {
    const state = await read(known, Number.isFinite(visit) ? visit : null);
    const tag = tagOf(state);
    return tag === have ? { same: true, now: state.now, here: state.here } : { ...state, tag };
  }
  return { start: (known) => void (started = doing.start(known)), read, answer };
}
