/** As much of a document as src/main.js asks for: the elements of index.html, found by an attribute or an id. */
export function documentOf(html) {
  const all = [...html.replace(/<!--[\s\S]*?-->/g, "").matchAll(/<([a-z]\w*)((?:\s+[\w-]+(?:="[^"]*")?)*)\s*>/g)].map(([, tag, attributes]) => {
    const given = Object.fromEntries([...attributes.matchAll(/([\w-]+)(?:="([^"]*)")?/g)].map(([, name, value = ""]) => [name, value]));
    const dataset = Object.fromEntries(Object.entries(given).filter(([k]) => k.startsWith("data-")).map(([k, v]) => [k.slice(5).replace(/-(\w)/g, (_, c) => c.toUpperCase()), v]));
    return { tag, given, id: given.id, dataset, hidden: "hidden" in given, innerHTML: "", textContent: "", clientWidth: 0, contains: () => false, querySelector: () => null, querySelectorAll: () => [], addEventListener() {}, setAttribute() {} };
  });
  const find = (selector) => {
    const [, name, value] = /^\[([\w-]+)(?:="([^"]*)")?\]$/.exec(selector) ?? [];
    return all.filter((el) => name && name in el.given && (value === undefined || el.given[name] === value));
  };
  return { all, cookie: "", title: "", activeElement: null, documentElement: { dataset: {} }, addEventListener() {}, getElementById: (id) => all.find((el) => el.id === id) ?? null, querySelector: (s) => find(s)[0] ?? null, querySelectorAll: find };
}
