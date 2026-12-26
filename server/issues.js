// Gathers what is known of every project's issues, and answers at once. GitHub is asked beside that, only while a page wants the list,
// and at most once a minute for each repository. What the home holds is read again on every ask.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as rest } from "node:timers/promises";
import { homeIssues, orderName, projectIssues, runsByOrder } from "../src/issues.js";
import { SIA_ITSELF } from "../src/projects.js";
import { OLD_SIA } from "../src/waiting.js";
import { fetchDigest, fetchIssues, fetchPulls } from "./github.js";
import { digestOf, readInbox } from "./inbox.js";

const REST_MS = 60 * 1000;
const AGAIN_MS = [1000, 3000, 6000]; // the waits of SIA's Kernel, before it says that GitHub could not be read
const INBOX_REST_MS = 10 * 1000;
const PULLS_MAX = 100; // in one question
const NEVER = -Infinity;

const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const asJson = (file) => JSON.parse(readFileSync(file, "utf8"));
/** A file that SIA writes once there is something to write. Not there: `empty`. Any other trouble is thrown. */
function ifThere(file, empty) {
  try {
    return asJson(file);
  } catch (e) {
    if (e.code === "ENOENT") return empty;
    throw e;
  }
}

/** SIA's approvals in one queue. Without a file there is none yet; one that cannot be read is an error, never "none". */
function approvalsOf(records) {
  let closing = [];
  try {
    // Orders that are done, which SIA could not close on GitHub yet
    closing = ifThere(join(records, "github-todo.json"), []).filter((t) => t?.op === "close").map((t) => t.issue ?? Number(String(t.ref).split("#").at(-1)));
  } catch {} // SIA itself then goes on without the list
  try {
    const items = ifThere(join(records, "items.json"), {});
    if (!isObj(items)) throw new Error("the file holds something else");
    return { items, closing, error: null };
  } catch (e) {
    return { items: null, closing, error: `SIA's approvals could not be read: ${e.message}` };
  }
}

/** The issues that the home keeps itself. */
function homeList(file, at) {
  try {
    return { issues: homeIssues(ifThere(file, { issues: {} }), digestOf), at, error: null, whole: true, closedSince: null };
  } catch (e) {
    return { issues: null, at: null, error: `SIA's own list of them is damaged or locked (${e.message})`, whole: true, closedSince: null };
  }
}

/** The person's own pause, { since, why }, while it lasts. The file being there is the pause, whatever is in it. */
function pauseOf(home) {
  try {
    const said = ifThere(join(home.dir, "kernel/state/paused.json"), null);
    return said && { since: said.since ?? null, why: said.why || null };
  } catch {
    return { since: null, why: null };
  }
}

const PULL = /^https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/pull\/(\d+)$/;
/** The pull requests that Runs left to the person: repo -> their numbers, once each. */
function pullsLeft(live) {
  const out = new Map();
  for (const r of [live?.desk?.runs, live?.older_runs, live?.runs].flatMap((runs) => (Array.isArray(runs) ? runs : []))) {
    const [, repo, n] = PULL.exec(r?.to_merge?.url) ?? [];
    if (repo) out.set(repo, (out.get(repo) ?? new Set()).add(Number(n)));
  }
  return out;
}

const NOTHING = { issues: null, at: null, error: null, whole: true, closedSince: null };
const NO_REPO = { ...NOTHING, error: "The home's settings do not say where these issues are." };

/**
 * Returns { list, read, digestNow, nameOf, sooner }. `liveJson` is the console's data file.
 *   list({ home, sia })        the answer for the page, from what readHome says and SIA's program; docs/design.md has its shape
 *   read({ home, sia })        that answer with what it was made from: { issues, live, inbox, pause, pulls }, `inbox` being
 *                              { items, handedUp, advice, error, at } with `at` when it was last read, and `pulls` what is known of the pull
 *                              requests that SIA left to the person, by their address: { state, at } of fetchPulls()
 *   digestNow(queue, number)   one issue read again: its digest, or null when it is not there
 *   nameOf(queue, digest)      SIA's name for the newest issue with that text in the home's own list, or null
 *   sooner(repo), sooner()     something was just done there, or anywhere, so the next list asks again without the rest
 */
export function issueLists({ liveJson, env, fetch = fetchIssues, fetchOne = fetchDigest, pulls: askPulls = fetchPulls, inbox: askInbox = readInbox, now = Date.now, again = AGAIN_MS }) {
  const repos = new Map(); // repo -> { list, next: when it may be asked again, asking }
  const left = new Map(); // the same with `known`, what became of its pull requests by their number
  let inbox = { next: NEVER, answer: null, at: null };

  /** Asks GitHub, and once more after each wait while it fails in a way that passes. So a hiccup is no news on the page. */
  async function patiently(ask) {
    for (const ms of again) {
      try {
        return await ask();
      } catch (e) {
        if (!e.passes) throw e;
        await rest(ms, null, { ref: false });
      }
    }
    return ask();
  }

  function gitHubList(repo) {
    const r = repos.get(repo) ?? { list: NOTHING, next: NEVER, asking: false };
    repos.set(repo, r);
    if (!r.asking && now() >= r.next) {
      const at = new Date(now()).toISOString();
      Object.assign(r, { asking: true, next: now() + REST_MS });
      patiently(() => fetch(repo, env))
        .then((read) => (r.list = { ...read, at, error: null }))
        .catch((e) => (r.list = { ...r.list, error: e.message }))
        .finally(() => (r.asking = false));
    }
    return r.list;
  }

  /** What became of the pull requests left to the person. One that was merged stays merged, so it is asked about once. */
  function becameOf(live) {
    const known = {};
    for (const [repo, numbers] of pullsLeft(live)) {
      const r = left.get(repo) ?? { known: {}, next: NEVER, asking: false };
      left.set(repo, r);
      const open = [...numbers].filter((n) => r.known[n]?.state !== "merged").sort((a, b) => b - a).slice(0, PULLS_MAX);
      if (open.length && !r.asking && now() >= r.next) {
        Object.assign(r, { asking: true, next: now() + REST_MS });
        patiently(() => askPulls(repo, open, env))
          .then((told) => Object.assign(r.known, told))
          .catch(() => {}) // the page says that it does not know
          .finally(() => (r.asking = false));
      }
      for (const n of numbers) if (r.known[n]) known[`https://github.com/${repo}/pull/${n}`] = r.known[n];
    }
    return known;
  }

  function openItems(bin, home) {
    const unread = (error) => ({ items: null, handedUp: null, advice: [], error, at: inbox.at });
    if (!bin) return unread("The console does not know where SIA's own program is, so it cannot read the inbox.");
    if (now() >= inbox.next) {
      const at = now();
      inbox.next = at + INBOX_REST_MS;
      inbox.answer = askInbox({ bin, home, env })
        .then(({ items, handedUp = [], advice = [], old }) => (old ? unread(OLD_SIA) : { items, handedUp, advice, error: null, at: (inbox.at = at) }))
        .catch((e) => unread(e.message));
    }
    return inbox.answer;
  }

  function records() {
    try {
      const live = asJson(liveJson);
      const runs = runsByOrder(live);
      return { live, runs, error: runs ? null : "SIA's records could not be read." };
    } catch (e) {
      return { live: null, runs: undefined, error: e.code === "ENOENT" ? "The data about SIA's Runs is not there yet." : `The data about SIA's Runs could not be read: ${e.message}` };
    }
  }

  async function read({ home, sia }) {
    const at = new Date(now()).toISOString();
    if (home.error) return { issues: { at, home: home.error, runs: null, inbox: null, projects: [] }, live: null, inbox: { items: null, handedUp: null, advice: [], error: null, at: null }, pause: null, pulls: {} };
    const asked = await openItems(sia, home.dir);
    const { live, runs, error } = records();
    const projects = home.queues.flatMap((queue) =>
      projectIssues({
        queue,
        list: queue.file ? homeList(queue.file, at) : queue.repo ? gitHubList(queue.repo) : NO_REPO,
        approvals: approvalsOf(queue.records),
        inbox: asked.items,
        live,
        runs,
      }),
    );
    const last = (p) => p.id === SIA_ITSELF;
    const issues = { at, home: null, runs: error, inbox: asked.error, projects: projects.sort((a, b) => last(a) - last(b) || (a.id < b.id ? -1 : 1)) };
    return { issues, live, inbox: asked, pause: pauseOf(home), pulls: becameOf(live) };
  }
  const list = async (known) => (await read(known)).issues;

  function atHome(queue) {
    const { issues, error } = homeList(queue.file, null);
    if (error) throw new Error(error);
    return issues;
  }
  const digestNow = async (queue, number) => (queue.file ? (atHome(queue).find((i) => i.number === number)?.digest ?? null) : fetchOne(queue.repo, number, env));
  function nameOf(queue, digest) {
    const number = Math.max(...atHome(queue).filter((i) => i.digest === digest).map((i) => i.number));
    return number > 0 ? orderName(queue, number) : null;
  }

  function sooner(repo) {
    inbox.next = NEVER;
    for (const [name, r] of [...repos, ...left]) if (repo === undefined || name === repo) r.next = NEVER;
  }

  /** Whether SIA runs, as its records say it; null when they do not. */
  const running = () => records().live?.running ?? null;

  return { list, read, running, digestNow, nameOf, sooner };
}
