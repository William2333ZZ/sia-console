// The only place the server talks to GitHub, always through the `gh` program with an argument list (no shell).
import { execFile } from "node:child_process";

const TIMEOUT_MS = 30000;

function gh(args, env) {
  return new Promise((resolve, reject) => {
    execFile("gh", args, { env, timeout: TIMEOUT_MS, maxBuffer: 8 * 1024 * 1024 }, (err, stdout, stderr) => {
      if (!err) return resolve(stdout);
      if (err.code === "ENOENT") return reject(new Error("the gh program is not on this computer"));
      const why = String(stderr || err.message).trim().split("\n").filter(Boolean).at(-1) ?? "gh failed";
      reject(new Error(why.slice(0, 300)));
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

/** Files one issue. Called only when the owner clicks the button on a card. */
export async function createIssue({ repo, title, body, labels }, env) {
  const out = await gh(["issue", "create", `--repo=${repo}`, `--title=${title}`, `--body=${body}`, ...labels.map((l) => `--label=${l}`)], env);
  const m = /https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/issues\/(\d+)/.exec(out);
  if (!m) throw new Error(`gh gave no issue address: ${out.trim().slice(0, 200)}`);
  return { url: m[0], number: Number(m[1]) };
}
