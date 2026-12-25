// The page's state and everything that a person does with it. No DOM: the server, the clock and the timer are passed in.
//
//   clicked ──9 s──▶ sending ──▶ sent ──(SIA's records show it, or 60 s)──▶ gone
//      └─Undo─▶ gone     ├─no answer came─▶ unsure ──(they show it)──▶ gone, or else failed
//                        └─refused─▶ failed, until the person tries again or puts it away
import { fail, isMove, requestOf } from "./moves.js";
import { after, find, nameOf, shows } from "./work.js";

export const UNDO_MS = 9000;
const READ_MS = 5000;
/** How long SIA's records may take to show a move that was sent, and one that SIA may not have. */
const SHOWN_MS = { sent: 60_000, unsure: 20_000 };
const isOut = (move) => Object.hasOwn(SHOWN_MS, move.phase);
const OTHER = { pause: "unpause", unpause: "pause" };
const isPause = (name) => Object.hasOwn(OTHER, name);

const NO_SERVER = "The page's server does not answer.";
const UNSURE = "The page's server went away while this was sent. Whether SIA has it shows once the server is back.";
const NOT_SHOWN = "The page's server went away while this was sent, and SIA's records do not show it. Look whether it is there before you do it again.";

const EMPTY = {
  now: 0, projects: [], issues: [], lines: [], work: null, decided: [], found: [], trouble: [],
  settings: { atOnce: null, programs: null, paused: null, stopped: null, lastVisit: null, plan: null }, home: null,
};

/**
 * Returns { state, act, seen, flush, forget, on }. `ask(url, { body, waits, keepalive })` is door().ask of src/key.js, `now()` the time in
 * ms, `later(f, ms)` calls f then and returns what cancels that. `visit()` is when the person looked last, in ms.
 *
 * `state` is one object for good, and its parts are new after each change: what desk() makes, with the moves on top (after() in
 * src/work.js), and
 *   asOf   when it was read last; null: never, so what is empty in it is not known
 *   moves  what the person did and SIA's records do not show yet, or did not get:
 *          { id, name, key, project, title, text, at, phase, why, said, result, … }, phase: waiting | sending | sent | unsure | failed
 */
export function createStore({ ask, now, later, visit = () => null }) {
  const state = {};
  const listeners = new Set();
  let base = EMPTY;
  let tag = null;
  let asOf = null;
  let lost = null; // why the last read failed
  let moves = [];
  let lastId = 0;
  let isSeen = false;
  let sending = false;
  let reading = null;
  let readAgain = false;
  let cancelRead = () => {};
  let cancelSend = () => {};

  function draw() {
    const trouble = lost ? [{ what: "server", project: null, text: lost, since: asOf }, ...base.trouble] : base.trouble;
    Object.assign(state, after({ ...base, trouble }, moves), { asOf });
    listeners.forEach((f) => queueMicrotask(() => f(state))); // a page that fails to draw must not keep a move from being sent
  }

  const change = (id, more) => (moves = moves.map((m) => (m.id === id ? { ...m, ...more } : m)));

  /** What the server says: { ok, said }, or null when no answer came. */
  const hear = (url, options) => ask(url, options).then(async (res) => ({ ok: res.ok, said: await res.json() })).catch(() => null);

  // ---------- reading ----------

  async function read() {
    const heard = await hear("/api/desk", { body: { visit: visit(), have: tag }, waits: true });
    if (!heard?.ok) return void (lost = heard?.said.error ?? NO_SERVER);
    if (heard.said.same) base = { ...base, now: heard.said.now };
    else ({ tag, ...base } = heard.said);
    [asOf, lost] = [now(), null];
    settle();
  }

  /** What was sent is over once the records show it, or had the time to. */
  function settle() {
    moves = moves.flatMap((m) => {
      if (!isOut(m)) return m;
      if (shows(base, m)) return [];
      const since = m.since ?? now();
      if (now() - since < SHOWN_MS[m.phase]) return { ...m, since };
      return m.phase === "sent" ? [] : { ...m, phase: "failed", why: NOT_SHOWN };
    });
  }

  /** Reads now, and once more after a read that is under way: that one may have begun too early. */
  function look() {
    if (reading) {
      readAgain = true;
      return reading;
    }
    cancelRead();
    reading = read().then(() => {
      reading = null;
      draw();
      if (readAgain) {
        readAgain = false;
        return look();
      }
      if (isSeen || moves.some(isOut)) cancelRead = later(look, READ_MS);
    });
    return reading;
  }

  /** Says whether the person sees the page. Only then is it read again and again. */
  function seen(yes) {
    isSeen = yes;
    if (yes) return look();
  }

  // ---------- sending ----------

  async function send({ id, url, body, key }, keepalive = false) {
    change(id, { phase: "sending" });
    draw();
    const gone = lost !== null;
    const heard = await hear(url, { body, keepalive });
    if (!heard) change(id, gone ? { phase: "failed", why: `${NO_SERVER} Nothing was sent.` } : { phase: "unsure", why: UNSURE });
    else if (!heard.ok) change(id, { phase: "failed", why: heard.said.error, made: heard.said.order ?? null });
    else {
      change(id, { phase: "sent", result: heard.said.result, made: heard.said.order ?? null });
      moves = moves.filter((m) => m.id >= id || m.key !== key); // a pause and its end: the later one counts
    }
    draw();
    look();
  }

  /** Sends what is due, one after the other. */
  function pump() {
    cancelSend();
    if (sending) return;
    const waiting = moves.filter((m) => m.phase === "waiting");
    const next = waiting.find((m) => m.due <= now());
    if (next) {
      sending = true;
      send(next).then(() => {
        sending = false;
        pump();
      });
    } else if (waiting.length) cancelSend = later(pump, Math.min(...waiting.map((m) => m.due)) - now());
  }

  /** Sends at once what still waits, for a page that closes: it hears no answer any more, so nothing can wait for the one before it. */
  function flush() {
    for (const m of moves) if (m.phase === "waiting") send(m, true);
  }

  // ---------- acting ----------

  function subject(name, args) {
    if (isPause(name)) return { can: state.projects.flatMap((p) => p.can), key: "pause", project: null, title: null };
    if (name === "ask") {
      const project = state.projects.find((p) => p.id === args.project) ?? fail("There is no such project.");
      return { of: project, can: project.can, key: `ask:${lastId + 1}`, project: project.id, title: args.title };
    }
    const issue = find(state, args) ?? fail("There is no such issue any more.");
    if (issue.move && issue.move.phase !== "failed") fail(`${nameOf(issue)} is on its way already. Undo that first, or wait a moment.`);
    return { of: issue, can: issue.can, key: issue.key, project: issue.project, title: issue.title, was: issue };
  }

  /**
   * act("drop", { project, n, text }) and so on, `text` being the person's words, if there are any; an issue is also found by { key }. A no
   * to SIA has its `reason` as well. "ask" takes { project, title, ask, doneWhen, later }, "pause" and "unpause" need nothing.
   * Returns { said, undo, issue }: undo() takes the move back and returns true, or false when it is too late. The two pauses are sent at
   * once, and each is the undo of the other. Throws, in words for the person, what cannot be done.
   */
  function act(name, args = {}) {
    const { of, can, ...about } = isMove(name) ? subject(name, args) : fail(`No move is called ${name}.`);
    if (!can.includes(name)) fail("SIA cannot do that now.");
    const { said, ...request } = requestOf(name, of, args);
    const at = now();
    const id = ++lastId;
    const move = { id, name, ...about, text: args.text ?? args.ask ?? null, at, due: isPause(name) ? at : at + UNDO_MS, phase: "waiting", why: null, said, made: null, result: null, ...request };
    moves = [...moves.filter((m) => m.key !== move.key || m.phase !== "failed"), move];
    draw();
    pump();
    return { said, issue: find(state, { key: move.key }), undo: () => takeBack(id) || (isPause(name) && Boolean(act(OTHER[name]))) };
  }

  function takeBack(id) {
    if (moves.find((m) => m.id === id)?.phase !== "waiting") return false;
    moves = moves.filter((m) => m.id !== id);
    draw();
    return true;
  }

  /** Puts away a move that did not reach SIA, once the person has read why. */
  function forget(id) {
    moves = moves.filter((m) => m.id !== id || m.phase !== "failed");
    draw();
  }

  draw();
  return { state, act, seen, flush, forget, on: (f) => (listeners.add(f), () => listeners.delete(f)) };
}
