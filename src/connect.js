// The sheet that connects a project, changes the command that tests it and tries that again, and the one value that says where it stands
// (docs/design.md, "Connecting a project").
import { UNTESTED, ago, button, esc, found, icon, inline, many, noted, repairSays, typed } from "./parts.js";
import { may, sia } from "./buttons.js";
import { and } from "./desk-issue.js";
import { connectSays, disclose, wrong } from "./views.js";
import { NO_TESTS, isFolder, isOwn, isRepo, onboard, shellWord } from "./waiting.js";

/** The project that somebody means with this: a folder as it stands there, and a repository as owner/name, also from its address. */
const meant = ({ target, from }, t = target.trim()) => (from === "folder" || isFolder(t) ? t : t.replace(/^(https?:\/\/)?(www\.)?github\.com\//i, "").replace(/\/+$/, "").replace(/\.git$/, ""));

/** The start with a project, or with none yet. `from` is where the person said that it is, "folder" or "github", and "" while the sheet asks that. `typed` is
 *  what they wrote for each of the two before they went back. `no` is what SIA refused of `gave`. What was answered for another one does not come along. */
export const begin = (target = "", from = "", typed = {}) => ({ of: "", target, from, typed, gave: { name: "", check: "", same: false }, keeps: false, no: "", at: "choose", said: null, tried: null, fresh: false });
/** The start with a project that SIA works on, as the state has it. `check` is what the person wrote for it as another command. */
export const known = ({ id, target, repo }, check = "") => ({ ...begin(target ?? ""), of: id, gave: { name: id, check, same: false }, said: { name: id, repo: repo ?? "", connected: true, steps: [], needs: "", says: "", command: "" } });
/** What the server is asked with. `from`: what the person says is a folder is taken for nothing else. `keeps`: without the command that the person wrote, so SIA keeps the one that it has. */
export const given = ({ target, from, gave, keeps }) => ({ target: meant({ target, from }), from, name: gave.name.trim(), check: keeps ? "" : gave.check.trim(), same: gave.same });
/** What SIA asks for where a folder is another project than the named one, has no commit, or parted from SIA's copy. Of a project that SIA works on, the question is then which folder is its own. */
const WHICH = ["name", "commit", "same"];
/** SIA said this: it asks for something, or refuses what it was given for that, or says why not and the person chooses again, or it has a plan. Where it
 *  found the command that tests the project, that stands in the field, and what SIA says on how to write one is not needed. Where it found none, the
 *  first question is whether there are tests at all. */
export const heard = (c, said) => {
  const at = said.needs && !(c.of && WHICH.includes(said.needs)) ? (c.gave[said.needs] ? "refuses" : "asks") : said.needs || said.says ? "choose" : "plan";
  const more = at !== "asks" || said.needs !== "check" ? {} : said.found ? { gave: { ...c.gave, check: said.found.check }, said: { ...said, says: "" } } : { said: { ...said, needs: "tests" } };
  return { ...c, at, said, no: at === "refuses" ? c.gave[said.needs] : c.no, ...more };
};
/** SIA said nothing, and this is why. */
export const unheard = (c, says) => heard(c, { name: "", repo: "", connected: false, steps: [], needs: "", says });
/** From a plan, a refusal or a try to a field, with what the person wrote in it. That there are no tests is no command to go on with. Then it is what they wrote there before they said so, or else the one that SIA found. */
export const rewrite = (c, needs) => ({ ...c, keeps: false, at: "asks", gave: needs === "check" && c.gave.check === NO_TESTS ? { ...c.gave, check: c.gave.wrote || (c.said?.found?.check ?? "") } : c.gave, said: { ...c.said, needs, says: "" } });
/** An answer that leads to a field: another project needs a name of its own, and one with tests the command that runs them. */
export const answered = (c, needs) => ({ ...c, said: { ...c.said, needs } });
/** Whether SIA works on it already, so that there is nothing to do. */
export const isDone = ({ said }) => Boolean(said?.connected) && !said.steps.some((x) => x.change);
/** Whether the page waits for SIA there, and what stands in it is not the person's to change. */
export const isBusy = (c) => ["looks", "saves", "connects"].includes(c?.at) || (c?.at === "tries" && !c.tried);
/** Whether the person wrote something there that SIA did not refuse: a path or a command that it does not have yet, or what its plan is made with. */
const wrote = ({ at, target, typed, gave, said, no }) => Boolean({ choose: !said && (target || Object.values(typed).some(Boolean)), asks: gave[said?.needs] && gave[said.needs] !== said.found?.check, refuses: gave[said?.needs] !== no, plan: !isDone({ said }) && (gave.name || gave.check) }[at]);
/** Where connecting a project begins: anew, and where the page waits for SIA or something of the person's stands, there. */
export const next = (c) => (c && (isBusy(c) || wrote(c)) ? c : begin());
/** Whether something of the person's stands there: a command that they write, or a question that they answer. */
export const isOpen = (c) => isBusy(c) || c?.at === "asks" || (c?.at === "refuses" && wrote(c)) || (c?.at === "plan" && !isDone(c));
/** The command that the person wrote for a project and SIA does not have. "" else, also where it refused that one: then the one in force is the start again. */
export const written = (c) => (!c || c.gave.check === c.no ? "" : c.gave.check);
/** Whether SIA takes up issues for the repository that this is about. It does not while everyone can read there and nobody said that they may. */
export const takes = (s, c) => s.projects.some((p) => !p.closed && p.target?.toLowerCase() === given(c).target.toLowerCase());

/** Whether the project has no tests yet, with what the person gave or else with what SIA has. */
export const isUntested = (s, c) => checkOf(s, c) === NO_TESTS;
const checkOf = (s, c) => given(c).check || s.projects.find((p) => p.id === c.of)?.check;

/** Whether another folder can be what a project that SIA works on lacks: the one that SIA knows is gone, or it knows none. */
const lacksFolder = (s, c) => !isRepo(c.target) && (!isFolder(c.target) || s.projects.find((p) => p.id === c.of)?.folderGone === true);

const MOST = 30;
const other = (c) => (c.of ? "" : button("Choose Another", "connectOther"));
const goOn = (label, off = false) => button(label, "connectLook", { kind: "solid", data: off ? "disabled" : "" });
/** The one field of the sheet. Return in it is its button. `why` and what SIA says above it are read with it. */
const field = (name, value, label, like, { why = "", refused = false, told = false } = {}) => {
  const about = [told && "connectsays", why && "connectwhy"].filter(Boolean).join(" ");
  return `<div class="given" data-key="${name}"><label for="connectfield">${label}</label><input id="connectfield" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" ${about ? `aria-describedby="${about}"` : ""} ${refused ? `aria-invalid="true"` : ""} data-in="${name}" data-enter="connectLook" data-value="${esc(value)}" value="${esc(value)}" placeholder="${like}">${why && `<p class="note" id="connectwhy">${why}</p>`}</div>`;
};
const waits = (text, more = "") => `<div class="writes"><p class="note">${icon("working")} <span>${text}</span></p>${more && `<p class="note">${more}</p>`}</div>`;
/** What the person types in a terminal first, and what they do here `then`. */
const toType = (command, then) => (command ? `<div><p>Type this in a terminal, and then ${then}:</p>${typed(command)}</div>` : "");
const refused = ({ said }) => (said?.says ? `<p class="wrong" id="connectsays" role="alert">${icon("failed")}<span>${inline(said.says)}</span></p>${toType(said.command, "try again")}` : "");
const says = (c) => (c.said.says ? `<p id="connectsays">${inline(c.said.says)}</p>` : "");
/** Whether it is the same project, which only the person knows. */
const isSame = ({ of }) => `<div class="choices"><button type="button" class="choice no" data-do="connectSame"><b>It Is the Same Project</b></button>${of ? "" : `<button type="button" class="choice no" data-do="connectAnother"><b>It Is Another Project</b><small>Then it needs a name of its own.</small></button>`}</div>`;
/** Why SIA does not take this for the folder of a project that it works on. How to make a new project of it is not said here. */
function notIts(c) {
  const { of, said } = c;
  if (!WHICH.includes(said?.needs)) return refused(c);
  if (said.needs === "same") return `${says(c)}${isSame(c)}`;
  const why = said.needs === "commit" ? `SIA’s copy of ${of} has commits, and this folder has none.` : said.says;
  return refused({ said: { says: `This is not the folder of ${of}, as far as SIA can see. ${why}` } });
}
/** The name that SIA makes of a folder's or a repository's own: it takes a to z and digits, and leaves accents out. "" when it can make none. */
const slug = (target) => (target.split("/").filter(Boolean).at(-1) ?? "").normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-/, "").slice(0, 40).replace(/-$/, "");
/** The project that has the name already. Its page is where the person takes it off, when the two are one and the same. */
const whose = (s, c, p = s.projects.find((x) => x.target && x.id === (c.gave.name || slug(c.target)))) => (p ? `<a class="pick" href="#/p/${esc(p.id)}" data-do="shut">${icon("projects")}<span>Open ${esc(p.name)}<small>You can take it off SIA there</small></span></a>` : "");
/** The name of the project. Before SIA made one, it is that of its folder. */
const nameOf = ({ of, target, said }) => esc(of || said?.name || target.split("/").filter(Boolean).at(-1));
/** Which project this is about: its name, and where it is. */
function which(c) {
  const { target, said } = c, at = isFolder(target) ? target : isOwn(target) ? "" : said?.repo || target;
  return `<div class="pick which" data-key="which">${icon("projects")}<span><b>${nameOf(c)}</b>${at && `<small>${esc(at)}</small>`}</span></div>`;
}
const REWRITES = { check: "Change the Command", name: "Change the Name" };
/** The way back to what the person gave, from a plan and from every refusal. The field that stands there already is not among them. */
function rewrites({ of, gave, said }) {
  const all = Object.keys(REWRITES).filter((needs) => gave[needs] && needs !== said?.needs && !(of && needs === "name"));
  return all.length ? `<div class="acts">${all.map((needs) => button(needs === "check" && gave.check === NO_TESTS ? "Give It a Command" : REWRITES[needs], "connectRewrite", { kind: "plain", data: `data-needs="${needs}"` })).join("")}</div>` : "";
}

function repositories(s, ui, c) {
  if (!ui.repositories) return waits("Reading your repositories…");
  const { all, why, command } = ui.repositories, name = meant(c), words = name.toLowerCase().split(/\s+/), fit = all.filter((r) => words.every((w) => r.name.toLowerCase().includes(w)));
  if (why) return `<p class="wrong" role="alert">${icon("failed")}<span>${inline(why)}</span></p>${toType(command, "try again")}<div class="acts">${button("Try Again", "connectRepositories")}</div>`;
  const row = (r, t = ago(s, r.changed)) => `<li data-key="r${esc(r.name)}">${r.project
    ? `<a class="pick" href="#/p/${esc(r.project)}" data-do="shut">${icon("done")}<span>${esc(r.name)}<small>SIA works on it already</small></span></a>`
    : `<button type="button" class="pick" data-do="connectPick" data-repo="${esc(r.name)}">${icon(r.private ? "lock" : "projects")}<span>${esc(r.name)}<small>${r.private ? "Private. " : ""}${t && `Changed ${t}`}</small></span></button>`}</li>`;
  if (!fit.length && isRepo(name)) return `<p class="none">That one is not in your list. SIA looks for it on GitHub.</p>`;
  if (!fit.length) return `<p class="none">${all.length ? "None of your repositories has that in its name." : "You have no repository on GitHub yet."} For one of somebody else, write owner/name.</p>`;
  return `<ul class="picks" aria-label="Your repositories">${fit.slice(0, MOST).map((r) => row(r)).join("")}</ul>${fit.length > MOST ? `<p class="note">${fit.length - MOST} more. Write a part of its name.</p>` : ""}`;
}

/** Where the project is. Each answer goes on at once. */
const where = (s, chooser = s.home?.chooser) => [`<p id="connectwhere">Where is your project?</p>
  <div class="choices" role="group" aria-labelledby="connectwhere"><button type="button" class="choice" data-do="${chooser ? "connectFolder" : "connectFrom"}" data-from="folder"><b>In a Folder on This Computer${chooser ? "…" : ""}</b><small>What SIA finishes comes back into it. Nothing about it goes to GitHub.</small></button>
  <button type="button" class="choice no" data-do="connectFrom" data-from="github"><b>In a Repository on GitHub</b><small>What SIA finishes goes there as a pull request.</small></button></div>
  <p class="note">SIA says what it will do before it changes anything.</p>`, ""];

/** Which project it is. Of one that SIA works on only its folder can be another one. */
function choose(s, ui, c) {
  const { target, said, from } = c, back = from ? button("Back", "connectFrom") : "", chooser = s.home?.chooser, again = target && said ? button("Try Again", "connectLook") : "", no = `${c.of ? notIts(c) : refused(c)}${said ? rewrites(c) : ""}`;
  const path = (label) => field("connectTarget", target, label, "/home/ann/my-app", { told: Boolean(said?.says) });
  if (c.of && isRepo(target) && from !== "folder") return [`${which(c)}${no}`, goOn("Try Again")];
  if (!c.of && !target && (!from || (from === "folder" && chooser))) return where(s);
  if (from === "github") return [`${field("connectTarget", target, "Your project’s repository", "Find one, or write owner/name", { told: Boolean(said?.says) })}${no}${said?.command && ui.repositories?.why ? "" : repositories(s, ui, c)}`, `${back}${goOn("Continue", !isRepo(meant(c)))}`];
  if (c.of && !said) return chooser ? [which(c), button("Choose Its Folder…", "connectFolder", { kind: "solid" })] : [path("The path of its folder"), goOn("Continue", !target.trim())];
  const wrongOne = lacksFolder(s, c) || WHICH.includes(said?.needs) || target !== s.projects.find((p) => p.id === c.of)?.target; // the last: the person chose another one than SIA knows
  if (c.of) return chooser ? [`${which(c)}${no}`, `${wrongOne ? button("Choose Its Folder…", "connectFolder") : ""}${goOn("Try Again")}`] : [`${which(c)}${path("The path of its folder")}${no}`, goOn("Continue", !target.trim())];
  if (!chooser) return [`<div class="invite"><p>Choose the folder of your project. SIA says what it will do before it changes anything.</p></div>${path("The path of the folder")}${no}`, `${back}${goOn("Continue", !target.trim())}`];
  return [`${which(c)}${no}`, `${back}${again}${button("Choose Another…", "connectFolder", { kind: "solid" })}`];
}

const looks = (s, ui, c) => [`${which(c)}${waits("SIA looks at your project…", isFolder(c.target) ? "Your computer may ask whether this folder may be read. Say yes there." : isOwn(c.target) ? "" : "For a repository on GitHub this can take some seconds.")}`, other(c)];

/** A field below what SIA says: what it asks for, or why what the person gave does not do. */
const asked = (c, name, value, label, like, why) => `${c.at === "refuses" ? refused(c) : says(c)}${field(name, value, label, like, { why, refused: c.at === "refuses", told: Boolean(c.said.says) })}`;
/** What such a command has to do. The first time SIA says it itself. */
const TESTS_ARE = "Tests are small programs that check whether your project still works.";
const CHECK_SAYS = `${TESTS_ARE} SIA runs this command in a fresh copy of your project, so it also installs what they need. SIA merges nothing until it passes.`;
const size = (n) => (n < 1e3 ? many(n, "byte") : n < 1e6 ? `${Math.round(n / 1e3)} KB` : n < 1e9 ? `${(n / 1e6).toFixed(1)} MB` : `${(n / 1e9).toFixed(1)} GB`);
/** Why SIA leaves something out of the first version: of one, and of more. */
const OUT = { secret: ["may hold a password or a key", "may hold passwords or keys"], made: ["is made anew by a tool", "are made anew by tools"], large: ["is very large", "are very large"], link: ["is a link to something outside its folder", "are links to something outside their folders"] };
/** A folder without a first version, which SIA starts from: what it would hold and what not, and what SIA writes there. */
function first(s, c) {
  const { files, bytes, out, more } = c.said.holds, going = c.at === "saves", all = files === 1 ? "it" : "all of them";
  const stays = [...new Set([...Object.keys(OUT), ...out.map((x) => x.why)])].flatMap((why) => {
    const names = out.filter((x) => x.why === why).map((x) => `<code>${esc(x.path)}</code>`);
    return names.length ? [`<li>${and(names)} ${OUT[why]?.[names.length === 1 ? 0 : 1] ?? ""}</li>`] : [];
  });
  return [`<p>${files || stays.length ? "SIA starts from a saved version of your project, and this folder has none yet. SIA can save the first one now." : "This folder is empty. SIA can start a new project in it, from an empty first version."}</p>
    ${files ? `<section class="will" data-key="in"><h3>What Goes In</h3><p>${many(files, "file")}, ${size(bytes)}. The AI that works on your project reads ${all}, so take out first what it should not read.</p>${going ? "" : `<div class="acts">${button("Look Again", "connectLook", { kind: "plain" })}</div>`}</section>` : ""}
    ${stays.length ? `<section class="will" data-key="out"><h3>What Stays Out</h3><ul class="dots">${stays.join("")}${more ? `<li>${more} more</li>` : ""}</ul></section>` : ""}
    <p class="note">SIA saves this version in your folder${stays.length ? ", and names what stays out in the file <code>.gitignore</code> there. It changes nothing else." : ", and changes nothing else there."}${c.saves ? " From then on it saves a version again each time before it uses the folder, so that it always works on what is there now." : ""}</p>${going ? waits(`SIA saves the first version of ${nameOf(c)}…`) : ""}`,
  going ? button("Saving…", "connectCommit", { kind: "solid", data: "disabled" }) : button("Save First Version", "connectCommit", { kind: "solid" })];
}
const ASKS = {
  check: (s, c) => [`${asked(c, "connectCheck", c.gave.check, "The command that runs its tests", "npm ci &amp;&amp; npm test", c.at === "asks" && c.said.says ? "" : `${c.said.found?.check === c.gave.check ? `SIA suggests this command, going by <code>${esc(c.said.found.where)}</code>. When you do not know what to write here, leave it as it is. ` : ""}${CHECK_SAYS}`)}${s.projects.find((p) => p.id === c.of)?.check === NO_TESTS ? "" : `<div class="acts">${button("It Has No Tests Yet", "connectNoTests", { kind: "plain" })}</div>`}`, goOn("Continue", !c.gave.check.trim())],
  tests: () => [`<div class="how"><p id="connecttests">Does your project have tests?</p><p class="note">${TESTS_ARE} SIA runs them on each change, and a change that does not pass stays out.</p></div>
    <div class="choices" role="group" aria-labelledby="connecttests"><button type="button" class="choice no" data-do="connectNoTests"><b>It Has No Tests Yet</b><small>Or none that you know of. ${UNTESTED} You can give SIA a command later.</small></button>
    <button type="button" class="choice no" data-do="connectHasTests"><b>It Has Tests</b><small>You write the command that runs them, such as <code>npm test</code>.</small></button></div>`, ""],
  name: (s, c, none = !slug(c.target)) => [`${asked(c, "connectName", c.gave.name, `${none ? "A" : "Another"} name for this project`, none ? "my-app" : "my-app-2")}${whose(s, c)}`, goOn("Continue", !c.gave.name.trim())],
  same: (s, c) => [`${says(c)}${isSame(c)}`, ""],
  commit: (s, c) => c.said.holds ? first(s, c) : [`${says(c)}${toType(c.said.command, "look again")}`, goOn("Look Again")],
  // With this word everyone may read what SIA writes there. So the person types it, and no button says it for them.
  public: (s, c) => [`<section class="verdict closed care" data-key="public">${icon("question")}<div><h2>Everyone Can Read This Repository</h2><p>${inline(c.said.says)}</p><p>Type this in a terminal to say that they may, and this page goes on by itself:</p>${typed(sia(s, [...onboard(given(c)).args, "--public"].map(shellWord).join(" ")))}<p>Or make it private in <a href="https://github.com/${esc(given(c).target)}/settings" target="_blank" rel="noopener noreferrer">its settings on GitHub</a>, and then look again.</p></div></section>`, goOn("Look Again")],
  // A SIA from before `--json` would keep such a project on this computer only, and nothing of it would get to GitHub.
  terminal: (s, c) => [`<div class="invite">${says(c)}${s.home?.local !== false && isRepo(c.target) ? "<p>It works only on folders on this computer. A newer SIA works on a repository on GitHub too.</p>" : `${connectSays(s, c.target)}<p class="note">The project shows up here a few seconds after that.</p>`}</div>`, ""],
};
function asks(s, ui, c) {
  const [inside, foot] = ASKS[c.said.needs](s, c);
  return c.said.needs === "terminal" ? [inside, ""] : [`${which(c)}${inside}${rewrites(c)}`, `${c.at === "saves" ? "" : other(c)}${foot}`];
}

const open = (c, kind = "solid") => button(`Open ${nameOf(c)}`, "connectOpen", { kind });
/** Whether its page stands behind the sheet. */
const isBehind = (ui, c) => ui.route.view === "p" && ui.route.a === c.of;
/** Where the person goes on from a project that is connected. Right after that, the next step is to ask for something. */
const onward = (s, ui, c) => (isBehind(ui, c) ? button("Done", "connectOpen", { kind: "solid" }) : c.fresh && s.projects.some((p) => p.id === c.of && may(p, "ask")) ? `${open(c, "")}${button("Ask for Something…", "connectAsk", { kind: "solid" })}` : open(c));
function plan(s, ui, c) {
  const { steps } = c.said, dots = (xs) => `<ul class="dots">${xs.map((x) => `<li>${inline(x)}</li>`).join("")}</ul>`, texts = (xs) => xs.map((x) => x.text);
  const will = steps.filter((x) => x.change), so = steps.filter((x) => !x.change && !x.note), going = c.at === "connects", done = isDone(c), check = checkOf(s, c);
  const last = c.tries ? [`Then it runs ${check ? `\`${check}\`` : "its tests"} once in its copy, to see whether that passes`] : [];
  return [`${which(c)}<section class="will" data-key="plan">${done ? "<p>SIA works on this project already. There is nothing to connect.</p>" : `<h3>What SIA Will Do</h3>${dots([...texts(will), ...last])}${going ? "" : rewrites(c)}`}${noted(s, steps.filter((x) => x.note).map((x) => x.text), ` class="note"`)}${done || c.of || going ? "" : `<p class="note">You can take it off SIA again on its own page. Nothing is deleted then.</p>`}</section>
    ${so.length ? disclose("connectSo", "What Is So Already", so.length, dots(texts(so))) : ""}${going ? waits(`SIA ${c.of ? "changes" : "connects"} ${nameOf(c)}…`) : ""}`,
  going ? button(c.of ? "Changing…" : "Connecting…", "connectNow", { kind: "solid", data: "disabled" }) : `${other(c)}${done ? open(c) : button(c.of ? "Change It" : "Connect", "connectNow", { kind: "solid" })}`];
}

/** What is known of the tests of a project that is connected. Right after it was connected, or another folder chosen for it (`keeps`), that is said too. */
const triesSay = (c) => `${c.keeps ? "SIA works from this folder now, and brings its work there. " : ""}${testsSay(c)}`;
function testsSay(c) {
  const name = nameOf(c), { fresh, tried } = c;
  if (c.at === "connected") return `${fresh ? `${name} is connected. It` : name} has no tests yet. ${UNTESTED}`;
  if (!tried) return fresh ? `${name} is connected.` : `SIA tries the tests of ${name}.`;
  if (tried.passed) return fresh ? `${name} is connected, and its tests pass.` : `The tests of ${name} pass.`;
  if (tried.passed === null) return `${fresh ? `${name} is connected. ` : ""}Not known yet whether ${fresh ? "its tests" : `the tests of ${name}`} pass.`;
  return fresh ? `${name} is connected, but its tests did not pass.` : `The tests of ${name} did not pass.`;
}
/** A project without tests: there is nothing to try. */
const untried = (s, ui, c) => [`${which(c)}<p>${triesSay(c)}</p><div class="acts">${button("Give It a Command…", "connectChange")}</div>`, onward(s, ui, c)];
/** SIA tries its tests once, and nobody has to wait for that. When they do not pass, the person repairs the project or changes the command, and goes on here. */
function tries(s, ui, c) {
  const check = checkOf(s, c), what = check ? `<code>${esc(check)}</code>` : "its tests";
  const change = button("Change the Command…", "connectChange"), top = `${which(c)}<p>${triesSay(c)}</p>`;
  if (!c.tried) return [`${top}${waits(`SIA now tries ${what} once on its copy.`, "This uses none of your plan. You do not have to wait for it.")}`, isBehind(ui, c) ? "" : onward(s, ui, c)];
  const { passed, says, notes = [] } = c.tried, [said, lines] = found(says);
  if (passed) return [`${top}<div class="note how">${said ? `<p>${said}</p>` : ""}${lines && `${lines}<p>A command that finds no tests can pass too. When these are not your tests, change the command.</p>`}</div><div class="acts">${change}</div>`, onward(s, ui, c)];
  const lost = !isRepo(c.target) && !isFolder(c.target), chooses = s.home?.chooser && lacksFolder(s, c);
  const how = lost ? `SIA does not know your folder of it, so a repair there does not reach its copy.${chooses ? " Choose the folder, and it does." : ""}` : repairSays(c.target, s.projects.find((p) => p.id === c.of)?.saves);
  return [`${top}${passed === null ? (said ? `<p>${said}</p>` : "") : `<p class="wrong" role="alert">${icon("failed")}<span>${said}</span></p>`}${lines}<div class="how">${noted(s, notes)}<p>${how}</p></div>`,
    `${c.target ? change : ""}${chooses ? button("Choose Its Folder…", "connectFolder") : ""}${button("Try Again", "connectAgain", { kind: "solid" })}`];
}

/** What a screen reader hears when the sheet went on. A question with a field is not among it, because the focus goes there. Neither is what went wrong: that is an
 *  alert, and stands alone. */
const TELLS = {
  looks: () => "SIA looks at your project.",
  asks: ({ said }) => (said.needs === "tests" ? "Does your project have tests?" : said.holds ? "SIA can save a first version of this folder. Nothing was changed yet. Read what goes in, and what stays out." : ""),
  saves: (c) => `SIA saves the first version of ${nameOf(c)}.`,
  plan: (c) => (isDone(c) ? "SIA works on this project already." : "SIA has a plan. Nothing was changed yet. Read what SIA will do."),
  connects: (c) => `SIA ${c.of ? "changes" : "connects"} ${nameOf(c)}.`,
  tries: triesSay,
  connected: triesSay,
};
/** The heading of the sheet: one that is connected already has its folder and its tests here. */
export const titleOf = (c) => (!c?.of || c.fresh ? "Connect a Project" : c.keeps ? `Your Folder of ${esc(c.of)}` : `The Tests of ${esc(c.of)}`);
/** What stands in the sheet, and its buttons. */
export function connecting(s, ui) {
  const c = ui.connect ?? begin(), [inside, foot] = { choose, looks, asks, refuses: asks, saves: asks, plan, connects: plan, tries, connected: untried }[c.at](s, ui, c);
  return [`<p class="sr" role="status" data-key="tells">${(ui.wrong?.at !== "connect" && TELLS[c.at]?.(c)) || ""}</p><div class="connect" data-key="at${c.at}${c.said?.needs ?? (c.of ? "" : c.from)}">${inside}${wrong(ui, "connect")}</div>`, foot];
}
