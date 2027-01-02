// What the server does when a person connects a project on the page. `sia`, `gh`, the window for choosing a folder and the one that shows a folder are stand-ins.
import { test, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { chmodSync, copyFileSync, existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import http from "node:http";
import { join } from "node:path";
import { request, stateOn } from "./request.js";
import { chooser, opener, put, start, tempDir } from "./start.js";

const BIN = tempDir("sia-fakes-");
for (const name of ["gh", "sia"]) {
  copyFileSync(new URL(`./fakes/${name}.cjs`, import.meta.url), join(BIN, name));
  chmodSync(join(BIN, name), 0o755);
}
process.env.PATH = `${BIN}:${process.env.PATH}`;

const calls = (f) => (existsSync(join(BIN, f)) ? readFileSync(join(BIN, f), "utf8").trim().split("\n").map((l) => JSON.parse(l).argv) : []);
/** What `sia` was asked about projects, without the home, and how often it was only asked whether it can try their tests. */
const about = () => calls("sia-calls.jsonl").filter((a) => a[2] === "project").map((a) => a.slice(3));
const asked = () => about().filter((a) => a[1] !== "--help"), probed = () => about().filter((a) => a[1] === "--help").length;
const sia = (script) => put(join(BIN, "sia-script.json"), script);
const gh = (script) => put(join(BIN, "gh-script.json"), script);
beforeEach(() => {
  for (const f of ["sia-calls.jsonl", "gh-calls.jsonl"]) rmSync(join(BIN, f), { force: true });
  sia({});
  gh({});
  chooser.fresh();
  opener.fresh();
});

const closing = [];
after(() => Promise.all(closing.map((close) => close())));
/** A server on a home of its own. `post("look", …)` is a request to /api/connect/look, `post("", …)` one to /api/connect. */
async function boot({ config = { github: { kind: "local" }, projects: {} }, settings = {}, more = {} } = {}) {
  const root = tempDir(), s = await start({ root, config, settings: { siaBin: join(BIN, "sia"), liveJson: join(root, "live.json"), exportSeconds: 0, ...settings }, more });
  closing.push(s.close);
  const ask = async (path, body) => {
    const r = await request(s.port, { method: "POST", path, body, headers: { Origin: `http://127.0.0.1:${s.port}`, "Content-Type": "application/json" } });
    return { status: r.status, ...r.json() };
  };
  return { ...s, post: (what, body = {}) => ask(`/api/connect${what && `/${what}`}`, body), desk: () => stateOn(s.port), projects: () => JSON.parse(readFileSync(join(s.home, "kernel/config.json"), "utf8")).projects };
}
const soon = async (is) => { for (const end = Date.now() + 5000; !is(); await new Promise((ok) => setTimeout(ok, 10))) assert.ok(Date.now() < end, "it did not come to that"); };

const FOLDER = "/Users/ann/My App";
const ON_GITHUB = { github: { kind: "gh", repo: "ann/orders" }, projects: {} };
const GIVEN = { target: FOLDER, name: "my-app", check: "npm test -- 'a b'", same: false };

test("to look at a project SIA gets the person's words, each as one argument, and changes nothing", async () => {
  const s = await boot();
  const { status, said } = await s.post("look", GIVEN);
  assert.equal(status, 200);
  assert.deepEqual(asked(), [["onboard", FOLDER, "--name=my-app", "--check=npm test -- 'a b'", "--json", "--dry-run"]]);
  assert.deepEqual([said.name, said.repo, said.connected, said.needs, said.says], ["my-app", "local/my-app", false, "", ""]);
  assert.match(said.steps[1].text, /^SIA makes its own copy of the project: branch main, from the last commit of \/Users\/ann\/My App/);
  assert.deepEqual(said.steps.map((x) => [x.change, x.undo !== "", x.note]), [[false, false, true], [true, true, false], [true, true, false], [false, false, false], [false, false, false], [true, true, false]]);
  assert.deepEqual(s.projects(), {});
});

test("what SIA needs first comes back by its name, with SIA's own sentence", async () => {
  const s = await boot({ config: { github: { kind: "local" }, projects: { "my-app": { repo: "local/other", check: ["make"] } } } });
  const needs = async (given, script = {}) => { sia({ onboard: script }); const { said } = await s.post("look", given); assert.deepEqual(said.steps, []); return [said.needs, said.says]; };
  assert.match((await needs({ target: "/p/new" })).join(": "), /^check: SIA tests each change with one command of yours, and takes the change only when/);
  assert.match((await needs({ target: "/p/my-app", check: "make" })).join(": "), /^name: The project name my-app is already registered for local\/other/);
  assert.match((await needs({ target: "/p/new", check: "make" }, { parted: true })).join(": "), /^same: SIA already has a project named new/);
  assert.match((await needs({ target: "/p/new", check: "a; b" })).join(": "), /^check: With ;, a test that fails would not count/);
  assert.match((await needs({ target: "/p/new", check: "make", name: "sia" })).join(": "), /^name: A project cannot be called sia/);
  assert.deepEqual(await needs({ target: "/p/new" }, { why: "/p/new has no commit yet" }), ["", "/p/new has no commit yet"]);
  sia({ onboard: { parted: true } });
  assert.equal((await s.post("look", { target: "/p/new", check: "make", same: true })).said.steps.length, 6);
  assert.deepEqual(asked().at(-1), ["onboard", "/p/new", "--check=make", "--same", "--json", "--dry-run"]);
  sia({ onboard: { public: true } });
  const { said } = await (await boot({ config: ON_GITHUB })).post("look", { target: "ann/new", check: "make" });
  assert.match(`${said.needs}: ${said.says}`, /^public: ann\/new is a public repo/);
});

test("a folder without a commit comes back with the one line that makes it; a SIA that gives none has none", async () => {
  const s = await boot(), look = async (onboard) => { sia({ onboard }); const { said } = await s.post("look", GIVEN); return [said.needs, said.command]; };
  assert.deepEqual(await look({ empty: true }), ["commit", `cd '${FOLDER}' && git init && git add -A && git commit --allow-empty -m 'First commit'`]);
  assert.deepEqual(await look({ answers: [{ needs: "commit", says: "It has no commit.", command: undefined }, 2] }), ["commit", ""]);
});

/** What the first version of a folder would hold, as SIA says it. */
const HOLDS = { files: 34, bytes: 1_234_567, out: [{ path: ".env", why: "secret" }, { path: "node_modules/", why: "made" }], more: 0 };

test("a folder without a first version comes back with what one would hold, one request saves it, and the next look asks for the command that SIA found", async () => {
  const s = await boot(), found = { check: "npm ci && npm test", where: "package.json" }, given = { target: "~/My App", holds: HOLDS }, folder = join(s.root, "My App");
  sia({ onboard: { holds: HOLDS, found } });
  const { said } = await s.post("look", given);
  assert.deepEqual([said.needs, said.holds, said.found], ["commit", HOLDS, null]);
  assert.deepEqual(asked().map((a) => a[0]), ["onboard"], "to look saves nothing");
  assert.deepEqual(await s.post("commit", given), { status: 200, made: true, says: `The first commit of ${folder} has 34 files. .env and node_modules/ stayed out, and .gitignore names them.` });
  assert.deepEqual(asked().at(-1), ["first-commit", folder, "--json"]);
  const next = (await s.post("look", given)).said;
  assert.deepEqual([next.needs, next.holds, next.found], ["check", null, found]);
  assert.deepEqual([(await s.post("commit", given)).made, (await s.post("commit", given)).status], [false, 200], "one that has a first version already is no trouble");
});

test("a first version is saved only as the page showed it: with a file that came in since then the page gets the new list, and nothing is saved. One that only grew is no other file", async () => {
  const s = await boot(), more = { ...HOLDS, files: 35 }, saves = () => asked().filter((a) => a[0] === "first-commit").length;
  sia({ onboard: { holds: more } });
  const { status, said, error } = await s.post("commit", { target: FOLDER, holds: HOLDS });
  assert.deepEqual([status, said.holds, error, saves()], [409, more, "What goes in is not what this page showed any more. Nothing was saved; read it again.", 0]);
  assert.deepEqual([(await s.post("commit", { target: FOLDER })).status, saves()], [409, 0], "a page that does not say what it showed");
  assert.deepEqual([(await s.post("commit", { target: FOLDER, holds: { ...said.holds, bytes: said.holds.bytes - 30 } })).made, saves()], [true, 1]);
});

test("why no first version was saved is said in SIA's words, and what is not known is not called a failure", async () => {
  const s = await boot({ more: { waitMs: 1500 } }), save = async (onboard, target = FOLDER) => { sia({ onboard: { holds: HOLDS, ...onboard } }); const { status, error, unsure } = await s.post("commit", { target, holds: HOLDS }); return [status, error, unsure]; };
  assert.deepEqual(await save({ cannot: "Something else is at work in that folder. Do this again." }), [502, "Something else is at work in that folder. Do this again.", undefined]);
  assert.deepEqual(await save({ saves: 4000 }), [504, "SIA did not answer in time.", true]);
  const before = asked().length;
  for (const target of ["my-app", "ann/shop", "local/my-app", "--help", "/p\0q", null]) assert.equal((await save({}, target))[0], 400, target);
  assert.equal(asked().length, before);
});

test("a server that ends while SIA saves the first version of a folder lets it finish", async () => {
  sia({ onboard: { holds: HOLDS, saves: 900 } });
  const s = await boot(), made = join(s.home, "kernel/state/first.json");
  s.post("commit", { target: FOLDER, holds: HOLDS }).catch(() => {});
  await soon(() => asked().length === 2);
  await s.close();
  await soon(() => existsSync(made));
});

test("only a whole path is a target, no word can pose as an option, and nothing else reaches SIA", async () => {
  const s = await boot();
  const no = [{}, { target: "" }, { target: 7 }, { target: ["/p"] }, { target: "my-app" }, { target: "ann/my-app", from: "folder" }, { target: "~ann/my-app" }, { target: "./my-app" }, { target: "--help" }, { target: "-x/my-app" }, { target: "a/b/c" }, { target: "a b/c" }, { target: "/p\0q" }, { target: `/${"p".repeat(8000)}` },
    { target: "/p", name: "-x" }, { target: "/p", name: "My App" }, { target: "/p", name: "a\nb" }, { target: "/p", check: "-x" }, { target: "/p", check: "a\0b" }, { target: "/p", check: "x".repeat(8001) }];
  for (const body of no) for (const what of ["look", ""]) {
    const { status, error } = await s.post(what, body);
    assert.equal(status, 400, JSON.stringify(body).slice(0, 80));
    assert.ok(error);
  }
  assert.match((await s.post("look", { target: "ann/my-app", from: "folder" })).error, /^Write the whole path of the folder\. It begins with \/ or with ~\/\.$/, "and nobody looks for it on GitHub");
  assert.deepEqual(asked(), []);
});

test("a path that begins with ~/ is in the person's own folder, and SIA gets all of it", async () => {
  const s = await boot();
  await s.post("look", { ...GIVEN, target: "~/My App" });
  assert.equal(asked()[0][1], join(s.root, "My App"));
});

test("where the issues are on GitHub a project is a folder on this computer or a repository there", async () => {
  const s = await boot({ config: ON_GITHUB });
  assert.deepEqual(await s.post("look", { target: "https://github.com/ann/shop", check: "make" }), { status: 400, error: "Write the whole path of the folder. It begins with / or with ~/. A repository on GitHub is written as owner/name." });
  assert.deepEqual(asked(), []);
  assert.equal((await s.post("look", { target: "ann/site", check: "make" })).status, 200);
  const given = { target: "/home/ann/shop", check: "make" }, { said } = await s.post("look", given);
  assert.match(said.steps.map((x) => x.text).join("\n"), /Its Orders are kept on this computer, and not on GitHub\. The first one is shop#1/);
  assert.equal((await s.post("", { ...given, steps: said.steps })).status, 200);
  assert.deepEqual([s.projects().shop.repo, s.projects().shop.queue], ["local/shop", "own"]);
});

test("where the home keeps its own issues a project can be a repository on GitHub too, and its issues are kept here", async () => {
  const s = await boot(), given = { target: "ann/site", from: "github", check: "make" }, { status, said } = await s.post("look", given);
  assert.deepEqual([status, said.repo, asked().filter((a) => a[0] === "onboard")], [200, "ann/site", [["onboard", "https://github.com/ann/site", "--check=make", "--json", "--dry-run"]]]);
  assert.match(said.steps.map((x) => x.text).join("\n"), /Its Orders are kept on this computer\. Only its branches and pull requests go to GitHub/);
  assert.equal((await s.post("", { ...given, steps: said.steps })).status, 200);
  const site = (await s.desk()).projects.find((p) => p.id === "site");
  assert.deepEqual([s.projects().site.repo, s.projects().site.queue, site.place, site.target], ["ann/site", undefined, { id: "site", where: null }, "ann/site"]);
  sia({ onboard: { answers: [{ says: "SIA reaches ann/site with the program gh, and it is not logged in to GitHub.", command: "gh auth login" }, 2] } });
  const without = await s.post("look", given);
  assert.deepEqual([without.status, without.said.needs, without.said.says, without.said.command], [200, "", "SIA reaches ann/site with the program gh, and it is not logged in to GitHub.", "gh auth login"]);
});

test("Connect does what the page showed: SIA is asked again right before, and then connects the project", async () => {
  const s = await boot(), { said } = await s.post("look", GIVEN);
  const { status, ...done } = await s.post("", { ...GIVEN, steps: said.steps });
  assert.deepEqual([status, done.said.connected, done.error, done.tries], [200, true, undefined, true]);
  assert.deepEqual(asked().filter((a) => a[0] === "onboard").map((a) => a.slice(4)), [["--json", "--dry-run"], ["--json", "--dry-run"], ["--json"]]);
  assert.deepEqual(Object.keys(s.projects()), ["my-app"]);
  assert.ok((await s.desk()).projects.some((p) => p.id === "my-app"), "the page has it at once");
});

test("when SIA would do something else by now, Connect connects nothing and gives the new steps", async () => {
  const s = await boot(), { said } = await s.post("look", GIVEN);
  sia({ onboard: { head: "999999999999" } });
  const now = await s.post("", { ...GIVEN, steps: said.steps });
  assert.equal(now.status, 409);
  assert.match(now.said.steps[1].text, /999999999999/);
  assert.match(now.error, /Nothing was changed/);
  for (const steps of [undefined, [], "all", said.steps.slice(1)]) assert.equal((await s.post("", { ...GIVEN, steps })).status, 409);
  sia({ onboard: { why: "It has no commit any more" } });
  assert.deepEqual([(await s.post("", { ...GIVEN, steps: [] })).status, (await s.post("", { ...GIVEN, steps: said.steps })).said.says], [409, "It has no commit any more"]);
  assert.ok(asked().every((a) => a.includes("--dry-run")));
  assert.deepEqual(s.projects(), {});
});

test("why it did not work is said in SIA's words, and what is not known is not called a failure", async () => {
  const s = await boot({ more: { waitMs: 1500 } }), { said } = await s.post("look", GIVEN), go = () => s.post("", { ...GIVEN, steps: said.steps });
  sia({ onboard: { breaks: "The copy could not be made: no space is left" } });
  let r = await go();
  const BROKE = "Not fully connected: The copy could not be made: no space is left. What was done stays, and is not done twice when you connect it again.";
  assert.deepEqual([r.status, r.error, r.said.says], [502, BROKE, BROKE]);
  const { steps } = said;
  for (const [answers, says] of [[[{ steps }, 2], "SIA cannot connect this project, and did not say why."], [[{ steps, says: "All is well." }, 0], ""], [[{ needs: "check", says: "Which?" }, 0], "Which?"]]) {
    sia({ onboard: { answers } });
    assert.equal((await s.post("look", GIVEN)).said.says, says, "without a need, what SIA says is why it cannot be done");
  }
  sia({ fail: { project: "Traceback\nOSError: broken" } });
  r = await s.post("look", GIVEN);
  assert.deepEqual([r.status, r.said, r.error], [502, undefined, "OSError: broken."]);
  sia({ delayMs: { project: 3000 } });
  r = await s.post("look", GIVEN);
  assert.deepEqual([r.status, r.error, r.unsure], [504, "SIA did not answer in time.", undefined], "to look changes nothing, whatever became of it");
});

test("a SIA that is stopped while it connects, or says nothing that can be read, leaves it unknown", async () => {
  const s = await boot({ more: { waitMs: 1500 } }), { said } = await s.post("look", GIVEN), go = async (onboard) => { sia({ onboard }); const { status, unsure } = await s.post("", { ...GIVEN, steps: said.steps }); return [status, unsure]; };
  assert.deepEqual(await go({ takes: 3000 }), [504, true]);
  assert.deepEqual(await go({ breaks: "No space is left" }), [502, undefined], "here SIA says that it is not connected");
});

test("a SIA from before --json is too old for it, and the page has its command", async () => {
  sia({ oldOnboard: true });
  const { status, said } = await (await boot()).post("look", GIVEN);
  assert.deepEqual([status, said.needs, said.steps, said.connected], [200, "terminal", [], false]);
  assert.match(said.says, /too old/);
});

test("SIA looks at one project at a time, and an answer to a question does not wait for it", async () => {
  sia({ delayMs: { project: 600 } });
  const s = await boot(), both = Promise.all([s.post("look", { target: "/p/a", check: "x" }), s.post("look", { target: "/p/b", check: "x" })]);
  await soon(() => asked().length === 1);
  const paused = await request(s.port, { method: "POST", path: "/api/pause", body: { paused: true }, headers: { Origin: `http://127.0.0.1:${s.port}`, "Content-Type": "application/json" } });
  assert.deepEqual([paused.status, asked().length], [200, 1], "either of the two can come first");
  assert.deepEqual((await both).map((r) => r.said.name), ["a", "b"]);
});

const CONNECTED = { github: { kind: "local" }, projects: { "my-app": { repo: "local/my-app", check: ["make"], folder: FOLDER } } };
/** What the page's state says of the tests of my-app, without the time. */
const testsOf = async (s) => { const { at, ...said } = (await s.desk()).projects.find((p) => p.id === "my-app").tests ?? {}; return said; };

test("the tests of a connected project are tried once, and what came of it is said in SIA's words", async () => {
  const s = await boot({ config: CONNECTED, more: { waitMs: 1500 } }), go = async (answer) => { sia({ tries: { make: answer } }); const { status, passed, says, error } = await s.post("try", { name: "my-app" }); return [status, passed, says, error]; };
  assert.deepEqual(await go({ passed: true }), [200, true, "It printed nothing. If your tests print something when you run them, this command does not run them.", undefined]);
  assert.deepEqual(asked(), [["try", "my-app", "--json"]]);
  assert.deepEqual(await go({ passed: false, says: "Exit code 2. Its last lines:\n    no rule" }), [200, false, "Exit code 2. Its last lines:\n    no rule", undefined], "SIA ends with 1 then");
  assert.deepEqual(await go({ passed: null, says: "The sandbox did not start." }), [200, null, "The sandbox did not start.", undefined]);
  const [status, passed, says] = await go({ passed: true, takes: 4000 });
  assert.deepEqual([status, passed, /was stopped after/.test(says)], [200, null, true]);
  assert.deepEqual(await go("Traceback"), [502, undefined, undefined, "Traceback."]);
});

test("what SIA found stands in the state for every page, and that they passed once a try did", async () => {
  sia({ tries: { make: { passed: false, says: "It did not pass: exit code 1." } } });
  const s = await boot({ config: CONNECTED });
  assert.deepEqual(await testsOf(s), {}, "SIA says nothing of its tests, so neither does the page");
  await s.post("try", { name: "my-app" });
  assert.deepEqual(await testsOf(s), { trying: false, passed: false, says: "It did not pass: exit code 1.", notes: [] }, "at once, and not at the next round");
  sia({});
  await s.post("try", { name: "my-app" });
  assert.deepEqual(await testsOf(s), { trying: false, passed: true, says: "", notes: [] });
});

test("SIA tries the tests right after it connected a project, whether or not a page still waits for that", async () => {
  sia({ tries: { make: { passed: false, says: "No rule.", takes: 700 } } });
  const s = await boot(), given = { ...GIVEN, check: "make" }, { said, tries } = await s.post("look", given);
  assert.equal(tries, true, "the plan can say so");
  await s.post("", { ...given, steps: said.steps });
  assert.deepEqual(await testsOf(s), { trying: true, passed: null, says: "", notes: [] });
  while ((await testsOf(s)).trying) await new Promise((ok) => setTimeout(ok, 50));
  assert.deepEqual(await testsOf(s), { trying: false, passed: false, says: "No rule.", notes: [] });
  assert.deepEqual(await s.post("try", { name: "my-app", goesOn: true }), { status: 200, passed: false, says: "No rule.", notes: [] }, "a page that asks what came of it starts no other one");
  assert.equal(asked().filter((a) => a[0] === "try" && a[2] === "--json").length, 1);
});

test("of a project without tests nothing is tried: not after connecting, and the state says nothing of its tests", async () => {
  const s = await boot(), given = { ...GIVEN, check: "true" }, { said, tries } = await s.post("look", given);
  assert.match(said.steps.map((x) => x.text).join("\n"), /takes each change that passes Review, as the project has no tests yet/);
  assert.deepEqual([tries, (await s.post("", { ...given, steps: said.steps })).tries], [false, false]);
  assert.equal((await s.post("look", { target: FOLDER, name: "my-app" })).tries, false, "SIA has the command, and the page does not send it");
  assert.deepEqual([await testsOf(s), asked().filter((a) => a[0] === "try")], [{}, []]);
  assert.equal((await s.post("look", { ...given, check: "make" })).tries, true, "until it gets some");
});

test("two pages that try at once get the answer of one try, and a long one is told as going on", async () => {
  sia({ tries: { make: { passed: false, says: "No rule.", takes: 900 } } });
  const s = await boot({ config: CONNECTED, more: { holdMs: 100 } }), first = await Promise.all([s.post("try", { name: "my-app" }), s.post("try", { name: "my-app" })]);
  assert.deepEqual(first, [{ status: 200, goesOn: true }, { status: 200, goesOn: true }]);
  let end;
  do end = await s.post("try", { name: "my-app", goesOn: true }); while (end.goesOn);
  assert.deepEqual([end, asked()], [{ status: 200, passed: false, says: "No rule.", notes: [] }, [["try", "my-app", "--json"]]]);
});

test("a server that is told to end does so in the middle of a try, and leaves no program behind that would go on for an hour", async () => {
  const dir = tempDir(), bin = put(join(dir, "sia"), `#!/bin/sh\necho "$4 $$" >> "${dir}/began"\nexec "${join(BIN, "sia")}" "$@"\n`), running = (pid) => { try { return process.kill(pid, 0); } catch { return false; } };
  chmodSync(bin, 0o755);
  const tried = () => (existsSync(join(dir, "began")) ? readFileSync(join(dir, "began"), "utf8").trim().split("\n").map((l) => l.split(" ")).filter(([what]) => what === "try").map(([, pid]) => Number(pid)) : []);
  sia({ tries: { make: { passed: true, takes: 60_000 } } });
  const s = await boot({ config: CONNECTED, settings: { siaBin: bin } });
  s.post("try", { name: "my-app" }).catch(() => {});
  await soon(() => asked().length === 1);
  const [pid] = tried(), at = Date.now();
  assert.ok(running(pid));
  await s.close();
  assert.deepEqual([tried(), running(pid)], [[pid], false]);
  assert.ok(Date.now() - at < 5000, "`sia open` ends it for good after so long");
});

test("only a project of the home is tried, and an older SIA is not asked for it", async () => {
  const s = await boot();
  for (const name of [undefined, "", "my-app", "sia", "--help", ["my-app"]]) assert.equal((await s.post("try", { name })).status, 409, String(name));
  assert.deepEqual(asked(), []);
  sia({ oldTry: true });
  const { said, tries } = await s.post("look", GIVEN), done = await s.post("", { ...GIVEN, steps: said.steps });
  assert.deepEqual([tries, done.status, done.said.connected, done.tries], [false, 200, true, false]);
  assert.deepEqual([probed(), asked().filter((a) => a[0] === "try")], [1, []], "one Kernel is asked once what it can do");
});

test("a try does not keep the next project waiting", async () => {
  sia({ tries: { make: { passed: true, takes: 3000 } } });
  const s = await boot({ config: CONNECTED });
  let over = false;
  const trying = s.post("try", { name: "my-app" }).then(() => (over = true));
  await soon(() => asked().length === 1);
  assert.deepEqual([(await s.post("look", { ...GIVEN, target: "/p/other", name: "other" })).status, over], [200, false]);
  await trying;
});

test("a repaired project is only tried again: SIA takes the newer commits by itself, and says what it took or why it took nothing", async () => {
  const s = await boot({ config: { ...CONNECTED, projects: { "my-app": { ...CONNECTED.projects["my-app"], folder: FOLDER } } } }), go = async (onboard, answer = { passed: false, says: "No." }) => { sia({ onboard, tries: { make: answer } }); return (await s.post("try", { name: "my-app" })).notes; };
  await go({ head: "222222222222" });
  assert.deepEqual(await go({ head: "333333333333" }), [`SIA takes the newer commits of ${FOLDER} into its own copy of the project: it is at 222222222222, and your folder at 333333333333`]);
  assert.deepEqual(await go({ head: "333333333333" }), []);
  assert.deepEqual(await go({ head: "333333333333", aside: "idea" }), [`${FOLDER} is on the branch idea now. SIA works on main, and takes only what your main has`]);
  assert.match((await go({ moved: true }))[0], /that folder is not there any more/);
  assert.deepEqual(await go({}, JSON.stringify({ passed: false, says: "No." })), [], "an older SIA has none");
  assert.deepEqual(asked().filter((a) => a[0] === "onboard"), [], "nothing is connected again");
});

test("the state says what a project was connected from and the command that tests it, as a person types both", async () => {
  const of = async (project, github) => { const p = (await (await boot({ config: { github: { kind: "local" }, projects: { "my-app": { repo: "local/my-app", ...project } }, ...github } })).desk()).projects.find((x) => x.id === "my-app"); return [p.target, p.check]; };
  assert.deepEqual(await of({ folder: FOLDER, check: ["npm", "test", "--", "a b"] }), [FOLDER, "npm test -- 'a b'"]);
  assert.deepEqual(await of({ check: ["sh", "-c", "npm ci && npm test"] }), ["local/my-app", "npm ci && npm test"], "SIA can be asked by the name when it knows no folder");
  assert.deepEqual(await of({ check: ["sh", "-c", "npm test; true"] }), ["local/my-app", "sh -c 'npm test; true'"], "what hides a failure keeps the shell that was written");
  assert.deepEqual(await of({ check: ["sh", "-c", "npm test &> log"] }), ["local/my-app", "sh -c 'npm test &> log'"], "so does this, which a plain sh takes for & and >");
  assert.deepEqual(await of({ repo: null }), [null, null]);
  for (const github of [{ kind: "gh", repo: "ann/orders" }, { kind: "local" }]) assert.deepEqual(await of({ repo: "ann/my-app", check: ["make"], folder: FOLDER }, { github }), ["ann/my-app", "make"]);
});

test("finished work comes into the person's folder with one request, and the state says then that nothing is left to bring in", async () => {
  sia({ bring: { "my-app": { runs: ["a-0001", "a-0003"] } } });
  const s = await boot({ config: CONNECTED }), left = async () => (await s.desk()).projects.find((p) => p.id === "my-app").bring?.changes.length ?? 0;
  assert.equal(await left(), 2);
  assert.deepEqual(await s.post("bring", { name: "my-app" }), { status: 200, all: true, brought: true, says: `#1 and #3 are in ${FOLDER} now.` });
  assert.deepEqual([asked(), await left()], [[["bring", "my-app", "--json"]], 0]);
  assert.deepEqual(await s.post("bring", { name: "my-app" }), { status: 200, all: true, brought: false, says: `There is nothing to bring in: no finished work waits for ${FOLDER}.` });
});

const theEnd = async (s) => { while ((await testsOf(s)).trying) await new Promise((ok) => setTimeout(ok, 50)); return testsOf(s); };

test("what nobody tested together is tried as soon as it is in the person's folder, and what a Run tested just so is not", async () => {
  const makes = { tries: { make: { passed: false, says: "No rule.", takes: 700 } } }, came = { status: 200, all: true, brought: true, says: `#1 is in ${FOLDER} now.` }, tried = () => asked().filter((a) => a[0] === "try");
  sia({ bring: { "my-app": { runs: ["a-0001"], untested: true } }, ...makes });
  const s = await boot({ config: CONNECTED });
  assert.deepEqual([await s.post("bring", { name: "my-app" }), await testsOf(s)], [{ ...came, tries: true }, { trying: true, passed: null, says: "", notes: [] }]);
  assert.deepEqual([await theEnd(s), tried()], [{ trying: false, passed: false, says: "No rule.", notes: [] }, [["try", "my-app", "--json"]]]);
  assert.deepEqual([(await s.post("bring", { name: "my-app" })).tries, tried().length], [undefined, 1], "nothing came");
  for (const untested of [false, undefined]) {
    sia({ bring: { "my-app": { runs: ["a-0001"], untested } }, ...makes });
    const other = await boot({ config: CONNECTED });
    assert.deepEqual([await other.post("bring", { name: "my-app" }), await testsOf(other), tried().length], [came, {}, 1], String(untested));
  }
});

test("a try that goes on already began before the work came, so another one follows it", async () => {
  sia({ bring: { "my-app": { runs: ["a-0001"], untested: true } }, tries: { make: { passed: true, takes: 500 } } });
  const s = await boot({ config: CONNECTED }), page = s.post("try", { name: "my-app" }), tried = () => asked().filter((a) => a[0] === "try").length;
  await soon(() => tried() === 1);
  assert.equal((await s.post("bring", { name: "my-app" })).tries, true);
  await soon(() => tried() === 2);
  assert.deepEqual([(await theEnd(s)).passed, tried(), (await page).status], [true, 2, 200]);
});

test("one change is left out with one request, and offered again with another one, and neither brings anything in", async () => {
  sia({ bring: { "my-app": { runs: ["a-0003"], along: ["a-0004"], stuck: [{ run: "a-0001", files: ["src/list.js"] }], branch: "main" } } });
  const s = await boot({ config: CONNECTED }), stands = async () => { const { changes, along, stuck, branch } = (await s.desk()).projects.find((p) => p.id === "my-app").bring; return [changes.length, along.length, stuck.map((x) => [x.run, x.files]), branch]; };
  assert.deepEqual(await stands(), [1, 1, [["a-0001", ["src/list.js"]]], "main"]);
  for (const act of ["leave-out", "offer"]) for (const run of [undefined, "", "1", "#1", "--json", "a-0001 a-0003", ["a-0001"], 1]) assert.deepEqual(await s.post("bring", { name: "my-app", act, run }), { status: 400, error: "SIA has no change of this name." }, `${act} ${run}`);
  for (const more of [{ act: "remove" }, { act: "remove", run: "a-0001" }, { act: ["bring"] }, { run: "a-0001" }]) assert.equal((await s.post("bring", { name: "my-app", ...more })).status, 400, JSON.stringify(more));
  assert.deepEqual(asked(), []);
  assert.deepEqual(await s.post("bring", { name: "my-app", act: "leave-out", run: "a-0001" }), { status: 200, all: true, brought: false, says: "#1 is left out. SIA does not offer it any more." });
  assert.deepEqual([asked(), await stands()], [[["leave-out", "my-app", "a-0001", "--json"]], [1, 1, [], "main"]]);
  assert.deepEqual(await s.post("bring", { name: "my-app", act: "offer", run: "a-0001" }), { status: 200, all: false, brought: false, says: "" }, "it does not fit yet");
  assert.deepEqual([asked().at(-1), await stands()], [["offer", "my-app", "a-0001", "--json"], [1, 1, [["a-0001", ["src/list.js"]]], "main"]]);
});

test("after a request about a project the page's server looks at the folders again at once, and not after their rest", async () => {
  const folder = join(tempDir(), "app"), s = await boot({ config: { ...CONNECTED, projects: { "my-app": { ...CONNECTED.projects["my-app"], folder } } } });
  const says = async (gone) => { for (const end = Date.now() + 8000; (await s.desk()).projects.find((p) => p.id === "my-app").folderGone !== gone; await new Promise((ok) => setTimeout(ok, 100))) assert.ok(Date.now() < end, `not ${gone}`); };
  await says(true);
  mkdirSync(folder);
  await s.post("try", { name: "my-app" });
  await says(false);
});

test("why it cannot come in is said in SIA's words, an older SIA is told apart, and what is not known is not called a failure", async () => {
  const no = "Your folder has changes that you did not commit. Commit them first:\n    git -C '/Users/ann/My App' commit -a";
  sia({ bring: { "my-app": { runs: ["a-0001"], no } } });
  const s = await boot({ config: CONNECTED, more: { waitMs: 1500 } }), bring = () => s.post("bring", { name: "my-app" });
  assert.deepEqual(await bring(), { status: 200, all: false, brought: false, says: no });
  sia({ oldBring: true });
  assert.deepEqual(await bring(), { status: 409, error: "This SIA is too old to bring finished work into your folder from this page. Nothing was changed." });
  sia({ fail: { project: "Traceback\nOSError: broken" } });
  assert.deepEqual(await bring(), { status: 502, error: "OSError: broken.", unsure: true });
  sia({ delayMs: { project: 3000 } });
  assert.deepEqual(await bring(), { status: 504, error: "SIA did not answer in time.", unsure: true });
  sia({ bring: { "my-app": { runs: ["a-0001"], no } }, stays: 3000 });
  assert.deepEqual(await bring(), { status: 504, error: "SIA did not answer in time.", unsure: true }, "also when it said something and did not end");
  const before = asked().length;
  for (const name of [undefined, "", "sia", "other", "--help", ["my-app"]]) assert.equal((await s.post("bring", { name })).status, 409, String(name));
  assert.equal(asked().length, before);
});

test("a project gets the goal that the person wrote, in all its lines, and SIA's sentence comes back", async () => {
  const s = await boot({ config: CONNECTED }), text = "- A calendar for everybody\n- It opens fast & \"offline\"\n- $HOME stays as it is", { goal: none, ...rest } = CONNECTED.projects["my-app"];
  const { status, result } = await s.post("goal", { name: "my-app", text });
  assert.deepEqual([none, status, result.split(". ")[0], asked()], [undefined, 200, "my-app's goal is recorded", [["goal", "my-app", ` ${text}`]]]);
  assert.deepEqual([s.projects()["my-app"], (await s.desk()).projects.find((p) => p.id === "my-app").goal], [{ ...rest, goal: text }, { text, repo: null, groups: [], conditions: [] }], "and the page has it at once");
});

test("a goal that SIA cannot take changes nothing, and what is not known is not called a failure", async () => {
  const s = await boot({ config: CONNECTED, more: { waitMs: 1500 } }), give = async (text, more = {}) => { const { status, error, unsure } = await s.post("goal", { name: "my-app", text, ...more }); return [status, error, unsure]; };
  for (const [text, why] of [[undefined, "The goal is empty."], [" \n", "The goal is empty."], [["x"], "The goal is empty."], ["a\0b", "The goal contains a character that cannot be passed on."]]) assert.deepEqual(await give(text), [400, why, undefined], String(text));
  for (const name of [undefined, "", "sia", "other", "--help", ["my-app"]]) assert.equal((await give("x", { name }))[0], 409, String(name));
  assert.deepEqual(asked(), [], "and SIA is not asked");
  assert.deepEqual(await give("x".repeat(4001)), [409, "Nothing changed: Project my-app's goal must be a text of at most 4000 characters.", undefined]);
  sia({ fail: { project: "Traceback\nOSError: broken" } });
  assert.deepEqual(await give("x"), [502, "OSError: broken.", undefined]);
  sia({ delayMs: { project: 3000 } });
  assert.deepEqual(await give("x"), [504, "SIA did not answer in time.", true]);
  assert.equal(s.projects()["my-app"].goal, undefined);
});

/** What SIA itself printed for a folder without git, word for word but for the paths: for `project onboard … --json --dry-run` before and after its first version, and for `project saves`. */
const PRINTED = {
  first: {"name": "", "repo": "", "connected": false, "steps": [], "needs": "commit", "says": "/home/ann/shop is not a git repository. SIA starts from a git commit, and the AI reads every file in it.", "command": "sia project first-commit /home/ann/shop", "holds": {"files": 3, "bytes": 214, "more": 0, "out": [{"path": ".env", "why": "secret"}, {"path": "film.mov", "why": "large"}, {"path": "photos", "why": "link"}, {"path": "words", "why": "link"}, {"path": "node_modules/", "why": "made"}]}},
  plan: { name: "shop", repo: "local/shop", connected: false, steps: [
    {"text": "SIA works on its own copy of the project, inside its home, and starts from the newest version of your folder. Your files change only when you say so, and only by finished work. The AI that works on it reads all of the copy and reaches nothing outside but its model. What it cannot do is in /opt/sia/SECURITY.md", "change": false, "undo": "", "note": true},
    {"text": "SIA makes its own copy of the project, from the last version of /home/ann/shop (e8f12d103027)", "change": true, "undo": "Undo: by hand, delete that copy, /home/ann/sia-home/kernel/state/projects/shop/local.git", "note": false},
    {"text": "SIA takes each change that passes Review, as the project has no tests yet", "change": true, "undo": "Undo: `sia project remove shop`", "note": false},
    {"text": "Its Orders use the Line that comes with SIA: one station builds a change, and another reviews it", "change": false, "undo": "", "note": false},
    {"text": "It shares SIA's seats with everything else (a seat does one Run at a time)", "change": false, "undo": "", "note": false},
    {"text": "SIA remembers /home/ann/shop as your own folder of it", "change": true, "undo": "Undo: `sia project folder shop`", "note": false},
    {"text": "SIA saves a version of your folder, as a commit there, each time before it uses what is in it", "change": true, "undo": "Undo: `sia project saves shop no`", "note": false}],
    needs: "", says: "", command: "", found: null },
  yes: "SIA saves a version of your folder, as a commit there, each time before it uses what is in it. To end that: `sia project saves shop no`.",
  no: "SIA saves no version of your folder of shop any more, and works from what you commit there. The versions that it saved stay.",
};

test("what SIA itself prints about a folder whose versions it saves reaches the page whole: what stays out with each reason, the plan, and its sentence for each click", async () => {
  const project = { repo: "local/shop", branch: "main", saves: true, check: ["true"], folder: "/home/ann/shop" }, s = await boot({ config: { github: { kind: "local" }, projects: { shop: project } } });
  sia({ onboard: { answers: [PRINTED.first, 2] } });
  const { said, saves } = await s.post("look", { target: "/home/ann/shop" });
  assert.deepEqual([said.needs, said.holds, said.command, saves], ["commit", PRINTED.first.holds, "sia project first-commit /home/ann/shop", true]);
  sia({ onboard: { answers: [PRINTED.plan, 0] } });
  assert.deepEqual((await s.post("look", { target: "/home/ann/shop", check: "true" })).said, { ...PRINTED.plan, holds: null });
  const there = async () => [s.projects().shop.saves, (await s.desk()).projects.find((p) => p.id === "shop").saves];
  assert.deepEqual(await there(), [true, true]);
  for (const [on, printed] of [[false, PRINTED.no], [true, PRINTED.yes]]) {
    assert.deepEqual(await s.post("saves", { name: "shop", on }), { status: 200, result: printed });
    assert.deepEqual([asked().at(-1), await there()], [["saves", "shop", on ? "yes" : "no"], [on, on]], "and the page has it at once");
  }
});

test("why SIA does not save versions of a folder is said in its words, an older one is told apart, and what is not known is not called a failure", async () => {
  const s = await boot({ config: { ...CONNECTED, projects: { ...CONNECTED.projects, site: { repo: "ann/site", check: ["make"] } } }, more: { waitMs: 1500 } }), turn = async (more = {}) => { const { status, error, unsure } = await s.post("saves", { name: "my-app", on: true, ...more }); return [status, error, unsure]; };
  for (const on of [undefined, null, "no", 0]) assert.deepEqual(await turn({ on }), [400, "Say whether SIA saves versions of the folder.", undefined], String(on));
  for (const name of [undefined, "", "sia", "other", "--help", ["my-app"]]) assert.equal((await turn({ name }))[0], 409, String(name));
  assert.deepEqual(asked(), [], "and SIA is not asked");
  assert.deepEqual(await turn({ name: "site" }), [409, "Nothing changed: ann/site is a repository on GitHub, and SIA saves only a folder on this computer.", undefined]);
  sia({ oldSaves: true });
  assert.deepEqual(await turn(), [409, "This SIA is too old to save versions of your folder. Nothing was changed.", undefined]);
  sia({ fail: { project: "Traceback\nOSError: broken" } });
  assert.deepEqual(await turn(), [502, "OSError: broken.", undefined]);
  sia({ delayMs: { project: 3000 } });
  assert.deepEqual(await turn(), [504, "SIA did not answer in time.", true]);
  assert.equal(s.projects()["my-app"].saves, undefined);
});

test("that SIA saves the later versions too is known where it asks for the first one, and not of a SIA from before that", async () => {
  for (const [old, saves] of [[{}, true], [{ oldSaves: true }, false], [{ oldTry: true }, false]]) {
    const s = await boot();
    sia({ onboard: { holds: HOLDS }, ...old });
    assert.equal((await s.post("look", { target: FOLDER })).saves, saves, JSON.stringify(old));
  }
});

test("a project is taken off SIA by its name, and SIA's sentence comes back", async () => {
  const s = await boot({ config: CONNECTED }), looked = () => calls("sia-calls.jsonl").filter((a) => a[2] === "status").length;
  await s.desk();
  const before = looked(), { status, result } = await s.post("remove", { name: "my-app" });
  assert.deepEqual([status, result.split(". ")[0], asked(), s.projects()], [200, "SIA works on my-app no more", [["remove", "my-app"]], {}]);
  assert.equal(looked(), before + 1, "SIA says anew how things stand");
  assert.ok(!(await s.desk()).projects.some((p) => p.id === "my-app"));
  assert.equal((await s.post("remove", { name: "my-app" })).status, 409);
});

test("why SIA keeps a project is said in its words, an older one is told apart, and what is not known is not called a failure", async () => {
  const s = await boot({ config: CONNECTED, more: { waitMs: 1500 } }), records = join(s.home, "kernel/state");
  put(join(records, "local-queue.json"), { next: 8, prs: {}, issues: { 7: { number: 7, title: "A thing", body: "", labels: ["project:my-app"], state: "open", blocked_by: [] } } });
  put(join(records, "items.json"), { 7: { approved: true } });
  sia({ tries: { make: { passed: false, says: "No rule." } } });
  await s.post("try", { name: "my-app" });
  const { status, error } = await s.post("remove", { name: "my-app" });
  assert.deepEqual([status, error], [409, "Nothing changed: SIA is not finished with my-app: approved #7. Wait for it, or take each Order back with `sia order drop <Order>`, then write this again."]);
  await s.post("try", { name: "my-app", goesOn: true });
  assert.equal(asked().filter(([what]) => what === "try").length, 1, "what SIA found stays, so nobody tries again");
  sia({ oldRemove: true });
  const old = await s.post("remove", { name: "my-app" });
  assert.deepEqual([old.status, old.error], [409, "This SIA is too old to take a project off from this page. Nothing was changed."]);
  sia({ fail: { project: "Traceback\nOSError: broken" } });
  assert.deepEqual(await s.post("remove", { name: "my-app" }), { status: 502, error: "OSError: broken." });
  sia({ delayMs: { project: 3000 } });
  const late = await s.post("remove", { name: "my-app" });
  assert.deepEqual([late.status, late.unsure, Object.keys(s.projects())], [504, true, ["my-app"]]);
  for (const name of [undefined, "", "sia", "other", "--help", ["my-app"]]) assert.equal((await s.post("remove", { name })).status, 409, String(name));
});

test("a click opens the computer's own window for a folder, one at a time, and Cancel gives none", async () => {
  const s = await boot();
  assert.equal((await s.desk()).home.chooser, true);
  chooser.does({});
  const first = s.post("folder");
  await soon(() => chooser.calls().length === 1);
  const second = await s.post("folder");
  assert.deepEqual([second.status, /open already/.test(second.error)], [409, true]);
  chooser.does({ path: "/Users/ann/My App " });
  assert.deepEqual(await first, { status: 200, path: "/Users/ann/My App " });
  chooser.does({ cancel: true });
  assert.deepEqual(await s.post("folder"), { status: 200, path: null });
  assert.deepEqual(chooser.calls().map((c) => [c.name, c.argv.slice(0, 3)]), [["osascript", ["-l", "JavaScript", "-e"]], ["osascript", ["-l", "JavaScript", "-e"]]]);
  assert.deepEqual(asked(), []);
});

test("the window closes with the page that asked for it, and the next click opens another one", async (t) => {
  let refused = false;
  const s = await boot(), running = (pid) => { try { return process.kill(pid, 0); } catch { return false; } };
  chooser.does({});
  const page = http.request({ host: "127.0.0.1", port: s.port, method: "POST", path: "/api/connect/folder", headers: { Origin: `http://127.0.0.1:${s.port}`, "Content-Type": "application/json", "X-SIA-Key": s.link.split("#key=")[1] } });
  page.on("error", (e) => (refused ||= e.code === "EPERM")).end("{}");
  await soon(() => refused || chooser.calls().length === 1);
  if (refused) return t.skip("no connection is allowed here");
  page.destroy(); // as when it is loaded again
  await soon(() => !running(chooser.calls()[0].pid));
  chooser.does({ path: FOLDER });
  assert.deepEqual(await s.post("folder"), { status: 200, path: FOLDER });
});

test("a window that does not open leaves a field for the path, and the page is told", async () => {
  const s = await boot();
  chooser.does({ fails: "execution error: no window server" });
  const { status, error } = await s.post("folder");
  assert.deepEqual([status, /did not open \(execution error: no window server\).*Write the path/.test(error)], [502, true]);
  assert.equal((await s.desk()).home.chooser, false);
});

test("a window that still stands open closes with the server", async () => {
  const s = await boot(), running = (pid) => { try { return process.kill(pid, 0); } catch { return false; } };
  chooser.does({});
  s.post("folder").catch(() => {});
  await soon(() => chooser.calls().length === 1);
  const [{ pid }] = chooser.calls();
  assert.ok(running(pid));
  await s.close();
  await soon(() => !running(pid));
});

test("the person's repositories come newest first: one that SIA works on says so, and the one with SIA's own issues is left out", async () => {
  const s = await boot({ config: { github: { kind: "gh", repo: "ann/orders" }, projects: { shop: { repo: "Ann/Shop" } } } });
  gh({ mine: [["ann/blank", false, null], ["ann/old", false, "2025-01-01T00:00:00Z"], ["ann/shop", true, "2026-12-20T00:00:00Z"], ["ann/Orders", true, "2026-12-25T00:00:00Z"], ["ann/new", true, "2026-12-24T00:00:00Z"]].map(([nameWithOwner, isPrivate, pushedAt]) => ({ nameWithOwner, isPrivate, pushedAt })) });
  assert.deepEqual(await s.post("repositories"), { status: 200, repositories: [{ name: "ann/new", private: true, changed: Date.UTC(2026, 11, 24), project: null }, { name: "ann/shop", private: true, changed: Date.UTC(2026, 11, 20), project: "shop" }, { name: "ann/old", private: false, changed: Date.UTC(2025, 0, 1), project: null }, { name: "ann/blank", private: false, changed: null, project: null }] });
  assert.deepEqual(calls("gh-calls.jsonl").filter((a) => a[0] === "repo"), [["repo", "list", "--no-archived", "--limit=200", "--json=nameWithOwner,isPrivate,pushedAt"]]);
  gh({ mine: [["ann/Orders", true, null]].map(([nameWithOwner, isPrivate, pushedAt]) => ({ nameWithOwner, isPrivate, pushedAt })) });
  const own = await boot({ config: { github: { kind: "gh", repo: "ann/orders" }, projects: { orders: { repo: "ann/orders" } } } });
  assert.deepEqual((await own.post("repositories")).repositories.map((r) => r.project), ["orders"], "a project whose issues are where its files are");
});

test("who is not signed in to GitHub gets the line that signs in, and any other trouble is said as it is", async () => {
  const s = await boot({ config: ON_GITHUB });
  gh({ mineError: "To get started with GitHub CLI, please run:  gh auth login\nAlternatively, populate the GH_TOKEN environment variable with a GitHub API authentication token." });
  assert.deepEqual(await s.post("repositories"), { status: 502, error: "Your repositories could not be read, because this computer is not signed in to GitHub.", command: "gh auth login" });
  gh({ mineError: "HTTP 502: Bad gateway" });
  assert.deepEqual(await s.post("repositories"), { status: 502, error: "Your repositories could not be read: HTTP 502: Bad gateway. You can still write owner/name." });
});

test("a click shows the person's folder: the one that the home has for the project, and no other that a request names", async () => {
  const folder = join(tempDir(), "My App"), s = await boot({ config: { github: { kind: "local" }, projects: { "my-app": { repo: "local/my-app", check: ["make"], folder } } } }), NONE = "SIA has no project of this name.";
  const opens = async () => (await s.desk()).projects.filter((p) => p.can.includes("open")).map((p) => p.id);
  assert.deepEqual(await opens(), ["my-app"]);
  assert.deepEqual(await s.post("open", { name: "my-app" }), { status: 409, error: `There is no folder at ${folder} any more.` });
  mkdirSync(folder);
  for (const body of [{}, { name: "other" }, { name: folder }, { name: ["my-app"] }, { folder }]) assert.deepEqual(await s.post("open", body), { status: 409, error: NONE }, JSON.stringify(body));
  assert.deepEqual(opener.calls(), []);
  assert.deepEqual(await s.post("open", { name: "my-app", folder: "/etc", path: "/etc" }), { status: 200 });
  opener.does({ fails: "no window server" });
  assert.deepEqual(await s.post("open", { name: "my-app" }), { status: 502, error: `Your folder did not open. It is at ${folder}.` });
  assert.deepEqual(await opens(), ["my-app"], "the next click tries again");
  assert.deepEqual(opener.calls().map((c) => [c.name, c.argv]), Array(2).fill(["open", ["-a", "Finder", folder]]));
  assert.deepEqual(asked(), [], "and SIA is asked for nothing");
});
