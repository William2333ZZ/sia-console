// Pure functions: the menu, Home, the Runs list and the Run page. View models come from home.js, runs.js and waiting.js.
import { PAGES, projectHref, routeHref, runHref } from "./route.js";
import { cellSays, countOf, decisionStamp, deliverableFacts, deliverableName, deliveredLink, dots, empty, esc, figure, kindStamp, pad2, renderWay, runStamp, stamp, stationBar, subHead, toneOf, typedSia, unknownList } from "./render.js";
import { formatDateTime, formatSpan, seatLabel } from "./model.js";
import { connectProject } from "./home.js";
import { SIA_ITSELF, WORKTREES_MAX, doing, filesText, openRuns, projectLabel, projectList, projectsKnown, splitPath, unsavedText } from "./projects.js";
import { runFlow, isLive, lineOfRun, runOnLine, times } from "./runs.js";
import { APPROVE_KINDS, needsCount } from "./waiting.js";

/**
 * The menu. A page has a count only when the data knows it, and no filter of a page changes it; `figs` are the figures that the other
 * pages show too. Something that waits, and not knowing whether something does, both stand out, each with its own mark.
 */
export function renderNav(route, { needs, figs, vm }) {
  const waits = needsCount(needs);
  const open = vm?.pipelines?.open ?? null;
  const counts = {
    factory: figs.busy === null ? "" : `${figs.busy} busy`,
    runs: vm?.runsTotal ?? "",
    needs: waits,
    results: figs.version ?? "",
    lines: open === null ? "" : `${open} open`,
    projects: projectsKnown(vm) ? vm.projects.length : "",
  };
  const marks = { needs: waits === "unknown" ? " is-alert is-unknown" : waits === "" || waits === "clear" ? "" : " is-alert" };
  const items = PAGES.map(({ id, label }, i) => {
    const text = counts[id] ?? "";
    return `<a class="nav-item${marks[id] ?? ""}" href="${routeHref({ page: id })}"${id === route.page ? ' aria-current="page"' : ""}><span class="nav-n" aria-hidden="true">${pad2(i + 1)}</span><span class="nav-name">${esc(label)}</span>${text === "" ? "" : `<span class="nav-c">${esc(text)}</span>`}</a>`;
  });
  return `<div class="nav">${items.join("")}</div>`;
}

/** The SIA home that the server serves, beside the name in the masthead. */
export const renderHomeDir = (home) => (home?.dir ? ` · ${esc(home.dir.replace(/^\/(Users|home)\/[^/]+(?=\/|$)/, "~"))}` : "");

export const renderFactoryFigures = (figs) => figure(figs.busy, "Seats busy") + figure(figs.inFlight, "in flight") + (figs.waiting === null || figs.waiting === "0" ? "" : figure(figs.waiting, "waiting on you"));

export function renderNeedsFigures(needs, figs) {
  if (needs.state === "offline" || needs.state === "loading") return "";
  const orders = needs.items.filter((i) => APPROVE_KINDS.includes(i.kind)).length;
  return figure(figs.waiting, "open") + (figs.waiting !== null && orders ? figure(orders, orders === 1 ? "Order to approve" : "Orders to approve") : "");
}

// ---------- Home ----------

/** The dark panel: four figures, and what the factory is doing in a line. `now` is null until the first data. */
export function renderNow(vm, now, figs) {
  const stat = (name, value, alert = false) => `<div class="stat${alert ? " is-alert" : ""}"><dt>${name}</dt><dd>${value === null ? '<span aria-hidden="true">—</span><span class="sr">not known</span>' : esc(value)}</dd></div>`;
  const asOf = vm?.moment ? `<span class="mono">as of ${esc(vm.moment.time.slice(0, 5))}</span>` : "";
  const says = now ? `<p class="now-say${now.tone === "off" ? " is-off" : ""}" role="status"><b>${esc(now.text)}</b>${esc(now.why)} <a href="#/factory">Open Factory</a></p>` : `<p class="now-say" role="status">Loading…</p>`;
  return `${subHead("Now", asOf)}<dl class="stats">${stat("Seats busy", figs.busy)}${stat("Runs in flight", figs.inFlight)}${stat("Waiting on you", figs.waiting, figs.waiting !== null && figs.waiting !== "0")}${stat("Version", figs.version)}</dl>${says}`;
}

const HOME_NEEDS = 3;

/** What needs the person, in short, with the way to the page that has the controls. "" when it is not known. */
export function renderHomeNeeds(needs) {
  if (needs.state === "loading" || needs.state === "offline") return "";
  const go = (text) => `<a href="#/needs">${text}</a>`;
  const block = (meta, body) => subHead("Needs you", meta) + body;
  const open = go('Open <span aria-hidden="true">→</span>');
  if (needs.state === "lost") {
    const last = needs.count ? ` When it was last read, ${needs.count === 1 ? "1 thing waited" : `${needs.count} things waited`}.` : "";
    return block(open, `<p class="err">What needs you is unknown: ${esc(needs.problem)}.${last}</p>`);
  }
  const rest = needs.state === "setup" ? `<p class="hint note">The console cannot read what waits for you yet. ${go("See what it needs")}</p>` : needs.problem ? `<p class="err">${esc(needs.problem)}</p>` : "";
  const resumable = needs.resumable ? `<p class="hint note">${needs.resumable === 1 ? "1 Run is" : `${needs.resumable} Runs are`} stopped or ready to go on. ${go("Resume or abandon")}</p>` : "";
  if (!needs.count) return block(open, (rest || empty("Nothing needs you right now.")) + resumable);
  const rows = needs.items.slice(0, HOME_NEEDS).map((i) => `<li><a class="mini-item" href="#/needs"><span class="mini-top">${kindStamp(i.kind)}<span class="mini-from">${esc(i.from)}</span></span><span class="mini-title"><span>${esc(i.text)}</span><span class="go" aria-hidden="true">→</span></span></a></li>`).join("");
  return block(needs.count > HOME_NEEDS ? go(`See all ${needs.count} <span aria-hidden="true">→</span>`) : open, `<ul>${rows}</ul>${rest}${resumable}`);
}

/** The newest thing delivered, whatever the filters say. "" before there is one. */
export function renderLatest(vm) {
  const d = vm?.deliverables.all[0];
  if (!d) return "";
  const run = vm.runs.find((r) => r.id === d.run);
  return `${subHead("Latest delivery", '<a href="#/results">All results <span aria-hidden="true">→</span></a>')}<a class="latest" href="${esc(run ? runHref(run.id) : routeHref({ page: "results" }))}"><span class="latest-v">${esc(deliverableName(d))}</span><span class="latest-sum">${esc(d.summary || "No summary is recorded.")}</span><span class="latest-meta">${dots([...deliverableFacts(d, run?.item), d.run ? `<span class="run-id">${esc(d.run)}</span>` : ""])}</span></a>`;
}

/** What SIA did with the first Order of this home, and what comes next. */
export function renderFirstRun(first) {
  if (!first) return "";
  const { run, cells, says, next } = first;
  const steps = next.steps.map((s) => `<p class="next-text">${esc(s.text)}</p>${s.link?.url ? `<p class="next-text"><a class="link" href="${esc(s.link.url)}" target="_blank" rel="noopener noreferrer">Open ${esc(s.link.name)} on GitHub</a></p>` : ""}${s.command ? `<code class="command">${esc(s.command)}</code>` : ""}`).join("");
  return `${subHead("What SIA did", `<a href="${esc(runHref(run.id))}">Open the Run <span aria-hidden="true">→</span></a>`)}<p class="note">${esc(says)}</p>${cells.length ? renderWay(cells, "What happened to the Order, step by step", cellSays, false) : ""}<div class="next"><h3 class="next-title">${esc(next.title)}</h3>${steps}</div>`;
}

const STEP_STAMPS = { done: ["Done", "", "✓"], next: ["Do this next", "act", "●"], todo: ["Later", "dash"] };

/** `home` is the SIA home as the server knows it; it says what to type where a step says `sia`. */
export function renderSteps(steps, home = null) {
  if (!steps) return "";
  const rows = steps
    .map((s, i) => {
      const command = s.command ? `<code class="command">${esc(s.command)}</code>` : "";
      return `<li class="step is-${s.state}"${s.state === "next" ? ' aria-current="step"' : ""}><span class="step-n" aria-hidden="true">${i + 1}</span><div><p class="step-title"><b>${esc(s.title)}</b>${stamp(...STEP_STAMPS[s.state])}</p><p>${esc(s.text)}</p>${command}</div></li>`;
    })
    .join("");
  const done = steps.filter((s) => s.state === "done").length;
  return `${subHead("Get your first Run going", `${done} of ${steps.length} done`)}<ol>${rows}</ol>${home?.sia ? `<p class="hint note">${typedSia("a step", home.sia)}</p>` : ""}`;
}

// ---------- Runs ----------

const runName = (r) => r.title || (r.picking ? "Choosing the next Order" : r.ordinal);

/** From when to when. A time that names its day takes a line of its own, as the two do not fit in one. */
function span(from, to) {
  const dated = `${from}${to}`.includes(" ");
  return dated ? `<span class="from">${esc(from || "?")} →</span> ${esc(to || "?")}` : `${esc(from || "?")} → ${esc(to || "?")}`;
}

function renderRunRow(r) {
  return `<li><a class="rrow" href="${esc(runHref(r.id))}"><span class="r-id">${esc(r.id)}</span><span class="r-state">${runStamp(r)}</span><span class="r-title">${esc(runName(r))}</span><span class="r-order">${r.item === null ? "" : `#${esc(r.item)}`}</span><span class="r-seat">${r.seatId ? esc(seatLabel(r.seatId)) : ""}</span><span class="r-time">${span(r.startText, r.endText || (isLive(r) ? "now" : ""))}</span><span class="go" aria-hidden="true">→</span></a></li>`;
}

/** Which Runs the list has, and how many there are: a short list must not read as the whole history. */
function runsCovered(vm) {
  const window = vm.window ? `the last ${formatSpan(vm.window.minutes * 60000)}` : "the data's time window";
  if (!vm.listsOlderRuns) return `Runs seen in ${window}.${vm.runsTotal === null ? "" : ` SIA has started ${vm.runsTotal} in all.`}`;
  if (vm.runsTotal === 0 || vm.records === "none") return "SIA has started no Run yet.";
  if (vm.runsTotal === null) return "The newest Runs on record; how many there were in all is not known.";
  if (vm.runsTotal === 1) return "The only Run SIA has started.";
  return vm.runs.length < vm.runsTotal ? `The newest ${vm.runs.length} of the ${vm.runsTotal} Runs SIA has started.` : `All ${vm.runsTotal} Runs SIA has started.`;
}

/** No Run in the data, and the data has a gap: there may be some all the same. */
const runsUnknown = (vm) => vm.gap && !vm.runs.length;

export const renderRunsFigures = (vm) => figure(runsUnknown(vm) ? null : vm.runs.length, "listed here") + figure(vm.runsTotal, "started in all");

/** How many Runs the list shows at first, and how many more each click adds. */
export const RUNS_FIRST = 12;
export const RUNS_MORE = 30;

export const renderRunsCount = (vm, list, shown) => {
  if (runsUnknown(vm)) return "";
  const { length } = list.items;
  return `${length} ${length === 1 ? "Run" : "Runs"}${length === list.total ? "" : ` of ${list.total}`}${length > shown ? ` · showing ${shown}` : ""}`;
};

/** The Seat and the Agency to narrow the list to; one that has nothing to choose is left out. */
export function renderRunPicks({ seats, agencies }, find) {
  const pick = (key, all, values) => {
    const chosen = find[key];
    const options = chosen && !values.includes(chosen) ? [...values, chosen] : values;
    if (options.length < 2 && !chosen) return "";
    return `<select id="runs-${key}" data-find="${key}" aria-label="${key === "seat" ? "Seat" : "Agency"}"><option value="">${all}</option>${options.map((v) => `<option value="${esc(v)}"${v === chosen ? " selected" : ""}>${esc(v)}</option>`).join("")}</select>`;
  };
  return pick("seat", "All Seats", seats) + pick("agency", "All Agencies", agencies);
}

export function renderRuns(vm, list, shown = RUNS_FIRST) {
  if (runsUnknown(vm)) return unknownList(vm, "Runs");
  const chips = list.tabs.map((t) => `<a class="chip" href="${esc(routeHref({ page: "runs", show: t.key }))}"${t.on ? ' aria-current="page"' : ""}>${esc(t.label)}<span class="n">${t.count}</span></a>`).join("");
  const nav = `<nav class="chips runs-chips" aria-label="Runs by state">${chips}</nav>`;
  const about = `<p class="hint note">${esc(runsCovered(vm))}</p>`;
  if (list.items.length) {
    const head = `<div class="runs-head" aria-hidden="true"><span>Run</span><span>State</span><span>Title</span><span>Order</span><span>Seat</span><span>Time</span></div>`;
    const left = list.items.length - shown;
    const more = left > 0 ? `<p class="more"><button type="button" class="btn" data-more="${shown}">Show ${Math.min(RUNS_MORE, left)} more of ${list.items.length}</button></p>` : "";
    return `${nav}${head}<ul>${list.items.slice(0, shown).map(renderRunRow).join("")}</ul>${more}${about}`;
  }
  const none = list.total
    ? empty("No Run matches.", `None of the ${list.total} under “${esc(list.label)}” matches what you look for.`)
    : list.show === ""
    ? empty("No Runs here yet.", 'A Run is one Order on its way through the factory. Ask for something on <a href="#/">Home</a> and approve the Order; its Run is then listed here.')
    : empty(`No Runs under “${list.label}”.`, 'See <a href="#/runs">all work</a>.');
  return `${nav}${none}${about}`;
}

// ---------- one Run ----------

const STEP_STATES = { failed: ["failed", "✕"], stopped: ["thick", "❚❚"], back: ["", "←"] };

/** One visit to a Station. What became of the work is said when it did not simply go on from there. */
function renderVisit(s, i) {
  const [tone, mark] = !s.open ? ["", ""] : s.state === "wait" && !s.stateLabel ? ["act", "◐"] : ["solid", "●"];
  const name = stamp(s.label || "Unknown", toneOf(tone, s.known), mark);
  const said = Object.hasOwn(STEP_STATES, s.state) && s.stateLabel ? stamp(s.stateLabel, ...STEP_STATES[s.state]) : "";
  const note = said || s.backFrom ? `<span class="st-note">${said}${s.backFrom ? `<span class="hint">back from ${esc(s.backFrom)}</span>` : ""}</span>` : "";
  return `<li class="station"><span class="st-n">${pad2(i + 1)}</span><span class="st-name">${name}</span><span class="st-time">${span(s.startText, s.open ? "now" : s.endText)}</span>${stationBar(s)}<span class="st-dur">${esc(s.durationText)}</span>${note}</li>`;
}

/** Every visit in the order it happened, then the Stations that the records show no visit to, and why. */
function renderStations(run, flow) {
  const missing = flow.nodes.filter((s) => s.state === "none").map((s) => `<li class="station is-off"><span class="st-n" aria-hidden="true">·</span><span class="st-name">${esc(s.label)}</span>${stamp(s.stateLabel, "dash")}</li>`).join("");
  const visits = flow.steps.map(renderVisit).join("");
  const none = visits ? "" : empty("No Station records.", "Each Station the Run enters is listed here with its time.");
  const back = flow.returns.map((r) => `${r.from} to ${r.to} ${times(r.count)}`).join(", ");
  const about = run.picking
    ? "A picking Run chooses which Order comes next. It delivers nothing itself."
    : back && `The work went back: ${back}. That is normal: a Station sends work back until it passes.`;
  return `${subHead("Stations", visits ? `${flow.steps.length} in order` : "")}${none}${visits || !run.picking ? `<ol>${visits}${missing}</ol>` : ""}${about ? `<p class="hint note">${esc(about)}</p>` : ""}`;
}

/** What waits for the person on this Run. The controls are on Needs you; this is the way there. */
function renderRunWaits(run, panel) {
  const here = (panel?.inbox?.items ?? []).filter((it) => it.run === run.id).length;
  const can = (panel?.runs ?? []).find((r) => r.id === run.id);
  if (!here && !can) return "";
  const says = here ? `${here === 1 ? "1 item waits" : `${here} items wait`} on this Run.` : can.why === "stopped" ? "This Run is stopped. You can resume it or abandon it." : "All its answers are in, so this Run can go on.";
  return `<section>${subHead(here ? "Waiting on you" : can.why === "stopped" ? "Stopped" : "All answers in")}<div class="side-panel"><p class="note">${says}</p><a class="btn primary" href="#/needs">Go to Needs you <span aria-hidden="true">→</span></a></div></section>`;
}

const RELATED_MAX = 10;

/** What the records say about this Run besides its Stations: what it delivered, what was decided on its Order, and the Order's other Runs. */
function renderRecord(vm, run) {
  // Two projects may both have an Order of this number, and a decision does not say which project it is about
  const sameNumber = run.item === null ? [] : vm.runs.filter((r) => r.item === run.item);
  const clear = sameNumber.every((r) => r.agency === run.agency);
  const about = run.item === null ? null : new RegExp(`^#${run.item}(?!\\d)`);
  const delivered = vm.deliverables.all.filter((d) => d.run === run.id).map((d) => `<li>${stamp("Delivered", "solid", "✓")} <b class="rel-no">${esc(deliverableName(d))}</b><span class="rel-time">${esc(d.at ?? "time unknown")}</span><p>${esc(d.summary || "No summary is recorded.")}</p></li>`);
  const decided = about && clear ? vm.decisions.items.filter((d) => about.test(d.subject)).map((d) => `<li>${decisionStamp(d)} <span class="rel-time">${esc(d.at ?? "time unknown")}</span><p>${esc(d.subject)}</p>${d.reason ? `<p class="reason">${esc(d.reason)}</p>` : ""}</li>`) : [];
  const record = [...delivered, ...decided];
  const others = sameNumber.filter((r) => r.id !== run.id && r.agency === run.agency);
  const otherRows = others.slice(0, RELATED_MAX).map((r) => `<li>${runStamp(r)} <a class="link mono" href="${esc(runHref(r.id))}">${esc(r.id)}</a> <span class="rel-time">${esc(r.startText)}</span></li>`);
  const more = others.length - otherRows.length;
  return (record.length ? `<section>${subHead("On the record", run.item === null ? "this Run" : `Order #${esc(run.item)}`)}<ul class="related">${record.join("")}</ul></section>` : "") +
    (others.length ? `<section>${subHead("Other Runs of the Order", `${others.length} listed`)}<ul class="related">${otherRows.join("")}</ul>${more > 0 ? `<p class="hint note">${more} more not listed.</p>` : ""}</section>` : "");
}

/** Letters a title takes in the big type; a Chinese one is as wide as two others. */
const titleWidth = (text) => [...text].reduce((n, c) => n + (/[\u2e80-\uffef]/.test(c) ? 2 : 1), 0);
const TITLE_BIG = 60;

const headTitle = (text, id) => `<h1 class="run-title${titleWidth(text) > TITLE_BIG ? " is-long" : ""}" id="${id}" tabindex="-1">${esc(text)}</h1>`;
const crumbs = (page, label, here) => `<nav class="crumb" aria-label="Breadcrumb"><a href="${routeHref({ page })}"><span aria-hidden="true">←</span> ${label}</a><span aria-hidden="true">/</span><span class="crumb-id mono">${esc(here)}</span></nav>`;
const fact = (name, value) => (value ? `<div><dt>${name}</dt><dd>${value}</dd></div>` : "");

/** The page of one Run. `panel` is the "Waiting on you" list, or null before there is one. */
export function renderRun(vm, id, panel = null) {
  const crumb = crumbs("runs", "Runs", id);
  const title = (text) => headTitle(text, "run-title");
  const run = vm.runs.find((r) => r.id === id);
  if (!run) {
    if (runsUnknown(vm)) return `${crumb}<header class="run-head">${title(`Run ${id}`)}</header>${unknownList(vm, "Runs")}`;
    const kept = vm.listsOlderRuns ? `keeps the newest ${vm.runs.length} Runs` : `keeps Runs seen in ${vm.window ? `the last ${formatSpan(vm.window.minutes * 60000)}` : "its time window"}`;
    return `${crumb}<header class="run-head">${title(`Run ${id}`)}</header>${empty("This Run is not in the current data.", `The data ${esc(kept)}. An older Run's work may still be listed under <a href="#/results">Results</a>.`)}`;
  }
  const order = run.ref.url ? `<a href="${esc(run.ref.url)}" target="_blank" rel="noopener noreferrer">${esc(run.order || "Open")}</a>` : esc(run.order);
  const link = deliveredLink(run);
  const facts = `<dl class="facts">${fact("Order", order)}${fact("Agency", run.agency && `<a href="${esc(projectHref(run.agency))}">${esc(run.agency)}</a>`)}${fact("Seat", esc(run.seat))}${fact("Line", esc(run.line))}${fact("Started", esc(run.startedAt ?? ""))}${fact("Ended", esc(run.endedAt ?? (isLive(run) ? "still going" : "")))}${fact(run.endText ? "Took" : "So far", esc(run.totalText ?? ""))}${fact("Delivered", link)}</dl>`;
  const result = run.result ? `<p class="result">${esc(run.result)}</p>` : run.endText ? empty(link ? "No words on the result are recorded." : "No result is recorded.") : empty("No result yet.", "What the Run delivers, or why it stopped, shows here when it ends.");
  const typed = panel?.home?.sia && /\bsia status\b/.test(run.result) ? `<p class="hint note">${typedSia("the result", panel.home.sia)}</p>` : "";
  const beside = renderRunWaits(run, panel) + renderRecord(vm, run);
  const line = lineOfRun(run, vm.lines);
  const on = line && runOnLine(run, line);
  const way = on ? `<section>${subHead("On its Line", `<a href="#/lines">${esc(run.line)} <span aria-hidden="true">→</span></a>`)}${on.says ? `<p class="note">${esc(on.says)}</p>` : ""}${renderWay(on.cells, "The Stations of this Run's Line, in order")}</section>` : "";
  return `${crumb}<header class="run-head"><p class="run-top">${runStamp(run)}<span class="run-id">${esc(run.id)}</span></p>${title(runName(run))}${facts}</header>${way}<div class="columns"><div><section>${renderStations(run, on?.flow ?? runFlow(run, vm.line))}</section><section>${subHead("Result")}${result}${typed}</section></div>${beside ? `<aside>${beside}</aside>` : ""}</div>`;
}

// ---------- Projects ----------

const treesText = (n) => `${n} ${n === 1 ? "worktree" : "worktrees"}`;

export const renderProjectsFigures = (vm) => (projectsKnown(vm) ? figure(vm.projects.length, vm.projects.length === 1 ? "project" : "projects") : figure(null, "projects")) + figure(countOf(projectList(vm).reduce((n, p) => n + p.open.length, 0), vm.gap), "worktrees in use");

const STATE_WORDS = { running: "at work", waiting: "waiting", stopped: "stopped" };

function renderProjectRow({ name, label, open }) {
  const states = Object.entries(STATE_WORDS).map(([state, words]) => [open.filter((r) => r.state === state), words]).filter(([runs]) => runs.length);
  const now = states.length ? states.map(([runs, words]) => runStamp({ state: runs[0].state, stateLabel: `${runs.length} ${words}` })).join("") : stamp("Nothing in work", "dash");
  return `<li><a class="prow" href="${esc(projectHref(name))}"><span class="prow-name">${esc(label)}</span><span class="prow-now">${now}</span><span class="go" aria-hidden="true">→</span></a></li>`;
}

/** All projects. `home` is the SIA home as the server knows it, or null. */
export function renderProjects(vm, home = null) {
  if (!projectsKnown(vm)) return unknownList(vm, "projects");
  const projects = projectList(vm);
  const connect = connectProject(home?.local ?? true);
  const how = `${esc(connect.text)}<code class="command">${esc(connect.command)}</code>`;
  const typed = home?.sia ? `<p class="hint note">${typedSia("this page", home.sia)}</p>` : "";
  const list = projects.length ? `<ul>${projects.map(renderProjectRow).join("")}</ul>` : "";
  return vm.projects.length ? `${list}<p class="hint note"><b>Add a project.</b> ${how}</p>${typed}` : `${list}${empty("No project yet.", `A project is a folder of yours that SIA works on, such as an app you are making. ${how}`)}${typed}`;
}

/** A folder that one click copies, whole: the text beside the button is what is copied. */
const folderPath = (folder, of) => `<p class="path"><code>${esc(folder)}</code><button type="button" class="btn small" data-copy="${esc(folder)}">Copy folder<span class="sr"> of ${esc(of)}</span></button></p>`;

const HOW = { M: "Changed", A: "New", D: "Deleted" };
const FILES_FIRST = 4;

function renderFile([how, path]) {
  const [folder, name] = splitPath(path);
  return `<li><span class="file-how">${esc(HOW[how] ?? how)}</span><span class="mono">${esc(folder)}<b>${esc(name)}</b></span></li>`;
}

/** The files of one worktree: how many changed, the first few, and the others one click away. `open` has the Runs whose others are shown. */
function renderFiles(run, files, open) {
  const { list, count } = files;
  const rest = list.slice(FILES_FIRST);
  const untold = count - list.length;
  const others = rest.length ? `<details data-files="${esc(run.id)}"${open.has(run.id) ? " open" : ""}><summary data-spot="files-${esc(run.id)}">${count - FILES_FIRST} more</summary><ul class="files">${rest.map(renderFile).join("")}</ul>${untold > 0 ? `<p class="hint">And ${untold} more, not listed here.</p>` : ""}</details>` : "";
  return `<p class="tree-count">${esc(filesText(files))}</p>${list.length ? `<ul class="files">${list.slice(0, FILES_FIRST).map(renderFile).join("")}</ul>` : ""}${others}`;
}

/** "from main at 3fa9c2e", or the version that SIA changes when it works on itself. */
function startText(from) {
  if (!from) return "";
  if (from.version !== undefined) return `From SIA's version <b class="mono">${esc(from.version)}</b>`;
  return `From ${from.branch ? `<b class="mono">${esc(from.branch)}</b>` : "a branch that is not recorded"}${from.commit ? ` at <span class="mono">${esc(from.commit.slice(0, 7))}</span>` : from.commit === null ? ", which had no commit yet" : ""}`;
}

/** One of SIA's worktrees. The Run comes from the data; its folder and files from the last look, which may not have it yet. */
function renderTree(run, look, panel, open) {
  const seen = look.runs.find((x) => x.run === run.id);
  const { text, since } = doing(run, panel);
  const state = text === "All answers in" ? kindStamp(text) : runStamp({ state: run.state, stateLabel: text });
  const go = run.state === "waiting" || run.state === "stopped" ? `<a class="link" href="#/needs" data-spot="needs-${esc(run.id)}">Go to Needs you</a>` : "";
  const top = `<p class="tree-top">${state}${since ? `<span class="tree-since">for ${esc(since)}</span>` : ""}${go}<span class="tree-id">${dots([`<a class="link" href="${esc(runHref(run.id))}" data-spot="run-${esc(run.id)}">${esc(run.id)}</a>`, esc(run.order)])}</span></p>`;
  const start = startText(seen?.from);
  const files = seen?.files ? renderFiles(run, seen.files, open) : look.state === "none" ? "" : `<p class="hint">${esc(seen?.problem ?? (look.state === "lost" ? "Its files are not known." : "Its files are being read."))}</p>`;
  return `<li class="tree">${top}<div><h3 class="tree-title"><a href="${esc(runHref(run.id))}" data-spot="title-${esc(run.id)}">${esc(runName(run))}</a></h3>${start ? `<p class="tree-from">${start}</p>` : ""}</div><div>${files}${seen?.folder ? folderPath(seen.folder, run.id) : ""}</div></li>`;
}

const ABOUT_TREES = "A worktree is a separate copy of the project. SIA makes one for each Order it works on, so your own folder stays as it is.";

function renderTrees(vm, name, look, panel, open) {
  const runs = openRuns(vm.runs, name);
  const shown = runs.slice(0, WORKTREES_MAX);
  const head = subHead("Worktrees", runs.length ? `${countOf(runs.length, vm.gap)} in use` : "");
  const lost = look.state === "lost" ? `<p class="err">The folders could not be read just now: ${esc(look.problem)}.${look.runs.length || look.own ? " What is shown of them is from the last time." : ""}</p>` : "";
  if (!runs.length) {
    return head + lost + (vm.gap ? unknownList(vm, "worktrees") : empty("Nothing is being worked on right now.", `${ABOUT_TREES} Each is listed here while SIA works in it: what it is for, how far it is and which files it changed. To see one, ask for something on <a href="#/">Home</a> and approve the Order.`));
  }
  const more = runs.length > shown.length ? `<p class="hint note">${runs.length - shown.length} more ${runs.length - shown.length === 1 ? "is" : "are"} in use. <a href="#/runs" data-spot="all-runs">All Runs</a></p>` : "";
  const care = shown.some((r) => look.runs.some((x) => x.run === r.id && x.folder)) ? `<p class="hint note">Agents write in these folders. Read what is there, but start nothing in them, and no git either: that could run an agent's program as you.</p>` : "";
  const none = look.state === "none" ? " Their folders and files are shown only on the computer that SIA runs on." : "";
  return `${head}${lost}<ul>${shown.map((r) => renderTree(r, look, panel, open)).join("")}</ul>${more}<p class="hint note">${ABOUT_TREES} When a Run is over, its worktree leaves this list, and <a href="#/runs" data-spot="runs">Runs</a> has what came of it.${none}</p>${care}`;
}

function renderOwnTree(tree, folder) {
  const { unsaved } = tree;
  const state = tree.gone ? stamp("Its folder is gone", "dash", "⊘") : stamp(unsavedText(tree), unsaved ? "thick" : unsaved === 0 ? "" : "dash", unsaved ? "◆" : unsaved === 0 ? "✓" : "?");
  const branch = tree.branch ? `<b class="mono">${esc(tree.branch)}</b>` : "On no branch";
  const commit = tree.commit ? dots([esc(tree.subject || "No commit message"), `<span class="mono">${esc(tree.commit.slice(0, 7))}</span>`, esc(formatDateTime(tree.at) ?? "")]) : "No commit yet";
  const name = tree.folder === folder ? "Your folder" : tree.folder.split("/").at(-1);
  return `<li class="tree"><p class="tree-top">${state}<span class="tree-id">${branch}</span></p><div><h3 class="tree-title">${esc(name)}</h3><p class="tree-from">${commit}</p></div><div>${folderPath(tree.folder, name)}</div></li>`;
}

/** The git worktrees of the person's own folder, or how to name that folder when this home does not record it. "" when nobody has looked yet. */
function renderOwn({ own, state }, name, home) {
  if (own === undefined && state === "lost") return `<section>${subHead("Your own worktrees")}${empty("Your own worktrees are not known.", "They are listed here, if this home knows your folder, once the folders can be read.")}</section>`;
  const command = name === SIA_ITSELF ? "" : `<code class="command">${esc(`sia project folder ${name} <your folder>`)}</code>`;
  const typed = command && home?.sia ? `<p class="hint note">${typedSia("this page", home.sia)}</p>` : "";
  if (own === null && command) return `<section>${subHead("Your own worktrees")}${empty("SIA does not know your own folder of this project.", `Name it in a terminal. The git worktrees that you made there are then listed here.${command}`)}${typed}</section>`;
  if (!own) return "";
  const { folder, trees, problem, more } = own;
  const head = subHead("Your own worktrees", trees.length ? `${trees.length + more} on this computer` : "");
  if (problem) {
    const another = folder && command ? ` To name another one, type in a terminal:${command}` : "";
    return `<section>${head}${empty("Your own folder could not be read.", `${esc(problem)}${folder ? ` SIA recorded it as <code>${esc(folder)}</code>.` : ""}${another}`)}${another && typed}</section>`;
  }
  const alone = trees.length === 1 && !more ? " There is only one here, your folder itself." : "";
  return `<section>${head}<ul>${trees.map((t) => renderOwnTree(t, folder)).join("")}</ul><p class="hint note">These are the git worktrees of the folder you connected.${alone}${more > 0 ? ` ${more} more ${more === 1 ? "is" : "are"} not listed.` : ""} SIA does not work in them.</p></section>`;
}

/** The page of one project. `look` is the last look at its folders, `panel` the "Waiting on you" list or null, `open` the Runs whose files are all shown, `home` as for renderProjects. */
export function renderProject(vm, name, look, panel = null, open = new Set(), home = null) {
  const crumb = crumbs("projects", "Projects", name);
  const label = projectLabel(name);
  const head = (more = "") => `<header class="run-head">${headTitle(label, "project-title")}${more}</header>`;
  if (name !== SIA_ITSELF && !vm.projects.includes(name)) return crumb + head() + (projectsKnown(vm) ? empty("This home has no project of that name.", 'See <a href="#/projects">all projects</a>.') : unknownList(vm, "projects"));
  const runs = vm.runs.filter((r) => r.agency === name && !r.picking);
  const line = vm.lines?.find((l) => l.agencies.includes(label));
  const newest = runs.reduce((a, b) => ((b.startMs ?? -Infinity) > (a?.startMs ?? -Infinity) ? b : a), runs[0]);
  const facts = `<dl class="facts">${fact("Newest Run", newest && `<a href="${esc(runHref(newest.id))}">${esc(newest.id)}</a> ${runStamp(newest)}`)}${fact("Line", line && `<a href="#/lines">${esc(line.label)}</a>`)}</dl>`;
  return `${crumb}${head(newest || line ? facts : "")}<section>${renderTrees(vm, name, look, panel, open)}</section>${renderOwn(look, name, home)}`;
}
