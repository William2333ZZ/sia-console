// A Chrome of the test's own, without a window and without dependencies: it speaks Chrome's own protocol over a WebSocket. What it clicks and
// types counts as a person's. Each one has a profile of its own and is stopped by its own process.
import { execFileSync, spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { PYTHON } from "./python.js";
import { tempDir } from "./start.js";

const PLACES = [process.env.CHROME, "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/usr/bin/google-chrome", "/usr/bin/google-chrome-stable", "/usr/bin/chromium", "/usr/bin/chromium-browser"];
/** The program, or null: then a test that needs it is skipped. */
export const CHROME = PLACES.find((p) => p && existsSync(p)) ?? null;

const KEYS = { Enter: 13, Escape: 27, Tab: 9, ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40, PageUp: 33, PageDown: 34, End: 35, Home: 36, F10: 121, " ": 32 };
const HELD = { Alt: 1, Control: 2, Meta: 4, Shift: 8 };

/** A clock of the page that tests can hold and move. What has stood there for less than half a second takes no click, and so no test waits for that or depends on how fast this computer is. */
const CLOCK = `{ const now = performance.now.bind(performance); let held = null, more = 0; performance.now = () => (held ?? now()) + more; window.holdClock = () => void (held = now()); window.goOn = (ms) => void (more += ms); }`;

// macOS shows a window when a program crashes, and a child that Chrome forks at its start sometimes does. The system hears of it through a port that
// a process has from the one that started it. So this gives its own up and becomes Chrome.
const SILENTLY = `import ctypes, os, sys
lib = ctypes.CDLL(None)
corpse_notify = 1 << 13  # EXC_MASK_CORPSE_NOTIFY in mach/exception_types.h
lib.task_set_exception_ports(ctypes.c_uint.in_dll(lib, "mach_task_self_"), corpse_notify, 0, 1, 0)
os.execv(sys.argv[1], sys.argv[1:])`;
/** What starts a program so that nobody sees when it crashes: the start of a command line. */
export const silently = (program) => (process.platform === "darwin" ? [PYTHON, "-I", "-S", "-c", SILENTLY, program] : [program]);

/** What sends Chrome a message and gives its answer. One that does not come within `ms` is an error: a computer that ran out of memory stops a browser for good. */
async function connect(url, ms, onEvent = () => {}) {
  const socket = new WebSocket(url), waiting = new Map();
  let id = 0;
  await new Promise((ok, no) => Object.assign(socket, { onopen: ok, onerror: () => no(new Error("No connection to Chrome.")) }));
  socket.onmessage = ({ data }) => {
    const m = JSON.parse(data);
    if (!m.id) return onEvent(m);
    const [ok, no] = waiting.get(m.id);
    waiting.delete(m.id);
    m.error ? no(new Error(m.error.message)) : ok(m.result);
  };
  return (method, params = {}) => new Promise((ok, no) => {
    waiting.set(++id, [ok, no]);
    socket.send(JSON.stringify({ id, method, params }));
    setTimeout(() => no(new Error(`Chrome gave no answer to ${method} within ${ms / 1000} seconds.`)), ms).unref(); // it keeps no test file from ending
  });
}

/** Ends a Chrome that hangs, and the child that it waits for: that one would stay for ever. */
function endHung(run) {
  let children = [];
  try { children = execFileSync("pgrep", ["-P", String(run.pid)], { encoding: "utf8" }).trim().split("\n").map(Number); } catch { /* it has none */ }
  for (const pid of [...children, run.pid]) try { process.kill(pid, "SIGKILL"); } catch { /* it is gone */ }
}

/** Whether a program is over `ms` from now. `over` is kept once it is. */
const isOver = (over, ms) => { let clock; return Promise.race([over.then(() => true), new Promise((ok) => { clock = setTimeout(ok, ms, false); })]).finally(() => clearTimeout(clock)); };
/** Ends Chrome, by force when it is still there after `ms`, or at once for 0: its profile is thrown away, so nothing is lost. One that waits inside the system, as for a disk that gives no
 *  answer, ends only when the system lets it go. So no test waits for that longer than `more`, and the answer is whether it is gone. */
export async function end(run, over, ms, more = 5000) {
  if (ms) run.kill();
  if (ms && await isOver(over, ms)) return true;
  endHung(run);
  const gone = await isOver(over, more);
  if (!gone) run.unref();
  return gone;
}

/** One start of Chrome: { at, close }, where `at` is the address that it listens at, or null when it did not name one within `ms`. Then it is ended already. */
async function start(ms, answersIn) {
  const profile = tempDir("sia-chrome-");
  const [program, ...before] = silently(CHROME);
  const run = spawn(program, [...before, "--headless=new", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "--no-first-run", "--disable-extensions", "--disable-sync", "--use-mock-keychain", "--password-store=basic", "--hide-scrollbars", ...(process.platform === "linux" ? ["--no-sandbox"] : []), "about:blank"], { stdio: ["ignore", "ignore", "pipe"] });
  const over = new Promise((ok) => run.once("exit", ok));
  const close = async (ms) => { run.stderr.destroy(); if (await end(run, over, ms)) await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); };
  let said = "", clock;
  const at = await new Promise((ok, no) => {
    run.stderr.on("data", (d) => { const m = /ws:\/\/\S+/.exec((said += d)); if (m) ok(m[0]); });
    over.then(() => no(new Error(`Chrome did not start: ${said}`)));
    clock = setTimeout(() => ok(null), ms);
  }).finally(() => clearTimeout(clock));
  if (!at) await close(0);
  return { at, close: () => close(Math.min(answersIn, 10_000)) };
}

/**
 * Starts Chrome and returns { page, close }. `page()` opens a page: { goto, size, look, click, hover, type, key, evaluate, until, shot, faults, holdClock, goOn }.
 * click() is a click of somebody who saw what they click on. After holdClock(), the page's own clock stands, and goOn(600) lets half a second pass there.
 * `faults` are the errors that the page wrote to the console, and the files that were not there.
 * On macOS a child of Chrome sometimes hangs for ever before it begins. So a Chrome that names no address within `ms` is ended and started anew, twice at most.
 * One that hangs later is an error for the test that waits for it, after `answersIn`.
 * It has a keychain of its own. The person's is not a test's to ask for, and where there is none macOS asks them in a window.
 */
export async function chrome(ms = 20_000, answersIn = 60_000) {
  let one;
  for (let tries = 3; tries && !one?.at; tries--) one = await start(ms, answersIn);
  const { at, close } = one;
  if (!at) throw new Error(`Chrome did not start: it said nothing for ${ms / 1000} seconds, three times.`);
  const browser = await connect(at, answersIn);

  /** `person`: the `person` of another page, to have its cookies too. Without it the page is somebody's who was never here. */
  async function page(person) {
    person ??= (await browser("Target.createBrowserContext")).browserContextId;
    const { targetId } = await browser("Target.createTarget", { url: "about:blank", newWindow: true, browserContextId: person }); // a tab behind another one would count as not looked at
    const faults = [];
    const send = await connect(at.replace(/browser\/.*/, `page/${targetId}`), answersIn, ({ method, params: p }) => {
      if (method === "Runtime.exceptionThrown") faults.push(p.exceptionDetails.exception?.description ?? p.exceptionDetails.text);
      if (method === "Runtime.consoleAPICalled" && p.type === "error") faults.push(p.args.map((a) => a.value ?? a.description).join(" "));
      if (method === "Log.entryAdded" && p.entry.level === "error") faults.push(`${p.entry.text} ${p.entry.url ?? ""}`);
    });
    for (const d of ["Page", "Runtime", "Log"]) await send(`${d}.enable`);
    await send("Emulation.setFocusEmulationEnabled", { enabled: true });
    await send("Page.addScriptToEvaluateOnNewDocument", { source: CLOCK });
    const evaluate = async (expression) => {
      const { result, exceptionDetails: e } = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
      if (e) throw new Error(e.exception?.description ?? e.text);
      return result.value;
    };
    /** Waits until this is true on the page, and gives its value. */
    // The page asks SIA anew every 10 to 15 seconds, and a busy computer takes longer
    async function until(expression, ms = 40_000) {
      for (const end = Date.now() + ms; ; await new Promise((ok) => setTimeout(ok, 40))) {
        const value = await evaluate(expression).catch(() => null); // while a page loads there may be nothing to ask yet
        if (value) return value;
        if (Date.now() > end) throw new Error(`Not so after ${ms} ms: ${expression}\n${await evaluate("document.body.innerText.slice(0, 800)")}`);
      }
    }
    /** Once all stands still, the middle of the first thing in sight that `what` names: a selector, or "text=" with how its words begin. */
    const middle = (what) => until(`(() => { const want = ${JSON.stringify(what)}, seen = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== "hidden"; };
      const all = want.startsWith("text=") ? [...document.querySelectorAll("button, a, summary, [role=option]")].filter((e) => e.innerText.trim().replace(/\\s+/g, " ").startsWith(want.slice(5))) : [...document.querySelectorAll(want)];
      const e = all.find(seen); if (!e || document.getAnimations().some((a) => a.playState === "running" && a.effect.getComputedTiming().endTime < Infinity)) return null;
      e.scrollIntoView({ block: "nearest" }); const r = e.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2; return e.contains(document.elementFromPoint(x, y)) ? { x, y } : null; })()`);
    const goOn = (ms) => evaluate(`window.goOn?.(${ms})`);
    const mouse = (type, p, more) => send("Input.dispatchMouseEvent", { type, ...p, ...more });
    const it = {
      person, faults, evaluate, until, send, goOn, holdClock: () => evaluate("holdClock()"),
      goto: (url) => send("Page.navigate", { url }),
      size: (width, height) => send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: width < 600 }),
      look: (scheme) => send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: scheme }] }),
      hover: async (what) => mouse("mouseMoved", await middle(what)),
      async click(what, { button = "left" } = {}) {
        let p, was;
        do { was = p; p = await middle(what); await mouse("mouseMoved", p); await goOn(600); } while (p.x !== was?.x || p.y !== was?.y); // who sees it move follows it
        for (const type of ["mousePressed", "mouseReleased"]) await mouse(type, p, { button, clickCount: 1 });
      },
      type: (text) => send("Input.insertText", { text }),
      /** "j", "Enter", "Meta+k" */
      async key(combo) {
        const parts = combo.split("+"), key = parts.pop(), modifiers = parts.reduce((m, p) => m | HELD[p], 0), windowsVirtualKeyCode = KEYS[key] ?? key.toUpperCase().charCodeAt(0);
        const text = key === "Enter" ? "\r" : key.length === 1 && !(modifiers & 6) ? key : undefined;
        await send("Input.dispatchKeyEvent", { type: text ? "keyDown" : "rawKeyDown", key, text, modifiers, windowsVirtualKeyCode });
        await send("Input.dispatchKeyEvent", { type: "keyUp", key, modifiers, windowsVirtualKeyCode });
      },
      shot: async (file) => writeFile(file, Buffer.from((await send("Page.captureScreenshot", { format: "png" })).data, "base64")),
      close: () => browser("Target.closeTarget", { targetId }),
    };
    return it;
  }
  return { page, close };
}
