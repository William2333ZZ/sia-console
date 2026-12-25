// Starts the server as `npm start` does, through the command line's own options, on a temporary home. HOME, SIA_HOME and
// ~/.sia-console of this computer are out of reach.
import { existsSync, mkdirSync, mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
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

/**
 * `settings` is the settings file, about this home unless it says otherwise; null writes none, and the home is named with --home.
 * `config` is the home's own kernel/config.json, and `more` goes to startServer as it is. Returns the server with `home` and `state`, the folder of its chat and data.
 */
export async function start({ root = tempDir(), config = { parallel_attempts: 2 }, settings = null, argv = [], more = {} } = {}) {
  const home = join(root, "sia-home");
  if (!existsSync(join(home, "kernel/config.json"))) put(join(home, "kernel/config.json"), config);
  if (settings) put(join(root, "state/config.json"), { siaHome: home, ...settings });
  const options = startOptions(["--state", join(root, "state"), "--port", "0", ...(settings ? [] : ["--home", home]), ...argv], { env: {}, cwd: root, userHome: root });
  return { ...register(await startServer({ ...options, ...more })), home, state: options.stateDir, root };
}
