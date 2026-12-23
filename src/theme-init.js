// Classic script, runs before first paint: Ink only if the person chose it, else Paper. Mirrors loadTheme in theme.js.
document.documentElement.dataset.theme = /(?:^|; )sia-theme=dark(?:;|$)/.test(document.cookie) ? "dark" : "light";
