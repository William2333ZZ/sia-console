// Pure functions for Home: one line on what the factory is doing, and the first steps for someone who has no Runs yet.
// Both say only what the data file, the "Waiting on you" list and the chat tell; anything else is said to be unknown.
import { harnessLabel } from "./model.js";

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** What the records give as reasons for no work: pauses, then a plan that is nearly used up. */
function idleReasons(vm) {
  const paused = vm.paused.map((p) => (p.key === "picking" ? "Picking is paused, so SIA does not choose new work by itself." : `${harnessLabel(p.key)} is paused, so it takes no new work.`));
  const plans = vm.capacities
    .filter((c) => c.level === "critical")
    .map((c) => `${c.harnessLabel} has used ${c.tokens ? "today's token limit" : `${c.percent}% of its plan`}${c.resetsAt ? ` (resets ${c.resetsAt})` : ""}.`);
  return [...paused, ...plans];
}

/** The one line on Home: { tone: "on" | "wait" | "idle" | "off", text, why }. */
export function factoryNow(vm) {
  if (vm.source.kind !== "live") return { tone: "off", text: "No factory connected yet", why: vm.source.kind === "sample" ? "The other pages show sample data, not your factory." : "There is no data to show." };
  const { busy, waiting, total, idleText } = vm.work;
  if (vm.age?.level === "stale") return { tone: "off", text: `Last heard from ${vm.age.text} ago`, why: `${busy.length ? `${busy.length} of ${plural(total, "Seat")} worked then` : "No Seat was working then"}. The pages show that moment, not the present.` };
  if (busy.length) {
    const first = busy[0];
    const what = [first.item === null ? "" : `#${first.item}`, first.title].filter(Boolean).join(" ");
    return { tone: "on", text: `Working: ${busy.length} of ${plural(total, "Seat")} busy`, why: `${first.seat}${first.stationLabel ? ` · ${first.stationLabel}` : ""}${what ? ` · ${what}` : ""}` };
  }
  if (waiting) return { tone: "wait", text: `Waiting: ${plural(waiting, "Run needs", "Runs need")} a decision`, why: "No other work is going on." };
  if (!total) return { tone: "idle", text: "Idle: SIA has no Seats", why: "A Seat is room for one Run at a time. SIA's own settings say how many there are." };
  if (vm.runsTotal === 0 && !vm.runs.length) return { tone: "idle", text: "Idle", why: "No Run has started yet." };
  const reasons = idleReasons(vm);
  return { tone: "idle", text: idleText ? `Idle for ${idleText}` : "Idle", why: reasons.length ? reasons.join(" ") : "The records give no reason: there may be no approved Order, or SIA may not be running." };
}

/**
 * The first steps, or null when there is nothing to guide: a Run exists, or it is not known yet what is set up.
 * Each step: { id, title, state: "done" | "next" | "todo", text, command }. The first step that is not done is "next".
 * What cannot be told from here is never marked done: approving, for one, is seen only by the Run it starts.
 */
export function firstSteps({ vm, waiting, chat }) {
  if (!vm || waiting.available === null || chat.available === null) return null;
  const live = vm.source.kind === "live";
  if (live && (vm.runsTotal > 0 || vm.runs.length > 0)) return null;
  const d = waiting.data;
  const missing = d?.missing ?? [];
  const inboxError = d?.inbox?.error ?? "";
  const filed = chat.messages.some((m) => m.proposals?.some((p) => p.kind === "order" && p.status === "filed"));
  const connect = !d
    ? "Known once the console runs with npm start."
    : missing.length
      ? `Add ${missing.join(" and ")} to ${d.configFile}, then restart npm start. The Needs you page shows an example of each.`
      : inboxError
        ? `SIA did not answer: ${inboxError}`
        : !live
          ? `SIA answers, but its records are not here yet (${vm.source.reason || "unknown reason"}). npm start reads them every few seconds; if this stays, the terminal it runs in says why.`
          : "SIA answers, and its records are read.";
  const steps = [
    { id: "open", title: "Open the console", done: waiting.available === true, text: waiting.available ? "The local server is running." : "In the console's folder, run this and open the address it prints.", command: "npm start" },
    { id: "connect", title: "Connect your factory", done: Boolean(d) && !missing.length && !inboxError && live, text: connect, command: "" },
    { id: "project", title: "Add a project", done: live && vm.projects.length > 0, text: live && vm.projects.length ? `Registered: ${vm.projects.join(", ")}.` : "In a terminal, name the folder of your project and the command that tests it.", command: 'sia project onboard <folder> --check "<test command>"' },
    { id: "order", title: "Say what you want done", done: filed, text: filed ? "You filed an Order from this chat." : "Write it in the box above. The leader makes an Order card, and you click File on GitHub.", command: "" },
    { id: "approve", title: "Approve it and watch the first Run", done: false, text: "The console never approves an Order; you do, in a terminal. While sia serve runs, the work then shows up in Factory.", command: "sia approve <number>" },
  ];
  const next = steps.findIndex((s) => !s.done);
  return steps.map(({ done, command, ...s }, i) => ({ ...s, state: done ? "done" : i === next ? "next" : "todo", command: done ? "" : command }));
}
