// The Python that the tests run the server with: PYTHON when it is set, such as an older one to try, and else python3.
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

export const ROOT = fileURLToPath(new URL("..", import.meta.url));
/** By its whole path, so that a test may give the server a PATH of its own. */
export const PYTHON = execFileSync(process.env.PYTHON ?? "python3", ["-c", "import sys; print(sys.executable)"], { encoding: "utf8" }).trim();

/** What this Python code prints as JSON for `given`, which it finds as `given`. It runs in the repository, so it can import what the server has. */
export const inPython = (code, given) =>
  JSON.parse(execFileSync(PYTHON, ["-B", "-c", `import json, sys\ngiven = json.load(sys.stdin)\n${code}`], { cwd: ROOT, input: JSON.stringify(given), encoding: "utf8", maxBuffer: 64 * 1024 * 1024 }));
