// Pure functions for the leader chat, shared by the page and the local server.
// The leader proposes an issue as a fenced block in its reply:
//   ```sia-proposal
//   {"kind": "order", "repo": "owner/name", "title": "…", "body": "…"}
//   ```
// The server turns each block into a card; nothing is filed until the owner clicks.

/** Which kind of card goes to the goal repository, which to a place for Orders, and with which labels. The leader does not choose them. */
export const PROPOSAL_KINDS = {
  note: { label: "Note for leader", target: "goal", labels: ["from-owner"] },
  goal: { label: "Goal change", target: "goal", labels: ["from-owner"] },
  order: { label: "Order", target: "order", labels: [] },
};
export const TITLE_MAX = 200;
const BODY_MAX = 20000;

const FENCE = "```sia-proposal";
const block = () => /^```sia-proposal[ \t]*\n([\s\S]*?)\n```[ \t]*$/gm;
const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

function checkCard(raw, { goalRepo, places }) {
  let card;
  try {
    card = JSON.parse(raw);
  } catch {
    return { status: "invalid", reason: "the card is not valid JSON" };
  }
  if (!isObj(card)) return { status: "invalid", reason: "the card is not an object" };
  const kind = Object.hasOwn(PROPOSAL_KINDS, card.kind) ? PROPOSAL_KINDS[card.kind] : null;
  const title = typeof card.title === "string" ? card.title.trim() : "";
  const body = typeof card.body === "string" ? card.body.trim() : "";
  const seen = { kind: String(card.kind ?? ""), title, body };
  const bad = (reason) => ({ ...seen, status: "invalid", reason });
  if (!kind) return bad(`unknown card kind: ${seen.kind || "(empty)"}`);
  if (!title) return bad("no title");
  if (/[\r\n]/.test(title)) return bad("the title has a line break");
  if (title.length > TITLE_MAX) return bad(`the title is longer than ${TITLE_MAX} characters`);
  if (!body) return bad("no body");
  if (body.length > BODY_MAX) return bad(`the body is longer than ${BODY_MAX} characters`);
  const target = { kind: seen.kind, title, body, status: "open" };
  if (kind.target === "goal") return goalRepo ? { ...target, repo: goalRepo, where: goalRepo, labels: [...kind.labels] } : bad("this home has no goal repository");
  const repo = typeof card.repo === "string" ? card.repo : "";
  const place = places.find((p) => p.id === repo);
  if (!place) return { ...bad(repo ? `repo ${repo} is not on the allowed list (allowed: ${places.map((p) => p.id).join(", ")})` : "an Order must name its repo"), repo };
  return { ...target, repo, where: place.where, labels: [...kind.labels, ...place.labels] };
}

/** Split a finished reply into the text shown to the owner and its proposal cards. */
export function parseReply(reply, targets) {
  const proposals = [];
  let text = String(reply ?? "").replace(block(), (_, raw) => {
    proposals.push(checkCard(raw, targets));
    return "";
  });
  const cut = text.search(/(^|\n)```sia-proposal/);
  if (cut >= 0) {
    proposals.push({ status: "invalid", reason: "the card is unfinished" });
    text = text.slice(0, cut);
  }
  return { text: text.replace(/\n{3,}/g, "\n\n").trim(), proposals };
}

/** What to show while a reply streams in: cards being written are hidden. */
export function streamingText(raw) {
  let text = String(raw ?? "").replace(block(), "");
  const open = text.search(/(^|\n)```sia-proposal/);
  if (open >= 0) return { text: text.slice(0, open).trimEnd(), drafting: true };
  const tail = text.slice(text.lastIndexOf("\n") + 1);
  if (tail.startsWith("`") && FENCE.startsWith(tail)) text = text.slice(0, text.length - tail.length);
  return { text, drafting: false };
}

/** Where a card is filed: a GitHub repository, or null for the SIA home itself. Cards written before homes had a say hold only `repo`. */
export const cardTarget = (card) => (card.where === undefined ? card.repo : card.where);

/** The page's chat state after one event of the server's reply stream (owner, delta, done). */
export function applyChatEvent(state, event) {
  if (event?.type === "owner") return { ...state, messages: [...state.messages, event.message] };
  if (event?.type === "delta") return { ...state, pending: { raw: (state.pending?.raw ?? "") + String(event.text ?? "") } };
  if (event?.type === "done") return { ...state, messages: [...state.messages, event.message], pending: null };
  return state;
}

/** Messages with one card replaced by the server's newer copy of it. */
export function replaceCard(messages, card) {
  return messages.map((m) => (m.proposals?.some((p) => p.id === card.id) ? { ...m, proposals: m.proposals.map((p) => (p.id === card.id ? card : p)) } : m));
}
