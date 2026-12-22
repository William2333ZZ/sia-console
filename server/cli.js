// The command line and the settings file: which SIA home the console shows, how, and where it keeps its own state for that home.
import { createHash } from "node:crypto";
import { realpathSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { isFile, isHome, shellWord } from "./home.js";
import { isPort, readSettings, settingsFile, settingsFor } from "./settings.js";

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

/**
 * What startServer needs: { home, sia, stateDir, port, liveJson, … }, the settings with the command line over them, and `unused`,
 * a line on what in the settings file does not count for this home, or null.
 * The home is --home, else the settings file's, else SIA_HOME as for `sia` itself. The home the settings file names has its chat
 * and data beside that file; any other gets a folder of its own under homes/.
 */
export function startOptions(argv, { env, cwd, userHome }) {
  const { values, positionals } = parseArgs({ args: argv, options: { home: { type: "string" }, sia: { type: "string" }, state: { type: "string" }, port: { type: "string" } }, allowPositionals: true });
  if (positionals.length) throw new Error(`unexpected "${positionals[0]}". To name a home: npm start -- --home ${shellWord(positionals[0])}`);
  const at = (path) => real(resolve(env.INIT_CWD || cwd, path.replace(/^~(?=\/|$)/, userHome)));
  const base = values.state ? at(values.state) : join(userHome, ".sia-console");
  const said = readSettings(base);
  const named = values.home ?? said.siaHome ?? (env.SIA_HOME || null);
  if (named === null) throw new Error(NAME_A_HOME);

  const home = at(named);
  if (!isHome(home)) {
    const inside = join(home, "sia-home");
    throw new Error(`${home} is not a SIA home: it has no kernel/config.json.${isHome(inside) ? ` The home is ${inside}:\n\n    npm start -- --home ${shellWord(inside)}` : ""}`);
  }
  let sia = null;
  if (values.sia !== undefined) {
    const path = at(values.sia);
    sia = [join(path, "bin/sia"), path].find(isFile);
    if (!sia) throw new Error(`${path} has no bin/sia: --sia is the folder you cloned SIA into`);
  }
  const port = values.port === undefined ? null : values.port === "" ? NaN : Number(values.port);
  if (port !== null && !isPort(port)) throw new Error("--port must be a whole number from 0 to 65535");

  const itsHome = said.siaHome ? real(said.siaHome) : null;
  const { settings: { siaHome, siaBin, ...settings }, left } = settingsFor(said, itsHome === home);
  const stateDir = itsHome === home ? base : join(base, "homes", `${basename(home)}-${createHash("sha256").update(home).digest("hex").slice(0, 8)}`);
  const [are, they] = left.length === 1 ? ["is", "it counts"] : ["are", "they count"];
  const why = itsHome ? `is about ${itsHome}, so its ${left.join(", ")} ${are} not used here.` : `names no home, so its ${left.join(", ")} ${are} not used. Add "siaHome": ${JSON.stringify(home)} to it, and ${they} for this home.`;
  return {
    ...settings,
    home,
    sia: sia ?? siaBin,
    stateDir,
    port: port ?? settings.port,
    liveJson: settings.liveJson ?? join(stateDir, "live.json"),
    unused: left.length ? `${settingsFile(base)} ${why}` : null,
  };
}
