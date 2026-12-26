import { test, after } from "node:test";
import assert from "node:assert/strict";
import { chmodSync, mkdirSync, readFileSync, existsSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";
import { request } from "./request.js";
import { put, start, tempDir } from "./start.js";
import { startExporter } from "../server/exporter.js";

const servers = [];
after(() => Promise.all(servers.map((s) => s.close())));

/** A minimal SIA home with one Run in the records. */
async function boot(settings = {}) {
  const root = tempDir("sia-exp-");
  put(join(root, "sia-home/kernel/records/events.jsonl"), JSON.stringify({ time: new Date(Date.now() - 60000).toISOString(), event: "attempt_started", attempt: "a-0001", request: "#5 做点事" }) + "\n");
  const live = join(root, "state/live.json");
  // Looked at before the server starts: its first round runs at once and may win against a check made after
  assert.equal(existsSync(live), false, "nothing writes live.json before the server does");
  const s = await start({ root, config: { agent: { slots: [{}] } }, settings: { exportSeconds: 0.05, ...settings } });
  servers.push(s);
  return { ...s, live };
}

const status = async (port) => (await request(port, { path: "/api/export" })).json();
async function waitFor(check, what) {
  for (let i = 0; i < 400; i++) {
    if (await check()) return;
    await new Promise((r) => setTimeout(r, 25));
  }
  assert.fail(`timed out waiting for ${what}`);
}

test("the server exports by itself, keeps the last good data when a round fails, and stops on close", async () => {
  const s = await boot({ exportArgs: ["--window", "30"] });
  await waitFor(async () => (await status(s.port)).lastOkAt !== null, "the first export");
  const page = await request(s.port, { path: "/data/live.json" });
  assert.equal(page.status, 200);
  const data = page.json();
  assert.ok(Date.now() - Date.parse(data.generated_at) < 30000, "the data is from just now");
  assert.equal(data.window.minutes, 30, "exportArgs reach the exporter");
  assert.equal(data.run_stats.total, 1, "it is the exporter's own output for this home");
  assert.deepEqual(data.desk.alone, [], "with what the person's own page needs");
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

test("a click that starts or stops SIA is answered once a round that began after it is over", async () => {
  const bin = tempDir("sia-bin-"), sia = put(join(bin, "sia"), "#!/bin/sh\necho done\n");
  chmodSync(sia, 0o755);
  const s = await boot({ exportSeconds: 3600, siaBin: sia });
  for (const action of ["stop", "start"]) {
    const at = Date.now();
    const r = await request(s.port, { method: "POST", path: `/api/waiting/${action}`, body: { confirm: true }, headers: { Origin: `http://127.0.0.1:${s.port}`, "Content-Type": "application/json" } });
    assert.equal(r.status, 200, r.text);
    assert.ok(statSync(s.live).mtimeMs >= at, action);
  }
});

test("a round that began before the click does not answer it, and clicks at the same moment share the next one", async () => {
  const root = tempDir("sia-anew-"), out = join(root, "live.json"), log = join(root, "rounds");
  // Stands in for the exporter: it notes its start, and ends when the test lets that round end, or after ten seconds
  const python = put(join(root, "python"), `#!/bin/sh\necho x >> "${log}"\nn=$(grep -c x "${log}")\ni=0; while [ ! -e "${root}/end$n" ] && [ $i -lt 500 ]; do sleep 0.02; i=$((i+1)); done\n`);
  chmodSync(python, 0o755);
  const rounds = () => (existsSync(log) ? readFileSync(log, "utf8").split("\n").length - 1 : 0), ended = [];
  const e = startExporter({ home: root, out, everyMs: 3600_000, python, log: () => {} });
  try {
    await waitFor(() => rounds() === 1, "the first round");
    const both = ["one", "two"].map((name) => e.anew().then(() => ended.push(name)));
    put(join(root, "end1"), "");
    await waitFor(() => rounds() === 2, "the round after the clicks");
    assert.deepEqual(ended, []);
    put(join(root, "end2"), "");
    await Promise.all(both);
    assert.equal(rounds(), 2);
  } finally {
    await e.stop();
  }
});

test("exportSeconds 0 turns the export off", async () => {
  const s = await boot({ exportSeconds: 0 });
  await new Promise((r) => setTimeout(r, 300));
  assert.deepEqual(await status(s.port), { enabled: false });
  assert.equal(existsSync(s.live), false);
});
