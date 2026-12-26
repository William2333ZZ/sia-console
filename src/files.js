// What a finished change holds: its files, and the lines of each one that is open, as SIA had git compare them (docs/design.md, "What a finished
// change holds"). The lines and the names are an agent's and stand as they were written.
import { cut, esc, icon, inline, many } from "./parts.js";
import { TOLD, written } from "./change.js";

/** How many files stand there before the rest is asked for. */
const FEW = 8;

// ---------- the lines ----------

const PART = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/, MODE = /^(?:old|new|deleted)(?: file)? mode \d+$/;
/** What a line that tells of the kind of a file means. The others only say what it was before. */
const KINDS = {
  "new mode 100755": "It can be run as a program now.", "new mode 100644": "It cannot be run as a program any more.",
  "new file mode 100755": "It can be run as a program.", "new file mode 120000": "It is a link. The line says where it leads.",
};

/**
 * A diff as blocks of lines that stand together: { how: "in" | "out" | "stays", lines: [{ was, now, text }] }, { how: "says", lines: [{ text }] } in the
 * words of the page, and { how: "further" } where lines are left out. `was` is the place of a line in the file before, and `now` the one after. null: it
 * has none.
 */
export function blocksOf(diff) {
  const out = [];
  let was = 0, now = 0;
  const add = (how, line) => { if (out.at(-1)?.how !== how) out.push({ how, lines: [] }); out.at(-1).lines.push(line); };
  for (const line of diff ? diff.split("\n") : []) {
    const part = PART.exec(line), text = line.slice(1);
    if (part) { [was, now] = [Number(part[1]), Number(part[2])]; if (out.length && out.at(-1).how !== "says") out.push({ how: "further", lines: [] }); }
    else if (MODE.test(line)) { if (KINDS[line]) add("says", { text: KINDS[line] }); }
    else if (line[0] === "\\") add("says", { text: "No line break at the end." });
    else if (line[0] === "+") add("in", { was: null, now: now++, text });
    else if (line[0] === "-") add("out", { was: was++, now: null, text });
    else add("stays", { was: was++, now: now++, text });
  }
  return out;
}

const DRAWN = { further: () => "<hr>", says: (lines) => lines.map(({ text }) => `<p class="says">${text}</p>`).join("") };
function linesOf({ diff, cut }) {
  const blocks = blocksOf(diff), lines = blocks.flatMap((b) => b.lines), wide = ["was", "now"].map((side) => Math.max(0, ...lines.map((l) => String(l[side] ?? "").length)));
  /** Both places in one text, each as wide as the longest one. In a new file no line had a place before. */
  const places = (line) => ["was", "now"].map((side, k) => wide[k] && String(line[side] ?? "").padStart(wide[k])).filter(Boolean).join(" ");
  const goesOn = !cut ? "" : `<p class="says">${blocks.length ? "The change of this file goes on, and is cut off here." : "The change of this file is too long to show."}</p>`;
  return `<div class="diff" style="--places:${places({}).length}">${blocks.map(({ how, lines }) => {
    if (DRAWN[how]) return DRAWN[how](lines);
    const [tag, says] = TOLD[how] ?? ["div", "Stays"];
    return `<${tag}><small class="sr">${says} </small>${lines.map((line) => `<p data-n="${places(line)}">${written(line.text)}</p>`).join("")}</${tag}>`;
  }).join("")}${goesOn}</div>`;
}

// ---------- the files ----------

const HOW = { new: "New", changed: "Changed", deleted: "Deleted" };
const count = (n) => n.toLocaleString("en"), lines = (n) => `${count(n)} ${n === 1 ? "line" : "lines"}`;
const lineWords = (plus, minus) => (plus ? `${lines(plus)} added${minus ? ` and ${count(minus)} removed` : ""}` : minus ? `${lines(minus)} removed` : "");
const signs = (plus, minus) => [plus && `+${count(plus)}`, minus && `−${count(minus)}`].filter(Boolean).join(" ");
const countsOf = ({ plus, minus }) => (plus === null ? "Not text" : signs(plus, minus) ? `<span aria-hidden="true">${signs(plus, minus)}</span><span class="sr">${lineWords(plus, minus)}</span>` : "No lines");
/** The folder, and then the name, which is what one looks for. */
const placeOf = (path) => { const at = path.lastIndexOf("/") + 1; return `<code>${written(path.slice(0, at))}<b>${written(path.slice(at))}</b></code>`; };

function fileRow(ui, key, f) {
  const opens = Boolean(f.diff || f.cut), open = opens && ui.open.has(key), says = `${opens ? icon("go") : ""}${placeOf(f.path)}<small>${HOW[f.how]}</small><small class="counts">${countsOf(f)}</small>`;
  return `<li data-key="${esc(key)}">${opens ? `<button type="button" class="file" data-do="${open ? "shut" : "open"}" data-open="${esc(key)}" aria-expanded="${open}">${says}</button>` : `<div class="file">${says}</div>`}${open ? linesOf(f) : ""}</li>`;
}

const sum = (files, key) => files.reduce((n, f) => n + (f[key] ?? 0), 0);
/** All of a change in one line. Of files that SIA only counts nobody knows the lines. */
export function changeSays({ files, more }) {
  const says = lineWords(sum(files, "plus"), sum(files, "minus"));
  return `${many(files.length + more, "file")}${says && (more ? `. In the first ${files.length} of them, ${says}` : `, ${says}`)}`;
}
/** Its files. A line is drawn only in a file that is open, because the page is made again every few seconds. */
export function filesOf(ui, run, { files, more }) {
  const key = `files${run}`, all = ui.open.has(key) || files.length <= FEW + 1;
  return `<ul class="changed">${cut(ui, key, files.map((f, n) => fileRow(ui, `${run}.${n}`, f)), FEW)}</ul>${more && all ? `<p class="note">${many(more, "more file is", "more files are")} not listed here.</p>` : ""}`;
}
/** Why there is no change to show. SIA names the issue first, and the page is about that one already. */
export const whyNone = ({ why }) => inline((why ?? "No file was changed.").replace(/^\S*#\d+(?: “.*”)?: (?=\S)/s, ""));
