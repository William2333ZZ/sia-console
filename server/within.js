/** What this promise gives, or `otherwise` when that takes longer. The promise goes on. */
export function within(ms, what, otherwise) {
  let timer;
  return Promise.race([what, new Promise((ok) => (timer = setTimeout(ok, ms, otherwise)))]).finally(() => clearTimeout(timer));
}
