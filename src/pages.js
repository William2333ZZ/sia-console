// Pure functions: the icon bar, Home, the Runs list and the Run page. View models come from home.js, runs.js and waiting.js.
import { ICONS } from "./icons.js";
import { PAGES, routeHref, runHref } from "./route.js";
import { deliveredLink, empty, esc, kindBadge, runState, stationMark, stationShare, typedSia } from "./render.js";
import { formatSpan } from "./model.js";
import { runFlow } from "./runs.js";

const times = (n) => (n === 1 ? "once" : `${n} times`);
const dots = (parts) => parts.filter(Boolean).join('<span aria-hidden="true"> · </span>');

/** The badge says how many things wait; "!" when that is not known, so silence is never mistaken for "nothing"; "3+" when only part of it is. */
function needsBadge(needs) {
  if (needs.state === "lost") return `<span class="badge" aria-hidden="true">!</span><span class="sr">, unknown</span>`;
  if (needs.count) return `<span class="badge num" aria-hidden="true">${needs.count > 99 ? "99+" : `${needs.count}${needs.problem ? "+" : ""}`}</span><span class="sr">, ${needs.problem ? "at least " : ""}${needs.count} waiting</span>`;
  return needs.problem ? `<span class="badge" aria-hidden="true">!</span><span class="sr">, could not be read in full</span>` : "";
}

export function renderNav(route, { needs, hasLines }) {
  const items = PAGES.filter((p) => p.id !== "lines" || hasLines || route.page === "lines").map(
    (p) =>
      `<li><a class="rail-item" href="${routeHref({ page: p.id })}"${p.id === route.page ? ' aria-current="page"' : ""}>${ICONS[p.id]}<span class="rail-label">${esc(p.label)}</span>${p.id === "needs" ? needsBadge(needs) : ""}</a></li>`,
  );
  return `<ul class="rail-list">${items.join("")}</ul>`;
}

// ---------- Home ----------

export function renderNow(now) {
  if (!now) return `<p class="now-line">Loading…</p>`;
  return `<p class="now-line now-${now.tone}" role="status"><i class="lamp" aria-hidden="true"></i><span class="now-text"><b>${esc(now.text)}</b><span class="now-why">${esc(now.why)}</span></span><a class="now-go" href="#/factory">Open Factory${ICONS.arrow}</a></p>`;
}

const HOME_NEEDS = 3;

/** What needs the person, in short, with the way to the page that has the controls. "" when it is not known. */
export function renderHomeNeeds(needs) {
  if (needs.state === "loading" || needs.state === "offline") return "";
  const go = (text) => `<a href="#/needs">${text}</a>`;
  if (needs.state === "lost") {
    const last = needs.count ? ` When it was last read, ${needs.count === 1 ? "1 thing waited" : `${needs.count} things waited`}.` : "";
    return `<p class="home-problem">What needs you is unknown: ${esc(needs.problem)}.${last} ${go("Open Needs you")}</p>`;
  }
  const problem = needs.problem ? `<p class="home-problem">${esc(needs.problem)} ${go("Open Needs you")}</p>` : "";
  const resumable = needs.resumable ? `<p class="muted small">${needs.resumable === 1 ? "1 Run is" : `${needs.resumable} Runs are`} stopped or ready to go on. ${go("Resume or abandon")}</p>` : "";
  if (!needs.count) {
    const quiet = needs.state === "setup" ? `<p class="muted small">The console cannot read what waits for you yet. ${go("See what it needs")}</p>` : problem || `<p class="muted small home-quiet">${ICONS.check}Nothing needs you right now.</p>`;
    return quiet + resumable;
  }
  const rows = needs.items.slice(0, HOME_NEEDS).map((i) => `<li><a class="need-row" href="#/needs">${kindBadge(i.kind)}<span class="need-text">${esc(i.text)}</span>${ICONS.arrow}</a></li>`).join("");
  const more = needs.count > HOME_NEEDS ? `<p class="small">${go(`See all ${needs.count}`)}</p>` : "";
  return `<section class="card"><div class="card-head"><h2>Needs you</h2><p class="muted small"><span class="num">${needs.count}</span> open</p></div><ul class="need-list">${rows}</ul>${more}${problem}${resumable}</section>`;
}

const STEP_WORDS = { done: "Done", next: "Do this next", todo: "Later" };

/** `home` is the SIA home as the server knows it; it says what to type where a step says `sia`. */
export function renderSteps(steps, home = null) {
  if (!steps) return "";
  const rows = steps
    .map((s, i) => {
      const mark = s.state === "done" ? ICONS.check : `<span class="num">${i + 1}</span>`;
      const command = s.command ? `<code class="step-command">${esc(s.command)}</code>` : "";
      return `<li class="step is-${s.state}"${s.state === "next" ? ' aria-current="step"' : ""}><span class="step-mark" aria-hidden="true">${mark}</span><div class="step-body"><p class="step-title"><b>${esc(s.title)}</b><span class="step-state">${STEP_WORDS[s.state]}</span></p><p class="muted small">${esc(s.text)}</p>${command}</div></li>`;
    })
    .join("");
  const done = steps.filter((s) => s.state === "done").length;
  return `<section class="card guide" aria-labelledby="guide-title"><div class="card-head"><h2 id="guide-title">Get your first Run going</h2><p class="muted small"><span class="num">${done}</span> of <span class="num">${steps.length}</span> done</p></div><ol class="steps">${rows}</ol>${home?.sia ? `<p class="muted small steps-typed">${typedSia("a step", home.sia)}</p>` : ""}</section>`;
}

// ---------- Runs ----------

const runName = (r) => r.title || (r.picking ? "Choosing the next Order" : r.ordinal);
const orderText = (r) => (r.item === null ? "" : `Order <span class="mono">#${esc(r.item)}</span>`);

function renderRunRow(r) {
  const meta = dots([`<span class="mono">${esc(r.id)}</span>`, orderText(r), esc(r.agency), esc(r.seat)]);
  return `<li><a class="run-row" href="${esc(runHref(r.id))}"><span class="run-main"><b class="run-title">${esc(runName(r))}</b><span class="run-meta">${meta}</span></span>${runState(r)}<span class="run-share">${r.stations.length ? stationShare(r.stations) : ""}</span><span class="run-took"><b class="num">${esc(r.totalText ?? "—")}</b><span class="muted small">${esc(r.startedAt ?? "")}</span></span></a></li>`;
}

/** Which Runs the list has, and how many there are: a short list must not read as the whole history. */
function runsCovered(vm) {
  const span = vm.window ? `the last ${formatSpan(vm.window.minutes * 60000)}` : "the data's time window";
  if (!vm.listsOlderRuns) return `Runs seen in ${span}.${vm.runsTotal === null ? "" : ` SIA has started ${vm.runsTotal} in all.`}`;
  if (vm.runsTotal === 0 || vm.records === "none") return "SIA has started no Run yet.";
  if (vm.runsTotal === null) return "The newest Runs on record; how many there were in all is not known.";
  if (vm.runsTotal === 1) return "The only Run SIA has started.";
  return vm.runs.length < vm.runsTotal ? `The newest ${vm.runs.length} of the ${vm.runsTotal} Runs SIA has started.` : `All ${vm.runsTotal} Runs SIA has started.`;
}

export function renderRuns(vm, list) {
  const tabs = list.tabs.map((t) => `<li><a class="tab" href="${esc(routeHref({ page: "runs", show: t.key }))}"${t.on ? ' aria-current="page"' : ""}>${esc(t.label)}<span class="num tab-n">${t.count}</span></a></li>`).join("");
  const about = `<p class="muted small runs-about">${esc(runsCovered(vm))}</p>`;
  const nav = `<nav aria-label="Runs by state"><ul class="tabs">${tabs}</ul></nav>`;
  if (list.items.length) return `${nav}<ul class="card run-list">${list.items.map(renderRunRow).join("")}</ul>${about}`;
  const none = vm.records === "unreadable"
    ? empty("The Runs are unknown.", "SIA's records could not be read. That does not mean that there are none.")
    : list.show === ""
    ? empty("No Runs here yet.", 'A Run is one Order on its way through the factory. Ask for something on <a href="#/">Home</a> and approve the Order; its Run is then listed here.')
    : empty(`No Runs under “${list.label}”.`, 'See <a href="#/runs">all work</a>.');
  return `${nav}<div class="card">${none}</div>${about}`;
}

// ---------- one Run ----------

const NODE_ICONS = { now: '<i class="beat" aria-hidden="true"></i>', wait: ICONS.person, done: ICONS.check, failed: ICONS.alert, stopped: ICONS.pause, back: ICONS.returned, seen: ICONS.doing, none: ICONS.todo };
/** More Stations than this do not fit in one row and stay a list. */
const ROW_MAX = 6;

function renderFlow(flow) {
  const nodes = flow.nodes
    .map((s, i) => {
      const time = s.ms === null ? "" : `<span class="node-time num">${esc(formatSpan(s.ms))}</span>`;
      const visits = s.visits > 1 ? `<span class="muted small">in ${s.visits} visits</span>` : s.startText ? `<span class="muted small">from <span class="num">${esc(s.startText)}</span></span>` : "";
      return `<li class="node is-${s.state}">${i ? `<i class="node-arrow" aria-hidden="true">${ICONS.arrow}</i>` : ""}<p class="node-name">${stationMark(s)}<b>${esc(s.label)}</b></p><p class="node-state">${NODE_ICONS[s.state]}<span>${esc(s.stateLabel)}</span></p><p class="node-took">${time}${visits}</p></li>`;
    })
    .join("");
  // Shorter ways back lie closer to the row, so that the lines do not cross
  const back = flow.returns
    .slice()
    .sort((a, b) => a.fromAt - a.toAt - (b.fromAt - b.toAt))
    .map((r, i) => `<li class="return" style="--first:${r.toAt + 1};--last:${r.fromAt + 2};--span:${r.fromAt - r.toAt + 1};--level:${i + 1}"><span>${ICONS.returned}<span><span class="return-from">${esc(r.from)}: </span>back to ${esc(r.to)}, ${times(r.count)}</span></span></li>`)
    .join("");
  const row = flow.nodes.length <= ROW_MAX ? " is-row" : "";
  return `<div class="flow${row}" style="--nodes:${flow.nodes.length}"><ol class="nodes">${nodes}</ol>${back ? `<ul class="returns" aria-label="Work sent back" style="--levels:${flow.returns.length}">${back}</ul>` : ""}</div>`;
}

function renderSteplist(flow) {
  const rows = flow.steps
    .map((s) => `<li>${stationMark(s)}<span class="visit-what"><b>${esc(s.label || "Unknown")}</b>${s.backFrom ? `<span class="visit-back">${ICONS.returned}back from ${esc(s.backFrom)}</span>` : ""}</span><span class="num muted">${esc(s.startText || "?")} – ${s.open ? "now" : esc(s.endText || "?")}</span><b class="num">${esc(s.durationText)}</b></li>`)
    .join("");
  return `<ol class="visits">${rows}</ol>`;
}

/** The page of one Run. `line` is the Line pack when the data has one. */
export function renderRun(vm, id) {
  const back = `<p><a class="back" href="#/runs">${ICONS.back}All Runs</a></p>`;
  const run = vm.runs.find((r) => r.id === id);
  if (!run) {
    const kept = vm.listsOlderRuns ? `keeps the newest ${vm.runs.length} Runs` : `keeps Runs seen in ${vm.window ? `the last ${formatSpan(vm.window.minutes * 60000)}` : "its time window"}`;
    return `${back}<h1 id="run-title" tabindex="-1">Run <span class="mono">${esc(id)}</span></h1><div class="card">${empty("This Run is not in the current data.", `The data ${esc(kept)}. An older Run's work may still be listed under <a href="#/results">Results</a>.`)}</div>`;
  }
  const flow = runFlow(run, vm.line);
  const order = run.ref.url ? `<a href="${esc(run.ref.url)}" target="_blank" rel="noopener noreferrer">${run.item === null ? "Open" : `#${esc(run.item)}`}</a>` : run.item !== null ? `<span class="mono">#${esc(run.item)}</span>` : "";
  const fact = (name, value) => (value ? `<div class="fact"><dt>${name}</dt><dd>${value}</dd></div>` : "");
  const facts = `<dl class="facts">${fact("State", runState(run))}${fact("Order", order)}${fact("Started", esc(run.startedAt ?? ""))}${fact("Ended", esc(run.endedAt ?? ""))}${fact(run.endText ? "Took" : "So far", esc(run.totalText ?? ""))}${fact("Seat", esc(run.seat))}${fact("Agency", esc(run.agency))}${fact("Line", esc(run.line))}</dl>`;
  const about = run.picking
    ? "A picking Run chooses which Order comes next. It delivers nothing itself."
    : flow.returnCount
      ? `The work went back ${times(flow.returnCount)}. That is normal: a Station sends work back until it passes.`
      : "";
  const aside = flow.aside.map((a) => `<p class="muted small">${esc(a.label)}: <span class="num">${esc(formatSpan(a.ms))}</span>${a.count > 1 ? `, ${times(a.count)}` : ""}</p>`).join("");
  const stations = run.stations.length || !run.picking ? renderFlow(flow) : "";
  const link = deliveredLink(run);
  const result = run.result || link
    ? `${run.result ? `<p class="run-result">${esc(run.result)}</p>` : ""}${link ? `<p>${link}</p>` : ""}`
    : run.endText ? empty("No result is recorded.") : empty("No result yet.", "What the Run delivers, or why it stopped, shows here when it ends.");
  const steps = run.stations.length ? renderSteplist(flow) : empty("No Station records.", "Each Station the Run enters is listed here with its time.");
  return `${back}<header class="page-head"><h1 id="run-title" tabindex="-1">${esc(runName(run))}</h1><p class="page-about"><span class="mono">${esc(run.id)}</span></p></header>${facts}<section class="card" aria-labelledby="flow-title"><div class="card-head"><h2 id="flow-title">Stations</h2></div>${stations}${about ? `<p class="small">${about}</p>` : ""}${aside}</section><section class="card" aria-labelledby="result-title"><div class="card-head"><h2 id="result-title">Result</h2></div>${result}</section><section class="card" aria-labelledby="steps-title"><div class="card-head"><h2 id="steps-title">Step by step</h2><p class="muted small">Oldest first</p></div>${steps}</section>`;
}

// ---------- Lines ----------

export const renderNoLines = () => `<div class="card">${empty("No Line to show.", "A Line is a set of Stations made for one kind of work. When a project of yours brings its own Line, its Stations and what each waits for show here.")}</div>`;
