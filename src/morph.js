// Turns what is on the page into what the template says, and touches nothing that is the same.
// So the focus, the typed words, the scroll place and open details stay while the page updates.
// An element with data-key keeps its identity when its list changes. A field takes data-value only when nobody is in it.
// hold() is asked before the change and gives what to do after it, so that the page can keep still what a person looks at.

export function morph(root, html, { moving = false, hold = () => () => {} } = {}) {
  const want = document.createElement(root.tagName);
  want.innerHTML = html;
  const active = document.activeElement, inside = root.contains(active);
  const before = moving ? places(root) : null, keep = hold();
  children(root, want);
  keep();
  if (inside && active !== document.activeElement && active.isConnected) active.focus({ preventScroll: true });
  if (before) glide(root, before);
}

function children(a, b) {
  const keyed = new Map([...a.children].filter((n) => n.dataset.key).map((n) => [n.dataset.key, n]));
  const wanted = new Set([...b.children].map((n) => n.dataset.key).filter(Boolean));
  for (const [key, n] of keyed) if (!wanted.has(key)) n.remove();
  let at = a.firstChild;
  for (const want of [...b.childNodes]) {
    const key = want.dataset?.key;
    let hit = key ? keyed.get(key) : at;
    if (!key) while (hit?.dataset?.key) hit = hit.nextSibling;
    if (!hit || hit.nodeName !== want.nodeName) { fill(want); a.insertBefore(want, at); continue; }
    if (hit === at) at = at.nextSibling; else a.insertBefore(hit, at);
    one(hit, want);
  }
  while (at) { const next = at.nextSibling; at.remove(); at = next; }
}

function one(a, b) {
  if (a.nodeType !== 1) { if (a.nodeValue !== b.nodeValue) a.nodeValue = b.nodeValue; return; }
  const was = a.dataset.value;
  for (const { name } of [...a.attributes]) if (!b.hasAttribute(name) && !(name === "open" && /DETAILS|DIALOG/.test(a.tagName))) a.removeAttribute(name);
  for (const { name, value } of b.attributes) if (a.getAttribute(name) !== value && !(name === "open" && a.tagName === "DETAILS")) a.setAttribute(name, value);
  if (a.tagName === "TEXTAREA") { if (was !== b.dataset.value) set(a); return; }
  children(a, b);
  if (was !== b.dataset.value || a.tagName === "SELECT") set(a);
}
const set = (e) => { if (e.dataset.value !== undefined && (e !== document.activeElement || e.tagName === "SELECT") && e.value !== e.dataset.value) e.value = e.dataset.value; }; // a choice is never half made, and its list can have changed
function fill(n) { if (n.nodeType === 1) { set(n); n.querySelectorAll("[data-value]").forEach(set); } }

// ---- Lists change calmly: what moves glides to its new place, what is new fades in.
// An issue can stand in two lists of a view. Only the first one that is seen glides.
const firsts = (root) => { const seen = new Map(); for (const e of root.querySelectorAll("[data-glide]")) if (!seen.has(e.dataset.glide) && e.getClientRects().length) seen.set(e.dataset.glide, e); return seen; };
const places = (root) => new Map([...firsts(root)].map(([key, e]) => [key, e.getBoundingClientRect()]));
function glide(root, before) {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  for (const [key, e] of firsts(root)) {
    const was = before.get(key), now = e.getBoundingClientRect(), x = was && was.left - now.left, y = was && was.top - now.top;
    if (!was) e.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 260, easing: "ease-out" });
    else if (Math.abs(x) > 1) e.animate([{ transform: `translate(${x}px, ${y}px)`, zIndex: 2 }, { transform: "none", zIndex: 2 }], { duration: 560, easing: "cubic-bezier(.32,.72,0,1)" }); // an issue goes on to the next station, and one should see where to
    else if (Math.abs(y) > 1) e.animate([{ transform: `translateY(${y}px)` }, { transform: "none" }], { duration: 220, easing: "cubic-bezier(.2,.7,.2,1)" });
  }
}
