// What a move sends to the console's server: one row for each. A move is allowed only where desk() names it in `can`.
import { orderRequest, siaCommand } from "./waiting.js";
import { nameOf } from "./work.js";

export const fail = (why, more) => {
  throw Object.assign(new Error(why), more);
};

const ofItem = (i, words) => ({ n: i.need.item.n, digest: i.need.item.digest, ...words });
const ofOrder = (i, words) => ({ order: i.label, digest: i.digest, ...words });

/** Lets work begin. A Run that stands part-way goes on, and `sia resume` takes no words; any other start is an approval of the Order. */
function start(i, { text }) {
  if (i.partWay === null) return ["order/approve", ofOrder(i, text && { note: text })];
  return text ? fail("SIA takes no words when a Run goes on. Send it without them.") : ["waiting/resume", { n: i.partWay }];
}
const drop = (i, { text }) => ["order/drop", ofOrder(i, text && { reason: text })];
const startSaid = (i, said) => (i.partWay === null ? said : `Work on ${nameOf(i)} goes on`);

/** An item that takes no answer in words wants a yes, the first of its choices, or a no with the reason. */
function answer(i, { text, reason }) {
  if (i.need.item.takes.includes("answer")) return ["waiting/answer", ofItem(i, { text })];
  if (reason !== undefined) return ["waiting/reject", ofItem(i, { reason })];
  return text === i.need.options[0] ? ["waiting/accept", ofItem(i)] : fail("SIA wants to know why you say no. Write the reason.");
}

/** Whether what is asked for here starts at once. If not, it only becomes an issue, which waits for a yes. */
const starts = (project, { later }) => !later && project.can.includes("later");

function ask(project, args) {
  const text = [(args.ask || args.title)?.trim(), args.doneWhen?.length && `Done when:\n${args.doneWhen.map((w) => `- ${w}`).join("\n")}`].filter(Boolean).join("\n\n");
  return ["waiting/order", { repo: project.place.id, where: project.place.where, title: args.title?.trim(), body: text, ...(starts(project, args) && { approve: true }) }];
}

/** Each move: the request it sends, as [endpoint, body], and what to tell the person. `of` is the issue, or the project of an "ask". */
const MOVES = {
  answer: [answer, (i) => `Answered ${nameOf(i)}`],
  accept: [start, (i) => startSaid(i, `${nameOf(i)} is up next`)],
  retry: [start, (i) => startSaid(i, `${nameOf(i)} is tried again`)],
  dismiss: [drop, (i) => `Dismissed ${nameOf(i)}`],
  drop: [drop, (i) => `Dropped ${nameOf(i)}`],
  hold: [(i) => ["order/hold", ofOrder(i)], (i) => `${nameOf(i)} is ${i.state === "working" ? "stopped, and " : ""}kept for later`],
  restore: [(i) => ["order/back", ofOrder(i)], (i) => `${nameOf(i)} is back, and ${i.from.who === "you" ? "kept for later" : "among the suggestions"}`],
  first: [(i) => ["order/first", ofOrder(i)], (i) => `${nameOf(i)} goes to the front`],
  ask: [ask, (project, args) => `It is ${starts(project, args) ? "up next" : "kept for later"}`],
  pause: [(_, { text }) => ["pause", { paused: true, ...(text && { why: text }) }], () => "Paused"],
  unpause: [() => ["pause", { paused: false }], () => "SIA starts new work again"],
};

/** The request of a move and what to say of it: { url, body, said }. Throws, in words for the person, when the server would refuse its texts. */
export function requestOf(name, of, args) {
  const [request, said] = MOVES[name];
  const [path, body] = request(of, args);
  const { error } = name === "ask" ? orderRequest(body, [{ ...of.place, name: of.name }]) : siaCommand(path.split("/").at(-1), body);
  return error ? fail(error) : { url: `/api/${path}`, body, said: said(of, args) };
}

export const isMove = (name) => Object.hasOwn(MOVES, name);
