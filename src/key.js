// The key of the page. The server makes a new one at each start and prints it in the link, after "#", the part of an address
// that a browser sends to nobody. The page takes it from there, keeps it for this one address, and sends it with every request.
// It must never be a cookie: the browser sends those to every program on this computer that listens on 127.0.0.1.
// What belongs to the browser is passed in by the caller, for testing.

export const KEY_HEADER = "X-SIA-Key";
const KEPT = "sia-key";

/** "#key=abc" -> "abc"; null for any other address. */
export const keyIn = (hash) => /^#key=([\w-]+)$/.exec(String(hash ?? ""))?.[1] ?? null;
/** All keys of one home begin alike, so a tab knows whose page it is without asking. null: there is no key, or it does not say. */
const homeOf = (key) => /^([0-9a-f]{12})-/.exec(key ?? "")?.[1] ?? null;

/**
 * One tab's way to the server: `ask` is its only one. `storage()` is this address's localStorage, which every tab shares and a
 * browser may refuse; `pause()` ends when it is time to ask again; `onLock` hears { why, login } when the server does not know the
 * page, and null once it does. `login`: it opens with a login, and not with a link. `home()` is the home that the tab belongs to.
 * `onOther` hears the key of another home that has this address now. Nothing is asked with that one: the tab has to begin anew.
 */
export function door({ fetch, storage, pause, onLock, onOther }) {
  let tried = null; // the key of a link just opened. An old link must not lock the tabs that work, so it is kept only once it has opened something
  let own = null; // the last key that opened something in this tab, for a browser that keeps nothing
  let locked = null;
  let mine = null;

  function current() {
    if (tried) return tried;
    try {
      return storage().getItem(KEPT) ?? own;
    } catch {
      return own;
    }
  }

  function keep(key) {
    own = key;
    tried = null;
    try {
      storage().setItem(KEPT, key);
    } catch {
      // Not kept here: this tab has it until it is reloaded
    }
  }

  const home = () => (mine ??= homeOf(current()));
  const isOther = (key) => homeOf(key) !== null && homeOf(key) !== home();

  function lock(next) {
    if (next?.why === locked?.why) return;
    locked = next;
    onLock(locked);
  }

  /** Whether the address has a key in it, which is then the next to be tried. */
  function take(hash) {
    const key = keyIn(hash);
    tried = key ?? tried;
    if (isOther(tried)) onOther(tried);
    return key !== null;
  }

  /**
   * Asks the server, with the key. While the server does not know the page, what only reads waits until it does; a click ends with
   * the server's answer, so that nothing a person asked for happens later by itself. `keepalive`: the page may close before the answer.
   */
  async function ask(url, { body, waits = body === undefined, keepalive = false } = {}) {
    for (;;) {
      const key = current();
      if (isOther(key)) return onOther(key), new Promise(() => {}); // it never ends: the tab does
      const headers = key ? { [KEY_HEADER]: key } : {};
      const post = body === undefined ? { headers } : { method: "POST", headers: { ...headers, "Content-Type": "application/json" }, body: JSON.stringify(body) };
      const res = await fetch(url, { cache: "no-store", keepalive, ...post });
      if (res.status !== 401) {
        // 503: the data is not there yet, and the server says so only to a page that it knows
        if ((res.ok || res.status === 503) && key && key === tried) keep(key);
        if (res.status !== 405) lock(null); // a server that only shows refuses every write, known page or not
        return res;
      }
      if (key === tried) tried = null;
      if (key !== current()) continue; // there is another key by now: the one kept, or a newer link's
      const said = await res.clone().json().catch(() => null);
      lock({ why: said?.error ?? "This page has to be opened again.", login: said?.login === true });
      if (!waits) return res;
      await pause();
    }
  }

  return { ask, take, home };
}
