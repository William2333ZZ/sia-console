#!/usr/bin/env node
// Stands in for `sia` in tests. Reads sia-script.json next to itself, records each call in sia-calls.jsonl,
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
// The moves on an Order, the pause and an approval change the home's records as SIA's do, in its shared queue only. `oldOrders: true` is
// a SIA from before the moves and the pause.
// `project onboard … --json` answers as the real one is to: it says what it would do, or what it needs first, and without --dry-run it writes the
// project into the home's config. What it needs: a check command, and one that can run without a shell; another name, when a project of the home has
// this one or no project can have it; `onboard.empty`, a first commit; `onboard.parted`, whether it is the same project; `onboard.public`, the word that
// everyone may read there. `onboard.head` is the commit that its steps name, `onboard.behind` adds the note that SIA's copy is another one, `onboard.why`
// is a reason why it cannot be done, and `onboard.breaks` one that comes up while it is done, which takes `onboard.takes` ms. `onboard.answers` is [more, exit code] to answer instead.
// `oldOnboard: true` is a SIA from before --json.
// `project try <name> --json` answers what `tries` has for the command that this project is connected with: { passed, says, takes }, or a text verbatim.
// Without that the tests pass at once. `oldTry: true` is a SIA from before it.
// Script: { items: [record], decided, handed_up, approved_past_screen, advice, json: "printed verbatim instead", old, at_work, closed_projects, status, oldStatus, changes: { <Run>: answer }, oldChanges, onboard, oldOnboard, tries: { <command>: answer }, oldTry, oldOrders, printed, fail: { <command>: "message" }, refuse: the same, delayMs: { <command>: ms } }
// `refuse` is how the real one says no: on the standard output, as it prints an answer. `fail` is a program that broke, on the error output.
const fs = require("node:fs");
const path = require("node:path");

const here = (f) => path.join(__dirname, f);
const s = JSON.parse(fs.readFileSync(here("sia-script.json"), "utf8"));
const argv = process.argv.slice(2);
fs.appendFileSync(here("sia-calls.jsonl"), JSON.stringify({ argv }) + "\n");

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
  fs.mkdirSync(records("."), { recursive: true });
  fs.writeFileSync(records(f), JSON.stringify(data));
};
const now = new Date().toISOString();
const queue = load("local-queue.json", { next: 7, prs: {}, issues: {} });
const items = load("items.json", {});
const change = (n, issue, item) => {
  if (!queue.issues[n]) fail(`error: there is no Order #${n}`);
  Object.assign(queue.issues[n], issue);
  items[n] = { ...items[n], ...item };
  store("local-queue.json", queue);
  store("items.json", items);
};
/** What connecting this project would do, or what is missing: the object that SIA prints, with the exit code. */
function onboard([target, ...options]) {
  const of = (name) => options.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
  const file = path.join(argv[1], "kernel/config.json"), config = JSON.parse(fs.readFileSync(file, "utf8")), said = s.onboard ?? {};
  const folder = target.startsWith("/"), name = of("name") ?? path.basename(target).toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 40), repo = folder ? `local/${name}` : target, before = config.projects?.[name];
  const answer = (more, code) => [{ name, repo, connected: false, steps: [], needs: "", says: "", command: "", ...more }, code];
  if (said.answers) return answer(...said.answers);
  if (said.why) return answer({ says: said.why }, 2);
  if (name === "sia" || name.length > 40) return answer({ needs: "name", says: name === "sia" ? "A project cannot have the name sia: SIA itself has it" : `The name of a project has at most 40 letters, and this one has ${name.length}` }, 2);
  if (said.empty) return answer({ needs: "commit", says: `${target} has no commit yet, and SIA starts from the last one`, command: `git -C '${target}' commit --allow-empty -m 'Begin'` }, 2);
  if (before && before.repo !== repo) return answer({ needs: "name", says: `The project name ${name} is already registered for ${before.repo}: give another one with --name` }, 2);
  const check = of("check") ?? before?.check?.join(" ");
  if (!check) return answer({ needs: "check", says: 'The first time this project is connected it needs a check command: --check "<command>" (the Kernel runs only this one, and merges only when it passes)' }, 2);
  if (/[|&;<>]/.test(check)) return answer({ needs: "check", says: `SIA runs one program without a shell, and \`${check}\` needs one. Put it in a script and name that` }, 2);
  if (said.public) return answer({ needs: "public", says: `${repo} is a public repo, so everyone could read what SIA writes there: its changes with their reasons, the issues it writes, its questions and your answers. If they may, run the same command with --public. If not, make the repo private first` }, 2);
  if (said.parted && !options.includes("--same") && !of("name")) return answer({ needs: "same", says: `SIA already has a project named ${name}, whose history parted from this folder's: both start from the same commits, and each has some that the other lacks. If it is the same project, run this again with --same. If it is another project, give it another name with --name` }, 2);
  const change = JSON.stringify(before?.check) !== JSON.stringify(check.split(" ")), step = (text, change = false, undo = "", note = false) => ({ text, change, undo, note });
  const steps = [
    folder ? step(`SIA has its own copy of the project: branch main, at the last commit of ${target} (${said.head ?? "0a1b2c3d4e5f"})`, change, change ? `Undo: by hand, delete that copy, ${argv[1]}/projects/${name}.git` : "") : step(`${repo} can be reached and is a private repo`),
    step(`Registered: branch main of ${repo}, check command \`${check}\``, change, change ? `Undo: \`sia project remove ${name}\`` : ""),
    step(`Orders are filed in SIA's queue and pointed there with the label project:${name}`, change),
    step("Its Orders use the home's default Line: implement, review, check, land"),
    step("Seats: none only for it; it shares the common pool with SIA", false, "", true),
    ...(said.behind ? [step(`SIA's copy of the project is at commit 1111111, and ${target} is at 2222222. It was left as it is. To bring the two together:\n    git -C '${target}' pull --no-rebase ${argv[1]}/projects/${name}.git main\n    git -C '${target}' push ${argv[1]}/projects/${name}.git HEAD:main`, false, "", true)] : []),
  ];
  if (options.includes("--dry-run")) return answer({ connected: !change, steps }, 0);
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, said.takes ?? 0);
  if (said.breaks) return answer({ steps, says: said.breaks }, 1);
  fs.writeFileSync(file, JSON.stringify({ ...config, projects: { ...config.projects, [name]: { repo, branch: "main", check: check.split(" ") } } }));
  return answer({ connected: true, steps }, 0);
}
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
else if (cmd === "status" && rest.join() === "--json") process.stdout.write((s.status ?? JSON.stringify({ at_work: s.at_work ?? [], closed_projects: s.closed_projects })) + "\n");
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
} else if (cmd === "project" && rest[0] === "try" && s.oldTry) fail("usage: sia project [-h] {list,add,onboard} ...\nsia project: error: argument project_action: invalid choice: 'try'", 2);
else if (cmd === "project" && rest[0] === "try" && rest[1] === "--help") process.stdout.write("usage: sia project try [-h] [--json] name\n");
else if (cmd === "project" && rest[0] === "try" && rest.length === 3 && rest[2] === "--json") {
  const project = JSON.parse(fs.readFileSync(path.join(argv[1], "kernel/config.json"), "utf8")).projects?.[rest[1]], answer = s.tries?.[project?.check.join(" ")] ?? { passed: true };
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, answer.takes ?? 0);
  process.stdout.write(typeof answer === "string" ? answer : `${JSON.stringify({ passed: answer.passed, says: answer.says ?? "" })}\n`);
  process.exitCode = !project ? 2 : answer.passed ? 0 : 1;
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
  const n = queue.next++;
  queue.issues[n] = { number: n, title: order.title, body: order.body, labels: order.project ? [`project:${order.project}`] : [], state: "open", blocked_by: [], opened: now };
  store("local-queue.json", queue);
  process.stdout.write(`Opened: #${n}. It is not approved yet; to approve it, write \`sia approve ${n}\`.\n`);
} else if (cmd === "order" && rest[0] === "--help") process.stdout.write(`usage: sia order [-h] {add,list${s.oldOrders ? "" : ",drop,hold,back,first"}} ...\n`);
else if (cmd === "order" && !s.oldOrders && Object.hasOwn(MOVES, rest[0]) && (rest.length === 2 || (rest[0] === "drop" && rest.length === 3))) {
  MOVES[rest[0]](rest[1]);
  process.stdout.write(`#${rest[1]}: ${rest[0]}.\n`);
} else if (cmd === "approve" && (rest.length === 1 || (!s.oldOrders && rest.length === 3 && rest[1] === "--note"))) {
  change(rest[0], {}, { approved: true, held: undefined, lock: { project: queue.issues[rest[0]]?.labels.find((l) => l.startsWith("project:"))?.slice(8), locked_at: now } });
  process.stdout.write(`Approved: #${rest[0]}.\n`);
} else if (cmd === "pause" && !s.oldOrders && rest.length < 2) {
  store("paused.json", { since: now, why: rest[0] ?? "" });
  process.stdout.write("Paused.\n");
} else if (cmd === "unpause" && rest.length === 0) {
  fs.rmSync(records("paused.json"), { force: true });
  process.stdout.write("SIA takes new work again.\n");
} else fail(`fake sia: unexpected ${argv.join(" ")}`);
