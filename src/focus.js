// Pure function: what to look for after a block is redrawn, so that keyboard focus survives the refresh.

/** A selector for the element that had the focus, or null when it cannot be told apart. `escape` is CSS.escape. */
export function focusKeyOf(el, escape) {
  if (el.id) return `#${escape(el.id)}`;
  const { seg, group, value, clear, file, discard } = el.dataset;
  if (seg) return `[data-seg="${escape(seg)}"]`;
  if (group) return `[data-group="${escape(group)}"][data-value="${escape(value)}"]`;
  if (clear) return "[data-clear]";
  if (file) return `[data-file="${escape(file)}"]`;
  if (discard) return `[data-discard="${escape(discard)}"]`;
  return el.tagName === "A" ? `a[href="${escape(el.getAttribute("href"))}"]` : null;
}
