// The floor of the factory: each Line is one track, from what comes in over its stations to what came out. And the page of one Line.
import { floorOf, hoursOf, isShared, knowsNext, knowsOut, knowsWork, linesOf, recordOf, roundNow, stationOf, waysOf } from "./floor.js";
import { usesSays } from "./meters.js";
import { esc, inline, many, link, find, project, icon, attrs, button, age, ago, clock, wordOf, state, isAsked, goesOn, reports, newsOf, goingOn, timing, begun, span, usualFor, isLate, place, waits, waitWords } from "./parts.js";
import { kindOf, may, mayAny } from "./buttons.js";
import { NO_LINE, redoneAfter } from "./desk-lines.js";
import { SIA_ITSELF } from "./projects.js";
import { sec, missing, unread } from "./views.js";

const MIN = 60_000;
const sentence = (xs) => [...xs.slice(0, -1), `${xs.length > 1 ? "and " : ""}${xs.at(-1)}`].join(", ");
const first = (text) => text.charAt(0).toUpperCase() + text.slice(1);
const small = (text, kind = "") => (text ? `<small ${kind ? `class="${kind}"` : ""}>${text}</small>` : "");
/** Where the stations of a Line are not known, its issues are on the Line, and that is all one can say. */
const ON_LINE = { name: "On the Line", usual: null };

/** A number of issues as far as it is known. `all`: whether each one is in the state. What nobody could read is never a 0: { sign: "30+", how: "at least 30", says: "at least 30 up next" }. */
const counted = (n, all, what, verb = "") => {
  const how = all ? `${n}` : n ? `at least ${n}` : "not known how many";
  return { sign: all ? `${n}` : n ? `${n}+` : "?", how, says: n || all ? `${how} ${what}` : `${how} ${verb}${what}`, isNone: all && !n };
};
const about = (s, ui, l) => {
  const ways = waysOf(s, l), floor = floorOf(s, l, ways);
  return { s, ui, l, ways, floor, shared: isShared(s, l), next: counted(floor.next.length, knowsNext(s, l), "up next", "are "), out: counted(floor.out.length, knowsOut(s, l), "finished since yesterday") };
};
/** Whose an issue is, where issues of several projects go over the Line. */
const whose = ({ s, shared }, id) => (shared ? esc(project(s, id)?.name ?? "") : "");
const nameAt = (l, k) => l.steps[k]?.name ?? "a station that is not known";
/** Why an issue is at a station once more, by the visit before it. */
const cameBack = (l, v) => ({ back: v.wait ? "Went back after your answer" : `Sent back by ${nameAt(l, v.step)}`, failed: `Did not work at ${nameAt(l, v.step)} before`, stopped: `Stopped at ${nameAt(l, v.step)} before` }[v.out] ?? "Was finished before");
/** The way that came off the Line last, or null. */
const lastOut = ({ ways }) => ways.filter((w) => w.end === "out").reduce((a, b) => (a && a.at >= b.at ? a : b), null);

/** What happens to an issue where it stands. `says` fills a card, `short` one line. Only what stands still for the person has a sign. */
function standing(c, { i, at, k, round }) {
  const { s, l } = c, who = whose(c, i.project), last = (time) => small([who, time].filter(Boolean).join(", "));
  if (i.state === "needs") {
    const time = age(s, i.since), word = (t) => small(`${icon(kindOf(i))}<span><b>${wordOf(i)}</b>${t ? `, ${t}` : ""}</span>`, `lamp-word k-${kindOf(i)}`);
    return { says: who ? word("") + last(time) : word(time), short: word(time), time: word(time) };
  }
  const { took, after } = round ?? {}, step = l.steps[k], slow = Boolean(round && step) && isLate(step, round), by = after ? esc(cameBack(l, after)) : "", doing = inline(reports(s, i));
  const time = !at || at.idle ? "" : took < 1 ? "just arrived" : slow ? `<b>${span(took)}, usually ${span(usualFor(step, round).usual)}</b>` : span(took);
  const sent = by && small(`${icon("sent")}<span><b>${by}</b>${after.why ? `: ${inline(after.why)}` : ""}</span>`, "sent");
  return {
    says: sent + (who ? small(doing) + last(time) : small([doing, time].filter(Boolean).join(", "))),
    time: small(time),
    short: by ? small([`<b>${by}</b>`, time].filter(Boolean).join(", ")) : slow || !doing ? small(time) : small(`<span>${doing}</span>${time ? `,&nbsp;${time}` : ""}`, "doing"),
  };
}

// ---- All Lines.
export function linesPage(s, ui) {
  if (!s.asOf) return unread(s, "Lines");
  const lines = linesOf(s), until = goesOn(s);
  if (lines.length === 1) return linePage(s, ui, lines[0].id);
  const all = lines.map((l) => about(s, ui, l)), here = all.flatMap((c) => c.floor.here), still = here.filter(({ i }) => i.state === "needs").length, going = here.length - still;
  const facts = [going && `${going} in work`, still && waits(`${still} ${still === 1 ? "stands" : "stand"} still for you`)].filter(Boolean).join(", ");
  return { title: "Lines", sub: until && going ? `Everything stands still. It goes on ${esc(until)}.` : facts ? `${facts}.` : !lines.length ? "" : knowsWork(s) ? "Nothing is on the Lines." : "Not known what is on the Lines.",
    body: lines.length ? `<div class="floor">${all.map(track).join("")}</div>` : `<p class="none">SIA’s data does not describe its Lines.</p>` };
}
/** What of a Line one should know when nothing is on it. */
function quietSays({ s, l, floor: { asked, out }, ...c }, last = false) {
  const before = lastOut(c), came = out.length && !(last && before) ? c.out.says : before ? `the last one finished ${ago(s, before.at)}` : !knowsWork(s) ? "" : s.workWhole ? "nothing came off it yet" : "nothing came off it lately";
  const facts = [!c.next.isNone && c.next.says, asked.length && waits(waitWords(asked.length)), came].filter(Boolean).join(", ");
  return [knowsWork(s) ? "Nothing on it." : "Not known what is on it.", facts && `${first(facts)}.`, !l.steps.length && esc(l.unsure)].filter(Boolean).join(" ");
}
function track(c) {
  const { s, l, floor: f } = c, name = `<h2><a href="#/line/${esc(l.id)}">${esc(l.name)}${icon("go", "goto")}</a></h2>`;
  if (!f.here.length) return `<section class="line quiet" data-key="${esc(l.id)}"><header>${name}</header><ol class="rail" aria-label="Its stations">${l.steps.map((x, k) => `<li class="stop" data-key="s${k}"><h3>${esc(x.name)}</h3></li>`).join("")}</ol><small>${quietSays(c)}</small></section>`;
  const r = recordOf(l, c.ways), steps = l.steps.length ? l.steps : [ON_LINE], next = f.next[0], last = f.out[0];
  const end = (i, says) => (i ? `<a class="end" href="${link(i)}" data-glide="${esc(i.key)}"><span>${inline(i.title)}</span>${small(says)}</a>` : "");
  return `<section class="line ${goesOn(s) ? "still" : ""}" data-key="${esc(l.id)}"><header>${name}<p>${esc(l.what ?? "")}</p>${r.ended.length > 3 ? small(`${r.straight.length} of the last ${r.ended.length} went straight through`) : ""}</header>
    ${l.steps.length ? "" : `<p class="note">${esc(l.unsure ?? "The stations of this Line are not known.")}</p>`}${lostOnes(c, f.here)}
    <ol class="rail ${steps.length > 6 ? "" : "across"}" aria-label="Its stations" style="--n:${steps.length}">
      <li class="stop in"><h3>Up next</h3><a class="count" href="#/next" aria-label="${first(c.next.says)} on ${esc(l.name)}">${c.next.sign}</a><div>${end(next, next && whose(c, next.project))}${f.asked.length ? small(`<a href="${link(f.asked[0])}">${waits(`${f.asked.length} ${f.asked.length === 1 ? "waits" : "wait"} for ${f.asked.every(isAsked) ? "your yes" : "you"}`)}</a>`) : ""}</div></li>
      ${steps.map((x, k) => station(c, x, k, l.steps.length ? place(k, steps.length) : "")).join("")}
      <li class="stop out"><h3>Finished <small>since yesterday</small></h3><b class="count ${c.floor.out.length ? "came" : ""}">${c.out.sign === c.out.how ? c.out.sign : `<span aria-hidden="true">${c.out.sign}</span><span class="sr">${first(c.out.how)}</span>`}</b>${end(last, last && [whose(c, last.project), ago(s, last.doneAt)].filter(Boolean).join(", "))}</li>
    </ol></section>`;
}
const piece = (c, y) => `<li class="piece ${y.i.state === "needs" ? "lit" : roundNow(c.s, y.i) ? "goes" : ""}" ${attrs(y.i)}><a class="main" href="${link(y.i)}"><span class="t">${inline(y.i.title)}</span>${standing(c, y).says}</a></li>`;
const pieces = (c, ys, rest = "") => `<ul class="pieces">${ys.map((y) => piece(c, y)).join("")}${rest}</ul>`;
/** Those of `ys` whose station nobody knows. */
const lostOnes = (c, ys) => { const lost = ys.filter((y) => y.k === null); return lost.length ? `<div class="standing" data-key="lost"><p class="note">At which station ${lost.length === 1 ? "this one stands" : "these stand"} is not known.</p>${pieces(c, lost)}</div>` : ""; };
/** Issues under the name of the station that each one stands at. `beside`: whether others at this station are shown elsewhere. */
const byStation = (c, ys, beside = () => false) => [...c.l.steps.entries()].map(([k, x]) => [k, x, ys.filter((y) => y.k === k)]).filter(([, , at]) => at.length)
  .map(([k, x, at]) => `<div class="standing" data-key="at${k}"><h3>${beside(k) ? "Also at" : "At"} ${esc(x.name)}</h3>${pieces(c, at)}</div>`).join("") + lostOnes(c, ys);
function station(c, x, k, where) {
  const here = c.floor.here.filter((y) => y.k === k).sort((a, b) => !!roundNow(c.s, b.i) - !!roundNow(c.s, a.i)), forYou = (ys) => ys.filter((y) => y.i.state === "needs").length, lit = forYou(here);
  const key = `at${c.l.id}/${k}`, most = x === ON_LINE ? 12 : 4, all = c.ui.open.has(key) || here.length <= most, rest = all ? [] : here.slice(most - 1), more = forYou(rest);
  const show = rest.length ? `<li class="rest" data-key="rest"><button type="button" class="btn plain small" data-do="open" data-open="${esc(key)}">${more === rest.length ? waits(`${more} more for you`) : `${rest.length} more${more ? `, ${waits(`${more} for you`)}` : ""}`}</button></li>` : "";
  return `<li class="stop ${here.length ? "busy" : ""} ${lit ? "lit" : ""}" ${where} data-key="s${k}"><h3>${esc(x.name)}${lit ? ` ${waits(waitWords(lit))}` : ""}</h3><i class="lamp"></i>${here.length ? pieces(c, here.slice(0, here.length - rest.length), show) : `<span class="sr">Nothing here</span>`}</li>`;
}

// ---- One Line: whether to trust it, where the time goes, and what it should do better.
export function linePage(s, ui, id) {
  const l = s.lines.find((x) => x.id === id);
  if (!l) return s.asOf ? missing() : unread(s, "Lines");
  const c = about(s, ui, l), r = recordOf(l, c.ways), lines = linesOf(s), what = esc(l.what ?? ""), isLong = what.length > 80; // the bar has one row
  return { title: l.name, sub: isLong ? "" : what, back: lines.length === 1 && lines[0] === l ? null : ["Lines", "#/lines"], body: `${isLong ? `<p class="intro">${what}</p>` : ""}<p class="record">${recordSays(c, r)}</p>${lately(c)}${stations(c, r)}` };
}
const WENT = { straight: "went straight through", again: "needed another try", asked: "needed your answer", failed: "did not work" };
/** The title of an issue on its way. One that is in no list stands without a link. */
const named = (s, way) => { const i = find(s, way.id), title = inline(way.title ?? "Without a title"); return i ? `<a href="${link(i)}">${title}</a>` : title; };
/** How the last issues went, one group after the other, and how long it usually takes. A group that nothing is in is not named. */
function recordSays({ s, l }, { ended, yes, ...groups }) {
  const n = ended.length, time = l.usual ? `<span>Usually ${span(l.usual)}${yes >= 1 ? `, and then ${span(yes)} until your yes` : ""}.</span>` : "";
  if (!n) return !knowsWork(s) ? "What came off this Line is not known." : s.workWhole ? "No change came off this Line yet." : "No change came off this Line lately.";
  const went = Object.entries(WENT).map(([group, words]) => ({ group, words, ways: groups[group] })).filter((g) => g.ways.length);
  if (went.length === 1) return `${n === 1 ? "The last issue" : `All of the last ${n}`} ${went[0].words}. ${time}`;
  const told = ({ group, words, ways }) => { const text = `${ways.length} ${words}`, one = group === "failed" && ways.length === 1 && find(s, ways[0].id); return group === "straight" ? `<b>${text}</b>` : one ? `<a href="${link(one)}">${text}</a>` : text; };
  return `Of the last ${n}, ${sentence(went.map(told))}. ${time}`;
}
/** What is on the Line and what was there lately. Its stations make the rows, so without them there is only what is on it now. */
function lately(c) {
  const { s, l, floor: f, ways } = c, h = l.steps.length ? hoursOf(s, l, ways) : null, last = lastOut(c);
  const next = c.next.isNone ? "" : c.next.says, note = first([next, f.here.length && `${f.here.length} on it now`].filter(Boolean).join(", "));
  if (h) return hours(c, h, last, note);
  if (f.here.length) return sec("On It Now", `${l.steps.length && knowsWork(s) ? `<p class="none">Nothing moved in the last 24 hours.</p>` : ""}${l.steps.length ? byStation(c, f.here) : pieces(c, f.here)}`, { note: first(next) });
  const says = !knowsWork(s) ? "What was on this Line is not known." : last ? `Nothing was on this Line. The last one out was ${named(s, last)}, ${ago(s, last.at)}.` : ways.length ? "Nothing was on this Line." : s.workWhole ? "Nothing was on this Line yet." : "Nothing was on this Line lately.";
  return sec("The Last 24 Hours", `<p class="none">${says}</p>`, { note });
}
/** The most letters of a station's name that stands beside its row. With a longer one on the Line, each name has a row of its own. */
export const BESIDE = 24;
const hours = (c, h, last, note) => { const { stairs, rest } = drawn(c, h, last); return sec(h.hours === 1 ? "The Last Hour" : `The Last ${h.hours} Hours`, stairs + rest, { note, kind: "past" }); };
/**
 * The last hours, a row for each station: { stairs, rest, over }. The way of an issue is a stair from the first one to the last, and a step back up where it went
 * back. `rest` names those that have no place in the hours, and `over` is how high the names above their rows are, in rem. `today`: it is one of several Lines on the axis that Today has above them, where a piece
 * in work also says what its Run uses.
 */
function drawn(c, h, last, today = false) {
  const { s, ui, l, floor: f } = c, at = (lane, k) => `--l:${lane};--k:${k}`, mine = (way) => `data-of="${esc(way.id)}"`, same = (way) => (ui.trace === way.id ? "same" : ""), firsts = new Set();
  const of = (id) => small(whose(c, id), "whose"), without = (text) => text.replace(/[.]$/, "");
  /** One piece in words, for who points at it or hears the page. */
  const tells = ({ way, v, j }) => {
    const i = find(s, way.id), took = span(((v.to ?? s.now) - v.from) / MIN), after = redoneAfter(way.visits, j), again = after ? ` ${cameBack(l, after)}${after.why ? `: ${without(after.why)}` : ""}.` : "";
    const does = v.idle ? `Stands still for ${took}. ${without(i?.doing?.[i.step]?.[0] ?? "It goes on by itself")}` : v.wait ? (v.to === null ? `Waits for you, for ${took}` : `Stood still for ${took}, until ${clock(v.to)}`)
      : v.to === null ? `For ${took}, and it goes on` : `${took}, until ${clock(v.to)}${{ back: ". Sent back", failed: ". It did not work", stopped: ". It was stopped there" }[v.out] ?? ""}${v.why ? `: ${without(v.why)}` : ""}`;
    return `${l.steps[v.step].name}: ${way.title ?? "Without a title"}${c.shared && project(s, way.project) ? `, ${project(s, way.project).name}` : ""}. ${does}.${again}`;
  };
  const bar = (p) => {
    const { way, v, j } = p, i = find(s, way.id), again = redoneAfter(way.visits, j), says = esc(tells(p)), isFirst = !firsts.has(way.id) && firsts.add(way.id);
    const word = v.wait ? "" : (today && whose(c, way.project)) || (again ? "Again" : inline(way.title ?? "")), inside = `${again && !v.wait ? icon("sent") : ""}<span ${today && word.length > 10 ? `class="long"` : ""} aria-hidden="true">${word}</span>`; // the title of what is in work stands right beside it on Today
    return `<li class="${v.wait ? "stood" : ""} ${v.idle ? "idle" : ""} ${v.to === null ? "on" : ""} ${v.to === null && !v.wait ? "goes" : ""} ${v.out === "failed" || (v.wait && v.to === null && i?.need?.kind === "failed") ? "failed" : ""} ${p.x ? "" : "before"} ${same(way)}" ${mine(way)} data-key="${esc(`${way.id} ${j}`)}" style="--l:${p.lane};left:${p.x.toFixed(2)}%;width:${Math.max(0, p.y - p.x).toFixed(2)}%">${i && ui.room !== "phone" ? `<a href="${link(i)}" ${isFirst ? "" : `tabindex="-1"`} aria-label="${says}" data-tip="${says}">${inside}</a>` : `<span class="bar" role="img" aria-label="${says}">${inside}</span>`}</li>`;
  };
  // An issue has a place in the hours when a visit of it goes on there. All others stand below the hours by name, and the count of those that wait leads to them.
  const placed = h.bands.map((b) => b.pieces.filter((p) => p.v.to === null).map((p) => p.way.id)), rest = f.here.filter((y) => !placed.flat().includes(y.i.key) && !(today && y.i.state === "needs")); // Today has all that waits in a list of its own
  const moreAt = (k) => { const n = f.here.filter((y) => y.k === k && y.i.state === "needs" && !placed[k].includes(y.i.key)).length; return `${n} more ${n === 1 ? "waits" : "wait"} for you`; };
  const beside = (p, y) => (today ? `${standing(c, y).time}${p.v.wait ? "" : `${small(goesOn(s) ? "<b>Stands still</b>" : usesSays(s, p.v))}${small(goesOnThere(s, y.i), "more")}`}` : `${standing(c, y).short}${of(y.i.project)}`);
  const now = h.bands.flatMap((b, k) => [...b.pieces.filter((p) => p.v.to === null).map((p) => { const y = f.here.find((x) => x.i.key === p.way.id); return !y ? "" : `<li class="${same(p.way)}" ${mine(p.way)} style="${at(b.top + p.lane, k)}" data-key="${esc(p.way.id)}">${small(esc(b.step.name), "at")}<div><a href="${link(y.i)}" ${today ? `data-tip="${esc(tells(p))}${goesOnThere(s, y.i)}"` : ""}>${inline(y.i.title)}</a> <span class="state-line">${beside(p, y)}</span></div></li>`; }),
    b.more ? `<li style="${at(b.top + 1, k)}" data-key="more${k}">${small(esc(b.step.name), "at")}<div><button type="button" class="jump" data-do="jump" data-to="${today ? "sWaitingforYou" : `at${k}`}">${waits(moreAt(k))}</button></div></li>` : ""]).join("");
  const left = h.out[0]?.way ?? last;
  const end = `<li class="${left ? same(left) : ""}" ${left ? mine(left) : ""} style="${at(h.lanes - 1, l.steps.length)}" data-key="out">${small("Finished", "at")}<div>${left ? `${named(s, left)} <span class="state-line">${small(`${h.out.length ? "" : "The last one, "}${ago(s, left.at)}`)}${today ? "" : of(left.project)}</span>` : small(s.workWhole ? "Nothing yet" : "Nothing lately")}</div></li>`;
  const phone = ui.room === "phone", longest = Math.max(...l.steps.map((x) => x.name.length)), apart = phone || longest > BESIDE, rows = Math.ceil(longest / (phone ? 40 : 80)), stops = l.steps.length + 1;
  return { over: apart ? stops * (rows * 1.125 + 0.25) : 0, rest: byStation(c, rest, (k) => placed[k].length > 0), stairs: `<div class="hours ${apart ? "apart" : ""} ${ui.trace ? "tracing" : ""} ${goesOn(s) ? "still" : ""}" style="--lanes:${h.lanes};--stops:${stops};--rows:${rows}">
    <div class="plot">${axis(s, h)}
      <div class="joins" aria-hidden="true">${h.joins.map((j) => { const up = j.a > j.b, [a, ka, b, kb] = up ? [j.b, j.kb, j.a, j.ka] : [j.a, j.ka, j.b, j.kb]; return `<i class="${j.back ? "back" : ""} ${same(j.way)}" ${mine(j.way)} data-key="${esc(`${j.way.id} ${j.j}`)}" style="left:${j.x.toFixed(2)}%;--a:${a};--ka:${ka};--b:${b};--kb:${kb}"></i>`; }).join("")}</div>
      <ol class="bands">${h.bands.map((b, k) => `<li ${place(k, h.bands.length)} data-key="s${k}" style="${at(b.top, k)};--n:${b.lanes}"><h3>${esc(b.step.name)}</h3><ol>${b.pieces.map(bar).join("")}${b.more ? `<li class="stood on ${b.more.x ? "" : "before"}" data-key="more" style="--l:1;left:${b.more.x.toFixed(2)}%;width:${(100 - b.more.x).toFixed(2)}%"><span class="bar" role="img" aria-label="${moreAt(k)} here"></span></li>` : ""}</ol></li>`).join("")}
        <li data-key="out" style="${at(h.lanes - 1, l.steps.length)};--n:1"><h3>Finished</h3><ol>${h.out.map(({ way, x }) => `<li class="came ${same(way)}" ${mine(way)} data-key="${esc(way.id)}" style="--l:0;left:${x.toFixed(2)}%"><span class="bar" role="img" aria-label="${esc(`Finished at ${clock(way.at)}: ${way.title ?? "Without a title"}`)}">${icon("check")}</span></li>`).join("")}</ol></li></ol></div>
    <ul class="nows" aria-label="On it now">${now}${end}</ul></div>` };
}
/** The words of the clock above the hours, each with a line down through them. One that has no room before "Now" is only its line (src/styles/app.css). */
export const axis = (s, h) => `<div class="axis" aria-hidden="true">${ticks(h, s.now).map(([x, t]) => `<i style="left:${x.toFixed(2)}%"><span>${t}</span></i>`).join("")}<b>Now</b></div>`;
/** What goes on at the station right now, and how long the issue still takes, as far as both are known. */
function goesOnThere(s, i) {
  const news = newsOf(s, i), left = timing(s, i), bare = (html) => html.replace(/<[^>]*>/g, "");
  return [news ? bare(goingOn(s, news)) : esc(reports(s, i)), left === begun(s, i) ? "" : bare(left)].filter(Boolean).map((x) => ` ${x}.`).join("");
}
/** How the last issues went over a Line, a mark for each and the oldest first. `says` has it in words, for who points at them or hears the page. */
function marks(r) {
  const went = Object.entries(WENT).map(([group, words]) => [group, r[group], words]).filter(([, ways]) => ways.length), says = `Of the last ${r.ended.length}, ${sentence(went.map(([, ways, words]) => `${ways.length} ${words}`))}.`;
  return !r.ended.length ? "" : `<span class="marks" role="img" aria-label="${says}" data-tip="${says}">${[...r.ended].reverse().map((way) => `<i class="${went.find(([, ways]) => ways.includes(way))[0]}"></i>`).join("")}</span>`;
}
/** What of a Line one should know when nothing moved on it in the last hour. What has just begun came to no station yet, and does not stand still. */
function stillSays(c) {
  const { s, floor: { here } } = c, going = here.filter(({ i }) => i.state !== "needs"), forYou = here.length - going.length, last = lastOut(c);
  if (!here.length) return quietSays(c, true);
  const still = goesOn(s) ? going.length : going.filter(({ at }) => at).length, stands = `${still === 1 ? "stands" : "stand"} still`;
  const others = `${going.length} in work${!still ? "" : still === going.length ? ` ${stands}` : `, ${still} of them ${stands}`}`;
  return `${first([forYou && waits(waitWords(forYou)), going.length && others, last && `the last one finished ${ago(s, last.at)}`].filter(Boolean).join(", "))}.`;
}
/** A Line on Today: { lanes, over, html }. Its last hour stands on the axis that all of Today has. One on which nothing moved in that hour is one row, and has no lanes. */
export function lineToday(s, ui, l) {
  const c = about(s, ui, l), { here } = c.floor, going = here.filter(({ i }) => i.state !== "needs"), h = l.steps.length ? hoursOf(s, l, c.ways, 1) : null, r = recordOf(l, c.ways), { stairs, rest, over } = h ? drawn(c, h, lastOut(c), true) : { over: 0, stairs: "", rest: l.steps.length ? byStation(c, going) : pieces(c, going) };
  const forYou = here.length - going.length, facts = h ? first([c.next.isNone ? "" : c.next.says, going.length && `${going.length} in work`, forYou && waits(waitWords(forYou))].filter(Boolean).join(", ")) : l.steps.length || !here.length ? stillSays(c) : esc(l.unsure ?? "The stations of this Line are not known.");
  return { lanes: h?.lanes ?? 0, over, html: `<section class="line-today ${h ? "" : "at-rest"}" data-key="line${esc(l.id)}"><header><h2><a href="#/line/${esc(l.id)}">${esc(l.name)}${icon("go", "goto")}</a></h2>${marks(r)}${h && r.ended.length > 3 ? small(`${r.straight.length} of the last ${r.ended.length} went straight through`) : ""}<small class="facts">${facts}</small></header>${stairs}${rest}</section>` };
}
/** Round times of the clock. They move with the hours. After `most` percent there is no room for one before "Now". */
const LAST = 90; // percent: a line further on would run through the word "Now"
function ticks({ hours }, now) {
  const from = now - hours * 60 * MIN, by = { 1: 15, 3: 30, 8: 120, 24: 360 }[hours] * MIN, out = [];
  for (let t = new Date(from).setHours(0, 0, 0, 0); t < now; t += by) { const x = ((t - from) / (now - from)) * 100; if (x >= 0 && x < LAST) out.push([x, clock(t)]); }
  return out;
}

const TIMES = ["", "", "twice, ", "three times, "];
/** How an issue left a station that it did not pass. */
const notPassed = ({ out, asked }) => (out === "failed" ? "did not work" : asked ? "went back after your answer" : "sent back");
function stations(c, r) {
  const { s, ui, l, ways } = c, seen = l.steps.map((x, k) => stationOf(ways, r.ended, k)), most = Math.max(...l.steps.map((x) => x.usual ?? 0)), known = l.steps.some((x) => x.usual), caught = seen.some((f) => f.caught.length);
  // The first station has nothing to look at yet and SIA's own ones judge nothing by themselves, so of these only what did not pass is worth its place.
  const passed = l.steps.map((x, k) => { const { saw, first } = seen[k]; return !saw || (first === saw && (x.own || !k)) ? "" : first < saw || saw < 3 ? `${first} of ${saw} passed` : `All ${saw} passed`; }), tries = passed.some(Boolean);
  const rows = l.steps.map((x, k) => {
    const f = seen[k], key = `caught${l.id}/${k}`, shown = ui.open.has(key) ? f.caught : f.caught.slice(0, 2);
    const more = f.again ? `then once more for ${f.again} of ${f.saw}` : k === l.steps.length - 1 && r.yes >= 1 ? `then ${span(r.yes)} until your yes` : "";
    return `<tr ${place(k, l.steps.length)} data-key="s${k}"><th scope="row"><b>${esc(x.name)}</b>${small([esc(x.does ?? ""), x.own && "Nothing can skip it."].filter(Boolean).join(" "))}</th>
      ${known ? `<td data-label="Usually">${x.usual === null ? small("Not known") : `<span class="took"><i style="width:${Math.max(1.5, (x.usual / most) * 100).toFixed(1)}%"></i></span>${span(x.usual)}${small(more)}`}</td>` : ""}
      ${tries ? `<td data-label="At the first try">${passed[k]}</td>` : ""}
      ${caught ? `<td data-label="Did not pass lately">${shown.length ? `<ul>${shown.map(({ way, last, times }) => `<li data-key="${esc(way.id)}" tabindex="-1">${last.why ? `<span>${inline(last.why)}</span>` : ""}<span>${named(s, way)}</span>${small(`${notPassed(last)}, ${TIMES[times] ?? `${times} times, `}${ago(s, last.to)}`)}</li>`).join("")}</ul>${f.caught.length > shown.length ? button(`Show ${f.caught.length - shown.length} More`, "open", { kind: "plain small", data: `data-open="${esc(key)}"` }) : ""}` : ""}</td>` : ""}</tr>`;
  }).join("");
  const phone = ui.room === "phone", change = askFor(c), says = l.unsure ? `<p class="note">${esc(l.unsure)}</p>` : "", foot = change.button && !phone ? "" : change.button || change.says;
  if (!rows) return sec("Stations", `${says || `<p class="none">The stations of this Line are not known.</p>`}${foot}`, { act: phone ? "" : change.button });
  const heads = ["Station", known && "Usually", tries && "At the first try", caught && "Did not pass lately"].filter(Boolean);
  return sec("Stations", `<table class="stations"><thead><tr>${heads.map((x) => `<th scope="col">${x}</th>`).join("")}</tr></thead><tbody>${rows}</tbody></table>${says}${foot}`, { act: phone ? "" : change.button });
}
/** What this Line should do better is a wish for SIA itself. A home without a place for these says so, and offers nothing. */
function askFor({ s, l }) {
  const own = project(s, SIA_ITSELF);
  if (l.id === NO_LINE || s.home?.viewOnly) return { button: "", says: "" };
  if (own && may(own, "ask")) return { button: button("Ask for a Change to This Line…", "ask", { data: `data-line="${esc(l.id)}"`, tip: "Say what this Line should do better" }), says: "" };
  return { button: "", says: `<p class="note">${mayAny(s, "ask") ? "A change to this Line is an issue for SIA itself, and this home has no place for those." : "A change to this Line cannot be asked for here."}</p>` };
}
