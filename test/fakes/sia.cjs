#!/usr/bin/env node
// Stands in for `sia` in tests. Reads sia-script.json next to itself, records each call and when it came in sia-calls.jsonl,
// and remembers which inbox items were handled in sia-done.json so that they leave the inbox.
// `inbox --json` prints one object as SIA does (its docs/operator-guide.md): { items, decided, handed_up, approved_past_screen }, and what it advises as
// `advice` when the script has that. A SIA from before that has none.
// With `old: true` it is a SIA from before that: `inbox --json` is refused as argparse refuses it, and `inbox` prints `printed`.
// `status --json` prints what goes on in the Runs at work: `at_work`, and `closed_projects` when the script has that, or `status` verbatim.
// `oldStatus: true` is a SIA from before it.
// `changes <Run> --json` prints what `changes` has for this Run: an object, with the exit code that it ends with as `code`, or a text verbatim. It
// has no other Run. `oldChanges: true` is a SIA from before it. `oldService: true` is one from before `service start`,
// which else prints `startSays`.
// `order add` answers as the real one does and records the Order, with its body file's mode, in sia-orders.jsonl.
// `order write [--project <name>] --json` reads a talk on its standard input, as SIA does, and records it with the project and its own process in
// sia-writes.jsonl. `write` is { says, takes }: `says` has what it answers when the talk has no entry of SIA's yet, one, and so on, as an entry, as { why }
// or as a text verbatim, and `takes` how many ms that needs. Where that has nothing it makes a draft of the wish itself. `oldWrite: true` is a SIA from
// before it.
// The moves on an Order, the pause and an approval change the home's records as SIA's do: "4" in its shared queue, and "shop#4" in the one that the
// project shop has for itself. `oldOrders: true` is a SIA from before the moves and the pause.
// `project onboard … --json` answers in the words of the real one: it says what it would do, or what it needs first, and without --dry-run it writes the
// project into the home's config. What it needs: a check command, and one whose failure counts; another name, when a project of the home has this one or
// no project can have it; `onboard.empty`, a first commit; `onboard.parted`, whether it is the same project; `onboard.public`, the word that everyone may
// read there, which --public gives. `onboard.head` is the last commit of the person's folder: SIA takes it once it is another one than its copy has.
// `onboard.moved`: the folder that it was connected from is gone, so the one that is named is the person's own from now on. `onboard.branch` is the branch
// that the folder is on when it is connected, and `onboard.aside` the one that it is on now. `onboard.strange` is a folder that has nothing in common with
// SIA's copy of the project it is named for.
// `onboard.holds` is what the first commit of the person's folder would hold, which has none until `project first-commit <folder> --json` made it, in
// `onboard.saves` ms or not at all because of `onboard.cannot`. `onboard.found` is the command that seems to test the project, { check, where } or null, which SIA
// says when it asks for one and also of a project without tests. A script without it is a SIA from before that.
// With the command `true` a project has no tests: nothing is tried, and SIA says nothing of its tests.
// `onboard.behind` adds the note that the two parted, `onboard.why` is a reason why it cannot be done, and `onboard.breaks` one that comes up while it is
// done, which takes `onboard.takes` ms. `onboard.answers` is [more, exit code] to answer instead. `oldOnboard: true` is a SIA from before --json.
// `project try <name> --json` answers what `tries` has for the command that this project is connected with: { passed, says, takes }, or a text verbatim.
// First it takes what is newer in the folder, as connecting does. Without an answer there the tests pass at once and print nothing. `oldTry: true` is a SIA from before it. What a try found stands in `tests_to_pass` of
// `status --json` until one passes, and after new commits or with another command nobody has tried it; `oldTests: true` is a SIA from before that.
// `project bring <name> --json` brings what `bring` has for this project into the person's folder, { runs, stuck: [{ run, files }], on: { <Run>: [Run] }, out, branch, no, takes }, and it is gone from
// `to_bring_in` of `status --json` then. `untested: true` is work that nobody tested together with what is in the folder; without the word it is a SIA from before that. What is `stuck` does not come. `on` has the Runs that one was made on: while one of those is left out it is stuck. `out` is what SIA offers no more:
// `leave-out` puts a Run there, and `offer` brings one from there. `branch` is
// the one that it comes into where the folder is on another one. With `no`, SIA's words on why it cannot, nothing comes. With `runs: null` it cannot read the folder. `oldBring: true` is a SIA
// from before both, and from before `tests_passed`, the projects whose last try passed, with when.
// `stays: <ms>` keeps `try`, `goal`, `saves`, `bring` and `remove` from ending so long after what they print.
// `project goal <name> <text>` writes the goal into the config, and refuses one of more than 4000 characters.
// `project saves <name> yes|no` writes into the config whether SIA saves a version of the person's folder before it uses it, and refuses a repository on
// GitHub. Connecting settles it with a yes for a folder that has its first version from SIA. Of other folders this SIA says nothing. `oldSaves: true` is a
// SIA from before all of that.
// `open --renew` ends with `renew`, as SIA does: 0, the page that asks is its own; 3, the newer one is on this computer now; any other, it could not be done.
// `project remove <name>` takes the project out of the config, but not while an Order of it is approved. `oldRemove: true` is a SIA from before it.
// Script: { items: [record], decided, handed_up, approved_past_screen, advice, json: "printed verbatim instead", old, at_work, closed_projects, status, oldStatus, changes: { <Run>: answer }, oldChanges, onboard, oldOnboard, tries: { <command>: answer }, oldTry, oldTests, bring: { <project>: what is not there yet }, oldBring, oldSaves, oldRemove, oldOrders, write: { says, takes }, oldWrite, printed, fail: { <command>: "message" }, refuse: the same, delayMs: { <command>: ms } }
// `refuse` is how the real one says no: on the standard output, as it prints an answer. `fail` is a program that broke, on the error output.
const fs = require("node:fs");
const path = require("node:path");

const here = (f) => path.join(__dirname, f);
const s = JSON.parse(fs.readFileSync(here("sia-script.json"), "utf8"));
const argv = process.argv.slice(2);
fs.appendFileSync(here("sia-calls.jsonl"), JSON.stringify({ argv, at: Date.now() }) + "\n");

const fail = (msg, code = 1) => {
  process.stderr.write(msg + "\n");
  process.exit(code);
};
if (argv[0] !== "--home" || !argv[1]) fail("fake sia: expected --home <dir> first");
if (process.env.SIA_HOME !== argv[1]) fail("fake sia: without SIA_HOME a real one says under each answer how to write its commands");
const [cmd, ...rest] = argv.slice(2);
if (s.delayMs) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, s.delayMs[cmd] ?? 0);
if (s.fail && s.fail[cmd]) fail(s.fail[cmd]);
if (s.refuse && s.refuse[cmd] && rest[0] !== "--help") {
  process.stdout.write(s.refuse[cmd] + "\n");
  process.exit(cmd === "service" ? 1 : 2);
}
const done = fs.existsSync(here("sia-done.json")) ? JSON.parse(fs.readFileSync(here("sia-done.json"), "utf8")) : [];
const handle = (said) => {
  fs.writeFileSync(here("sia-done.json"), JSON.stringify([...done, Number(rest[0])]));
  process.stdout.write(`Item ${rest[0]} ${said}.\nEverything Run 316 waited for is answered.\n`);
};

const records = (f) => path.join(argv[1], "kernel/state", f);
const load = (f, none) => (fs.existsSync(records(f)) ? JSON.parse(fs.readFileSync(records(f), "utf8")) : none);
const store = (f, data) => {
  fs.mkdirSync(path.dirname(records(f)), { recursive: true });
  fs.writeFileSync(records(f), JSON.stringify(data));
};
const now = new Date().toISOString();
const CONFIG = path.join(argv[1], "kernel/config.json"), configNow = () => JSON.parse(fs.readFileSync(CONFIG, "utf8"));
/** The files of the queue that a project's Orders are in: its own one, or for "" and all others the shared one. In a home on GitHub a folder has its own. */
const queueOf = (project) => {
  const { github, projects } = configNow(), p = projects?.[project], own = p && (p.queue === "own" || (github?.kind === "gh" && p.repo.startsWith("local/"))), at = own ? `projects/${project}/` : "", list = `${at}local-queue.json`, approvals = own ? `${at}queue/local/${project}/items.json` : "items.json";
  return { own, list, approvals, queue: load(list, { next: own ? 1 : 7, prs: {}, issues: {} }), items: load(approvals, {}) };
};
const change = (name, issue, item) => {
  const [n, project = ""] = name.split("#").reverse(), { list, approvals, queue, items } = queueOf(project);
  if (!queue.issues[n]) fail(`error: there is no Order ${project}#${n}`);
  Object.assign(queue.issues[n], issue);
  items[n] = { ...items[n], ...item };
  store(list, queue);
  store(approvals, items);
};
/** A test command as SIA keeps it, and as the person typed it. */
const wordsOf = (text) => (/&&|[<>]|^\w+=/.test(text) ? ["sh", "-c", text] : [...text.matchAll(/'([^']*)'|\S+/g)].map((m) => m[1] ?? m[0]));
const written = (check) => (check[1] === "-c" ? check[2] : check.join(" "));
/** Why this command cannot count as a test, or "". */
const noTest = (text) => {
  const sign = /;|\||(?<![&>])&(?!&)/.exec(text)?.[0];
  if (sign) return `With ${sign}, a test that fails would not count. Join the steps with &&, or put them in a script and name it.`;
  return /^cd \S+$/.test(text) ? `cd by itself tests nothing. Write after it what tests the project, such as ${text} && npm test.` : "";
};
const WHAT_TESTS_IT = "SIA tests each change with one command of yours, and takes the change only when that command ends without an error. The command runs in a sandbox and sees only the files that git holds. So a project that needs packages installs them first, such as with npm ci && npm test";
const WHAT_IT_WRITES = "its commits and pull requests, with the Order's title, what changed and why, your check command, the programs that did the work and, when your Orders are on GitHub, the name of their repository; on issues there, the Orders that SIA writes or changes, its questions, your answers and its reasons";
const WHAT_IT_DOES = "SIA works on its own copy of the project, inside its home. The copy starts from your last commit and takes your newer ones before each piece of work, so commit what it should have. SIA writes in your folder only when you say so, and only finished work. The AI that works on it reads all of the copy and can reach the internet. What it cannot do is in /opt/sia/SECURITY.md";
const WHAT_IT_DOES_THERE = WHAT_IT_DOES.replace(/, inside its home\. The copy starts .* only finished work/, ". It never writes in a folder of yours: finished work comes as a pull request. The copy starts from the last commit of main on GitHub, so push first what it should have");
const SAVES = "SIA saves a version of your folder, as a commit there, each time before it uses what is in it";
const WHAT_IT_DOES_THEN = WHAT_IT_DOES.replace(/\. The copy starts .* only finished work/, ", and starts from the newest version of your folder. Your files change only when you say so, and only by finished work");
/** What SIA keeps of a project beside the config: `copy`, the commit that its copy is at, and `tests`, what a try found until one passes. */
const ofProject = (name, what) => path.join("projects", name, `${what}.json`);
const keep = (name, what, data) => store(ofProject(name, what), data);
const found = (name, check, passed, says, notes = []) => { const [now, before] = passed ? ["passed", "tests"] : ["tests", "passed"]; fs.rmSync(records(ofProject(name, before)), { force: true }); keep(name, now, { check, passed, says, notes, at: Date.now() / 1000 }); };
const withTests = () => Object.entries(configNow().projects ?? {}).filter(([, p]) => String(p.check) !== "true");
/** The projects whose tests did not pass yet, with the command that they have now. */
const toPass = () => withTests().flatMap(([name, p]) => { const said = load(ofProject(name, "tests"), null); return said && String(said.check) === String(p.check) ? [{ name, passed: said.passed, says: said.says, notes: said.notes, at: said.at }] : []; });

/** The projects whose tests passed with the command that they have now. */
const havePassed = () => withTests().flatMap(([name, p]) => { const said = load(ofProject(name, "passed"), null); return said && String(said.check) === String(p.check) ? [{ name, at: said.at }] : []; });

/** What connecting this project would do, or what is missing: the object that SIA prints, with the exit code. */
function onboard([named, ...options]) {
  const target = named.replace("https://github.com/", ""); // the real one knows a repository by its address too
  const of = (name) => options.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3), said = s.onboard ?? {}, config = configNow(), known = config.projects ?? {};
  const folder = target.startsWith("/"), own = target.startsWith("local/"), apart = (folder || own) && config.github?.kind === "gh", slug = path.basename(target).toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 40);
  const name = of("name") ?? Object.keys(known).find((id) => (folder ? known[id].folder === target : known[id].repo === target)) ?? slug, before = known[name], repo = folder ? `local/${name}` : target;
  const answer = (more, code) => [{ name, repo, connected: false, steps: [], needs: "", says: "", command: "", ...more }, code], no = (needs, says, more = {}) => answer({ name: "", repo: "", needs, says, ...more }, 2);
  if (said.answers) return answer(...said.answers);
  if (said.why) return no("", said.why);
  if (name === "sia") return no("name", "A project cannot be called sia (that name is SIA's own).");
  if (name.length > 40) return no("name", `The project name '${name}' is not valid (lowercase letters, digits and hyphens, at most 40 characters).`);
  if (said.empty) return no("commit", `${target} has no commit yet. SIA starts from a git commit, and the AI reads every file in it. So first name what it should not read, such as .env, in a file .gitignore.`, { command: `cd '${target}' && git init && git add -A && git commit --allow-empty -m 'First commit'` });
  if (said.holds && !load("first.json", []).includes(target)) return no("commit", `${target} is not a git repository. SIA starts from a git commit, and the AI reads every file in it.`, { command: `sia project first-commit '${target}'`, holds: said.holds });
  if (before && before.repo !== repo) return no("name", `The project name ${name} is already registered for ${before.repo}.`);
  if (of("check") === undefined && !before) return no("check", WHAT_TESTS_IT, "found" in said ? { found: said.found } : {});
  const check = of("check") === undefined ? before.check : wordsOf(of("check")), wrong = noTest(of("check") ?? "");
  if (wrong) return no("check", wrong);
  const word = before?.public === repo || options.includes("--public");
  if (said.public && !word) return no("public", `${repo} is a public repo, so everyone could read what SIA writes there: ${WHAT_IT_WRITES}.`);
  if (before && folder && target === said.strange) return no("name", `There is a project ${name} already, and ${target} shares no commit with SIA's copy of ${name}, so it looks like another project.`);
  if (said.parted && !options.includes("--same") && !(of("name") && !before)) return no("same", `SIA already has a project named ${name}, whose history parted from this folder's: both start from the same commits, and each has some that the other lacks.`);
  const step = (text, change = false, undo = "", note = false) => ({ text, change, undo: undo && `Undo: ${undo}`, note }), copy = `${argv[1]}/kernel/state/projects/${name}/local.git`;
  const head = said.head ?? "0a1b2c3d4e5f", has = load(ofProject(name, "copy"), null)?.head ?? (before && head), newer = folder && has && has !== head && !said.behind, branch = before?.branch ?? said.branch ?? "main", another = !before || written(before.check) !== written(check), theirs = (!said.moved && before?.folder) || (folder && target);
  const whose = said.aside ? `the branch ${branch} of ${target}` : target, aside = said.aside ? [step(`${target} is on the branch ${said.aside} now. SIA works on ${branch}, and takes only what your ${branch} has`, false, "", true)] : [];
  const first = !s.oldSaves && !before && load("first.json", []).includes(target), saves = first || before?.saves;
  const copied = said.behind ? [step(`SIA's copy of the project is at commit 111111111111, and ${whose} is at 222222222222. Orders start from SIA's copy, and it was left as it is. To bring the two together:\n    git -C '${target}' pull --no-rebase --no-edit ${copy} ${branch}\n    git -C '${target}' push ${copy} HEAD:${branch}`, false, "", true), ...aside]
    : newer ? [step(`SIA takes the newer commits of ${whose} into its own copy of the project: it is at ${has}, and your folder at ${head}`, true, `\`git -C ${copy} update-ref refs/heads/${branch} ${has} ${head}\``), ...aside]
    : has ? [step(`SIA has its own copy of the project: branch ${branch}, at the last commit of ${whose} (${head})`), ...aside]
    : [step(`SIA makes its own copy of the project: branch ${branch}, from the last ${first ? "version" : "commit"} of ${whose} (${head})`, true, `by hand, delete that copy, ${copy}`), ...aside];
  const steps = [
    ...(before ? [] : [step(first ? WHAT_IT_DOES_THEN : folder || own ? WHAT_IT_DOES : WHAT_IT_DOES_THERE, false, "", true)]),
    ...(folder || own ? [] : [step(`${repo} can be reached and is a ${said.public ? "public" : "private"} repo`)]),
    ...(said.public ? [step(`Everyone may read what SIA writes in ${repo}, as you said`, before?.public !== repo, `\`sia project public ${name} no\``)] : []),
    ...(folder ? copied : []),
    step(`SIA works on branch ${branch}${folder || own ? "" : ` of ${repo}`}, and ${written(check) === "true" ? "takes each change that passes Review, as the project has no tests yet" : `tests each change with \`${written(check)}\``}`, another, before ? `connect it again with branch ${branch} and check command \`${written(before.check)}\`` : `\`sia project remove ${name}\``),
    ...(folder || own ? [] : before?.queue === "own" ? [step(`Orders are filed as issues in ${repo} itself`)]
      : config.github?.kind === "local" ? [step("Its Orders are kept on this computer. Only its branches and pull requests go to GitHub")]
      : [step(`Orders are filed in SIA's queue and pointed there with the label project:${name}`), step(`SIA's repo has the label project:${name} (add it when you file an Order, and the Order belongs to ${name})`, !before)]),
    ...(apart ? [step(`Its Orders are kept on this computer, and not on GitHub. The first one is ${name}#1`, before?.queue !== "own")] : []),
    step("Its Orders use the Line that comes with SIA: one station builds a change, another reviews it, and then your test command decides"),
    step("It shares SIA's seats with everything else (a seat does one Run at a time)"),
    ...(theirs ? [step(`SIA remembers ${theirs} as your own folder of it${saves ? "" : ", so that its page lists your git worktrees"}`, before?.folder !== theirs, `\`sia project folder ${name}${before?.folder ? ` '${before.folder}'` : ""}\``)] : []),
    ...(folder && saves ? [step(SAVES, first, `\`sia project saves ${name} no\``)] : []),
  ];
  const tested = written(check) === "true" && "found" in said ? { found: said.found } : {};
  if (options.includes("--dry-run")) return answer({ connected: !another, steps, ...tested }, 0);
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, said.takes ?? 0);
  if (said.breaks) return answer({ steps, says: `Not fully connected: ${said.breaks}. What was done stays, and is not done twice when you connect it again.` }, 1);
  fs.writeFileSync(CONFIG, JSON.stringify({ ...config, projects: { ...known, [name]: { repo, branch, ...before, check, ...(apart && { queue: "own" }), ...(theirs && { folder: theirs }), ...(first && { saves }), ...(said.public && { public: repo }) } } }));
  if (folder && !said.behind) keep(name, "copy", { head });
  if (another || newer) found(name, check, null, "");
  return answer({ connected: true, steps, ...tested }, 0);
}
/** `sia project first-commit <folder> --json`. */
function firstCommit(folder) {
  const { holds, saves = 0, cannot } = s.onboard ?? {}, all = load("first.json", []), out = holds?.out.map((x) => x.path) ?? [];
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, saves);
  if (cannot) return [JSON.stringify({ made: false, says: cannot }), 2];
  if (!holds || all.includes(folder)) return [JSON.stringify({ made: false, says: `${folder} has a commit already, so there is nothing to make.` }), 0];
  store("first.json", [...all, folder]);
  return [JSON.stringify({ made: true, says: `The first commit of ${folder} has ${holds.files} files.${out.length ? ` ${out.join(" and ")} stayed out, and .gitignore names them.` : ""}` }), 0];
}
/** What SIA takes from the person's folder before a try, or why it takes nothing. */
function taken(name, { folder }) {
  if (!folder) return [];
  if (s.onboard?.moved) return [`SIA took nothing from ${folder}: that folder is not there any more. Say where it is now: \`sia project folder ${name} <folder>\``];
  const [{ steps, says }] = onboard([folder, `--name=${name}`]);
  return says ? [`SIA took nothing from ${folder}: ${says.replace(/\.$/, "")}`] : steps.filter((x) => /copy of the project|^SIA's copy|is on the branch/.test(x.text) && (x.change || x.note) && !x.text.startsWith("SIA works on")).map((x) => x.text);
}
/** One try of a project's tests: what SIA prints, with the exit code. */
function tryOnce(name) {
  const p = configNow().projects?.[name];
  if (!p) return [JSON.stringify({ passed: null, says: `SIA has no project named ${name}.`, notes: [] }), 2];
  const answer = s.tries?.[written(p.check)] ?? { passed: true }, says = answer.says ?? `It printed nothing.${answer.passed ? " If your tests print something when you run them, this command does not run them." : ""}`;
  if (typeof answer === "string") return [answer, 1];
  const notes = taken(name, p);
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, answer.takes ?? 0);
  found(name, p.check, answer.passed, says, notes);
  return [JSON.stringify({ passed: answer.passed, says, notes }), answer.passed ? 0 : 1];
}
/** What is finished and only in SIA's copy of a project: what the script has, without what came in or was left out since. */
function waiting(name) {
  const { runs = [], along = [], stuck = [], on = {}, out: before = [] } = s.bring?.[name] ?? {}, { came, out } = load(ofProject(name, "settled"), { came: [], out: before }), still = (run) => !came.includes(run) && !out.includes(run);
  const lacks = (run) => (on[run] ?? []).filter((x) => out.includes(x)), all = runs && [...runs, ...before].filter(still);
  const apart = [...stuck.filter((x) => still(x.run)), ...(all ?? []).filter((run) => lacks(run).length).map((run) => ({ run, files: ["src/list.js"] }))];
  return { runs: all && all.filter((run) => !lacks(run).length), along: along.filter(still), stuck: apart.map((x) => ({ ...x, builds_on: lacks(x.run), command: `sia project leave-out ${name} ${Number(x.run.slice(2))}` })), came, out };
}
const toBring = () => Object.keys(s.bring ?? {}).filter((name) => configNow().projects?.[name]).map((name) => {
  const { runs, along, stuck, out } = waiting(name);
  return { name, runs, command: runs?.length ? `sia project bring ${name}` : "", branch: s.bring[name].branch ?? null, along, stuck, left_out: out, why: runs ? "" : "You may not read that folder, so SIA cannot either" };
}).filter((x) => !x.runs || x.branch || x.runs.length + x.stuck.length + x.left_out.length > 0);
/** `sia project bring|leave-out|offer`. With `no` in the script SIA cannot, and says that. */
function bringIn(act, name, run = "") {
  const { folder } = configNow().projects?.[name] ?? {}, { no = "", takes = 0, branch, untested } = s.bring?.[name] ?? {}, { came, out, runs, along } = waiting(name), number = `#${Number(run.slice(2))}`;
  const answer = (brought, says, did, code = 0) => [JSON.stringify({ brought, says, runs: did, stuck: waiting(name).stuck.filter((x) => act === "bring" || x.run === run), untested: untested && brought }), code], settle = (now) => keep(name, "settled", { came, out, ...now });
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, takes);
  if (!runs) return answer(false, `Nothing changed in your folder. There is no folder ${folder} any more. Say where it is now with \`sia project folder ${name} <folder>\`.`, [], 1);
  if (no && (act !== "bring" || runs.length)) return answer(false, no, [], 1);
  if (act === "leave-out") {
    if (came.includes(run)) return answer(false, `${number} has come into your folder before.`, [], 1);
    settle({ out: [...out, run] });
    const on = Object.entries(s.bring[name].on ?? {}).filter(([x, those]) => those.includes(run) && !came.includes(x)).map(([x]) => `#${Number(x.slice(2))}`);
    return answer(false, `${number} is left out. SIA does not offer it any more.${on.length ? ` ${on.join(" and ")} ${on.length === 1 ? "builds" : "build"} on it, and ${on.length === 1 ? "does" : "do"} not fit without it.` : ""}`, [run]);
  }
  if (act === "offer") {
    if (came.includes(run)) return answer(false, `${number} is in your folder already.`, []);
    settle({ out: out.filter((x) => x !== run) });
    return s.bring[name].stuck?.some((x) => x.run === run) ? answer(false, "", [], 1) : answer(false, `${number} waits for you again.`, [run]);
  }
  settle({ came: [...came, ...runs, ...along] });
  const names = runs.map((x) => `#${Number(x.slice(2))}`), those = `${[names.slice(0, -1).join(", "), names.at(-1)].filter(Boolean).join(" and ")} ${names.length === 1 ? "is" : "are"}`;
  if (runs.length) return answer(true, branch ? `${those} in the branch ${branch} of ${folder} now. That folder is on idea, and shows it once you switch to ${branch}.` : `${those} in ${folder} now.`, runs);
  return waiting(name).stuck.length ? answer(false, "Nothing changed in your folder.", [], 1) : answer(false, `There is nothing to bring in: no finished work waits for ${folder}.`, []);
}
function giveGoal(name, text) {
  const config = configNow(), goal = text.trim();
  if (goal.length > 4000) return [`Nothing changed: Project ${name}'s goal must be a text of at most 4000 characters.`, 2];
  fs.writeFileSync(CONFIG, JSON.stringify({ ...config, projects: { ...config.projects, [name]: { ...config.projects[name], goal } } }));
  return [`${name}'s goal is recorded. SIA goes by it from the next Order of this project on.`, 0];
}
function saveFolder(name, word) {
  const config = configNow(), project = config.projects?.[name], saves = word === "yes";
  if (!project) return [`Nothing changed: project ${name} is not registered (run \`sia project onboard\` first).`, 2];
  if (!project.repo.startsWith("local/")) return [`Nothing changed: ${project.repo} is a repository on GitHub, and SIA saves only a folder on this computer.`, 2];
  fs.writeFileSync(CONFIG, JSON.stringify({ ...config, projects: { ...config.projects, [name]: { ...project, saves } } }));
  return [saves ? `${SAVES}. To end that: \`sia project saves ${name} no\`.` : `SIA saves no version of your folder of ${name} any more, and works from what you commit there. The versions that it saved stay.`, 0];
}
function removeProject(name) {
  const config = configNow(), { [name]: project, ...others } = config.projects ?? {}, { own, queue, items } = queueOf(name);
  const approved = Object.values(queue.issues).filter((i) => i.state === "open" && items[i.number]?.approved && (own || i.labels.includes(`project:${name}`))).map((i) => `approved ${own ? name : ""}#${i.number}`);
  if (!project) return [`SIA has no project named ${name}.${Object.keys(others).length ? ` It has ${Object.keys(others).sort().join(", ")}.` : ""}`, 2];
  if (approved.length) return [`Nothing changed: SIA is not finished with ${name}: ${approved.join(", ")}. Wait for it, or take each Order back with \`sia order drop <Order>\`, then write this again.`, 2];
  fs.writeFileSync(CONFIG, JSON.stringify({ ...config, projects: others }));
  return [`SIA works on ${name} no more. Nothing was deleted: SIA's copy of it, its Orders and what its Runs made stay. Connecting it again goes on from there, and asks for its test command. A goal or a Line of its own you then give it anew.`, 0];
}
/** `sia order write`: the next entry of the talk that it is given. */
function writeOrder(project) {
  const { line, talk } = JSON.parse(fs.readFileSync(0, "utf8")), { says = [], takes = 0 } = s.write ?? {}, wish = talk[0]?.text, why = (text, code) => [JSON.stringify({ why: text }), code];
  fs.appendFileSync(here("sia-writes.jsonl"), JSON.stringify({ project, line, talk, pid: process.pid }) + "\n");
  if (line === undefined || !talk.at(-1)?.text) return why("The talk has to end with what the person says.", 2);
  if (project !== null && !configNow().projects?.[project]) return why(`No project is named ${project}.`, 2);
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, takes);
  const said = says[talk.filter((x) => x.text === undefined).length] ?? { title: `Draft of ${wish.split("\n")[0].slice(0, 60)}`, body: `## What\n\n${wish}\n\n## Done when\n\n- It is there.` };
  return typeof said === "string" ? [said, 0] : [JSON.stringify(said), said.why ? 1 : 0];
}
/** An Order as SIA writes it: "#4", or "shop#4" from the queue of a project. */
const numbered = (name) => (name.includes("#") ? name : `#${name}`);
const MOVES = {
  drop: (n) => change(n, { state: "closed", state_reason: "not_planned", closed_at: now }, { approved: false, held: undefined, first: undefined }),
  hold: (n) => change(n, {}, { approved: false, held: now, first: undefined }),
  back: (n) => change(n, { state: "open", state_reason: null, closed_at: null }, { approved: false }),
  first: (n) => change(n, {}, { first: now }),
};

if (cmd === "inbox" && s.old && rest.length) fail(`usage: sia [-h] --home HOME ...\nsia: error: unrecognized arguments: ${rest.join(" ")}`, 2);
else if (cmd === "inbox" && s.old) process.stdout.write(s.printed);
else if (cmd === "inbox" && rest.join() === "--json") {
  const { items = [], decided = [], handed_up = [], approved_past_screen = [], advice } = s;
  process.stdout.write(s.json ?? JSON.stringify({ items: items.filter((it) => !done.includes(it.number)), decided, handed_up, approved_past_screen, advice }) + "\n");
} else if (cmd === "status" && s.oldStatus) fail(`usage: sia [-h] --home HOME ...\nsia: error: unrecognized arguments: ${rest.join(" ")}`, 2);
else if (cmd === "status" && rest.join() === "--json") process.stdout.write((s.status ?? JSON.stringify({ at_work: s.at_work ?? [], closed_projects: s.closed_projects, held_programs: s.held_programs, ...(!s.oldTests && { tests_to_pass: toPass() }), ...(!s.oldBring && { to_bring_in: toBring(), tests_passed: havePassed() }) })) + "\n");
else if (cmd === "changes" && s.oldChanges) fail("usage: sia [-h] --home HOME ...\nsia: error: argument command: invalid choice: 'changes' (choose from 'init', 'serve')", 2);
else if (cmd === "changes" && rest.length === 2 && rest[1] === "--json") {
  const has = s.changes?.[rest[0]] ?? { code: 2, run: null, order: null, files: [], more: 0, why: `There is no Run ${rest[0]}.` }, { code = 0, ...said } = has;
  process.stdout.write(`${typeof has === "string" ? has : JSON.stringify(said)}\n`);
  process.exitCode = code;
} else if (cmd === "project" && rest[0] === "onboard" && s.oldOnboard && rest.includes("--json")) fail("usage: sia [-h] --home HOME ...\nsia: error: unrecognized arguments: --json", 2);
else if (cmd === "project" && rest[0] === "onboard" && rest.includes("--json")) {
  const [said, code] = onboard(rest.slice(1));
  process.stdout.write(`${JSON.stringify(said)}\n`);
  process.exitCode = code;
} else if (cmd === "project" && rest[0] === "first-commit" && rest.length === 3 && rest[2] === "--json") {
  const [said, code] = firstCommit(rest[1]);
  process.stdout.write(`${said}\n`);
  process.exitCode = code;
} else if (cmd === "project" && rest[0] === "try" && s.oldTry) fail("usage: sia project [-h] {list,add,onboard} ...\nsia project: error: argument project_action: invalid choice: 'try'", 2);
else if (cmd === "project" && rest[0] === "remove" && s.oldRemove) fail("usage: sia project [-h] {list,add,onboard,try} ...\nsia project: error: argument project_action: invalid choice: 'remove'", 2);
else if (cmd === "project" && rest[0] === "bring" && s.oldBring) fail("usage: sia project [-h] {list,add,onboard,try,remove} ...\nsia project: error: argument project_action: invalid choice: 'bring'", 2);
else if (cmd === "project" && rest[0] === "saves" && s.oldSaves) fail("usage: sia project [-h] {list,add,onboard,try,bring,remove} ...\nsia project: error: argument action: invalid choice: 'saves'", 2);
else if (cmd === "project" && rest[0] === "try" && rest[1] === "--help") process.stdout.write(`usage: sia project [-h] [--check CHECK] [--dry-run] [--json]\n                   {add,list,${s.oldSaves ? "" : "saves,"}goal,folder,onboard,first-commit,try,bring,leave-out,offer,remove}\n                   [name] [repo]\n`);
else if (cmd === "project" && (({ try: 3, bring: 3, "leave-out": 4, offer: 4 }[rest[0]] === rest.length && rest.at(-1) === "--json") || (rest[0] === "goal" && rest.length === 3) || (rest[0] === "saves" && rest.length === 3 && ["yes", "no"].includes(rest[2])) || (rest[0] === "remove" && rest.length === 2 && !s.oldRemove))) {
  const [said, code] = rest[0] === "try" ? tryOnce(rest[1]) : rest[0] === "goal" ? giveGoal(rest[1], rest[2]) : rest[0] === "saves" ? saveFolder(rest[1], rest[2]) : rest[0] === "remove" ? removeProject(rest[1]) : bringIn(...rest.slice(0, -1));
  process.stdout.write(`${said}\n`);
  process.exitCode = code;
  if (s.stays) setTimeout(() => {}, s.stays);
} else if (cmd === "answer" && rest.length === 2) handle("answered");
else if (cmd === "accept" && (rest.length === 1 || rest.length === 2)) handle("approved");
else if (cmd === "reject" && rest.length === 2) handle("not approved");
else if (cmd === "stop" && rest.length === 0) process.stdout.write("Stopped.\n");
else if (cmd === "service" && s.oldService) fail("usage: sia service [-h] {install,uninstall,status}\nsia service: error: argument action: invalid choice: 'start'", 2);
else if (cmd === "service" && rest.join() === "start") process.stdout.write(`${s.startSays ?? "SIA works in the background now."}\n`);
else if (cmd === "resume" && rest.length === 1) process.stdout.write(`Run ${rest[0]} goes on.\n`);
else if (cmd === "abandon" && rest.length === 1) process.stdout.write(`Run ${rest[0]} is abandoned.\n`);
else if (cmd === "order" && rest[0] === "add") {
  const of = (name) => (rest.find((a) => a.startsWith(`--${name}=`)) || "").slice(name.length + 3);
  const file = of("body-file");
  const order = { project: of("project"), title: of("title"), body: fs.readFileSync(file, "utf8") };
  fs.appendFileSync(here("sia-orders.jsonl"), JSON.stringify({ ...order, file, mode: fs.statSync(file).mode & 0o777 }) + "\n");
  const { own, list, queue } = queueOf(order.project), n = queue.next++, name = `${own ? order.project : ""}#${n}`;
  queue.issues[n] = { number: n, title: order.title, body: order.body, labels: order.project && !own ? [`project:${order.project}`] : [], state: "open", blocked_by: [], opened: now };
  store(list, queue);
  process.stdout.write(`Opened: ${name}. It is not approved yet; to approve it, write \`sia approve ${name.replace(/^#/, "")}\`.\n`);
} else if (cmd === "order" && rest[0] === "write" && s.oldWrite) fail("usage: sia order [-h] {drop,hold,back,first,add,list} ...\nsia order: error: argument action: invalid choice: 'write' (choose from 'drop', 'hold', 'back', 'first', 'add', 'list')", 2);
else if (cmd === "order" && rest[0] === "write" && rest.at(-1) === "--json" && (rest.length === 2 || (rest.length === 4 && rest[1] === "--project"))) {
  const [said, code] = writeOrder(rest.length === 4 ? rest[2] : null);
  process.stdout.write(`${said}\n`);
  process.exitCode = code;
} else if (cmd === "order" && rest[0] === "--help") process.stdout.write(`usage: sia order [-h] {add,list${s.oldOrders ? "" : ",drop,hold,back,first"}} ...\n`);
else if (cmd === "order" && !s.oldOrders && Object.hasOwn(MOVES, rest[0]) && (rest.length === 2 || (rest[0] === "drop" && rest.length === 3))) {
  MOVES[rest[0]](rest[1]);
  process.stdout.write(`${numbered(rest[1])}: ${rest[0]}.\n`);
} else if (cmd === "approve" && (rest.length === 1 || (!s.oldOrders && rest.length === 3 && rest[1] === "--note"))) {
  const [n, own = ""] = rest[0].split("#").reverse();
  change(rest[0], {}, { approved: true, held: undefined, lock: { project: own || queueOf("").queue.issues[n]?.labels.find((l) => l.startsWith("project:"))?.slice(8), locked_at: now } });
  process.stdout.write(`Approved: ${numbered(rest[0])}.\n`);
} else if (cmd === "open" && rest.join(" ") === "--renew") {
  process.exit(s.renew ?? 0);
} else if (cmd === "pause" && !s.oldOrders && rest.length < 2) {
  store("paused.json", { since: now, why: rest[0] ?? "" });
  process.stdout.write("Paused.\n");
} else if (cmd === "unpause" && rest.length === 0) {
  fs.rmSync(records("paused.json"), { force: true });
  process.stdout.write("SIA takes new work again.\n");
} else fail(`fake sia: unexpected ${argv.join(" ")}`);
