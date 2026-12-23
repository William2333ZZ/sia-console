// Pure function: what to look for after a block is redrawn, so that keyboard focus survives the refresh.

/** A selector for the element that had the focus, or null when it cannot be told apart. `escape` is CSS.escape. */
export function focusKeyOf(el, escape) {
  if (el.id) return `#${escape(el.id)}`;
  const { seg, group, value, file, discard, w, n, range, more, copy, clear } = el.dataset;
  if (seg) return `[data-seg="${escape(seg)}"]`;
  if (group) return `[data-group="${escape(group)}"][data-value="${escape(value)}"]`;
  if (w) return `[data-w="${escape(w)}"]${n ? `[data-n="${escape(n)}"]` : ""}`;
  if (file) return `[data-file="${escape(file)}"]`;
  if (discard) return `[data-discard="${escape(discard)}"]`;
  if (copy) return `[data-copy="${escape(copy)}"]`;
  if (range) return `[data-range="${escape(range)}"]`;
  if (more) return "[data-more]";
  if (clear) return "[data-clear]";
  return el.tagName === "A" ? `a[href="${escape(el.getAttribute("href"))}"]` : null;
}
