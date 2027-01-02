// The page's state, made of what the server read. The server gives each part as it is (server/desk.py), and only what the page does not have yet.
import { desk } from "./desk.js";
import { projectIssues, runsByOrder } from "./issues.js";
import { SIA_ITSELF } from "./projects.js";
import { stateOfRecords } from "./read-only.js";

const NOTHING = { at: null, value: null, error: null };
const NO_LIST = { issues: null, whole: true, closedSince: null };
const iso = (ms) => (ms === null ? null : new Date(ms).toISOString());

/** What the parts say of the issues: { at, home, runs, inbox, projects }, each of the three being why it could not be read. */
export function issuesOf(parts, now) {
  const { error: home, queues } = parts.home.value, at = iso(now);
  if (home) return { at, home, runs: null, inbox: null, projects: [] };
  const live = liveOf(parts), runs = runsByOrder(live), last = (p) => p.id === SIA_ITSELF;
  const projects = queues.flatMap((queue) => {
    const list = parts[`issues:${queue.name}`], approvals = parts[`approvals:${queue.name}`];
    const { items, handedUp } = inboxOf(parts), left = handedUp && handedUp.map((m) => m.order).filter(Boolean);
    return projectIssues({ queue, list: { ...(list.value ?? NO_LIST), at: iso(list.at), error: list.error }, approvals: { ...approvals.value, error: approvals.error }, inbox: items, left, live, runs });
  });
  return { at, home: null, runs: parts.live.error ?? (runs ? null : "SIA's records could not be read."), inbox: parts.inbox.error, projects: projects.sort((a, b) => b.connected - a.connected || last(a) - last(b) || (a.id < b.id ? -1 : 1)) };
}

/** The records, which say themselves from when they are. */
const liveOf = ({ live = NOTHING }) => live.value && { ...live.value, generated_at: live.at };

/** An inbox that could not be read is not known, whatever was read before: what waited then can be answered by now. */
function inboxOf({ inbox = NOTHING }) {
  const { items, handedUp, advice } = (inbox.error === null && inbox.value) || { items: null, handedUp: null, advice: [] };
  return { items, handedUp, advice, error: inbox.error, at: inbox.at };
}

const pullsOf = ({ pulls = NOTHING }) => ({ known: pulls.value ?? {}, error: pulls.error, at: pulls.at });

/** The whole state of `parts`, each { at, value, error } by its name. `visit`: when the person looked last, `now`: the server's time, both in ms. */
export function stateOf(parts, { visit, now }) {
  const { pause, able, ...home } = parts.home.value, doing = parts.doing ?? NOTHING;
  const { at, value, error } = parts.meters ?? NOTHING;
  const trees = Object.entries(parts).flatMap(([name, { value, error, at }]) => (name.startsWith("folders:") ? [[name.slice("folders:".length), { answer: value, error, at }]] : []));
  return { ...desk({
    issues: issuesOf(parts, now), live: liveOf(parts), inbox: inboxOf(parts), trees: Object.fromEntries(trees), pulls: pullsOf(parts), home, pause, able,
    doing: { runs: {}, closed: null, tests: null, held: null, bring: null, heard: null, ...doing.value, at: doing.at }, visit, now,
  }), meters: { at, value, error } };
}

/**
 * The page's way to its state: `ask`, only that the answer to /api/desk is the state. It keeps the parts, and asks for what is new. Where the
 * server refuses every request but reading (tools/serve.py), the state is made of the records alone.
 */
export function stateFrom(ask) {
  let parts = {}, refuses = false;
  const answer = (status, said) => ({ ok: status < 400, status, json: async () => said });
  return async (url, options) => {
    if (url !== "/api/desk") return ask(url, options);
    const { visit, ...more } = options.body;
    if (!refuses) {
      const have = Object.fromEntries(Object.entries(parts).map(([name, { tag }]) => [name, tag]));
      const res = await ask(url, { ...options, body: { ...more, have } });
      if (res.ok) {
        const { now, parts: told, ...said } = await res.json();
        parts = Object.fromEntries(Object.entries(told).map(([name, part]) => [name, { ...parts[name], ...part }]));
        try {
          return answer(200, { ...stateOf(parts, { visit, now }), ...said });
        } catch (e) {
          console.error(e);
          return answer(500, { error: "The page could not be made of what its server said." });
        }
      }
      if (res.status !== 405) return res;
      refuses = true;
    }
    const res = await ask("./data/live.json", { waits: true });
    return res.ok ? answer(200, stateOfRecords(await res.json(), { visit, now: Date.now() })) : answer(res.status, { error: "SIA’s records are not there yet." });
  };
}
