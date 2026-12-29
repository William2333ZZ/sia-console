// SIA's leader writes an issue from the person's words. The page's side of that talk, without the DOM: what was asked, what came back so
// far, and the draft. Nothing is filed here by itself. What the leader writes is a text until the person sends it.
const NO_SERVER = "The page’s server does not answer. Nothing was sent.";
const BROKE_OFF = "The reply broke off, because the page’s server went away. What SIA wrote until then may still come.";
const BUSY_MS = 1500;

/** Which project a wish is for, as the leader hears it. */
export const isFor = (project) => (project ? `This is for the project ${project}. ` : "");
/** The person's words, as they are, after what the leader has to know about them. `line`: the name of SIA's Line that they want changed. */
export const request = (words, project, line = "") => `${isFor(project)}${line ? `It is about a change to SIA's Line “${line}”. Name the Line in the title. ` : ""}Write it as one order card for me to look at. If you must know something first, ask me that and write no card.\n\n${words}`;

/**
 * Returns { state, look, write, file, discard }. `ask` is door().ask of src/key.js, `later(f, ms)` calls f then, and `changed()` is called
 * after each change. `busy` says that the page before this one was waiting for a reply. `state` is one object for good:
 *   can      whether this computer has the leader's program; null: not known yet
 *   busy     it is writing, and `raw` is what came so far
 *   said     its last reply { text, error }, null before there is one
 *   cards    the drafts of that reply that nobody sent or threw away
 *   earlier  the draft of a talk from before this page was opened, or null
 */
export function createLeader({ ask, later, changed, busy = false }) {
  const state = { can: null, busy, raw: "", said: null, cards: [], earlier: null };
  const set = (more) => (Object.assign(state, more), changed());
  const openIn = (message) => (message?.proposals ?? []).filter((p) => p.status === "open");
  let mine = busy; // whether the last reply was to this page

  function heard(message) {
    const bad = message.proposals.find((p) => p.status === "invalid"), cards = openIn(message);
    set({ busy: false, raw: "", said: { text: message.text, error: message.error ?? (bad && !cards.length ? `SIA wrote a draft that cannot be used: ${bad.reason}.` : null) }, cards });
  }

  /** Reads how the talk stands. While the leader writes, for example after the page was opened again, it looks until that is over. */
  async function look() {
    const said = await ask("/api/chat", { waits: true }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    if (!said) return set({ can: state.can ?? false, busy: false });
    const last = said.messages.findLast((m) => m.role === "leader");
    if (said.busy) {
      mine = true;
      later(look, BUSY_MS);
      return set({ can: said.leader, busy: true, raw: said.partial });
    }
    state.can = said.leader;
    if (state.busy && last) return heard(last);
    set({ earlier: mine ? state.earlier : openIn(last).find((c) => c.kind === "order") ?? null });
  }

  /** `project` is the one that the wish is for, "" while nobody said that: by it the server keeps what is about a folder away from GitHub. `whole` is all of
   *  the talk so far with `text` at its end, for a leader that did not hear how it began. Which one that is, the server knows. */
  async function write(text, project, whole) {
    if (state.busy) return;
    mine = true;
    set({ busy: true, raw: "", said: null, cards: [] });
    const res = await ask("/api/chat", { body: { text, project, whole } }).catch(() => null);
    if (!res?.ok) return set({ busy: false, said: { text: "", error: res ? (await res.json().catch(() => null))?.error ?? `The page’s server answers ${res.status}.` : NO_SERVER } });
    try {
      const reader = res.body.getReader(), decoder = new TextDecoder();
      for (let rest = "", { value, done } = await reader.read(); !done; { value, done } = await reader.read()) {
        const lines = (rest + decoder.decode(value, { stream: true })).split("\n");
        rest = lines.pop();
        for (const e of lines.map((l) => JSON.parse(l))) {
          if (e.type === "delta") set({ raw: state.raw + e.text });
          if (e.type === "done") heard(e.message);
        }
      }
    } catch {
      // the stream ended early, which the next line says
    }
    if (!state.busy) return;
    mine = false; // what still comes is offered at the next look
    set({ busy: false, said: { text: "", error: BROKE_OFF } });
  }

  const decide = async (id, what) => {
    const res = await ask(`/api/proposals/${id}/${what}`, { body: {} }).catch(() => null), said = await res?.json().catch(() => null);
    if (!res?.ok) throw new Error(said?.error ?? NO_SERVER);
    set({ cards: state.cards.filter((c) => c.id !== id), earlier: state.earlier?.id === id ? null : state.earlier });
    return said;
  };
  return { state, look, write, file: (id) => decide(id, "file"), discard: (id) => decide(id, "discard") };
}
