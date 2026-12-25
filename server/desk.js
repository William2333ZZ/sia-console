// Gathers everything that src/desk.js makes the page's state of, and answers at once. The folders of the projects are looked at beside
// that, one project after the other, only while a page asks: the state holds what the last look saw.
import { desk } from "../src/desk.js";

const REST_MS = 30 * 1000;

/**
 * Returns { read }. read(known, visit) is the state, from what the server knows of its home. `lists` and `looks` are those of issues.js and
 * worktrees.js, able(known) says what the console can have this home's SIA do.
 */
export function deskReader({ lists, looks, able = async () => ({}), now = Date.now, restMs = REST_MS }) {
  const trees = new Map(); // project -> { answer, error, at }: the last answer, when it came, and why there is no newer one
  let next = -Infinity;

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
    const [{ issues, live, inbox, pause }, can] = await Promise.all([lists.read({ home, sia }), able(known)]);
    const projects = issues.projects.map((p) => p.id);
    if (now() >= next) {
      next = Infinity;
      lookAround(projects, live).finally(() => (next = now() + restMs));
    }
    const seen = projects.filter((id) => trees.has(id)).map((id) => [id, trees.get(id)]);
    return desk({ issues, live, inbox, trees: Object.fromEntries(seen), home: { serial: home.serial, about: home.about, places, goalRepo }, pause, able: can, visit, now: now() });
  }
  return { read };
}
