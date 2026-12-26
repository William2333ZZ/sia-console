// The command line and the settings file: which SIA home the console shows, how, and where it keeps its own state for that home.
import { createHash } from "node:crypto";
import { realpathSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { shellWord } from "../src/waiting.js";
import { isFile, isHome } from "./home.js";
import { isPort, readSettings, settingsFile, settingsFor } from "./settings.js";
import { hasMessages } from "./store.js";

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
 * What startServer needs: { home, sia, stateDir, port (null: none named), ports (tried first then, in this order), untilUnused (minutes, or null), liveJson, … },
 * the settings with the command line over them, and `unused`, a line on what in the settings file's folder does not count for this home, or null.
 * The home is --home, else the settings file's, else SIA_HOME as for `sia` itself. The home the settings file names has its chat
 * and data beside that file; any other gets a folder of its own under homes/.
 */
export function startOptions(argv, { env, cwd, userHome }) {
  const { values, positionals } = parseArgs({ args: argv, options: { home: { type: "string" }, sia: { type: "string" }, state: { type: "string" }, port: { type: "string" }, ports: { type: "string" }, "until-unused": { type: "string" } }, allowPositionals: true });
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
  const ports = values.ports === undefined ? [] : keptFor(home, values.ports);
  const untilUnused = values["until-unused"] === undefined ? null : Number(values["until-unused"]);
  if (untilUnused !== null && !(untilUnused > 0 && untilUnused < Infinity)) throw new Error("--until-unused must be a number of minutes, more than 0");

  const itsHome = said.siaHome ? real(said.siaHome) : null;
  const { settings: { siaHome, siaBin, ...settings }, left } = settingsFor(said, itsHome === home);
  const stateDir = itsHome === home ? base : join(base, "homes", `${basename(home)}-${createHash("sha256").update(home).digest("hex").slice(0, 8)}`);
  return {
    ...settings,
    home,
    sia: sia ?? siaBin,
    stateDir,
    port: port ?? settings.port,
    ports,
    untilUnused,
    liveJson: settings.liveJson ?? join(stateDir, "live.json"),
    unused: unusedLine({ base, home, itsHome, left }),
  };
}

/** The ports of a range such as "48630-48639", from this home's own place in it on. So a home has the same address at each start, while that is free. */
function keptFor(home, range) {
  const [first, last] = (/^(\d{1,5})-(\d{1,5})$/.exec(range) ?? []).slice(1).map(Number), n = last - first + 1;
  if (!(first > 0 && isPort(last) && n > 0)) throw new Error("--ports must be a range of ports such as 48630-48639");
  const own = createHash("sha256").update(home).digest().readUInt32BE() % n;
  return Array.from({ length: n }, (_, k) => first + ((own + k) % n));
}

/**
 * What lies beside the settings file and does not count for this home, or null. When the file names no home, a chat there is from
 * before homes had folders of their own; when it names another, the chat is that one's.
 */
function unusedLine({ base, home, itsHome, left }) {
  const file = settingsFile(base);
  const [are, they] = left.length === 1 ? ["is", "it counts"] : ["are", "they count"];
  const its = left.join(", ");
  if (itsHome) return left.length ? `${file} is about ${itsHome}, so its ${its} ${are} not used here.` : null;
  const chat = join(base, "chat.json");
  const key = `"siaHome": ${JSON.stringify(home)}`;
  const earlier = hasMessages(chat);
  if (left.length) return `${file} names no home, so its ${its} ${are} not used. Add ${key} to it, and ${they} for this home.${earlier ? ` An earlier chat, in ${chat}, then comes back too.` : ""}`;
  return earlier ? `An earlier chat is in ${chat}; this home has its own. To bring it back, ${isFile(file) ? `add ${key} to ${file}` : `write {${key}} to ${file}`}.` : null;
}
