// The pictures in SIA's README, taken again when the page looks different: node tools/pictures.js <folder>
// A made-up project, light and dark, with more points than the README shows, so that its text stays sharp. Needs Google Chrome.
import { chmodSync, copyFileSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { chrome } from "../test/chrome.js";
import { asSiaAsks } from "../test/page-state.js";
import { put, start, tempDir } from "../test/start.js";

const NOW = Date.now(), PROJECT = "my-app", NOTE = "## What changed\nTimes stand in the zone of the person who reads them.\n\n## What ran\n48 tests passed, 2 of them new.\n\n## What did not run\nNothing.";
const at = (min) => new Date(NOW - min * 60_000).toISOString();
const STATIONS = [["implement", "agent", null], ["review", "reviewer", { to: "implement", most: 2 }], ["check", "kernel", { to: "implement", most: null }], ["land", "kernel", null]].map(([id, by, back]) => ({ id, station: id, by, back }));

/** The Run of issue `n`. A visit is "implement 60 50", from 60 to 50 minutes ago, or "check 1", since then. */
function run(n, title, state, ...visits) {
  const stations = visits.map((v) => v.split(" ")).map(([station, from, to]) => ({ station, start: at(Number(from)), end: to ? at(Number(to)) : null }));
  return { id: `a-0${100 + n}`, item: null, order: `#${n}`, ref: null, title, agency: PROJECT, category: "line", line: "default", line_copy: null, state, started: stations[0].start, ended: stations.at(-1).end, stations, result: null, link: null };
}
const NOW_ON_IT = [
  run(33, "Print a page without the menu", "running", "implement 40 18", "review 18 1.2", "check 1.2"),
  run(32, "Say why a file cannot be opened", "waiting", "implement 31 14", "review 14 6", "wait 6"),
  run(31, "Remember the last filter", "running", "implement 12"),
];
const SENT_BACK = run(30, "Show times in the reader’s zone", "succeeded", "implement 96 74", "review 74 66", "check 66 65", "implement 65 58", "review 58 52", "check 52 51", "land 51 50.9");
const BEFORE = Array.from({ length: 24 }, (_, k) => {
  const t = 160 + k * 170, again = k % 8 === 3 ? [`review ${t + 16} ${t + 12}`, `implement ${t + 12} ${t + 8}`] : [];
  return run(29 - k, ["Keep a draft when the page closes", "Search in the notes too", "Undo a deleted row", "Open a page from its link"][k % 4], "succeeded", `implement ${t + 40} ${t + 16}`, ...again, `review ${t + 8} ${t + 2}`, `check ${t + 2} ${t + 1}`, `land ${t + 1} ${t + 0.9}`);
});

/** What this work used, made up too but the same each time. Where a model works tokens are written, and Check keeps the processor busy. */
const STEP = 10_000, wave = (k, n = 0) => (Math.sin(k * 1.7) + Math.sin(k * 0.61 + n) + 2) / 4; // from 0 to 1
const VISITS = [...NOW_ON_IT, SENT_BACK].flatMap((r) => r.stations.map((v) => ({ ...v, run: r.id, from: Date.parse(v.start), to: v.end ? Date.parse(v.end) : NOW }))), MODELS = { implement: "implementer", review: "reviewer" };
const ANSWERS = VISITS.filter((v) => MODELS[v.station]).flatMap((v, n) => {
  const all = [];
  for (let t = v.from, k = 0; t < v.to - 4000; k++) {
    const to = Math.min(v.to, t + 5000 + 14_000 * wave(k, n));
    all.push({ from: t / 1000, to: to / 1000, run: v.run, role: MODELS[v.station], input: 900, cache_read: 30_000 + 300 * k, cache_write: 0, output: Math.round(((to - t) / 1000) * (30 + 90 * wave(k + 3, n))), reasoning: 0 });
    t = to + 2000 + 9000 * wave(k + 5, n);
  }
  return all;
});
const HOUR = Array.from({ length: 359 }, (_, k) => {
  const t = NOW - (360 - k) * STEP, on = VISITS.filter((v) => v.from <= t && v.to > t), models = on.filter((v) => MODELS[v.station]).length, checks = on.filter((v) => v.station === "check").length, sia = 1 + 4 * models + checks * (48 + 14 * wave(k));
  return [sia + 8 + 5 * wave(k, 2), sia, 54 + 2 * models + 7 * checks + wave(k, 4)].map(Math.round);
});
const day = (ago) => new Date(NOW - ago * 86_400_000).toLocaleDateString("en-CA"), WEEK = [2.9, 3.4, 0.4, 3.1, 3.8, 2.6]; // millions a day, the last one yesterday

/** The page on a home with these Runs. SIA itself is the stand-in of the tests. */
async function made() {
  const root = tempDir("sia-pictures-"), sia = join(root, "bin/sia"), runs = [...NOW_ON_IT, SENT_BACK], all = [...runs, ...BEFORE];
  const issue = (n, title, ended) => ({ number: n, title, body: "", labels: [`project:${PROJECT}`], state: ended ? "closed" : "open", state_reason: ended && "completed", closed_at: ended, blocked_by: [], opened: at(9000 - n) });
  const issues = [...all.map((r) => issue(Number(r.order.slice(1)), r.title, r.ended)), issue(34, "Let people choose the first page", null), issue(35, "Name each file after its date", null)];
  const asks = asSiaAsks("Which files count as damaged?\n\nSome files open with a warning, and some do not open.\n\nChoices:\n- Only those that do not open\n- Those with a warning too", "Run 132", "#32");
  put(join(root, "bin/sia-script.json"), { items: [{ number: 14, kind: "question", run: "a-0132", order: "#32", about: "", triage: "", marked: true, text: asks }] });
  copyFileSync(fileURLToPath(new URL("../test/fakes/sia.cjs", import.meta.url)), sia);
  chmodSync(sia, 0o755);
  put(join(root, "sia-home/kernel/state/local-queue.json"), { next: 40, prs: {}, issues: Object.fromEntries(issues.map((i) => [i.number, i])) });
  put(join(root, "sia-home/kernel/state/items.json"), Object.fromEntries(issues.map((i) => [i.number, { approved: true, lock: { project: PROJECT, locked_at: at(8000) } }])));
  put(join(root, "state/meters.json"), { last: Math.floor(NOW / STEP) - 2, steps: HOUR });
  const log = (name, all) => put(join(root, "sia-home/kernel/state/token-log", `${name}.jsonl`), all.map((a) => `${JSON.stringify(a)}\n`).join(""));
  log(day(0), ANSWERS);
  WEEK.forEach((millions, k) => { const end = NOW / 1000 - (WEEK.length - k) * 86_400; log(day(WEEK.length - k), [{ from: end - 60, to: end, run: "a-0001", role: "implementer", input: 0, cache_read: millions * 6e7, cache_write: 0, output: millions * 1e6, reasoning: 0 }]); });
  const liveJson = put(join(root, "live.json"), {
    generated_at: `${new Date(NOW + 8 * 3_600_000).toISOString().slice(0, 19)}+08:00`, records: "read", running: true, window: { start: at(60), end: at(0), minutes: 60 }, agencies: [PROJECT], warnings: [], capacity: [], paused: [], run_stats: { total: all.length, active: 3 },
    seats: [1, 2, 3].map((id) => ({ id, harness: "cursor", state: "idle", segments: [] })), runs, older_runs: BEFORE,
    lines: [{ name: "default", copy: null, agencies: [PROJECT], delivers: "merge", picks: false, keeper_approves: false, kernel_approves: false, triage_approves: [], purpose: "", stations: STATIONS }],
    orders: all.map((r) => ({ order: r.order, run: r.id, state: r.state, ended: r.ended, carries_on: null, kernel_waiting: null })),
    desk: { asked: { 14: at(6) }, alone: [], runs: [], notes: { [SENT_BACK.id]: NOTE }, whose: Object.fromEntries(all.map((r) => [r.id, r.order])) },
  });
  return start({ root, config: { parallel_attempts: 3, github: { kind: "local" }, projects: { [PROJECT]: { repo: `me/${PROJECT}` } } }, settings: { liveJson, exportSeconds: 0, siaBin: sia }, more: { machine: { processor: [30, 100], memory: [Math.round(17.9 * 2 ** 30), 32 * 2 ** 30, 0], disk: [412e9, 994e9] } } });
}

/** A picture's name, its address on the page, the window's size, and the part that it ends with. `above`: what stands above that is on it too. `alone`: without the navigation. `wide`: only so much of the width. */
const PICTURES = [
  { name: "today", hash: "#/", size: [1040, 700], section: '[data-key="Memory"]', above: true, alone: true },
  { name: "sent-back", hash: `#/i/${encodeURIComponent(SENT_BACK.order)}`, size: [760, 900], section: '[data-key="sItsWayThroughtheLine"]', above: false, wide: 460 },
];

const folder = process.argv[2];
if (!folder) throw new Error("Name the folder for the pictures: node tools/pictures.js <folder>");
mkdirSync(folder, { recursive: true });
const server = await made(), browser = await chrome();
try {
  const p = await browser.page();
  await p.goto(server.link);
  for (const look of ["light", "dark"]) for (const { name, hash, size: [width, height], section, above, alone, wide } of PICTURES) {
    await p.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 2, mobile: false });
    await p.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: look }, { name: "prefers-reduced-motion", value: "reduce" }] }); // so that each mark of work is there in full
    await p.until(`document.querySelector("h1")`);
    await p.evaluate(`location.hash = ${JSON.stringify(hash)}`);
    if (alone) await p.click("[data-do=side]");
    const { top, bottom } = await p.until(`(() => { const r = document.querySelector(${JSON.stringify(section)})?.getBoundingClientRect(); return innerWidth === ${width} && r && !(${Boolean(alone)} && document.querySelector(".sidebar")) && !document.getAnimations().some((a) => a.playState === "running" && a.effect.getComputedTiming().endTime < Infinity) ? { top: r.top + scrollY, bottom: r.bottom + scrollY } : null; })()`);
    const y = above ? 0 : top - 12, clip = { x: above ? 0 : 12, y, width: wide ?? width, height: Math.round(bottom + 20 - y), scale: 1 };
    writeFileSync(join(folder, `${name}-${look}.webp`), Buffer.from((await p.send("Page.captureScreenshot", { format: "webp", quality: 90, clip, captureBeyondViewport: true })).data, "base64"));
    console.log(`${name}-${look}.webp: ${clip.width} × ${clip.height}, twice as large in the file`);
    if (alone) await p.click("[data-do=side]");
  }
  if (p.faults.length) throw new Error(`The page has faults: ${p.faults.join("; ")}`);
} finally {
  await browser.close();
  await server.close();
}
