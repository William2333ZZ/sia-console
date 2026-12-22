import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, realpathSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { isHome, readHome, shellWord } from "../server/home.js";
import { startOptions } from "../server/cli.js";

const temp = () => realpathSync(mkdtempSync(join(tmpdir(), "sia-any-home-")));
const put = (file, content) => {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, typeof content === "string" ? content : JSON.stringify(content));
  return file;
};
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

test("a home whose settings name no usable place offers none, instead of somebody else's repository", () => {
  for (const config of [{}, { github: { kind: "gh" } }, { github: { kind: "gh", repo: "--repo=x/y" } }, { github: { kind: "fake", repo: "a/b" } }, { github: "local" }, { github: { kind: "gh", repo: "a b/c" }, picking: { goal_repo: 5 } }]) {
    const h = readHome(homeWith(config));
    assert.deepEqual([h.places, h.goalRepo], [[], null], JSON.stringify(config));
  }
  const odd = readHome(homeWith({ github: { kind: "local" }, projects: { "--home": {}, "A b": {}, ok: {} } }));
  assert.deepEqual(odd.places.map((p) => p.id), ["ok", "sia"], "a project name that cannot be one is not offered");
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

test("a settings file goes on as before: it is what plain npm start uses, and its own home keeps its chat", () => {
  const user = temp();
  const base = join(user, ".sia-console");
  const dir = homeWith({}, join(user, "sia-home"));
  put(join(base, "config.json"), { siaHome: dir });
  assert.deepEqual(start([], { user }), { stateDir: base, port: undefined, home: null, sia: null });
  assert.deepEqual(start([], { user, env: { SIA_HOME: homeWith({}) } }).home, null, "SIA_HOME does not overrule a settings file");
  assert.deepEqual(start(["--home", dir], { user }), { stateDir: base, port: undefined, home: dir, sia: null });
  assert.match(start(["--home", homeWith({})], { user }).stateDir, /\/homes\//);
  put(join(user, "s/config.json"), {});
  assert.deepEqual(start(["--state", join(user, "s"), "--port", "8791"], { user }), { stateDir: join(user, "s"), port: 8791, home: null, sia: null });
});

test("without a home it says what to run", () => {
  const user = temp();
  assert.throws(() => start([], { user }), /npm start -- --home ~\/sia-home[\s\S]*bin\/sia start[\s\S]*bin\/sia demo/);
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
