// What the browser keeps for the page from one start to the next. A start of the server can have a new address, and only cookies are
// the same on all of them. The browser also sends them to every other program on this computer, so nothing secret may be one: these are the
// look, whether the sidebar is shown, whether the page tells of what waits, and when the person was here.
const DAY = 864e5;
const AWAY = 30 * 60_000; // after that long a visit is over, and the next look is a new one

export const cookieIn = (cookies, name) => new RegExp(`(?:^|; )${name}=([\\w.-]+)(?:;|$)`).exec(cookies ?? "")?.[1] ?? null;
/** null takes the cookie away. */
export const cookieOf = (name, value) => `${name}=${value ?? ""}; Path=/; Max-Age=${value === null ? 0 : 31536000}; SameSite=Strict`;

/** "light" or "dark" when the person chose one, else "system". theme-init.js has the same rule, for the moment before the first paint. */
export const themeIn = (cookies) => { const v = cookieIn(cookies, "sia-theme"); return ["light", "dark"].includes(v) ? v : "system"; };

/** Whether the page tells the person of what waits while they do not see it: "on", "off", or "barred" where the browser does not let it. "open": off, and
 *  the person never said whether they want it. null: this browser has no notices. `lets` is Notification.permission, which each address of the page has for itself. */
export function tellIn(cookies, lets) {
  const said = cookieIn(cookies, "sia-tell");
  return lets === undefined ? null : lets === "denied" ? "barred" : said === null ? "open" : said === "on" && lets === "granted" ? "on" : "off";
}

/** The wishes among these, also those of an older page. What this one cannot read must not stop it. */
const wishesIn = (all) => all.filter((a) => typeof a?.id === "string" && typeof a.text === "string").map(({ card, asked, ...a }) => (card ? { ...a, talk: [{ text: asked ?? a.text.trim() }, { title: card.title, body: card.body }] } : a));
/** Each home has its own, because two of them can have the same address one after the other. */
const unsentOf = (home) => (home === null ? "sia-unsent" : `sia-unsent-${home}`);
/**
 * What this tab keeps through a reload, and no other program gets to see: the words that were not sent, what was not asked for yet, the
 * moves that are not over, and the goals that were not saved. `storage()` gives the sessionStorage, or throws where the browser has none for this page. `home` is door().home().
 */
export function unsentIn(storage, home) {
  let kept = null;
  try { kept = JSON.parse(storage().getItem(unsentOf(home))); } catch { /* then nothing was kept */ }
  const { drafts, asks, moves, goals } = Object(kept), list = (x) => (Array.isArray(x) ? x : []), wrote = (of, also) => Object.fromEntries(Object.entries(Object(of)).filter(([, d]) => typeof d?.text === "string" && typeof d[also] === "string"));
  // With a fixed port an older page can have kept it. What this one cannot read must not stop it.
  return {
    drafts: wrote(drafts, "asks"), goals: wrote(goals, "had"),
    asks: wishesIn(list(asks)), moves: list(moves).filter((m) => typeof m?.sentAs === "string"),
  };
}
export function keepUnsent(storage, home, { drafts, asks, moves, goals }) {
  try { storage().setItem(unsentOf(home), JSON.stringify({ drafts, asks, moves, goals })); } catch { /* the page goes on without it */ }
}

const leftOf = (home) => `sia-left-${home}-`;
/** Leaves the wishes of this tab, which may be closed now, to the next one. `storage()` gives the localStorage, which all tabs of this address share. */
export function leave(storage, home, asks) {
  try { for (const a of asks) storage().setItem(leftOf(home) + a.id, JSON.stringify(a)); } catch { /* they stay in this tab */ }
}
/** What was left there, once: it belongs to this tab from now on. */
export function leftIn(storage, home) {
  try {
    const box = storage(), names = Object.keys(box).filter((k) => k.startsWith(leftOf(home))), left = names.map((k) => box.getItem(k));
    for (const k of names) box.removeItem(k);
    return wishesIn(left.map((x) => { try { return JSON.parse(x); } catch { return null; } }));
  } catch { return []; }
}

/** Whether the person wrote something here that SIA does not have. What was asked for and the moves are not in it. */
export const hasUnsent = ({ drafts, goals }) => [...Object.values(drafts), ...Object.values(goals)].some((d) => d.text.trim());

/** When the visit before this one ended, in ms, from the cookie `<that>.<when the person looked last>`. 0: this browser was never here. */
export function visitBefore(kept, now) {
  const [before, last] = (kept ?? "").split(".").map(Number);
  return !last ? 0 : now - last > AWAY ? last : before || 0;
}
/** Since when something counts as new. A browser that was never here has the last day. */
export const newSince = (before, now) => before || now - DAY;
