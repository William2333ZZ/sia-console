// The Python that the tests run the server with: PYTHON when it is set, such as an older one to try, and else python3.
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = fileURLToPath(new URL("..", import.meta.url));
/** By its whole path, so that a test may give the server a PATH of its own. */
export const PYTHON = execFileSync(process.env.PYTHON ?? "python3", ["-c", "import sys; print(sys.executable)"], { encoding: "utf8" }).trim();

/**
 * What this Python code prints as JSON for `given`, which it finds as `given`. It runs in the repository, so it can import what the server has.
 * `given` goes there in a file: with 1.8 MB through a pipe, Node and Python once waited for each other until somebody ended them.
 */
export function inPython(code, given) {
  const dir = mkdtempSync(join(tmpdir(), "sia-given-")), file = join(dir, "given.json");
  try {
    writeFileSync(file, JSON.stringify(given));
    return JSON.parse(execFileSync(PYTHON, ["-B", "-c", `import json, sys\nwith open(sys.argv[1], encoding="utf-8") as f: given = json.load(f)\n${code}`, file],
      { cwd: ROOT, stdio: ["ignore", "pipe", "pipe"], encoding: "utf8", maxBuffer: 64 * 1024 * 1024 }));
  } finally { rmSync(dir, { recursive: true, force: true }); }
}
