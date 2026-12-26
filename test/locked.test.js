// While the server does not know the page, the page is locked: what it shows then, what opens it again, and that no tab locks
// another one, or another page on the same host. A tab here is the page's own code; the browser around it is made up.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { spawn } from "node:child_process";
import { chmodSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { door, keyIn } from "../src/key.js";
import { request } from "./request.js";
import { put, start, tempDir } from "./start.js";

const closing = [];
after(() => Promise.all(closing.map((close) => close())));

const storageOf = (kept) => ({ getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => void kept.set(k, String(v)) });
const REFUSED = { getItem() { throw new Error("denied"); }, setItem() { throw new Error("denied"); } };
const LIVE = "./data/live.json";

/** A tab: `status(url)` is what the server says to it now, `locked` what it shows a person then, `locks` how often it was locked. */
function tab(storage, fetch, hash = "") {
  const onLock = (x) => {
    it.locked = x;
    it.locks += x ? 1 : 0;
  };
  let pauses = 0;
  const pause = () => {
    if (++pauses > 2000) throw new Error("The tab asks without end"); // a fault then fails the test and does not hang it
    return new Promise((ok) => setTimeout(ok, 5));
  };
  const it = { locked: null, locks: 0, others: [], ...door({ fetch, storage: typeof storage === "function" ? storage : () => storage, pause, onLock, onOther: (key) => it.others.push(key) }) };
  it.status = async (url = LIVE, options = {}) => (await it.ask(url, { ...options, waits: false })).status;
  it.take(hash);
  return it;
}

test("a request outlives its page only when it is asked to", async () => {
  const kept = [];
  const it = tab(storageOf(new Map()), async (url, { keepalive }) => (kept.push(keepalive), new Response("{}")));
  await it.ask(LIVE);
  await it.ask("/api/pause", { body: {}, keepalive: true });
  assert.deepEqual(kept, [false, true]);
});

// ---------- the console's own server: the key comes with the link ----------

async function boot(options = {}) {
  const root = options.root ?? tempDir();
  put(join(root, "live.json"), { secret: 1 });
  const s = await start({ root, settings: { liveJson: join(root, "live.json"), exportSeconds: 0 }, ...options });
  closing.push(s.close);
  const hash = new URL(s.link).hash;
  /** As the page's own fetch: with the headers that the page gives, and the Origin that the browser adds. */
  const fetch = async (url, { method = "GET", headers, body }) => {
    const r = await request(s.port, { method, path: url.slice(1), body, headers: { "X-SIA-Key": null, Origin: `http://127.0.0.1:${s.port}`, ...headers } });
    return new Response(r.text, { status: r.status });
  };
  return { ...s, root, hash, fetch };
}

test("the link opens the tab, and after that every tab of the address, also without a key in it", async () => {
  const s = await boot();
  const kept = new Map();
  const first = tab(storageOf(kept), s.fetch);
  assert.equal(await first.status(), 401);
  assert.match(first.locked.why, /^This page opens only with its link\./);
  assert.equal(first.locked.login, false);
  assert.equal(first.take("#/runs"), false);
  assert.equal(first.take(s.hash), true);
  assert.equal(await first.status(), 200);
  assert.equal(first.locked, null);
  assert.equal(await tab(storageOf(kept), s.fetch).status(), 200, "a second tab, or this one reloaded");
});

test("an old link locks nothing: neither the tab it is opened in nor the others", async () => {
  const s = await boot();
  const kept = new Map();
  const good = tab(storageOf(kept), s.fetch, s.hash);
  assert.equal(await good.status(), 200);
  for (const opened of [good, tab(storageOf(kept), s.fetch)]) {
    opened.take("#key=of-an-earlier-start");
    assert.deepEqual(await Promise.all([opened.status(), opened.status("./api/chat"), opened.status("./api/desk", { body: {} })]), [200, 200, 200]);
    assert.equal(opened.locks, 0);
    assert.equal(kept.get("sia-key"), keyIn(s.hash), "the good key is kept");
  }
  assert.equal(await good.status(), 200);
});

test("after a new start on the same port the new link, opened in one tab, opens the tabs that wait", { timeout: 15000 }, async () => {
  const s = await boot();
  const kept = new Map();
  const old = tab(storageOf(kept), s.fetch, s.hash);
  assert.equal(await old.status(), 200);
  await s.close();
  const next = await boot({ root: s.root, argv: ["--port", String(s.port)] });
  const waits = old.ask(LIVE, { waits: true });
  const other = tab(storageOf(kept), next.fetch);
  assert.equal(await other.status(), 401);
  assert.ok(other.locked);
  other.take(next.hash);
  assert.equal(await other.status(), 200);
  assert.equal((await waits).status, 200);
  assert.deepEqual([old.locked, other.locked], [null, null]);
});

test("another home at the same address: a tab of the first one asks it nothing and begins anew with the new key; the same home after a new start opens it again", { timeout: 15000 }, async () => {
  const one = await boot(), kept = new Map(), old = tab(storageOf(kept), one.fetch, one.hash), port = ["--port", String(one.port)];
  assert.equal(await old.status(), 200);
  await one.close();
  const again = await boot({ root: one.root, argv: port });
  assert.equal(await tab(storageOf(kept), again.fetch, again.hash).status(), 200);
  assert.deepEqual([await old.status(), old.others], [200, []], "the same home");
  await again.close();

  const two = await boot({ argv: port }), sent = [];
  assert.equal(await tab(storageOf(kept), two.fetch, two.hash).status(), 200);
  const asks = tab(storageOf(new Map(kept)), async (url, o) => (sent.push(o.headers["X-SIA-Key"]), two.fetch(url, o)), one.hash); // a tab of the first home, with the second one's key kept beside it
  asks.home();
  asks.ask("./api/waiting/order", { body: { title: "For the first home" } });
  await new Promise((ok) => setTimeout(ok, 50));
  assert.deepEqual([sent, asks.others], [[keyIn(one.hash)], [keyIn(two.hash)]], "the old key opens nothing, and with the new one nothing is asked");
  assert.equal(new Set([one.hash, again.hash, two.hash].map((h) => h.slice(0, 17))).size, 2, "the keys of one home begin alike");
});

test("a click in a locked tab ends with the server's answer and is not sent again when the tab opens", async () => {
  const s = await boot();
  const sent = [];
  const it = tab(storageOf(new Map()), (url, options) => (sent.push(options.method), s.fetch(url, options)));
  const clicked = it.ask("./api/waiting/stop", { body: { confirm: true } });
  for (let i = 0; !it.locked && i < 1000; i++) await new Promise((ok) => setTimeout(ok, 5));
  assert.ok(it.locked);
  it.take(s.hash);
  assert.equal(await it.status(), 200);
  const answer = await clicked;
  assert.equal(answer.status, 401);
  assert.match((await answer.json()).error, /opens only with its link/, "it is still there to be read");
  assert.deepEqual(sent, ["POST", undefined]);
});

test("a key is kept also while there is no data yet, but not when the server refuses every request of that kind", async () => {
  for (const [status, stays] of [[503, true], [405, false], [404, false]]) {
    const kept = new Map();
    assert.equal(await tab(storageOf(kept), async () => new Response("", { status }), "#key=of-a-login").status(), status);
    assert.equal(kept.has("sia-key"), stays, `after ${status}`);
  }
});

test("a browser that keeps nothing has the key in the tab itself", async () => {
  const s = await boot();
  const throws = () => {
    throw new Error("SecurityError"); // what localStorage itself does where a person blocks cookies
  };
  for (const storage of [REFUSED, throws]) {
    const it = tab(storage, s.fetch, s.hash);
    assert.deepEqual([await it.status(), await it.status()], [200, 200]);
    it.take("#key=of-an-earlier-start");
    assert.deepEqual([await it.status(), it.locked], [200, null]);
  }
});

// ---------- the read-only page: a cookie and a key come with a login ----------

const SERVE = fileURLToPath(new URL("../tools/serve.py", import.meta.url));
const PASS = "only-for-this-test";

async function readOnly(port = 0) {
  const root = tempDir();
  const pass = put(join(root, "pass"), PASS);
  chmodSync(pass, 0o600);
  put(join(root, "sia-home/kernel/config.json"), {});
  const p = spawn("python3", ["-B", SERVE, join(root, "sia-home"), "--port", String(port), "--passcode-file", pass], { stdio: ["ignore", "ignore", "pipe"] });
  const ended = new Promise((ok) => p.once("exit", ok));
  const close = () => (p.kill(), ended);
  closing.push(close);
  let said = "";
  for await (const d of p.stderr.iterator({ destroyOnReturn: false })) if (/Console at |Not starting/.test((said += d))) break;
  p.stderr.resume();
  const at = /Console at http:\/\/127\.0\.0\.1:(\d+)\//.exec(said);
  assert.ok(at, said);
  return { port: Number(at[1]), close };
}

/** A browser: its cookies go to every port of the host and any of them may change them; what it keeps is apart for each address. */
function browser() {
  const cookies = new Map();
  const kept = new Map();
  const send = (port, path, { method = "GET", headers = {}, body } = {}) =>
    new Promise((ok, fail) => {
      const Cookie = [...cookies].map(([k, v]) => `${k}=${v}`).join("; ");
      const req = http.request({ host: "127.0.0.1", port, path, method, agent: false, headers: { ...headers, ...(Cookie && { Cookie }) } }, (res) => {
        for (const [, name, value, rest] of (res.headers["set-cookie"] ?? []).map((c) => /^([^=]+)=([^;]*)(.*)$/.exec(c))) {
          if (/Max-Age=0\b/.test(rest)) cookies.delete(name);
          else cookies.set(name, value);
        }
        let text = "";
        res.on("data", (d) => (text += d)).on("end", () => ok({ status: res.statusCode, headers: res.headers, text }));
      });
      req.on("error", fail).end(body);
    });
  return {
    cookies,
    kept,
    send,
    tab(port) {
      if (!kept.has(port)) kept.set(port, new Map());
      const it = tab(() => storageOf(kept.get(port)), async (url, options) => {
        const r = await send(port, url.slice(1), options);
        return new Response(r.text, { status: r.status });
      });
      it.logIn = async () => {
        const r = await send(port, "/login", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: `passcode=${PASS}` });
        assert.equal(r.status, 303);
        assert.equal(it.take(r.headers.location.slice(1)), true);
      };
      return it;
    },
  };
}

test("two read-only pages on one host: a tab of one that has no key any more does not log the other out", async (t) => {
  const [a, b] = await Promise.all([readOnly(), readOnly()]);
  const one = browser();
  const [tabA, tabB] = [one.tab(a.port), one.tab(b.port)];
  try {
    await tabA.logIn();
  } catch (e) {
    if (e.code === "EPERM") return t.skip("no connection is allowed here");
    throw e;
  }
  assert.equal(await tabA.status(), 200);
  await tabB.logIn();
  assert.deepEqual([await tabB.status(), await tabA.status()], [200, 200], "each has its own login");

  // A tab of b that has the browser's cookies and a key of an earlier login
  const before = new Map(one.cookies);
  const key = one.kept.get(b.port);
  one.kept.set(b.port, new Map([["sia-key", "of-an-earlier-login"]]));
  const oldB = one.tab(b.port);
  assert.equal(await oldB.status(), 401);
  assert.deepEqual(oldB.locked, { why: "This page needs your login again.", login: true });
  assert.deepEqual(one.cookies, before);
  one.kept.set(b.port, key);
  assert.deepEqual([await tabA.status(), await tabB.status(), await oldB.status()], [200, 200, 200]);
});

test("a read-only page whose login is over: the tab that logs in again opens the other tab, which does not undo it", async (t) => {
  const s = await readOnly();
  const one = browser();
  const [first, second] = [one.tab(s.port), one.tab(s.port)];
  try {
    await first.logIn();
  } catch (e) {
    if (e.code === "EPERM") return t.skip("no connection is allowed here");
    throw e;
  }
  assert.deepEqual([await first.status(), await second.status()], [200, 200]);
  await s.close(); // a new start ends every login, as twelve hours do
  await readOnly(s.port);
  assert.deepEqual([await first.status(), await second.status()], [401, 401]);
  assert.match((await one.send(s.port, "/")).text, /name="passcode"/, "the address leads to the passcode");

  await second.logIn();
  assert.equal(await first.status(), 401, "it asks with the old key before the other tab has kept the new one");
  assert.ok(first.locked.login);
  assert.equal(await second.status(), 200, "the new login is still there");
  assert.deepEqual([await first.status(), first.locked], [200, null]);

  // The page asks for its state and the chat here too. A write is refused to everybody, so that answer says nothing of the key
  const desk = (it) => it.status("./api/desk", { body: {} });
  first.take("#key=of-an-earlier-login");
  assert.deepEqual([await desk(first), await first.status("./api/chat"), await second.status()], [405, 404, 200]);
  const stranger = browser().tab(s.port);
  assert.deepEqual([await stranger.status(), await desk(stranger)], [401, 405]);
  assert.ok(stranger.locked);
});
