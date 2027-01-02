// What the work uses, as Today shows it: the last hour of the tokens, the processor and the memory, on the axis that the stations above them have, and
// what each of them says in words. Pure functions of `s.meters`, of which docs/design.md has the form. What nobody measured is a gap, and never a 0.
import { working } from "./work.js";
import { linesOf, waysOf } from "./floor.js";
import { esc, inline, icon, clock, goesOn, place } from "./parts.js";

const SEC = 1000, MIN = 60 * SEC, HOUR = 60 * MIN, HALF = 30 * SEC; // half a minute makes one mark: single steps would show only their noise
const GIB = 2 ** 30, GB = 1e9; // memory and disks are counted as the computer itself counts them
const LITTLE = 10 * GB;
const isKnown = (x) => x !== null;
const sum = (xs) => { const known = xs.filter(isKnown); return known.length ? known.reduce((a, b) => a + b, 0) : null; };
const mean = (xs) => { const all = sum(xs); return all === null ? null : all / xs.filter(isKnown).length; };
/** A large number as a person says it: 940, 9,800, 406 thousand, 1.05 million. */
const said = (n) => (n < 9950 ? (n < 1000 ? n : Math.round(n / 100) * 100).toLocaleString("en-US") : n < 999_500 ? `${Math.round(n / 1000)} thousand` : `${Number((n / 1e6).toPrecision(3))} million`);
const giga = (n) => (n < 10 ? n.toFixed(1).replace(".0", "") : `${Math.round(n)}`);

/** The hour as half minutes of the clock, the oldest first: [{ t, v }], v being the mean of what is known of it (or what `of` makes of that), or null. */
function halves({ at, step }, all, of = mean) {
  const bins = new Map();
  all.forEach((v, k) => { const t = Math.floor((at - (all.length - k) * step) / HALF) * HALF; bins.get(t)?.push(v) ?? bins.set(t, [v]); });
  return [...bins].map(([t, vs]) => ({ t, v: of(vs) }));
}
/** The tokens of each half minute, for a second of it. The one that goes on, and the one that leaves the hour, count what they have: one long answer at their edge would else make the highest bar for a moment, and the axis would jump. */
const written = (m) => halves(m, m.tokens.all, (steps) => { const all = sum(steps); return all === null ? null : all / (HALF / SEC); });
/** Where a time stands on the axis of the hour, from 0 to 1000. */
const across = (s, t) => Math.max(0, Math.min(1000, ((t - (s.now - HOUR)) / HOUR) * 1000)).toFixed(1);
/** The stretches in which something was measured, each as the points of a line. */
function stretches(s, points, top) {
  const out = [];
  let goes = null;
  for (const { t, v } of points) {
    if (v === null) { goes = null; continue; }
    if (!goes) out.push(goes = [[across(s, t), v]]);
    goes.push([across(s, Math.min(s.now, t + HALF)), v]);
  }
  return out.map((xs) => xs.map(([x, v]) => `${x} ${(100 - (Math.min(v, top) / top) * 100).toFixed(1)}`));
}
const line = (kind, all) => `<path class="${kind}" d="${all.map((xs) => `M${xs.join("L")}`).join("")}"/>`;
const filled = (kind, all) => `<path class="${kind}" d="${all.map((xs) => `M${xs[0].split(" ")[0]} 100L${xs.join("L")}V100Z`).join("")}"/>`;
const drawing = (inside) => `<svg viewBox="0 0 1000 100" preserveAspectRatio="none" aria-hidden="true">${inside}</svg>`;

/** Since when something is measured, where that is not the whole hour. A word on it stands in the gap, as far as it has room there. */
function begins(s, m, all) {
  const k = all.findIndex(isKnown), t = m.at - (all.length - k) * m.step, part = k < 0 ? 1000 : across(s, t);
  if (k >= 0 && part < 20) return { says: "", gap: "" };
  const words = k < 0 ? "Measured from now on" : `Measured since ${clock(t)}`, short = part > 250 ? words : part > 120 ? `Since ${clock(t)}` : "";
  return { says: ` ${words}.`, gap: short && `<small class="gap" style="right:${(100 - part / 10).toFixed(1)}%">${short}</small>` };
}
/** The most that it was, in words. "" where that is nothing. */
const most = (points, how, what = "") => { const top = points.reduce((a, b) => ((b.v ?? 0) > (a?.v ?? 0) ? b : a), null); return top ? ` ${what || "At"} most ${how(top.v)} at ${clock(top.t)}.` : ""; };

/** A channel: its name, its hour as a picture, and what it says now. `says` tells of the picture to who cannot see it. */
const channel = (name, unit, top, picture, says, now, kind = "") => `<section class="channel ${kind}" data-key="${name}"><h3>${name} <small>${unit}</small></h3><div class="scale" aria-hidden="true"><small>${top}</small><small>0</small></div>
  <div class="strip" data-scrub role="img" aria-label="${esc(says)}">${picture}</div><div class="reads">${now}</div></section>`;
const figure = (n, words) => `<p class="figure"><b>${n}</b> ${words}</p>`;
/** A verdict and what it means. Only what needs the person has a sign and a colour: a factory that works hard is as it should be. */
const verdict = (word, text, bad = false) => `<p class="meaning ${bad ? "bad" : ""}">${bad ? icon("failed", "k-failed") : ""}<span><b>${word}</b> ${text}</span></p>`;

/** The next round number, for the top of an axis. It has a least, so that a quiet hour does not look like a busy one. */
const roundTop = (v, least) => { const p = 10 ** Math.floor(Math.log10(Math.max(v, least))); return [1, 2, 3, 4, 5, 6, 8, 10].map((m) => m * p).find((m) => m >= Math.max(v, least)); };
const dayAt = (t) => { const d = new Date(t); return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((x) => String(x).padStart(2, "0")).join("-"); };
/** Today, and what is usual for a day: the mean of those before it, once there are three. */
const dayOf = (s, { days }) => { const before = days.filter((d) => d.day !== dayAt(s.now)); return { today: days.find((d) => d.day === dayAt(s.now))?.written ?? 0, usual: before.length < 3 ? null : mean(before.map((d) => d.written)) }; };
function tokens(s, m) {
  const { now, hour } = m.tokens, points = written(m), top = roundTop(Math.max(...points.map((p) => p.v ?? 0)), 200), { today, usual } = dayOf(s, m.tokens);
  const bars = points.filter((p) => p.v).map(({ t, v }) => { const x = Number(across(s, t)), y = (100 - (v / top) * 100).toFixed(1); return `M${x} 100V${y}h${Math.max(0, across(s, t + HALF) - x - 2).toFixed(1)}V100Z`; }).join("");
  const isAtWork = working(s).length > 0 && !goesOn(s), late = isAtWork && Object.values(m.runs).some((r) => r.tokens === null), inHour = `${said(hour.written)} written and ${said(hour.read)} read in this hour.`;
  const [word, why] = late ? ["Counted late.", "Some are known only once a call is over. "] : !isAtWork && !now ? ["At rest.", ""] : usual ? [today > 1.5 * usual ? "A busy day." : today < usual / 2 ? "A quiet day so far." : "A usual day.", ""] : [!now ? "A pause." : isAtWork ? "Work goes on." : "In the last half minute.", ""];
  const day = `Today ${said(today)} written${usual ? `, usually ${said(usual)} a day` : ""}.`;
  return channel("Tokens", "written a second", top.toLocaleString("en-US"), drawing(`<path class="sum" d="${bars}"/>`), `Tokens that SIA wrote a second in the last hour.${most(points, (v) => `${Math.round(v)}`)} ${inHour}`,
    `${late ? figure(said(hour.written), "tokens in this hour") : figure(now.toLocaleString("en-US"), `token${now === 1 ? "" : "s"} a second`)}${verdict(word, `${why}${inHour} ${day}`)}`);
}

const percent = (v) => `${Math.round(v)}%`;
const lately = ({ step }, all) => mean(all.slice(-HALF / step)); // the value of now is that of the last half minute, as with the tokens
const unknown = figure("Not known", "at this moment");
function processor(s, m) {
  const { all, sia } = m.processor, points = halves(m, all), own = halves(m, sia), now = lately(m, all), mine = lately(m, sia), since = begins(s, m, all);
  const [word, why] = now >= 95 ? ["At its limit.", "All work goes slower."] : now >= 60 ? ["Works hard.", "It has room left."] : now >= 10 ? ["Normal.", "It has room."] : ["At rest.", "It has room."];
  const whose = now >= 60 && mine !== null && now - mine > 2 * mine ? `${word.replace(".", "")}, mostly for other programs.` : word; // else one takes it for SIA's work, which is what this page is about
  const parts = mine === null ? "" : `<p class="tones"><span><i class="tone mine"></i>SIA’s work ${percent(mine)}</span><span><i class="tone others"></i>other programs ${Math.max(0, Math.round(now) - Math.round(mine))}%</span></p>`;
  const whole = stretches(s, points, 100), part = stretches(s, own, 100);
  return channel("Processor", "in use", "100%", `${drawing(`${filled("others", whole)}${filled("mine", part)}${line("whole", whole)}`)}${since.gap}`, `How much of the processor was in use in the last hour.${since.says}${most(points, percent)}${most(own, percent, "SIA’s work took at")}`,
    now === null ? unknown : `${figure(percent(now), "of the processor in use")}${verdict(whose, why)}${parts}`);
}
const LEVELS = [["Enough.", "There is room for more."], ["Fairly full.", "The computer makes room by itself."], ["Too full.", "Work gets slow and can stop. Close what you do not need."]];
function memory(s, m, disk) {
  const { used, size, level, all } = m.memory, points = halves(m, all), since = begins(s, m, all), whole = stretches(s, points, 100), [word, why] = LEVELS[level];
  return channel("Memory", "in use", `${giga(size / GIB)} GB`, `${drawing(`${filled("others", whole)}${line("whole", whole)}`)}${since.gap}`, `How much of the memory was in use in the last hour.${since.says}${most(points, percent)}`,
    `${figure(`${(used / GIB).toFixed(1).replace(".0", "")} GB`, `of ${giga(size / GIB)} GB memory in use`)}${verdict(word, why, level === 2)}${disk}`, "low");
}
function diskOf({ disk }) {
  if (!disk) return "";
  const { free, size } = disk, low = free < LITTLE, full = Math.round(100 * (1 - free / size));
  return `<p class="disk ${low ? "bad" : ""}">${low ? icon("failed", "k-failed") : ""}<span class="gauge" role="img" aria-label="The disk is ${full}% full"><i style="width:${full}%"></i></span><span>${low ? `<b>Little room on the disk:</b> ${giga(free / GB)} GB free. SIA needs room to copy and test projects.` : `Disk: ${giga(free / GB)} GB free of ${giga(size / GB)} GB`}</span></p>`;
}

/** The channels of Today. "" on a page that has only the records. */
export function channels(s) {
  if (!s.meters) return "";
  const { value: m, error, at } = s.meters, says = error ? `<p class="none">${m ? `This is from ${clock(at)}. Since then it could not be read: ` : "It could not be read: "}${esc(error)}</p>` : "";
  if (!m) return `<section class="channels unread" data-key="channels"><h2>What the Work Uses</h2>${says || `<p class="none" role="status">Measuring…</p>`}</section>`;
  const disk = diskOf(m);
  return `<section class="channels" data-key="channels"><header><h2>What the Work Uses</h2><small>in the last hour</small></header>${m.tokens ? tokens(s, m) : ""}${m.processor ? processor(s, m) : ""}${m.memory ? memory(s, m, disk) : disk && `<section class="channel alone" data-key="Disk"><h3>Disk</h3><div class="reads">${disk}</div></section>`}${says}</section>`;
}
/** What of this computer gets so little that the work suffers from it, for the first sentence of Today. */
export const isShort = (s) => { const m = s.meters?.value; return m ? [m.memory?.level === 2 && "memory", m.disk && m.disk.free < LITTLE && "room on the disk"].filter(Boolean) : []; };

/** What the Run of a visit that goes on uses now: the tokens that it writes, or the processor where it takes much of that. "" where neither is known, or says something. */
export function usesSays(s, { run }) {
  const { tokens: written, processor: takes } = s.meters?.value?.runs[run] ?? {};
  return takes >= 30 || (!written && takes >= 5) ? `${takes}% of the processor` : written ? `${written} token${written === 1 ? "" : "s"} a second` : "";
}

/** The tokens of each day of the last week, from the first one that is known. A day that is not in the data had none. "" for a single day. */
export function week(s) {
  const all = s.meters?.value?.tokens?.days ?? [], days = Array.from({ length: 7 }, (_, k) => new Date(s.now).setHours(12, 0, 0, 0) - (6 - k) * 24 * HOUR).filter((t) => dayAt(t) >= all[0]?.day), of = (t) => all.find((d) => d.day === dayAt(t))?.written ?? 0;
  if (days.length < 2) return "";
  const top = Math.max(...days.map(of)), [unit, by] = top < 1e6 ? ["thousand", 1000] : ["million", 1e6], { usual } = dayOf(s, s.meters.value.tokens), name = (t) => new Date(t).toLocaleDateString("en-GB", { weekday: "short" });
  return `<section class="sec week" data-key="week"><header><h2>Tokens of the Week</h2><small>in ${unit}s${usual ? `, usually ${said(usual)} a day` : ""}</small></header>
    <ol style="--n:${days.length}">${days.map((t, k) => `<li class="${k === days.length - 1 ? "today" : ""}"><small>${of(t) && by > 1000 ? (of(t) / by).toFixed(1) : Math.round(of(t) / by)}</small><i style="height:${((of(t) / top) * 100).toFixed(1)}%"></i><small>${k === days.length - 1 ? "Today" : name(t)}</small></li>`).join("")}</ol></section>`;
}

/** One moment of the last hour, `ui.at` minutes ago: a line through all of Today's channels, and what was so then. Arrows lead along it as a pointer does.
 *  Of tokens nothing is said for a time in which a station worked that does not tell its own until it is done. */
export function moment(s, ui) {
  const ago = ui.at ?? 0, t = s.now - ago * MIN, x = 100 - (ago / 60) * 100, m = s.meters?.value;
  const at = linesOf(s).flatMap((l) => waysOf(s, l).flatMap((way) => way.visits.filter((v) => v.step !== null && !v.wait && v.from <= t && (v.to ?? Infinity) > t).map((v) => ({ way, name: l.steps[v.step].name, where: place(v.step, l.steps.length), isLate: v.to === null && !l.steps[v.step].own && m?.runs[v.run]?.tokens === null }))));
  const then = (points) => points.findLast((p) => p.t <= t)?.v ?? null, share = (all) => (!all ? null : ago ? then(halves(m, all)) : lately(m, all)), wrote = !m?.tokens || at.some((v) => v.isLate) ? null : ago ? then(written(m)) : m.tokens.now, /* now is what the channel says, and not a half minute that has just begun */ all = share(m?.processor?.all), own = share(m?.processor?.sia), full = share(m?.memory?.all);
  const facts = [wrote !== null && `${Math.round(wrote)} tokens a second`, all !== null && `Processor ${percent(all)}${own === null ? "" : `, SIA’s work ${percent(own)}`}`, full !== null && `Memory ${percent(full)}`].filter(Boolean);
  const when = ago ? `${clock(t)}, ${ago} min ago` : `${clock(t)}, now`, says = [when, ...(at.length ? at.map((v) => `${v.name}: ${v.way.title ?? "Without a title"}`) : ["No station worked"]), ...facts].join(". ");
  return `<div class="scrub" role="slider" tabindex="0" data-scrub aria-label="A moment of the last hour" aria-valuemin="-60" aria-valuemax="0" aria-valuenow="${-ago}" aria-valuetext="${esc(says)}"></div>
    ${ui.at === null || ui.at === undefined ? "" : `<i class="cross" style="left:${x.toFixed(2)}%"></i><div class="then ${x > 50 ? "before" : ""}" style="${x > 50 ? `right:${(100 - x).toFixed(2)}%` : `left:${x.toFixed(2)}%`}" aria-hidden="true"><h3>${when}</h3>${at.length ? `<ul>${at.map((v) => `<li ${v.where}><b>${esc(v.name)}</b> ${inline(v.way.title ?? "Without a title")}</li>`).join("")}</ul>` : "<p>No station worked</p>"}${facts.map((f) => `<p>${f}</p>`).join("")}</div>`}`;
}
