// Theme: Paper (light) by default; Ink (dark) only if the person picked it with the button. The system's preference is ignored.
// The choice is a cookie, because the page has a new address at each start and only cookies are the same on all of them. For
// that reason nothing secret may be one. theme-init.js has a minimal copy of the read logic to avoid flicker.

export const normalizeTheme = (v) => (v === "dark" ? "dark" : "light");
export const toggleTheme = (t) => (normalizeTheme(t) === "light" ? "dark" : "light");
export const loadTheme = (cookies) => normalizeTheme(/(?:^|; )sia-theme=(\w+)(?:;|$)/.exec(cookies ?? "")?.[1]);
export const themeCookie = (theme) => `sia-theme=${normalizeTheme(theme)}; Path=/; Max-Age=31536000; SameSite=Strict`;

const NAMES = { light: "Paper", dark: "Ink" };

/** The button names the look that a click brings; its label says both. */
export function themeButton(theme) {
  const now = normalizeTheme(theme);
  const next = toggleTheme(now);
  return { text: NAMES[next], label: `${NAMES[next]}: change the look. Now: ${NAMES[now]}.` };
}
