import { test, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { startServer } from "../server/main.js";
import { request, register } from "./request.js";

const servers = [];
after(() => Promise.all(servers.map((s) => s.close())));

/** A minimal SIA home (one Run in the records) and a state directory whose settings point the server at it. */
async function boot(config = {}) {
  const root = mkdtempSync(join(tmpdir(), "sia-exp-"));
  const home = join(root, "home");
  const state = join(root, "state");
  mkdirSync(join(home, "kernel/records"), { recursive: true });
  mkdirSync(state);
  writeFileSync(join(home, "kernel/records/events.jsonl"), JSON.stringify({ time: new Date(Date.now() - 60000).toISOString(), event: "attempt_started", attempt: "a-0001", request: "#5 做点事" }) + "\n");
  writeFileSync(join(home, "kernel/config.json"), JSON.stringify({ agent: { slots: [{}] } }));
  const live = join(root, "live.json");
  writeFileSync(join(state, "config.json"), JSON.stringify({ goalRepo: "o/goal", orderRepos: ["o/sia"], liveJson: live, siaHome: home, exportSeconds: 0.05, ...config }));
  // Looked at before the server starts: its first round runs at once and may win against a check made after
  assert.equal(existsSync(live), false, "nothing writes live.json before the server does");
  const s = register(await startServer({ stateDir: state, port: 0 }));
  servers.push(s);
  return { ...s, home, live };
}

const status = async (port) => (await request(port, { path: "/api/export" })).json();
async function waitFor(check, what) {
  for (let i = 0; i < 400; i++) {
    if (await check()) return;
    await new Promise((r) => setTimeout(r, 25));
  }
  assert.fail(`timed out waiting for ${what}`);
}

test("with siaHome set the server exports by itself, keeps the last good data when a round fails, and stops on close", async () => {
  const s = await boot({ exportArgs: ["--window", "30"] });
  await waitFor(async () => (await status(s.port)).lastOkAt !== null, "the first export");
  const page = await request(s.port, { path: "/data/live.json" });
  assert.equal(page.status, 200);
  const data = page.json();
  assert.ok(Date.now() - Date.parse(data.generated_at) < 30000, "the data is from just now");
  assert.equal(data.window.minutes, 30, "exportArgs reach the exporter");
  assert.equal(data.run_stats.total, 1, "it is the exporter's own output for this home");
  assert.deepEqual(await status(s.port).then((v) => [v.enabled, v.error]), [true, null]);

  // Refreshed on the interval, with no other command.
  const first = statSync(s.live).mtimeMs;
  await waitFor(() => statSync(s.live).mtimeMs > first, "a second export");

  // Make every round fail: the exporter cannot create its temp file.
  mkdirSync(`${s.live}.tmp`);
  await waitFor(async () => (await status(s.port)).error !== null, "a failed export to be recorded");
  const failed = await status(s.port);
  assert.equal(typeof failed.error, "string");
  assert.ok(failed.error.length > 0 && failed.failedAt !== null);
  const still = await request(s.port, { path: "/data/live.json" });
  assert.equal(still.status, 200, "the server is still up");
  assert.equal(still.json().run_stats.total, 1, "and still serves the last good data, whole");

  // The cause goes away: the next round succeeds and the error is cleared.
  rmSync(`${s.live}.tmp`, { recursive: true });
  await waitFor(async () => (await status(s.port)).error === null, "the export to recover");

  await s.close();
  const stopped = statSync(s.live).mtimeMs;
  await new Promise((r) => setTimeout(r, 300));
  assert.equal(statSync(s.live).mtimeMs, stopped, "no export runs after close");
  assert.equal(existsSync(`${s.live}.tmp`), false, "no half-written file is left behind");
  JSON.parse(readFileSync(s.live, "utf8"));
});

test("without siaHome nothing is exported", async () => {
  const s = await boot({ siaHome: null });
  writeFileSync(s.live, "{}");
  await new Promise((r) => setTimeout(r, 300));
  assert.deepEqual(await status(s.port), { enabled: false });
  assert.equal(readFileSync(s.live, "utf8"), "{}");
});

test("exportSeconds 0 turns the export off even with siaHome set", async () => {
  const s = await boot({ exportSeconds: 0 });
  await new Promise((r) => setTimeout(r, 300));
  assert.deepEqual(await status(s.port), { enabled: false });
  assert.equal(existsSync(s.live), false);
});

test("the settings file: exportSeconds and exportArgs are checked", async () => {
  await assert.rejects(boot({ exportSeconds: -1 }), /exportSeconds/);
  await assert.rejects(boot({ exportArgs: "--window 30" }), /exportArgs/);
  await assert.rejects(boot({ exportArgs: ["--watch", "5"] }), /--watch/);
});
