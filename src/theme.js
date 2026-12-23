// Theme: Paper (light) by default; Ink (dark) only if the person picked it with the button (kept in localStorage). The system's preference is ignored.
// Pure functions; storage is passed in by the caller for testing. theme-init.js has a minimal copy of the read logic to avoid flicker.

export const THEME_KEY = "sia-theme";

export const normalizeTheme = (v) => (v === "dark" ? "dark" : "light");
export const toggleTheme = (t) => (normalizeTheme(t) === "light" ? "dark" : "light");

export function loadTheme(storage) {
  try {
    return normalizeTheme(storage?.getItem(THEME_KEY));
  } catch {
    return "light";
  }
}

export function saveTheme(storage, theme) {
  try {
    storage?.setItem(THEME_KEY, normalizeTheme(theme));
    return true;
  } catch {
    return false;
  }
}

const NAMES = { light: "Paper", dark: "Ink" };

/** The button names the look that a click brings; its label says both. */
export function themeButton(theme) {
  const now = normalizeTheme(theme);
  const next = toggleTheme(now);
  return { text: NAMES[next], label: `${NAMES[next]}: change the look. Now: ${NAMES[now]}.` };
}
