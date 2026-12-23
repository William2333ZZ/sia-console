// The key of the page. The server makes a new one at each start and prints it in the link, after "#", the part of an address
// that a browser sends to nobody. The page takes it from there, keeps it for this one address, and sends it with every request.
// It must never be a cookie: the browser sends those to every program on this computer that listens on 127.0.0.1.
// Pure functions; storage is passed in by the caller for testing.

export const KEY_HEADER = "X-SIA-Key";
const KEPT = "sia-key";

/** "#key=abc" -> "abc"; null for any other address. */
export const keyIn = (hash) => /^#key=([\w-]+)$/.exec(String(hash ?? ""))?.[1] ?? null;

export function keepKey(storage, key) {
  try {
    storage.setItem(KEPT, key);
  } catch {
    // Not kept here: this tab has it until it is reloaded
  }
}

/** The key that any tab of this address was opened with last, else `own`, the one of this tab; null without one. */
export function keptKey(storage, own = null) {
  try {
    return storage.getItem(KEPT) ?? own;
  } catch {
    return own;
  }
}

export const keyHeaders = (key) => (key ? { [KEY_HEADER]: key } : {});
