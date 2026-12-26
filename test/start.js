// Starts the server as `npm start` does, through the command line's own options, on a temporary home. HOME, SIA_HOME and
// ~/.sia-console of this computer are out of reach, and so is the window in which a person chooses a folder.
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import { startOptions } from "../server/cli.js";
import { startServer } from "../server/main.js";
import { register } from "./request.js";

export const tempDir = (name = "sia-test-") => realpathSync(mkdtempSync(join(tmpdir(), name)));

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
 * `settings` is the settings file, about this home unless it says otherwise; null writes none, and the home is named with --home.
 * `config` is the home's own kernel/config.json, and `more` goes to startServer as it is. Returns the server with `home` and `state`, the folder of its chat and data.
 */
export async function start({ root = tempDir(), config = { parallel_attempts: 2 }, settings = null, argv = [], more = {} } = {}) {
  const home = join(root, "sia-home");
  if (!existsSync(join(home, "kernel/config.json"))) put(join(home, "kernel/config.json"), config);
  if (settings) put(join(root, "state/config.json"), { siaHome: home, ...settings });
  const options = startOptions(["--state", join(root, "state"), "--port", "0", ...(settings ? [] : ["--home", home]), ...argv], { env: {}, cwd: root, userHome: root });
  const path = process.env.PATH;
  process.env.PATH = `${CHOOSER}${delimiter}${path}`; // the server takes it at its start
  const server = await startServer({ ...options, platform: "darwin", ...more }).finally(() => (process.env.PATH = path));
  return { ...register(server), home, state: options.stateDir, root };
}
