// The small parts that every view is made of: words, times, symbols, rows.
import { NEED_WORDS, STATE_WORDS, isKept, isOutside, sawOf, startOf, stepsOf, progress, doingNow, since, suggested, askedAgain, testsAsked } from "./work.js";
import { kindOf, movesOf, needsLook, closedFor, decidedOn, decisionOn, wayBack, may, sia } from "./buttons.js";
import { SIA_ITSELF } from "./projects.js";
import { roundNow } from "./floor.js";
import { patternOf, said } from "./now.js";
import { and } from "./desk-issue.js";
import { NO_TESTS, isFolder, isRepo } from "./waiting.js";

export const esc = (x) => String(x ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
// Words between two stars on each side. In a path such as src/**/*.js the stars mean something else, and stay.
const BOLD = /(?<![\w/*])\*\*(?![\s/*])([^*]+)(?<![\s/])\*\*(?![\w/*])/;
const CODE = /`([^`]+)`/, MARKS = new RegExp(`${CODE.source}|${BOLD.source}`, "g");
const coded = (html) => html.replace(new RegExp(CODE, "g"), "<code>$1</code>");
/** Text from the records or a person, with `code` in it. */
export const inline = (x) => esc(x).replace(MARKS, (all, code, bold) => (code ? coded(all) : `<b>${coded(bold)}</b>`));
export const many = (n, one, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;
export const link = (i) => `#/i/${encodeURIComponent(i.key).replaceAll("%2F", "/")}`;
export const find = (s, key) => s.issues.find((i) => i.key === key) ?? null;
export const project = (s, id) => s.projects.find((p) => p.id === id);
/** The projects that SIA works on. The others stand after them in the list, and have only what is left of them. */
export const connected = (s) => s.projects.filter((p) => p.connected !== false);
/** What a control carries: which issue it is about, and what stands there as the person sees it. A click counts only while that is so. */
export const on = (i) => `data-id="${esc(i.key)}" data-saw="${esc(sawOf(i))}"`;
/** The person's own words to it that were not sent yet. They belong to this question or this failed try, whatever comes after it. */
export const wroteTo = (ui, i) => ui.drafts[sawOf(i)]?.text ?? "";
/** The start of a text, to name it by. */
export const short = (t) => startOf(plain(t).trim().replace(/\s+/g, " "), 80);
/** The field for them. It holds the same words wherever it stands. */
export const ownField = (id, saw, text, { rows = 2, more = "" } = {}) => `<textarea class="fit" rows="${rows}" ${id ? `id="${id}"` : ""} data-draft="${esc(saw)}" data-value="${esc(text)}" ${more}>${esc(text)}</textarea>`;
/** An age never breaks over two lines. "" when nobody knows since when. */
export const age = (s, at) => { const t = since(s, at); return t === null ? "" : t === "now" ? "under\u00a0a\u00a0minute" : t.replace(" ", "\u00a0"); };
export const ago = (s, at) => { const t = age(s, at); return !t ? "" : since(s, at) === "now" ? "just now" : `${t}\u00a0ago`; };
export const day = (at) => new Date(at).toLocaleDateString("en-GB", { day: "numeric", month: "long" });
export const clock = (at) => new Date(at).toLocaleTimeString("en-GB", { hour: "numeric", minute: "2-digit" });
/** "23:12 last night", "7:10" */
export const when = (s, at) => { const days = Math.round((new Date(s.now).setHours(0, 0, 0, 0) - new Date(at).setHours(0, 0, 0, 0)) / 864e5), h = new Date(at).getHours(); return `${clock(at)}${days === 0 ? "" : days === 1 ? (h >= 18 ? " last night" : " yesterday") : `, ${days} days ago`}`; };

const PATHS = {
  today: `<rect x="2.2" y="3.2" width="11.6" height="10.6" rx="2.4"/><path d="M2.2 6.6h11.6M5.4 1.9v2.4M10.6 1.9v2.4"/><path class="solid" d="M7 9h2v2H7z"/>`,
  projects: `<path d="M3.8 14.2V2.4M3.8 3.2h8.6l-2 2.9 2 2.9H3.8"/>`, next: `<path d="M6.4 4h7.2M6.4 8h7.2M6.4 12h7.2M2.6 2.8v2.6M2.2 8h1M2.2 12h1"/>`,
  lines: `<circle cx="3.2" cy="8" r="1.8"/><circle cx="12.8" cy="8" r="1.8"/><circle class="solid" cx="8" cy="8" r="1.8"/><path d="M5 8h1.2M9.8 8H11"/>`,
  find: `<circle cx="7" cy="7" r="4.4"/><path d="m10.3 10.3 3.3 3.3"/>`, plus: `<path d="M8 2.8v10.4M2.8 8h10.4"/>`, more: `<path class="dots" d="M3.4 8h.01M8 8h.01M12.6 8h.01"/>`,
  sent: `<path d="M5.8 3 2.6 6.2l3.2 3.2M3 6.2h6.6a3.6 3.6 0 0 1 0 7.2H6.4"/>`,
  bring: `<path d="M8 2.2v7.6M4.9 6.9 8 9.9l3.1-3M2.6 10.4v1.4a1.8 1.8 0 0 0 1.8 1.8h7.2a1.8 1.8 0 0 0 1.8-1.8v-1.4"/>`,
  back: `<path d="M10 2.8 4.8 8l5.2 5.2"/>`, go: `<path d="m6 3.2 4.8 4.8L6 12.8"/>`, up: `<path d="m3 10 5-5 5 5"/>`, down: `<path d="m3 6 5 5 5-5"/>`, pick: `<path d="m5 6.2 3-3 3 3M5 9.8l3 3 3-3"/>`,
  sidebar: `<rect x="1.8" y="2.8" width="12.4" height="10.4" rx="2.4"/><path d="M6.2 2.8v10.4"/>`, check: `<path d="m3.2 8.4 3 3L12.8 5"/>`, close: `<path d="m4 4 8 8M12 4l-8 8"/>`,
  question: `<circle cx="8" cy="8" r="6.2"/><path d="M6.2 6.4a1.85 1.85 0 1 1 2.7 1.7c-.6.3-.9.7-.9 1.3M8 11.4h.01"/>`, review: `<path d="M1.6 8S3.9 3.9 8 3.9 14.4 8 14.4 8 12.1 12.1 8 12.1 1.6 8 1.6 8z"/><circle cx="8" cy="8" r="1.9"/>`,
  failed: `<path d="M8 2.4 14.3 13.2H1.7z"/><path d="M8 6.4v3M8 11.2h.01"/>`, working: `<path d="M8 1.8A6.2 6.2 0 1 1 1.8 8"/><circle class="solid" cx="8" cy="8" r="1.7"/>`, queued: `<circle cx="8" cy="8" r="6.2"/><path d="M8 4.6V8l2.3 1.5"/>`,
  suggested: `<path d="M6 10.6a4.4 4.4 0 1 1 4 0v1.2H6zM6.7 13.9h2.6"/>`, done: `<circle cx="8" cy="8" r="6.2"/><path d="m5.3 8.2 1.9 1.9 3.6-4"/>`, dropped: `<circle cx="8" cy="8" r="6.2"/><path d="m5.9 5.9 4.2 4.2M10.1 5.9l-4.2 4.2"/>`, none: `<circle cx="8" cy="8" r="6.2"/>`,
  write: `<path d="m3 13 .7-2.9 7-7a1.45 1.45 0 0 1 2.1 0l.1.1a1.45 1.45 0 0 1 0 2.1l-7 7L3 13zM9.5 4.4l2.1 2.1"/>`, read: `<path d="M8 4.3C6.6 3.3 4.6 3 2.3 3.1v9c2.3-.1 4.3.2 5.7 1.2 1.4-1 3.4-1.3 5.7-1.2v-9C11.4 3 9.4 3.3 8 4.3zM8 4.3v9"/>`,
  look: `<rect x="2.2" y="3" width="11.6" height="10" rx="2"/><path d="m3.2 11.6 3-3.2 2.3 2.2 1.7-1.6 2.6 2.4"/><path d="M10.6 6h.01"/>`, test: `<path d="m2.4 4.8 1.2 1.2 2-2.4M2.4 11l1.2 1.2 2-2.4M8.4 5h5.2M8.4 11.2h5.2"/>`,
  lock: `<rect x="3.6" y="7" width="8.8" height="6.4" rx="1.6"/><path d="M5.6 7V5.2a2.4 2.4 0 0 1 4.8 0V7"/>`, tree: `<circle cx="4.6" cy="3.6" r="1.6"/><circle cx="4.6" cy="12.4" r="1.6"/><circle cx="11.4" cy="5.4" r="1.6"/><path d="M4.6 5.2v5.6M11.4 7c0 2.7-6.8 1.6-6.8 3.8"/>`, note: `<rect x="2.8" y="2.2" width="10.4" height="11.6" rx="2"/><path d="M5.4 5.6h5.2M5.4 8.2h5.2M5.4 10.8h2.8"/>`,
};
export const icon = (k, more = "") => `<svg class="icon ${more}" viewBox="0 0 16 16" aria-hidden="true">${PATHS[k]}</svg>`;

// ---- What an issue is, in a word and a shape. A colour never says it alone.
const ofSuggested = (i) => (halted(i) ? "Stopped" : isKept(i) ? "Kept for later" : i.unsure !== null ? "Not certain" : STATE_WORDS.suggested);
export const wordOf = (i) => (isOutside(i) ? (i.stuck ? "Does not fit" : "Ready") : i.state === "suggested" ? ofSuggested(i) : i.state !== "needs" ? STATE_WORDS[i.state] : i.partWay !== null ? "Stopped" : NEED_WORDS[i.need.kind]);
/** The shape and the colour of it. Finished work that does not fit the folder has those of its card, and not the tick. */
export const signOf = (i) => (isOutside(i) && i.stuck ? "failed" : kindOf(i));
export const state = (i, word = wordOf(i)) => `<span class="state k-${signOf(i)}">${icon(signOf(i))}${word}</span>`;
/** What could begin in a project, in numbers: what was suggested to the person, and what they keep for later. "" for none. */
export function notBegun(s, p) {
  const all = suggested(s, p.id), kept = all.filter(isKept).length, ideas = all.length - kept;
  return [ideas && many(ideas, "suggestion"), kept && `${kept} kept for later`].filter(Boolean).join(", ");
}
/** Work that stands part-way because the person stopped it, also while SIA is still stopping it. SIA keeps what was changed so far. */
export const halted = (i) => i.state === "suggested" && i.held !== null && (i.partWay !== null || (i.move?.name === "hold" && i.move.was?.state === "working"));
/** The first paragraph of a longer text as one line, without the marks of Markdown. */
export const plain = (text) => String(text ?? "").split(/\n\s*\n/).map((x) => x.replace(/^(?:\s|#+\s|[-*]\s|[>│])+/, "").replace(/\n│ ?/g, " ").replace(new RegExp(BOLD, "g"), "$1").replace(/\s+/g, " ").trim()).find(Boolean) ?? "";
/** What a waiting issue says, in one line. SIA does not record it for every one. */
export const asks = (i) => plain((i.need.kind === "review" && i.result?.says) || i.need.text) || i.title;
/** Before work begins, a question is about the issue itself, and so is a request for a yes at any time. Then its title says more than the question. */
export const isAsked = (i) => i.need?.kind === "question" && (!i.begun || i.need.starts || Boolean(i.need.item?.takes.includes("accept"))) && asks(i) !== i.title;
/** Why this is to be done: the reason that SIA wrote, or else how SIA came to it. "" for what the person asked for. A question about work that goes on has a reason of its own. */
export const reasonOf = (i) => i.need?.why ?? (i.need && !i.need.starts ? null : i.from.says ?? i.from.why) ?? "";
/** SIA does not always say why. Then the page says that, and makes nothing up. */
export const NO_REASON = "SIA gave no reason.";

// ---- The goal, in its words. SIA's own is kept in a repository of its own.
export const goalWords = (p) => (p.goal.text ? esc(p.goal.text) : p.goal.repo ? `Its goal is kept in <code>${esc(p.goal.repo)}</code>` : p.id === SIA_ITSELF ? "SIA’s work on itself" : p.goal.text === "" ? "No goal yet" : "Its goal is not known here");

// ---- Work on its way.
/** Minutes in words: "10 s", "13 min", "1 h 40 min", "3 d". They never break over two lines. */
export const span = (min) => (min * 60 < 1 ? "under 1 s" : min * 60 < 59.5 ? `${Math.round(min * 60)} s` : min < 59.5 ? `${Math.round(min)} min` : min < 2880 ? `${Math.floor(Math.round(min) / 60)} h${Math.round(min) % 60 ? ` ${Math.round(min) % 60} min` : ""}` : `${Math.floor(min / 1440)} d`).replaceAll(" ", "\u00a0");
/** What is usual for this time at a station. What came back is there for a repair mostly, and that is shorter. */
export const usualFor = (step, round) => (round.after && step.again) || step;
/** Whether it is there for longer than nine in ten were lately. Up to two minutes more than usual are not worth a word. */
export const isLate = (step, round) => { const { usual, long } = usualFor(step, round); return long !== null && round.took > Math.max(long, usual + 2); };
/** What a Line is called inside a sentence. Some have the word in their name already. */
export const lineName = (l) => (/\bline\b/i.test(l.name) ? l.name : `the Line ${l.name}`);
/** The station that reads the change, by its name when it is the only one of that kind. */
export const reviewOf = (s, i) => { const xs = stepsOf(s, i).filter((x) => x.judges); return xs.length === 1 ? xs[0].name : "the review"; };
export const lineOf = (s, i) => s.lines.find((l) => l.id === i.line) ?? { id: null, name: "", usual: null, steps: [] };
/** The station that it is at. SIA's data does not name the stations of every Line. */
export const stepNow = (s, i) => (i.step === null ? null : stepsOf(s, i)[Math.min(i.step, stepsOf(s, i).length - 1)]) ?? { name: "", does: null };
/** When all that is in work goes on, where all of it stands still: the plan is used up, or SIA does not run. Else "". */
export const goesOn = ({ settings: { stopped, running, loggedOut } }) => (running === false ? "when SIA runs" : stopped ? `at ${stopped.until}` : loggedOut ? "once the login works" : "");
/** Whether the time on the page goes on: SIA works, and the page has news of that from its server and not from a while ago. Only then the marks of work (`goes`) blink. */
export const isLive = (s) => !goesOn(s) && !s.trouble.some((t) => t.what === "server" || (t.what === "runs" && t.since !== null));
/** Words that tell what waits for the person, in the colour that this has everywhere. */
export const waits = (words) => `<b class="waits">${words}</b>`;
export const waitWords = (n, what = "") => `${what ? many(n, what) : n} ${n === 1 ? "waits" : "wait"} for you`;
/** The place of a station on its Line, in seven steps from the first station to the last. It gives the station its colour, whatever its name is and however many there are. */
export const place = (k, n) => `data-way="${1 + Math.round((6 * k) / Math.max(1, n - 1))}"`;
export const track = (s, i) => { const steps = progress(s, i); return !steps.length ? "" : `<span class="track ${goesOn(s) ? "still" : ""}" role="img" aria-label="${i.step === null ? "Station not known" : `Station ${Math.min(i.step + 1, steps.length)} of ${steps.length}`}">${steps.map((x, k) => `<i class="${x.state} ${x.state === "now" && roundNow(s, i) ? "goes" : ""}" ${place(k, steps.length)}></i>`).join("")}</span>`; };
export const nowDoing = (s, i) => (goesOn(s) ? "Stands still" : doingNow(s, i));
/** Where the station is named already, only what is said of this very issue is worth its place. */
export const reports = (s, i) => { const x = nowDoing(s, i); return x === stepNow(s, i).does ? "" : x; };
/** What goes on at the station that it is at. null: not known, or it stands still there. */
export const newsOf = (s, i) => (i.state !== "working" || reports(s, i) ? null : s.here[i.key] ?? null);
/** A step in words. Where there is `room`, with more of its names, and with the pattern of a search as it was written. */
export const stepSays = (x, { over = false, room = false } = {}) => `${inline(said(x, { over, most: room ? 3 : 1 }))}${room && patternOf(x) ? ` <code>${esc(patternOf(x))}</code>` : ""}`;
/** What goes on there in one line: the step that began first, how many go on beside it, and for how long. The words before the time may be cut, so a dot
 *  stands there and no comma. Without `room` it says no time under a minute. */
export function goingOn(s, { going: [first, ...others], since: still }, room = false) {
  const at = first ? first.at : still, long = room || since(s, at) !== "now" ? age(s, at) : "";
  return `<span class="going"><span>${first ? stepSays(first, { room }) : "Thinking"}</span><span>${others.length ? ` and ${others.length} more` : ""}${long && `${first ? " · " : " for "}${long}`}</span></span>`;
}
/** How long it still takes, where the usual time of each station is known: the rest of this one, and all that come after it. Once it is here for
 *  longer than usual, how long that still goes on is not known, and only those after it are left to count. */
export function timing(s, i) {
  if (goesOn(s)) return `Goes on ${esc(goesOn(s))}`;
  if (i.since === null) return "";
  const [here, ...next] = stepsOf(s, i).slice(i.step), round = roundNow(s, i);
  if (round && [here, ...next].every((x) => x.usual !== null)) {
    if (isLate(here, round)) return `<span class="late">Longer than usual</span>`;
    const left = usualFor(here, round).usual - round.took, later = next.reduce((sum, x) => sum + x.usual, 0);
    if (left > 0) return `About ${span(Math.max(1, left + later))} left`;
    if (later >= 1) return `At least ${span(later)} left`;
  }
  return begun(s, i); // and not "For 8 min", which reads like how long it takes
}
/** When work on it began. "" when that is not known. */
export const begun = (s, i) => (i.since === null ? "" : `Started ${ago(s, i.since)}`);
/** The copy of the project that it is worked on in. null: nobody looked yet, or it has none. */
export const treeOf = (s, i) => project(s, i.project).worktrees?.find((w) => w.issue === i.key) ?? null;

// ---- How far SIA goes alone in a project, by the two things that its records say of that.
const STARTS = { true: ["Starts by itself", "SIA starts work here by itself."], false: ["Asks first", "Nothing starts here without your yes."] };
const MERGES = { sia: "SIA puts it in when it has passed every station.", copy: "When it has passed every station it is in SIA’s own copy, and you bring it into your folder.", ask: "SIA shows it to you before it goes in." };
export const levelName = (p) => STARTS[p.autopilot]?.[0] ?? "";
export const mergesSay = (p) => MERGES[p.merges] ?? "";
export const levelSays = (p) => [STARTS[p.autopilot]?.[1], { sia: "It puts a change in when that has passed every station.", copy: "SIA puts a change into its own copy when that has passed every station, and you bring it into your folder.", ask: "You see each change before it goes in." }[p.merges]].filter(Boolean).join(" ") || "How far SIA goes alone here is not known.";
/** What becomes of a wish for this project, to somebody who never asked for anything: where SIA works on it, and what is left to them. */
export function wishSays(p) {
  if (p.closed) return `SIA takes no issues for ${esc(p.name)} now. What you ask for waits until it does.`;
  const rest = [p.autopilot && "SIA also starts work here by itself", { copy: "your folder stays as it is until you bring a change in with one click", ask: "you see each change before it goes in" }[p.merges]].filter(Boolean).join(", and ");
  return `SIA makes the change in its own copy of ${esc(p.name)}${p.merges === "sia" ? ", checks it there, and puts it in by itself" : " and checks it there"}.${rest && ` ${rest.charAt(0).toUpperCase()}${rest.slice(1)}.`}`;
}

// ---- SIA signs what it decided alone. The name says why, and offers the way back.
export const keyOf = (d) => `${d.key ?? d.project ?? ""}-${d.at}-${d.text.length}`;
/** What SIA did, in one word. Its records say it at the beginning of the text. */
export const verbOf = (d) => d.text.match(/^(Approved|Declined|Closed|Answered)\b/)?.[1] ?? "Decided";
export const signed = (s, i) => { const d = decisionOn(s, i), verb = d && verbOf(d); return d ? `<button type="button" class="sig" data-do="why" data-anchor="why${esc(i.key)}" data-d="${esc(keyOf(d))}" aria-haspopup="dialog" aria-label="${verb} by SIA alone. Why?" data-tip="${verb} by SIA alone">SIA</button>` : ""; };
/** What SIA did, with the issue as a link. The issue can be out of sight, and then the words that were written down stand alone. */
export function toldOf(s, d) {
  const i = decidedOn(s, d), name = i && `${i.label}, ${i.title}`, at = i ? d.text.indexOf(name) : -1;
  return at < 0 ? inline(d.text) : `${inline(d.text.slice(0, at))}<a href="${link(i)}">${inline(i.title)}</a>${inline(d.text.slice(at + name.length))}`;
}
export const backButton = (s, d, kind = "") => { const [act, label] = wayBack(s, d) ?? [], i = decidedOn(s, d); return act ? button(label, "back", { kind, data: `data-d="${esc(keyOf(d))}" ${i ? `data-saw="${esc(sawOf(i))}"` : ""}`, name: `${label.replace("…", "")}: ${i?.title ?? d.text}` }) : ""; };
export function signedItem(s, ui, d, { name = true } = {}) {
  const key = esc(keyOf(d)), p = project(s, d.project), where = [p && name && esc(p.name), ago(s, d.at)].filter(Boolean).join(", ");
  return `<li class="signed ${d.taken ? "taken" : ""}" data-key="${key}" data-glide="${key}"><p class="what">${toldOf(s, d)}</p>${d.why ? fold(ui, `why${keyOf(d)}`, d.why, "why", 170) : `<p class="why">${NO_REASON}</p>`}
    <div class="foot"><span class="name" aria-label="SIA">SIA</span><small>${where}</small>${d.taken ? `<small class="gone">You took it back</small>` : backButton(s, d, "small")}</div></li>`;
}

// ---- Controls.
const MAC = /Mac|iPhone|iPad/.test(globalThis.navigator?.platform);
/** How a person comes to SIA among their apps. No icon of it is in the Dock unless they put it there. */
export const FIND_APP = MAC ? "press ⌘ and Space, type SIA, and press Enter" : "open the list of your apps and type SIA";
/** A key as this computer writes it. */
export const keyText = (k) => (MAC ? k : k.replace("⇧⌘", "Ctrl+Shift+").replace("⌃⌘", "Ctrl+Alt+").replace("⌘", "Ctrl+").replace("⌥", "Alt+").replace("⇧", "Shift+").replace("↩", "Enter")).replace(/^[a-z]$/, (x) => x.toUpperCase());
/** What a button tells when the pointer rests on it. Keys stand there and in menus, not on the button. */
export const hint = (tip, key) => `${tip ? `data-tip="${esc(tip)}"` : ""} ${key ? `data-keyhint="${esc(keyText(key))}"` : ""}`;
export const button = (label, act, { kind = "", tip = "", key = "", data = "", name = "" } = {}) => `<button type="button" class="btn ${kind}" data-do="${act}" ${name ? `aria-label="${esc(name)}"` : ""} ${hint(tip, key)} ${data}>${label}</button>`;
export const tool = (shape, act, name, { key = "", data = "", kind = "" } = {}) => `<button type="button" class="btn tool ${kind}" data-do="${act}" aria-label="${esc(name)}" ${hint(name, key)} ${data}>${icon(shape)}</button>`;
/** A place outside of SIA. */
const outside = (i, m, kind, row) => `<a class="btn ${kind}" href="${esc(m.url)}" target="_blank" rel="noopener noreferrer" ${row ? `aria-label="${esc(`${m.label}: ${i.title}`)}"` : ""} ${hint(m.tip, m.key)}>${m.label}</a>`;
/** The button of a move. In a row it also says which issue it is about, for who cannot see the row. */
export const moveButton = (i, m, { kind = "", row = false } = {}) => m.url ? outside(i, m, kind, row) : button(inline(m.label), m.act, { kind, tip: m.tip, key: m.key, name: row ? `${m.label}: ${i.title}` : "", data: `${on(i)} data-key="${esc(`${m.act} ${m.text ?? ""} ${sawOf(i)}`)}" data-text="${esc(m.text ?? "")}" data-anchor="${m.act}${esc(i.key)}"` });
export const more = (i, name = "More") => tool("more", "menu", name, { kind: "plain", data: `${on(i)} data-anchor="more${esc(i.key)}" aria-haspopup="menu"` });

/** What SIA said, as a whole sentence. */
export const sentence = (text) => text.replace(/(?<![.!?…])$/, ".");
/** A command to type in a terminal, all of it in sight, with Copy. */
export const typed = (command) => `<div class="typed" data-key="c${esc(command)}"><code>${esc(command)}</code>${button("Copy", "copy", { data: `data-copy="${esc(command)}"`, name: `Copy the command: ${command}` })}</div>`;
/** What SIA notes beside a result or a plan, each as a whole sentence. A command in it has a line of its own that begins with four spaces, and is read and
 *  copied as one. One of SIA's own stands as this home types it. */
export const noted = (s, notes, look = "") => notes.flatMap((text) => (/[.!?:]$|\n/.test(text) ? text : `${text}.`).split(/\n {4}(.+)/).map((x, k) => (
  k % 2 ? typed(x.startsWith("sia ") ? sia(s, x.slice(4)) : x) : x.trim() && `<p${look}>${inline(x.trim())}</p>`))).join("");
/** What only a terminal does: what comes of the command, and the command. */
export const byHand = (s, { cmd, note }) => `<p class="note">${note}</p>${typed(sia(s, cmd))}`;

/** The buttons of a card or a list, where there are any. */
export const actsOf = (inside) => (inside ? `<div class="acts">${inside}</div>` : "");
/** Connects another project. "" on a page that only shows. */
export const connectNew = (s, kind = "") => (s.home && !s.home.viewOnly ? button("Connect a Project…", "connect", { kind }) : "");
/** SIA takes no issues for a project: since when, why, and what the person does about it. The command is their word that everyone may read there, so it is
 *  only shown. "" when SIA takes them, or does not say. `short` is for Today: the project's page says what to do. */
export function closedCard(s, p, { short = false } = {}) {
  if (!p.closed) return "";
  const { since: at, repo, why, settledBy } = p.closed, here = p.place && !p.place.where; // then no issue of it is on GitHub
  if (p.connected === false) return `<section class="verdict closed" data-key="closed${esc(p.id)}">${icon("lock")}<div><h2>${esc(p.name)} is not connected any more</h2><p>SIA starts nothing for it. What was asked for and what was done stays here. Connect it again, and SIA goes on from there.</p>${actsOf(connectNew(s))}</div></section>`;
  return `<section class="verdict closed ${settledBy ? "care" : ""}" data-key="closed${esc(p.id)}">${icon("lock")}<div><h2>SIA takes no issues for ${esc(p.name)}</h2><p>Since ${when(s, at)}. ${inline(sentence(why))}${short ? ` <a href="#/p/${esc(p.id)}">See what to do</a>` : ""}</p>
    ${short ? "" : settledBy ? `<p>Type this in a terminal to say that everyone may read what SIA writes in ${esc(repo)}: its changes with their reasons${here ? "" : ", the issues it writes, its questions and your answers. Each pull request also names the repository where your issues are"}.</p>${typed(sia(s, settledBy))}
    <p>Or make the repository private in <a href="https://github.com/${esc(repo)}/settings" target="_blank" rel="noopener noreferrer">its settings on GitHub</a>. SIA sees that by itself. Either way, the page shows it within a few minutes.</p>` : "<p>SIA tries again by itself. There is nothing for you to do.</p>"}</div></section>`;
}
/** What SIA said of a try, as [its sentence, the lines that the tests printed]. These stand as they were printed, and wrap. */
export function found(says) {
  const at = says.indexOf("\n");
  return at < 0 ? [inline(says), ""] : [inline(says.slice(0, at)), `<pre class="printed">${esc(says.slice(at + 1))}</pre>`];
}
/** How a repair comes to SIA, for the project that this names. `saves`: SIA saves what is in that folder by itself. */
export const repairSays = (target, saves) => `SIA tests its own copy of the project, made from ${isRepo(target ?? "") ? "what is on GitHub. When you have repaired something, commit it and push it, and then" : saves ? "what is in your folder. When you have repaired something," : "your last commit. When you have repaired something, commit it, and then"} try again.`;
/** What follows for a project that has no tests yet. */
export const UNTESTED = "Only Review looks at each change before it goes in.";
/** Whether SIA tried the tests of a project and did not see them pass, which waits for the person. That nobody has tried them yet is news for its own page. */
export const triedInVain = ({ tests }) => tests?.passed === false || (tests?.passed === null && tests.says !== "");
/** Whether something is left to do about the tests of a project before SIA merges anything for it. */
export const lacksTests = (p) => Boolean(p.tests && !p.tests.trying && !p.tests.passed);
/**
 * The tests of a project. While SIA has not seen them pass it merges nothing for it: what it found when it tried them, when, and what the person does about
 * it. Once they passed, one line says when. "" when nobody tried them and SIA does not say so. A project without tests has a card of its own (`untested`). `short`: on a page about more than this project, which leads to the rest. `kind` is that of the first button.
 */
export function testsCard(s, p, { short = false, kind = "" } = {}) {
  if (p.check === NO_TESTS && !short) return untested(s, p);
  if (!p.tests) return "";
  const { trying, passed, says, notes, at } = p.tests, name = esc(p.name), failed = passed === false, untried = passed === null && !says, [said, lines] = found(says);
  const act = (label, does, look = "") => button(label, does, { kind: look, data: `data-name="${esc(p.id)}"`, name: short ? `${label.replace("…", "")}: ${p.name}` : "" });
  const card = (sign, state, inside) => `<section class="verdict closed ${state}" data-key="tests${esc(p.id)}">${icon(sign)}<div><h2>The Tests of ${short ? name : "This Project"}</h2>${inside}</div></section>`;
  if (trying) return card("working", "", `<p role="status">SIA tries them now, in its own copy of the project. This uses none of your plan, and it can take some minutes.</p>`);
  if (passed) return `<section class="verdict ok" data-key="tests${esc(p.id)}">${icon("done")}<div><h2>The tests of this project pass</h2><p>SIA tried them ${ago(s, at)}.</p></div></section>`;
  const tells = untried ? "Nobody has tried them yet. SIA merges nothing until they pass." : failed ? `They did not pass when SIA tried them ${ago(s, at)}. It merges nothing until they do.` : `SIA tried them ${ago(s, at)}, and it is not known yet whether they pass. It merges nothing until they do.`;
  const rest = short ? `<p><a href="#/p/${esc(p.id)}">See what SIA found</a></p>` : `${said ? `<p>${said}</p>` : ""}${lines}${noted(s, notes)}${untried ? "" : `<p>${repairSays(p.target, p.saves)}</p>`}`;
  return card(failed ? "failed" : "question", failed ? "care bad" : "care", `<p>${tells}</p>${rest}${may(p, "connect") ? `<div class="acts">${act(untried ? "Try Them" : "Try Again", "connectTry", kind)}${short || !p.target ? "" : act("Change the Command…", "connectChange", "plain")}</div>` : ""}`);
}
/** A project without tests: SIA writes the first ones when it is asked to, and somebody who has some gives it their command. */
function untested(s, p) {
  const i = testsAsked(s, p), data = `data-name="${esc(p.id)}"`, asks = !i && may(p, "ask"), gives = may(p, "connect") && p.target;
  const acts = `${asks ? button("Ask SIA for Tests…", "askTests", { data }) : ""}${gives ? button("Give It a Command…", "connectChange", { kind: asks ? "plain" : "", data }) : ""}`;
  const asked = i ? `<p>You asked SIA for the first ones: <a href="${link(i)}">${inline(i.title)}</a>, ${whereNow(i)}.${i.state === "done" ? ` ${i.inFolder ? "They are in your folder now. Give" : "Once they are in your project, give"} SIA their command, and it runs them on each change.` : ""}</p>` : "";
  return `<section class="verdict closed" data-key="tests${esc(p.id)}">${icon("none")}<div><h2>${i?.inFolder ? "SIA does not run this project’s tests yet" : "This project has no tests yet"}</h2><p>${UNTESTED}</p>${asked}${acts && `<div class="acts">${acts}</div>`}</div></section>`;
}
/** Whether something is finished that waits for the person before it is in their folder: to be brought in, or to be settled because it does not fit there. */
export const waitsOutside = ({ bring }) => Boolean(bring?.changes?.length || bring?.stuck.length);
/** The same in a few words, with how much it is. "" when nothing is. */
export function toBring({ bring }) {
  const n = bring?.changes?.length ?? 0, stuck = bring?.stuck.length ?? 0;
  return [n && `${many(n, "finished change")} to bring in`, stuck && `${n ? `${stuck} more` : many(stuck, "finished change")} that ${stuck === 1 ? "does" : "do"} not fit`].filter(Boolean).join(", ");
}
/** The last click on the finished work of a project, for as long as what SIA said to it is about what stands there now. */
export const lastClick = (ui, p) => (ui.brought?.name === p.id && (ui.brought.going || ui.brought.saw === JSON.stringify(p.bring)) ? ui.brought : {});
/** What that click did, where a card says it: "left" out is a change, and that can be undone there, or all that fits "came" in. "" else. */
export const didOf = ({ act, all, undoes }) => ((act === "leaveOut" && all) || undoes ? "left" : act === "bring" && all ? "came" : "");
/** Opens the person's own folder of a project on their computer, and above the button stands why it did not. A page can have the button in two places: `at` is which one was clicked. ["", ""] where the page cannot do it. */
export function openIt(ui, p, at) {
  if (!may(p, "open")) return ["", ""];
  const last = ui.opened?.name === p.id && ui.opened.at === at ? ui.opened : {};
  return [last.error ? `<div class="wrong" role="alert" data-key="openNot">${icon("failed")}<div><p>${inline(last.error)}</p></div></div>` : "", button("Open the Folder", "openFolder", { data: `data-name="${esc(p.id)}" data-at="${at}" ${last.going ? `aria-disabled="true"` : ""}` })]; // a button that is disabled loses the focus
}
/** Said the first time that something came into the person's folder of a project: who asked for it may think that others see it now. */
export const HERE_ONLY = "What came in is on this computer only. SIA publishes nothing. When others should see it, publish it the way you always do.";
/** Said once work came in that nobody tested together with what else is in the folder. */
export const TRIES_NOW = "SIA tries the tests now with all of this together, and says on Today when they do not pass.";
/** The same where that click was, and then what came of the try. SIA keeps nothing of one that broke off, so what it says of the tests is from before the click. */
function triedTogether(last, p, i) {
  const { trying, passed, at } = p.tests ?? {}, known = at === last.testedAt ? null : passed, more = i ? ` <a href="#/p/${esc(p.id)}">See what SIA found</a>` : "";
  return !last.tries ? "" : `<p>${trying ? TRIES_NOW : known ? "The tests pass with all of this together."
    : known === false ? `The tests do not pass with all of this together. What SIA finished did pass them in its own copy.${more}` : `SIA could not find out whether the tests pass with all of this together.${more}`}</p>`;
}
/** What SIA said in words of its own, where it names an issue by its number and the page by its title. */
export const saidOf = (s, says) => noted(s, [says]).replace(/(?<![&\w/-])[a-z0-9-]*#\d+/g, (key) => { const i = find(s, key); return i ? `“<a href="${link(i)}">${inline(i.title)}</a>”` : key; });
/** One of the buttons about the finished work of a project. While SIA is at one of them, none of them can be clicked, and that one says so. */
const does = (p, last, label, going, act, run = "", look = {}) =>
  button(last.going && last.run === run ? going : label, act, { ...look, data: `data-name="${esc(p.id)}" ${run && `data-run="${esc(run)}"`} ${last.going ? "disabled" : ""}` });
/** Has SIA offer a change again that the person left out, or took out of their folder. */
export const offerAgain = (s, ui, p, i) => (may(p, "connect") ? actsOf(does(p, lastClick(ui, p), "Bring It In…", "Looking…", "offer", i.changedBy)) : typed(sia(s, `project offer ${p.id} ${i.n}`)));
/**
 * What is finished and only in SIA's copy of a project: a card with the one button that brings all of it into the person's folder, and another one with what does not
 * fit there any more. Each can be left out, and that can be undone right there. What SIA said to the last click stands where the button was, or in a card of its
 * own. `i`: on the page of this issue, which has only the card that it is in. "" when there is nothing to say.
 */
export function bringCard(s, ui, p, i = null) {
  const { changes, along = [], stuck = [], command, branch } = p.bring ?? {}, last = lastClick(ui, p), clicks = may(p, "connect"), mine = (list) => (list ?? []).filter((c) => !i || c.key === i.key);
  const same = i && mine(along).length > 0, fit = same ? changes : mine(changes), apart = mine(stuck), titled = (c) => `<a href="${link(c)}">${inline(c.title)}</a>`, folder = `<code>${esc(p.target)}</code>`;
  const card = (key, sign, title, inside) => `<section class="verdict closed ${key === "came" ? "ok" : ""}" data-key="${key}${esc(p.id)}">${icon(sign)}<div><h2>${title}</h2>${inside}</div></section>`;
  const no = last.going || last.all || !(last.says || last.error) ? "" : `<div class="wrong" role="alert" data-key="said">${icon("failed")}<div>${last.says ? saidOf(s, last.says) : `<p>${inline(last.error)}</p>`}</div></div>`;
  const at = !no ? "" : apart.some((c) => c.run === last.run) ? last.run : fit?.length ? "fits" : apart.length ? "stands" : "alone";

  function fits() {
    const n = changes.length, one = n === 1, them = one ? "it" : "them", others = changes.filter((c) => !i || c.key !== i.key), named = others.filter((c) => c.key), older = others.length - named.length;
    const list = [...named.map((c) => `<li data-key="${esc(c.key)}">${titled(c)}</li>`), older ? `<li data-key="more">${many(older, "older one")}</li>` : ""].filter(Boolean);
    const where = branch ? `your branch <code>${esc(branch)}</code>` : folder, adds = `${clicks ? "One click" : "This command"} adds`, more = `${others.length} more that ${others.length === 1 ? "is" : "are"} finished`;
    const says = same ? `Another finished change does the same, so this one is in your folder once that one is. ${adds} ${one ? "that one" : n === 2 ? "both" : `all ${n}`} to ${where}:`
      : `${i ? "SIA made this change" : `SIA made ${them}`} in its own copy of ${esc(p.name)}. ${adds} ${i ? "it" : them} to ${where}${p.saves ? "" : `, ${i || one ? "as a commit" : "as commits"} on top of yours`}${i && !one ? `, and with it ${more}:` : p.saves ? ". What you changed there stays." : "."}`; // who lets SIA save the folder needs no word of git
    return card("bring", "bring", i ? "Not in your folder yet" : `${many(n, "finished change")} ${one ? "is" : "are"} not in your folder yet`, `<p>${says}</p>${list.length ? `<ul class="dots">${cut(ui, `bring${p.id}`, list, 5)}</ul>` : ""}${branch ? `<p>${folder} is not on that branch now. You see ${them} there once you switch to it.</p>` : ""}${at === "fits" ? no : ""}
      ${clicks ? actsOf(`${does(p, last, one ? "Bring It In" : n === 2 ? "Bring In Both" : `Bring In All ${n}`, `Bringing ${one ? "It" : "Them"} In…`, "bring", "", { kind: "solid" })}${i && !same ? does(p, last, "Leave It Out", "Leaving It Out…", "leaveOut", i.changedBy, { tip: "SIA does not offer it any more" }) : ""}`) : typed(sia(s, command.slice(4)))}`);
  }
  function stands() {
    const one = apart.length === 1, them = one ? "it" : "them", name = (c) => (c.key ? titled(c) : "an older change"), where = (c) => and(c.files.map((f) => `<code>${esc(f)}</code>`)), [is, it] = i && apart[0].files.length > 1 ? ["are", "they were when SIA changed them"] : ["is", "it was when SIA changed it"];
    const named = (c, words) => (i ? {} : { name: `${words}: ${c.title ?? "an older change"}` }), next = (c) => { const x = find(s, c.key); return x && askedAgain(s, x); }, open = (c) => !next(c) || next(c).leftOut; // whether it is still to be asked for again
    const again = (c) => (c.key && open(c) && may(p, "ask") ? button("Ask for It Again…", "askAgain", { ...named(c, "Ask again for"), data: `data-id="${esc(c.key)}"` }) : "");
    const anew = (c) => { const x = next(c); return x ? `<p>You asked for it again: ${titled(x)}, ${x.leftOut ? "which is not in your folder either" : whereNow(x)}.</p>` : ""; };
    const on = ({ buildsOn: xs }) => `${and(xs.map(name))}, which ${xs.length === 1 ? "is" : "are"} not in your folder`, made = apart.every((c) => c.buildsOn.length);
    const out = (c) => (clicks ? actsOf(`${again(c)}${does(p, last, "Leave It Out", "Leaving It Out…", "leaveOut", c.run, named(c, "Leave out"))}`) : `${again(c) && actsOf(again(c))}${typed(sia(s, c.command.slice(4)))}`);
    const why = made ? `${one ? "It builds" : "They build"} on ${i ? on(apart[0]) : "work that is not in your folder"}. Bring that in too, and ${one ? "it fits" : "they fit"}.`
      : `${i ? `Your ${where(apart[0])} ${is} not as ${it}` : "Your files are not as they were when SIA changed them"}, and SIA goes on from yours.`;
    const then = apart.some(open) ? `${made ? "Or ask" : "Ask"} for ${them} again, or take over by hand what you still want of ${them}. Then leave ${them} out.` : `Leave ${them} out once you have what you want of ${them}.`;
    const says = `<p>${why} ${then} You can still read ${them} here.</p>${at === "stands" ? no : ""}`;
    if (i) return card("stuck", "failed", "It does not fit your folder any more", `${says}${anew(apart[0])}${at === apart[0].run ? no : ""}${out(apart[0])}`);
    const list = apart.map((c) => `<li data-key="${esc(c.run)}"><div>${c.key ? titled(c) : "An older change"}<small>${c.buildsOn.length ? `Builds on ${on(c)}` : `In ${where(c)}`}</small>${anew(c)}${at === c.run ? no : ""}</div>${out(c)}</li>`);
    return card("stuck", "failed", `${many(apart.length, "finished change")} ${one ? "does" : "do"} not fit your folder any more`, `${says}<ul class="each">${cut(ui, `stuck${p.id}`, list, 5)}</ul>`);
  }
  const did = didOf(last), title = did === "left" ? "Left out" : !last.brought ? "Nothing to bring in" : branch ? `In your branch ${esc(branch)}` : "In your folder";
  const [openNot, open] = last.brought && !branch ? openIt(ui, p, "came") : ["", ""]; // on another branch the folder does not show it
  const undo = did === "left" ? actsOf(does(p, last, "Undo", "Undoing…", "offer", last.run, { name: "Undo leaving it out" })) : open && openNot + actsOf(open);
  return [did && card("came", "done", title, `<div role="status">${saidOf(s, last.says)}${last.brought && last.first ? `<p>${HERE_ONLY}</p>` : ""}${triedTogether(last, p, i)}</div>${undo}`), at === "alone" && !awaitsFolder(p) && card("alone", "bring", last.says ? "Nothing changed" : "SIA did not finish", no), fit?.length && fits(), apart.length && stands()].filter(Boolean).join("");
}
const NOW = { working: "is in work", queued: "is up next", needs: "waits for you", done: "is done" };
/** Where an issue that is not dropped stands now, as the end of a sentence that names it. */
export const whereNow = (i) => (i.state !== "suggested" ? `which ${NOW[i.state]}` : i.unsure !== null && !isKept(i) ? "and it is not known where that one stands" : `which is ${ofSuggested(i).toLowerCase()}`);
/** Chooses the folder of a project that SIA works on. "" with a SIA that cannot connect one. */
export const chooseFolder = (p) => (may(p, "connect") ? button("Choose Its Folder…", "connectFolder", { data: `data-name="${esc(p.id)}"` }) : "");
/** Opens the sheet that takes a project off SIA. */
export const takeItOff = (p) => button("Take It Off SIA…", "takeOffAsk", { data: `data-name="${esc(p.id)}"` });
/** Whether finished work waits for a folder that SIA knows nothing of now: it is gone, SIA knows none, or cannot read it. */
export const awaitsFolder = (p) => Boolean(p.bring && !p.bring.changes);
/** Whether the open page has the card about the folder of this project: its own page, and with finished work that waits for that folder also Today and the page of each such issue. */
export function hasFolderCard(s, ui, p) {
  const { view, a } = ui.route, i = view === "i" && find(s, a);
  return view === "p" ? a === p.id : awaitsFolder(p) && (view === "" || Boolean(i && i.project === p.id && i.changedBy));
}
/** Where the person's folder of a project is gone, or SIA knows none or cannot read it: which of these, what nobody can tell then, and the way on. "" else. */
export function folderCard(p) {
  const unknown = awaitsFolder(p), moved = `SIA knows it as <code>${esc(p.target)}</code>. When you moved or renamed it, choose where it is now.`, deleted = p.folderGone && may(p, "connect");
  if (!unknown && !p.folderGone) return "";
  const [title, more] = p.folderGone ? [`Your folder of ${esc(p.name)} is no longer there`, `${moved}${deleted ? " When you deleted it, take the project off SIA." : ""}`] : isFolder(p.target ?? "") ? ["SIA cannot read your folder", moved] : [`SIA does not know your folder of ${esc(p.name)}`, "Choose it, and SIA can tell."];
  return `<section class="verdict closed care" data-key="folder${esc(p.id)}">${icon("question")}<div><h2>${title}</h2><p role="status">${unknown ? "So nobody can tell which finished work is there. " : ""}${more}</p>${actsOf(`${chooseFolder(p)}${deleted ? takeItOff(p) : ""}`)}</div></section>`;
}
/** The same in a few words, where the project is named already. They lead to the rest. */
export const closedNote = (p, words = "SIA takes no issues for it now.") => `${words} <a href="#/p/${esc(p.id)}">See why</a>`;

// ---- Rows. An issue looks the same in every list: its shape, its title, what matters in its state, and what can be done.
/** What became of the person's last move on it, when SIA did not get it, or nobody knows. */
export const moveSays = (i) => ({ failed: `This did not reach SIA: ${i.move?.why}`, unsure: i.move?.why }[i.move?.phase] ?? "");
export const attrs = (i) => { const id = esc(i.key); return `data-row data-issue="${id}" data-saw="${esc(sawOf(i))}" data-key="${id}" data-glide="${id}"`; };
/** What SIA would answer, in a sentence. The reason follows it, in SIA's own words. */
export const wouldSay = ({ answer }) => `SIA would say ${answer}.`;
export const ownLook = (why) => `<b>Needs your own look.</b> ${inline(why)}`;
/** What that yes or no is an answer to: the question, and what it is about where the question does not say that. */
export const answersTo = (i) => { const q = i.need?.kind === "failed" ? (i.partWay !== null ? "Go on with it?" : "Try it again?") : asks(i); return q === i.title ? q : `${q} ${i.title}`; };
const main = (i, under = "") => `<a class="main" href="${link(i)}"><span class="t">${inline(i.title)}</span>${under ? `<small class="under">${under}</small>` : ""}</a>`;
/** `under` is what stands below its title, and what became of a move on it comes before that. */
export const workRow = (s, i, { sym = true, under = "" } = {}) => `<li class="row work ${sym ? "" : "nosym"}" ${attrs(i)}>${sym ? state(i) : ""}<span class="cell">${main(i, [inline(moveSays(i)), under].filter(Boolean).join("<br>"))}${signed(s, i)}</span>
  <span class="where"><span class="way">${track(s, i)}<small>${esc(stepNow(s, i).name || (stepsOf(s, i).length ? "Not known" : ""))}</small></span><span class="says"><small>${newsOf(s, i) ? goingOn(s, newsOf(s, i)) : inline(reports(s, i))}</small></span></span><small class="time">${timing(s, i)}</small></li>`;
/** What a list says of one in line beside its place: why it has not begun, or that it is SIA's one more try. "" else. */
export const inLine = (i) => i.waitsFor || (i.lastTry ? "One more try" : "");
const suggestedAs = (s, i) => (halted(i) ? `You stopped this ${ago(s, i.since)}, and what was changed so far is kept` : i.held !== null ? "You kept this for later" : i.from.who === "you" ? "You asked for this" : i.from.who === "other" ? `Asked for by ${i.from.name ?? "somebody else"}` : plain(i.from.says ?? i.from.why) || NO_REASON);
/** `under` is the state that the heading above the row already says. Then the row says its own only when it is another one. */
export function issueRow(s, i, { under: said = null, name = false } = {}) {
  const k = kindOf(i), m = movesOf(s, i);
  if (k === "working") return workRow(s, i, { sym: said === null });
  const under = moveSays(i) || i.unsure || (i.advice && `${wouldSay(i.advice)} ${i.advice.why}`) || (["question", "failed", "review"].includes(k) ? (asks(i) === i.title ? "" : asks(i)) : { queued: () => i.waitsFor || `${i.lastTry ? `${inLine(i)}, number` : "Number"} ${i.rank} in line`, suggested: () => suggestedAs(s, i), done: () => (i.inFolder === false ? "Not brought in" : "") }[k]?.()) || "";
  const own = i.advice?.alone, look = needsLook(i), part = (x) => inline(x.replace(/\.$/, ""));
  const says = [name && part(project(s, i.project).name), own && ownLook(own.replace(/\.$/, "")), under && part(under)].filter(Boolean).join(". "), word = said === null || said === k || k === "done" ? "" : `<b class="k-${k}">${wordOf(i)}.</b> `;
  const open = (word) => `<a class="btn" href="${link(i)}" aria-label="${word}: ${esc(i.title)}">${word}</a>`;
  const here = (x, kind = "") => (x && !x.url ? moveButton(i, x, { kind, row: true }) : ""); // the row itself opens the issue, and the way out stands there
  const acts = { question: () => open(m.answers.length ? "Answer" : "Look at It"), review: () => open("Look at It"), failed: () => open("Look at It"), suggested: () => (closedFor(s, i) ? open("Why Not Now") : look ? open("Look at It") : here(m.main)) + (look ? "" : here(m.side[0], "plain")), dropped: () => here(m.main, "plain") }[k]?.() ?? "";
  const whole = k === "suggested" && i.advice && !look;
  return `<li class="row ${k} ${whole ? "whole" : ""}" ${attrs(i)}>${said === null ? state(i) : ""}<span class="cell">${main(i, word + says)}${signed(s, i)}</span>${k === "done" ? `<small class="time">${said === null ? "" : "Done "}${ago(s, i.doneAt)}</small>` : ""}${acts ? `<span class="acts">${acts}</span>` : ""}</li>`;
}
/** A list that shows its first ones, and the rest when it is asked for. */
export const cut = (ui, key, rows, most) => (ui.open.has(key) || rows.length <= most + 1 ? rows.join("") : `${rows.slice(0, most).join("")}<li class="rest" data-key="rest"><button type="button" class="btn plain" data-do="open" data-open="${key}">Show ${rows.length - most} More</button></li>`);

// ---- Longer text.
/** The part of Markdown that the records use: headings, lists, code, paragraphs. No word of the text is left out, also where its marks are wrong. In a text that SIA marked, every line that it only quotes begins with "│". It becomes a block. */
export function md(text, marked = false) {
  if (marked && /^│/m.test(text)) {
    const runs = [];
    for (const l of String(text).split("\n")) { const said = l.startsWith("│"); if (runs.at(-1)?.said !== said) runs.push({ said, lines: [] }); runs.at(-1).lines.push(l.replace(/^│ ?/, "")); }
    return runs.map((r) => (r.said ? `<blockquote aria-label="Quoted">${md(r.lines.join("\n"))}</blockquote>` : md(r.lines.join("\n")))).join("");
  }
  const out = []; let list = null, code = null, para = null, said = null;
  for (const line of String(text ?? "").split("\n")) {
    const fence = line.match(/^(`{3,})\s*([^`]*)$/);
    if (code) { if (fence && !fence[2] && fence[1].length >= code.fence.length) code = null; else code.lines.push(line); continue; }
    if (fence) { list = para = said = null; if (fence[2]) out.push(`<p class="note">${esc(fence[2])}</p>`); out.push((code = { fence: fence[1], lines: [] })); continue; }
    const quote = line.match(/^>\s?(.*)/);
    if (quote) { para = list = null; if (!said) out.push((said = { said: [] })); said.said.push(quote[1]); continue; }
    said = null;
    const item = line.match(/^\s*(?:[-*]|(\d+)\.)\s+(.*)/), head = line.match(/^#+\s+(.*)/);
    if (item) { const kind = item[1] ? "ol" : "ul"; para = null; if (list?.kind !== kind) out.push((list = { li: [], kind })); list.li.push(`<li${item[1] ? ` value="${item[1]}"` : ""}>${inline(item[2])}</li>`); continue; }
    list = null;
    if (head) { para = null; out.push(`<h3>${inline(head[1])}</h3>`); } else if (!line.trim()) para = null; else if (para) para.p.push(inline(line)); else out.push((para = { p: [inline(line)] }));
  }
  return out.map((x) => (x.said ? `<blockquote>${md(x.said.join("\n"))}</blockquote>` : x.li ? `<${x.kind} class="${x.kind === "ol" ? "tried" : "dots"}">${x.li.join("")}</${x.kind}>` : x.p ? `<p>${x.p.join("\n")}</p>` : x.lines ? `<pre data-scroll tabindex="0">${esc(x.lines.join("\n"))}</pre>` : x)).join("");
}
/** How long a text takes to read, from about two minutes on, and "" before that. Chinese and Japanese are counted by their characters. */
export const lasts = (text) => { const signs = text.match(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/gu)?.length ?? 0, min = Math.round((text.match(/[\p{Script=Latin}\p{Script=Cyrillic}\d'’-]+/gu)?.length ?? 0) / 200 + signs / 400); return min < 2 ? "" : `about ${min} minutes`; };
/** A long text shows its first lines, and the rest when it is asked for. Nothing below it is pushed out of the window. */
export function fold(ui, key, text, kind = "", most = 420, marked = false, lines = Math.max(7, Math.round(most / 84))) {
  const long = text.length > most || text.split("\n").length > lines, open = !long || ui.open.has(key);
  return `<div class="text ${kind} ${open ? "" : "folded"}" data-key="t${esc(key)}">${md(text, marked)}</div>${long ? `<button type="button" class="btn plain small unfold" data-key="u${esc(key)}" data-do="${open ? "shut" : "open"}" data-open="${esc(key)}" aria-expanded="${open}">${open ? "Show Less" : ["Read All", lasts(text)].filter(Boolean).join(", ")}</button>` : ""}`;
}
/** What a row says of a long text: its first sentence. The rest is on the page of the issue. */
export const headline = (text, most) => (text.length <= most ? text : text.match(/^.{24,}?(?:[.!?](?=\s+[\p{Lu}“"])|[\u3002\uff01\uff1f])/u)?.[0] ?? text);
export const dots = (xs) => `<ul class="dots">${xs.map((x) => `<li>${inline(x)}</li>`).join("")}</ul>`;
