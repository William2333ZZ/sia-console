// Gathers what is known of every project's issues, and answers at once. GitHub is asked beside that, only while a page wants the list,
// and at most once a minute for each repository. What the home holds is read again on every ask.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { homeIssues, projectIssues, runsByOrder } from "../src/issues.js";
import { SIA_ITSELF } from "../src/projects.js";
import { OLD_SIA } from "../src/waiting.js";
import { fetchIssues } from "./github.js";
import { readInbox } from "./inbox.js";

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
    return { issues: homeIssues(ifThere(file, { issues: {} })), at, error: null, whole: true, closedSince: null };
  } catch (e) {
    return { issues: null, at: null, error: `The home's own list of issues could not be read: ${e.message}`, whole: true, closedSince: null };
  }
}

const NOTHING = { issues: null, at: null, error: null, whole: true, closedSince: null };
const NO_REPO = { ...NOTHING, error: "The home's settings do not say where these issues are." };

/**
 * Returns { list, sooner }. `liveJson` is the console's data file. list({ home, sia }) is the answer for the page, from what readHome
 * says and SIA's program; docs/design.md has its shape. sooner(repo), or sooner() for all: something was just done there, so the next
 * list asks again without the rest.
 */
export function issueLists({ liveJson, env, fetch = fetchIssues, inbox: askInbox = readInbox, now = Date.now }) {
  const repos = new Map(); // repo -> { list, next: when it may be asked again, asking }
  let inbox = { next: NEVER, answer: null };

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
    if (!bin) return { items: null, error: "The console does not know where SIA's own program is, so it cannot read the inbox." };
    if (now() >= inbox.next) {
      const answer = askInbox({ bin, home, env }).then(({ items, old }) => (old ? { items: null, error: OLD_SIA } : { items, error: null }));
      inbox = { next: now() + INBOX_REST_MS, answer: answer.catch((e) => ({ items: null, error: e.message })) };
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

  async function list({ home, sia }) {
    const at = new Date(now()).toISOString();
    if (home.error) return { at, home: home.error, runs: null, inbox: null, projects: [] };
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
    return { at, home: null, runs: error, inbox: asked.error, projects: projects.sort((a, b) => last(a) - last(b) || (a.id < b.id ? -1 : 1)) };
  }

  function sooner(repo) {
    inbox.next = NEVER;
    for (const [name, r] of repos) if (repo === undefined || name === repo) r.next = NEVER;
  }

  return { list, sooner };
}
