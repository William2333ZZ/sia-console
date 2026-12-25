// The page on a server that has only the data file (tools/serve.py). The state is made here then, and nothing can be done.
import { desk } from "./desk.js";

const VIEW_ONLY = "This address has SIA’s records and nothing else, so what waits for you and your issues are not known here. To decide something, open SIA on the computer that it runs on.";

/** The state from live.json alone. No list of issues is there, and no inbox: what is in work is known from the Runs. */
export function stateOf(live, { visit, now }) {
  const at = live.generated_at, projects = (Array.isArray(live.agencies) ? live.agencies : []).map((id) => ({ id, repo: null, issues: null, at, error: null, whole: null, closedSince: null, approvals: null }));
  const s = desk({ issues: { at, home: null, runs: null, inbox: null, projects }, live, inbox: { items: null, handedUp: null, error: null, at: null }, home: { places: [], about: {}, goalRepo: null, serial: false }, visit, now });
  return { ...s, home: { ...s.home, viewOnly: VIEW_ONLY } };
}

/** The page's way to the state: the server's own answer, or, where the server refuses every request but reading, the one made here. */
export function fallback(ask) {
  let refuses = false;
  return async (url, options) => {
    if (url !== "/api/desk") return ask(url, options);
    if (!refuses) {
      const res = await ask(url, options);
      if (res.status !== 405) return res;
      refuses = true;
    }
    const res = await ask("./data/live.json", { waits: true });
    return res.ok ? Response.json(stateOf(await res.json(), { visit: options.body.visit, now: Date.now() })) : Response.json({ error: "SIA’s records are not there yet." }, { status: res.status });
  };
}
