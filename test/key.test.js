// An agent of SIA runs in a sandbox that keeps it from this computer's own addresses, but not from a proxy that forwards to them,
// and it may listen on a port itself. Neither may be enough to act for the person: the page answers only with the key of its link.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import net from "node:net";
import { spawn } from "node:child_process";
import { chmodSync, copyFileSync, existsSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { startOptions } from "../server/cli.js";
import { keyIn } from "../src/key.js";
import { request } from "./request.js";
import { put, start, tempDir } from "./start.js";

const BIN = tempDir("sia-fakes-");
for (const name of ["claude", "gh", "sia"]) {
  copyFileSync(new URL(`./fakes/${name}.cjs`, import.meta.url), join(BIN, name));
  chmodSync(join(BIN, name), 0o755);
}
process.env.PATH = `${BIN}:${process.env.PATH}`;
writeFileSync(join(BIN, "sia-script.json"), JSON.stringify({ items: [{ number: 14, kind: "approval", run: "a-0316", order: null, about: "spec", text: "Approve it?", triage: "" }] }));
writeFileSync(join(BIN, "claude-script.json"), JSON.stringify({ sessionId: "11111111-2222-4333-8444-555555555555", reply: "Yes.", delayMs: 0, exitCode: 0 }));
writeFileSync(join(BIN, "gh-script.json"), JSON.stringify({ goal: "# Goal", issues: [] }));

const closing = [];
after(() => Promise.all(closing.map((close) => close())));
async function boot({ root = tempDir(), argv = [] } = {}) {
  put(join(root, "live.json"), { secret: "the home's data" });
  const s = await start({ root, argv, settings: { siaBin: join(BIN, "sia"), liveJson: join(root, "live.json"), exportSeconds: 0 } });
  closing.push(s.close);
  return s;
}
const listening = (server, port, host) =>
  new Promise((ok, fail) => {
    closing.push(() => new Promise((done) => server.close(done)));
    server.on("error", fail).listen(port, host, () => ok(server.address().port));
  });
const keyOf = (s) => new URL(s.link).hash.slice("#key=".length);
const portOf = (s) => Number(new URL(s.link).port);

// Everything but the page itself, as the page asks for it
const DATA = [
  ["GET", "/data/live.json"],
  ["GET", "/api/chat"],
  ["GET", "/api/export"],
  ["POST", "/api/chat", { text: "hello" }],
  ["POST", "/api/proposals/p-00000000-0000-0000-0000-000000000000/file", {}],
  ["POST", "/api/proposals/p-00000000-0000-0000-0000-000000000000/discard", {}],
  ["POST", "/api/issues", {}],
  ["POST", "/api/desk", { visit: 0 }],
  ["POST", "/api/changes", { run: "a-0316" }],
  ["POST", "/api/waiting/accept", { n: 14 }],
  ["POST", "/api/waiting/answer", { n: 14, text: "yes" }],
  ["POST", "/api/waiting/reject", { n: 14, reason: "no" }],
  ["POST", "/api/waiting/stop", { confirm: true }],
  ["POST", "/api/waiting/start", { confirm: true }],
  ["POST", "/api/waiting/resume", { n: 316 }],
  ["POST", "/api/waiting/order", { repo: "sia", where: null, title: "Planted", body: "x" }],
  ["POST", "/api/order/approve", { order: "#4", digest: "x" }],
  ["POST", "/api/order/drop", { order: "#4", digest: "x" }],
  ["POST", "/api/order/hold", { order: "#4", digest: "x" }],
  ["POST", "/api/order/back", { order: "#4", digest: "x" }],
  ["POST", "/api/order/first", { order: "#4", digest: "x" }],
  ["POST", "/api/pause", { paused: true }],
  ["POST", "/api/connect/folder", {}],
  ["POST", "/api/connect/repositories", {}],
  ["POST", "/api/connect/look", { target: "/p/planted", check: "true" }],
  ["POST", "/api/connect/try", { name: "planted" }],
  ["POST", "/api/connect/remove", { name: "planted" }],
  ["POST", "/api/connect", { target: "/p/planted", check: "true", steps: [] }],
];

/** The proxy that many people run: it forwards whatever it is asked to, to this computer too. Returns a way to ask through it. */
async function proxy() {
  const server = http.createServer((req, res) => {
    const to = new URL(req.url);
    req.pipe(http.request({ host: to.hostname, port: to.port, path: to.pathname, method: req.method, headers: req.headers }, (r) => r.pipe(res.writeHead(r.statusCode, r.headers))));
  });
  const port = await listening(server, 0, "127.0.0.1");
  return (at, { method, path, headers, body }) =>
    new Promise((ok, fail) => {
      const req = http.request({ host: "127.0.0.1", port, method, path: `http://127.0.0.1:${at}${path}`, headers: { Host: `127.0.0.1:${at}`, ...headers } }, (res) => {
        let text = "";
        res.on("data", (d) => (text += d)).on("end", () => ok({ status: res.statusCode, text }));
      });
      req.on("error", fail).end(body && JSON.stringify(body));
    });
}

test("through a proxy that forwards to this computer, an agent gets the empty page and nothing else, whatever it sends for a key", async (t) => {
  const s = await boot();
  let ask;
  try {
    ask = await proxy();
    await ask(s.port, { method: "GET", path: "/" });
  } catch (e) {
    if (e.code === "EPERM") return t.skip("no connection is allowed here");
    throw e;
  }
  const page = await ask(s.port, { method: "GET", path: "/" });
  assert.equal(page.status, 200);
  const key = keyOf(s);
  assert.ok(!page.text.includes(key));
  const headers = { Origin: `http://127.0.0.1:${s.port}`, "Content-Type": "application/json" };
  const wrong = [{}, { "X-SIA-Key": "" }, { "X-SIA-Key": key.slice(1) }, { "X-SIA-Key": `${key}A` }, { "X-SIA-Key": `é${key.slice(1)}` }, { Cookie: `sia-key=${key}; X-SIA-Key=${key}` }];
  for (const [method, path, body] of DATA)
    for (const extra of wrong) {
      const r = await ask(s.port, { method, path, body, headers: { ...headers, ...extra } });
      assert.equal(r.status, 401, `${method} ${path} ${JSON.stringify(extra)}`);
      assert.match(JSON.parse(r.text).error, /^This page opens only with its link\. The link is in the terminal where the page was started\. You can also run the same command again/);
    }
  assert.equal((await ask(s.port, { method: "GET", path: `/data/live.json?key=${key}`, headers })).status, 401);
  const ran = (file) => (existsSync(join(BIN, file)) ? readFileSync(join(BIN, file), "utf8").trim().split("\n").map((l) => JSON.parse(l).argv.join(" ")) : []);
  assert.deepEqual([...ran("claude-calls.jsonl"), ...ran("gh-calls.jsonl"), ...ran("sia-calls.jsonl").filter((c) => !/^--home \S+ status --json$/.test(c))], [], "something ran, and it is not what the server asks by itself when it starts");
  assert.deepEqual((await request(s.port, { path: "/api/chat" })).json().messages, []);
});

test("with the key the same requests are answered, so it is the key that was missing", async () => {
  const s = await boot();
  const headers = { Origin: `http://127.0.0.1:${s.port}`, "Content-Type": "application/json" };
  for (const [method, path, body] of DATA) assert.notEqual((await request(s.port, { method, path, body, headers })).status, 401, path);
  assert.match((await request(s.port, { path: "/data/live.json" })).text, /the home's data/);
});

test("the key is in the link and nowhere else: in no answer and in no file", async () => {
  const s = await boot();
  const key = keyOf(s);
  assert.match(key, /^[0-9a-f]{12}-[\w-]{43}$/);
  for (const [method, path, body] of [["GET", "/"], ["GET", "/src/main.js"], ...DATA]) {
    const r = await request(s.port, { method, path, body, headers: { Origin: `http://127.0.0.1:${s.port}`, "Content-Type": "application/json" } });
    assert.ok(!r.text.includes(key) && !JSON.stringify(r.headers).includes(key), path);
  }
  for (const name of readdirSync(s.root, { recursive: true })) {
    const file = join(s.root, name);
    if (statSync(file).isFile()) assert.ok(!readFileSync(file, "utf8").includes(key), file);
  }
});

test("an agent that takes the address of a page that ended holds nothing: the next start has another address and another key", async (t) => {
  const root = tempDir();
  const first = await boot({ root });
  await first.close();
  await listening(net.createServer(), portOf(first), "0.0.0.0");
  const next = await boot({ root });
  assert.notEqual(portOf(next), portOf(first));
  assert.notEqual(keyOf(next), keyOf(first));

  // What the agent's page can send from there: its own Origin, and the key that a tab left open still knows
  const Origin = `http://127.0.0.1:${portOf(first)}`;
  const accept = (headers) => request(next.port, { method: "POST", path: "/api/waiting/accept", body: { n: 14 }, headers: { "Content-Type": "application/json", ...headers } });
  assert.equal((await accept({ Origin })).status, 403);
  assert.equal((await accept({ Origin: `http://127.0.0.1:${next.port}`, "X-SIA-Key": keyOf(first) })).status, 401);

  // Somebody who wants the same address each time does not get it while the agent is there
  await assert.rejects(boot({ root, argv: ["--port", String(portOf(first))] }), /Port \d+ is already in use\. Leave out --port, and the page gets a free one\.|EPERM/);
});

test("each start has an address nobody could name before, and a named port is kept", async () => {
  const ports = [];
  for (let i = 0; i < 4; i++) ports.push(portOf(await boot()));
  assert.equal(new Set(ports).size, 4);
  assert.ok(ports.every((p) => p >= 49152), String(ports));
  const step = (a, b) => Math.abs(a - b) < 20;
  assert.ok(!(step(ports[0], ports[1]) && step(ports[1], ports[2]) && step(ports[2], ports[3])), `one after the other: ${ports}`);

  const s = await boot();
  const port = portOf(s);
  await s.close();
  assert.equal(portOf(await boot({ argv: ["--port", String(port)] })), port);
});

test("of the ports that no agent can take, a home has the same one at each start, another while that is taken, and any address when all are", async () => {
  const root = tempDir();
  const free = await boot();
  const from = Math.min(portOf(free), 65533);
  await free.close();
  const again = async () => portOf(await boot({ root, argv: ["--ports", `${from}-${from + 2}`] }));
  const kept = (port) => port >= from && port <= from + 2;

  const its = await boot({ root, argv: ["--ports", `${from}-${from + 2}`] });
  assert.ok(kept(portOf(its)), `${portOf(its)} is not from ${from} to ${from + 2}`);
  await its.close();
  const back = await boot({ root, argv: ["--ports", `${from}-${from + 2}`] });
  assert.equal(portOf(back), portOf(its));
  assert.notEqual(keyOf(back), keyOf(its));

  const [second, third, other] = [await again(), await again(), await again()];
  assert.ok(kept(second) && kept(third), String([second, third]));
  assert.equal(new Set([portOf(back), second, third]).size, 3);
  assert.ok(!kept(other) && other >= 49152, String(other));
});

test("each home has its own place in a range, and a range that is none is refused", () => {
  const root = tempDir();
  const places = ["a", "b", "c", "d"].map((name) => {
    put(join(root, name, "kernel/config.json"), {});
    const { ports } = startOptions(["--home", join(root, name), "--state", join(root, "state"), "--ports", "1000-1999"], { env: {}, cwd: root, userHome: root });
    assert.deepEqual([ports.length, Math.min(...ports), Math.max(...ports), new Set(ports).size], [1000, 1000, 1999, 1000]);
    return ports[0];
  });
  assert.ok(new Set(places).size > 1, String(places));
  for (const no of ["", "5", "9-5", "0-9", "65000-70000", "a-b", "1-2-3"])
    assert.throws(() => startOptions(["--home", join(root, "a"), "--state", join(root, "state"), "--ports", no], { env: {}, cwd: root, userHome: root }), /--ports must be a range of ports such as 48630-48639/, no);
});

test("localhost can be another program's address, so it only leads to the one that cannot", async () => {
  const s = await boot();
  const r = await request(s.port, { headers: { Host: `localhost:${s.port}` } });
  assert.deepEqual([r.status, r.headers.location], [307, `http://127.0.0.1:${s.port}/`]);
  assert.equal((await request(s.port, { path: "/data/live.json", headers: { Host: `localhost:${s.port}` } })).status, 403);
});

test("the command prints the link on its first line, and what a fixed port costs", async () => {
  const root = tempDir();
  put(join(root, "sia-home/kernel/config.json"), {});
  const free = await boot({ root: tempDir() });
  const port = portOf(free);
  await free.close();
  for (const more of [[], ["--port", String(port)]]) {
    const p = spawn(process.execPath, [fileURLToPath(new URL("../server/main.js", import.meta.url)), "--home", join(root, "sia-home"), "--state", join(root, "state"), ...more], { stdio: ["ignore", "pipe", "inherit"] });
    let out = "";
    for await (const d of p.stdout) if ((out += d).includes("Ctrl+C") && (!more.length || out.includes("Without --port"))) p.kill("SIGINT");
    assert.match(out, /^SIA console: http:\/\/127\.0\.0\.1:\d+\/#key=[0-9a-f]{12}-[\w-]{43}\n/);
    assert.equal(/Port \d+ is the same at every start/.test(out), more.length > 0, out);
  }
});

test("the page takes the key out of the link, and one place in it asks the server", () => {
  assert.equal(keyIn("#key=ab_C-9"), "ab_C-9");
  for (const other of ["", "#", "#/runs/key=x", "#/", "#key=", "#key=a b", "#key=a&b", undefined]) assert.equal(keyIn(other), null, other);
  const code = (file) => readFileSync(new URL(`../src/${file}`, import.meta.url), "utf8");
  const sends = (file) => code(file).match(/\bfetch\(|XMLHttpRequest|sendBeacon|EventSource|WebSocket/g) ?? [];
  assert.deepEqual(readdirSync(new URL("../src/", import.meta.url)).filter((f) => f.endsWith(".js")).flatMap((f) => sends(f).map((x) => `${f}: ${x}`)), ["key.js: fetch("], "every request goes through ask(), which sends the key");
  assert.ok(!/cookie[^\n]*key/i.test(code("main.js")), "the key is never a cookie");
});
