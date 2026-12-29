// The page's state and everything that a person does with it. No DOM: the server, the clock and the timer are passed in.
//
//   clicked ──9 s──▶ sending ──▶ sent ──(SIA's records show it, or 60 s)──▶ gone
//      └─Undo─▶ gone     ├─no answer came─▶ unsure ──(they show it, or the server says it)──▶ gone, or else failed
//                        └─refused─▶ failed, until the person tries again or puts it away
import { fail, isMove, requestOf } from "./moves.js";
import { after, find, issueOf, nameOf, sawOf, shows } from "./work.js";

export const UNDO_MS = 9000;
const READ_MS = 5000;
/** A page that nobody sees. Browsers may look only once a minute what is due there, so this is a little less: else each read could wait for the look after it. */
const UNSEEN_MS = 55_000;
/** A server that gives no answer is asked once more after this, before the page says so: another one takes its place when SIA was updated (server/renew.py). */
const AGAIN_MS = 2000;
/** How long SIA's records may take to show a move that was sent, and one that SIA may not have. */
const SHOWN_MS = { sent: 60_000, unsure: 20_000 };
const isOut = (move) => Object.hasOwn(SHOWN_MS, move.phase);
/** The page that sent it is gone, or its answer never came. Only the server and SIA's records can tell what became of it. */
const isUnheard = (move) => move.phase === "unsure" || (move.phase === "sending" && move.left);
const isPause = (name) => name === "pause" || name === "unpause";
/** Two moves about the same: of these only the later one counts. */
const isSame = (a, b) => (a.was?.need?.item?.digest ?? a.key) === (b.was?.need?.item?.digest ?? b.key);

const NO_SERVER = "The page's server does not answer.";
const UNSURE = "The page's server went away while this was sent. Whether SIA has it shows once the server is back.";
const LEFT = "The page was opened again while this was sent. Whether SIA has it shows in a moment.";
const LATE = "SIA has not answered yet. This page shows what became of it.";
const notShown = (why) => `${{ [LATE]: "SIA did not answer in time", [LEFT]: "The page was opened again while this was sent" }[why] ?? "The page's server went away while this was sent"}, and SIA's records do not show it. Look whether it is there before you do it again.`;

const EMPTY = {
  now: 0, projects: [], issues: [], here: {}, lines: [], work: null, workWhole: null, decided: [], found: [], trouble: [],
  settings: { atOnce: null, programs: null, paused: null, stopped: null, lastVisit: null, plan: null }, home: null, meters: null,
};

/**
 * Returns { state, act, seen, look, back, flush, forget, on }. `ask(url, { body, waits, keepalive })` is door().ask of src/key.js, `now()` the time in
 * ms, `later(f, ms)` calls f then and returns what cancels that. `visit()` is when the person looked last, in ms. `kept` is `state.moves` of
 * the page before this one, and `arrived(move)` hears of each move that SIA has.
 *
 * `state` is one object for good, and its parts are new after each change: what desk() makes, with the moves on top (after() in
 * src/work.js), and
 *   asOf   when it was read last; null: never, so what is empty in it is not known
 *   isOutdated  the server has another page by now than the one that this tab is made of. false while it does not answer
 *   moves  what the person did and SIA's records do not show yet, or did not get:
 *          { id, name, key, project, title, text, at, phase, why, said, result, … }, phase: waiting | sending | sent | unsure | failed.
 *          `was` is the issue as the person saw it, `unknown` a failed one of which nobody knows whether SIA has it. act() has the rest
 */
export function createStore({ ask, now, later, visit = () => null, kept = [], arrived = () => {} }) {
  const state = {};
  const listeners = new Set();
  let base = EMPTY;
  let asOf = null;
  let lost = null; // why the last read failed
  let moves = kept.map((m) => (["failed", "sent"].includes(m.phase) ? m : { ...m, phase: "sending", left: true }));
  let lastId = Math.max(0, ...moves.map((m) => m.id));
  let isSeen = false;
  let cameBack = true; // since the last read: a page that was only just loaded is one that the person came to, also when they load it again
  let sending = false;
  let reading = null;
  let readAgain = false;
  let cancelRead = () => {};
  let cancelSend = () => {};
  let endsUnused = false; // a click opened the page, and its server ends when nobody asks it any more
  let files = null; // stands for the files of the page that this tab is made of: those that its server had at the first read
  let isOutdated = false; // the server has others by now

  function draw() {
    const trouble = lost ? [{ what: "server", project: null, text: lost, since: asOf, ...(endsUnused && { clicked: true }) }, ...base.trouble] : base.trouble;
    Object.assign(state, after({ ...base, trouble }, moves), { asOf, isOutdated: isOutdated && !lost });
    listeners.forEach((f) => queueMicrotask(() => f(state))); // a page that fails to draw must not keep a move from being sent
  }

  const change = (id, more) => (moves = moves.map((m) => (m.id === id ? { ...m, ...more } : m)));

  /** What the server says: { ok, said }, or null when no answer came. */
  const hear = (url, options) => ask(url, options).then(async (res) => ({ ok: res.ok, said: await res.json() })).catch(() => null);

  // ---------- reading ----------

  async function read() {
    const unheard = moves.filter(isUnheard).map((m) => m.sentAs), unseen = !isLooking(), back = isSeen && cameBack;
    if (back) cameBack = false;
    const asks = () => hear("/api/desk", { body: { visit: visit(), ...(unseen && { unseen }), ...(back && { back }), ...(unheard.length && { moves: unheard }) }, waits: true });
    const heard = (await asks()) ?? (await new Promise((ok) => later(ok, AGAIN_MS)), await asks());
    if (!heard?.ok) return void (lost = heard?.said.error ?? NO_SERVER);
    const { became = {}, endsUnused: ends = false, page = null, ...said } = heard.said;
    [base, endsUnused] = [said, ends];
    isOutdated ||= page !== (files ??= page);
    [asOf, lost] = [now(), null];
    for (const name of unheard) learn(name, became[name]);
    settle();
  }

  /** What the server says of a move: how it ended, null while SIA is at it, undefined when it never came there. */
  function learn(name, ended) {
    const m = moves.find((x) => x.sentAs === name);
    if (!m || !isUnheard(m)) return;
    if (ended === null) change(m.id, { since: undefined });
    else if (ended && !(ended.unsure && m.phase === "unsure")) conclude(m.id, { ok: ended.status < 400, said: ended });
    else if (m.left) change(m.id, { phase: "unsure", left: false, why: LEFT });
  }

  /** What was sent is over once the records show it, or had the time to. */
  function settle() {
    moves = moves.flatMap((m) => {
      if (!isOut(m)) return m;
      if (shows(base, m)) return arrived(m), [];
      const since = m.since ?? now();
      if (now() - since < SHOWN_MS[m.phase]) return { ...m, since };
      return m.phase === "sent" ? [] : { ...m, phase: "failed", unknown: true, why: notShown(m.why) };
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
      cancelRead = later(look, isLooking() ? READ_MS : UNSEEN_MS);
    });
    return reading;
  }

  /** Whether somebody looks at the page, or SIA's records have to show what was sent. */
  const isLooking = () => isSeen || moves.some((m) => isOut(m) || isUnheard(m));

  /** Says whether the person sees the page. Else it reads about once a minute, for what waits, and tells its server that nobody looks. */
  function seen(yes) {
    isSeen = yes;
    if (yes) return look();
  }

  /** The person comes back to the page, from a terminal perhaps, where they did what it named. So the server looks anew, without its rest. */
  function back() {
    cameBack = true;
    if (isSeen) look();
  }

  // ---------- sending ----------

  async function send({ id, sentAs, url, body }, keepalive = false) {
    change(id, { phase: "sending" });
    draw();
    const gone = lost !== null;
    const heard = await hear(url, { body: { ...body, move: sentAs }, keepalive });
    if (heard) conclude(id, heard);
    else change(id, gone ? { phase: "failed", why: `${NO_SERVER} Nothing was sent.` } : { phase: "unsure", why: UNSURE });
    draw();
    look();
  }

  /** The server's answer to a move. `unsure`: SIA was asked and did not answer in time. `order` says that what was asked for is filed, also where it did not start. */
  function conclude(id, { ok, said }) {
    const m = moves.find((x) => x.id === id), made = said.order ?? null;
    if (!ok) return change(id, said.unsure ? { phase: "unsure", left: false, why: LATE, made } : { phase: "failed", why: said.error, made, filed: said.order !== undefined });
    change(id, { phase: "sent", left: false, result: said.result, made });
    moves = moves.filter((x) => x.id >= id || !isSame(x, m)); // a pause and its end: the later one counts
    arrived(m);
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
    const { saw } = args, issue = find(state, args) ?? state.issues.find((i) => i.need && sawOf(i) === saw) ?? fail("There is no such issue any more.");
    if (saw !== undefined && saw !== sawOf(issue)) fail(`${issue.need?.kind === "question" ? "SIA asks something else by now" : `${nameOf(issue)} is not what you saw any more`}. Nothing was sent; read it again.`, { changed: true });
    if (issue.move && issue.move.phase !== "failed") fail(`${nameOf(issue)} is on its way already. Undo that first, or wait a moment.`);
    return { of: issue, can: issue.can, key: issue.key, project: issue.project, title: issue.title, was: issue };
  }

  /**
   * act("drop", { project, n, text }) and so on, `text` being the person's words, if there are any; an issue is also found by { key }. A no
   * to SIA has its `reason` as well. "ask" takes { project, title, ask, doneWhen, later }, "pause" and "unpause" need nothing.
   * `saw` is sawOf() the issue that the person had before them. When that is another one by now, the error has `changed`. Kept for
   * the page: `wrote`, the person's own words in it, `field`, what stood in the field for them, and `form`, an "ask" as it was written.
   * Returns { said, id, issue, undo }: undo() takes the move back and returns true, or false when it is sent. The two pauses are sent at
   * once. Throws, in words for the person, what cannot be done.
   */
  function act(name, args = {}) {
    const { of, can, ...about } = isMove(name) ? subject(name, args) : fail(`No move is called ${name}.`);
    if (!can.includes(name)) fail("SIA cannot do that now.");
    const { said, ...request } = requestOf(name, of, args);
    const at = now();
    const id = ++lastId;
    const sentAs = `${at.toString(36)}-${Math.random().toString(36).slice(2)}`; // the server keeps by this what became of it
    const move = { id, sentAs, name, ...about, text: args.text ?? args.ask ?? null, wrote: args.wrote ?? null, field: args.field ?? "", form: args.form ?? null, at, due: isPause(name) ? at : at + UNDO_MS, phase: "waiting", why: null, said, made: null, result: null, ...request };
    moves = [...moves.filter((m) => m.phase !== "failed" || !isSame(m, move)), move];
    draw();
    pump();
    return { said, id, issue: issueOf(state, move), undo: () => takeBack(id) };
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
  return { state, act, seen, look, back, flush, forget, on: (f) => (listeners.add(f), () => listeners.delete(f)) };
}
