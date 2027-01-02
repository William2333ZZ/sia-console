// The window around a view: a sidebar and a toolbar, or a tab bar where there is less room. Above the view stands what is true of all of SIA:
// that it is paused, what could not be read, and what of the person's own did not arrive. Pure functions from the state to HTML.
import { needsYou, working, queued, nameOf, issueOf, sawOf, standsFor } from "./work.js";
import { esc, inline, link, find, project, connected, chooseFolder, hasFolderCard, plain, icon, tool, button, typed, sentence, ownField, many, when } from "./parts.js";
import { roundNow } from "./floor.js";
import { STARTS, mayAny, movesOf, runsIt, sia } from "./buttons.js";
import { notice } from "./over.js";
import * as views from "./views.js";
import { linePage, linesPage } from "./lines.js";
import { today } from "./today.js";

/** The address "#/i/#4" as { view: "i", a: "#4" }: the view, and what it is about. */
export const route = (hash) => { const [, view = "", a = ""] = decode(hash).match(/^#\/([^/]*)\/?(.*)$/) ?? []; return { view, a }; };
const decode = (hash) => { try { return decodeURIComponent(hash); } catch { return ""; } };

export function viewOf(s, ui) {
  const { view, a } = ui.route;
  return ({ p: () => views.projectPage(s, ui, a), projects: () => views.projectsPage(s), i: () => views.issuePage(s, ui, a), next: () => views.nextPage(s, ui), lines: () => linesPage(s, ui), line: () => linePage(s, ui, a) }[view] ?? (() => today(s, ui)))();
}
/** What a view is called on the button that leads back to it. */
export function nameAt(s, hash) {
  const { view, a } = route(hash);
  return { p: () => project(s, a)?.name, i: () => { const i = find(s, a); return i && plain(i.title); }, projects: () => "Projects", next: () => "Up Next", lines: () => "Lines", line: () => s.lines.find((l) => l.id === a)?.name }[view]?.() ?? "Today";
}

const PLACES = [["#/", "Today", "today", ""], ["#/projects", "Projects", "projects", "projects"], ["#/next", "Up Next", "next", "next"], ["#/lines", "Lines", "lines", "lines"]];
const isHere = ({ view }, v) => view === v || (v === "projects" && view === "p") || (v === "lines" && view === "line");
const badge = (n, says) => (n ? `<b class="badge" aria-label="${n} ${says}">${n}</b>` : "");
/** The word of a place. "Lines" has a mark of work: a view can have its own far below the edge, and the navigation is always in sight. */
function word(s, label) {
  const all = label === "Lines" ? working(s) : [];
  return `<span ${all.some((i) => roundNow(s, i)) ? `class="goes"` : ""}>${label}${all.length ? `<span class="sr">, ${all.length} in work</span>` : ""}</span>`;
}
function sidebar(s, ui) {
  const r = ui.route, row = (hash, label, sym, on, end = "") => `<a href="${hash}" ${on ? `aria-current="page"` : ""}>${icon(sym)}${word(s, label)}${end}</a>`;
  return `<aside class="sidebar" id="sidebar" data-scroll aria-label="Sidebar"><button type="button" class="brand" data-do="app" data-anchor="app" aria-haspopup="menu" aria-label="SIA, menu"><span class="name">SIA</span>${icon("pick")}</button>
    <nav aria-label="Main">${row("#/", "Today", "today", r.view === "", badge(needsYou(s).length, "wait for you"))}${row("#/next", "Up Next", "next", r.view === "next", queued(s).length ? `<small>${queued(s).length}</small>` : "")}${row("#/lines", "Lines", "lines", isHere(r, "lines"))}</nav>
    <nav aria-label="Projects"><h2>Projects</h2>${row("#/projects", "All Projects", "projects", r.view === "projects")}${connected(s).map((p) => `<a data-key="${esc(p.id)}" class="sub" href="#/p/${esc(p.id)}" ${r.view === "p" && r.a === p.id ? `aria-current="page"` : ""}><span>${esc(p.name)}</span>${badge(needsYou(s, p.id).length, "wait for you")}</a>`).join("")}</nav></aside>`;
}

const DID = { answer: "Your answer", accept: "Your yes", retry: "Your yes", dismiss: "Your no", drop: "Your no", hold: "Your stop", restore: "Your change", first: "Your change", ask: "What you asked for", pause: "The pause", unpause: "The end of the pause" };
/** What a person did and SIA did not get, or nobody knows. It stands on every page until they try again or put it away. */
function moveBanner(s, ui, m) {
  const i = issueOf(s, m), title = m.title && (m.made ? `<a href="${link({ key: m.made })}">${inline(m.title)}</a>` : inline(m.title)), about = i ? ` on <a href="${link(i)}">${inline(nameOf(i))}</a>` : title ? `, “${title}”,` : "", failed = m.phase === "failed";
  const again = m.name === "ask" || !m.was || (standsFor(i, m) && i.can.includes(m.name)), wrote = again || (m.wrote && ui.drafts[sawOf(m.was)]) ? "" : m.body?.text ?? m.body?.reason; // where they stand in a field, they are not said here
  const acts = failed ? `<span class="acts">${again && !m.filed ? button(m.name === "ask" ? "Open It Again…" : "Try Again", "again", { data: `data-m="${m.id}"` }) : ""}${button("Put Away", "forget", { kind: "plain", data: `data-m="${m.id}"` })}</span>` : "";
  return one(`m${m.id}`, failed ? "failed" : "question", `<b>${DID[m.name]}${about} ${!failed ? "may not have reached SIA" : m.unknown ? "is not in SIA’s records" : m.filed ? "did not start" : "did not reach SIA"}.</b> ${esc(m.why)}${failed && wrote ? ` It said: “${inline(wrote)}”` : ""}`, acts);
}
/** Whether the person's words to it have a place on its page. */
const takesWords = (s, i) => movesOf(s, i).answers.some((m) => ["reply", "refuse"].includes(m.act));
/** What the person wrote to a question that is gone, with nothing of it sent: the words stand here, whole, until the person puts them away. */
function strays(s, ui) {
  if (s.asOf === null) return "";
  const has = (saw) => s.issues.some((i) => sawOf(i) === saw && takesWords(s, i)) || s.moves.some((m) => m.was && sawOf(m.was) === saw && ["waiting", "sending", "unsure"].includes(m.phase));
  return Object.entries(ui.drafts).filter(([saw, d]) => d.text.trim() && !has(saw)).map(([saw, d]) => { const data = `data-saw="${esc(saw)}"`;
    return one(`d${saw}`, "question", `<b>What you wrote was not sent.</b> It was for “${inline(d.asks)}”${d.name ? ` on ${inline(d.name)}` : ""}, which does not wait for you any more.${ownField("", saw, d.text, { more: `aria-label="What you wrote"` })}`, `<span class="acts">${button("Copy", "copy", { data, name: "Copy what you wrote" })}${button("Put Away", "wordsGone", { kind: "plain", data })}</span>`); }).join("");
}
/** It has a key, as all that comes and goes above a view: without one, morph.js would build the view anew, and what a person opened in it would close. */
const one = (key, sym, text, act = "") => `<div class="banner" role="status" tabindex="-1" data-key="${esc(key)}">${icon(sym, `k-${sym}`)}<span>${text}</span>${act}</div>`;
function notRunning(s, { start }) {
  const why = s.settings.refused, says = `<b>SIA is not running.</b> ${why ? `Its last start was refused: ${inline(why)}` : "You can decide, ask and sort, and it takes that up when it runs."}`, now = start === STARTS;
  if (!runsIt(s)) return [says];
  return [start && !now ? inline(start) : why ? says : `${says} Once started, it works in the background, and is back when you log in after a restart, until you stop it.`, button(now ? "Starting…" : "Start SIA", "start", { data: now ? "disabled" : "" })];
}
// SIA's own sentence for a pause after failures (kernel/gates.py). It names each of these Runs by a number, which says nothing to a person.
const IN_A_ROW = /^the last (\d+) Runs with (.+?)(?: \(Runs [\d, ]+\))? all failed( or stopped without their model service)?\.?$/i;
/** Why SIA gives out no new work after failures, and what opens it again. `part`: whether other work goes on, so that the name of the program matters. */
function inARow(why, part = false) {
  const [all, n, program, lost] = IN_A_ROW.exec(why ?? "") ?? [];
  if (!all) return why ? inline(sentence(why)) : "Its last tries all failed.";
  return `${part ? "The" : "Its"} last ${Number(n) === 1 ? "try" : `${n} tries`}${part ? ` with ${esc(program)}` : ""} did not work${lost ? " or lost their connection to the model. It goes on by itself once one of them works" : ""}.${part || lost ? "" : " See why before you start it again."}`;
}
/** The programs that get no new work until the person does something: one whose login does not work, and one of several whose work failed again and again.
 *  SIA says why in its own words, which name the program. */
function heldBack(s, goOn) {
  return (s.settings.held ?? []).map((h, k) => h.kind === "login" ? one(`login${k}`, "failed", `<b>${inline(sentence(h.why))}</b> Type this in a terminal. Once the login works, what waits for it goes on by itself.${typed(sia(s, h.settledBy))}`)
    : h.kind === "failures" && !s.settings.paused ? one(`part${k}`, "queued", `<b>SIA paused a part of its work.</b> ${inARow(h.why, true)} The rest goes on.`, goOn) : "").join("");
}
const MOST = 2;
/** The person's folder of a project is not there any more. */
const isGone = (s, t) => t.what === "folders" && project(s, t.project)?.folderGone === true;
export function banners(s, ui) {
  const { stopped, paused, running } = s.settings, has = s.projects.length > 0;
  const off = running === false && has;
  const setup = has ? s.home?.setup : null, goOn = mayAny(s, "unpause") ? button("Start Again", "pause", { key: "P", tip: "Start new work again", data: `data-to="unpause"` }) : "";
  const trouble = s.trouble.filter((t) => (has || !["settings", "server"].includes(t.what)) && !(isGone(s, t) && hasFolderCard(s, ui, project(s, t.project)))).map((t, k) => one(`trouble${k}`, t.soon ? "queued" : "failed", `<b>${inline(t.text)}</b>${t.since ? ` What you see is from ${when(s, t.since)}.` : ""}${t.what === "server" ? ` ${views.again(t)}` : ""}`, isGone(s, t) ? chooseFolder(project(s, t.project)) : ""));
  const still = off ? "Nothing new starts." : "What is in work goes on, and nothing new starts.";
  return [
    ...s.moves.filter((m) => ["failed", "unsure"].includes(m.phase)).map((m) => moveBanner(s, ui, m)),
    strays(s, ui),
    s.home?.viewOnly ? one("only", "lock", `<b>You can only look here.</b> ${esc(s.home.viewOnly)}`) : "",
    setup ? one("setup", "failed", `${inline(setup.text)}${typed(setup.command)}`) : "",
    off ? one("off", "failed", ...notRunning(s, ui)) : "",
    heldBack(s, goOn),
    stopped ? one("stopped", "queued", `<b>${inline(sentence(stopped.why))}</b> Everything waits where it is and goes on by itself at ${esc(stopped.until)}. You can still decide, ask and sort.`) : "",
    ...trouble.slice(0, trouble.length > MOST + 1 && !ui.open.has("trouble") ? MOST : undefined),
    trouble.length > MOST + 1 && !ui.open.has("trouble") ? `<p class="rest" data-key="trouble">${button(`Show ${many(trouble.length - MOST, "More Thing")} That Could Not Be Read`, "open", { kind: "plain", data: `data-open="trouble"` })}</p>` : "",
    paused && !stopped ? one("paused", "queued", paused.by === "sia" ? `<b>SIA paused itself.</b> ${inARow(paused.why)} ${still}` : `<b>You paused SIA${paused.since ? ` ${when(s, paused.since)}` : ""}.</b> ${paused.why ? `“${inline(paused.why)}” ` : ""}${still}`, goOn) : "",
  ].join("");
}

export function shell(s, ui) {
  const v = viewOf(s, ui), has = s.projects.length > 0 && !(v.own && ui.route.view !== "i"), { room, route: r } = ui, mac = room === "mac", w = needsYou(s).length, asks = mayAny(s, "ask");
  const tabs = (kind) => `<nav class="tabs ${kind}" aria-label="Main">${PLACES.map(([hash, label, sym, x]) => `<a href="${hash}" ${isHere(r, x) ? `aria-current="page"` : ""}>${kind === "low" ? icon(sym) : ""}${word(s, label)}${x === "" ? badge(w, "wait for you") : ""}</a>`).join("")}</nav>`;
  const toggle = has && room !== "phone" ? tool("sidebar", "side", ui.side ? "Hide Sidebar" : "Show Sidebar", { key: "⌃⌘S", kind: "plain" }) : "";
  const [backName, backHash] = (v.back && (ui.behind ?? v.back)) || [], backTo = v.back ? `<button type="button" class="btn tool plain" data-do="back0" data-go="${esc(backHash)}" aria-label="Back to ${esc(backName)}" data-tip="Back to ${esc(backName)}" data-keyhint="Esc">${icon("back")}</button>` : "";
  const name = !v.own && mac ? `<div class="title"><h1 tabindex="-1">${esc(v.title)}</h1>${v.sub ? `<small>${v.sub}</small>` : ""}</div>` : v.own || room === "phone" ? `<span class="barname" aria-hidden="true">${esc(v.title)}</span>` : "";
  const menu = tool("more", "app", "More", { kind: "plain", data: `data-anchor="app" aria-haspopup="menu"` });
  const reach = !has ? menu : r.view === "i" && !mac ? "" : `${room === "phone" ? "" : tool("find", "find", "Find", { key: "⌘K", kind: "plain" })}${!asks ? "" : mac && r.view !== "i" ? button(`${icon("plus")}Ask for Something…`, "ask", { tip: "Say what you want", key: "N" }) : tool("plus", "ask", "Ask for Something", { key: "N", kind: "plain" })}${room === "phone" ? menu : ""}`;
  return `<a class="skip" href="#main" data-do="skip">To the content</a>
  ${has && room !== "phone" && ui.side ? `${mac ? "" : `<div class="veil" data-do="side"></div>`}${sidebar(s, ui)}` : ""}
  <div class="window ${!has ? "alone" : mac && ui.side ? "beside" : ""}" data-key="window">
    <header class="toolbar"><div class="lead">${toggle}${backTo}${name}</div>${room === "pad" && has && r.view !== "i" ? tabs("top") : ""}<div class="tools">${v.tools ?? ""}${reach}</div></header>
    <main id="main" data-view="${esc(r.view || "today")}">${!mac && !v.own ? `<header class="big" data-key="big"><h1 tabindex="-1">${esc(v.title)}</h1>${v.sub ? `<p>${v.sub}</p>` : ""}</header>` : ""}${banners(s, ui)}${ui.notice?.inside ? notice(ui.notice) : ""}${v.body}</main>
  </div>
  ${room !== "phone" || !has ? "" : v.bottom ? `<div class="actions" role="group" aria-label="Your answer">${v.bottom}</div>` : r.view === "i" ? "" : `<div class="low-bar">${tabs("low")}<button type="button" class="btn tool search" data-do="find" aria-label="Find">${icon("find")}</button></div>`}`;
}

/** The page to somebody whom the server does not know. It tells nothing of the home. `login`: it opens with a login, and not with a link. */
export const locked = ({ why, login }) => `<div class="window alone"><main id="main"><div class="welcome"><span class="name" aria-hidden="true">SIA</span><h1 tabindex="-1">This Page Is Locked</h1></div>
  <div class="invite"><p role="status">${esc(why)}</p>${login ? `<p><a class="btn solid" href="/login">Log In</a></p>` : ""}</div></main></div>`;
