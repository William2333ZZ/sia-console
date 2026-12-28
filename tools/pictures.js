// The pictures in SIA's README, taken again when the page looks different: node tools/pictures.js <folder>
// A made-up project, light and dark, at twice the size that the README shows, so that its text stays sharp. Needs Google Chrome.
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
  const liveJson = put(join(root, "live.json"), {
    generated_at: `${new Date(NOW + 8 * 3_600_000).toISOString().slice(0, 19)}+08:00`, records: "read", running: true, window: { start: at(60), end: at(0), minutes: 60 }, agencies: [PROJECT], warnings: [], capacity: [], paused: [], run_stats: { total: all.length, active: 3 },
    seats: [1, 2, 3].map((id) => ({ id, harness: "cursor", state: "idle", segments: [] })), runs, older_runs: BEFORE,
    lines: [{ name: "default", copy: null, agencies: [PROJECT], delivers: "merge", picks: false, keeper_approves: false, kernel_approves: false, triage_approves: [], purpose: "", stations: STATIONS }],
    orders: all.map((r) => ({ order: r.order, run: r.id, state: r.state, ended: r.ended, carries_on: null, kernel_waiting: null })),
    desk: { asked: { 14: at(6) }, alone: [], runs: [], notes: { [SENT_BACK.id]: NOTE }, whose: Object.fromEntries(all.map((r) => [r.id, r.order])) },
  });
  return start({ root, config: { parallel_attempts: 3, github: { kind: "local" }, projects: { [PROJECT]: { repo: `me/${PROJECT}` } } }, settings: { liveJson, exportSeconds: 0, siaBin: sia } });
}

/** A picture's name, its address on the page, the section that it ends with, whether all above that is on it, and how wide it is. */
const PICTURES = [["line", "#/lines", "sTheLastHour", true, 760], ["sent-back", `#/i/${encodeURIComponent(SENT_BACK.order)}`, "sItsWayThroughtheLine", false, 460]];

const folder = process.argv[2];
if (!folder) throw new Error("Name the folder for the pictures: node tools/pictures.js <folder>");
mkdirSync(folder, { recursive: true });
const server = await made(), browser = await chrome();
try {
  const p = await browser.page();
  await p.send("Emulation.setDeviceMetricsOverride", { width: 760, height: 900, deviceScaleFactor: 2, mobile: false });
  await p.goto(server.link);
  for (const look of ["light", "dark"]) for (const [name, hash, section, above, width] of PICTURES) {
    await p.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: look }, { name: "prefers-reduced-motion", value: "reduce" }] }); // so that each mark of work is there in full
    await p.until(`document.querySelector("h1")`);
    await p.evaluate(`location.hash = ${JSON.stringify(hash)}`);
    const { top, bottom } = await p.until(`(() => { const r = document.querySelector('[data-key="${section}"]')?.getBoundingClientRect(); return r && !document.getAnimations().some((a) => a.playState === "running" && a.effect.getComputedTiming().endTime < Infinity) ? { top: r.top + scrollY, bottom: r.bottom + scrollY } : null; })()`);
    const y = above ? 0 : top - 12, clip = { x: above ? 0 : 12, y, width, height: Math.round(bottom + 20 - y), scale: 1 };
    writeFileSync(join(folder, `${name}-${look}.webp`), Buffer.from((await p.send("Page.captureScreenshot", { format: "webp", quality: 90, clip, captureBeyondViewport: true })).data, "base64"));
    console.log(`${name}-${look}.webp: ${clip.width} × ${clip.height}, twice as large in the file`);
  }
  if (p.faults.length) throw new Error(`The page has faults: ${p.faults.join("; ")}`);
} finally {
  await browser.close();
  await server.close();
}
