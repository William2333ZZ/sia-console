// Classic script, runs before first paint: Ink only if the person chose it, else Paper. Mirrors loadTheme in theme.js.
try {
  document.documentElement.dataset.theme = localStorage.getItem("sia-theme") === "dark" ? "dark" : "light";
} catch (e) {
  document.documentElement.dataset.theme = "light";
}
