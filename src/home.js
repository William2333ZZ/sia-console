// Pure functions for Home: what the factory is doing in a line and in numbers, and the first steps for someone who has no Runs yet.
// Both say only what the data file, the "Waiting on you" list and the chat tell; anything else is said to be unknown.
import { NO_DELIVERY, harnessLabel, versionText } from "./model.js";
import { lineOfRun, runOnLine } from "./runs.js";
import { needsFigure } from "./waiting.js";

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** What is paused, and what that means. */
export const pausedWhy = (p) => (p.key === "picking" ? "Picking is paused, so SIA does not choose new work by itself." : `${harnessLabel(p.key)} is paused, so it takes no new work.`);

/** What the records give as reasons for no work: pauses, then a plan that is nearly used up. */
export function idleReasons(vm) {
  const plans = vm.capacities
    .filter((c) => c.level === "critical") // never an old reading
    .map((c) => `${c.harnessLabel} has used ${c.tokens ? "today's token limit" : `${c.percent}% of its plan`}${c.resetsAt ? ` (resets ${c.resetsAt})` : ""}.`);
  return [...vm.paused.map(pausedWhy), ...plans];
}

/**
 * The numbers that the menu, Home and Factory share, so that no two pages count differently. null: not known now, which is never
 * said as 0. Who works is only told of data that is read and not stale; `needs` is needsSummary's.
 */
export function figures(vm, needs) {
  const heard = vm !== null && vm.source.contact === "live" && vm.age?.level !== "stale" && vm.records !== "unreadable";
  return {
    busy: heard && vm.seatsKnown ? `${vm.seatBusy}/${vm.seatTotal}` : null,
    inFlight: heard ? vm.runs.filter((r) => r.state === "running").length : null,
    waiting: needsFigure(needs),
    version: vm?.version === null || vm?.version === undefined ? null : versionText(vm.version),
  };
}

const START_AGAIN = "Run the command that opened this page again: it gets a new link. Then close this tab.";
const TRY_AGAIN = "The page tries again every few seconds. If this stays, tell whoever runs it."; // on the read-only page, whose visitors cannot start it

/**
 * The one line on Home: { tone: "on" | "wait" | "idle" | "off", text, why }.
 * First what cannot be known: no contact, records or settings not read. Only after that what the factory does.
 * `panel` is the "Waiting on you" list, or null before there is one: it knows the home, and which Runs have all their answers.
 */
export function factoryNow(vm, panel = null) {
  const { kind, contact, serverDown, reason } = vm.source;
  const off = (text, ...why) => ({ tone: "off", text, why: why.filter(Boolean).join(" ") });
  const gone = panel ? START_AGAIN : TRY_AGAIN;
  if (contact === "lost") {
    const last = `The pages show what was read last${vm.asOf ? `, from ${vm.asOf}` : ""}.`;
    return serverDown ? off("The console lost its server", gone, last) : off("The console cannot read the factory's data", `Now: ${reason}.`, last);
  }
  if (kind !== "live") {
    const shown = "There is no data to show.";
    if (contact === "absent" && panel) return off("Reading your factory's records", "This takes a few seconds after the start. If it stays, the terminal npm start runs in says why.");
    if (contact === "absent") return off("No factory connected yet", shown);
    return serverDown ? off("The server does not answer", gone, shown) : off("The factory's data cannot be read", `Now: ${reason}.`, shown);
  }
  if (vm.records === "unreadable") return off("What SIA is doing is unknown", "Its records could not be read, so nothing here says whether it works or how much it has done.");
  if (vm.records === "none") return { tone: "idle", text: "SIA has no records yet", why: "Nothing has happened in this home so far." };
  if (!vm.seatsKnown) return off("SIA's Seats are unknown", "Its settings are missing or cannot be read.");
  const { busy, total, idleText } = vm.work;
  if (vm.age?.level === "stale") return { tone: "off", text: `Last heard from ${vm.age.text} ago`, why: `${busy.length ? `${busy.length} of ${plural(total, "Seat")} worked then` : "No Seat was working then"}. The pages show that moment, not the present.` };
  if (busy.length) {
    const first = busy[0];
    const what = [first.item === null ? "" : `#${first.item}`, first.title].filter(Boolean).join(" ");
    return { tone: "on", text: `Working: ${busy.length} of ${plural(total, "Seat")} busy`, why: `${first.seat}${first.stationLabel ? ` · ${first.stationLabel}` : ""}${what ? ` · ${what}` : ""}` };
  }
  const waiting = vm.runs.filter((r) => r.state === "waiting");
  const asking = waiting.filter((r) => !panel?.runs.some((a) => a.id === r.id && a.why === "answered")).length;
  if (asking) return { tone: "wait", text: `Waiting: ${plural(asking, "Run needs", "Runs need")} a decision`, why: "No other work is going on." };
  if (waiting.length) return { tone: "wait", text: `Answered: ${plural(waiting.length, "Run")} can go on`, why: waiting.length === 1 ? "All its answers are in. Needs you says how it goes on." : "All their answers are in. Needs you says how they go on." };
  if (!total) return { tone: "idle", text: "Idle: SIA has no Seats", why: "A Seat is room for one Run at a time. SIA's own settings say how many there are." };
  if (vm.runsTotal === 0 && !vm.runs.length) return { tone: "idle", text: "Idle", why: "No Run has started yet." };
  const reasons = idleReasons(vm);
  return { tone: "idle", text: idleText ? `Idle for ${idleText}` : "Idle", why: reasons.length ? reasons.join(" ") : vm.ordersOpen === 0 ? `No Order is open, so there is nothing to do.${vm.scripted ? "" : " Place one and approve it."}` : "The records give no reason: there may be no approved Order, or SIA may not be running." };
}

/**
 * The home's first Run told from its record, for somebody who has just seen it: { run, cells, says, next }. `next` is what to do now:
 * { title, steps: [{ text, command, link }] }. null when there is any other Run, or this one is not over, or the data does not have its
 * Line. A Run that failed before its work began was on no Line, so it has no `cells`.
 */
export function firstRun(vm, { program = null, sia = null, leader = true } = {}) {
  if (vm?.source.contact !== "live" || vm.runsTotal !== 1) return null;
  const run = vm.runs.find((r) => r.state === "succeeded" || r.state === "failed");
  const line = run && lineOfRun(run, vm.lines);
  if (!run || !vm.lines || (!line && run.line !== "")) return null;
  const cells = line ? runOnLine(run, line).cells : [];
  const failed = run.state === "failed";
  const took = run.totalText ? ` in ${run.totalText}` : "";
  const keeper = vm.lines?.some((l) => l.keeper) ? " For SIA's own work, the keeper may do that for you." : "";
  const order = `${leader ? "Tell the leader below what you want next." : "Write your next Order on Needs you."} Nothing runs before you approve it.${keeper}`;
  const next = vm.scripted
    ? {
        title: "Now a project of your own",
        steps: [
          {
            text: `This home is SIA's demo. Its two agents give fixed answers, so a new Order here would not do what you ask; the rest was the real SIA.\nFor real work, run this in a terminal${program ? "" : ", in your clone of SIA"}. SIA asks one question at a time and makes a home for your project. It needs Claude Code.`,
            command: `${program ?? "bin/sia"} start <your project's folder>`,
          },
        ],
      }
    : run.toMerge
      ? {
          title: `Merge ${run.toMerge.name}`,
          steps: [{ text: "Read the change and merge it. SIA leaves that to you, and its records do not say whether you have.", command: "", link: run.toMerge }, { text: order, command: "" }],
        }
      : {
          title: failed ? "What to do now" : "Your next Order",
          steps: [run.noDelivery ? "" : run.result, failed ? "When that is settled, approve the Order again, or file a new one." : order].filter(Boolean).map((text) => ({ text, command: sia && /\bsia status\b/.test(text) ? `${sia} status` : "" })),
        };
  const says = failed
    ? line ? "SIA took its first Order this far. Then the Run failed." : "SIA's first Run failed before its work began."
    : run.noDelivery ? [NO_DELIVERY[run.noDelivery].home, run.result].filter(Boolean).join(" ")
    : run.toMerge ? `SIA took one Order from request to ${run.toMerge.name}${took}. Merging it is your step.`
    : cells.some((c) => c.id === "land" && c.state === "done") ? `SIA took one Order from request to delivery${took}.`
    : `SIA's first Run succeeded${took}.`;
  return {
    run,
    cells: cells.map((c, i) => (i === 0 && run.title ? { ...c, does: run.title } : c)),
    says,
    next,
  };
}

/** How a project is connected: { text, command }. `inHome`: the home keeps its Orders itself. */
export const connectProject = (inHome) =>
  inHome
    ? { text: "In a terminal, name the folder of your project. SIA asks for the command that tests it.", command: "sia start <your project's folder>" }
    : { text: "In a terminal, name the repository of your project and the command that tests it.", command: 'sia project onboard <owner>/<repo> --check "<test command>"' };

/**
 * The first steps, or null when there is nothing to guide. They are for a factory that never ran: there is no data file yet, or the
 * records say that no Run has started. A factory that was seen before, or whose data or Run count cannot be read, is not a first use.
 * Each step: { id, title, state: "done" | "next" | "todo", text, command }. The first step that is not done is "next".
 * What cannot be told from here is never marked done: approving, for one, is seen only by the Run it starts.
 */
export function firstSteps({ vm, waiting, chat }) {
  if (!vm || waiting.available === null || chat.available === null) return null;
  const live = vm.source.contact === "live";
  const neverRan = live && !vm.runs.length && (vm.runsTotal === 0 || vm.records === "none");
  if (vm.source.contact !== "absent" && !neverRan) return null;
  const stale = vm.age?.level === "stale";
  const d = waiting.data;
  const inboxError = d?.inbox?.error ?? "";
  const inHome = d?.home.local ?? true;
  const filed = (inHome && vm.ordersOpened > 0) || chat.messages.some((m) => m.proposals?.some((p) => p.kind === "order" && p.status === "filed"));
  const connect = !d
    ? "Known once the console runs with npm start."
    : d.setup
      ? d.setup.text
      : inboxError
        ? `SIA did not answer: ${inboxError}`
        : !live
          ? `SIA answers, but its records are not here yet (${vm.source.reason || "unknown reason"}). npm start reads them every few seconds; if this stays, the terminal it runs in says why.`
          : stale
            ? `SIA answers, but its records here are ${vm.age.text} old. npm start reads them every few seconds; the terminal it runs in says why it does not.`
            : "SIA answers.";
  const write = chat.leader === false
    ? "Write it on the Needs you page, under Place an Order."
    : `Write it in the box above. The leader makes an Order card, and you click ${inHome ? "File Order" : "File on GitHub"}.`;
  const steps = [
    { id: "open", title: "Open the console", done: waiting.available === true && !waiting.lost, text: waiting.available && !waiting.lost ? "The local server is running." : "In the console's folder, run this and open the link it prints.", command: "npm start -- --home ~/sia-home" },
    { id: "connect", title: "Connect your factory", done: Boolean(d) && !d.setup && !inboxError && live && !stale, text: connect, command: d?.setup?.command ?? "" },
    {
      id: "project",
      title: "Add a project",
      done: live && vm.projects.length > 0,
      ...connectProject(inHome),
      ...(live && vm.projects.length ? { text: `Registered: ${vm.projects.join(", ")}.` } : {}),
    },
    { id: "order", title: "Say what you want done", done: filed, text: filed ? "An Order is filed." : write, command: "" },
    { id: "approve", title: "Approve it and watch the first Run", done: false, text: "The console never approves an Order; you do, in a terminal. Nothing runs before that. While sia serve works on it, the Run shows up in Factory.", command: "sia approve <number> && sia serve" },
  ];
  const next = steps.findIndex((s) => !s.done);
  return steps.map(({ done, command, ...s }, i) => ({ ...s, state: done ? "done" : i === next ? "next" : "todo", command: done ? "" : command }));
}
