// The only place the server talks to GitHub, always through the `gh` program with an argument list (no shell).
import { execFile } from "node:child_process";
import { CLOSED_MAX, OPEN_MAX, newIssue } from "../src/issues.js";
import { digestOf } from "./inbox.js";

const TIMEOUT_MS = 30000;
const ISSUES_BUFFER = 64 * 1024 * 1024; // the longest texts GitHub takes, in every issue asked for
const BROKE = /^\w+ "https:\/\/[^"]*": /; // the way to GitHub broke, and `gh` names the address and then why
const STUMBLED = /\bHTTP 50[0234]\b/; // GitHub's own servers

function gh(args, env, maxBuffer = 8 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    execFile("gh", args, { env, timeout: TIMEOUT_MS, maxBuffer }, (err, stdout, stderr) => {
      if (!err) return resolve(stdout);
      if (err.code === "ENOENT") return reject(new Error("the gh program is not on this computer"));
      if (err.signal && !stderr) return reject(Object.assign(new Error("GitHub did not answer in time"), { late: true }));
      const why = String(stderr || err.message).trim().split("\n").filter(Boolean).at(-1) ?? "gh failed";
      const said = BROKE.test(why) ? `GitHub could not be reached (${why.replace(BROKE, "")})` : why;
      reject(Object.assign(new Error(said.slice(0, 300)), { passes: BROKE.test(why) || STUMBLED.test(why), signedOut: /gh auth login/.test(stderr) }));
    });
  });
}

export async function fetchGoal(repo, env) {
  try {
    return { text: await gh(["api", `repos/${repo}/contents/GOAL.md`, "-H", "Accept: application/vnd.github.raw+json"], env) };
  } catch (e) {
    return { error: e.message };
  }
}

export async function fetchOpenIssues(repo, env) {
  try {
    const raw = JSON.parse(await gh(["issue", "list", "--repo", repo, "--state", "open", "--limit", "50", "--json", "number,title,body,labels,author,updatedAt,comments"], env));
    if (!Array.isArray(raw)) return { error: "gh did not return a list" };
    return {
      list: raw.map((it) => ({
        number: it.number,
        title: it.title ?? "",
        body: it.body ?? "",
        labels: (it.labels ?? []).map((l) => l?.name ?? ""),
        author: it.author?.login ?? "",
        updatedAt: it.updatedAt ?? "",
        comments: (it.comments ?? []).map((c) => ({ author: c?.author?.login ?? "", at: c?.createdAt ?? "", body: c?.body ?? "" })),
      })),
    };
  } catch (e) {
    return { error: e.message };
  }
}

// One request for both lists: the open issues and the ones closed lately
const ISSUES = `query($owner: String!, $name: String!) {
  repository(owner: $owner, name: $name) {
    open: issues(states: OPEN, first: ${OPEN_MAX}, orderBy: {field: UPDATED_AT, direction: DESC}) { totalCount nodes { ...issue } }
    closed: issues(states: CLOSED, first: ${CLOSED_MAX}, orderBy: {field: UPDATED_AT, direction: DESC}) { totalCount nodes { ...issue } }
  }
}
fragment issue on Issue {
  number title body state stateReason createdAt updatedAt closedAt
  author { login }
  labels(first: 100) { nodes { name } }
  blockedBy(first: 50) { nodes { number state repository { nameWithOwner } } }
}`;

/**
 * The issues of a repository: { issues, whole, closedSince }. whole: every open one is there. closedSince: of the closed ones only those
 * closed after this are sure to be there; null when all are. Throws with the reason.
 */
export async function fetchIssues(repo, env) {
  const [owner, name] = repo.split("/");
  const answer = JSON.parse(await gh(["api", "graphql", "-f", `query=${ISSUES}`, "-f", `owner=${owner}`, "-f", `name=${name}`], env, ISSUES_BUFFER));
  const { open, closed } = answer.data.repository;
  const all = ({ totalCount, nodes }) => totalCount <= nodes.length;
  return {
    issues: [...open.nodes, ...closed.nodes].map((n) =>
      newIssue({
        ...n,
        digest: digestOf([n.title, n.body]),
        labels: (n.labels?.nodes ?? []).map((l) => l.name),
        author: n.author?.login,
        open: n.state === "OPEN",
        closedAs: n.stateReason,
        opened: n.createdAt,
        changed: n.updatedAt,
        closed: n.closedAt,
        blockedBy: n.blockedBy.nodes.map((b) => ({ number: b.number, repo: b.repository.nameWithOwner.toLowerCase() === repo.toLowerCase() ? null : b.repository.nameWithOwner, closed: b.state === "CLOSED" })),
      }),
    ),
    whole: all(open),
    closedSince: all(closed) ? null : closed.nodes.at(-1).updatedAt,
  };
}

/** What became of pull requests of one repository: { [number]: { state: "open" | "merged" | "closed", at } }, `at` being when it was over. Throws with the reason. */
export async function fetchPulls(repo, numbers, env) {
  const [owner, name] = repo.split("/"), each = numbers.map((n) => `p${n}: pullRequest(number: ${n}) { state mergedAt closedAt }`).join(" ");
  const query = `query($owner: String!, $name: String!) { repository(owner: $owner, name: $name) { ${each} } }`;
  const { repository } = JSON.parse(await gh(["api", "graphql", "-f", `query=${query}`, "-f", `owner=${owner}`, "-f", `name=${name}`], env)).data;
  return Object.fromEntries(numbers.map((n) => [n, repository[`p${n}`]]).map(([n, p]) => [n, { state: p.state.toLowerCase(), at: p.mergedAt ?? p.closedAt }]));
}

const REPOSITORIES_MAX = 200;
/** The person's own repositories that can still change, the one that changed last first: [{ name, private, changed }], `changed` in ms, or null. Throws with the reason. */
export async function fetchRepositories(env) {
  const all = JSON.parse(await gh(["repo", "list", "--no-archived", `--limit=${REPOSITORIES_MAX}`, "--json=nameWithOwner,isPrivate,pushedAt"], env));
  return all.map((r) => ({ name: r.nameWithOwner, private: r.isPrivate, changed: Date.parse(r.pushedAt) || null })).sort((a, b) => b.changed - a.changed);
}

/** The digest of one issue as it is on GitHub now. Throws with the reason. */
export async function fetchDigest(repo, number, env) {
  const { title, body } = JSON.parse(await gh(["issue", "view", String(number), `--repo=${repo}`, "--json=title,body"], env, ISSUES_BUFFER));
  return digestOf([title, body]);
}

/** Files one issue. Called only when the owner clicks the button on a card. */
export async function createIssue({ repo, title, body, labels }, env) {
  const out = await gh(["issue", "create", `--repo=${repo}`, `--title=${title}`, `--body=${body}`, ...labels.map((l) => `--label=${l}`)], env);
  const m = /https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/issues\/(\d+)/.exec(out);
  if (!m) throw new Error(`gh gave no issue address: ${out.trim().slice(0, 200)}`);
  return { url: m[0], number: Number(m[1]) };
}
