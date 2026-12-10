// 经典脚本，在页面画出来之前运行：用户选过浅色才换；否则一律深色。逻辑与 theme.js 的 loadTheme 一致。
try {
  document.documentElement.dataset.theme = localStorage.getItem("sia-theme") === "light" ? "light" : "dark";
} catch (e) {
  document.documentElement.dataset.theme = "dark";
}
