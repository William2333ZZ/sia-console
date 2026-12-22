// The command line: which SIA home the console shows, and where it keeps its own state for that home.
import { createHash } from "node:crypto";
import { existsSync, readFileSync, realpathSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { isFile, isHome, shellWord } from "./home.js";

const NAME_A_HOME = `name your SIA home, the folder that \`sia start\` made:

    npm start -- --home ~/sia-home

No home yet? In your clone of SIA, \`bin/sia start <your project's folder>\` makes one.
\`bin/sia demo\` makes a sample home and needs no account.`;

function real(path) {
  try {
    return realpathSync(path);
  } catch {
    return resolve(path);
  }
}

/** The home an existing settings file names; undefined without a settings file. A broken file is reported when it is read in full. */
function homeInSettings(dir) {
  const file = join(dir, "config.json");
  if (!existsSync(file)) return undefined;
  try {
    return JSON.parse(readFileSync(file, "utf8"))?.siaHome ?? null;
  } catch {
    return null;
  }
}

/**
 * { stateDir, port, home, sia } for startServer. `home` and `sia` are null when the settings file has the say.
 * A home named here (--home, or SIA_HOME as for `sia` itself) needs no settings file: its chat and data get a folder of
 * their own under ~/.sia-console/homes, unless the settings file is about this very home.
 */
export function startOptions(argv, { env, cwd, userHome }) {
  const { values, positionals } = parseArgs({ args: argv, options: { home: { type: "string" }, sia: { type: "string" }, state: { type: "string" }, port: { type: "string" } }, allowPositionals: true });
  if (positionals.length) throw new Error(`unexpected "${positionals[0]}". To name a home: npm start -- --home ${shellWord(positionals[0])}`);
  const at = (path) => real(resolve(env.INIT_CWD || cwd, path.replace(/^~(?=\/|$)/, userHome)));
  const base = values.state ? at(values.state) : join(userHome, ".sia-console");
  const settings = homeInSettings(base);
  const named = values.home ?? (settings === undefined ? env.SIA_HOME || null : null);
  if (named === null && settings === undefined) throw new Error(NAME_A_HOME);

  const home = named === null ? null : at(named);
  if (home !== null && !isHome(home)) {
    const inside = join(home, "sia-home");
    throw new Error(`${home} is not a SIA home: it has no kernel/config.json.${isHome(inside) ? ` The home is ${inside}:\n\n    npm start -- --home ${shellWord(inside)}` : ""}`);
  }
  let sia = null;
  if (values.sia !== undefined) {
    const path = at(values.sia);
    sia = [join(path, "bin/sia"), path].find(isFile);
    if (!sia) throw new Error(`${path} has no bin/sia: --sia is the folder you cloned SIA into`);
  }
  const ownFolder = home !== null && !values.state && !(settings && real(settings) === home);
  return {
    stateDir: ownFolder ? join(base, "homes", `${basename(home)}-${createHash("sha256").update(home).digest("hex").slice(0, 8)}`) : base,
    port: values.port === undefined ? undefined : Number(values.port),
    home,
    sia,
  };
}
