// The views: pure functions from the state to HTML. Each gives { title, sub, tools, body, bottom, back }, and src/shell.js puts them into the window.
// `ui` is what only this window knows: what is open, typed words, how wide it is.
import { needsYou, isLeft, knowsWaits, sawOf, working, queued, suggested, done, goalOf, news, progress, stepsOf } from "./work.js";
import { knowsWork, wayOf, roundNow } from "./floor.js";
import { esc, inline, many, link, find, project, connected, on, ownLook, ago, age, day, when, icon, state, wordOf, halted, plain, asks, isAsked, reasonOf, goalWords, NO_REASON, lineOf, lineName, stepNow, goesOn, nowDoing, newsOf, goingOn, stepSays, clock, timing, span, usualFor, isLate, reviewOf, treeOf, mergesSay, levelName, levelSays, signed, signedItem, attrs, place, waits, waitWords, button, moveButton, more, hint, typed, ownField, wroteTo, moveSays, closedCard, closedNote, testsCard, bringCard, actsOf, connectNew, folderCard, lacksTests, toBring, workRow, issueRow, cut, fold, lasts, headline, md, byHand, wouldSay, answersTo, lastClick, didOf, offerAgain, waitsOutside, awaitsFolder, takeItOff, triedInVain } from "./parts.js";
import { kindOf, movesOf, closedFor, advised, needsLook, together, canFollow, may, brief, sameText, saysMore, settles, onward, decisionOn, sia, waitsForStart } from "./buttons.js";
import { SIA_ITSELF } from "./projects.js";
import { comparisonOf } from "./change.js";
import { changeSays, filesOf, whyNone } from "./files.js";
import { copyOf, proposalOf } from "./forms.js";
import { labelOf } from "./model.js";
import { NO_TESTS, isFolder, isOwn, shellWord } from "./waiting.js";

/** A part of a view under a heading of its own. */
export const sec = (title, inside, { act = "", kind = "", note = "" } = {}) => (title && inside ? `<section class="sec ${kind}" data-key="s${title.replace(/\W/g, "")}"><header><h2 tabindex="-1">${title}</h2>${note ? `<small>${note}</small>` : ""}${act}</header>${inside}</section>` : "");
const list = (rows, kind = "") => (rows.length ? `<ul class="rows ${kind}">${rows.join("")}</ul>` : "");
const lower = (text) => text.charAt(0).toLowerCase() + text.slice(1);

/** What the page has read. Until then nothing of it is known, and an empty list would say the opposite. */
const isRead = (s) => s.asOf !== null;
/** The home has a project that is not SIA itself. */
export const hasProject = (s) => connected(s).some((p) => p.id !== SIA_ITSELF);

// ---- Today: what waits, what happened, what goes on.
/** A part of the sentence under the title. It leads to the place on the page that it tells of. */
const jump = (to, words, kind = "") => `<button type="button" class="jump ${kind}" data-do="jump" data-to="${esc(to)}">${words}</button>`;
export function today(s, ui) {
  if (!isRead(s)) return unread(s, "Today");
  if (!hasProject(s) && !s.issues.length && !s.home?.viewOnly) return firstUse(s);
  const needs = needsYou(s), n = news(s), going = working(s), alone = n.decided.length, last = s.settings.lastVisit;
  const all = needs.length > 1 ? button(`Go Through ${needs.length === 2 ? "Both" : `All ${needs.length}`}`, "settle", { kind: canFollow(s) ? "" : "solid", tip: "Decide one after the other", key: "S" }) : "";
  const follow = canFollow(s) ? button(`Follow SIA on ${together(s).length}…`, "followAsk", { kind: "solid", tip: "See each answer and its reason first", key: "Y" }) : "";
  const from = ui.first ? "In the last day" : `Since ${when(s, last)}`, older = needs.length && needs.every((i) => i.since !== null && i.since < last) ? ` ${jump("sWaitingforYou", "What waits for you")} is older.` : "";
  const facts = [n.finished.length && jump("sAlsoNew", `${n.finished.length} finished`, "k-done"), n.failed.length && jump(n.failed[0].key, `${n.failed.length} did not work`, "k-failed"), alone && jump("sDecidedbySIAAlone", `${alone} decided by SIA`)].filter(Boolean).join(", ");
  const nothing = ui.first && knowsWork(s) ? "" : `${knowsWork(s) ? "Nothing" : "Not known what is"} new ${lower(from)}.`; // on the first day there is no visit before it to count from
  const sub = n.finished.length || n.failed.length ? `${from}: ${facts}.` : `${alone ? `${from}, SIA ${jump("sDecidedbySIAAlone", `decided ${many(alone, "thing")} alone`)}.` : nothing}${ui.first ? "" : older}`;
  const inTheWay = s.projects.flatMap((p) => [p.closed?.settledBy && closedCard(s, p, { short: true }), triedInVain(p) && testsCard(s, p, { short: true })]).filter(Boolean), outside = s.projects.map((p) => `${bringCard(s, ui, p)}${awaitsFolder(p) ? folderCard(p) : ""}`).join("");
  return { title: "Today", sub: last ? sub : "", body: `<div class="cols today"><div class="head">
    ${inTheWay.join("")}${needs.length ? sec("Waiting for You", `<ul class="rows box">${cut(ui, "waits", needs.map((i) => waitRow(s, ui, i)), 8)}</ul>`, { kind: "waiting", act: all + follow }) : inTheWay.length || outside ? "" : calm(s, going)}${outside}
    ${hasProject(s) || s.home?.viewOnly ? "" : sec("Connect a Project", `<div class="invite"><p>SIA works only on itself here.</p>${connectNew(s)}</div>`)}</div>
    <aside>${happened(s, ui, n)}</aside>
    <div class="tail">${sec(going.length ? "In Work" : "Projects", connected(s).map((p) => standing(s, p)).join(""), { kind: "inwork", note: going.length ? "" : knowsWork(s) ? "Nothing is in work" : "Not known what is in work" })}</div></div>` };
}

const NTH = ["first", "second", "third", "fourth"];
/** One thing that waits. Its answers stand in the row when the row shows all that they depend on (`brief`). Else the row says the start, and the issue is opened to answer. Choices that are long stand below the text. */
function waitRow(s, ui, i) {
  if (i.advice) return advisedRow(s, ui, i);
  const k = i.need.kind, q = i.need, m = movesOf(s, i), choices = k === "question" && brief(i) ? m.answers.filter((a) => a.text) : [], here = choices.length > 0;
  const long = choices.length > 2 || choices.some((a) => a.label.length > 28), open = "Look at It";
  const small = ui.room === "phone", about = isAsked(i), says = about ? i.title : headline(asks(i), here || k === "question" ? 160 : { mac: 150, pad: 110, phone: 70 }[ui.room]);
  const acts = choices.map((a) => moveButton(i, a, { row: true })).join("") || (small ? "" : `<a class="btn" href="${link(i)}" aria-label="${open}: ${esc(i.title)}">${open}</a>`); // on a phone the row itself opens it, so it needs no button for that
  const reason = headline(plain(reasonOf(i)), here ? 160 : 0);
  const under = moveSays(i) || (k === "question" ? [about && asks(i), reason, i.unsure].filter(Boolean).join(" ") : i.unsure || (k === "review" ? evidence(s, i) : ""));
  const since = small ? age(s, i.since) : ago(s, i.since);
  return `<li class="row wait ${k} ${long ? "long" : ""} ${here ? "whole" : ""}" ${attrs(i)}>${icon(k, `k-${k}`)}
    <a class="main" href="${link(i)}"><small class="meta"><b class="k-${k}">${wordOf(i)}</b> ${says === i.title || small ? "" : `<em>${inline(i.title)}</em> `}<span>${[esc(project(s, i.project).name), since].filter(Boolean).join(", ")}</span></small><span class="q">${inline(says)}</span>
      ${small && says !== i.title ? `<small class="under one">${inline(i.title)}</small>` : ""}${under ? `<small class="under">${inline(under)}</small>` : ""}</a>
    ${acts ? `<span class="acts">${acts}</span>` : icon("go", "goto")}</li>`;
}
/** Why a person has to look at it themselves: SIA says so, or it wants an answer in words. */
const whyNoButton = (i) => (needsLook(i) ? ownLook(i.advice.alone || "SIA left it to you.") : "It takes no yes or no here.");
/** One thing that waits, with what SIA would answer: first what is asked, then the answer, of which the row shows all. A text that is longer than its question stands on the issue, and the row says that there is more to read. */
function advisedRow(s, ui, i) {
  const k = i.need.kind, { advice } = i, small = ui.room === "phone", m = needsLook(i) ? null : advised(s, i), since = small ? age(s, i.since) : ago(s, i.since);
  const say = m ? moveButton(i, { ...m, label: `Say ${advice.answer === "yes" ? "Yes" : "No"}`, tip: m.label }, { row: true }) : "";
  const look = small ? "" : `<a class="btn ${say && "plain"}" href="${link(i)}" aria-label="Look at It: ${esc(i.title)}">Look at It</a>`;
  return `<li class="row wait advised" ${attrs(i)}>${icon(k, `k-${k}`)}
    <a class="main" href="${link(i)}"><span class="q">${inline(answersTo(i))}</span><span class="says"><b>${wouldSay(advice)}</b> ${inline(advice.why)}</span>${moveSays(i) ? `<small class="under">${inline(moveSays(i))}</small>` : ""}${m ? "" : `<small class="under">${closedFor(s, i) ? `SIA takes no issues for ${esc(closedFor(s, i).name)} now.` : whyNoButton(i)}</small>`}
      <small class="under one"><b class="k-${k}">${wordOf(i)}</b> · ${[esc(project(s, i.project).name), since, brief(i) ? "" : "more to read"].filter(Boolean).join(", ")}</small></a>
    ${say || look ? `<span class="acts">${say}${look}</span>` : icon("go", "goto")}</li>`;
}
/** How many tests passed. All of them did only where the note says that none failed. */
const passedSays = (t, all = "all") => `${t.failed === 0 && t.passed > 1 ? `${all} ` : ""}${many(t.passed, "test")} passed`;
/** What speaks against a finished change and then what speaks for it, in one line. What was not recorded is not claimed. */
export function evidence(s, i) {
  const { tests: t = null, care = null } = i.result ?? {}, says = [i.touches && `touches ${i.touches}`, care && "something is left open", t && (t.failed ? `${many(t.failed, "test")} failed` : passedSays(t)), i.review && `it passed ${reviewOf(s, i)}`].filter(Boolean).join(", ");
  return [says && `${says.charAt(0).toUpperCase() + says.slice(1)}.`, !t && "No tests on record.", t && care === null && "What is left open is not on record."].filter(Boolean).join(" ");
}

/** How a project stands: its goal, and where its issues are. */
function standing(s, p) {
  const going = working(s, p.id), next = queued(s, p.id)[0], asked = needsYou(s, p.id).length, ideas = suggested(s, p.id).length;
  const far = [asked && waits(waitWords(asked)), ideas && many(ideas, "suggestion")].filter(Boolean).join(", ");
  return `<section class="group" data-key="${esc(p.id)}" data-glide="g${esc(p.id)}"><header><h3><a href="#/p/${esc(p.id)}">${esc(p.name)}</a></h3><p>${goalWords(p)}</p><small class="met">${far}</small></header>
    ${going.length ? list(going.map((i) => workRow(s, i, { sym: false }))) : ""}${p.closed ? `<p class="none">${closedNote(p)}</p>` : !going.length && (next || working(s).length) ? `<p class="none">${knowsWork(s) ? "Nothing in work." : "Not known what is in work."}${next ? ` Next is <a href="${link(next)}">${inline(next.title)}</a>, number ${next.rank} in line.` : ""}</p>` : ""}</section>`;
}

/** Nothing waits: what comes to an end next, or that one can ask for something. What could not be read is said above, and then nobody knows whether something waits. */
function calm(s, going) {
  const first = going[0], ends = first && ((!first.touches && { sia: "SIA puts it in by itself.", copy: "You bring it into your folder when it is finished." }[project(s, first.project).merges]) || "You decide on it when it is finished.");
  const says = first ? `Nearest to its end is <a href="${link(first)}">${inline(first.title)}</a>. ${ends}` : s.projects.some((p) => may(p, "ask")) ? "Ask for something new, or start something that SIA suggested." : "";
  return `<section class="calm"><h2>${knowsWaits(s) ? "Nothing Waits for You" : "Not Known What Waits for You"}</h2>${says ? `<p>${says}</p>` : ""}</section>`;
}

function happened(s, ui, n) {
  const line = (i, text) => `<li data-key="n${esc(i.key)}" data-glide="n${esc(i.key)}"><a href="${link(i)}">${inline(i.title)}</a><small>${text}</small></li>`;
  return `${decided(s, ui, s.decided, "alone")}${sec("Also New", n.finished.length || n.suggested.length ? `<ul class="news">${cut(ui, "finished", n.finished.map((i) => line(i, `<b class="k-done">Finished</b> ${ago(s, i.doneAt)}, ${esc(project(s, i.project).name)}${i.leftOut ? ", not in your folder" : i.inFolder === false ? ", not brought in" : ""}`)), 5)}
    ${n.suggested.length ? `<li data-key="ideas"><a href="#/next">${many(n.suggested.length, "new suggestion")} from SIA</a></li>` : ""}</ul>` : "")}`;
}
const NOT_ON_RECORD = "What SIA decided alone could not be read.";
const decided = (s, ui, all, key, name = true) => sec("Decided by SIA Alone", `<ul class="signeds">${cut(ui, key, all.map((d) => signedItem(s, ui, d, { name })), 4) || `<li class="none">${s.trouble.some((t) => t.what === "decided") ? NOT_ON_RECORD : "Nothing yet. What SIA decides without you stands here, signed, with the reason and the way back."}</li>`}</ul>`, { kind: "alone" });

// ---- Before there is something to show.
/** How to get the page back when its server does not answer. `clicked`: it was opened with a click, and not in a terminal. */
export const again = ({ clicked }) => clicked ? "Click SIA among your apps to open the page again." : "If you closed it, start it again and open the link that it prints.";
/** Nothing was read yet. That says nothing about SIA, so the page says only that. */
export function unread(s, title) {
  const away = s.trouble.find((t) => t.what === "server");
  return { title, body: !away ? `<p class="intro" role="status">Reading what SIA is doing…</p>` : `<section class="calm"><h2>${inline(away.text)}</h2><p>${again(away)}</p></section>` };
}
/** The one command that connects a project, for a SIA that a page cannot have it done by. Where the home keeps its own Orders, SIA asks for the folder. */
export const connectSays = (s, target = "") => (s.home?.local === false
  ? `<p>In a terminal, name the ${isFolder(target) ? "folder" : "repository"} of your project and the command that runs its tests.</p>${typed(sia(s, `project onboard ${isFolder(target) ? shellWord(target) : "owner/repository"} --check "npm test"`))}`
  : `<p>Type this in a terminal. SIA asks for your project’s folder, says what it will change, and starts nothing by itself.</p>${typed(sia(s, "start"))}`);
/** A home without a project: what SIA is for, and the one button that helps. A home that is not set up says what is missing first. */
function firstUse(s) {
  const broken = s.trouble.find((t) => t.what === "settings"), lacks = s.home?.setup ?? broken;
  return { title: "Today", own: true, body: `<div class="welcome"><span class="name" aria-hidden="true">SIA</span><h1 tabindex="-1">${lacks ? "This Home Is Not Ready Yet" : "Which project should SIA work on?"}</h1></div>
    <div class="invite">${lacks ? `<p>${inline(lacks.text)}</p>${lacks.command ? typed(lacks.command) : ""}` : `<p>SIA is a factory for your projects. What you ask for passes the stations of a Line, one after the other, and a station that needs you stands still and calls you.</p>${button("Connect a Project…", "connect", { kind: "solid" })}`}</div>` };
}

// ---- All projects, by their goals.
export function projectsPage(s) {
  if (!isRead(s)) return unread(s, "Projects");
  return { title: "Projects", sub: s.projects.length > 1 ? "Your goals, and what happens for each one." : "", body: `<ul class="rows projects">${s.projects.map((p) => {
    const asked = needsYou(s, p.id).length, going = working(s, p.id).length, ideas = suggested(s, p.id).length, { met, total } = goalOf(s, p.id);
    return `<li class="row proj" data-row data-key="${esc(p.id)}"><a class="main" href="#/p/${esc(p.id)}"><small>${esc(p.name)}</small><span class="goaltext">${goalWords(p)}</span>${total ? `<small>${met} of ${total} met</small>` : ""}</a><div class="far">${asked ? waits(waitWords(asked, "issue")) : p.closed?.settledBy || triedInVain(p) ? waits("Waits for you") : `<b>${knowsWaits(s) ? "Nothing waits" : "Not known what waits"}</b>`}<small>${[p.connected === false ? "Not connected any more" : going ? `${going} in work` : "Nothing in work", ideas && many(ideas, "suggestion"), toBring(p)].filter(Boolean).join(", ")}.${p.connected === false ? "" : p.closed ? ` SIA has taken no issues since ${day(p.closed.since)}.` : levelName(p) ? ` SIA ${lower(levelName(p))}.` : ""}</small></div></li>`; }).join("")}</ul>${actsOf(connectNew(s, hasProject(s) ? "" : "solid"))}` };
}

// ---- A project: its goal, and all of its work.
export function projectPage(s, ui, id) {
  const p = project(s, id);
  if (!p) return isRead(s) ? missing() : unread(s, "Projects");
  const asked = needsYou(s, id), past = done(s, id), gone = s.issues.filter((i) => i.project === id && i.state === "dropped"), alone = s.decided.filter((d) => d.project === id);
  const rows = (xs, under) => xs.map((i) => issueRow(s, i, { under })), of = (get, st, most = 99) => list([cut(ui, `${st}${id}`, rows(get(s, id), st), most)].filter(Boolean));
  const facts = asked.length ? `${waits(`${waitWords(asked.length, "issue")}.`)} ` : "", bare = !s.issues.some((i) => i.project === id);
  const first = bare && p.whole !== null && !p.closed && may(p, "ask"); // right after it was connected, the next step is to ask for something
  const brings = p.bring?.changes?.length > 0, folded = first || waitsOutside(p); // the goal can wait then
  const lacks = p.goal.text === "", clicks = may(p, "connect"), noGoal = lacks && !clicks ? `<div class="invite"><p>SIA has no goal for it yet. Say it in one sentence, in a terminal.</p>${typed(sia(s, `project goal ${p.id} "What you want from it, in one sentence"`))}</div>` : "";
  return { title: p.name, sub: esc(p.what), back: ["Projects", "#/projects"],
    body: `<div class="goal"><div class="goalline"><p class="goaltext ${(p.goal.text ?? "").length > 160 ? "long" : ""}">${lacks ? `What do you want from ${esc(p.name)}?` : goalWords(p)}</p>${clicks ? button(lacks ? "Give It a Goal…" : "Change the Goal…", "goalAsk", { kind: "small", data: `data-name="${esc(p.id)}"` }) : ""}</div>
      ${folded ? "" : noGoal}${howFar(s, p)}<div class="goalmeta"><span>${facts}${p.closed ? "" : levelSays(p)}</span></div></div>
    <div class="cols"><div class="head">
      ${closedCard(s, p)}${testsCard(s, p, { kind: brings ? "" : "solid" })}${bringCard(s, ui, p)}${folderCard(p)}${sec("Waiting for You", of(needsYou, "needs"), { kind: "waiting" })}${conditions(s, ui, p)}${sec("In Work", of(working, "working"))}${sec("Up Next", of(queued, "queued"))}${sec("Suggested", of(suggested, "suggested", 5))}
      ${first ? `<div class="invite"><p>Nothing here yet. Ask for something, and it stands here.</p>${button("Ask for Something…", "ask", { kind: brings || lacksTests(p) ? "" : "solid" })}</div>` : !bare ? "" : `<p class="none">${p.whole === null ? "Its issues could not be read." : `Nothing here yet.${may(p, "ask") ? " Ask for something, and it stands here." : ""}`}</p>`}${folded && noGoal ? disclose(`goal${id}`, "Give It a Goal", "", noGoal) : ""}
      ${past.length ? disclose(`done${id}`, "Done", p.closedSince ? `${past.length} since ${day(p.closedSince)}` : past.length, list(rows(past, "done"))) : ""}${gone.length ? disclose(`gone${id}`, "Dropped", gone.length, list(rows(gone, "dropped"))) : ""}
      ${[!bare && p.whole === null && "Only what SIA works on is here. The other issues could not be read.", p.whole === false && "Only the open issues that changed last are here.", p.outside && `${many(p.outside, "issue")} ${p.outside === 1 ? "is" : "are"} left out, because SIA does not trust who wrote ${p.outside === 1 ? "it" : "them"}.`].filter(Boolean).map((x) => `<p class="note">${x}</p>`).join("")}</div>
    <aside>${alone.length ? decided(s, ui, alone, `alone${id}`, false) : ""}${worktrees(s, ui, p)}${connection(p)}</aside></div>` };
}
/** What SIA works on here, how it tests that, and the way back: as easy to find as the way in. That it has no tests is said by a card of its own. */
const connection = (p, tested = p.check !== NO_TESTS) => !may(p, "connect") ? "" : sec("Connected to SIA", `<p>SIA works on its own copy of ${p.target && !isOwn(p.target) ? `<code>${esc(p.target)}</code>` : esc(p.name)}${p.check && tested ? `, and tests each change with <code>${esc(p.check)}</code>` : ""}.</p>
  <div class="acts">${p.target && tested ? button("Change the Command…", "connectChange", { data: `data-name="${esc(p.id)}"` }) : ""}${p.folderGone ? "" : takeItOff(p)}</div>`, { kind: "connection" }); // the card about a folder that is gone has that button

// ---- How far a goal is, by its conditions: what is so once it is reached. SIA records them only for its own goal, and of a goal without them nothing is said.
function howFar(s, p) {
  const { met, total, conditions } = goalOf(s, p.id);
  if (!conditions) return `<h2>Not Known How Far It Is</h2><p>SIA’s list of what this goal asks for could not be read.</p>`;
  const not = conditions.filter((c) => c.met === false).length, unsure = total - met - not;
  const others = [not && `${not} ${not === 1 ? "is" : "are"} not yet`, unsure && `SIA cannot tell for ${unsure}`].filter(Boolean).join(", and ");
  return !total ? "" : `<h2>${met} of ${total} Met</h2><p>${others ? `The goal is reached when every condition is met. ${others}.` : "All that this goal asks for is so."}</p>`;
}
/** The list that a condition stands in while it is not met. It shows its first ones, so a link into it opens it (`condition` in main.js). */
const lacksIn = (p, c) => `${c.met === null ? "unsure" : "unmet"}${p.id}`;
/** What is not met stands open, first what is not so and then what SIA cannot tell. What is met stands closed, by the parts of the goal. */
function conditions(s, ui, p) {
  const { met, conditions: all } = goalOf(s, p.id), rows = (xs) => xs.map((c) => condition(s, ui, p, c)), so = (is) => (all ?? []).filter((c) => c.met === is);
  const lacks = (title, xs, most) => sec(title, xs.length ? list([cut(ui, lacksIn(p, xs[0]), rows(xs), most)]) : "", { note: xs.length });
  const parts = (p.goal.groups ?? []).map((g) => [g, all.filter((c) => c.group === g.id)]).map(([g, mine]) => { const xs = mine.filter((c) => c.met);
    return xs.length ? `<section data-key="${esc(g.id)}"><h3>${inline(g.text)} <small>${xs.length} of ${mine.length}</small></h3>${list(rows(xs))}</section>` : ""; });
  return `${lacks("Not Met Yet", so(false), 6)}${lacks("SIA Cannot Tell Yet", so(null), 4)}${met ? disclose(`met${p.id}`, "Met", met, parts.join("")) : ""}`;
}
/** One condition: what is to be so, what is in the way, and at the end what can change it. It opens where it stands, with all that the last check
 *  showed and how to check it. Closed, it has two lines of that and not its first sentence, because that often tells what is well already. */
function condition(s, ui, p, c) {
  const says = c.now || (c.met === false ? "What is in the way is not written down." : "What the last check showed is not written down.");
  return `<li class="row condition" data-row data-key="${esc(c.id)}"><details><summary class="main">${icon("go")}<span><span class="t">${inline(c.text)}</span>${c.met ? "" : `<small class="under">${inline([...says].slice(0, 300).join(""))}</small>`}</span></summary>
    <div class="note"><p>${inline(says)}</p>${c.how ? `<p>How to check: ${inline(c.how)}</p>` : ""}${c.byRun && !c.met ? "<p>No change alone makes this so. Real work over time does, or something that a person does.</p>" : ""}</div></details>${c.met ? "" : movers(s, ui, p, c)}</li>`;
}
const standsAt = (s, i) => ({ working: () => ["In work", esc(stepNow(s, i).name)].filter(Boolean).join(" at "), queued: () => `Up next, number ${i.rank}`, done: () => `Done ${ago(s, i.doneAt)}` }[i.state]?.() ?? wordOf(i));
/** What can change a condition: the open issues that say they are for it, else the one that was done last, and what is known where there is none. */
function movers(s, ui, p, c) {
  const open = c.issues.filter((i) => i.state !== "done"), rows = (open.length ? open : c.issues.slice(0, 1)).map((i) => `<li data-key="${esc(i.key)}">${state(i, standsAt(s, i))}<a href="${link(i)}">${inline(i.title)}</a></li>`);
  const none = open.length ? "" : p.whole === null ? "Not known if an issue is for this" : `No open issue ${p.whole ? "" : "here "}says it is for this`;
  const [sign, says] = c.byRun ? ["lines", "Only real use shows it"] : ["none", none];
  return `<ul class="movers" aria-label="What can change it">${cut(ui, `for${c.id}`, rows, 2)}${says ? `<li data-key="else"><span class="state">${icon(sign)}${says}</span></li>` : ""}</ul>`;
}
/** From an issue back to the condition that it is for. */
function servesNote(s, i, p) {
  const c = goalOf(s, p.id).conditions?.find((c) => c.issues.includes(i));
  return c ? verdict("projects", "", "Serves the goal", `<p>${{ true: "Met", false: "Not met yet", null: "SIA cannot tell yet" }[c.met]}: <a href="#/p/${esc(p.id)}" data-do="condition" data-to="${esc(c.id)}" data-open="${esc(lacksIn(p, c))}">${inline(c.text)}</a></p>`) : "";
}

export const disclose = (key, title, count, inside, open = false) => `<details class="fold" data-key="${esc(key)}" ${open ? "open" : ""}><summary>${icon("go")}<span>${title}</span> <small>${count}</small></summary>${inside}</details>`;
/** SIA's records name the issue that a worktree is for. The branch is not known before SIA looked at the folder. */
function worktrees(s, ui, p) {
  const changed = (n) => (n === null ? "" : n ? `, ${many(n, "file")} changed` : ", no changes");
  const rows = (p.worktrees ?? []).map((w) => { const i = w.issue && find(s, w.issue);
    return `<li data-key="${esc(w.folder)}">${i ? `<a href="${link(i)}">${inline(i.title)}</a>` : `<code>${esc(w.branch ?? w.folder.split("/").pop())}</code>`}<small>${w.yours ? "Yours" : "SIA’s"}${changed(w.changed)}. ${esc(w.folder)}</small></li>`; });
  return sec("Worktrees", rows.length ? `<ul class="trees">${cut(ui, `trees${p.id}`, rows, 6)}</ul><p class="note">SIA works on each issue in a copy of the project of its own, so your folder stays as it is${p.merges === "copy" ? " until you bring in what is finished" : ""}.${(p.worktrees ?? []).some((w) => !w.yours) ? " Read what is in SIA’s folders, but start nothing there, and no git either: what is in them could run as you." : ""}</p>` : "");
}

// ---- Up next: the line, and what SIA suggests.
export function nextPage(s, ui) {
  if (!isRead(s)) return unread(s, "Up Next");
  const q = queued(s), ideas = suggested(s), { running, atOnce, stopped, paused } = s.settings, free = atOnce !== null && atOnce > working(s).length;
  const kept = ideas.filter((i) => i.held !== null), fresh = (p) => suggested(s, p.id).filter((i) => i.held === null);
  const group = (title, xs, key, note = "", name = false) => sec(title, list([cut(ui, key, xs.map((i) => issueRow(s, i, { under: "suggested", name })), 6)].filter(Boolean)), { note });
  const row = (i) => `<li class="row next" ${attrs(i)}><span class="pos">${i.rank}</span><span class="cell"><a class="main" href="${link(i)}"><span class="t">${inline(i.title)}</span><small class="under">${[esc(project(s, i.project).name), inline(moveSays(i) || i.unsure || i.waitsFor)].filter(Boolean).join(". ")}</small></a>${signed(s, i)}</span><span class="acts">${more(i, `More for ${i.title}`)}</span></li>`;
  return { title: "Up Next", sub: running === false ? (q.length ? "Nothing starts until SIA runs." : "") : stopped ? `Goes on at ${esc(stopped.until)}. You can sort and ask meanwhile.` : paused ? "Paused. Nothing new starts." : atOnce === null ? "" : free && q.length ? "A place is free. The first one that waits for nothing starts in a moment." : `${atOnce} at once. The first one starts when a place is free.`,
    body: `<ol class="rows box queue">${q.map(row).join("") || `<li class="none">Nothing waits in line.</li>`}</ol>
    ${group("You Kept These for Later", kept, "kept", "", true)}${s.projects.map((p) => [p, fresh(p)]).sort((x, y) => x[1].length - y[1].length).map(([p, xs]) => group(`Suggested for ${esc(p.name)}`, xs, `of${p.id}`, xs.length > 7 ? `${xs.length}, the newest first` : "")).join("")}` };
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
  return { title: i.title, own: true, back: at >= 0 ? ["Today", "#/"] : [p.name, `#/p/${p.id}`], tools: walk + (ui.room === "phone" ? "" : acts) + (m.more.length ? more(i) : ""), bottom: ui.room === "phone" ? acts : "", body: `<article class="issue is-${k}" data-key="${esc(key)}" data-issue="${esc(key)}" data-saw="${esc(sawOf(i))}">
    <header><p class="meta" ${i.state === "working" && i.step !== null && !goesOn(s) ? place(i.step, progress(s, i).length) : ""}>${state(i)}<small>${[`<a href="#/p/${esc(p.id)}">${esc(p.name)}</a>`, esc(i.label), ui.room === "phone" ? "" : times].filter(Boolean).join(", ")}</small>${signed(s, i)}</p><h1 tabindex="-1" class="${i.title.length > 110 ? "long" : ""}">${inline(i.title)}</h1></header>
    <div class="cols"><div class="head">${head}</div><aside class="proof">${i.unsure ? verdict("question", "", "Not certain", `<p>${inline(i.unsure)}</p>`) : ""}${side}${servesNote(s, i, p)}${p.connected === false && !closedFor(s, i) ? verdict("lock", "", `${esc(p.name)} is not connected any more`, "<p>So nothing about this can be asked for here.</p>") : ""}</aside><div class="tail">${tail}</div></div></article>` };
}
/** A thing to know before deciding: its verdict in a few words, and what is behind it. */
const verdict = (shape, kind, title, inside = "") => `<section class="verdict ${kind}" data-key="v${title.replace(/\W/g, "").slice(0, 12)}">${icon(shape)}<div><h2>${title}</h2>${inside}</div></section>`;
const treeNote = (s, i) => { const w = treeOf(s, i); return w ? verdict("tree", "", "Its worktree", `<p><code>${esc(w.branch ?? w.folder)}</code></p>`) : ""; };
const nth = (n) => (NTH[n - 1] ? `at the ${NTH[n - 1]} try` : `at try ${n}`);
const agreed = (s, i) => { const r = i.review; return r ? verdict("done", "ok", `Passed ${esc(reviewOf(s, i))}${r.rounds > 1 ? ` ${nth(r.rounds)}` : ""}`, r.says ? `<p>${inline(r.says)}</p>` : "") : ""; };
const testNote = (i) => { const t = i.result?.tests; return !t ? "" : verdict(t.failed ? "failed" : "done", t.failed ? "bad" : "ok", t.failed ? `${many(t.failed, "test")} failed, ${t.passed} passed` : passedSays(t, "All"), t.added ? `<p>${many(t.added, "test")} ${t.added === 1 ? "is" : "are"} new, for this change.</p>` : ""); };
/** Where the change itself is: a pull request, or the version of SIA that it became. */
const outNote = (i) => { const to = i.need?.pull ?? i.result?.link, name = esc(to?.name ?? to?.text); return to ? verdict("tree", "", "The change itself", `<p>${to.url ? `<a href="${esc(to.url)}" target="_blank" rel="noopener noreferrer">${name}</a>` : name}</p>`) : ""; };
/** Where a finished change is, by what is known of the person's folder. One that is not there yet has a card of its own, and so has a folder that SIA cannot look into. */
function whereNote(s, ui, i, p) {
  const branch = esc(p.bring?.branch ?? ""), folder = `<code>${esc(p.target)}</code>`, said = didOf(lastClick(ui, p)); // then a card of its own says it
  if (i.nothing) return verdict("none", "", "Nothing was changed", "<p>When SIA was done, the project was as before. It may have had all of this already.</p>");
  if (i.inFolder && !said) return verdict("done", "ok", branch ? `In your branch ${branch}` : "In your folder", `<p>${folder}${branch ? " is on another branch now." : ""}</p>`);
  if (i.leftOut && !said) return verdict("dropped", "", "Not in your folder as SIA made it", `<p>You left it out, or you changed or removed it there since. SIA does not offer it any more.</p>${offerAgain(s, ui, p, i)}`);
  return outNote(i);
}
/** The text of an issue. With a title it stands closed under that. The copy that SIA adds for its programs stands by itself under it: nobody has to read that, and everybody can. */
function textOf(ui, key, whole, most, title = "") {
  const { text, copy } = copyOf(whole);
  return `${title ? disclose(`all${key}`, title, lasts(text), `<div class="text">${md(text)}</div>`) : fold(ui, key, text, "", most)}${copy === null ? "" : disclose(`copy${key}`, "Copy for SIA’s Programs", "what SIA proposed, as data", `<pre data-scroll tabindex="0">${esc(copy)}</pre>`)}`;
}
/** What was asked. Of one that has no number, SIA has only the text that waits, and that stands on the page already. */
const asked = (ui, i, text = i.ask) => sec(!text || (i.need?.whole && sameText(text, i.need.whole)) ? "" : i.from.who === "you" ? "What You Asked For" : i.from.who === "other" ? "What Was Asked For" : "What SIA Proposed", `${textOf(ui, `ask${i.key}`, text ?? "")}${i.askWhole === false ? `<p class="note">The end is cut off here.</p>` : ""}`);
const noteOf = (s, ui, i) => (i.result?.note ? sec(`What Was Written at ${esc(reviewOf(s, i).replace(/^the r/, "the R"))}`, fold(ui, `note${i.key}`, i.result.note, "", 360), { note: "Written for programmers" }) : "");
/** What a finished change does, in a sentence. Where SIA could not read one in the note that was written at the review, the note itself stands in its place, open. */
const summary = (s, i) => { const r = i.result; return r?.says || !r?.note ? lead(r?.says) : `<div class="raw"><div class="text ${r.note.length > 420 ? "" : "lead"}" data-key="raw${esc(i.key)}">${md(r.note)}</div><p class="note">This is the note as it was written at ${esc(reviewOf(s, i))}. SIA found no summary in it.</p></div>`; };
/** What was not run or not done. It is a sentence or a list. */
const leftOpen = (r) => (r?.care ? verdict("failed", "care", "Left open", md(r.care)) : "");
const tryIt = (ui, i) => (i.result?.try ? sec("How to Try It", fold(ui, `try${i.key}`, i.result.try)) : "");
const FILE_KINDS = { new: "New", deleted: "Deleted" };
function files(i) {
  if (!i.files?.length) return ""; // null is not known, and then nothing is said
  return disclose(`files${i.key}`, many(i.files.length, "changed file"), i.filesWhole === false ? "and more" : "", `<ul class="files">${i.files.map((f) => `<li data-key="${esc(f.path)}"><div><code>${esc(f.path)}</code><small>${FILE_KINDS[f.kind] ?? ""}</small></div></li>`).join("")}</ul>`);
}
const WHO = { you: "<b>You</b> ", sia: "<b>SIA</b> " };
const past = (s, i, open = false) => (!i.log.length ? "" : disclose(`log${i.key}`, "What Happened", many(i.log.length, "entry", "entries"), `<ol class="log">${[...i.log].reverse().map((l) => `<li>${WHO[l.who] ?? ""}<span>${inline(l.text)}</span> <small>${ago(s, l.at)}</small></li>`).join("")}</ol>`, open));
const lead = (text) => (text ? `<p class="lead">${inline(text)}</p>` : "");

const wentBack = (n, verb) => (n > 1 ? `${verb} ${n === 2 ? "twice" : `${n} times`}` : verb);
/** How long a station worked on it, each time that it came there. */
function tookThere(s, i, x) {
  const took = x.rounds.map((r) => r.took).filter(Boolean), now = x.state === "now" ? roundNow(s, i) : null;
  return now && isLate(x, now) ? `<b>${span(now.took)}, usually ${span(usualFor(x, now).usual)}</b>` : took.length > 2 ? `${took.length} times, ${span(took.reduce((a, b) => a + b, 0))} in all` : took.map(span).join(", then ");
}
/** What happened at a station, a line for each thing: that it went back from there, that it stands still there now, that it passed. */
function happenedAt(s, i, p, x, { held, isLast }) {
  const back = x.rounds.filter((r) => r.out === "back"), sent = back.filter((r) => !r.asked), again = back.length - sent.length, failed = x.rounds.filter((r) => r.out === "failed").length, passed = x.state === "done" && !held;
  const left = (n, verb) => (n ? `<p class="sent">${icon("sent")}<span>${wentBack(n, verb)}</span></p>` : ""), whys = sent.filter((r) => r.why), waited = x.rounds.reduce((sum, r) => sum + r.waited, 0), time = i.since === null ? "" : `, for ${age(s, i.since)}`;
  const stillThere = i.partWay !== null ? "Stopped here" : { question: "Stands still for your answer", review: i.need?.pull ? "Left to you to merge" : "Waits for your yes" }[i.need?.kind] ?? "Did not work here";
  return [whys.map((r) => `<p class="sent">${icon("sent")}<span>Sent back: ${inline(r.why)}</span></p>`).join(""), left(sent.length - whys.length, "Sent back"), left(again, "Went back after your answer"),
    failed > (held ? 1 : 0) || (failed && !held) ? `<p>${wentBack(held && i.need.kind === "failed" ? failed - 1 : failed, "Did not work")}.</p>` : "", passed && back.length + failed ? `<p>Passed ${nth(back.length + failed + 1)}.</p>` : "",
    x.state === "now" ? `<p>${inline(nowDoing(s, i))}</p>` : held ? `<p class="k-${kindOf(i)}">${stillThere}${time}.</p>` : passed && waited >= 1 ? `<p>It stood still for ${span(waited)}.</p>` : x.rounds.at(-1)?.out === "stopped" && i.state !== "done" ? "<p>Stopped here.</p>" : "",
    x.state === "todo" && isLast && (p.merges === "ask" || i.touches) ? "<p>Asks you first.</p>" : ""].join("");
}
const TO_DO = { done: ["done", "done", "done"], now: ["now", "working", "now"], later: ["todo", "none", "to come"] }, MOST_TO_DO = 7, LAST_STEPS = 5;
/** What is to be done at this station, as the list of the station itself says it. Of a long one the part around the entry that it is at is in sight. */
function planOf(ui, i, todo) {
  const key = `plan${i.key}`, all = ui.open.has(key) || todo.length <= MOST_TO_DO + 1, first = Math.max(0, Math.min(todo.length - MOST_TO_DO, todo.findIndex((x) => x.state !== "done") - 1));
  const rows = (all ? todo : todo.slice(first, first + MOST_TO_DO)).map(({ text, state }) => { const [kind, sign, says] = TO_DO[state]; return `<li class="${kind}">${icon(sign)}<span>${inline(text)}<span class="sr">, ${says}</span></span></li>`; });
  return !todo.length ? "" : `<h3>Plan <small>${todo.filter((x) => x.state === "done").length} of ${todo.length} done</small></h3><ul class="plan">${rows.join("")}${all ? "" : `<li class="rest" data-key="rest">${button(`Show All ${todo.length}`, "open", { kind: "plain small", data: `data-open="${esc(key)}"` })}</li>`}</ul>`;
}
/** What goes on at the station that it is at. The steps have the same height however many there are, so that nothing below them moves when one comes. */
function atWork(s, ui, i) {
  const news = newsOf(s, i);
  if (!news) return "";
  const { steps, going, last, todo } = news, rows = [...last.map((x) => [x, true]), ...going.slice(1).map((x) => [x, false])].reverse().slice(0, LAST_STEPS), timed = rows.some(([x]) => x.at !== null);
  return `<div class="now-here" data-key="now"><p>${goingOn(s, news, true)}</p>${planOf(ui, i, todo)}
    ${steps ? `<h3>Last Steps <small>${steps} at this station so far</small></h3><ol class="last-steps" style="--rows:${LAST_STEPS}">${rows.map(([x, over]) => `<li class="${over ? "" : "going-on"}">${timed ? `<small>${x.at === null ? "" : clock(x.at)}</small>` : ""}<span>${stepSays(x, { over, room: true })}</span></li>`).join("")}</ol>` : ""}</div>`;
}
const AT = { done: ["done", "passed"], now: ["working", "now"], todo: ["none", "to come"] };
/** The way of an issue through the stations of its Line. "" where nothing of it is on record. One in work has at least the station that it is at, with `now`, what goes on there. */
function stationsOf(s, i, p, h = "h3", now = "") {
  const known = wayOf(s, i), way = known.length ? known : i.state === "working" ? progress(s, i).map((x) => ({ ...x, rounds: [] })) : [];
  return !way.length ? "" : `<ol class="steps ${goesOn(s) ? "still" : ""}">${way.map((x, k) => {
    const held = i.state === "needs" && i.step !== null && k === Math.min(i.step, way.length - 1), untested = i.untested && x.id === "check" && x.rounds.length > 0, lacks = known.length > 0 && x.state === "done" && !held && (untested || !x.rounds.length), none = untested ? "no tests to run" : i.nothing ? "not needed" : "not on record", [sign, says] = held ? [kindOf(i), "stands still"] : lacks ? ["none", none] : AT[x.state] ?? AT.todo;
    const time = lacks ? none : tookThere(s, i, x);
    return `<li class="${held ? "held" : lacks ? "todo" : x.state} ${x.state === "now" && roundNow(s, i) ? "goes" : ""}" data-key="s${k}" ${place(k, way.length)} ${x.state === "now" ? `aria-current="step"` : ""}>${icon(sign, held ? `k-${sign}` : "")}<div><${h}>${esc(x.name)}${lacks ? "" : `<span class="sr">, ${says}</span>`}${time ? ` <small>${time}</small>` : ""}</${h}>${happenedAt(s, i, p, x, { held, isLast: k === way.length - 1 })}${x.state === "now" ? now : ""}</div></li>`; }).join("")}</ol>${i.step === null ? `<p class="note">At which station it stands now is not known.</p>` : ""}`;
}
const onLine = (l, name = esc(l.name)) => (l.id ? `<a href="#/line/${esc(l.id)}">${name}</a>` : name);
const itsWay = (s, i, p) => sec("Its Way Through the Line", stationsOf(s, i, p), { note: onLine(lineOf(s, i)) });

/** What a finished change changed, file by file. The page asks for it when a person looks at the issue. Until then nothing stands here, and also where SIA cannot tell. */
function changed(ui, { changedBy: run }) {
  const has = ui.changes.get(run), says = (text, more = "") => sec("What Changed", `<p class="none" ${more}>${text}</p>`);
  if (has === null) return says("SIA looks up what it changed.", `role="status"`);
  if (has?.files?.length) return sec("What Changed", filesOf(ui, run, has), { note: changeSays(has) });
  return has?.files || has?.why ? says(whyNone(has)) : "";
}
function review(s, ui, i, p) {
  const r = i.result ?? {}, bare = !r.says;
  // What nobody knows weighs as much as what speaks against it, so it stands above what speaks for it.
  const gaps = `${r.tests ? "" : verdict("none", "", "No test results", `<p>SIA has none on record for this change.</p>`)}${r.care == null ? verdict("none", "", "Not known what is left open", `<p>${r.note ? "SIA could not read it in the note." : "SIA has nothing on record about it."}</p>`) : ""}`;
  return { head: `${adviceCard(s, i)}${fold(ui, `q${i.key}`, i.need.text ?? "", r.says ? "" : "lead", 280)}${summary(s, i)}${bare ? asked(ui, i) : ""}`,
    side: `${leftOpen(r)}${i.touches ? verdict("lock", "care", `Touches ${esc(i.touches)}`, `<p>That is why only you can let it in.</p>`) : ""}${gaps}${agreed(s, i)}${testNote(i)}${outNote(i)}`,
    tail: `${changed(ui, i)}${tryIt(ui, i)}${bare ? "" : asked(ui, i)}${itsWay(s, i, p)}${r.says ? noteOf(s, ui, i) : ""}${files(i)}${past(s, i)}` };
}
/** What SIA would answer and why, signed. It stands right above what the person can answer. Why SIA left an issue to them stands with the question already. */
const adviceCard = (s, i) => { const a = i.advice, own = isLeft(i) ? "" : a?.alone; return a ? `<section class="advice signed" data-key="advice"><h2>${wouldSay(a)}</h2><p>${inline(a.why)}</p>${own ? `<p class="note">${ownLook(own)}</p>` : ""}<div class="foot"><span class="name" aria-label="SIA">SIA</span><small>${ago(s, a.at)}</small></div></section>` : ""; };
/** The choices stand with what they answer, on every width, and the person's own words under them. Those of another question are other buttons and another field, so that no click and no word that was meant for one lands in the next. */
function choices(s, ui, i, says, send, act) {
  const { main, answers: all } = movesOf(s, i), xs = all.filter((a) => a.act !== "reply"), own = all.length > xs.length, saw = esc(sawOf(i));
  return `${adviceCard(s, i)}${xs.length ? `<div class="choices" data-key="c${saw}">${xs.map((a) => `<button type="button" class="choice ${a.no ? "no" : ""}" data-do="${a.act}" ${on(i)} data-text="${esc(a.text ?? "")}" data-anchor="${a.act}${esc(i.key)}" ${hint("", a.key)}><b>${inline(a.label)}</b>${a.lean ? `<small>SIA would take this${a.act === "follow" && a.no ? ", and its reason goes along" : ""}.</small>` : ""}</button>`).join("")}</div>` : ""}
    ${closedFor(s, i) ? closedCard(s, closedFor(s, i)) : !own ? (main?.act === "type" ? byHand(s, main) : xs.length ? "" : `<p class="note">${waitsForStart(s, i) ? START_FIRST : `SIA takes no answer to this here. ${canNow(s, ui, i)}`}</p>`) : `<div class="write" data-key="w${saw}"><label for="own">${xs.length ? "Or in your own words" : says}</label>${ownField("own", sawOf(i), wroteTo(ui, i), { more: `data-id="${esc(i.key)}" data-send="${act}"` })}${button(send, act, { kind: xs.length ? "" : "solid", data: on(i), tip: "Send your words", key: "⌘↩" })}</div>`}${wrong(ui, i.key)}`;
}
const START_FIRST = "Start SIA first. Then it can go on with this here.";
/** What a person can do now with something that waits and cannot be decided here. */
const canNow = (s, ui, i) => { const { main } = movesOf(s, i), next = onward(s, ui, i); return `${main ? `You can open ${main.label.endsWith("GitHub") ? "it on GitHub" : "its page"}` : "You can only read it"}${next ? `${main ? ", or" : " and"} go on to the next one` : ""}.`; };
/** How much of a text stands open above the choices, about twenty lines. A longer one folds, so that they are never pushed out of sight. */
const OPEN = 1700;
/** What a yes changes, one comparison or two: with the text that was approved, and with the one that stands there now when somebody changed it since. */
const COMPARED = { approved: ["What a Yes Changes in the Text That Was Approved", "SIA compared the two texts"], now: ["What a Yes Changes in the Text as It Stands Now", "Somebody changed it since"] };
const isCompared = (all) => all.every((x) => x.lines.length); // else SIA says why not
function changeOf(ui, id, all) {
  return all.map((x) => { const [title, note] = COMPARED[x.of]; return sec(all.length > 1 ? title : "What Would Change", comparisonOf(ui, `${id}.${x.of}`, x), { note: x.lines.length ? note : "" }); }).join("");
}
/** The parts of a request by the names that SIA gives them. The others are called as SIA calls them. */
const AFTER = "The whole Order after the change";
const PARTS = { [AFTER]: "The Order After the Change", "SIA's note on that round": "SIA’s Note on That Round", "The whole spec": "The Whole Spec" };
/** All that an answer depends on stands above the choices: the reason, and then what a yes is for. The whole question stands there where it says more than its first words, the reason and the choices, and with it what of the advice it does not have. */
function question(s, ui, i, p, said) {
  const q = i.need, id = i.key, why = reasonOf(i), { starts } = q;
  const whole = !q.parts.length && saysMore(q) && [q.whole, ...why.split(/\n\s*\n/).filter((x) => !sameText(x, q.whole))].join("\n\n");
  // Above a change the reason is short, because the person decides on what changes.
  const reason = !why || whole ? "" : q.change ? fold(ui, `y${id}`, why, "why", ui.room === "phone" ? 180 : 400, q.marked, 4) : fold(ui, `y${id}`, why, "", OPEN, q.marked);
  const after = (x) => q.change && x.title === AFTER; // where SIA compared nothing, all of it stands open
  const parts = q.parts.map((x, k) => after(x) && isCompared(q.change) ? textOf(ui, `w${id}.${k}`, x.text, OPEN, PARTS[AFTER]) : sec(starts && !k ? "What SIA Would Do" : esc(labelOf(PARTS, x.title, x.title ?? "What You Would Accept")), textOf(ui, `w${id}.${k}`, x.text, after(x) ? Infinity : OPEN))).join("");
  return { head: `${said ? "" : fold(ui, `q${id}`, q.text ?? "", "lead", OPEN)}${reason}${q.change ? changeOf(ui, id, q.change) : ""}${whole ? sec("The Whole Question", fold(ui, `w${id}`, whole, "", OPEN, q.marked)) : parts}${starts ? asked(ui, i) : ""}
      ${choices(s, ui, i, "Your answer", "Answer", "answerText")}`,
    side: `${starts ? goesOver(s, i) : ""}${stoodStill(s, i)}${p.closed && !starts ? atEnd(i, p) : ""}${aroundIt(q)}${outNote(i)}`, tail: `${starts ? "" : asked(ui, i)}${itsWay(s, i, p)}${files(i)}${past(s, i)}` };
}
/** The stations that lie before it, once it begins. */
const goesOver = (s, i) => { const l = lineOf(s, i), steps = stepsOf(s, i).map((x) => esc(x.name)).join(", "); return steps ? verdict("lines", "", `Goes over ${onLine(l, esc(lineName(l)))}`, `<p>${steps}.${l.usual ? ` Usually ${span(l.usual)}.` : ""}</p>`) : ""; };
/** What SIA itself says around a question. */
const aroundIt = ({ own }) => (own.length ? verdict("write", "", "About Your Answer", own.map((l) => `<p>${inline(l)}</p>`).join("")) : "");
/** What comes after the last station of one that is in work. */
const atEnd = (i, p) => { const says = p.closed ? closedNote(p, `SIA takes no issues for ${esc(p.name)} now, so this does not go in yet.`) : i.touches ? `It touches ${esc(i.touches)}, so it waits for you.` : mergesSay(p); return says ? verdict(p.closed ? "lock" : "review", p.closed?.settledBy ? "care" : "", "At the end", `<p>${says}</p>`) : ""; };
/** Which station a question holds up. */
const stoodStill = (s, i) => { const { name } = stepNow(s, i); return i.begun === null || !name ? "" : verdict("working", "", `${esc(name)} stands still`, `<p>On ${onLine(lineOf(s, i), esc(lineName(lineOf(s, i))))}${i.since === null ? "" : `, for ${age(s, i.since)}`}.</p>`); };
/** What keeps every change of a project from being finished, whatever it changes: its tests do not pass without it either. */
const testsFirst = (p) => (!lacksTests(p) ? "" : verdict("failed", "closed care", p.tests.passed === false ? `The tests of ${esc(p.name)} do not pass without this change either` : `Nobody has seen the tests of ${esc(p.name)} pass yet`,
  `<p>SIA finishes nothing for ${esc(p.name)} until they pass, and the test command can be the cause. <a href="#/p/${esc(p.id)}">See what SIA found, or change the command</a></p>`));
function failed(s, ui, i, p) {
  const q = i.need, way = itsWay(s, i, p);
  return { head: `${fold(ui, `q${i.key}`, q.text ?? "SIA did not record why.", "lead", OPEN)}${testsFirst(p)}${choices(s, ui, i, "What should it do instead?", "Try This", "retryText")}${q.tried?.length ? sec("What It Tried", `<ol class="tried">${q.tried.map((x) => `<li>${inline(x)}</li>`).join("")}</ol>`) : ""}`,
    side: `${testNote(i)}${verdict("done", "ok", "Your project is as it was", i.partWay !== null || i.files?.length ? `<p>The work so far is kept in a worktree of its own.</p>` : "<p>Nothing of this went in.</p>")}`, tail: `${asked(ui, i)}${way}${noteOf(s, ui, i)}${files(i)}${past(s, i, !q.tried?.length && !way)}` };
}
function inWork(s, ui, i, p) {
  const l = lineOf(s, i), now = atWork(s, ui, i), way = stationsOf(s, i, p, "h2", now);
  return { head: `${way || `<p class="none">SIA’s data does not say which station it is at.</p>`}${way && i.step !== null ? "" : now}`,
    side: `${timing(s, i) ? verdict("queued", "", timing(s, i), `<p>${i.since === null ? "" : `Started ${ago(s, i.since)}.`} ${l.usual ? `On ${onLine(l, esc(lineName(l)))}, an issue usually takes ${span(l.usual)}.` : l.id ? `It is on ${onLine(l, esc(lineName(l)))}.` : ""}</p>`) : ""}${atEnd(i, p)}${treeNote(s, i)}`, tail: `${asked(ui, i)}${files(i)}${past(s, i, !way)}` };
}
function finished(s, ui, i, p) {
  const r = i.result, d = decisionOn(s, i);
  return { head: `${bringCard(s, ui, p, i)}${i.changedBy && awaitsFolder(p) ? folderCard(p) : ""}${summary(s, i)}${r?.says ? "" : asked(ui, i)}`,
    side: `${d ? `<ul class="signeds">${signedItem(s, ui, d, { name: false })}</ul>` : ""}${leftOpen(r)}${agreed(s, i)}${testNote(i)}${whereNote(s, ui, i, p)}`, tail: `${changed(ui, i)}${tryIt(ui, i)}${r?.says ? asked(ui, i) : ""}${itsWay(s, i, p)}${r?.says ? noteOf(s, ui, i) : ""}${files(i)}${past(s, i)}` };
}
/** What stands before work begins, or after the person stopped it. Then what was changed so far stays in view. */
function waitingIdea(s, ui, i, p) {
  const yes = movesOf(s, i).main, typedYes = yes?.act === "type" ? verdict("question", "closed care", "It waits for your yes", byHand(s, yes)) : "";
  const way = itsWay(s, i, p), reason = reasonOf(i);
  const why = halted(i) ? lead(`You stopped it ${ago(s, i.since)}. What was changed so far is kept, and it goes on from there.${waitsForStart(s, i) ? ` ${START_FIRST}` : ""}`) : i.state !== "suggested" || i.from.who !== "sia" ? "" : reason ? fold(ui, `why${i.key}`, reason, "lead", 420) : lead(NO_REASON);
  const line = i.state !== "queued" ? "" : verdict("queued", "", `Number ${i.rank} in line`, `<p>${i.waitsFor ? inline(i.waitsFor) : goesOn(s) ? `Work goes on ${esc(goesOn(s))}.` : s.settings.paused ? "New work is paused." : "It starts when a place is free."}</p>`);
  return { head: `${adviceCard(s, i)}${closedFor(s, i) ? closedCard(s, p) : ""}${typedYes}${why}${asked(ui, i, i.state === "suggested" && i.from.says ? proposalOf(i.ask).rest : i.ask)}`, side: `${line}${treeNote(s, i)}${i.state !== "dropped" ? goesOver(s, i) : ""}`, tail: `${way}${files(i)}${past(s, i, !way)}` };
}

/** Why the last click there did nothing. It stands where the click was, and the words stay in the field. */
export const wrong = (ui, at) => (ui.wrong?.at === at ? `<p class="wrong" role="alert" data-key="wrong">${icon("failed")}<span>${inline(ui.wrong.text)}</span></p>` : "");

export const missing = () => ({ title: "Not Here Any More", back: ["Today", "#/"], body: `<p class="intro"><a href="#/">Go to Today</a></p>` });
