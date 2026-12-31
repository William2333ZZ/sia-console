import { test, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { request } from "./request.js";
import { put, start, tempDir } from "./start.js";

const servers = [];
after(() => Promise.all(servers.map((s) => s.close())));

test("the server serves the page, and refuses other hosts, other origins and anything outside the page", async () => {
  const root = tempDir("sia-srv-"), old = put(join(root, "state/chat.json"), "{ from an older page"), s = await start({ root, settings: { liveJson: put(join(root, "live.json"), { version: { current: 228, today: 21 } }), exportSeconds: 0 } });
  servers.push(s);
  const post = (body, headers = {}) => request(s.port, { method: "POST", path: "/api/desk", body, headers: { Origin: `http://127.0.0.1:${s.port}`, "Content-Type": "application/json", ...headers } });
  const page = await request(s.port);
  assert.equal(page.status, 200);
  assert.match(page.text, /<title>SIA<\/title>/);
  assert.match(page.headers["content-security-policy"], /frame-ancestors 'none'/);
  assert.equal((await request(s.port, { path: "/src/styles/app.css" })).headers["content-type"], "text/css; charset=utf-8");
  assert.equal((await request(s.port, { path: "/src/main.js" })).status, 200);
  assert.equal((await request(s.port, { path: "/data/live.json?t=1" })).json().version.current, 228);
  for (const p of ["/server/main.py", "/src/../server/main.py", "/src/%2e%2e/server/main.py", "/package.json", "/.git/config", "/data/../README.md", "/test/fakes/gh.cjs"]) {
    assert.equal((await request(s.port, { path: p })).status, 404, p);
  }
  assert.equal((await request(s.port, { headers: { Host: "evil.com" } })).status, 403);
  assert.deepEqual([(await post({}, { Origin: "http://evil.com" })).status, (await post({}, { "Content-Type": "text/plain" })).status, (await post("{oops")).status, (await post({})).status], [403, 415, 400, 200]);
  assert.equal((await request(s.port, { method: "DELETE", path: "/api/desk", headers: { Origin: `http://127.0.0.1:${s.port}` } })).status, 405);
  assert.equal(readFileSync(old, "utf8"), "{ from an older page", "what an older page kept there is left alone");
});
