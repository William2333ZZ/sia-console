// Today, the one page that shows the whole factory: how it stands, what waits for the person, the last hour of each station and of what the work
// uses, and what happened. On a wide screen all of it is in sight at once. Pure functions from the state to HTML, as in src/views.js.
import { aboutToStart, needsYou, knowsWaits, working, queued, suggested, news } from "./work.js";
import { knowsWork, linesOf, roundNow, wayOf } from "./floor.js";
import { esc, inline, many, link, project, connected, ownLook, ago, age, when, icon, wordOf, plain, asks, isAsked, reasonOf, goalWords, goesOn, reviewOf, isLate, stepNow, attrs, waits, waitWords, button, moveButton, moveSays, closedCard, closedNote, testsCard, bringCard, folderCard, connectNew, workRow, inLine, cut, headline, wouldSay, answersTo, notBegun, awaitsFolder, waitsOutside, triedInVain, wishSays } from "./parts.js";
import { movesOf, closedFor, advised, needsLook, together, canFollow, may, brief } from "./buttons.js";
import { BESIDE, axis, lineToday } from "./lines.js";
import { takers } from "./over.js";
import { SIA_ITSELF } from "./projects.js";
import { channels, isShort, moment, week } from "./meters.js";
import { disclose, firstUse, hasProject, isRead, list, lower, passedSays, sec, signeds, unread, wentBack } from "./views.js";

const first = (text) => text.charAt(0).toUpperCase() + text.slice(1);
/** A part of the sentence under the title. It leads to the place on the page that it tells of. */
const jump = (to, words, kind = "") => `<button type="button" class="jump ${kind}" data-do="jump" data-to="${esc(to)}">${words}</button>`;
export function today(s, ui) {
  if (!isRead(s)) return unread(s, "Today");
  if (!hasProject(s) && !s.issues.length && !s.home?.viewOnly) return firstUse(s);
  const asks = nothingYet(s) ? takers(s).filter((p) => p.id !== SIA_ITSELF) : [];
  if (asks.length) return firstWish(s, asks);
  const needs = needsYou(s), going = working(s), lines = linesOf(s).map((l) => lineToday(s, ui, l)), busy = lines.filter((l) => l.lanes);
  const names = Math.min(12.5, Math.max(6.75, 0.75 + 0.5 * Math.max(0, ...s.lines.flatMap((l) => l.steps.map((x) => x.name.length)).filter((n) => n <= BESIDE)))); // rem: the column of the stations' names, as wide as the longest one asks
  const inTheWay = stopCards(s), outside = s.projects.flatMap((p) => [bringCard(s, ui, p), awaitsFolder(p) && folderCard(p)]).filter(Boolean);
  const atRest = !going.length && needs.length > 2, cards = inTheWay.length + outside.length, above = ABOVE + BANNER * (Math.min(3, s.trouble.length) + [goesOn(s) || s.settings.paused, s.settings.held?.length, s.home?.viewOnly, s.home?.setup].filter(Boolean).length);
  const isCalm = !needs.length && !cards, offer = isCalm && mayOffer(s, ui) ? OFFER : "", full = needs.map((i) => waitRow(s, ui, i)), free = room(ui, atRest, full, above, [...inTheWay, ...outside, offer].filter(Boolean));
  const lost = going.filter((i) => !s.lines.some((l) => l.id === i.line)); // on no Line that the data describes
  return { title: "Today", sub: s.settings.lastVisit ? sinceThen(s, ui, needs) : "", body: `<div class="monitor ${atRest ? "at-rest" : ""}">${howItStands(s, needs, going)}
    <div class="you">${inTheWay.join("")}${needs.length ? sec("Waiting for You", `<ul class="rows box">${cut(ui, "waits", full.map((row, k) => (k < free.whole ? row : waitLine(s, needs[k]))), free.most)}</ul>`, { kind: "waiting", act: answers(s, needs) }) : isCalm ? calm(s, going, offer) : ""}${outside.join("")}
      ${hasProject(s) || s.home?.viewOnly ? "" : sec("Connect a Project", `<div class="invite"><p>SIA works only on itself here.</p>${connectNew(s)}</div>`)}</div>
    <div class="rec" style="--above:${above}rem;--lanes:${Math.max(1, busy.reduce((n, l) => n + l.lanes, 0))};--over:${lines.reduce((n, l) => n + 1.75 + l.over, 0)}rem;--names:${names.toFixed(2)}rem">${busy.length || s.meters?.value ? `${axis(s, { hours: 1 })}<div class="moment" data-key="moment">${moment(s, ui)}</div>` : ""}
      ${[...busy, ...lines.filter((l) => !l.lanes)].map((l) => l.html).join("")}${!s.lines.length ? `<p class="none">SIA’s data does not describe its Lines.</p>` : ""}${sec("In Work", list(lost.map((i) => workRow(s, i))))}${channels(s)}</div>
    <div class="also">${beside(s, ui, going, free.rest)}</div></div>` };
}

/** What stands in the way of a project, a card for each. */
const stopCards = (s) => s.projects.flatMap((p) => [p.closed?.settledBy && closedCard(s, p, { short: true }), triedInVain(p) && testsCard(s, p, { short: true })]).filter(Boolean);
/** Whether it is known that nobody ever asked for anything here and that SIA never worked. What could not be read may hold something. */
const nothingYet = (s) => !s.issues.length && knowsWaits(s) && s.workWhole && !s.work.length && !s.decided.length && connected(s).every((p) => p.whole && p.closedSince === null && !p.bring);
/** Before the first wish: what to do next, and what becomes of it. There is no work to show yet, so nothing else of the factory stands here. `asks`: the projects of the person's that can take one. */
function firstWish(s, asks) {
  const stops = stopCards(s), p = asks.length === 1 && asks[0], isFree = !stops.length && !asks.some((x) => x.closed || x.folderGone); // else something else comes first
  return { title: "Today", body: `${stops.join("")}<section class="wish"><h2>What should SIA do${p ? ` for ${esc(p.name)}` : ""}?</h2>${button("Ask for Something…", "ask", { kind: isFree ? "solid" : "" })}<p>${p ? wishSays(p) : "SIA makes the change in its own copy of the project and checks it there."}</p></section>` };
}

/** Whether to offer to tell the person: only while something that they asked for is not over, and only until they said yes or no once. */
const mayOffer = (s, ui) => ui.tell === "open" && knowsWaits(s) && [...working(s), ...queued(s)].some((i) => i.from.who === "you");
/** It does what the entry of the SIA menu does, in the same words, so that they find it there later. */
const OFFER = `<div class="offer"><p>You need not watch this page. Leave it open in a tab, and SIA can tell you.</p><div class="acts">${button("Tell Me When Something Waits", "tell")}${button("Don’t Tell Me", "tellNot")}</div></div>`;

/** What happened since the person looked last, as links to where each of it stands. */
function sinceThen(s, ui, needs) {
  const n = news(s), alone = n.decided.length, last = s.settings.lastVisit, from = ui.first ? "In the last day" : `Since ${when(s, last)}`, older = needs.length && needs.every((i) => i.since !== null && i.since < last) ? ` ${jump("sWaitingforYou", "What waits for you")} is older.` : "";
  const facts = [n.finished.length && jump("sAlsoNew", `${n.finished.length} finished`, "k-done"), n.failed.length && jump(n.failed[0].key, `${n.failed.length} did not work`, "k-failed"), alone && jump("sDecidedbySIAAlone", `${alone} decided by SIA`)].filter(Boolean).join(", ");
  const nothing = ui.first && knowsWork(s) ? "" : `${knowsWork(s) ? "Nothing" : "Not known what is"} new ${lower(from)}.`; // on the first day there is no visit before it to count from
  return n.finished.length || n.failed.length ? `${from}: ${facts}.` : `${alone ? `${from}, SIA ${jump("sDecidedbySIAAlone", `decided ${many(alone, "thing")} alone`)}.` : nothing}${ui.first ? "" : older}`;
}
/** One sentence that says first whether the factory runs well, and then what is in work and what waits. What is wrong has a card or a banner with more. */
function howItStands(s, needs, going) {
  const { running, paused, held } = s.settings, until = goesOn(s), next = queued(s).length, also = besides(s), short = isShort(s), late = going.filter((i) => { const round = roundNow(s, i); return round && isLate(stepNow(s, i), round); }).length;
  const [sign, kind, says] = s.trouble.some((t) => t.what === "server") ? ["failed", "k-failed", "Not known how SIA does now."] : until ? ["failed", "k-failed", "SIA stands still."] : paused ? ["queued", "", "SIA starts nothing new."]
    : short.length ? ["failed", "k-failed", `This computer has too little ${short.join(" and ")}.`] : held?.length ? ["queued", "", "SIA works, and a part of its work is held back."]
    : s.trouble.some((t) => !t.soon) ? ["failed", "k-failed", "Not all of SIA is known now."] : running === null ? ["queued", "", "Not known whether SIA runs."] : going.length ? (needs.some((i) => i.need.kind === "failed") ? ["working", "", "SIA is at work."] : ["check", "k-done", "SIA runs well."])
    : ["queued", "", aboutToStart(s) ? "SIA is about to start." : next ? "SIA is at rest." : needs.length + also.length ? "SIA waits for you." : "SIA has nothing to do."];
  const work = going.length ? `${many(going.length, "issue")} ${going.length === 1 ? "is" : "are"} in work${until ? ` and ${going.length === 1 ? "goes" : "go"} on ${esc(until)}` : late ? `, ${late === going.length ? "" : `${late} of them `}for longer than usual` : ""}` : !knowsWork(s) ? "not known what is in work" : `nothing is in work${next ? `, ${next} up next` : ""}`;
  const unknown = !knowsWaits(s) && `it is not known what ${needs.length + also.length ? "else " : ""}waits for you`;
  const you = [needs.length && jump("sWaitingforYou", waits(waitWords(needs.length, "thing"))), ...also, unknown].filter(Boolean), last = you.pop() ?? "nothing waits for you";
  return `<p class="stands">${icon(sign, kind)}<span><b>${says}</b> ${[first(work), ...you].join(", ")}, and ${last}.</span></p>`;
}
/** What has a card on Today and is no question, each as the end of a sentence that leads to its card: finished work that is not in the person's folder, and a project that something stands in the way of. */
function besides(s) {
  const fits = (p) => p.bring.changes?.length ?? 0, outside = s.projects.filter(waitsOutside).sort((a, b) => Math.sign(fits(b)) - Math.sign(fits(a))), [at] = outside; // it leads to something that fits, where there is that
  const n = outside.reduce((sum, p) => sum + fits(p) + p.bring.stuck.length, 0), look = s.projects.flatMap((p) => { const card = p.closed?.settledBy ? "closed" : triedInVain(p) ? "tests" : awaitsFolder(p) && "folder"; return card ? [{ card: card + p.id, name: esc(p.name) }] : []; });
  return [n && jump(`${fits(at) ? "bring" : "stuck"}${at.id}`, `${many(n, "finished change")} ${n === 1 ? "is" : "are"} not in your folder${fits(at) ? " yet" : ""}`),
    look.length && jump(look[0].card, `${look.length === 1 ? `${look[0].name} needs` : `${look.length} projects need`} your look`)].filter(Boolean);
}
const answers = (s, needs) => {
  const all = needs.length > 1 ? button(`Go Through ${needs.length === 2 ? "Both" : `All ${needs.length}`}`, "settle", { kind: canFollow(s) ? "" : "solid", tip: "Decide one after the other", key: "S" }) : "";
  return all + (canFollow(s) ? button(`Follow SIA on ${together(s).length}…`, "followAsk", { kind: "solid", tip: "See each answer and its reason first", key: "Y" }) : "");
};

// ---- How much has room beside the hour. All heights are in lines of text of the person's own size, and so only about right: what is too much, the page scrolls to.
const HEAD = 2.2, FOLD = 2.1, ABOVE = 7.5, BANNER = 3.75, CARD = 1.75, LINE = 2.7, GAP = 1.25; // rem: the title of a part; a part that is folded; the bar, the sentence and the edges of Today; a banner above it all; what a card has around it more than a row; one that waits, as a line; and the space after them
const LOOK = 3; // lines of the reason in a row that takes no answer: one reads all of it where one answers, on the issue
const MOST = 8, LEAST = 4; // of what waits: so many are shown before one asks for the rest, and so few where little room is left, and one less below a banner
/** About how high a row or a card is that says all, from its own texts: `per` letters go into a line, and its answers stand below them (`acts` high) or beside them (0). */
function tall(html, per, acts = 1.8) {
  const most = (part) => (/^ class="(meta|under one)"/.test(part) ? 1 : part.startsWith(' class="under"') ? 2 : / class="says"/.test(part) && html.includes("wait advised look") ? LOOK : Infinity);
  const lines = html.split(/<(?:h2|p|li|small|span(?= class="(?:q|says|acts)))\b/).slice(1).map((part) => (/^ class="acts"/.test(part) ? acts : Math.min(most(part), part.replace(/^[^>]*>|<[^>]*>/g, "").split("\n").reduce((n, l) => n + Math.ceil(l.trim().length / per), 0))));
  return 1.4 + 1.125 * lines.reduce((a, b) => a + b, 0);
}
/** { whole, most, rest }: how many of those that wait say all and take their answer in their row, how many are shown, and how much height is left below them. On a narrow page all of them say all, and it scrolls. `cards` stand in the same column. */
function room(ui, atRest, rows, above, cards) {
  if (ui.room !== "mac") return { whole: rows.length, most: MOST, rest: Infinity };
  const main = ui.across - (ui.side ? 14.5 : 0) - 3, isBroad = atRest && main >= 90, column = isBroad ? 0.43 * main : Math.min(28, Math.max(20, 0.275 * main)), per = Math.round((column - 3.25) * 2.4); // as wide as src/styles/app.css makes it
  // In a narrow column the two buttons of the title take two rows.
  const all = ui.high - above - cards.reduce((n, card) => n + tall(card, per) + CARD, 0) - (rows.length ? HEAD + (column < 26 ? 1.75 : 0) : 5) - GAP, few = Math.min(rows.length, MOST);
  const need = (rows.length > few ? LINE : 0) + 4 * FOLD, limit = atRest ? all - need : all / 2; // while work goes on, what is new gets a share too
  let takes = few * LINE, whole = 0;
  for (; whole < few; whole++) { const more = tall(rows[whole], per, isBroad ? 0 : undefined) - LINE; if (whole && takes + more > limit) break; takes += more; }
  const over = takes + need - all, most = Math.max(Math.min(few, LEAST - (above > ABOVE ? 1 : 0)), few - Math.max(0, Math.ceil(over / LINE)));
  return { whole, most, rest: all - takes - (most - few) * LINE - (rows.length > most + 1 ? LINE : 0) };
}
/** What is good to know, one part after the other. A part that has no room now is one line, and a click opens it. */
function beside(s, ui, going, free) {
  const n = news(s), next = queued(s), line = (i, text, says) => `<li data-key="n${esc(i.key)}" data-glide="n${esc(i.key)}"><a href="${link(i)}">${inline(i.title)}</a>${says ? `<small class="so">${inline(says)}</small>` : ""}<small>${text}</small></li>`, FEW = 3;
  const ends = (i) => `<b class="k-done">Finished</b> ${ago(s, i.doneAt)}, ${esc(project(s, i.project).name)}${i.leftOut ? ", not in your folder" : i.inFolder === false ? ", not brought in" : ""}`, closed = connected(s).filter((p) => p.closed).length;
  const PARTS = 5, TOLD = 4, came = n.finished.length + (n.suggested.length > 0);
  const tells = n.finished.some((i) => i.result?.says) && free - HEAD * PARTS >= TOLD * came; // what is so now stands under each title only where the whole list has room with it: no title gives way to it
  // Each part: its title, how many it has, their list with the first `most` of them, and how high one of these is. The first ones here get the room first.
  const parts = [
    ["Also New", came, (most) => `<ul class="news">${cut(ui, "finished", n.finished.map((i) => line(i, ends(i), tells && i.result?.says)), most)}${n.suggested.length ? `<li data-key="ideas"><a href="#/next">${many(n.suggested.length, "new suggestion")} from SIA</a></li>` : ""}</ul>`, tells ? TOLD : 2.9],
    ["Decided by SIA Alone", s.decided.length, (most) => signeds(s, ui, s.decided, "alone", { most }), 5.6],
    ["Tokens of the Week", 0, null, 10],
    ["Up Next", next.length, (most) => `<ul class="news">${cut(ui, "nexts", next.map((i) => line(i, `${esc(project(s, i.project).name)}${inLine(i) ? `, ${inline(lower(inLine(i)))}` : ""}`)), most)}</ul>`, 2.9],
    ["Projects", connected(s).length, () => connected(s).map((p) => standing(s, p)).join(""), 4.5],
  ];
  const out = new Map();
  let left = free - HEAD * PARTS;
  for (const [title, count, inside, each] of parts) {
    if (!inside) { const days = left >= each ? week(s) : ""; out.set(title, days); if (days) left -= each; continue; }
    const has = count || title === "Decided by SIA Alone" ? Math.max(1, count) : 0, fit = Math.floor(left / each), opens = has > 0 && (fit >= has || (fit > 2 && title !== "Projects"));
    if (opens) left -= Math.min(has, fit) * each;
    const list = has && inside(opens ? Math.max(1, fit - 1) : FEW), isClosed = title === "Projects" && closed > 0, note = isClosed ? waits(`${closed} closed`) : opens ? "" : count;
    out.set(title, !has ? "" : opens ? sec(title, list, { note }) : disclose(`s${title.replace(/\W/g, "")}`, title, note, list));
  }
  return ["Decided by SIA Alone", "Also New", "Up Next", "Projects", "Tokens of the Week"].map((title) => out.get(title)).join("");
}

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
  return `<li class="row wait advised ${m ? "" : "look"}" ${attrs(i)}>${icon(k, `k-${k}`)}
    <a class="main" href="${link(i)}"><span class="q">${inline(answersTo(i))}</span><span class="says"><b>${wouldSay(advice)}</b> ${inline(advice.why)}</span>${moveSays(i) ? `<small class="under">${inline(moveSays(i))}</small>` : ""}${m ? "" : `<small class="under">${closedFor(s, i) ? `SIA takes no issues for ${esc(closedFor(s, i).name)} now.` : whyNoButton(i)}</small>`}
      <small class="under one"><b class="k-${k}">${wordOf(i)}</b> · ${[esc(project(s, i.project).name), since, brief(i) ? "" : "more to read"].filter(Boolean).join(", ")}</small></a>
    ${say || look ? `<span class="acts">${say}${look}</span>` : icon("go", "goto")}</li>`;
}
/** What speaks against a finished change and then what speaks for it, in one line. What was not recorded is not claimed. */
function evidence(s, i) {
  const { tests: t = null, care = null } = i.result ?? {}, { fits = null, checks = null } = i.need?.pull ?? {};
  const says = [fits === false && "does not merge any more", checks?.says === "failed" && "its checks on GitHub failed", i.touches && `touches ${i.touches}`, care && "something is left open", t && (t.failed ? `${many(t.failed, "test")} failed` : passedSays(t)), i.review && `it passed ${reviewOf(s, i)}`].filter(Boolean).join(", ");
  return [says && `${says.charAt(0).toUpperCase() + says.slice(1)}.`, !t && "No tests on record.", t && care === null && "What is left open is not on record."].filter(Boolean).join(" ");
}

/** One that waits, in a list where the first ones say all: what is asked, and a click opens it with its answers. */
function waitLine(s, i) {
  const k = i.need.kind, says = k === "question" && !isAsked(i) ? asks(i) : i.title;
  return `<li class="row waits-on" ${attrs(i)}>${icon(k, `k-${k}`)}<a class="main" href="${link(i)}"><span class="t">${inline(says)}</span><small class="under one">${inline(moveSays(i)) || `<b class="k-${k}">${wordOf(i)}</b> · ${i.advice ? `${wouldSay(i.advice).replace(".", "")} · ` : ""}${[esc(project(s, i.project).name), ago(s, i.since)].filter(Boolean).join(", ")}`}</small></a></li>`;
}

/** How a project stands: its goal, and where its issues are. */
function standing(s, p) {
  const going = working(s, p.id).length, next = queued(s, p.id)[0], asked = needsYou(s, p.id).length;
  const far = [asked && waits(waitWords(asked)), notBegun(s, p)].filter(Boolean).join(", ");
  return `<section class="group" data-key="${esc(p.id)}"><header><h3><a href="#/p/${esc(p.id)}">${esc(p.name)}</a></h3><small class="met">${far}</small></header><p>${goalWords(p)}</p>
    <p class="none">${p.closed ? closedNote(p) : `${going ? `${going} in work.` : knowsWork(s) ? "Nothing in work." : "Not known what is in work."}${next ? ` Next is <a href="${link(next)}">${inline(next.title)}</a>, number ${next.rank} in line.` : ""}`}</p></section>`;
}

/** Nothing waits: what comes to an end next, or that one can ask for something. What could not be read is said above, and then nobody knows whether something waits. */
function calm(s, going, offer) {
  const first = going[0], ends = first && ((!first.touches && { sia: "SIA puts it in by itself.", copy: "You bring it into your folder when it is finished." }[project(s, first.project).merges]) || "You decide on it when it is finished.");
  const back = first ? wayOf(s, first).flatMap((x) => x.rounds).filter((r) => r.out === "back" && !r.asked).length : 0;
  const says = first ? `Nearest to its end is <a href="${link(first)}">${inline(first.title)}</a>.${back ? ` ${wentBack(back, "It went back")} to be repaired.` : ""} ${ends}` : s.projects.some((p) => may(p, "ask")) ? `Ask for something new${suggested(s).some((i) => i.from.who === "sia") ? ", or start something that SIA suggested" : ""}.` : "";
  return `<section class="calm"><h2>${knowsWaits(s) ? "Nothing Waits for You" : "Not Known What Waits for You"}</h2>${says ? `<p>${says}</p>` : ""}${offer}</section>`;
}
