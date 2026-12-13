// Classic script, runs before first paint: light only if the user chose it, else dark. Mirrors loadTheme in theme.js.
try {
  document.documentElement.dataset.theme = localStorage.getItem("sia-theme") === "light" ? "light" : "dark";
} catch (e) {
  document.documentElement.dataset.theme = "dark";
}
