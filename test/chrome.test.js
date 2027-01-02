// The tool that gives the tests their browser. A Chrome that hangs must not become a test that hangs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { chmod, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { CHROME, end, silently } from "./chrome.js";
import { PYTHON } from "./python.js";
import { tempDir } from "./start.js";

test("a Chrome that hangs at its start is ended with its child, and the next one is taken", { skip: !CHROME && "there is no Chrome here" }, async () => {
  const program = join(tempDir("sia-chrome-hangs-"), "chrome");
  await writeFile(program, `#!/bin/sh\n[ -e "$0.child" ] && exec "${CHROME}" "$@"\nsleep 600 &\necho $! > "$0.child"\nwait\n`);
  await chmod(program, 0o755);
  process.env.CHROME = program;
  const { chrome } = await import("./chrome.js?one-that-hangs");
  const browser = await chrome(3000), page = await browser.page();
  assert.equal(await page.evaluate("1 + 1"), 2);
  await browser.close();
  const child = Number(await readFile(`${program}.child`, "utf8"));
  assert.throws(() => process.kill(child, 0), { code: "ESRCH" });
});

const isOver = (pid) => { try { return /[EXZ]/.test(execFileSync("ps", ["-o", "stat=", "-p", String(pid)], { encoding: "utf8" })); } catch { return true; } };

test("a Chrome that stops at work ends the wait for it with an error, and is ended all the same", { skip: !CHROME && "there is no Chrome here" }, async () => {
  const program = join(tempDir("sia-chrome-stops-"), "chrome");
  await writeFile(program, `#!/bin/sh\necho $$ > "$0.pid"\nexec "${CHROME}" "$@"\n`);
  await chmod(program, 0o755);
  process.env.CHROME = program;
  const { chrome } = await import("./chrome.js?one-that-stops");
  const browser = await chrome(20_000, 2000), page = await browser.page();
  assert.equal(await page.evaluate("1 + 1"), 2);
  const pid = Number(await readFile(`${program}.pid`, "utf8"));
  process.kill(pid, "SIGSTOP");
  await assert.rejects(page.evaluate("1 + 1"), /^Error: Chrome gave no answer to Runtime\.evaluate within 2 seconds\.$/);
  await browser.close();
  assert.ok(isOver(pid), "it is gone, or at its end and only the system has not let it go yet");
});

test("a Chrome that the system does not let go holds no test up, and one that ends by itself is not ended by force", async () => {
  const said = [], run = (pid) => ({ pid, kill: () => said.push("asked"), unref: () => said.push("left") }), forced = spawn("sleep", ["600"]), over = new Promise((ok) => forced.once("exit", ok));
  assert.equal(await end(run(forced.pid), new Promise(() => {}), 20, 20), false);
  assert.deepEqual(said.splice(0), ["asked", "left"]);
  await over; // it was ended by force all the same
  assert.equal(await end(run(process.pid), Promise.resolve(), 20, 20), true);
  assert.deepEqual(said, ["asked"]);
});

test("macOS does not hear of it when the tests' Chrome crashes, so it shows no window", { skip: process.platform !== "darwin" && "that window is one of macOS" }, () => {
  // A port of its own stands for the system's, which is not there when SIA runs the tests
  const task = "import ctypes, subprocess, sys\nlib = ctypes.CDLL(None)\ntask = ctypes.c_uint.in_dll(lib, 'mach_task_self_')\n";
  const hears = `${task}n = ctypes.c_uint(32)\nfour = [(ctypes.c_uint * 32)() for _ in range(4)]\nlib.task_get_exception_ports(task, 1 << 13, four[0], ctypes.byref(n), *four[1:])\nprint(any(four[1][:n.value]))`;
  const withPort = `${task}port = ctypes.c_uint()\nassert not lib.mach_port_allocate(task, 1, ctypes.byref(port))\nassert not lib.mach_port_insert_right(task, port, port, 20)\nassert not lib.task_set_exception_ports(task, 1 << 13, port, 1, 0)\nsubprocess.run(sys.argv[1:], check=True)`;
  const heard = (...before) => execFileSync(PYTHON, ["-I", "-S", "-c", withPort, ...before, "-I", "-S", "-c", hears], { encoding: "utf8" }).trim();
  assert.deepEqual([heard(PYTHON), heard(...silently(PYTHON))], ["True", "False"]);
});
