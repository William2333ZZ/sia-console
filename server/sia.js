// The only place the server runs the `sia` command line, with an argument list (no shell).
// Which arguments are allowed is decided in src/waiting.js (siaCommand) and, for an Order kept in the home, in addOrder.
import { execFile } from "node:child_process";
import { rmSync, writeFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { join } from "node:path";

const TIMEOUT_MS = 60000;
const SAID_MAX = 4000;
const cut = (text) => (text.length > SAID_MAX ? `${text.slice(0, SAID_MAX)}…` : text);
const lastLine = (text) => String(text ?? "").trim().split("\n").filter((l) => l.trim()).at(-1)?.trim() ?? "";

/**
 * Runs `<bin> --home <home> ...args`. Resolves with what it printed. Rejects with why it failed: SIA prints a refusal as it prints
 * an answer, and all of it counts; of an error output, which is a usage text or a trace of the program, the last line does.
 */
export function runSia({ bin, home, args, env }) {
  return new Promise((resolve, reject) => {
    execFile(bin, ["--home", home, ...args], { env, timeout: TIMEOUT_MS, maxBuffer: 8 * 1024 * 1024 }, (err, stdout, stderr) => {
      if (!err) return resolve(stdout);
      const why = err.code === "ENOENT" ? `cannot run ${bin} (no such program)` : err.killed ? `sia ${args[0]} did not finish in ${TIMEOUT_MS / 1000} seconds` : [stdout.trim(), lastLine(stderr)].filter(Boolean).join("\n") || err.message;
      reject(new Error(cut(why)));
    });
  });
}

/** Files an Order in a home that keeps its own. `sia` reads the text from a file: a private one in `dir`, gone afterwards. */
export async function addOrder({ bin, home, dir, place, title, body, env }) {
  const file = join(dir, `order-${randomUUID()}.md`);
  writeFileSync(file, body, { mode: 0o600 });
  try {
    const project = place.id === "sia" ? [] : [`--project=${place.id}`];
    return await runSia({ bin, home, args: ["order", "add", ...project, `--title=${title}`, `--body-file=${file}`], env });
  } finally {
    rmSync(file, { force: true });
  }
}

/** What the owner is shown of a command that succeeded: all it said. What an answer led to comes after the word on the answer. */
export const saidOf = (stdout) => cut(stdout.trim()) || "(the command printed nothing)";
