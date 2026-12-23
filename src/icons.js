// Inline line icons, decorative: every use has words next to it or an accessible name.
// The shapes marked (H) are Harness UI's (MIT), as LoopForge ships them, without their animations. See THIRD_PARTY_NOTICES.md.
export const svg = (body) =>
  `<svg class="icon" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${body}</svg>`;

export const ICONS = {
  home: svg('<path d="m3.5 10 7.3-6a1.9 1.9 0 0 1 2.4 0l7.3 6"/><path d="M5.5 8.4v10.1A1.5 1.5 0 0 0 7 20h3v-5a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1v5h3a1.5 1.5 0 0 0 1.5-1.5V8.4"/>'), // (H)
  factory: svg('<path d="M4 6h9M8 12h12M4 18h7M15 18h5"/>'),
  runs: svg('<circle cx="12" cy="12" r="9"/><path d="M10 9l5 3-5 3z"/>'), // (H)
  needs: svg('<path d="M12 3l8 4v5c0 5-3.5 8-8 9-4.5-1-8-4-8-9V7z"/><path d="m9 12 2 2 4-4"/>'), // (H)
  results: svg('<rect x="4" y="4" width="14" height="14" rx="2"/><path d="m7 20 10.5-.1A2.5 2.5 0 0 0 20 17.4V8"/>'), // (H)
  lines: svg('<circle cx="5" cy="12" r="2.2"/><circle cx="12" cy="12" r="2.2"/><circle cx="19" cy="12" r="2.2"/><path d="M7.2 12h2.6M14.2 12h2.6"/>'),
  sun: svg('<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>'), // (H)
  moon: svg('<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>'), // (H)
  check: svg('<path d="M5 12l5 5 9-11"/>'), // (H)
  back: svg('<path d="M19 12H5M11 6l-6 6 6 6"/>'), // (H)
  arrow: svg('<path d="M5 12h14M13 6l6 6-6 6"/>'), // (H)
  arrowDown: svg('<path d="M12 5v14M6 13l6 6 6-6"/>'),
  returned: svg('<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>'), // (H)
  reply: svg('<path d="M20 11.5a7.5 7.5 0 0 1-11 6.6L4 20l1.9-5A7.5 7.5 0 1 1 20 11.5z"/>'),
  person: svg('<circle cx="10.2" cy="8" r="3.2"/><path d="M3.8 20a6.4 6.4 0 0 1 12.8 0"/><circle cx="18.6" cy="11.5" r="1.55" fill="currentColor" stroke="none"/>'), // (H)
  pause: svg('<path d="M9 5v14M15 5v14"/>'),
  clock: svg('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),
  alert: svg('<path d="M12 3 2 20h20L12 3z"/><path d="M12 10v4M12 17v.5"/>'),
  // States: each has its own mark (check / half circle / barred / empty circle / question), never colour alone.
  done: svg('<circle cx="12" cy="12" r="9"/><path d="M8 12.5l3 3 5-6"/>'),
  doing: svg('<circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor"/>'),
  blocked: svg('<circle cx="12" cy="12" r="9"/><path d="M6 6l12 12"/>'),
  todo: svg('<circle cx="12" cy="12" r="9" stroke-dasharray="3 3"/>'),
  unknown: svg('<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.4-1 .9-1 1.7M12 17h.01"/>'),
};
