// How a click went is said where it was made. When that place is gone, the page itself brings the person to the words.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { documentOf } from "./document.js";

const HOUR = { start: "2026-12-14T09:00:00Z", end: "2026-12-14T10:00:00Z" };
const item = (n) => ({ n, kind: "approval", run: "a-0001", order: null, about: "spec", text: "Approve the spec?", triage: "", marked: false, damaged: false, digest: `d${n}` });
const listing = (...ns) => ({ setup: null, home: { dir: "/h", local: true, serial: false, sia: "sia" }, gh: false, inbox: { items: ns.map(item), decided: [], handedUp: [], pastScreen: [] }, questions: null, orders: [], kernel: [], runs: [], runsError: null, places: [] });

test("words that stand above the list, because the item is gone, are brought into view with the focus, once, and never while somebody types", async () => {
  const document = documentOf(readFileSync(new URL("../index.html", import.meta.url), "utf8"));
  const on = {};
  const server = { items: [16, 15, 14, 13], verdict: () => Response.json({}), listing: () => {} };
  const real = globalThis.setTimeout;
  const made = {
    document,
    location: { hash: "#/needs" },
    localStorage: { getItem: () => null, setItem() {} },
    history: { replaceState() {} },
    addEventListener() {},
    scrollTo() {},
    scrollY: 0,
    requestAnimationFrame: (f) => setTimeout(f, 0),
    setTimeout: (f, ms, ...more) => real(f, ms / 100, ...more).unref(), // the page's own waits, sooner
    fetch: async (url) => {
      if (url.startsWith("./data/live.json")) return Response.json({ window: HOUR, generated_at: HOUR.end, seats: [], runs: [] });
      if (url === "./api/waiting/accept") return server.verdict();
      if (url !== "./api/waiting/list") return Response.json({}, { status: 404 });
      server.listing();
      return Response.json(listing(...server.items));
    },
  };
  for (const [name, value] of Object.entries(made)) Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  document.addEventListener = (type, f) => (on[type] = f);
  const panel = document.querySelector('[data-slot="waiting"]');
  const did = [];
  const above = { dataset: {}, scrollIntoView: (how) => did.push(["into view", how.block]), focus: (how) => did.push(["focus", how.preventScroll]) };
  const byId = document.getElementById;
  document.getElementById = (id) => (id === "waiting-said" ? (panel.innerHTML.includes('id="waiting-said" tabindex="-1"') ? above : null) : byId(id));
  const until = async (what, ok) => {
    for (let i = 0; i < 400 && !ok(); i++) await new Promise((done) => real(done, 5));
    assert.ok(ok(), what);
  };
  const shows = (n) => panel.innerHTML.includes(`data-item="${n}"`);
  /** Accepts item n. The list that is read next has only `left`. */
  const accept = async (n, verdict, left) => {
    let listed = false;
    Object.assign(server, { verdict: () => ((server.items = left), Response.json(...verdict)), listing: () => (listed = true) });
    did.length = 0;
    const button = { dataset: { w: "accept", n: String(n) }, disabled: false };
    on.click({ isTrusted: true, target: { closest: (selector) => (selector.includes("data-w") ? button : null) } });
    await until("the list is read again", () => listed);
    await new Promise((done) => real(done, 20));
  };
  const BROUGHT = [["into view", "nearest"], ["focus", true]];

  await import("../src/main.js");
  await until("the items are shown", () => shows(13));

  await accept(13, [{ result: "Item 13 approved.\nEverything Run 1 waited for is answered." }], [16, 15, 14]);
  assert.match(panel.innerHTML, /<div id="waiting-said" tabindex="-1"><p class="note" role="status">(?:(?!<\/p>)[\s\S])*Item 13 approved\.\nEverything Run 1 waited for is answered\.<\/p><\/div>/);
  assert.deepEqual(did, BROUGHT);

  await accept(14, [{ error: "Not recorded." }, { status: 502 }], [16, 15, 14]);
  assert.ok(shows(14) && panel.innerHTML.includes("Not recorded."));
  assert.deepEqual(did, [], "it stands below the button that was clicked");

  await accept(14, [{ error: "Item 14 no longer waits for you." }, { status: 409 }], [16, 15]);
  assert.ok(!shows(14) && panel.innerHTML.includes("Item 14 no longer waits for you."));
  assert.deepEqual(did, BROUGHT, "gone only with the list that came after the click");

  document.activeElement = { dataset: { wDraft: "reply:16" } };
  await accept(15, [{ error: "Item 15 no longer waits for you." }, { status: 409 }], [16]);
  assert.ok(!shows(15) && panel.innerHTML.includes("Item 15 no longer waits for you."));
  assert.deepEqual(did, []);
});
