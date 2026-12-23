// Pure functions: where the keyboard focus goes after a block is redrawn, so that it survives the refresh and never falls off the page.

/** A selector for the element that had the focus, or null when it cannot be told apart. `escape` is CSS.escape. */
export function focusKeyOf(el, escape) {
  if (el.id) return `#${escape(el.id)}`;
  const { seg, group, value, file, discard, w, n, range, more, copy, clear, spot } = el.dataset;
  if (seg) return `[data-seg="${escape(seg)}"]`;
  if (group) return `[data-group="${escape(group)}"][data-value="${escape(value)}"]`;
  if (w) return `[data-w="${escape(w)}"]${n ? `[data-n="${escape(n)}"]` : ""}`;
  if (file) return `[data-file="${escape(file)}"]`;
  if (discard) return `[data-discard="${escape(discard)}"]`;
  if (copy) return `[data-copy="${escape(copy)}"]`;
  if (range) return `[data-range="${escape(range)}"]`;
  if (more) return "[data-more]";
  if (clear) return "[data-clear]";
  if (spot) return `[data-spot="${escape(spot)}"]`;
  return el.tagName === "A" ? `a[href="${escape(el.getAttribute("href"))}"]` : null;
}

/** What takes the place of an element that its own click removes, or null. */
function successorOf({ w, n, of, clear, more }, escape) {
  const button = (action) => `[data-w="${escape(action)}"]${n ? `[data-n="${escape(n)}"]` : ""}`;
  // Stop and Abandon ask first: the focus goes to the harmless button, so that a held Enter never says yes
  if (w === "stop" || w === "abandon") return `${button("cancel")}[data-of="${escape(w)}"]`;
  if (w === "cancel" || w === "confirm") return button(of);
  if (clear) return "[data-group]";
  // `more` is how many rows there were: the first new one comes after them
  return more ? `li:nth-child(${Number(more) + 1}) > .rrow` : null;
}

/**
 * Selectors for where the focus goes after a redraw, the best first: the element itself; what took its place; the thing it belongs to
 * (its buttons cannot take the focus while a command runs), then its neighbours, as it is gone once it is dealt with; the section's title.
 */
export function focusPath(el, escape) {
  const spot = el.closest("[data-spot]");
  const spots = [spot, spot?.nextElementSibling, spot?.previousElementSibling].filter((x) => x?.dataset.spot).map((x) => `[data-spot="${escape(x.dataset.spot)}"]`);
  const title = el.closest("section, .needs-side")?.querySelector("h2[id]");
  return [focusKeyOf(el, escape), successorOf(el.dataset, escape), ...spots, title && `#${escape(title.id)}`].filter(Boolean);
}
