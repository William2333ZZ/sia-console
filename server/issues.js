// Gathers what is known of every project's issues, and answers at once. GitHub is asked beside that, only while a page wants the list,
// and at most once a minute for each repository. What the home holds is read again on every ask.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { homeIssues, orderName, projectIssues, runsByOrder } from "../src/issues.js";
import { SIA_ITSELF } from "../src/projects.js";
import { OLD_SIA } from "../src/waiting.js";
import { fetchDigest, fetchIssues } from "./github.js";
import { digestOf, readInbox } from "./inbox.js";

const REST_MS = 60 * 1000;
const INBOX_REST_MS = 10 * 1000;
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
    return { issues: null, at: null, error: `The home's own list of issues could not be read: ${e.message}`, whole: true, closedSince: null };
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

const NOTHING = { issues: null, at: null, error: null, whole: true, closedSince: null };
const NO_REPO = { ...NOTHING, error: "The home's settings do not say where these issues are." };

/**
 * Returns { list, read, digestNow, nameOf, sooner }. `liveJson` is the console's data file.
 *   list({ home, sia })        the answer for the page, from what readHome says and SIA's program; docs/design.md has its shape
 *   read({ home, sia })        that answer with what it was made from: { issues, live, inbox, pause }, `inbox` being
 *                              { items, handedUp, error, at } with `at` when it was last read
 *   digestNow(queue, number)   one issue read again: its digest, or null when it is not there
 *   nameOf(queue, digest)      SIA's name for the newest issue with that text in the home's own list, or null
 *   sooner(repo), sooner()     something was just done there, or anywhere, so the next list asks again without the rest
 */
export function issueLists({ liveJson, env, fetch = fetchIssues, fetchOne = fetchDigest, inbox: askInbox = readInbox, now = Date.now }) {
  const repos = new Map(); // repo -> { list, next: when it may be asked again, asking }
  let inbox = { next: NEVER, answer: null, at: null };

  function gitHubList(repo) {
    const r = repos.get(repo) ?? { list: NOTHING, next: NEVER, asking: false };
    repos.set(repo, r);
    if (!r.asking && now() >= r.next) {
      const at = new Date(now()).toISOString();
      Object.assign(r, { asking: true, next: now() + REST_MS });
      fetch(repo, env)
        .then((read) => (r.list = { ...read, at, error: null }))
        .catch((e) => (r.list = { ...r.list, error: e.message }))
        .finally(() => (r.asking = false));
    }
    return r.list;
  }

  function openItems(bin, home) {
    const unread = (error) => ({ items: null, handedUp: null, error, at: inbox.at });
    if (!bin) return unread("The console does not know where SIA's own program is, so it cannot read the inbox.");
    if (now() >= inbox.next) {
      const at = now();
      inbox.next = at + INBOX_REST_MS;
      inbox.answer = askInbox({ bin, home, env })
        .then(({ items, handedUp = [], old }) => (old ? unread(OLD_SIA) : { items, handedUp, error: null, at: (inbox.at = at) }))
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
    if (home.error) return { issues: { at, home: home.error, runs: null, inbox: null, projects: [] }, live: null, inbox: { items: null, handedUp: null, error: null, at: null }, pause: null };
    const asked = await openItems(sia, home.dir);
    const { live, runs, error } = records();
    const projects = home.queues.flatMap((queue) =>
      projectIssues({
        queue,
        list: queue.file ? homeList(queue.file, at) : queue.repo ? gitHubList(queue.repo) : NO_REPO,
        approvals: approvalsOf(queue.records),
        inbox: asked.items,
        serial: home.serial,
        live,
        runs,
      }),
    );
    const last = (p) => p.id === SIA_ITSELF;
    const issues = { at, home: null, runs: error, inbox: asked.error, projects: projects.sort((a, b) => last(a) - last(b) || (a.id < b.id ? -1 : 1)) };
    return { issues, live, inbox: asked, pause: pauseOf(home) };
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
    for (const [name, r] of repos) if (repo === undefined || name === repo) r.next = NEVER;
  }

  return { list, read, digestNow, nameOf, sooner };
}
