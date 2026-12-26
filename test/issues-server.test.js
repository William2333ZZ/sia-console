// POST /api/issues: the issues of every project of a home, on homes with and without GitHub. Fake `gh` and `sia` only.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { chmodSync, copyFileSync, existsSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { fetchIssues } from "../server/github.js";
import { issueLists } from "../server/issues.js";
import { readHome } from "../server/home.js";
import { request } from "./request.js";
import { put, start, tempDir } from "./start.js";

const LOCAL = { github: { kind: "local" }, parallel_attempts: 2, projects: { "my-app": { repo: "local/my-app" } } };
const GITHUB = { github: { kind: "gh", repo: "me/orders" }, parallel_attempts: 2, projects: { "my-app": { repo: "me/my-app" }, own: { repo: "Me/Own", queue: "own" } } };
const NO_RUNS = { records: "none", runs: [], older_runs: [], orders: [] };

const closing = [];
after(async () => {
  await Promise.all(closing.map((close) => close()));
  for (const dir of Object.values(BIN)) rmSync(dir, { recursive: true, force: true }); // the answers of the fake `gh` are big
});

// The programs a server may find, each in a folder of its own. macOS looks at a new program for a second or two before it runs, so all
// tests here share them.
const BIN = { node: tempDir("sia-node-"), gh: tempDir("sia-gh-"), sia: tempDir("sia-sia-") };
put(join(BIN.node, "node"), `#!/bin/sh\nexec "${process.execPath}" "$@"\n`);
for (const name of ["gh", "sia"]) copyFileSync(new URL(`./fakes/${name}.cjs`, import.meta.url), join(BIN[name], name));
for (const name of Object.keys(BIN)) chmodSync(join(BIN[name], name), 0o755);

/** The server on a home of its own. `gh` is the script of the fake one; null leaves the program out. `files` are in the home. */
async function boot({ config = LOCAL, live = NO_RUNS, gh = null, sia = {}, files = {} } = {}) {
  const root = tempDir();
  const script = (next) => put(join(BIN.gh, "gh-script.json"), next);
  script(gh ?? {});
  rmSync(join(BIN.gh, "gh-calls.jsonl"), { force: true });
  put(join(BIN.sia, "sia-script.json"), sia);
  for (const [file, content] of Object.entries(files)) put(join(root, "sia-home/kernel/state", file), content);
  if (live) put(join(root, "live.json"), live);
  const before = process.env.PATH;
  process.env.PATH = [...(gh ? [BIN.gh] : []), BIN.node, "/usr/bin", "/bin"].join(":");
  try {
    const s = await start({ root, config, settings: { liveJson: join(root, "live.json"), exportSeconds: 0, siaBin: join(BIN.sia, "sia") } });
    closing.push(s.close);
    const ask = (path = "/api/issues", body = {}, headers = {}) => request(s.port, { method: "POST", path, body, headers: { Origin: `http://127.0.0.1:${s.port}`, "Content-Type": "application/json", ...headers } });
    const calls = () => (existsSync(join(BIN.gh, "gh-calls.jsonl")) ? readFileSync(join(BIN.gh, "gh-calls.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l).argv) : []);
    return { ...s, ask, calls, script };
  } finally {
    process.env.PATH = before;
  }
}
/** Asks until the answer is as wanted, as a page does that asks again and again. macOS checks a new program at its first start, which can take seconds. */
async function until(s, wanted) {
  for (const end = Date.now() + 20_000; Date.now() < end; ) {
    const answer = (await s.ask()).json();
    if (wanted(answer)) return answer;
    await new Promise((ok) => setTimeout(ok, 25));
  }
  assert.fail("the answer never came");
}
const of = (answer, id) => answer.projects.find((p) => p.id === id);
const allRead = (answer) => answer.projects.every((p) => p.issues || p.error);
const stands = (project) => Object.fromEntries(project.issues.map((i) => [i.order, i.stands.state]));

test("only the page itself may ask", async () => {
  const s = await boot();
  assert.equal((await s.ask()).status, 200);
  assert.equal((await s.ask("/api/issues", {}, { Origin: null })).status, 403, "a program without an Origin");
  assert.equal((await s.ask("/api/issues", {}, { Origin: "http://example.com" })).status, 403);
  assert.equal((await s.ask("/api/issues", {}, { "X-SIA-Key": null })).status, 401);
  assert.equal((await s.ask("/api/issues", {}, { "Content-Type": "text/plain" })).status, 415);
  assert.equal((await request(s.port, { path: "/api/issues" })).status, 405);
});

test("a home that keeps its Orders itself: all is there at once, and GitHub is not needed", async () => {
  const issue = (number, more = {}) => ({ number, title: `T${number}`, body: `B${number}`, labels: ["project:my-app"], state: "open", blocked_by: [], comments: [], closed_at: null, state_reason: null, author: null, ...more });
  const s = await boot({
    live: { records: "read", runs: [{ id: "a-0002", state: "waiting", ended: null }], older_runs: [], orders: [{ order: "#1", run: "a-0001", state: "succeeded", opened: "2026-12-24T09:00:00+08:00", changed: "2026-12-24T10:00:00+08:00" }, { order: "#2", run: "a-0002", state: "waiting", opened: "2026-12-25T09:00:00+08:00", changed: "2026-12-25T10:00:00+08:00" }] },
    sia: { items: [{ number: 14, kind: "question", run: "a-0002", order: "#2", about: "", text: "Which?", triage: "" }] },
    files: {
      "local-queue.json": { next: 6, prs: {}, issues: { 1: issue(1, { state: "closed", closed_at: "2026-12-24T10:00:01+08:00", state_reason: "completed" }), 2: issue(2), 3: issue(3, { labels: [] }), 4: issue(4), 5: issue(5, { labels: ["needs-triage", "project:my-app"] }) } },
      "items.json": { 2: { approved: true, lock: { title: "T2", body: "B2", project: "my-app", locked_at: "2026-12-25T08:59:00+08:00" } }, 4: { approved: true, lock: { title: "T4", body: "B4", project: "my-app" } }, 5: { approved: false, lock: null, source: "a-0001" } },
    },
  });
  const answer = (await s.ask()).json();
  assert.deepEqual([answer.home, answer.runs, answer.inbox, answer.projects.map((p) => p.id)], [null, null, null, ["my-app", "sia"]]);
  const app = of(answer, "my-app");
  assert.match(app.issues[0].digest, /^[0-9a-f]{64}$/);
  assert.deepEqual({ ...app.issues[0], digest: "" }, {
    order: "#2", number: 2, title: "T2", body: "B2", whole: true, digest: "", labels: ["project:my-app"], author: null, opened: "2026-12-25T09:00:00+08:00", changed: "2026-12-25T10:00:00+08:00", closed: null,
    url: null, from: null, approved: "2026-12-25T08:59:00+08:00", held: null, first: null, run: { id: "a-0002", state: "waiting" }, stands: { state: "needs-you", why: "question", on: [14] },
  });
  assert.deepEqual(stands(app), { "#2": "needs-you", "#4": "up-next", "#5": "unsorted", "#1": "done" });
  assert.deepEqual([app.repo, app.error, app.at === answer.at, app.issues.find((i) => i.number === 5).from], [null, null, true, "a-0001"]);
  assert.deepEqual(app.issues.map((i) => i.approved !== null), [true, false, false, false], "when it was approved: only where the home says so");
  assert.deepEqual(stands(of(answer, "sia")), { "#3": "not-approved" });
});

test("a new home, and a home without a project: no issue yet, which is known", async () => {
  const none = { issues: [], error: null, whole: true, closedSince: null, approvals: null };
  for (const [config, ids] of [[LOCAL, ["my-app", "sia"]], [{ github: { kind: "local" } }, ["sia"]]]) {
    const answer = (await (await boot({ config })).ask()).json();
    assert.deepEqual(answer.projects.map(({ id, repo, at, ...said }) => [id, repo, typeof at, said]), ids.map((id) => [id, null, "string", none]));
  }
  const early = (await (await boot({ live: null })).ask()).json();
  assert.deepEqual([early.runs, of(early, "sia").issues], ["The data about SIA's Runs is not there yet.", []]);
});

test("what the home holds and cannot be read is said, and is no empty list and no state", async () => {
  const queue = { next: 2, prs: {}, issues: { 1: { number: 1, title: "A", body: "", labels: [], state: "open", blocked_by: [] } } };
  const noList = of((await (await boot({ files: { "local-queue.json": "{oops" } })).ask()).json(), "my-app");
  assert.deepEqual([noList.issues, noList.at], [null, null]);
  assert.match(noList.error, /^SIA's own list of them is damaged or locked \(/);

  for (const broken of ["{oops", "[]"]) {
    const sia = of((await (await boot({ files: { "local-queue.json": queue, "items.json": broken } })).ask()).json(), "sia");
    assert.match(sia.approvals, /^SIA's approvals could not be read: /);
    assert.deepEqual(sia.issues[0].stands, { state: "not-known", why: "approvals", on: [] });
  }

  const live = { records: "read", runs: [{ id: "a-0001", state: "waiting" }], older_runs: [], orders: [{ order: "#1", run: "a-0001", state: "waiting" }] };
  for (const [sia, said] of [[{ fail: { inbox: "disk full" } }, /disk full/], [{ old: true, printed: "" }, /./]]) {
    const answer = (await (await boot({ live, sia, files: { "local-queue.json": queue } })).ask()).json();
    assert.match(answer.inbox, said);
    assert.deepEqual(of(answer, "sia").issues[0].stands, { state: "not-known", why: "inbox", on: [] });
  }
  const noRuns = (await (await boot({ live: { ...live, records: "unreadable" }, files: { "local-queue.json": queue } })).ask()).json();
  assert.deepEqual([noRuns.runs, of(noRuns, "sia").issues[0].stands.state], ["SIA's records could not be read.", "not-known"]);
});

test("a home on GitHub: the first answer does not wait for it, and then every project has its own issues", async () => {
  const s = await boot({
    config: GITHUB,
    gh: {
      repos: {
        "me/orders": { delayMs: 300, open: [{ number: 3, labels: ["project:my-app"], title: "In mine", body: "text" }, { number: 4 }, { number: 5, author: { login: "stranger" } }], closed: [{ number: 1, labels: ["project:my-app"] }] },
        "Me/Own": { open: [{ number: 3, blockedBy: { nodes: [{ number: 2, state: "OPEN", repository: { nameWithOwner: "me/own" } }] } }, { number: 2 }] },
      },
    },
    files: { "items.json": { 4: { approved: true, lock: { title: "t", body: "b" } } }, "projects/own/queue/me/own/items.json": { 3: { approved: true, lock: { title: "t", body: "b", project: "own" } } } },
  });
  const first = (await s.ask()).json();
  assert.deepEqual(first.projects.map((p) => [p.id, p.repo, p.issues, p.at, p.error]), [["my-app", "me/orders", null, null, null], ["own", "Me/Own", null, null, null], ["sia", "me/orders", null, null, null]]);

  const answer = await until(s, allRead);
  assert.deepEqual(answer.projects.map(stands), [{ "#3": "not-approved", "#1": "closed" }, { "own#3": "held", "own#2": "not-approved" }, { "#5": "outside", "#4": "up-next" }]);
  assert.deepEqual(of(answer, "own").issues[0].stands.on, ["own#2"]);
  const mine = of(answer, "my-app").issues[0];
  assert.deepEqual([mine.title, mine.body, mine.url, mine.author, mine.opened, mine.changed], ["In mine", "text", "https://github.com/me/orders/issues/3", "me", "2026-12-01T08:00:00Z", "2026-12-02T08:00:00Z"]);
  for (let i = 0; i < 5; i++) await s.ask();
  assert.deepEqual(s.calls().map((a) => a.slice(0, 2).join(" ")), ["api graphql", "api graphql"], "one request for each repository, however often a page asks");
});

test("one repository that does not answer does not hide the others", async () => {
  const s = await boot({ config: GITHUB, gh: { repos: { "me/orders": { hangs: true }, "Me/Own": { open: [{ number: 1 }] } } } });
  const answer = await until(s, allRead);
  assert.deepEqual(answer.projects.map((p) => [p.id, p.issues?.length ?? null, p.at !== null]), [["my-app", null, false], ["own", 1, true], ["sia", null, false]]);
  assert.equal(of(answer, "sia").error, "GitHub did not answer in time");
  const gone = await until(await boot({ config: GITHUB, gh: { repos: {} } }), allRead);
  assert.match(of(gone, "own").error, /Could not resolve to a Repository with the name 'Me\/Own'/);
});

test("without `gh`, or without a repository in the settings, that is what the answer says", async () => {
  const noGh = await until(await boot({ config: GITHUB }), allRead);
  for (const p of noGh.projects) assert.deepEqual([p.issues, p.error], [null, "the gh program is not on this computer"]);
  const s = await boot({ config: { projects: { "my-app": { repo: "me/my-app" } } }, gh: {} });
  for (const p of (await s.ask()).json().projects) assert.deepEqual([p.issues, p.error], [null, "The home's settings do not say where these issues are."]);
  assert.deepEqual(s.calls(), []);
});

test("a home whose settings cannot be read has no projects to tell of", async () => {
  const s = await boot();
  put(join(s.home, "kernel/config.json"), "{oops");
  const answer = (await s.ask()).json();
  assert.match(answer.home, /is not valid JSON/);
  assert.deepEqual(answer.projects, []);
});

test("60 open and 500 closed issues on GitHub are one request, and the answer says how far back the closed ones go", async () => {
  const closed = Array.from({ length: 500 }, (_, n) => ({ number: 600 - n, updatedAt: new Date(Date.UTC(2026, 11, 20) - n * 3600e3).toISOString() }));
  const open = (length) => Array.from({ length }, (_, n) => ({ number: n + 1, body: "x".repeat(60000) }));
  const s = await boot({ config: { ...GITHUB, projects: { own: GITHUB.projects.own } }, gh: { repos: { "me/orders": { open: open(60), closed }, "Me/Own": { open: open(101) } } } });
  const [own, sia] = (await until(s, allRead)).projects;
  assert.deepEqual([sia.issues.filter((i) => !i.closed).length, sia.issues.filter((i) => i.closed).length, sia.whole, sia.closedSince], [60, 30, true, closed[29].updatedAt]);
  assert.deepEqual([own.issues.length, own.whole, own.closedSince], [100, false, null], "with more open ones than that, the answer says that some are missing");
  assert.equal(s.calls().length, 2);
});

test("after the person filed an Order from the page, or answered SIA there, the next list asks GitHub again at once", async () => {
  const s = await boot({ config: GITHUB, gh: { repos: { "me/orders": {}, "Me/Own": {} } }, sia: { items: [] } });
  const asked = (name) => s.calls().filter((a) => a[1] === "graphql" && a.includes(`name=${name}`)).length;
  await until(s, allRead);
  s.script({ repos: { "me/orders": { open: [{ number: 42, labels: ["project:my-app"] }] }, "Me/Own": {} } });
  assert.equal((await s.ask("/api/waiting/order", { repo: "my-app", where: "me/orders", title: "New", body: "b" })).status, 200);
  await until(s, (a) => of(a, "my-app").issues.length === 1);
  assert.deepEqual([asked("orders"), asked("Own")], [2, 1], "only where something was done");
  assert.equal((await s.ask("/api/waiting/resume", { n: 3 })).status, 200);
  await until(s, () => asked("Own") === 2);
});

test("what became of a pull request that SIA left to the person is GitHub's word", async () => {
  const run = (n, to_merge) => ({ id: `a-000${n}`, order: `#${n}`, title: `T${n}`, agency: "my-app", state: "succeeded", started: "2026-12-24T09:00:00+08:00", ended: "2026-12-24T10:00:00+08:00", stations: [], to_merge });
  const pull = (n, where = "github.com/me/my-app") => ({ number: n, url: `https://${where}/pull/${n}` });
  const pulls = { 12: { state: "MERGED", mergedAt: "2026-12-24T11:00:00Z", closedAt: "2026-12-24T11:00:00Z" }, 13: { state: "CLOSED", mergedAt: null, closedAt: "2026-12-24T12:00:00Z" }, 14: { state: "OPEN", mergedAt: null, closedAt: null } };
  const runs = [run(1, pull(12)), run(2, pull(13))], older_runs = [run(3, pull(14)), run(4, pull(15, "example.com/me/my-app")), run(5, null)];
  const s = await boot({
    config: GITHUB,
    live: { ...NO_RUNS, records: "read", runs, older_runs, orders: [...runs, ...older_runs].map((r) => ({ order: r.order, run: r.id, state: r.state, ended: r.ended })) },
    gh: { repos: { "me/orders": { closed: [1, 2, 3, 4, 5].map((number) => ({ number, labels: ["project:my-app"] })) }, "Me/Own": {}, "me/my-app": { pulls } } },
  });
  let state;
  for (let i = 0; i < 200 && !state?.issues.some((x) => x.key === "#1" && x.state === "done"); i++) {
    state = (await s.ask("/api/desk")).json();
    await new Promise((ok) => setTimeout(ok, 25));
  }
  assert.deepEqual(Object.fromEntries(state.issues.map((i) => [i.key, i.state])), { "#1": "done", "#2": "dropped", "#3": "needs", "#4": "needs", "#5": "done" });
  const asked = s.calls().filter((a) => a.some((x) => x.includes("pullRequest(")));
  assert.deepEqual(asked.map((a) => a.slice(4)), [["-f", "owner=me", "-f", "name=my-app"]], "one request for all of a repository, and none for an address that is not on GitHub");
});

// ---------- how often, by the clock ----------

/** The lists of a home with two repositories, on a clock and a GitHub of the test's own. `more` goes to issueLists as it is. */
function onClock(more = {}) {
  const home = readHome(join(put(join(tempDir(), "h/kernel/config.json"), GITHUB), "../.."));
  const liveJson = put(join(tempDir(), "live.json"), NO_RUNS);
  const t = { ms: Date.parse("2026-12-25T10:00:00Z"), asked: [], pulls: [], inboxes: 0 };
  const lists = issueLists({
    liveJson,
    env: {},
    pulls: (repo, numbers) => new Promise((ok, fail) => t.pulls.push({ repo, numbers, answer: (told) => (told ? ok(told) : fail(new Error("no route"))) })),
    now: () => t.ms,
    inbox: async () => ({ items: (t.inboxes++, []) }),
    fetch: (repo) => new Promise((ok, fail) => t.asked.push({ repo, answer: (problem, passes = false) => (problem ? fail(Object.assign(new Error(problem), { passes })) : ok({ issues: [], whole: true, closedSince: null })) })),
    ...more,
  });
  const list = async () => {
    await new Promise((ok) => setImmediate(ok));
    return (await lists.list({ home, sia: "/bin/sia" })).projects;
  };
  const left = (...numbers) => put(liveJson, { ...NO_RUNS, runs: numbers.map((n) => ({ to_merge: { number: n, url: `https://github.com/me/my-app/pull/${n}` } })) });
  const pulls = async () => {
    await new Promise((ok) => setImmediate(ok));
    return Object.fromEntries(Object.entries((await lists.read({ home, sia: "/bin/sia" })).pulls).map(([url, p]) => [url.split("/").at(-1), p.state]));
  };
  return { ...lists, t, list, left, pulls };
}

test("a repository is asked at most once a minute, only when a page asks, and never twice at the same time", async () => {
  const { t, list } = onClock();
  await Promise.all([list(), list(), list()]);
  assert.deepEqual(t.asked.map((a) => a.repo).sort(), ["Me/Own", "me/orders"]);
  t.ms += 90_000;
  await list();
  assert.equal(t.asked.length, 2, "the first questions are not answered yet");
  t.asked.forEach((a) => a.answer());
  await list();
  assert.equal(t.asked.length, 4);
  t.asked.forEach((a) => a.answer());
  t.ms += 59_999;
  await list();
  assert.equal(t.asked.length, 4);
  t.ms += 1;
  await list();
  assert.equal(t.asked.length, 6);
  assert.equal(t.inboxes, 3, "and `sia inbox` at most every ten seconds");
});

test("when GitHub fails later, the earlier list stays, with the time it is from and the reason", async () => {
  const { t, list } = onClock();
  await list();
  t.asked.forEach((a) => a.answer());
  await list();
  t.ms += 60_000;
  await list();
  t.asked.slice(2).forEach((a) => a.answer(a.repo === "Me/Own" ? "no route" : null));
  assert.deepEqual((await list()).map((p) => [p.id, p.issues, p.at, p.error]), [
    ["my-app", [], "2026-12-25T10:01:00.000Z", null],
    ["own", [], "2026-12-25T10:00:00.000Z", "no route"],
    ["sia", [], "2026-12-25T10:01:00.000Z", null],
  ]);
});

test("a way to GitHub that breaks is tried again within seconds, and is news only when it stays broken", async () => {
  const { t, list } = onClock({ again: [1, 1, 1] });
  const own = async () => (({ at, error }) => [at, error])((await list()).find((p) => p.id === "own"));
  /** The nth question about that repository, once it is asked. */
  const question = async (n) => {
    for (const end = Date.now() + 5_000; Date.now() < end; await new Promise((ok) => setTimeout(ok, 1))) {
      const asked = t.asked.filter((a) => a.repo === "Me/Own");
      if (asked.length === n) return asked[n - 1];
    }
    assert.fail(`it was not asked ${n} times`);
  };
  await list();
  for (const n of [1, 2]) {
    (await question(n)).answer("no route", true);
    assert.deepEqual(await own(), [null, null], "a hiccup is no news");
  }
  (await question(3)).answer();
  assert.deepEqual(await own(), ["2026-12-25T10:00:00.000Z", null]);
  t.ms += 60_000;
  await list();
  for (const n of [4, 5, 6, 7]) (await question(n)).answer("no route", true);
  assert.deepEqual(await own(), ["2026-12-25T10:00:00.000Z", "no route"], "four times is news, and the earlier list stays");
  t.ms += 60_000;
  await list();
  (await question(8)).answer("no such repository");
  assert.deepEqual(await own(), ["2026-12-25T10:00:00.000Z", "no such repository"], "GitHub's own answer is said at once");
});

test("a broken way to GitHub is named in plain words, and is told apart from an answer of GitHub", async () => {
  const why = (error) => {
    put(join(BIN.gh, "gh-script.json"), { repos: { "me/own": { error } } });
    return fetchIssues("me/own", { PATH: [BIN.gh, BIN.node, "/usr/bin", "/bin"].join(":") }).then(assert.fail, (e) => [e.message, e.passes]);
  };
  assert.deepEqual(await why('Post "https://api.github.com/graphql": EOF'), ["GitHub could not be reached (EOF)", true]);
  assert.deepEqual(await why("HTTP 502: Bad Gateway (https://api.github.com/graphql)"), ["HTTP 502: Bad Gateway (https://api.github.com/graphql)", true]);
  assert.deepEqual(await why("gh: Could not resolve to a Repository with the name 'me/own'."), ["gh: Could not resolve to a Repository with the name 'me/own'.", false]);
});

test("a merged pull request is asked about once, an open or closed one again after a minute, and no answer changes nothing", async () => {
  const { t, left, pulls } = onClock();
  left(12, 13, 14);
  assert.deepEqual([await pulls(), await pulls()], [{}, {}], "the page does not wait for it");
  assert.deepEqual(t.pulls.map((a) => [a.repo, a.numbers]), [["me/my-app", [14, 13, 12]]]);
  t.pulls[0].answer({ 12: { state: "merged" }, 13: { state: "closed" }, 14: { state: "open" } });
  assert.deepEqual(await pulls(), { 12: "merged", 13: "closed", 14: "open" });
  t.ms += 59_999;
  await pulls();
  assert.equal(t.pulls.length, 1);
  t.ms += 1;
  await pulls();
  assert.deepEqual(t.pulls.at(-1).numbers, [14, 13], "a closed one can be opened again");
  t.pulls[1].answer(null);
  assert.deepEqual(await pulls(), { 12: "merged", 13: "closed", 14: "open" });
  left(12);
  t.ms += 60_000;
  await pulls();
  assert.equal(t.pulls.length, 2, "nothing is left to ask");
});

test("something done while a question is under way is asked for again when the answer is in", async () => {
  const { t, list, sooner } = onClock();
  await list();
  sooner("me/orders");
  await list();
  assert.equal(t.asked.length, 2);
  t.asked.forEach((a) => a.answer());
  await list();
  assert.deepEqual(t.asked.slice(2).map((a) => a.repo), ["me/orders"]);
});
