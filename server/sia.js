// The only place the server runs the `sia` command line, with an argument list (no shell).
// Which arguments are allowed is decided in src/waiting.js (siaCommand, onboard) and, for an Order kept in the home, in addOrder.
import { execFile } from "node:child_process";
import { readFileSync, realpathSync, rmSync, statSync, writeFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { join } from "node:path";

const WAIT_MS = 60000;
const PRINTED_MAX = 64 * 1024 * 1024; // a request that changes a very long Order takes several MiB alone, and one must not hide the others
const SAID_MAX = 4000;
/** What `sia` ends with when it does not know a command or an option, and when it does not have what was named. */
export const UNKNOWN = 2;
const cut = (text) => (text.length > SAID_MAX ? `${text.slice(0, SAID_MAX)}…` : text);
const lastLine = (text) => String(text ?? "").trim().split("\n").filter((l) => l.trim()).at(-1)?.trim() ?? "";

/**
 * Runs `<bin> --home <home> ...args`. Resolves with what it printed. Rejects with why it failed: SIA prints a refusal as it prints
 * an answer, and all of it counts; of an error output, which is a usage text or a trace of the program, the last line does. An error with
 * `late` says that SIA was stopped after `waitMs`: what it did until then is not known. `code` is the one that SIA ended with, and `printed` all
 * that it printed. SIA_HOME names the home too: else SIA ends each answer with how to write its commands for this home, which the page does by itself.
 */
export function runSia({ bin, home, args, env, waitMs = WAIT_MS }) {
  return new Promise((resolve, reject) => {
    execFile(bin, ["--home", home, ...args], { env: { ...env, SIA_HOME: home }, timeout: waitMs, maxBuffer: PRINTED_MAX }, (err, stdout, stderr) => {
      if (!err) return resolve(stdout);
      const why = err.code === "ENOENT" ? `cannot run ${bin} (no such program)` : err.killed ? `sia ${args[0]} did not finish in ${waitMs / 1000} seconds` : [stdout.trim(), lastLine(stderr)].filter(Boolean).join("\n") || err.message;
      reject(Object.assign(new Error(cut(why)), { late: err.killed === true, code: err.code, printed: stdout }));
    });
  });
}

const orElse = (read) => {
  try {
    return read();
  } catch {
    return null;
  }
};

/** Stands for the Kernel that answers for this home, so that it is asked only once what it knows. bin/sia hands each command to the one that this file names; without the file it is the code beside it. */
export const kernelOf = ({ bin, home }) => JSON.stringify([bin, orElse(() => readFileSync(join(home, "kernel/kernels/current.json"), "utf8")), orElse(() => statSync(join(realpathSync(bin), "../../kernel/cli.py")).mtimeMs)]);

/** Files an Order in a home that keeps its own. `sia` reads the text from a file: a private one in `dir`, gone afterwards. */
export async function addOrder({ dir, place, title, body, ...sia }) {
  const file = join(dir, `order-${randomUUID()}.md`);
  writeFileSync(file, body, { mode: 0o600 });
  try {
    const project = place.id === "sia" ? [] : [`--project=${place.id}`];
    return await runSia({ ...sia, args: ["order", "add", ...project, `--title=${title}`, `--body-file=${file}`] });
  } finally {
    rmSync(file, { force: true });
  }
}

/** What the owner is shown of a command that succeeded: all it said. What an answer led to comes after the word on the answer. */
export const saidOf = (stdout) => cut(stdout.trim()) || "(the command printed nothing)";
