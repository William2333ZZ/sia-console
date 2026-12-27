// What opens above the window: sheets, menus and popovers.
import { needsYou, working, draft, sawOf, search } from "./work.js";
import { streamingText } from "./chat.js";
import { esc, inline, link, find, project, on, icon, many, saidOf, wordOf, mergesSay, NOW, lineName, button, tool, typed, byHand, ownField, wroteTo, short, keyOf, keyText, verbOf, backButton, NO_REASON, fold, md, ago, answersTo, moveSays, awaitsFolder } from "./parts.js";
import { kindOf, allMoves, movesOf, may, inRow, brief, sia, advised, together, shown, COMMANDS } from "./buttons.js";
import { linesOf } from "./floor.js";
import { wrong } from "./views.js";
import { connecting, titleOf } from "./connect.js";
import { isOwn } from "./waiting.js";

const fits = (name, value, k, says, rows = 1) => `<textarea class="fit" rows="${rows}" data-in="${name}" ${k === undefined ? "" : `data-k="${k}"`} data-value="${esc(value)}" aria-label="${says}">${esc(value)}</textarea>`;
const linesIn = (name, items, says, remove, add, label) => `<div class="lines-in">${items.map(([key, text], k) => `<div data-key="k${key}">${fits(name, text, k, `${says} ${k + 1}`)}${tool("close", remove, `Remove ${says.toLowerCase()} ${k + 1}`, { kind: "plain", data: `data-k="${k}"` })}</div>`).join("")}${button(label, add, { kind: "plain" })}</div>`;

// ---- Sheets.
const sheet = (key, title, inside, foot = "", kind = "") => `<dialog class="sheet ${kind}" data-key="${key}" aria-labelledby="${key}h"><header><h2 id="${key}h" tabindex="-1">${title}</h2>${tool("close", "shut", "Close", { kind: "plain", key: "Esc" })}</header><div class="inside">${inside}</div>${foot ? `<footer>${foot}</footer>` : ""}</dialog>`;
/** "Cancel", until SIA has begun with what the sheet is for: that is not cancelled any more, and the cross above still closes it. */
const cancel = (going, act = "shut") => (going ? "" : button("Cancel", act));
const pickOne = (name, value, options) => `<span class="select"><select data-in="${name}" data-value="${esc(value)}">${options.map(([v, t]) => `<option value="${esc(v)}">${esc(t)}</option>`).join("")}</select>${icon("pick")}</span>`;

// Words that say nothing about the matter, so that two of them in common are no likeness.
const EMPTY = new Set("about after also another been before both could does down each every from have here into just like made make many more most much must need needs nobody only other over please same should show shows some somebody than that their them then there these they this those through under until want wants what when where which while will with without would your".split(" "));
const telling = (t) => new Set((t.toLowerCase().match(/\p{L}{4,}/gu) ?? []).filter((w) => !EMPTY.has(w)).map((w) => w.replace(/s$/, "")));
/** How many words of an issue's title a wish says again. Fewer than two, or than two thirds of them, are no likeness: 0. */
const saysAgain = (title, wish) => { const own = telling(title), n = [...own].filter((w) => wish.has(w)).length; return n > 1 && n * 3 >= own.size * 2 ? n : 0; };
/** The projects that can take an ask. */
export const takers = (s) => s.projects.filter((p) => may(p, "ask"));

// What a person asks for, while it is written: { id, text, project, title, doneWhen, … }. `card` is what SIA's leader wrote of it, `note` what
// it wrote for the home's own planning, and `own` says that the person's words are sent in their place. `asked` is the text that the leader
// was given, `talks` says that its last talk was about this, and `waits` that its reply is still to come. `line` is the Line of SIA's that the
// wish is about, { id, name }. The issue names it, so that whoever reads it knows what it changes.
/** Whether anything in it would be missed. `given` is a text that the page wrote, and `givenWhen` its list of when it is done. */
export const hasWords = (a) => Boolean((a.text.trim() && a.text !== a.given) || a.card || a.note || a.title || (a.doneWhen && String(a.doneWhen) !== String(a.givenWhen)) || a.reply?.trim());
export const isEdited = (card) => Boolean(card?.was) && (card.title !== card.was.title || card.body !== card.was.body);
/** What the person wrote since the leader had their words. Its draft does not know of that. */
const wroteSince = (a) => (a.asked === undefined || a.text.trim() === a.asked ? "" : a.text.trim());
/** What the leader wrote that belongs to nothing here: the wish is sent, or it is from an earlier visit. */
export const offered = (ui) => { const forms = [ui.ask, ...ui.asides].filter(Boolean); return [ui.leader.earlier, ...ui.leader.cards].find((c) => c && !forms.some((f) => (f.waits && ui.leader.busy) || [f.card?.id, f.note?.id].includes(c.id))) ?? null; };

/** The title of a wish without the name of its Line, which the page writes before it. */
const unnamed = (a, title) => (a.line && title.startsWith(`${a.line.name}:`) ? title.slice(a.line.name.length + 1).trim() : title);
/** The title that SIA gets. One about a Line always begins with its name, whoever wrote the rest. */
const titled = (a, title) => (a.line ? `${a.line.name}: ${unnamed(a, title)}` : title);
const inShort = (a, name, title) => `<div class="field"><span>In short</span><div>${a.line ? `<b>${esc(a.line.name)}:</b>` : ""}${fits(name, unnamed(a, title), undefined, "In short")}</div></div>`;
/** What would be sent now: the draft that SIA wrote, or the words as they are with what the page makes of them. null: something is missing still. */
export function asking(s, a) {
  const p = project(s, a.project);
  if (a.card && !a.own) {
    const title = a.card.title.trim(), body = a.card.body.trim(), since = wroteSince(a);
    return title && body && p ? { project: p.id, title: titled(a, title), ask: since ? `${body}\n\n## In my own words\n\n${since}` : body, doneWhen: [] } : null;
  }
  if (!p || !a.text.trim()) return null;
  const d = draft(s, p.id, a.text);
  return { project: p.id, title: titled(a, (a.title ?? "").trim() || d.title), ask: d.ask, doneWhen: a.doneWhen ?? d.doneWhen };
}

/** SIA's leader writes the issue from the person's words. It answers with a draft, or with a question of its own. */
function leader(ui) {
  const a = ui.ask, { can, busy, raw } = ui.leader, said = a.talks ? ui.leader.said : null, words = a.text.trim();
  if (can === false) return `<p class="note">SIA can write an issue out for you, but the program that it needs for that is not on this computer. The README of this page names it.</p>`;
  if (!can) return "";
  if (busy && !a.talks) return `<p class="note">${icon("working")} SIA is still writing out something else that you asked for. After that it can write this one.</p>`;
  if (busy) return `<div class="writes" role="status" data-key="writes"><p class="note">${icon("working")} SIA is writing…</p>${raw ? `<div class="text">${md(streamingText(raw).text)}</div>` : ""}</div>`;
  const offer = `<div class="send">${button(said ? "Let SIA Write It Again" : "Let SIA Write It", "write", { data: words ? "" : "disabled" })}<small>It makes a full issue of your words. This uses some of your plan.</small></div>`;
  if (!said) return offer;
  const again = `<div class="write"><label for="answer">${a.card ? "What should be different?" : "Your answer to SIA"}</label><textarea class="fit" rows="1" id="answer" data-in="askReply" data-send="writeReply" data-value="${esc(a.reply ?? "")}">${esc(a.reply ?? "")}</textarea>${button("Tell SIA", "writeReply", { tip: "Send it to SIA", key: "⌘↩" })}</div>`;
  return `<div class="writes" data-key="writes">${said.error ? `<p class="wrong" role="alert">${icon("failed")}<span>${esc(said.error)}</span></p>` : ""}${said.text ? `<blockquote aria-label="SIA says">${md(said.text)}</blockquote>` : ""}</div>${(said.text && !said.error) || a.reply ? again : offer}`;
}
const mineInstead = button("Use My Own Words Instead", "askOwn", { kind: "plain small" });
/** What the draft of the leader is, where it is no issue for a project but a note for the home's own planning. */
const noteCard = (c) => `<section class="reading" data-key="note"><h3>${inline(c.title)}</h3><div class="text">${md(c.body)}</div><div class="send">${button("File It", "fileNote", { kind: "solid" })}<small>It becomes an issue of ${esc(c.where)}.</small>${mineInstead}</div></section>`;

export function ask(s, ui) {
  const a = ui.ask, note = a.own ? null : a.note, p = project(s, a.project), now = asking(s, a), starts = takers(s).some((x) => may(x, "later")) && (!p || may(p, "later")), off = now ? "" : "disabled";
  const wish = now && telling(`${now.title} ${a.text}`), near = (i) => saysAgain(i.title, wish);
  const like = now && s.issues.filter((i) => i.project === p.id && NOW[i.state] && i.state !== "done" && near(i)).sort((x, y) => near(y) - near(x))[0];
  const c = offered(ui), earlier = c ? `<p class="like" data-key="earlier">You did not send what SIA wrote for you earlier, “${inline(c.title)}”. ${button("Open It", "cardUse", { kind: "small", data: `data-c="${esc(c.id)}"` })}${button("Throw It Away", "cardDrop", { kind: "plain small", data: `data-c="${esc(c.id)}"` })}</p>` : "";
  const asides = ui.asides.map((f) => `<p class="like" data-key="f${esc(f.id)}">You did not send “${esc(short(f.card?.title || f.text || f.title || "what you began"))}” yet. ${button("Open It", "asideUse", { kind: "small", data: `data-f="${esc(f.id)}"` })}${button("Throw It Away", "asideDrop", { kind: "plain small", data: `data-f="${esc(f.id)}"` })}</p>`).join("");
  const wrote = a.own && (a.card ?? a.note), since = !a.own && a.card && wroteSince(a), back = wrote ? `<p class="like">SIA wrote “${inline(wrote.title)}” for this. ${button("Use What SIA Wrote", "askOwn", { kind: "small" })}</p>` : "";
  const reading = a.card && !a.own ? `<section class="reading" data-key="card"><h3>SIA Wrote This</h3>${inShort(a, "cardTitle", a.card.title)}<div class="field"><span>The issue</span>${fits("cardBody", a.card.body, undefined, "The issue", 6)}</div>${since ? `<p class="note">You changed your own words after SIA wrote this. They go along, below the issue.</p>` : ""}${mineInstead}</section>`
    : now ? `<section class="reading" data-key="own"><h3>What SIA Gets</h3>${inShort(a, "askTitle", a.title ?? now.title)}<div class="field"><span>Done when</span>${linesIn("askWhen", now.doneWhen.map((w, k) => [`w${k}`, w]), "Done when", "whenRemove", "whenAdd", "Add Another")}</div></section>` : "";
  const [title, says, how] = a.line ? [`Ask for a Change to “${esc(a.line.name)}”`, "What should this Line do better?", "What should this Line do better?"] : ["Ask for Something", "What do you want?", "Say it in your own words, as you would to a colleague."], over = p && s.lines.find((l) => l.id === p.lines[0]);
  const place = a.line ? `<div class="field"><span>For</span><p><b>${esc(p?.name ?? "SIA itself")}</b>${over ? ` <small>The change goes over ${esc(lineName(over))}, like any other.</small>` : ""}</p></div>` : `<label class="field"><span>Project</span>${pickOne("askProject", a.project, [...(p ? [] : [["", "Choose a project"]]), ...takers(s).map((x) => [x.id, x.name])])}</label>`;
  return sheet("ask", title, `<textarea rows="3" id="asktext" data-in="askText" data-value="${esc(a.text)}" aria-label="${says}" placeholder="${how}">${esc(a.text)}</textarea>${earlier}${asides}
    ${place}
    ${leader(ui)}${back}${note ? noteCard(note) : reading}
    ${like ? `<p class="like">This looks like <a href="${link(like)}" data-do="shut">${inline(like.title)}</a>, which ${NOW[like.state]}.</p>` : ""}
    ${starts || note ? "" : p?.closed ? `<p class="note">SIA takes no issues for ${esc(p.name)} now. This one waits among the suggestions until it does. <a href="#/p/${esc(p.id)}" data-do="shut">See why</a></p>` : `<p class="note">Nothing starts yet: it waits among the suggestions for your yes. You say yes in a terminal, and its own page has the command for that.</p>`}${wrong(ui, "ask")}`,
  note ? "" : `<small>${p && starts ? mergesSay(p) : ""}${p?.place?.where ? ` It becomes an issue of ${esc(p.place.where)}.` : ""}</small>${starts ? button("Keep for Later", "askLater", { data: off }) : ""}${button(starts ? "Start" : "Send", "askSend", { kind: "solid", data: off, tip: starts ? "Put it in line" : "Put it among the suggestions", key: "⌘↩" })}`);
}

/** What fits the typed words, in groups. The `id` of a hit says what it does, so that the one that was chosen stays chosen while the list changes. */
export function found(s, ui) {
  const text = ui.find.text.trim(), low = text.toLowerCase(), r = search(s, text), here = ui.here && find(s, ui.here);
  const verbs = (here ? allMoves(s, here) : []).map((m) => ({ id: `${m.act} ${m.text ?? ""} ${sawOf(here)}`, label: inline(m.label), small: "This issue", key: m.key, move: m })), cmds = COMMANDS(s, ui).filter((c) => !c.off && c.act !== "find").map((c) => ({ id: `${c.act ?? c.go} ${c.label}`, label: esc(c.label), key: c.key, go: c.go, act: c.act, about: c.about }));
  const told = (x) => low.split(/\s+/).every((w) => x.label.toLowerCase().includes(w));
  const fits = (p) => low.split(/\s+/).every((w) => p.name.toLowerCase().includes(w)), named = r.projects.some(fits); // who types the name of a project or a Line wants that
  const L = linesOf(s).filter((l) => text && fits(l)).map((l) => ({ id: `line ${l.id}`, label: esc(l.name), small: "Line", go: `#/line/${esc(l.id)}`, sym: icon("lines") }));
  const P = r.projects.sort((a, b) => fits(b) - fits(a)).map((p) => ({ id: p.id, label: esc(p.name), small: "Project", go: `#/p/${p.id}`, sym: icon("projects") }));
  const I = (text ? r.issues : needsYou(s)).slice(0, 7).map((i) => ({ id: i.key, label: inline(i.title), small: `${wordOf(i)}, ${esc(project(s, i.project).name)}`, go: link(i), sym: icon(kindOf(i), `k-${kindOf(i)}`) }));
  return (text ? [...(named ? [["Projects", P], ["Lines", L], ["Issues", I]] : L.length ? [["Lines", L], ["Issues", I], ["Projects", P]] : [["Issues", I], ["Projects", P]]), ["Do", [...verbs, ...cmds].filter(told)], ["New", takers(s).length ? [{ id: "askThis", label: `Ask for “${esc(text)}”`, act: "askThis", sym: icon("plus") }] : []]] : [["This Issue", verbs], ["Waiting for You", I], ["Projects", P], ["Do", cmds]]).filter(([, xs]) => xs.length);
}
export function finder(s, ui) {
  const groups = found(s, ui), at = groups.flatMap(([, xs]) => xs).findIndex((h) => h.id === ui.find.pick); let k = -1; // -1: what was chosen is gone, and nothing takes its place by itself
  return `<dialog class="sheet finder" data-key="finder" aria-label="Find"><div class="findline">${icon("find")}<input id="findtext" type="text" autocomplete="off" data-in="find" data-value="${esc(ui.find.text)}" role="combobox" aria-expanded="true" aria-controls="hits" ${at < 0 ? "" : `aria-activedescendant="hit${at}"`} aria-label="Find an issue, a project, a Line or something to do" placeholder="Issues, projects, Lines, things to do">${ui.room === "phone" ? button("Cancel", "shut", { kind: "plain" }) : ""}</div>
    <div id="hits" role="listbox" aria-label="Found" data-scroll>${groups.map(([name, xs]) => `<div role="group" aria-label="${name}" data-key="g${name}"><h3 aria-hidden="true">${name}</h3>${xs.map((h) => { k++; return `<div id="hit${k}" data-key="h${esc(h.id)}" role="option" aria-selected="${k === at}" data-do="hit" data-pick="${esc(h.id)}">${h.sym ?? ""}<span>${h.label}</span><small>${h.small ?? ""}</small>${h.key ? `<kbd>${esc(keyText(h.key))}</kbd>` : ""}</div>`; }).join("")}</div>`).join("") || `<p class="none">Nothing found.</p>`}</div></dialog>`;
}

const KEYS = [["1 2", "Answer a question"], ["R", "Answer in your own words"], ["A", "Do a suggestion"], ["D", "Dismiss it"], ["F", "Make it first in line"], ["L", "Keep for later"], ["T", "Take back"], ["B", "Bring back"], ["X", "Drop"], ["O", "Open it where it is kept"], ["⌘↩", "Send what you wrote"]];
export function help(s, ui) {
  const used = new Set(s.issues.flatMap((i) => allMoves(s, i).map((m) => m.key))); // only the keys that do something now are listed
  const row = ([k, w]) => `<div><dt>${k.split(" ").map((x) => `<kbd>${esc(keyText(x))}</kbd>`).join(" ")}</dt><dd>${w}</dd></div>`, everywhere = COMMANDS(s, { side: ui.side }).filter((c) => c.key).map((c) => [c.key, c.label.replace(/…$/, "")]);
  return sheet("help", "Keyboard Shortcuts", `<p class="note">Rest the pointer on a button to see its key. Menus show their keys too.</p><div class="keys">
    <section><h3>Everywhere</h3><dl>${[...everywhere, ["G 1", "Your first project"], ["Esc", "Close, or back"]].map(row).join("")}</dl></section>
    <section><h3>In a List</h3><dl>${[["J K", "The next one, the one before"], ["↩", "Open"], ["⇧F10", "Everything you can do with it"]].map(row).join("")}</dl>
    <h3>With an Issue</h3><dl>${KEYS.filter(([k]) => k.length > 1 || used.has(k.toLowerCase())).map(row).join("")}</dl></section></div>`, "", "wide");
}
export const connect = (s, ui) => sheet("connect", titleOf(ui.connect), ...connecting(s, ui));
/** The sentence in which SIA names its own command to drop what is in the way. The page has a button for that. */
const BY_COMMAND = /\s[^.]*`sia order drop\b[^`]*`[^.]*\./;
/** The way back. It is said before the click what stays, because that is all a person fears here, and what SIA says of it stays until they read it. */
export function takeOff(s, ui) {
  const { name, going, said } = ui.takeOff, p = s.projects.find((x) => x.id === name), away = p && awaitsFolder(p), mine = p?.target && !isOwn(p.target) && !p.folderGone ? `<code>${esc(p.target)}</code> stays as it is. ` : "";
  if (said) return sheet("takeOff", `${esc(name)} Is Off SIA`, `<div class="invite">${saidOf(s, said)}</div>`, button("Done", "shut", { kind: "solid" }));
  const why = ui.wrong?.at === "takeOff" ? ui.wrong.text : "", plainly = why.replace(BY_COMMAND, ""), n = p?.bring?.changes?.length ?? 0, stuck = p?.bring?.stuck.length ?? 0;
  const first = `${away ? "<p>Some finished work was not in your folder when SIA looked there last. SIA’s own copy has it.</p>" : ""}${n ? `<p>${many(n, "finished change")} ${n === 1 ? "is" : "are"} not in your folder yet. Bring ${n === 1 ? "it" : "them"} in first if you want ${n === 1 ? "it" : "them"} there.</p>` : ""}${stuck ? `<p>${many(stuck, "finished change")} ${stuck === 1 ? "does" : "do"} not fit your folder any more. Take over first what you want of ${stuck === 1 ? "it" : "them"}.</p>` : ""}`;
  return sheet("takeOff", `Take ${esc(name)} off SIA?`, `<div class="invite"><p>SIA works on it no more.</p><p>Nothing is deleted. ${mine}SIA keeps its own copy, the issues and all that it made. When you connect the project again, SIA goes on from there. You then give it the test command again.</p>${first}</div>${why && wrong({ wrong: { at: "takeOff", text: plainly } }, "takeOff")}${plainly !== why ? `<p class="note">Wait until they are finished, or open each one and choose “Drop” in its menu “…”.</p>` : ""}`,
    `${cancel(going)}${button(going ? "Taking It Off…" : "Take It Off", "takeOff", { kind: "solid", data: going ? "disabled" : "" })}`);
}
/** The goal on the sheet for it: what SIA has now, and the person's own words, where they wrote some. */
const goalIn = (s, { goalOf: name, goals, giving }) => { const p = project(s, name), now = (p?.goal.text ?? "").trim(); return { name, now, starts: p?.autopilotWithGoal, going: giving.has(name), ...(goals[name] ?? { text: now, had: now }) }; };
/** The goal that SIA would get now. "": there is nothing to save. */
export const toSave = (s, ui) => { const { text, now, going } = goalIn(s, ui), words = text.trim(); return going || words === now ? "" : words; };
/** What the person wants from a project. Their words stay here until SIA has them, or until they choose "Cancel". A goal that changed elsewhere meanwhile is said before theirs takes its place. */
export function goal(s, ui) {
  const { name, text, had, now, starts, going } = goalIn(s, ui), words = text.trim(), other = now && had !== now && words !== now;
  return sheet("goal", `What do you want from ${esc(name)}?`, `<textarea rows="3" id="goalfield" data-in="goalText" data-send="goalSave" data-value="${esc(text)}" aria-labelledby="goalh" aria-describedby="goalsays" ${going ? "readonly" : ""} placeholder="What it should become, and for whom. One sentence is enough.">${esc(text)}</textarea>
    ${other ? `<div class="note" role="status"><p>SIA has got another goal for ${esc(name)} since you began to write. “Save” puts your words in its place.</p><blockquote><p>${esc(now)}</p></blockquote></div>` : ""}
    <p class="note" id="goalsays">SIA reads it before it works on an issue, and before it says what it thinks of one. ${starts ? "Once it has a goal, SIA also starts work here by itself, on what it finds while it works." : "A goal alone starts no work."}${working(s, name).length ? " What is in work already goes on as it began." : ""}${words || !now ? "" : " With nothing here, SIA keeps the goal that it has."}</p>${wrong(ui, "goal")}`,
  `${cancel(going, "goalDrop")}${button(going ? "Saving…" : "Save", "goalSave", { kind: "solid", data: toSave(s, ui) ? "" : "disabled", key: "⌘↩" })}`);
}
/** It stops everything, so it takes a second click. */
export const stop = (s, ui) => sheet("stop", "Stop SIA?", `<div class="invite"><p>All work stops where it is. What was changed so far is kept. Nothing goes on by itself, also after this computer starts again, until you start SIA here. What was in work then waits until you let it go on.</p></div>${wrong(ui, "stop")}`, `${cancel(ui.stopping)}${button(ui.stopping ? "Stopping…" : "Stop SIA", "stop", { kind: "solid", data: ui.stopping ? "disabled" : "" })}`);

// ---- Following SIA's advice on several things at once. The sheet keeps to what it showed when it opened: what came since is not in it, and what is another one by now is gone from it.
const asShown = (i) => `${i.key} ${sawOf(i)} ${shown(i)}`;
export const toFollow = (s) => { const { here, there } = together(s); return { shown: new Set([...here, ...there].map(asShown)), off: new Set() }; };
/** What stands on it now: `here` with a tick or without one, and `there` what only a terminal does. */
function onSheet(s, { shown: had, off }) {
  const { here, there } = together(s), stands = (i) => had.has(asShown(i));
  return { here: here.filter(stands), there: there.filter(stands), ticked: (i) => !off.has(i.key) };
}
export const picked = (s, ui) => { const { here, ticked } = onSheet(s, ui.follow); return here.filter(ticked); };
export function follow(s, ui) {
  const { here, there, ticked } = onSheet(s, ui.follow), n = here.filter(ticked).length, of = (answer) => here.filter((i) => i.advice.answer === answer);
  const says = (i) => `<span><b>${inline(answersTo(i))}</b>${inline(i.advice.why)}${moveSays(i) ? `<small>${inline(moveSays(i))}</small>` : ""}${brief(i) ? "" : "<small>More to read</small>"}</span>`;
  const tick = (i) => `<button type="button" class="pick" role="checkbox" aria-checked="${ticked(i)}" data-do="tick" data-id="${esc(i.key)}"><i class="mark">${icon("check")}</i><span class="sr">Say ${i.advice.answer}. </span>${says(i)}</button>`, bare = (i) => `<div class="pick">${says(i)}</div>`;
  const part = (title, xs, draw, inside = "") => (xs.length ? `<section class="picks" data-key="${title.replace(/\W/g, "")}"><h3>${title}</h3><ul>${xs.map((i) => `<li data-key="${esc(i.key)}">${draw(i)}</li>`).join("")}</ul>${inside}</section>` : "");
  return sheet("follow", "Follow SIA’s Advice", `${part("SIA Would Say Yes", of("yes"), tick)}${part("SIA Would Say No", of("no"), tick)}
    ${part("SIA Would Say Yes, in Your Terminal", there, bare, `<p class="note">SIA takes a yes to these only from a terminal. The page shows it a few seconds later.</p>${typed(there.map((i) => sia(s, advised(s, i).cmd)).join("\n"))}`)}${here.length + there.length ? "" : `<p class="none">None of these waits for you any more.</p>`}${wrong(ui, "follow")}`,
  here.length ? `<small>You can undo all of it for a few seconds.</small>${button("Cancel", "shut")}${button(n ? `Follow SIA on ${n}` : "Follow SIA", "followAll", { kind: "solid", data: n ? "" : "disabled" })}` : "", "wide");
}

// ---- Menus. What they hold is fixed when they open, so nothing moves under the pointer.
const item = (x) => (x === "-" ? `<hr>` : `<button type="button" role="${x.on === undefined ? "menuitem" : x.alone ? "menuitemcheckbox" : "menuitemradio"}" ${x.on === undefined ? "" : `aria-checked="${x.on}"`} tabindex="-1" ${x.off ? "disabled" : ""} data-do="${x.act ?? "go"}" ${x.go ? `data-go="${x.go}"` : ""} ${x.data ?? ""}>${x.on === undefined ? "" : `<i class="mark">${x.on ? icon("check") : ""}</i>`}${x.sym ?? ""}<span>${x.label}${x.small ? `<small>${x.small}</small>` : ""}</span>${x.key ? `<kbd>${esc(keyText(x.key))}</kbd>` : ""}</button>`);
const carries = (about) => Object.entries(about ?? {}).map(([k, v]) => `data-${k}="${esc(v)}"`).join(" ");
const menu = (name, items, head = "") => `<div role="menu" aria-label="${esc(name)}" tabindex="-1">${head}${items.map(item).join("")}</div>`;
const moveItem = (i, keys) => (m) => ({ label: inline(m.label), act: m.act, key: keys && m.key, data: `${on(i)} data-text="${esc(m.text ?? "")}" ${m.url ? `data-url="${esc(m.url)}"` : ""}` });

const card = (title, inside, kind = "") => `<div class="card ${kind}" role="dialog" aria-label="${title}"><h2>${title}</h2>${inside}</div>`;
/** A few words of the person, beside what they are about. */
const wordsCard = (ui, i, { title, note, act, label, text }) => card(title, `<p class="note">${note}</p>${ownField("reply", sawOf(i), wroteTo(ui, i), { rows: 4, more: `data-id="${esc(i.key)}" data-send="${act}" data-text="${esc(text)}" aria-label="${title}"` })}${wrong(ui, i.key)}<footer>${button("Cancel", "popShut")}${button(esc(label), act, { kind: "solid", data: `${on(i)} data-text="${esc(text)}"`, tip: "Send your words", key: "⌘↩" })}</footer>`, "reply");
/** Why SIA wants this from a terminal, by the command. */
const THEMES = { system: "As the System", light: "Light", dark: "Dark" };
export const NOT_LET = "Your browser does not let this page show notices. You can change that in its settings for this page.";

/** The programs that do the work, and how much of the plan is used that is used most. This is the only place that names them. */
const runsOn = ({ programs, plan }) => { const used = plan && `${plan.used}% of its plan used, renews ${plan.resets}`, all = [...new Set([...(plan ? [plan.program] : []), ...(programs ?? [])])]; return all.map((x) => `Runs on ${x}${x === plan?.program ? `, ${used}` : ""}`); };

export const POPS = {
  menu: (s, ui, { id }) => { const i = find(s, id), m = i && movesOf(s, i); return !m?.more.length ? "" : menu(`More for ${i.title}`, [...(ui.here === id ? [] : [m.main, ...m.side].filter(Boolean)), ...m.more].map(moveItem(i, true))); },
  /** The same moves, with a secondary click on a row. */
  context: (s, ui, { id, whole }) => { const i = find(s, id); if (!i) return ""; const m = movesOf(s, i), a = moveItem(i, false), first = [...m.answers.filter((x) => x.act !== "reply"), m.main, ...m.side].filter((x) => x && inRow(i, x, whole)).map(a); return menu(i.title, [{ label: "Open", go: link(i) }, ...(first.length ? ["-", ...first] : []), ...(m.more.length ? ["-", ...m.more.filter((x) => inRow(i, x, whole)).map(a)] : [])]); },
  waits: (s, ui) => menu("Waiting for you", needsYou(s).map((i) => ({ label: inline(i.title), small: `${wordOf(i)}, ${esc(project(s, i.project).name)}`, go: link(i), on: ui.here === i.key }))),
  app: (s, ui) => { const { stopped, paused, running } = s.settings, by = (act) => { const x = COMMANDS(s, ui).find((y) => y.act === act); return x ? [{ ...x, label: esc(x.label), data: carries(x.about) }] : []; };
    const says = running === false ? "Not running" : stopped ? `Stands still until ${esc(stopped.until)}` : paused ? "Paused, nothing new starts" : paused === null ? "Not known what it does" : "At work";
    return menu("SIA", [...by("pause"), ...by("undo"), ...by("redo"), "-", ...Object.entries(THEMES).map(([id, label]) => ({ label, act: "theme", data: `data-theme="${id}"`, on: ui.theme === id })), "-", ...(ui.tell && !s.home?.viewOnly ? [{ label: "Tell Me When Something Waits", act: "tell", alone: true, on: ui.tell === "on", small: ui.tell === "barred" && NOT_LET }, "-"] : []), ...by("connect"), ...by("help"), ...by("stopAsk"), ...by("start")], `<p class="status"><b>${says}</b>${runsOn(s.settings).map((x) => `<small>${esc(x)}</small>`).join("")}</p>`); },
  why: (s, ui, { d: key }) => { const d = s.decided.find((x) => keyOf(x) === key); return !d ? "" :
    `<div class="card signed" role="dialog" aria-label="Why SIA decided this"><p class="what">${verbOf(d)} ${ago(s, d.at)}</p>${d.why ? fold(ui, `pop${key}`, d.why, "why") : `<p class="why">${NO_REASON}</p>`}<div class="foot"><span class="name" aria-label="SIA">SIA</span>${backButton(s, d)}</div></div>`; },
  /** It stays with the question that it was opened for. When SIA asks something else, it is gone, and the words stand above the view. */
  refuse: (s, ui, { id, saw, text }) => { const i = saw === undefined ? find(s, id) : s.issues.find((x) => x.need && sawOf(x) === saw); return i?.need?.kind === "question" ? wordsCard(ui, i, { title: "Why Not?", note: "SIA wants a reason with a no.", act: "refuseText", label: text, text }) : ""; },
  type: (s, ui, { id }) => { const i = find(s, id), m = i && movesOf(s, i).main; return m?.act === "type" ? card("In Your Terminal", byHand(s, m)) : ""; },
  wrong: (s, ui, { text }) => card("That Did Not Work", `<p class="note">${esc(text)}</p><footer>${button("OK", "popShut")}</footer>`),
};
/** What was just done, the issue it was done to as a link, and the way back: `undo` is the move that it takes back, null once that is sent. */
export const notice = ({ text, about = [], more = "", undo, learn }) => { const named = about.map((i) => `<a href="${link(i)}">${inline(i.title)}</a>`).join(", ");
  return `<div class="notice" data-key="notice"><span><b>${esc(text)}</b>${named ? `<small>${named}</small>` : ""}${more ? `<small>${esc(more)}</small>` : ""}${learn ? `<small class="learn">Next time you can press <kbd>${esc(learn)}</kbd></small>` : ""}</span>${undo ? button("Undo", "undo", { key: "⌘Z", tip: "Undo", data: `data-m="${undo}"` }) : ""}</div>`; };
export const isMenu = (kind) => ["menu", "context", "waits", "app"].includes(kind);
