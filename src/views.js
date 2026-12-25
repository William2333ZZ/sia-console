// The views: pure functions from the state to HTML. Each gives { title, sub, tools, body, bottom, back }, and src/shell.js puts them into the window.
// `ui` is what only this window knows: what is open, typed words, how wide it is.
import { needsYou, working, queued, suggested, done, news, progress, stepsOf, workOf } from "./work.js";
import { esc, inline, many, link, find, project, on, ago, age, day, clock, when, icon, state, wordOf, halted, plain, asks, isAsked, goalWords, NO_REASON, lineOf, stepNow, nowDoing, reports, agentName, timing, treeOf, mergesSay, levelName, levelSays, signed, signedItem, attrs, button, moveButton, more, hint, typed, moveSays, workRow, issueRow, cut, fold, headline, dots, md } from "./parts.js";
import { kindOf, movesOf, may, brief, sameText, saysMore, settles, onward, decisionOn, linesName, sia } from "./buttons.js";
import { SIA_ITSELF } from "./projects.js";

const sec = (title, inside, { act = "", kind = "", note = "" } = {}) => (title && inside ? `<section class="sec ${kind}" data-key="s${title.replace(/\W/g, "")}"><header><h2 tabindex="-1">${title}</h2>${note ? `<small>${note}</small>` : ""}${act}</header>${inside}</section>` : "");
const list = (rows, kind = "") => (rows.length ? `<ul class="rows ${kind}">${rows.join("")}</ul>` : "");
const lower = (text) => text.charAt(0).toLowerCase() + text.slice(1);

/** What the page has read. Until then nothing of it is known, and an empty list would say the opposite. */
const isRead = (s) => s.asOf !== null;
/** The home has a project that is not SIA itself. */
export const hasProject = (s) => s.projects.some((p) => p.id !== SIA_ITSELF);

// ---- Today: what waits, what happened, what goes on.
/** A part of the sentence under the title. It leads to the place on the page that it tells of. */
const jump = (to, words) => `<button type="button" class="jump" data-do="jump" data-to="${esc(to)}">${words}</button>`;
export function today(s, ui) {
  if (!isRead(s)) return unread(s, "Today");
  if (!hasProject(s) && !s.issues.length && !s.home?.viewOnly) return firstUse(s);
  const needs = needsYou(s), n = news(s), going = working(s), alone = n.decided.length, last = s.settings.lastVisit;
  const all = needs.length > 1 ? button(`Go Through ${needs.length === 2 ? "Both" : `All ${needs.length}`}`, "settle", { kind: "solid", tip: "Decide one after the other", key: "S" }) : "";
  const from = `Since ${when(s, last)}`, older = needs.length && needs.every((i) => i.since !== null && i.since < last) ? ` ${jump("sWaitingforYou", "What waits for you")} is older.` : "";
  const facts = [n.finished.length && jump("sAlsoNew", `${n.finished.length} finished`), n.failed.length && jump(n.failed[0].key, `${n.failed.length} did not work`), alone && jump("sDecidedbySIAAlone", `${alone} decided by SIA`)].filter(Boolean).join(", ");
  const sub = n.finished.length || n.failed.length ? `${from}: ${facts}.` : `${alone ? `${from}, SIA ${jump("sDecidedbySIAAlone", `decided ${many(alone, "thing")} alone`)}.` : `Nothing new ${lower(from)}.`}${older}`;
  return { title: "Today", sub: last ? sub : "", body: `<div class="cols today"><div class="head">
    ${needs.length ? sec("Waiting for You", `<ul class="rows box">${cut(ui, "waits", needs.map((i) => waitRow(s, ui, i)), 6)}</ul>`, { kind: "waiting", act: all }) : calm(s, going)}
    ${hasProject(s) || s.home?.viewOnly ? "" : sec("Connect a Project", `<div class="invite">${connectSays(s)}</div>`)}</div>
    <aside>${happened(s, ui, n)}</aside>
    <div class="tail">${sec(going.length ? "In Work" : "Projects", s.projects.map((p) => standing(s, p)).join(""), { kind: "inwork", note: going.length ? "" : "Nothing is in work" })}</div></div>` };
}

const NTH = ["first", "second", "third", "fourth"];
/** One thing that waits. Its answers stand in the row when the row shows all that they depend on (`brief`). Else the row says the start, and the issue is opened to answer. Choices that are long stand below the text. */
function waitRow(s, ui, i) {
  const k = i.need.kind, q = i.need, m = movesOf(s, i), choices = k === "question" && brief(i) ? m.answers.filter((a) => a.text) : [], here = choices.length > 0;
  const long = choices.length > 2 || choices.some((a) => a.label.length > 28), open = "Look at It";
  const small = ui.room === "phone", about = isAsked(i), says = about ? i.title : headline(asks(i), here || k === "question" ? 160 : { mac: 150, pad: 110, phone: 70 }[ui.room]);
  const acts = choices.map((a) => moveButton(i, a, { row: true })).join("") || (small ? "" : `<a class="btn" href="${link(i)}" aria-label="${open}: ${esc(i.title)}">${open}</a>`); // on a phone the row itself opens it, so it needs no button for that
  const reason = headline(plain(q.why), here ? 160 : 0), leans = here && q.lean ? `SIA would take ${choices.length > 2 ? `the ${NTH[choices.findIndex((a) => a.lean)] ?? "one it marks"}` : `“${q.lean}”`}.` : "";
  const under = moveSays(i) || (k === "question" ? [about && asks(i), leans, reason, i.unsure].filter(Boolean).join(" ") : i.unsure || (k === "review" ? evidence(i) : ""));
  const since = small ? age(s, i.since) : ago(s, i.since);
  return `<li class="row wait ${k} ${long ? "long" : ""} ${here ? "whole" : ""}" ${attrs(i)}>${icon(k, `k-${k}`)}
    <a class="main" href="${link(i)}"><small class="meta"><b class="k-${k}">${wordOf(i)}</b> ${says === i.title || small ? "" : `<em>${inline(i.title)}</em> `}<span>${[esc(project(s, i.project).name), since].filter(Boolean).join(", ")}</span></small><span class="q">${inline(says)}</span>
      ${small && says !== i.title ? `<small class="under one">${inline(i.title)}</small>` : ""}${under ? `<small class="under">${inline(under)}</small>` : ""}</a>
    ${acts ? `<span class="acts">${acts}</span>` : icon("go", "goto")}</li>`;
}
/** What speaks against a finished change and then what speaks for it, in one line. What was not recorded is not claimed. */
export function evidence(i) {
  const { tests: t = null, care = null } = i.result ?? {}, says = [i.touches && `touches ${i.touches}`, care && "something is left open", t && (t.failed ? `${t.failed} tests failed` : `${t.failed === 0 ? "all " : ""}${t.passed} tests passed`), i.review && "the reviewer agreed"].filter(Boolean).join(", ");
  return [says && `${says.charAt(0).toUpperCase() + says.slice(1)}.`, !t && "No tests on record.", t && care === null && "What is left open is not on record."].filter(Boolean).join(" ");
}

/** How a project stands: its goal, and who works on what. */
function standing(s, p) {
  const going = working(s, p.id), next = queued(s, p.id)[0], waits = needsYou(s, p.id).length, ideas = suggested(s, p.id).length;
  const far = [waits && `${waits} ${waits === 1 ? "waits" : "wait"} for you`, ideas && many(ideas, "suggestion")].filter(Boolean).join(", ");
  return `<section class="group" data-key="${esc(p.id)}" data-glide="g${esc(p.id)}"><header><h3><a href="#/p/${esc(p.id)}">${esc(p.name)}</a></h3><p>${goalWords(p)}</p><small class="met">${far}</small></header>
    ${going.length ? list(going.map((i) => workRow(s, i, { sym: false }))) : next || working(s).length ? `<p class="none">Nothing in work.${next ? ` Next is <a href="${link(next)}">${inline(next.title)}</a>, number ${next.rank} in line.` : ""}</p>` : ""}</section>`;
}

/** Nothing waits: what comes to an end next, or that one can ask for something. What could not be read is said above, and then nobody knows whether something waits. */
function calm(s, going) {
  const first = going[0], ends = first && (project(s, first.project).merges === "sia" && !first.touches ? "SIA puts it in by itself." : "You decide on it when it is finished.");
  const says = first ? `Nearest to its end is <a href="${link(first)}">${inline(first.title)}</a>. ${ends}` : s.projects.some((p) => may(p, "ask")) ? "Ask for something new, or start something that SIA suggested." : "";
  const blind = s.trouble.some((t) => t.what === "inbox");
  return `<section class="calm"><h2>${blind ? "Not Known What Waits for You" : "Nothing Waits for You"}</h2>${says ? `<p>${says}</p>` : ""}</section>`;
}

function happened(s, ui, n) {
  const line = (i, text) => `<li data-key="n${esc(i.key)}" data-glide="n${esc(i.key)}"><a href="${link(i)}">${inline(i.title)}</a><small>${text}</small></li>`;
  return `${decided(s, ui, s.decided, "alone")}${sec("Also New", n.finished.length || n.suggested.length ? `<ul class="news">${cut(ui, "finished", n.finished.map((i) => line(i, `Finished ${ago(s, i.doneAt)}, ${esc(project(s, i.project).name)}`)), 5)}
    ${n.suggested.length ? `<li data-key="ideas"><a href="#/next">${many(n.suggested.length, "new suggestion")} from SIA</a></li>` : ""}</ul>` : "")}`;
}
const NOT_ON_RECORD = "What SIA decided alone could not be read.";
const decided = (s, ui, all, key, name = true) => sec("Decided by SIA Alone", `<ul class="signeds">${cut(ui, key, all.map((d) => signedItem(s, ui, d, { name })), 4) || `<li class="none">${s.trouble.some((t) => t.what === "decided") ? NOT_ON_RECORD : "Nothing yet. What SIA decides without you stands here, signed, with the reason and the way back."}</li>`}</ul>`, { kind: "alone" });

// ---- Before there is something to show.
export const RESTART = "If you closed it, start it again and open the link that it prints. Each start has a link of its own, so this page then stays closed.";
/** Nothing was read yet. That says nothing about SIA, so the page says only that. */
export function unread(s, title) {
  const away = s.trouble.find((t) => t.what === "server");
  return { title, body: !away ? `<p class="intro" role="status">Reading what SIA is doing…</p>` : `<section class="calm"><h2>${inline(away.text)}</h2><p>${RESTART}</p></section>` };
}
/** The one command that connects a project. Which one it is depends on where the home keeps its Orders. */
export const connectSays = (s) => (s.home?.local === false
  ? `<p>In a terminal, name the repository of your project and the command that runs its tests.</p>${typed(sia(s, 'project onboard owner/repository --check "npm test"'))}`
  : `<p>Type this in a terminal. SIA asks for your project’s folder, says what it will change, and starts nothing by itself.</p>${typed(sia(s, "start"))}`);
/** A home without a project: what SIA is for, and the one command that helps. A home that is not set up says what is missing first. */
function firstUse(s) {
  const broken = s.trouble.find((t) => t.what === "settings"), lacks = s.home?.setup ?? broken;
  return { title: "Today", own: true, body: `<div class="welcome"><span class="name" aria-hidden="true">SIA</span><h1 tabindex="-1">${lacks ? "This Home Is Not Ready Yet" : "Which project should SIA work on?"}</h1></div>
    <div class="invite">${lacks ? `<p>${inline(lacks.text)}</p>${lacks.command ? typed(lacks.command) : ""}` : `<p>You say what you want from it. Agents do the work, and SIA asks you when a decision is yours.</p>${connectSays(s)}<p class="note">The project shows up here a few seconds after that.</p>`}</div>` };
}

// ---- All projects, by their goals.
export function projectsPage(s) {
  if (!isRead(s)) return unread(s, "Projects");
  return { title: "Projects", sub: s.projects.length > 1 ? "Your goals, and what happens for each one." : "", body: `<ul class="rows projects">${s.projects.map((p) => {
    const waits = needsYou(s, p.id).length, going = working(s, p.id).length, ideas = suggested(s, p.id).length;
    return `<li class="row proj" data-row data-key="${esc(p.id)}"><a class="main" href="#/p/${esc(p.id)}"><small>${esc(p.name)}</small><span class="goaltext">${goalWords(p)}</span></a><div class="far"><b ${waits ? `class="k-review"` : ""}>${waits ? `${many(waits, "issue")} ${waits === 1 ? "waits" : "wait"} for you` : "Nothing waits"}</b><small>${[going ? `${going} in work` : "Nothing in work", ideas && many(ideas, "suggestion")].filter(Boolean).join(", ")}.${levelName(p) ? ` SIA ${lower(levelName(p))}.` : ""}</small></div></li>`; }).join("")}</ul>` };
}

// ---- A project: its goal, and all of its work.
export function projectPage(s, ui, id) {
  const p = project(s, id);
  if (!p) return isRead(s) ? missing() : unread(s, "Projects");
  const waits = needsYou(s, id), past = done(s, id), gone = s.issues.filter((i) => i.project === id && i.state === "dropped"), alone = s.decided.filter((d) => d.project === id);
  const rows = (xs, under) => xs.map((i) => issueRow(s, i, { under })), of = (get, st, most = 99) => list([cut(ui, `${st}${id}`, rows(get(s, id), st), most)].filter(Boolean));
  const facts = waits.length ? `${many(waits.length, "issue")} ${waits.length === 1 ? "waits" : "wait"} for you. ` : "", bare = !s.issues.some((i) => i.project === id);
  const goal = p.goal.text || p.goal.repo || p.id === SIA_ITSELF ? "" : typed(sia(s, `project goal ${p.id} "What you want from it, in one sentence"`));
  return { title: p.name, sub: esc(p.what), back: ["Projects", "#/projects"],
    body: `<div class="goal"><p class="goaltext ${(p.goal.text ?? "").length > 160 ? "long" : ""}">${goal ? `What do you want from ${esc(p.name)}?` : goalWords(p)}</p>
      ${goal ? `<div class="invite"><p>SIA has no goal for it yet. Say it in one sentence, in a terminal.</p>${goal}</div>` : ""}<div class="goalmeta"><span>${facts}${levelSays(p)}</span></div></div>
    <div class="cols"><div class="head">
      ${sec("Waiting for You", of(needsYou, "needs"))}${sec("In Work", of(working, "working"))}${sec("Up Next", of(queued, "queued"))}${sec("Suggested", of(suggested, "suggested", 5))}
      ${!bare ? "" : `<p class="none">${p.whole === null ? "Its issues could not be read." : `Nothing here yet.${may(p, "ask") ? " Ask for something, and it stands here." : ""}`}</p>`}
      ${past.length ? disclose(`done${id}`, "Done", p.closedSince ? `${past.length} since ${day(p.closedSince)}` : past.length, list(rows(past, "done"))) : ""}${gone.length ? disclose(`gone${id}`, "Dropped", gone.length, list(rows(gone, "dropped"))) : ""}
      ${[!bare && p.whole === null && "Only what SIA works on is here. The other issues could not be read.", p.whole === false && "Only the open issues that changed last are here.", p.outside && `${many(p.outside, "issue")} ${p.outside === 1 ? "is" : "are"} left out, because SIA does not trust who wrote ${p.outside === 1 ? "it" : "them"}.`].filter(Boolean).map((x) => `<p class="note">${x}</p>`).join("")}</div>
    <aside>${alone.length ? decided(s, ui, alone, `alone${id}`, false) : ""}${worktrees(s, ui, p)}</aside></div>` };
}
const disclose = (key, title, count, inside, open = false) => `<details class="fold" data-key="${esc(key)}" ${open ? "open" : ""}><summary>${icon("go")}<span>${title}</span> <small>${count}</small></summary>${inside}</details>`;
/** SIA's records name the issue that a worktree is for. The branch is not known before SIA looked at the folder. */
function worktrees(s, ui, p) {
  const changed = (n) => (n === null ? "" : n ? `, ${many(n, "file")} changed` : ", no changes");
  const rows = (p.worktrees ?? []).map((w) => { const i = w.issue && find(s, w.issue), name = `<code>${esc(w.branch ?? w.folder.split("/").pop())}</code>`;
    return `<li data-key="${esc(w.folder)}">${i ? `<a href="${link(i)}">${name}</a>` : name}<small>${w.yours ? "Yours" : i ? `For “${inline(i.title)}”` : "SIA’s"}${changed(w.changed)}. ${esc(w.folder)}</small></li>`; });
  return sec("Worktrees", rows.length ? `<ul class="trees">${cut(ui, `trees${p.id}`, rows, 6)}</ul><p class="note">SIA works on each issue in a copy of the project of its own, so your folder stays as it is.${(p.worktrees ?? []).some((w) => !w.yours) ? " Read what is in SIA’s folders, but start nothing there, and no git either: that could run an agent’s program as you." : ""}</p>` : "");
}

// ---- Up next: the line, and what SIA suggests.
export function nextPage(s, ui) {
  if (!isRead(s)) return unread(s, "Up Next");
  const q = queued(s), ideas = suggested(s), { atOnce, stopped, paused } = s.settings, free = atOnce !== null && atOnce > working(s).length;
  const kept = ideas.filter((i) => i.held !== null), fresh = (p) => suggested(s, p.id).filter((i) => i.held === null);
  const group = (title, xs, key, note = "", name = false) => sec(title, list([cut(ui, key, xs.map((i) => issueRow(s, i, { under: "suggested", name })), 6)].filter(Boolean)), { note });
  const row = (i) => `<li class="row next" ${attrs(i)}><span class="pos">${i.rank}</span><span class="cell"><a class="main" href="${link(i)}"><span class="t">${inline(i.title)}</span><small class="under">${[esc(project(s, i.project).name), inline(moveSays(i) || i.unsure || i.waitsFor)].filter(Boolean).join(". ")}</small></a>${signed(s, i)}</span><span class="acts">${more(i, `More for ${i.title}`)}</span></li>`;
  return { title: "Up Next", sub: stopped ? `Goes on at ${esc(stopped.until)}. You can sort and ask meanwhile.` : paused ? "Paused. Nothing new starts." : atOnce === null ? "" : free && q.length ? "A place is free. The first one that waits for nothing starts in a moment." : `${atOnce} at once. The first one starts when a place is free.`,
    body: `<ol class="rows box queue">${q.map(row).join("") || `<li class="none">Nothing waits in line.</li>`}</ol>
    ${group("You Kept These for Later", kept, "kept", "", true)}${s.projects.map((p) => [p, fresh(p)]).sort((x, y) => x[1].length - y[1].length).map(([p, xs]) => group(`Suggested for ${esc(p.name)}`, xs, `of${p.id}`, xs.length > 7 ? `${xs.length}, the newest first` : "")).join("")}` };
}

// ---- The Lines and the agents: a row for each Line, a column for each step, and every issue where it stands.
export function linesPage(s, ui) {
  if (!isRead(s)) return unread(s, linesName(ui));
  const onLine = (i) => !i.key.startsWith("matter:"); // something that SIA only wants seen is on no Line
  const lines = s.lines.filter((l) => s.projects.some((p) => p.lines.includes(l.id)) || s.issues.some((i) => i.line === l.id && onLine(i) && ["working", "needs", "queued"].includes(i.state))), steps = [];
  for (const l of lines) { let at = -1; for (const x of l.steps) { const k = steps.findIndex((y) => y.id === x.id); if (k < 0) steps.splice(++at, 0, x); else at = k; } }
  const at = (l) => s.issues.filter((i) => i.line === l.id && (i.state === "working" || (i.state === "needs" && i.begun))), here = (l, x) => at(l).filter((i) => l.steps[Math.min(i.step, l.steps.length - 1)].id === x.id);
  const chip = (i) => `<li data-key="${esc(i.key)}" data-glide="${esc(i.key)}"><a href="${link(i)}"><span class="t">${inline(i.title)}</span></a>${i.state === "needs" ? state(i, i.need.kind === "failed" ? "Did not work" : "Waits for you") : `<small>${esc(agentName(s, i.by))}</small>`}</li>`;
  const chips = (xs) => `<ul>${xs.map(chip).join("")}</ul>`;
  const facts = (l) => { const q = queued(s).filter((i) => i.line === l.id).length, d = done(s).filter((i) => i.line === l.id && s.now - i.doneAt < 864e5).length;
    const asked = needsYou(s).filter((i) => i.line === l.id && onLine(i) && !i.begun); // what has not begun is in no step yet
    return [q && `${q} up next`, asked.length && `<a href="${link(asked[0])}">${asked.length} ${asked.length === 1 ? "waits" : "wait"} for ${asked.every(isAsked) ? "your yes" : "you"}</a>`, d && `${d} done since yesterday`].filter(Boolean).join(", "); };
  const cell = (l, x) => { const has = l.steps.some((y) => y.id === x.id), inside = has ? here(l, x) : []; return ui.room === "mac" ? `<td class="${has ? "" : "no"}">${has ? (inside.length ? chips(inside) : `<span class="sr">Nobody</span>`) : `<span aria-hidden="true">—</span><span class="sr">${esc(l.name)} has no such step</span>`}</td>` : has ? `<li data-key="${esc(x.id)}"><h3>${esc(x.name)}</h3>${inside.length ? chips(inside) : `<small>Free</small>`}</li>` : ""; };
  // Where the steps of a Line are not known, its work stands beside its name.
  const cells = (l) => (l.steps.length ? steps.map((x) => cell(l, x)).join("") : ui.room === "mac" ? `<td class="no" colspan="${steps.length || 1}">${chips(at(l))}</td>` : `<li>${chips(at(l))}</li>`);
  const about = (l) => [esc([l.what, l.usual && `Usually ${l.usual} min.`].filter(Boolean).join(" ")), facts(l), esc(l.unsure ?? "")].filter(Boolean).map((x) => `<small>${x}</small>`).join("");
  const unknown = !s.work || working(s).some((i) => !i.by), busy = s.agents.filter((a) => working(s).some((i) => i.by === a.id)).length;
  return { title: linesName(ui), sub: s.settings.stopped ? `Nobody works until ${esc(s.settings.stopped.until)}.` : !s.agents.length ? "" : unknown ? `${many(s.agents.length, "agent")}.` : `${busy} of ${many(s.agents.length, "agent")} at work.`, body: `<p class="intro">An issue goes through the steps of its Line.${lines.some((l) => l.steps.some((x) => x.role === "reviewer")) ? " Another agent reviews it, so nobody checks their own work." : ""}</p>
    ${!lines.length ? `<p class="none">SIA’s data does not describe its Lines.</p>` : ui.room === "mac" ? `<table class="lines"><thead><tr><th scope="col">Line</th>${steps.map((x) => `<th scope="col">${esc(x.name)}</th>`).join("")}</tr></thead><tbody>${lines.map((l) => `<tr data-key="${esc(l.id)}"><th scope="row"><b>${esc(l.name)}</b>${about(l)}</th>${cells(l)}</tr>`).join("")}</tbody></table>`
      : lines.map((l) => `<section class="oneline" data-key="${esc(l.id)}"><h2>${esc(l.name)}</h2>${about(l)}<ol>${cells(l)}</ol></section>`).join("")}
    ${agents(s, ui, unknown)}` };
}

// ---- The agents. Each has its last hour as a lane that ends at now, so that one sees work going on and passing from hand to hand.
const HOUR = 60, SHAPES = { implement: "write", write: "write", build: "write", review: "read", look: "look", test: "test", check: "test" };
const shapeOf = (x) => SHAPES[x?.id] ?? SHAPES[x?.name?.toLowerCase()] ?? "note";
function agents(s, ui, unknown) {
  if (!s.agents.length) return sec("Agents", `<p class="none">${s.work ? "This home has no agents yet." : "What the agents do is not known now."}</p>`);
  const at = (a) => working(s).filter((i) => i.by === a.id), seen = new Map();
  const what = (i, says) => `<span><a href="${link(i)}">${inline(i.title)}</a> <small>${says}</small></span>`;
  // A free agent says what it did last, as far back as the records go.
  const last = (a) => { const w = workOf(s, a.id, Infinity)?.filter((x) => x.to !== null).sort((x, y) => y.to - x.to)[0], i = w?.key && find(s, w.key), title = w && inline(i?.title ?? w.title ?? ""); return title ? ` Last on ${i ? `<a href="${link(i)}">${title}</a>` : title}` : ""; };
  const rows = s.agents.map((a) => `<li class="row" data-key="${esc(a.id)}"><span class="cell"><b>${esc(a.name)}</b><small>${esc(a.program)}</small></span>
    <span class="now">${at(a).map((i) => what(i, inline(reports(s, i)))).join("") || `<small class="free">${unknown ? "Not known" : last(a) ? `Free.${last(a)}` : "Free"}</small>`}</span>${s.work ? lane(s, ui, a, seen) : ""}</li>`).join("");
  const axis = s.work ? `<div class="axis"><span class="steps-key">${[...seen].map(([name, shape]) => `<span>${icon(shape)}${esc(name)}</span>`).join("")}</span><span class="hours" aria-hidden="true"><i>1 h ago</i><i>30 min ago</i><i>Now</i></span></div>` : "";
  return sec("Agents", `${axis}<ul class="rows agents ${s.work ? "lanes" : ""} ${ui.trace ? "tracing" : ""}">${rows}</ul>`, { note: "Any of them takes any step" });
}
/** Every piece is as long as it took, and never too short to hit. What goes on now ends at the right edge and grows. */
function lane(s, ui, a, seen) {
  const from = s.now - HOUR * 60_000, min = (x, y) => (y - x) / 60_000, out = [];
  let end = from;
  for (const w of workOf(s, a.id, HOUR)) {
    const i = w.key ? find(s, w.key) : null, title = i?.title ?? w.title ?? "", start = Math.max(w.from, from), to = w.to ?? s.now, on = w.to === null, shape = shapeOf(w);
    seen.set(w.name, shape);
    if (start > end) out.push(`<li class="gap" data-key="g${w.from}" style="flex-grow:${min(end, start).toFixed(2)}"></li>`);
    const took = Math.max(1, Math.round(min(w.from, to))), says = `${w.name}: ${title}. ${on ? `For ${took} min, and it goes on` : `${took} min, until ${clock(to)}`}.`, inside = `${icon(shape)}<span aria-hidden="true">${inline(title)}</span>`;
    out.push(`<li class="${on ? "on" : ""} ${w.from < from ? "before" : ""} ${i && ui.trace === i.key ? "same" : ""}" ${i ? `data-of="${esc(i.key)}"` : ""} data-key="${esc(`${w.key ?? ""}${w.name}-${w.from}`)}" style="flex-grow:${Math.max(.2, min(start, to)).toFixed(2)}">${i ? `<a href="${link(i)}" aria-label="${esc(says)}" data-tip="${esc(says)}">${inside}</a>` : `<span role="img" aria-label="${esc(says)}" data-tip="${esc(says)}">${inside}</span>`}</li>`);
    end = to;
  }
  if (end < s.now) out.push(`<li class="gap" data-key="free" style="flex-grow:${min(end, s.now).toFixed(2)}"></li>`);
  return `<ol class="lane ${s.settings.stopped ? "still" : ""}" aria-label="The last hour of ${esc(a.name)}">${out.join("")}</ol>`;
}

// ---- One issue. First comes what the person needs in its state, then what proves it, then the rest.
export function issuePage(s, ui, key) {
  const i = find(s, key);
  if (!i) return isRead(s) ? missing() : unread(s, "Issue");
  const p = project(s, i.project), k = kindOf(i), needs = needsYou(s), at = needs.indexOf(i), m = movesOf(s, i);
  const said = k === "question" && asks(i) === plain(i.title); // the question is all the title there is
  const by = i.from.who === "you" ? "you asked for it" : i.from.who === "other" ? `asked for by ${esc(i.from.name ?? "somebody else")}` : decisionOn(s, i) ? "let in by" : "suggested by SIA";
  const { head, side, tail } = ({ question, review, failed, working: inWork, done: finished }[k] ?? waitingIdea)(s, ui, i, p, said);
  const step = (by, shape, name, key) => `<button type="button" class="btn tool plain" data-do="step" data-by="${by}" aria-label="${name}" ${hint(name, key)}>${icon(shape)}</button>`;
  const walk = at >= 0 && needs.length > 1 ? `<span class="stepper"><button type="button" class="btn plain" data-do="waits" data-anchor="waits" aria-haspopup="menu" data-tip="Everything that waits">${at + 1} of ${needs.length}${icon("pick")}</button>${ui.room === "phone" ? "" : step(-1, "up", "The one before", "K")}${step(1, "down", "The next one", "J")}</span>` : "";
  const main = m.main ? moveButton(i, m.main, { kind: ["visit", "type"].includes(m.main.act) ? "" : "solid" }) : "";
  // Nobody stands before something that waits without a button: where nothing can be decided here, one goes on.
  const on = at >= 0 && !settles(s, i) ? button(onward(s, ui, i) ? "Next" : "Back to Today", "onward", { kind: m.main ? "" : "solid", tip: onward(s, ui, i) ? "Leave this one as it is and go on" : "" }) : "";
  const acts = on ? on + main : m.side.map((x) => moveButton(i, x)).join("") + main;
  const times = { needs: i.since !== null && `waits for ${age(s, i.since)}`, done: i.doneAt !== null && `finished ${ago(s, i.doneAt)}` }[i.state] ?? by;
  return { title: i.title, own: true, back: at >= 0 ? ["Today", "#/"] : [p.name, `#/p/${p.id}`], tools: walk + (ui.room === "phone" ? "" : acts) + (m.more.length ? more(i) : ""), bottom: ui.room === "phone" ? acts : "", body: `<article class="issue is-${k}" data-key="${esc(key)}" data-issue="${esc(key)}">
    <header><p class="meta">${state(i)}<small>${[`<a href="#/p/${esc(p.id)}">${esc(p.name)}</a>`, esc(i.label), ui.room === "phone" ? "" : times].filter(Boolean).join(", ")}</small>${signed(s, i)}</p><h1 tabindex="-1" class="${i.title.length > 110 ? "long" : ""}">${inline(i.title)}</h1></header>
    <div class="cols"><div class="head">${head}</div><aside class="proof">${i.unsure ? verdict("question", "", "Not certain", `<p>${inline(i.unsure)}</p>`) : ""}${side}</aside><div class="tail">${tail}</div></div></article>` };
}
/** A thing to know before deciding: its verdict in a few words, and what is behind it. */
const verdict = (shape, kind, title, inside = "") => `<section class="verdict ${kind}" data-key="v${title.replace(/\W/g, "").slice(0, 12)}">${icon(shape)}<div><h2>${title}</h2>${inside}</div></section>`;
const treeNote = (s, i) => { const w = treeOf(s, i); return w ? verdict("tree", "", "Its worktree", `<p><code>${esc(w.branch ?? w.folder)}</code></p>`) : ""; };
const agreed = (s, i) => { const r = i.review; return r ? verdict("done", "ok", r.by ? `${esc(agentName(s, r.by))} read it` : "It passed the review", `<p>${r.says ? inline(r.says) : r.rounds > 1 ? `It passed in round ${r.rounds}.` : "It passed."}</p>`) : ""; };
const testNote = (i) => { const t = i.result?.tests; return !t ? "" : verdict(t.failed ? "failed" : "done", t.failed ? "bad" : "ok", t.failed ? `${t.failed} tests failed, ${t.passed} passed` : `${t.failed === 0 ? "All " : ""}${t.passed} tests passed`, t.added ? `<p>${many(t.added, "test")} ${t.added === 1 ? "is" : "are"} new, for this change.</p>` : ""); };
/** Where the change itself is: a pull request, or the version of SIA that it became. */
const outNote = (i) => { const to = i.need?.pull ?? i.result?.link, name = esc(to?.name ?? to?.text); return to ? verdict("tree", "", "The change itself", `<p>${to.url ? `<a href="${esc(to.url)}" target="_blank" rel="noopener noreferrer">${name}</a>` : name}</p>`) : ""; };
/** What was asked. Of one that has no number, SIA has only the text that waits, and that stands on the page already. */
const asked = (ui, i) => sec(!i.ask || (i.need?.whole && sameText(i.ask.slice(0, 200), i.need.whole)) ? "" : i.from.who === "you" ? "What You Asked For" : i.from.who === "other" ? "What Was Asked For" : "What SIA Proposed", `${fold(ui, `ask${i.key}`, i.ask ?? "")}${i.askWhole === false ? `<p class="note">The end is cut off here.</p>` : ""}`);
const noteOf = (ui, i) => (i.result?.note ? sec("The Reviewer’s Note", fold(ui, `note${i.key}`, i.result.note, "", 360), { note: "Written for programmers" }) : "");
/** What a finished change does, in a sentence. Where SIA could not read one in the reviewer's note, the note itself stands in its place, open. */
const summary = (i) => { const r = i.result; return r?.says || !r?.note ? lead(r?.says) : `<div class="raw"><div class="text ${r.note.length > 420 ? "" : "lead"}" data-key="raw${esc(i.key)}">${md(r.note)}</div><p class="note">This is the reviewer’s note as it was written. SIA found no summary in it.</p></div>`; };
/** What was not run or not done. The agent writes a sentence or a list. */
const leftOpen = (r) => (r?.care ? verdict("failed", "care", "Left open", md(r.care)) : "");
const tryIt = (ui, i) => (i.result?.try ? sec("How to Try It", fold(ui, `try${i.key}`, i.result.try)) : "");
const FILE_KINDS = { new: "New", deleted: "Deleted" };
function files(i) {
  if (!i.files?.length) return ""; // null is not known, and then nothing is said
  return disclose(`files${i.key}`, many(i.files.length, "changed file"), i.filesWhole === false ? "and more" : "", `<ul class="files">${i.files.map((f) => `<li data-key="${esc(f.path)}"><div><code>${esc(f.path)}</code><small>${FILE_KINDS[f.kind] ?? ""}</small></div></li>`).join("")}</ul>`);
}
const past = (s, i, open = false) => (!i.log.length ? "" : disclose(`log${i.key}`, "What Happened", many(i.log.length, "entry", "entries"), `<ol class="log">${[...i.log].reverse().map((l) => `<li>${l.who == null ? "" : `<b>${esc(agentName(s, l.who))}</b> `}<span>${inline(l.text)}</span> <small>${ago(s, l.at)}</small></li>`).join("")}</ol>`, open));
const lead = (text) => (text ? `<p class="lead">${inline(text)}</p>` : "");

function review(s, ui, i) {
  const r = i.result ?? {}, bare = !r.says;
  // What nobody knows weighs as much as what speaks against it, so it stands above what speaks for it.
  const gaps = `${r.tests ? "" : verdict("none", "", "No test results", `<p>SIA has none on record for this change.</p>`)}${r.care == null ? verdict("none", "", "Not known what is left open", `<p>${r.note ? "SIA could not read it in the note." : "SIA has nothing on record about it."}</p>`) : ""}`;
  return { head: `${fold(ui, `q${i.key}`, i.need.text ?? "", r.says ? "" : "lead", 280)}${summary(i)}${bare ? asked(ui, i) : ""}`,
    side: `${leftOpen(r)}${i.touches ? verdict("lock", "care", `Touches ${esc(i.touches)}`, `<p>That is why only you can let it in.</p>`) : ""}${gaps}${agreed(s, i)}${testNote(i)}${outNote(i)}`,
    tail: `${tryIt(ui, i)}${bare ? "" : asked(ui, i)}${r.says ? noteOf(ui, i) : ""}${files(i)}${past(s, i)}` };
}
/** The choices stand with what they answer, on every width, and the person's own words under them. */
function choices(s, ui, i, why, says, send, act) {
  const all = movesOf(s, i).answers, xs = all.filter((a) => a.act !== "reply"), own = all.length > xs.length;
  return `${xs.length ? `<div class="choices">${xs.map((a) => `<button type="button" class="choice" data-do="${a.act}" ${on(i)} data-text="${esc(a.text ?? "")}" data-anchor="${a.act}${esc(i.key)}" ${hint("", a.key)}><b>${inline(a.label)}</b>${a.lean ? `<small>SIA would take this. ${why ? inline(plain(why)) : ""}</small>` : ""}</button>`).join("")}</div>` : ""}
    ${i.move?.phase === "unsure" && ui.drafts[i.key] ? `<div class="write"><label for="own">What you wrote</label>${field(ui, i.key, act)}</div><p class="note">${esc(i.move.why)}</p>` : !own ? (xs.length ? "" : `<p class="note">${i.move && i.move.phase !== "failed" ? "Your answer is on its way." : `SIA takes no answer to this here. ${canNow(s, ui, i)}`}</p>`) : `<div class="write"><label for="own">${xs.length ? "Or in your own words" : says}</label>${field(ui, i.key, act)}${button(send, act, { kind: xs.length ? "" : "solid", data: on(i), tip: "Send your words", key: "⌘↩" })}</div>`}${wrong(ui, i.key)}`;
}
/** What a person can do now with something that waits and cannot be decided here. */
const canNow = (s, ui, i) => { const { main } = movesOf(s, i), next = onward(s, ui, i); return `${main?.act === "type" ? "A command in your terminal does it" : main ? `You can open ${main.label.endsWith("GitHub") ? "it on GitHub" : "its page"}` : "You can only read it"}${next ? `${main ? ", or" : " and"} go on to the next one` : ""}.`; };
/** A long question folds, so that its choices are never pushed out of sight. */
function question(s, ui, i, p, said) {
  const q = i.need, id = i.key, whole = q.whole && saysMore(q);
  return { head: `${said ? "" : fold(ui, `q${id}`, q.text ?? "", "lead", 280)}${q.why && !q.lean ? fold(ui, `y${id}`, q.why, "", 300, q.marked) : ""}
      ${choices(s, ui, i, q.lean && q.why, "Your answer", "Answer", "answerText")}`,
    side: outNote(i), tail: `${whole ? sec("All That SIA Says About It", fold(ui, `w${id}`, q.whole, "", 420, q.marked)) : ""}${asked(ui, i)}${files(i)}${past(s, i)}` };
}
function failed(s, ui, i) {
  const q = i.need;
  return { head: `${fold(ui, `q${i.key}`, q.text ?? "SIA did not record why.", "lead", 280)}${choices(s, ui, i, null, "What should it do instead?", "Try This", "retryText")}${q.tried?.length ? sec("What It Tried", `<ol class="tried">${q.tried.map((x) => `<li>${inline(x)}</li>`).join("")}</ol>`) : ""}`,
    side: `${testNote(i)}${verdict("done", "ok", "Your project is as it was", i.partWay !== null || i.files?.length ? `<p>The work so far is kept in a worktree of its own.</p>` : "<p>Nothing of this went in.</p>")}`, tail: `${asked(ui, i)}${noteOf(ui, i)}${files(i)}${past(s, i, !q.tried?.length)}` };
}
function inWork(s, ui, i, p) {
  const steps = progress(s, i), l = lineOf(s, i), says = (x, k) => (x.state === "now" ? `<p><b>${esc(agentName(s, i.by))}</b> ${inline(nowDoing(s, i))}</p>` : x.state === "todo" && k === steps.length - 1 && (p.merges === "ask" || i.touches) ? `<small>Asks you first</small>` : "");
  return { head: steps.length ? `<ol class="steps ${s.settings.stopped ? "still" : ""}">${steps.map((x, k) => `<li class="${x.state}" ${x.state === "now" ? `aria-current="step"` : ""}>${icon(x.state === "done" ? "done" : x.state === "now" ? "working" : "none")}<div><h2>${esc(x.name)}<span class="sr">${x.state === "done" ? ", done" : x.state === "now" ? ", now" : ""}</span></h2>${says(x, k)}</div></li>`).join("")}</ol>` : `<p class="none">SIA’s data does not say which step it is at.</p>`,
    side: `${timing(s, i) ? verdict("queued", "", timing(s, i), `<p>${i.since === null ? "" : `Started ${ago(s, i.since)}.`}${l.usual ? ` On the Line ${esc(l.name)}, an issue usually takes ${l.usual} min.` : ""}</p>`) : ""}${i.touches || mergesSay(p) ? verdict("review", "", "At the end", `<p>${i.touches ? `It touches ${esc(i.touches)}, so it waits for you.` : mergesSay(p)}</p>`) : ""}${treeNote(s, i)}`, tail: `${asked(ui, i)}${files(i)}${past(s, i, true)}` };
}
function finished(s, ui, i) {
  const r = i.result, d = decisionOn(s, i);
  return { head: `${summary(i)}${r?.says ? "" : asked(ui, i)}`,
    side: `${d ? `<ul class="signeds">${signedItem(s, ui, d, { name: false })}</ul>` : ""}${leftOpen(r)}${agreed(s, i)}${testNote(i)}${outNote(i)}`, tail: `${tryIt(ui, i)}${r?.says ? asked(ui, i) + noteOf(ui, i) : ""}${files(i)}${past(s, i)}` };
}
/** What stands before work begins, or after the person stopped it. Then what was changed so far stays in view. */
function waitingIdea(s, ui, i) {
  const l = lineOf(s, i), steps = stepsOf(s, i).map((x) => esc(x.name)).join(", ");
  const why = halted(i) ? lead(`You stopped it ${ago(s, i.since)}. What was changed so far is kept, and it goes on from there.`) : i.state !== "suggested" || i.from.who !== "sia" ? "" : i.from.why ? fold(ui, `why${i.key}`, i.from.why, "lead", 280) : lead(NO_REASON);
  const line = i.state !== "queued" ? "" : verdict("queued", "", `Number ${i.rank} in line`, `<p>${i.waitsFor ? inline(i.waitsFor) : s.settings.stopped ? `Work goes on at ${esc(s.settings.stopped.until)}.` : s.settings.paused ? "New work is paused." : "It starts when a place is free."}</p>`);
  return { head: `${why}${asked(ui, i)}`, side: `${line}${treeNote(s, i)}${steps && i.state !== "dropped" ? verdict("lines", "", `Goes through the Line ${esc(l.name)}`, `<p>${steps}.${l.usual ? ` Usually ${l.usual} min.` : ""}</p>`) : ""}`, tail: `${files(i)}${past(s, i, true)}` };
}

const field = (ui, id, act) => `<textarea class="fit" rows="2" id="own" data-draft="${esc(id)}" data-send="${act}" data-value="${esc(ui.drafts[id] ?? "")}">${esc(ui.drafts[id] ?? "")}</textarea>`;
/** Why the last click there did nothing. It stands where the click was, and the words stay in the field. */
export const wrong = (ui, at) => (ui.wrong?.at === at ? `<p class="wrong" role="alert" data-key="wrong">${icon("failed")}<span>${esc(ui.wrong.text)}</span></p>` : "");

export const missing = () => ({ title: "Not Here Any More", back: ["Today", "#/"], body: `<p class="intro"><a href="#/">Go to Today</a></p>` });
