// 主题：默认深色；只有用户在页面上用开关选过浅色（记在 localStorage）才用浅色。系统的明暗偏好不参与。
// 纯函数，storage 由调用方传入，方便测试。同样的读取逻辑在 theme-init.js 里为避免闪烁写了一份最小版。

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

/** 开关按钮上的字：写当前是什么主题，点一下换成另一个。 */
export function themeButton(theme) {
  const t = normalizeTheme(theme);
  return { text: t === "light" ? "浅色" : "深色", label: `主题：${t === "light" ? "浅色" : "深色"}，点击切换为${t === "light" ? "深色" : "浅色"}`, pressed: t === "light" };
}
