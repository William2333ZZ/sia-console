// Classic script, runs before the first paint: the look that the person chose, or none, and then the system's own counts. Mirrors themeIn of kept.js.
{
  const chosen = /(?:^|; )sia-theme=(light|dark)(?:;|$)/.exec(document.cookie);
  if (chosen) document.documentElement.dataset.theme = chosen[1];
}
