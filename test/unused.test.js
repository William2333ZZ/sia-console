// `--until-unused <minutes>`: a server that no terminal shows ends by itself once no page asks it any more.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { ROOT } from "./python.js";
import { request } from "./request.js";
import { chooser, put, python, start, tempDir } from "./start.js";
import { FIND_APP } from "../src/parts.js";

const servers = [];
after(() => Promise.all(servers.map((s) => s.close())));

/** A server whose time the test lets pass: `awake(minutes)` counts as many seconds in which nobody came. Beside that the real ones count. */
async function boot(...argv) {
  const s = await start({ argv, settings: { exportSeconds: 0 } });
  servers.push(s);
  return { ...s, awake: (minutes) => Promise.race([s.tell({ ticks: minutes * 60 }), s.ended]) };
}

test("it ends when nobody asked for that long, and each request of the page starts the time again", async () => {
  const s = await boot("--until-unused", "30");
  await s.awake(29);
  assert.equal((await request(s.port, { path: "/api/export" })).status, 200);
  await s.awake(29);
  assert.equal((await request(s.port, { method: "POST", path: "/api/desk", headers: { Origin: `http://127.0.0.1:${s.port}`, "Content-Type": "application/json" }, body: {} })).status, 200);
  await s.awake(29);
  assert.equal((await request(s.port, { path: "/api/export" })).status, 200, "it is still there");
  await s.awake(30);
  await s.ended;
});

test("the page learns that its server ends, and what it reads while nobody sees it is enough", async () => {
  const read = async ({ port }, body = {}) => { const res = await request(port, { method: "POST", path: "/api/desk", headers: { Origin: `http://127.0.0.1:${port}`, "Content-Type": "application/json" }, body }); assert.equal(res.status, 200); return res.json().endsUnused; };
  const s = await boot("--until-unused", "30");
  assert.equal(await read(s), true);
  assert.equal(await read(await boot()), undefined);
  for (let hours = 0; hours < 3; hours += 1 / 60) {
    await s.awake(1);
    await read(s, { unseen: true });
  }
});

test("only a request with the right key counts: not the empty page, nor another program that asks", async () => {
  const s = await boot("--until-unused", "30");
  const locked = (await request(s.port, { path: "/api/export", headers: { "X-SIA-Key": null } })).json().error;
  assert.equal(locked, `This page opens only with its link. Click SIA among your apps, and it opens with a link that works. To find it, ${FIND_APP}.`, "nobody has a terminal with the link");
  await s.awake(29);
  for (const [path, headers, status] of [["/", {}, 200], ["/src/main.js", {}, 200], ["/api/export", { "X-SIA-Key": null }, 401], ["/api/export", { "X-SIA-Key": "x".repeat(43) }, 401]]) {
    assert.equal((await request(s.port, { path, headers })).status, status, path);
  }
  await s.awake(1);
  await s.ended;
});

test("without the option nothing counts and nothing ends", async () => {
  assert.deepEqual(await (await boot()).awake(1), { counts: false });
});

const soon = async (is) => { for (const end = Date.now() + 5000; !is(); await new Promise((ok) => setTimeout(ok, 10))) assert.ok(Date.now() < end, "it did not come to that"); };

/** The program itself, whose time is short and passes by the clock. `code` is how it ends. */
function program(errors, minutes = "0.03") {
  const root = tempDir();
  put(join(root, "sia-home/kernel/config.json"), {});
  const p = python([join(ROOT, "server/main.py"), "--home", join(root, "sia-home"), "--state", join(root, "state"), "--until-unused", minutes], { root, stdio: ["ignore", "pipe", errors] });
  after(() => p.kill());
  return { p, code: new Promise((ok) => p.once("exit", (...how) => ok(how))) };
}

test("the program ends as after Ctrl+C, and says why", { timeout: 60_000 }, async () => {
  const { p, code } = program("inherit");
  let out = "";
  for await (const d of p.stdout) out += d;
  assert.deepEqual(await code, [0, null]);
  assert.match(out, /^SIA console: http[^\n]+\n[\s\S]*\nNobody had the page open for 0\.03 minutes, so the console stopped\.\n$/);
});

test("it ends in the same way when nobody reads what it prints any more, and what it opened ends with it", { timeout: 60_000 }, async (t) => {
  const { p, code } = program("pipe", "0.1"); // on a busy computer the window needs a few seconds until it stands
  const link = await new Promise((ok) => createInterface({ input: p.stdout }).once("line", (line) => ok(line.replace("SIA console: ", ""))));
  for (const output of [p.stdout, p.stderr]) output.destroy();
  chooser.fresh();
  chooser.does({}); // the window stands open for 20 seconds
  const { port } = new URL(link), stands = () => chooser.calls().some(({ pid }) => { try { return process.kill(pid, 0); } catch { return false; } });
  let refused = false;
  http.request({ host: "127.0.0.1", port, method: "POST", path: "/api/connect/folder", headers: { Origin: `http://127.0.0.1:${port}`, "Content-Type": "application/json", "X-SIA-Key": link.split("#key=")[1] } }).on("error", (e) => (refused ||= e.code === "EPERM")).end("{}");
  await soon(() => refused || stands());
  if (refused) return t.skip("no connection is allowed here");
  assert.deepEqual(await code, [0, null]);
  await soon(() => !stands());
});
