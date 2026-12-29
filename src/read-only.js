// The page on a server that has only the data file (tools/serve.py). The state is made here then, and nothing can be done.
import { desk } from "./desk.js";

const VIEW_ONLY = "This address has SIA’s records and nothing else, so what waits for you and your issues are not known here. To decide something, open SIA on the computer that it runs on.";

/** The state from live.json alone. No list of issues is there, and no inbox: what is in work is known from the Runs. */
export function stateOfRecords(live, { visit, now }) {
  const at = live.generated_at, projects = (Array.isArray(live.agencies) ? live.agencies : []).map((id) => ({ id, repo: null, issues: null, at, error: null, whole: null, closedSince: null, approvals: null }));
  const s = desk({ issues: { at, home: null, runs: null, inbox: null, projects }, live, inbox: { items: null, handedUp: null, error: null, at: null }, home: { places: [], about: {}, goalRepo: null }, visit, now });
  return { ...s, home: { ...s.home, viewOnly: VIEW_ONLY }, meters: null };
}
