// Which programs this computer has, so the page can say what it lacks before anyone clicks.
import { accessSync, constants } from "node:fs";
import { delimiter, join } from "node:path";
import { isFile } from "./home.js";

export function hasProgram(name, env) {
  return String(env.PATH ?? "").split(delimiter).filter(Boolean).some((dir) => {
    const file = join(dir, name);
    try {
      accessSync(file, constants.X_OK);
      return isFile(file);
    } catch {
      return false;
    }
  });
}
