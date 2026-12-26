// Pure functions for the leader chat.
// The leader proposes an issue as a fenced block in its reply:
//   ```sia-proposal
//   {"kind": "order", "repo": "owner/name", "title": "…", "body": "…"}
//   ```
// The server turns each block into a card (server/chat.py); nothing is filed until the owner clicks.

export const TITLE_MAX = 200;

const FENCE = "```sia-proposal";
const block = () => /^```sia-proposal[ \t]*\n([\s\S]*?)\n```[ \t]*$/gm;

/** What to show while a reply streams in: cards being written are hidden. */
export function streamingText(raw) {
  let text = String(raw ?? "").replace(block(), "");
  const open = text.search(/(^|\n)```sia-proposal/);
  if (open >= 0) return { text: text.slice(0, open).trimEnd(), drafting: true };
  const tail = text.slice(text.lastIndexOf("\n") + 1);
  if (tail.startsWith("`") && FENCE.startsWith(tail)) text = text.slice(0, text.length - tail.length);
  return { text, drafting: false };
}
