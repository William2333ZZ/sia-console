// Theme: dark by default; light only if the user picked it via the toggle (kept in localStorage). System preference is ignored.
// Pure functions; storage is passed in by the caller for testing. theme-init.js has a minimal copy of the read logic to avoid flicker.

export const THEME_KEY = "sia-theme";
export const THEMES = ["dark", "light"];

export const normalizeTheme = (v) => (v === "light" ? "light" : "dark");
export const toggleTheme = (t) => (normalizeTheme(t) === "light" ? "dark" : "light");

export function loadTheme(storage) {
  try {
    return normalizeTheme(storage?.getItem(THEME_KEY));
  } catch {
    return "dark";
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

/** Toggle button text: shows the current theme; a click switches to the other. */
export function themeButton(theme) {
  const t = normalizeTheme(theme);
  return { text: t === "light" ? "Light" : "Dark", label: `Theme: ${t === "light" ? "light" : "dark"}. Click for ${t === "light" ? "dark" : "light"}.`, pressed: t === "light" };
}
