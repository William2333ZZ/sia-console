// What the browser keeps for the page from one start to the next. Each start of the server has an address of its own, and only cookies are
// the same on all of them. The browser also sends them to every other program on this computer, so nothing secret may be one: these are the
// look, whether the sidebar is shown, and when the person was here.
const DAY = 864e5;
const AWAY = 30 * 60_000; // after that long a visit is over, and the next look is a new one

export const cookieIn = (cookies, name) => new RegExp(`(?:^|; )${name}=([\\w.-]+)(?:;|$)`).exec(cookies ?? "")?.[1] ?? null;
/** null takes the cookie away. */
export const cookieOf = (name, value) => `${name}=${value ?? ""}; Path=/; Max-Age=${value === null ? 0 : 31536000}; SameSite=Strict`;

/** "light" or "dark" when the person chose one, else "system". theme-init.js has the same rule, for the moment before the first paint. */
export const themeIn = (cookies) => { const v = cookieIn(cookies, "sia-theme"); return ["light", "dark"].includes(v) ? v : "system"; };

/** When the visit before this one ended, in ms, from the cookie `<that>.<when the person looked last>`. 0: this browser was never here. */
export function visitBefore(kept, now) {
  const [before, last] = (kept ?? "").split(".").map(Number);
  return !last ? 0 : now - last > AWAY ? last : before || 0;
}
/** Since when something counts as new. A browser that was never here has the last day. */
export const newSince = (before, now) => before || now - DAY;
