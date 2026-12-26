// The settings file, config.json in ~/.sia-console: optional, one for all homes, and checked in full at every start.
import { existsSync, readFileSync } from "node:fs";
import { isAbsolute, join } from "node:path";
import { REPO } from "../src/waiting.js";

const DEFAULTS = {
  siaHome: null,
  siaBin: null,
  goalRepo: null,
  orderRepos: null,
  liveJson: null,
  readDirs: [],
  exportArgs: [],
  port: null,
  model: null,
  proxy: null,
  exportSeconds: 5,
};
/** What is true of one home only. These count for the home that siaHome names, and for no other. */
const ABOUT_ITS_HOME = ["siaBin", "goalRepo", "orderRepos", "liveJson", "readDirs", "exportArgs"];

export const settingsFile = (dir) => join(dir, "config.json");
export const isPort = (v) => Number.isInteger(v) && v >= 0 && v <= 65535;

/** What the file in this folder says, or {} without one. Throws on anything it does not understand. */
export function readSettings(dir) {
  const file = settingsFile(dir);
  if (!existsSync(file)) return {};
  let said;
  try {
    said = JSON.parse(readFileSync(file, "utf8"));
  } catch (e) {
    throw new Error(`${file} is not valid JSON: ${e.message}`);
  }
  if (said === null || typeof said !== "object" || Array.isArray(said)) throw new Error(`${file} must be an object`);
  const c = { ...DEFAULTS, ...said };
  const unknown = Object.keys(said).filter((k) => !Object.hasOwn(DEFAULTS, k));
  const problems = [
    unknown.length > 0 && `unknown settings: ${unknown.join(", ")}`,
    c.port !== null && !isPort(c.port) && "port must be an integer from 0 to 65535",
    c.goalRepo !== null && !(typeof c.goalRepo === "string" && REPO.test(c.goalRepo)) && "goalRepo must be owner/name",
    c.orderRepos !== null && !(Array.isArray(c.orderRepos) && c.orderRepos.every((r) => typeof r === "string" && REPO.test(r))) && "orderRepos must be a list of owner/name",
    c.liveJson !== null && !(typeof c.liveJson === "string" && isAbsolute(c.liveJson)) && "liveJson must be an absolute path",
    c.model !== null && !(typeof c.model === "string" && /^[\w.[\]-]+$/.test(c.model)) && "model is malformed",
    c.proxy !== null && !(typeof c.proxy === "string" && /^https?:\/\/[\w.-]+:\d+\/?$/.test(c.proxy)) && "proxy must be http://host:port",
    !(Array.isArray(c.readDirs) && c.readDirs.every((d) => typeof d === "string" && isAbsolute(d))) && "readDirs must be a list of absolute paths",
    c.siaHome !== null && !(typeof c.siaHome === "string" && isAbsolute(c.siaHome)) && "siaHome must be an absolute path",
    c.siaBin !== null && !(typeof c.siaBin === "string" && isAbsolute(c.siaBin)) && "siaBin must be an absolute path",
    !(typeof c.exportSeconds === "number" && Number.isFinite(c.exportSeconds) && c.exportSeconds >= 0) && "exportSeconds must be a number, 0 or more (0 = no export)",
    !(Array.isArray(c.exportArgs) && c.exportArgs.every((a) => typeof a === "string" && !a.includes("\0"))) && "exportArgs must be a list of strings",
    Array.isArray(c.exportArgs) && c.exportArgs.includes("--watch") && "exportArgs must not have --watch (the interval is exportSeconds)",
  ].filter(Boolean);
  if (problems.length) throw new Error(`${file} has problems: ${problems.join("; ")}`);
  return said;
}

/** The settings with their defaults for one home: { settings, left }. `left` is what the file says about another home, by key. */
export function settingsFor(said, isItsHome) {
  const left = isItsHome ? [] : ABOUT_ITS_HOME.filter((k) => Object.hasOwn(said, k));
  return { settings: { ...DEFAULTS, ...Object.fromEntries(Object.entries(said).filter(([k]) => !left.includes(k))) }, left };
}
