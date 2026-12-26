// `--until-unused <minutes>`: a server that no terminal shows ends by itself once no page asks it any more.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { startOptions } from "../server/cli.js";
import { request } from "./request.js";
import { put, start, tempDir } from "./start.js";

const servers = [];
after(() => Promise.all(servers.map((s) => s.close())));

/** A server on a timer of the test's own. `awake(minutes)` lets it tick for so long, and `ended()` is whether the server wants to end by now. */
async function boot(...argv) {
  let timer = null;
  let ended = false;
  const s = await start({ argv, settings: { exportSeconds: 0 }, more: { every: (tick, ms) => void (timer = { tick, ms }) } });
  servers.push(s);
  s.unused.then(() => (ended = true));
  return {
    ...s,
    counts: () => timer !== null,
    awake: (minutes) => { for (let ms = 0; ms < minutes * 60_000; ms += timer.ms) timer.tick(); },
    ended: () => new Promise((ok) => setImmediate(() => ok(ended))),
  };
}

test("it ends when nobody asked for that long, and each request of the page starts the time again", async () => {
  const s = await boot("--until-unused", "30");
  s.awake(29);
  assert.equal((await request(s.port, { path: "/api/chat" })).status, 200);
  s.awake(29);
  assert.equal((await request(s.port, { method: "POST", path: "/api/desk", headers: { Origin: `http://127.0.0.1:${s.port}`, "Content-Type": "application/json" }, body: {} })).status, 200);
  s.awake(29);
  assert.equal(await s.ended(), false);
  s.awake(1);
  assert.equal(await s.ended(), true);
});

test("the page learns that its server ends, and what it asks while nobody sees it is enough", async () => {
  const s = await boot("--until-unused", "30");
  const ends = async ({ port }) => (await request(port, { method: "POST", path: "/api/desk", headers: { Origin: `http://127.0.0.1:${port}`, "Content-Type": "application/json" }, body: {} })).json().endsUnused;
  assert.equal(await ends(s), true);
  assert.equal(await ends(await boot()), undefined);
  for (let hours = 0; hours < 3; hours += 1 / 60) {
    s.awake(1);
    await request(s.port, { path: "/api/export" });
  }
  assert.equal(await s.ended(), false);
});

test("only a request with the right key counts: not the empty page, nor another program that asks", async () => {
  const s = await boot("--until-unused", "30");
  const locked = (await request(s.port, { path: "/api/chat", headers: { "X-SIA-Key": null } })).json().error;
  assert.equal(locked, "This page opens only with its link. Click SIA among your apps, and it opens with a link that works.", "nobody has a terminal with the link");
  s.awake(29);
  for (const [path, headers, status] of [["/", {}, 200], ["/src/main.js", {}, 200], ["/api/chat", { "X-SIA-Key": null }, 401], ["/api/chat", { "X-SIA-Key": "x".repeat(43) }, 401]]) {
    assert.equal((await request(s.port, { path, headers })).status, status, path);
  }
  s.awake(1);
  assert.equal(await s.ended(), true);
});

test("without the option nothing counts and nothing ends", async () => {
  assert.equal((await boot()).counts(), false);
});

test("a time that is none is refused", () => {
  const home = join(tempDir(), "sia-home");
  put(join(home, "kernel/config.json"), {});
  for (const minutes of ["", "x", "0", "-1", "Infinity"]) assert.throws(() => startOptions(["--home", home, `--until-unused=${minutes}`], { env: {}, cwd: home, userHome: home }), /--until-unused must be a number of minutes/, minutes);
});

test("the program ends as after Ctrl+C, and says why", { timeout: 60_000 }, async () => {
  const root = tempDir();
  put(join(root, "sia-home/kernel/config.json"), {});
  const p = spawn(process.execPath, [fileURLToPath(new URL("../server/main.js", import.meta.url)), "--home", join(root, "sia-home"), "--state", join(root, "state"), "--until-unused", "0.03"], { stdio: ["ignore", "pipe", "inherit"] });
  after(() => p.kill());
  let out = "";
  const code = new Promise((ok) => p.once("exit", (...how) => ok(how)));
  for await (const d of p.stdout) out += d;
  assert.deepEqual(await code, [0, null]);
  assert.match(out, /^SIA console: http[^\n]+\n[\s\S]*\nNobody had the page open for 0\.03 minutes, so the console stopped\.\n$/);
});
