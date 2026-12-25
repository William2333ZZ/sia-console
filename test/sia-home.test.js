import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, symlinkSync } from "node:fs";
import { join } from "node:path";
import { isHome, readHome, shellWord } from "../server/home.js";
import { startOptions } from "../server/cli.js";
import { put, tempDir as temp } from "./start.js";

const homeWith = (config, dir = join(temp(), "sia-home")) => {
  put(join(dir, "kernel/config.json"), config);
  return dir;
};
const checkout = (dir) => {
  put(join(dir, "kernel/supervisor.py"), "");
  return put(join(dir, "bin/sia"), "#!/bin/sh\n");
};

test("a home from sia start: its Orders stay in the home, for each project and for SIA itself; no GitHub repository comes up", () => {
  const h = readHome(homeWith({ github: { kind: "local" }, projects: { "my-app": { repo: "local/my-app" }, blog: { repo: "local/blog" } } }));
  assert.equal(h.error, null);
  assert.equal(h.local, true);
  assert.deepEqual(h.places, [
    { id: "blog", name: "blog", where: null, labels: [] },
    { id: "my-app", name: "my-app", where: null, labels: [] },
    { id: "sia", name: "SIA itself", where: null, labels: [] },
  ]);
  assert.equal(h.goalRepo, null);
});

test("a home with its Orders on GitHub: each goes to the repository SIA reads it from, with the label that names the project", () => {
  const h = readHome(homeWith({ github: { kind: "gh", repo: "me/orders" }, picking: { goal_repo: "me/goal" }, projects: { own: { repo: "me/own", queue: "own" }, shared: { repo: "me/shared" } } }));
  assert.equal(h.local, false);
  assert.deepEqual(h.places, [
    { id: "own", name: "own", where: "me/own", labels: [] },
    { id: "shared", name: "shared", where: "me/orders", labels: ["project:shared"] },
    { id: "sia", name: "SIA itself", where: "me/orders", labels: [] },
  ]);
  assert.equal(h.goalRepo, "me/goal");
});

test("SIA's queues: one shared, and one for each project with its own, each with its issues, its approvals and the accounts that count", () => {
  const projects = { own: { repo: "Me/Own", queue: "own" }, shared: { repo: "me/shared" } };
  const queues = (github) => {
    const dir = homeWith({ github, projects });
    return readHome(dir).queues.map((q) => ({ ...q, file: q.file?.replace(`${dir}/kernel/state/`, "") ?? null, records: q.records.replace(`${dir}/kernel/`, "") }));
  };
  const registered = ["own", "shared"];
  // The Kernel writes the repository in lower case here, which counts on Linux
  const [ownRecords, records] = ["state/projects/own/queue/me/own", "state"];
  assert.deepEqual(queues({ kind: "gh", repo: "Acme/Orders", trusted_authors: ["Jane"] }), [
    { name: "own", projects: ["own"], registered, repo: "Me/Own", file: null, records: ownRecords, trusted: ["me", "jane"] },
    { name: "sia", projects: ["shared", "sia"], registered, repo: "Acme/Orders", file: null, records, trusted: ["acme", "jane"] },
  ]);
  assert.deepEqual(queues({ kind: "local" }), [
    { name: "own", projects: ["own"], registered, repo: null, file: "projects/own/local-queue.json", records: ownRecords, trusted: null },
    { name: "sia", projects: ["shared", "sia"], registered, repo: null, file: "local-queue.json", records, trusted: null },
  ]);
});

test("a home whose settings name no usable place offers none, instead of somebody else's repository", () => {
  for (const config of [{}, { github: { kind: "gh" } }, { github: { kind: "gh", repo: "--repo=x/y" } }, { github: { kind: "fake", repo: "a/b" } }, { github: "local" }, { github: { kind: "gh", repo: "a b/c" }, picking: { goal_repo: 5 } }]) {
    const h = readHome(homeWith(config));
    assert.deepEqual([h.places, h.goalRepo], [[], null], JSON.stringify(config));
  }
  const odd = readHome(homeWith({ github: { kind: "local" }, projects: { "--home": {}, "A b": {}, ok: {} } }));
  assert.deepEqual(odd.places.map((p) => p.id), ["ok", "sia"], "a project name that cannot be one is not offered");
  assert.deepEqual([odd.projects, readHome("/nowhere").projects], [["ok"], []]);
});

test("a folder that is no home, or a home whose settings cannot be read, says so", () => {
  const dir = temp();
  assert.equal(isHome(dir), false);
  assert.match(readHome(dir).error, /no kernel\/config\.json/);
  assert.match(readHome(homeWith("{oops")).error, /kernel\/config\.json is not valid JSON/);
  assert.match(readHome(homeWith([])).error, /kernel\/config\.json is not an object/);
  assert.deepEqual(readHome(dir).places, []);
});

test("one Run at a time is known from the home, because resuming one then takes as long as the Run", () => {
  assert.equal(readHome(homeWith({})).serial, true);
  assert.equal(readHome(homeWith({ parallel_attempts: 1 })).serial, true);
  assert.equal(readHome(homeWith({ parallel_attempts: 3 })).serial, false);
});

test("SIA's own program: what the home recorded, then the copy in its Kernel store, then the clone the start names, else none", () => {
  const root = temp();
  const beside = join(root, "sia");
  const dir = homeWith({});
  assert.equal(readHome(dir, { beside }).sia, null);
  put(join(beside, "bin/sia"), "");
  assert.equal(readHome(dir, { beside }).sia, null, "a folder called sia that is not SIA");
  const clone = checkout(beside);
  assert.equal(readHome(dir, { beside }).sia, clone);
  assert.equal(readHome(dir).sia, null, "nothing looks beside the console by itself: a test would find, and run, a real sia there");
  const stored = put(join(dir, "kernel/kernels/v2/bin/sia"), "");
  put(join(dir, "kernel/kernels/current.json"), { current: "v2", repo: join(root, "gone") });
  assert.equal(readHome(dir, { beside }).sia, stored);
  const recorded = checkout(join(root, "elsewhere"));
  put(join(dir, "kernel/kernels/current.json"), { current: "v2", repo: join(root, "elsewhere") });
  assert.equal(readHome(dir, { beside }).sia, recorded);
});

// ---------- the command line ----------

const start = (argv, { env = {}, user = temp(), cwd = user } = {}) => startOptions(argv, { env, cwd, userHome: user });

test("--home is all it takes: the state goes to a folder of that home's own, and the same home finds it again", () => {
  const user = temp();
  const dir = homeWith({}, join(user, "sia-home"));
  const a = start(["--home", dir], { user });
  assert.equal(a.home, dir);
  assert.match(a.stateDir, new RegExp(`^${user}/\\.sia-console/homes/sia-home-[0-9a-f]{8}$`));
  assert.deepEqual(start([`--home=${dir}/`], { user }), a);
  assert.deepEqual(start(["--home", "~/sia-home"], { user }), a, "a ~ the shell left alone");
  assert.deepEqual(start(["--home", "sia-home"], { user }), a, "a relative path");
  assert.deepEqual(start(["--home", "sia-home"], { user, cwd: "/", env: { INIT_CWD: user } }), a, "npm start runs in the console's folder: INIT_CWD is where it was typed");
  symlinkSync(dir, join(user, "link"));
  assert.deepEqual(start(["--home", join(user, "link")], { user }), a);
  assert.notEqual(start(["--home", homeWith({})], { user }).stateDir, a.stateDir);
  assert.deepEqual(start([], { user, env: { SIA_HOME: dir } }), a, "SIA_HOME names the home, as it does for sia");
});

const settingsOf = (user) => (content) => put(join(user, ".sia-console/config.json"), content);

test("the settings file names the home when nothing else does, and that home's chat is kept beside the file", () => {
  const user = temp();
  const base = join(user, ".sia-console");
  const dir = homeWith({}, join(user, "sia-home"));
  settingsOf(user)({ siaHome: dir, goalRepo: "me/goal", siaBin: "/x/sia" });
  const a = start([], { user });
  assert.deepEqual([a.home, a.stateDir, a.liveJson, a.goalRepo, a.sia, a.unused], [dir, base, join(base, "live.json"), "me/goal", "/x/sia", null]);
  assert.deepEqual(start(["--home", dir], { user }), a);
  assert.equal(start([], { user, env: { SIA_HOME: homeWith({}) } }).home, dir, "SIA_HOME does not overrule it");
  assert.equal(start(["--home", homeWith({})], { user }).stateDir.startsWith(join(base, "homes/")), true);
});

test("SIA_HOME is used when there is a settings file that names no home", () => {
  const user = temp();
  const dir = homeWith({}, join(user, "sia-home"));
  settingsOf(user)({ proxy: "http://127.0.0.1:7890" });
  const a = start([], { user, env: { SIA_HOME: dir } });
  assert.deepEqual([a.home, a.proxy], [dir, "http://127.0.0.1:7890"]);
  assert.match(a.stateDir, /\/homes\/sia-home-/);
});

test("the settings file counts with --home too: all of it for its own home, and for another home what is not about a home", () => {
  const user = temp();
  const other = homeWith({}, join(user, "other"));
  const mine = homeWith({}, join(user, "sia-home"));
  const GENERAL = { port: 8795, model: "opus", proxy: "http://127.0.0.1:7890", exportSeconds: 9 };
  const ITS_HOME = { siaBin: "/x/sia", goalRepo: "me/goal", orderRepos: ["me/orders"], liveJson: "/x/live.json", readDirs: ["/x"], exportArgs: ["--window", "30"] };
  settingsOf(user)({ siaHome: mine, ...GENERAL, ...ITS_HOME });
  const pick = (o, keys) => Object.fromEntries(Object.keys(keys).map((k) => [k, o[k]]));
  const own = start(["--home", mine], { user });
  assert.deepEqual([pick(own, GENERAL), own.sia, own.orderRepos, own.liveJson, own.unused], [GENERAL, "/x/sia", ["me/orders"], "/x/live.json", null]);
  const a = start(["--home", other], { user });
  assert.deepEqual(pick(a, GENERAL), GENERAL);
  assert.deepEqual([a.sia, a.goalRepo, a.orderRepos, a.readDirs, a.exportArgs, a.liveJson], [null, null, null, [], [], join(a.stateDir, "live.json")], "another home gets nothing that is about this one");
  assert.equal(a.unused, `${join(user, ".sia-console/config.json")} is about ${mine}, so its siaBin, goalRepo, orderRepos, liveJson, readDirs, exportArgs are not used here.`);
  assert.equal(start(["--home", other, "--port", "8796"], { user }).port, 8796);

  settingsOf(user)({ goalRepo: "me/goal", exportSeconds: 9 });
  assert.match(start(["--home", other], { user }).unused, /names no home, so its goalRepo is not used\. Add "siaHome": ".*other" to it, and it counts/);
});

test("a chat from before homes had folders of their own: the start says where it is and which key brings it back", () => {
  const user = temp();
  const base = join(user, ".sia-console");
  const dir = homeWith({}, join(user, "sia-home"));
  const chat = (...messages) => put(join(base, "chat.json"), { version: 1, sessionId: null, messages });
  chat();
  assert.equal(start(["--home", dir], { user }).unused, null, "an empty chat is no loss");
  put(join(base, "chat.json"), "{damaged");
  assert.equal(start(["--home", dir], { user }).unused, null);
  assert.equal(readFileSync(join(base, "chat.json"), "utf8"), "{damaged", "only looked at");
  chat({ id: "m-1", role: "owner", text: "hello" });
  assert.equal(start(["--home", dir], { user }).unused, `An earlier chat is in ${base}/chat.json; this home has its own. To bring it back, write {"siaHome": "${dir}"} to ${base}/config.json.`);
  settingsOf(user)({ port: 8795 });
  assert.equal(start([], { user, env: { SIA_HOME: dir } }).unused, `An earlier chat is in ${base}/chat.json; this home has its own. To bring it back, add "siaHome": "${dir}" to ${base}/config.json.`);
  settingsOf(user)({ port: 8795, goalRepo: "me/goal" });
  assert.match(start(["--home", dir], { user }).unused, /names no home, so its goalRepo is not used\. Add "siaHome": ".*sia-home" to it, and it counts for this home\. An earlier chat, in .*\/chat\.json, then comes back too\.$/);
  settingsOf(user)({ siaHome: homeWith({}) });
  assert.equal(start(["--home", dir], { user }).unused, null, "that chat is the other home's");
  settingsOf(user)({ siaHome: dir });
  assert.deepEqual([start(["--home", dir], { user }).unused, start([], { user }).stateDir], [null, base]);
});

test("a bad key in the settings file stops the start with --home as well, and names the file", () => {
  const user = temp();
  const dir = homeWith({}, join(user, "sia-home"));
  for (const [content, why] of [[{ proxi: "x" }, /unknown settings: proxi/], [{ proxy: "x" }, /proxy must be/], [{ goalRepo: "x" }, /goalRepo must be/], [{ siaHome: "relative/home" }, /siaHome must be an absolute path/], [{ siaBin: "sia" }, /siaBin must be an absolute path/], [{ siaBin: ["/bin/sh", "-c"] }, /siaBin must be/], [{ exportSeconds: -1 }, /exportSeconds must be/], [{ exportArgs: "--window 30" }, /exportArgs must be/], [{ exportArgs: ["--watch", "5"] }, /must not have --watch/], ["{oops", /not valid JSON/], ["[]", /must be an object/]]) {
    settingsOf(user)(content);
    assert.throws(() => start(["--home", dir], { user }), (e) => e.message.includes(join(user, ".sia-console/config.json")) && why.test(e.message), String(why));
  }
});

test("--state names another folder than ~/.sia-console for the settings, the chat and the data", () => {
  const user = temp();
  const dir = homeWith({}, join(user, "sia-home"));
  put(join(user, "s/config.json"), { siaHome: dir, port: 8791 });
  settingsOf(user)("{oops");
  const a = start(["--state", join(user, "s")], { user });
  assert.deepEqual([a.home, a.stateDir, a.port], [dir, join(user, "s"), 8791]);
});

test("without a home it says what to run, with a settings file as without one", () => {
  const user = temp();
  const says = /npm start -- --home ~\/sia-home[\s\S]*bin\/sia start[\s\S]*bin\/sia demo/;
  assert.throws(() => start([], { user }), says);
  settingsOf(user)({ exportSeconds: 9 });
  assert.throws(() => start([], { user }), says);
});

test("a home that is gone is refused, wherever its name came from", () => {
  const user = temp();
  settingsOf(user)({ siaHome: "/nowhere/sia-home" });
  assert.throws(() => start([], { user }), /\/nowhere\/sia-home is not a SIA home/);
  assert.throws(() => start([], { user: temp(), env: { SIA_HOME: "/nowhere/sia-home" } }), /\/nowhere\/sia-home is not a SIA home/);
});

test("a port that is none is refused", () => {
  const user = temp();
  const dir = homeWith({}, join(user, "sia-home"));
  for (const port of ["x", "-1", "70000", "1.5", ""]) assert.throws(() => start(["--home", dir, `--port=${port}`], { user }), /--port must be/, port);
});

test("a path is shown as a person has to type it", () => {
  assert.deepEqual(["/a/b-c", "/My Home/x", "it's"].map(shellWord), ["/a/b-c", "'/My Home/x'", "'it'\\''s'"]);
});

test("a folder that is not a home is refused, and the home in it is named", () => {
  const user = temp();
  assert.throws(() => start(["--home", user], { user }), /is not a SIA home: it has no kernel\/config\.json/);
  const dir = homeWith({}, join(user, "sia-home"));
  assert.throws(() => start(["--home", user], { user }), new RegExp(`npm start -- --home ${dir}`));
});

test("--sia names SIA's folder or its program; anything else, and an unknown option, is refused", () => {
  const user = temp();
  const dir = homeWith({}, join(user, "sia-home"));
  const bin = checkout(join(user, "code/sia"));
  assert.equal(start(["--home", dir, "--sia", "code/sia"], { user }).sia, bin);
  assert.equal(start(["--home", dir, "--sia", bin], { user }).sia, bin);
  assert.throws(() => start(["--home", dir, "--sia", user], { user }), /has no bin\/sia/);
  assert.throws(() => start(["--hom", dir], { user }), /--hom/);
  assert.throws(() => start(["--home"], { user }), /--home/);
  assert.throws(() => start([dir], { user }), /npm start -- --home/);
});
