// The sheet that connects a project, and the one value that says where it stands (docs/design.md, "Connecting a project").
import { ago, button, esc, icon, inline, typed } from "./parts.js";
import { sia } from "./buttons.js";
import { connectSays, disclose, wrong } from "./views.js";
import { REPO, isFolder, onboard, shellWord } from "./waiting.js";

/** Whether the home has its issues on GitHub. There a project is a repository, and else it is a folder. */
export const onGitHub = (s) => s.home?.local === false;
/** The project that somebody means with this: a folder as it stands there, and a repository as owner/name, also from its address. */
const meant = (text, t = text.trim()) => (isFolder(t) ? t : t.replace(/^(https?:\/\/)?(www\.)?github\.com\//i, "").replace(/\/+$/, "").replace(/\.git$/, ""));

/** The start with a project, or with none yet. What was answered for another one does not come along. */
export const begin = (target = "") => ({ target, gave: { name: "", check: "", same: false }, at: "choose", said: null, tried: null });
/** What the server is asked with. */
export const given = ({ target, gave }) => ({ target: meant(target), name: gave.name.trim(), check: gave.check.trim(), same: gave.same });
/** SIA said this: it asks for something, or refuses what it was given for that, or says why not and the person chooses again, or it has a plan. */
export const heard = (c, said) => ({ ...c, at: said.needs ? (c.gave[said.needs] ? "refuses" : "asks") : said.says ? "choose" : "plan", said });
/** SIA said nothing, and this is why. */
export const unheard = (c, says) => heard(c, { name: "", repo: "", connected: false, steps: [], needs: "", says });
/** From the plan back to a field, with what the person wrote in it. */
export const rewrite = (c, needs) => ({ ...c, at: "asks", said: { ...c.said, needs, says: "" } });
/** The answer "it is another project" to the question whether it is the same one. Then it needs a name of its own. */
export const another = (c) => ({ ...c, said: { ...c.said, needs: "name" } });
/** Whether SIA works on it already, so that there is nothing to do. */
export const isDone = ({ said }) => Boolean(said?.connected) && !said.steps.some((x) => x.change);
/** Whether the page can do no more for it, so that the next one begins anew. */
export const isOver = (c) => isDone(c) || c.at === "tries" || ["public", "terminal"].includes(c.said?.needs);

const MOST = 30;
const other = () => button("Choose Another", "connectOther");
const goOn = (label, off = false) => button(label, "connectLook", { kind: "solid", data: off ? "disabled" : "" });
/** The one field of the sheet. Return in it is its button. */
const field = (name, value, label, like, why = "") => `<div class="given" data-key="${name}"><label for="connectfield">${label}</label><input id="connectfield" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" data-in="${name}" data-enter="connectLook" data-value="${esc(value)}" value="${esc(value)}" placeholder="${like}">${why && `<p class="note">${why}</p>`}</div>`;
const waits = (text, more = "") => `<div class="writes" role="status"><p class="note">${icon("working")} ${text}</p>${more && `<p class="note">${more}</p>`}</div>`;
const refused = ({ said }) => (said?.says ? `<p class="wrong" role="alert">${icon("failed")}<span>${inline(said.says)}</span></p>` : "");
/** Which project this is about: its name, and where it is. */
function which({ target, said }) {
  const name = said?.name || target.split("/").filter(Boolean).at(-1), at = isFolder(target) ? target : said?.repo || target;
  return `<div class="pick which" data-key="which">${icon("projects")}<span><b>${esc(name)}</b><small>${esc(at)}</small></span></div>`;
}

function repositories(s, ui, { target }) {
  if (!ui.repositories) return waits("Reading your repositories…");
  const { all, why } = ui.repositories, name = meant(target), words = name.toLowerCase().split(/\s+/), fit = all.filter((r) => words.every((w) => r.name.toLowerCase().includes(w)));
  const row = (r, t = ago(s, r.changed)) => `<li data-key="r${esc(r.name)}"><button type="button" class="pick" data-do="connectPick" data-repo="${esc(r.name)}">${icon(r.private ? "lock" : "projects")}<span>${esc(r.name)}<small>${r.private ? "Private. " : ""}${t && `Changed ${t}`}</small></span></button></li>`;
  if (why) return `<p class="wrong" role="alert">${icon("failed")}<span>${inline(why)} You can still write owner/name.</span></p>`;
  if (!fit.length && REPO.test(name)) return `<p class="none">That one is not in your list. SIA looks for it on GitHub.</p>`;
  if (!fit.length) return `<p class="none">${all.length ? "None of your repositories has that in its name." : "You have no repository that SIA does not know yet."} For one of somebody else, write owner/name.</p>`;
  return `<ul class="picks" aria-label="Your repositories">${fit.slice(0, MOST).map((r) => row(r)).join("")}</ul>${fit.length > MOST ? `<p class="note">${fit.length - MOST} more. Write a part of its name.</p>` : ""}`;
}

/** Which project it is. */
function choose(s, ui, c) {
  const again = c.target && c.said ? button("Try Again", "connectLook") : "";
  if (onGitHub(s)) return [`${field("connectTarget", c.target, "Your project’s repository", "Find one, or write owner/name")}${refused(c)}${repositories(s, ui, c)}`, goOn("Continue", !REPO.test(meant(c.target)))];
  const says = "<p>Choose the folder of your project. SIA says what it will do before it changes anything.</p>";
  if (!s.home?.chooser) return [`<div class="invite">${says}</div>${field("connectTarget", c.target, "The path of the folder", "/home/ann/my-app")}${refused(c)}`, goOn("Continue", !c.target.trim())];
  return [again ? `${which(c)}${refused(c)}` : `<div class="invite">${says}</div>`, `${again}${button(again ? "Choose Another…" : "Choose a Folder…", "connectFolder", { kind: "solid" })}`];
}

const looks = (s, ui, c) => [`${which(c)}${waits("SIA looks at your project…", isFolder(c.target) ? "Your computer may ask whether this folder may be read. Say yes there." : "For a repository on GitHub this can take some seconds.")}`, other()];

const open = ({ said: { name } }, kind = "solid") => button(`Open ${esc(name)}`, "connectOpen", { kind });
const checkField = (c) => field("connectCheck", c.gave.check, "The command that runs its tests", "npm test", "SIA merges nothing until this command passes.");
const says = (c) => (c.said.says ? `<p>${inline(c.said.says)}</p>` : "");
/** What SIA says above a field: what it asks for, or why what the person gave does not do. */
const about = (c) => (c.at === "refuses" ? refused(c) : says(c));
const ASKS = {
  check: (s, c) => [`${about(c)}${checkField(c)}`, goOn("Continue", !c.gave.check.trim())],
  name: (s, c) => [`${about(c)}${field("connectName", c.gave.name, "Another name for this project", "my-app-2")}`, goOn("Continue", !c.gave.name.trim())],
  same: (s, c) => [`${says(c)}<div class="choices"><button type="button" class="choice no" data-do="connectSame"><b>It Is the Same Project</b></button><button type="button" class="choice no" data-do="connectAnother"><b>It Is Another Project</b><small>Then it needs a name of its own.</small></button></div>`, ""],
  commit: (s, c) => [`${says(c)}${c.said.command ? `<div><p>Type this in a terminal, and then look again:</p>${typed(c.said.command)}</div>` : ""}`, goOn("Look Again")],
  // With this word everyone may read what SIA writes there. So the person types it, and no button says it for them.
  public: (s, c) => [`<section class="verdict closed care" data-key="public">${icon("question")}<div><h2>Everyone Can Read This Repository</h2><p>${inline(c.said.says)}</p><p>Type this in a terminal to say that they may:</p>${typed(sia(s, [...onboard(given(c), { local: false }).args, "--public"].map(shellWord).join(" ")))}<p>The project shows up here a few seconds after that.</p></div></section>`, ""],
  terminal: (s, c) => [`<div class="invite">${says(c)}${connectSays(s)}<p class="note">The project shows up here a few seconds after that.</p></div>`, ""],
};
function asks(s, ui, c) {
  const [inside, foot] = ASKS[c.said.needs](s, c);
  return c.said.needs === "terminal" ? [inside, ""] : [`${which(c)}${inside}`, `${other()}${foot}`];
}

/** A note of SIA's. A command in it has a line of its own that begins with four spaces, and is read and copied as one. */
const note = (text) => text.split(/\n {4}(.+)/).map((x, k) => (k % 2 ? typed(x) : x.trim() && `<p class="note">${inline(x.trim())}</p>`)).join("");
const REWRITES = { check: "Change the Command", name: "Change the Name" };
function plan(s, ui, c) {
  const { steps, name } = c.said, all = (xs, of = (x) => x.text) => `<ul class="dots">${xs.map((x) => `<li>${inline(of(x))}</li>`).join("")}</ul>`;
  const will = steps.filter((x) => x.change), so = steps.filter((x) => !x.change && !x.note), back = will.filter((x) => x.undo), going = c.at === "connects";
  const gave = Object.keys(REWRITES).filter((needs) => c.gave[needs]).map((needs) => button(REWRITES[needs], "connectRewrite", { kind: "plain", data: `data-needs="${needs}"` })).join("");
  return [`${which(c)}<section class="will" data-key="plan">${isDone(c) ? "<p>SIA works on this project already. There is nothing to connect.</p>" : `<h3>What SIA Will Do</h3>${all(will)}${gave && !going ? `<div class="acts">${gave}</div>` : ""}`}${steps.filter((x) => x.note).map((x) => note(x.text)).join("")}</section>
    ${so.length ? disclose("connectSo", "What Is So Already", so.length, all(so)) : ""}${back.length ? disclose("connectBack", "How to Take It Back", "", all(back, (x) => x.undo.replace(/^Undo: /, ""))) : ""}${going ? waits(`SIA ${c.tried ? "changes" : "connects"} ${esc(name)}…`) : ""}`,
  going ? button(c.tried ? "Changing…" : "Connecting…", "connectNow", { kind: "solid", data: "disabled" }) : `${other()}${isDone(c) ? open(c) : button(c.tried ? "Change It" : "Connect", "connectNow", { kind: "solid" })}`];
}

/** The project is connected, and SIA tries its tests once. Nobody has to wait for that. When they do not pass, the command can be changed here. */
function tries(s, ui, c) {
  const name = esc(c.said.name), { check } = c.tried ?? given(c), what = check ? `<code>${esc(check)}</code>` : "its tests", tells = (text) => `<p role="status">${name} is connected${text}</p>`;
  if (!c.tried) return [`${which(c)}${tells(".")}${waits(`SIA now tries ${what} once on its copy.`, "This uses none of your plan. You do not have to wait for it.")}`, open(c)];
  const { passed, says } = c.tried;
  if (passed) return [`${which(c)}${tells(", and its tests pass.")}`, open(c)];
  if (passed === null) return [`${which(c)}${tells(". Not known yet whether its tests pass.")}<p>${inline(says)}</p>`, open(c)];
  return [`${which(c)}${tells(", but its tests did not pass.")}${refused({ said: { says } })}${checkField(c)}`, `${open(c, "")}${goOn("Continue", !c.gave.check.trim() || c.gave.check.trim() === check)}`];
}

/** What stands in the sheet, and its buttons. */
export function connecting(s, ui) {
  const c = ui.connect ?? begin(), [inside, foot] = { choose, looks, asks, refuses: asks, plan, connects: plan, tries }[c.at](s, ui, c);
  return [`<div class="connect" data-key="at${c.at}${c.said?.needs ?? ""}">${inside}${wrong(ui, "connect")}</div>`, foot];
}
