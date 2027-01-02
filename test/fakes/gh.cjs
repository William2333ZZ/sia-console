#!/usr/bin/env node
// Stands in for `gh` in tests. Reads gh-script.json next to itself and records each call in gh-calls.jsonl.
// `repos` in the script answers the question for a repository's issues (`gh api graphql`), as GitHub does: { "owner/name": { open: [node],
// closed: [node], error, delayMs, hangs } }. A node needs its number only. A repository that is not there cannot be resolved; for one
// that `hangs` the program is stopped by a signal, as after its time is over. `pulls` in it, { number: { state, mergedAt, closedAt, mergeable,
// rollup } }, answers the question for pull requests, and `checksError` is why it refuses one that asks for their checks too. `mine` are the person's own repositories, [{ nameWithOwner, isPrivate, pushedAt }], as `gh repo list`
// gives them after `mineMs`, and `mineError` is why it cannot. To file an issue takes `createMs`, and `createError` is why it cannot.
const fs = require("node:fs");
const path = require("node:path");

const here = (f) => path.join(__dirname, f);
const s = JSON.parse(fs.readFileSync(here("gh-script.json"), "utf8"));
const args = process.argv.slice(2);
fs.appendFileSync(here("gh-calls.jsonl"), JSON.stringify({ argv: args }) + "\n");

const fail = (msg) => {
  process.stderr.write(msg + "\n");
  process.exit(1);
};
if (args[0] === "api" && args[1] === "graphql") {
  const of = (name) => args.find((a) => a.startsWith(`${name}=`)).slice(name.length + 1);
  const repo = (s.repos ?? {})[`${of("owner")}/${of("name")}`];
  if (!repo) fail(`gh: Could not resolve to a Repository with the name '${of("owner")}/${of("name")}'.`);
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, repo.delayMs ?? 0);
  if (repo.error) fail(repo.error);
  if (repo.hangs) {
    process.kill(process.pid, "SIGTERM");
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 5000);
  }
  const pulls = [...of("query").matchAll(/(p\d+): pullRequest\(number: (\d+)\) \{ state mergedAt closedAt mergeable( \.\.\.checks)? \}/g)], checks = Boolean(pulls[0]?.[3]);
  const list = (key, state, all) => {
    const first = Number(new RegExp(`${key}: issues\\(states: ${state}, first: (\\d+),`).exec(of("query"))[1]);
    const node = ({ labels = [], ...n }) => ({ title: `Issue ${n.number}`, body: "", state, stateReason: state === "CLOSED" ? "COMPLETED" : null, createdAt: "2026-12-01T08:00:00Z", updatedAt: "2026-12-02T08:00:00Z", closedAt: state === "CLOSED" ? "2026-12-02T08:00:00Z" : null, author: { login: of("owner") }, blockedBy: { nodes: [] }, ...n, labels: { nodes: labels.map((name) => ({ name })) } });
    return { totalCount: all.length, nodes: all.slice(0, first).map(node) };
  };
  const gone = pulls.find(([, , n]) => !repo.pulls?.[n]);
  if (gone) fail(`gh: Could not resolve to a PullRequest with the number of ${gone[2]}.`);
  if (checks && repo.checksError) fail(repo.checksError);
  const ofPull = ({ rollup = null, mergeable = "UNKNOWN", ...rest }) => ({ mergeable, ...rest, ...(checks && { commits: { nodes: [{ commit: { statusCheckRollup: rollup } }] } }) });
  if (pulls.length) process.stdout.write(JSON.stringify({ data: { repository: Object.fromEntries(pulls.map(([, key, n]) => [key, ofPull(repo.pulls[n])])) } }));
  else process.stdout.write(JSON.stringify({ data: { repository: { open: list("open", "OPEN", repo.open ?? []), closed: list("closed", "CLOSED", repo.closed ?? []) } } }));
} else if (args[0] === "repo" && args[1] === "list") {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, s.mineMs ?? 0);
  if (s.mineError) fail(s.mineError);
  process.stdout.write(JSON.stringify(s.mine ?? []));
} else if (args[0] === "issue" && args[1] === "view") {
  const repo = (s.repos ?? {})[args.find((a) => a.startsWith("--repo=")).slice("--repo=".length)];
  if (!repo || repo.error) fail(repo?.error ?? "GraphQL: Could not resolve to a Repository");
  const found = [...(repo.open ?? []), ...(repo.closed ?? [])].find((n) => n.number === Number(args[2]));
  if (!found) fail(`GraphQL: Could not resolve to an issue or pull request with the number of ${args[2]}.`);
  process.stdout.write(JSON.stringify({ title: `Issue ${found.number}`, body: "", ...found, labels: undefined }));
} else if (args[0] === "issue" && args[1] === "create") {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, s.createMs ?? 0);
  if (s.createError) fail(s.createError);
  const repo = args.find((a) => a.startsWith("--repo=")).slice("--repo=".length);
  process.stdout.write(`https://github.com/${repo}/issues/42\n`);
} else {
  fail(`fake gh: unexpected ${args.join(" ")}`);
}
