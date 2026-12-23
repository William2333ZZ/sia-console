// While the server does not know the page, the page is locked: what it shows then, what opens it again, and that no tab locks
// another one, or another page on the same host. A tab here is the page's own code; the browser around it is made up.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { spawn } from "node:child_process";
import { chmodSync, readFileSync } from "node:fs";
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
  const it = { locked: null, locks: 0, ...door({ fetch, storage: typeof storage === "function" ? storage : () => storage, pause, onLock }) };
  it.status = async (url = LIVE, options = {}) => (await it.ask(url, { ...options, waits: false })).status;
  it.take(hash);
  return it;
}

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
    assert.deepEqual(await Promise.all([opened.status(), opened.status("./api/chat"), opened.status("./api/waiting/list", { body: {} })]), [200, 200, 200]);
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

  // The page asks for the inbox and the chat here too. A write is refused to everybody, so that answer says nothing of the key
  const inbox = (it) => it.status("./api/waiting/list", { body: {} });
  first.take("#key=of-an-earlier-login");
  assert.deepEqual([await inbox(first), await first.status("./api/chat"), await second.status()], [405, 404, 200]);
  const stranger = browser().tab(s.port);
  assert.deepEqual([await stranger.status(), await inbox(stranger)], [401, 405]);
  assert.ok(stranger.locked);
});

// ---------- the page itself ----------

/** As much of a document as src/main.js asks for: the elements of index.html, found by an attribute or an id. */
function documentOf(html) {
  const all = [...html.replace(/<!--[\s\S]*?-->/g, "").matchAll(/<([a-z]\w*)((?:\s+[\w-]+(?:="[^"]*")?)*)\s*>/g)].map(([, tag, attributes]) => {
    const given = Object.fromEntries([...attributes.matchAll(/([\w-]+)(?:="([^"]*)")?/g)].map(([, name, value = ""]) => [name, value]));
    const dataset = Object.fromEntries(Object.entries(given).filter(([k]) => k.startsWith("data-")).map(([k, v]) => [k.slice(5).replace(/-(\w)/g, (_, c) => c.toUpperCase()), v]));
    return { tag, given, id: given.id, dataset, hidden: "hidden" in given, innerHTML: "", textContent: "", clientWidth: 0, contains: () => false, querySelector: () => null, querySelectorAll: () => [], addEventListener() {}, setAttribute() {} };
  });
  const find = (selector) => {
    const [, name, value] = /^\[([\w-]+)(?:="([^"]*)")?\]$/.exec(selector) ?? [];
    return all.filter((el) => name && name in el.given && (value === undefined || el.given[name] === value));
  };
  return { all, cookie: "", title: "", activeElement: null, documentElement: { dataset: {} }, addEventListener() {}, getElementById: (id) => all.find((el) => el.id === id) ?? null, querySelector: (s) => find(s)[0] ?? null, querySelectorAll: find };
}

test("the page shows nothing but how to get in while it is locked, and everything again once it is open", async () => {
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  for (const part of [/<div class="nav-wrap" data-unlocked>/, /data-slot="clock" data-unlocked>/, /<div data-unlocked>\s*<div data-slot="banner" hidden><\/div>\s*<div data-slot="notices" hidden><\/div>\s*<\/div>/]) assert.match(html, part);
  const document = documentOf(html);
  const kept = new Map([["sia-key", "good"]]);
  const on = {};
  const location = { hash: "#key=of-an-earlier-start" };
  const server = { key: "good", says: { error: "Use the link." } };
  const real = globalThis.setTimeout;
  const made = {
    document,
    location,
    localStorage: storageOf(kept),
    history: { replaceState: (_state, _title, hash) => (location.hash = hash) },
    addEventListener: (type, f) => (on[type] = f),
    scrollTo() {},
    scrollY: 0,
    requestAnimationFrame: (f) => setTimeout(f, 0),
    setTimeout: (f, ms, ...more) => real(f, ms / 100, ...more).unref(), // the page's own waits, sooner
    fetch: async (url, { headers }) => {
      if (headers["X-SIA-Key"] !== server.key) return Response.json(server.says, { status: 401 });
      return url.startsWith(LIVE) ? Response.json({ window: { start: "2026-12-14T09:00:00Z", end: "2026-12-14T10:00:00Z" }, generated_at: "2026-12-14T10:00:00Z", seats: [], runs: [] }) : Response.json({}, { status: 404 });
    },
  };
  for (const [name, value] of Object.entries(made)) Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  const until = async (what, ok) => {
    for (let i = 0; i < 400 && !ok(); i++) await new Promise((done) => real(done, 5));
    assert.ok(ok(), what);
  };
  const pages = () => document.querySelectorAll("[data-page]").filter((el) => !el.hidden).map((el) => el.dataset.page);
  const slot = (key) => document.querySelector(`[data-slot="${key}"]`);
  const aging = () => document.querySelectorAll("[data-unlocked]");
  const logIn = document.getElementById("log-in");

  await import("../src/main.js");
  assert.equal(location.hash, "#/", "the key leaves the address bar before anything else happens");
  await until("the data is shown", () => slot("clock").innerHTML.includes("as of") && slot("banner").innerHTML.includes("Stale data"));
  assert.deepEqual([pages(), document.title, kept.get("sia-key")], [["home"], "Home · SIA console", "good"]);
  assert.ok(aging().every((el) => !el.hidden));

  server.key = "of the next start";
  await until("the page is locked", () => pages()[0] === "locked");
  assert.deepEqual([pages(), document.title, slot("locked").textContent, logIn.hidden], [["locked"], "Locked · SIA console", "Use the link.", true]);
  assert.ok(aging().every((el) => el.hidden));
  on.resize(); // which draws the banner again
  await new Promise((done) => real(done, 20));
  assert.ok(aging().every((el) => el.hidden));

  server.key = "the-next-one";
  location.hash = "#key=the-next-one";
  on.hashchange();
  assert.equal(location.hash, "#/");
  await until("the new link opens it", () => pages()[0] === "home");
  assert.equal(kept.get("sia-key"), "the-next-one");
  assert.ok(aging().every((el) => !el.hidden));

  Object.assign(server, { key: null, says: { error: "Log in again.", login: true } });
  await until("the login is over", () => pages()[0] === "locked");
  assert.deepEqual([slot("locked").textContent, logIn.hidden, logIn.given.href], ["Log in again.", false, "/login"]);
});
