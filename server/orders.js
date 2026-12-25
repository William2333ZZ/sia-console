// The person's moves on an Order, and what SIA's program for this home knows of them. The commands themselves are built in siaCommand().
import { readFileSync, realpathSync, statSync } from "node:fs";
import { join } from "node:path";
import { orderName } from "../src/issues.js";
import { runSia } from "./sia.js";

/** Whether the page may approve an Order. The owner has not said yes to it yet, so an approval is typed in a terminal. */
export const MAY_APPROVE = false;

const KNOWS = ["drop", "hold", "back", "first"];
const AGAIN_MS = 10 * 1000;
const NO_APPROVAL = "This page does not approve Orders. Nothing was sent.";
const TOO_OLD = "This SIA is too old for that. Nothing was sent. Switch the home to a newer Kernel first.";

const orElse = (read) => {
  try {
    return read();
  } catch {
    return null;
  }
};

/**
 * Returns { able, problem }.
 *   able(bin)                    whether SIA's program knows the moves on an Order, the pause and a note with an approval, which came to it
 *                                together. The program is asked once, and again when another Kernel answers for this home
 *   problem(action, body, known) why a move on an Order cannot count, or null. `known`: { bin, queues }
 */
export function orderMoves({ home, env, lists, mayApprove, now = Date.now, run = runSia }) {
  let asked = { kernel: null, until: 0, answer: null };

  function able(bin) {
    // bin/sia hands each command to the Kernel that this file names; without one it is the code beside it
    const kernel = JSON.stringify([bin, orElse(() => readFileSync(join(home, "kernel/kernels/current.json"), "utf8")), orElse(() => statSync(join(realpathSync(bin), "../../kernel/cli.py")).mtimeMs)]);
    if (kernel === asked.kernel && now() < asked.until) return asked.answer;
    const mine = (asked = { kernel, until: Infinity, answer: null });
    mine.answer = run({ bin, home, args: ["order", "--help"], env }).then(
      (help) => KNOWS.every((word) => new RegExp(`\\b${word}\\b`).test(help)),
      () => ((mine.until = now() + AGAIN_MS), false),
    );
    return mine.answer;
  }

  async function problem(action, { order, digest, note, paused }, { bin, queues }) {
    if (action === "approve" && !mayApprove) return NO_APPROVAL;
    const always = paused === false || (action === "approve" && !note);
    if (!always && !(await able(bin))) return TOO_OLD;
    if (action === "pause") return null;
    const number = Number(order.split("#")[1]);
    const queue = queues.find((q) => orderName(q, number) === order);
    if (!queue) return `This home has no queue for ${order}. Nothing was sent.`;
    let shown;
    try {
      shown = await lists.digestNow(queue, number);
    } catch (e) {
      // The text matters to what is begun. What only stops work must not wait for GitHub
      return ["drop", "hold"].includes(action) ? null : `${order} could not be read again: ${e.message}. Nothing was sent.`;
    }
    if (shown === null) return `${order} is not there any more. Nothing was sent.`;
    return shown === digest ? null : `${order} is not what this page showed. Nothing was sent; read it again.`;
  }

  return { able, problem };
}
