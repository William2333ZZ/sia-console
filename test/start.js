// Starts the server as `npm start` does, through the command line's own options, on a temporary home. HOME, SIA_HOME and
// ~/.sia-console of this computer are out of reach, and so is the window in which a person chooses a folder.
import { spawn } from "node:child_process";
import { accessSync, chmodSync, constants, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import { createInterface } from "node:readline";
import { PYTHON, ROOT } from "./python.js";
import { register } from "./request.js";

const made = [];
process.on("exit", () => { for (const dir of made) try { rmSync(dir, { recursive: true, force: true }); } catch { /* a test closed a folder in it */ } });
/** A new folder, there for as long as this program runs. */
export function tempDir(name = "sia-test-") {
  made.push(realpathSync(mkdtempSync(join(tmpdir(), name))));
  return made.at(-1);
}

/** Writes a file with its folders; an object as JSON. Returns the path. */
export function put(file, content) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, typeof content === "string" ? content : JSON.stringify(content));
  return file;
}

const CHOOSER = tempDir("sia-chooser-");
export const CHOOSERS = ["osascript", "zenity", "kdialog"];
for (const name of CHOOSERS) {
  copyFileSync(new URL("./fakes/chooser.cjs", import.meta.url), join(CHOOSER, name));
  chmodSync(join(CHOOSER, name), 0o755);
}
/** The window in which a person chooses a folder: what they do there (test/fakes/chooser.cjs), and how often it was opened. */
export const chooser = {
  bin: CHOOSER,
  does: (script) => writeFileSync(join(CHOOSER, "chooser-script.json"), JSON.stringify(script)),
  calls: () => (existsSync(join(CHOOSER, "chooser-calls.jsonl")) ? readFileSync(join(CHOOSER, "chooser-calls.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l)) : []),
  fresh: () => ["chooser-script.json", "chooser-calls.jsonl"].forEach((f) => rmSync(join(CHOOSER, f), { force: true })),
};

/**
 * Runs this Python program with the stand-ins for that window first on its PATH, so that no test opens a real one. Its HOME is `root`.
 * Every test that starts the server does it by this.
 */
export function python(args, { root, stdio }) {
  const { SIA_HOME, INIT_CWD, ...env } = process.env, path = [CHOOSER, env.PATH].join(delimiter);
  for (const name of CHOOSERS) accessSync(join(path.split(delimiter)[0], name), constants.X_OK);
  return spawn(PYTHON, ["-B", ...args], { cwd: root, env: { ...env, PATH: path, HOME: root }, stdio });
}

/**
 * `settings` is the settings file, about this home unless it says otherwise; null writes none, and the home is named with --home.
 * `config` is the home's own kernel/config.json. `more` is what only a test may say: { waitMs, holdMs, platform, machine }, `machine` being what the
 * computer says of itself, such as { memory: [used, size, level], disk: [free, size] }, and nothing unless it is there. Returns
 * { port, link, home, state, root, close, tell }, `state` being the folder of its chat and data, and tell() one line for test/launch.py.
 * `from`: another folder with the page in it. `key`: what the server gets on its standard input first, for --keep-key.
 */
export async function start({ root = tempDir(), from = ROOT, key = null, config = { parallel_attempts: 2 }, settings = null, argv = [], more: { waitMs, holdMs, platform = "darwin", machine = {} } = {} } = {}) {
  const home = join(root, "sia-home");
  if (!existsSync(join(home, "kernel/config.json"))) put(join(home, "kernel/config.json"), config);
  if (settings) put(join(root, "state/config.json"), { siaHome: home, ...settings });
  const only = { beside: null, platform, machine, ...(waitMs && { seconds: waitMs / 1000 }), ...(holdMs && { hold: holdMs / 1000 }) };
  const p = python([join(from, "test/launch.py"), JSON.stringify(only), "--state", join(root, "state"), ...(settings ? [] : ["--home", home]), ...argv], { root, stdio: ["pipe", "pipe", "pipe"] });
  if (key !== null) p.stdin.write(`${key}\n`);
  const ended = new Promise((ok) => p.once("close", ok));
  const close = () => (p.kill("SIGTERM"), ended);
  let wrong = "", state = null, link = null;
  p.stderr.setEncoding("utf8").on("data", (d) => (wrong += d));
  const answers = []; // who waits for the next line
  await new Promise((ok, fail) => {
    ended.then(() => fail(new Error(wrong)));
    createInterface({ input: p.stdout }).on("line", (line) => {
      link ??= /^SIA console: (\S+)$/.exec(line)?.[1] ?? null;
      state ??= /^Its chat is kept in (.*)\. Ctrl\+C stops the console\.$/.exec(line)?.[1] ?? null;
      if (state) ok();
      if (line.startsWith("{")) answers.shift()(JSON.parse(line));
    });
  });
  const tell = (said) => new Promise((ok) => (answers.push(ok), p.stdin.write(`${JSON.stringify(said)}\n`)));
  return { ...register({ port: Number(new URL(link).port), link, tell }), home, state, root, close, ended, wrong: () => wrong };
}
