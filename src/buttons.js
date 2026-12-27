// What a person can do with an issue, by the state it is in. The buttons, the menus, the tooltips and the keys all read this table.
//   main     the one likely answer. It stands filled at the end of the toolbar.
//   side     the other answers that stand beside it
//   answers  the choices of a question, or what to do after a failure. They stand with the question, never in the toolbar, because they can be long.
//   more     what the More menu holds
// Only what SIA can do now is offered: `can` of the issue says it. What SIA takes in a terminal alone is a button that shows the command.
import { needsYou } from "./work.js";

export const kindOf = (i) => (i.state === "needs" ? i.need.kind : i.state);
export const may = (x, move) => x.can.includes(move);
/** The project of an issue that SIA would not start now, whatever the person says: it takes no issues for that project. null: that is not in the way. */
export const closedFor = (s, i) => { const p = s.projects.find((p) => p.id === i.project); return p.closed && (["suggested", "queued", "failed"].includes(kindOf(i)) || i.need?.item?.starts) ? p : null; };
/** Whether the page may do this for any project, such as the pause, which is about all of them. */
export const mayAny = (s, move) => s.projects.some((p) => may(p, move));

const move = (act, label, key, more = {}) => ({ act, label, key, ...more });
const drop = move("drop", "Drop", "x", { tip: "Close it without doing it" });
const later = (label = "Keep for Later") => move("hold", label, "l", { tip: "Put it among the suggestions" });

/**
 * What following SIA's advice on it does: [the move, its words]. The reason of a no is SIA's own, and says so. null: SIA advises nothing, or this is
 * no thing for a yes or a no.
 */
export function following(i) {
  if (!i.advice) return null;
  const reason = `As SIA advised: ${i.advice.why}`, { options = [], item } = i.need ?? {};
  const [yes, no] = {
    question: item?.takes.includes("reject") ? [["answer", { text: options[0] }], ["answer", { text: options[1], reason }]] : [],
    failed: [["retry", {}], ["drop", { text: reason }]],
    suggested: [["accept", {}], ["dismiss", { text: reason }]],
  }[kindOf(i)] ?? [];
  return (i.advice.answer === "yes" ? yes : no) ?? null;
}
/** The advice as the person saw it. When it is another one by now, a click on it does not count. */
export const shown = ({ advice: { answer, why } }) => `${answer} ${why}`;
/** An answer of yes or no. Where SIA would give the same one, it follows SIA. */
const orFollow = (i, answer, m) => (following(i) && i.advice.answer === answer ? { ...m, act: "follow", label: m.label.replace("…", ""), text: shown(i), lean: true, tip: "SIA would take this" } : m);

const MOVES = {
  // Some questions take only a yes or a no, and a no wants its reason. The record says so in `takes`.
  question: (i) => {
    const { options, lean, item } = i.need, takes = item?.takes ?? [], no = (k) => k === 1 && takes.includes("reject");
    const choices = options.map((o, k) => orFollow(i, k ? "no" : "yes", move(no(k) ? "refuse" : "answer", no(k) ? `${o}…` : o, String(k + 1), { text: o, lean: o === lean, no: no(k), starts: !k && item?.starts, tip: o === lean ? "SIA would take this" : "" })));
    const own = choices[1]?.act === "follow" ? [move("refuse", "Say No With Your Own Reason…", "r", { text: options[1] })] : [];
    return { answers: [...choices, ...(takes.includes("answer") ? [move("reply", options.length ? "In Your Own Words…" : "Answer…", "r", { tip: "Write your own answer" })] : [])], more: [...own, drop] };
  },
  review: () => ({ more: [drop] }),
  // A Run that stands part-way goes on as it is, and SIA takes no words with that.
  failed: (i) => {
    const no = orFollow(i, "no", { ...drop, no: true }), yes = orFollow(i, "yes", i.partWay !== null ? move("retry", "Go On", "1", { tip: "Go on from where it stopped" }) : move("retry", "Try Again", "1", { tip: "Try it once more" }));
    return { answers: [yes, ...(no.lean ? [no] : []), ...(i.partWay !== null ? [] : [move("reply", "In Your Own Words…", "r", { tip: "Say what to do instead" })])], more: no.lean ? [] : [drop] };
  },
  working: () => ({ side: [{ ...later("Stop"), tip: "Stop the work and keep the issue for later" }], more: [{ ...drop, label: "Stop and Drop" }] }),
  queued: (i) => ({ main: i.rank > 1 ? move("first", "Make It First", "f", { tip: "Start this before all others" }) : null, side: [later()], more: [drop] }),
  suggested: (i) => ({ main: orFollow(i, "yes", i.partWay !== null ? move("accept", "Go On", "a", { tip: "Go on from where it stopped" }) : move("accept", "Do It", "a", { tip: "Put it in line" })), side: [orFollow(i, "no", move("dismiss", "Dismiss", "d", { tip: "SIA does not suggest it again" }))] }),
  // What is not in the person's folder is not taken back there. Its page leaves it out, or brings it in. Nor is there anything to take back where nothing was changed.
  done: (i) => ({ side: i.leftOut || i.inFolder === false || i.nothing ? [] : [move("takeBack", "Take Back…", "t", { tip: "Ask SIA to undo this change in the project" })] }),
  dropped: () => ({ main: move("restore", "Bring Back", "b", { tip: "Put it among the suggestions" }) }),
};

// A move that only opens a field is named here by what it leads to. To take a change back is something that one asks for.
const LEADS = { follow: (i) => following(i)[0], refuse: () => "answer", reply: (i) => (i.need?.kind === "failed" ? "retry" : "answer") };
const allowed = (s, i) => (m) => !(m.starts && closedFor(s, i)) && (m.act === "takeBack" ? may(s.projects.find((p) => p.id === i.project), "ask") : may(i, LEADS[m.act]?.(i) ?? m.act));

/** How a person types `sia` for this home. Where the page does not know the program, the plain word has to do. */
export const sia = (s, words) => `${s.home?.command ?? "sia"} ${words}`;
/** An Order's name as an argument: SIA's own are written without the mark, and in a shell a mark inside a word needs quotes. */
const nameIn = (label) => (label.startsWith("#") ? label.slice(1) : `'${label}'`);

/** Whether it can go on here as soon as SIA runs, which a click on this page brings about. */
export const waitsForStart = (s, i) => i.partWay !== null && s.settings.running === false && runsIt(s);

/** Where a click cannot do it and a terminal can: the button that shows the command, and what the command does. null: no command would help. */
function terminal(s, i) {
  if ((i.move && i.move.phase !== "failed") || closedFor(s, i)) return null;
  const kind = kindOf(i), says = (label, tip, cmd, note) => move("type", label, "a", { tip, cmd, note });
  if (kind === "review" && !i.need.pull) return says("How to Decide…", "Shows the command for your terminal", "kernel-pending", "A change to SIA’s own Kernel is decided in a terminal. This shows the change, how it was checked, and the commands for a yes and a no.");
  if (!["suggested", "failed"].includes(kind) || may(i, "accept") || may(i, "retry")) return null;
  if (waitsForStart(s, i)) return null;
  if (i.partWay !== null) return says("Go On…", "Shows the command that goes on with it", `resume ${i.partWay}`, "SIA goes on with this from a terminal. The page shows it a few seconds later.");
  const against = kind === "failed" && i.advice?.answer === "no"; // the no stands right above the command then
  return i.label ? says(kind === "failed" ? "Try Again…" : "Do It…", "Shows the command that says yes to it", `approve ${nameIn(i.label)}`, `${against ? "To try it again all the same, type this in a terminal." : "SIA takes this yes only from a terminal."} The page shows it a few seconds later.`) : null;
}

/** Where the person has to go elsewhere, this opens the place. It is the one button when nothing can be done here. */
const elsewhere = (i) => { const url = i.need?.pull?.url ?? i.url; return url?.startsWith("https://") ? move("visit", url.startsWith("https://github.com/") ? "Open on GitHub" : "Open Its Page", "o", { url, tip: "Opens in a new window" }) : null; };

export function movesOf(s, i) {
  const { main = null, side = [], answers = [], more = [] } = MOVES[kindOf(i)](i), ok = allowed(s, i), visit = elsewhere(i);
  const m = { main: main && ok(main) ? main : terminal(s, i), side: side.filter(ok), answers: answers.filter(ok), more: more.filter(ok) };
  if (!visit) return m;
  if (m.main || m.side.length || m.answers.length) m.more.push(visit); else if (i.state === "needs") m.main = visit; else m.side.push(visit);
  return m;
}
export const allMoves = (s, i) => { const m = movesOf(s, i); return [m.main, ...m.answers, ...m.side, ...m.more].filter(Boolean); };

/** The move that follows SIA's advice on it: one that a click makes, or the command for a terminal. null: there is none. */
export function advised(s, i) {
  if (!following(i)) return null;
  const { main, side, answers } = movesOf(s, i);
  return [...answers, main, ...side].find((m) => m?.act === "follow") ?? (i.advice.answer === "yes" && main?.act === "type" ? main : null);
}
/** What waits and can be followed together: `here` with one click, `there` in a terminal. What needs the person's own look is in neither. */
export function together(s) {
  const all = needsYou(s).filter((i) => i.advice && !i.advice.alone), by = (act) => all.filter((i) => advised(s, i)?.act === act);
  return { here: by("follow"), there: by("type") };
}

/** Whether there is a sheet to follow them on. One alone is followed in its row. */
export const canFollow = (s) => { const { here, there } = together(s); return here.length + there.length > 1; };

const bare = (x) => String(x ?? "").replace(/[\s│>]+/g, "");
/** Whether one text says no more than another. */
export const sameText = (a, b) => bare(b).includes(bare(a));
/** Whether the whole text of a question says more than its parts, which a page shows by themselves. */
export const saysMore = ({ whole, text, why, options }) => { const shown = ["Choices:", text, why, ...options].join(""); return (whole ?? "").split("\n").some((l) => !sameText(l.replace(/^[│\s]*-\s+/, ""), shown)); };

/** An answer can stand in a row only when the row shows all that it depends on: the question and its reason, each in about two lines, and what a yes would start. */
export const brief = (i) => !saysMore(i.need) && !(i.need.item?.starts && i.ask && !sameText(i.ask, i.need.why)) && [i.need.text, i.need.why].every((t) => !t || (t.length <= 160 && !/\n\s*\n/.test(t)));
/** Whether an answer counts from a row, by a key or a menu. `whole`: the row is one of Today, which shows what the answer depends on when that is short. Where SIA advises something, the row shows that, and only what follows it counts there. What needs the person's own look takes no answer from a row at all. Else the issue is opened to answer. */
export const inRow = (i, m, whole) => (i.advice?.alone && ["follow", "answer", "refuse", "retry", "accept", "dismiss", "drop", "type"].includes(m.act) ? false : m.act === "follow" ? i.state !== "needs" || whole : !["answer", "refuse", "retry"].includes(m.act) || (whole && !i.advice && i.need?.kind === "question" && brief(i)));
/** Whether anything can be decided here. Some things that wait can only be read, or are decided elsewhere. */
export const settles = (s, i) => { const m = movesOf(s, i); return [m.main, ...m.answers, ...m.side].some((x) => x && !["visit", "type"].includes(x.act)); };
/** Where going through what waits leads from here: to the next one that was not looked at, then back to what can still be decided, then to nothing, which means Today. */
export function onward(s, ui, i) {
  const list = needsYou(s), k = list.indexOf(i), rest = [...list.slice(k + 1), ...list.slice(0, Math.max(k, 0))];
  return rest.find((x) => !ui.seen.has(x.key)) ?? rest.find((x) => settles(s, x)) ?? null;
}

// ---- SIA signs what it decided alone. The page offers the way back that there is: a move where SIA has one, else something to ask for.
export const decidedOn = (s, d) => (d.key && s.issues.find((i) => i.key === d.key)) || null;
/** [the move, its button]. null: it is taken back already, or no way back is known. */
export function wayBack(s, d) {
  const i = decidedOn(s, d);
  if (d.taken) return null;
  if (i && may(i, "restore")) return ["restore", "Bring Back"];
  if (i && ["queued", "working"].includes(i.state) && may(i, "hold")) return ["hold", "Put Back"];
  return s.projects.some((p) => p.id === d.project && may(p, "ask")) ? ["takeBack", "Take Back…"] : null;
}
/** The decision that an issue stands on. */
export const decisionOn = (s, i) => s.decided.find((d) => d.key === i.key && !d.taken) ?? null;

/** What can be done from anywhere. `go` is an address, `act` a name in the table of main.js, `about` what its button carries, so that it does what its words said when they were drawn. */
/** `ui.start` while SIA starts. Else it is null, or SIA's words on why it did not. `ui.refusedThen`: the last refusal that was on record at the click. */
export const STARTS = Symbol("starts");
/** Whether a click can start and stop SIA here. */
export const runsIt = (s) => Boolean(s.home?.command) && !s.home.viewOnly && !s.home.setup;
export const COMMANDS = (s, ui) => {
  const goesOn = s.settings.paused ? "unpause" : "pause", { undo, redo } = ui;
  return [
    ...(mayAny(s, "ask") ? [{ label: "Ask for Something…", act: "ask", key: "N" }] : []), { label: "Find…", act: "find", key: "⌘K" }, { label: "Go Through What Waits", act: "settle", key: "S", off: !needsYou(s).length },
    ...(canFollow(s) ? [{ label: "Follow SIA’s Advice…", act: "followAsk", key: "Y" }] : []),
    { label: "Today", go: "#/", key: "G T" }, { label: "All Projects", go: "#/projects", key: "G P" }, { label: "Up Next", go: "#/next", key: "G N" }, { label: "Lines", go: "#/lines", key: "G L" },
    ...(mayAny(s, goesOn) ? [{ label: s.settings.paused ? "Start New Work Again" : "Pause New Work", act: "pause", key: "P", about: { to: goesOn } }] : []),
    { label: undo ? `Undo “${undo.said}”` : "Undo", act: "undo", key: "⌘Z", off: !undo, about: undo && { m: undo.id } }, { label: redo ? `Redo “${redo.said}”` : "Redo", act: "redo", key: "⇧⌘Z", off: !redo },
    ...(s.home && !s.home.viewOnly ? [{ label: "Connect a Project…", act: "connect" }] : []), ...(!runsIt(s) ? [] : [s.settings.running === false ? { label: "Start SIA", act: "start", off: ui.start === STARTS } : { label: "Stop SIA…", act: "stopAsk" }]),
    ...(ui.room === "phone" ? [] : [{ label: ui.side ? "Hide Sidebar" : "Show Sidebar", act: "side", key: "⌃⌘S" }, { label: "Keyboard Shortcuts", act: "help", key: "?" }]),
  ];
};
