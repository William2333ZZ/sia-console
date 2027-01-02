// What a person is told while nobody sees the page. Pure functions: src/main.js shows the notice of the browser and takes it away.
import { done, isOutside, needsYou, knowsDone, knowsWaits, whatWaits, wouldShow } from "./work.js";
import { asks, headline, link, plain, project, wordOf } from "./parts.js";

/**
 * What the person knows of what waits for them: what needs them, and finished work that only their click brings into their folder.
 *   waits  what they saw or were told, and what waited when the page was loaded, by whatWaits(). null: not everything was looked at yet
 *   since  while it is not known what is finished: when the page was loaded. What was finished before that is not new once it is known. Else 0
 *   news   the issues among them that they were told and did not see
 *   came   those of these that came with the last read. With none there is nothing to tell
 */
export const NOTHING_YET = { waits: null, since: 0, news: [], came: [] };

const names = (issues) => issues.map(whatWaits), once = (all) => [...new Set(all)];

/**
 * The same after another read, or once the person sees the page or sees it no more. What could not be read may wait as before, so it is neither
 * over nor new later. An issue of which it is not known whether it waits is told once that is known.
 */
export function whatIsNew({ waits, since, news }, s, isSeen) {
  if (s.asOf === null || s.home?.viewOnly || (!waits && s.trouble.some((t) => t.soon))) return { waits, since, news, came: [] };
  const all = [...needsYou(s), ...done(s).filter(isOutside)], there = names(all), unsure = names(done(s).filter((i) => i.inFolder === null && !i.leftOut)); // of these nobody can tell now whether they are in the folder
  const isOld = (i) => !i.need && i.doneAt !== null && i.doneAt <= since, certain = all.filter((i) => i.unsure === null);
  const came = isSeen || !waits ? [] : certain.filter((i) => !waits.includes(whatWaits(i)) && !isOld(i));
  const isKnown = (i) => (i.need ? wouldShow(s, i) : knowsWaits(s) && !unsure.includes(whatWaits(i)));
  const told = names([...news, ...came]), unread = news.filter((i) => !there.includes(whatWaits(i)) && !isKnown(i));
  return {
    waits: once([...(waits ?? []).filter((w) => there.includes(w) || unsure.includes(w) || !knowsWaits(s)), ...(isSeen || !waits ? there : names(certain))]),
    since: knowsDone(s) && !unsure.length ? 0 : waits ? since : s.asOf,
    news: isSeen ? [] : [...unread, ...all.filter((i) => told.includes(whatWaits(i)))],
    came,
  };
}

/** The same once the person saw these, by whatWaits(), in another open tab. */
export const seenThere = ({ waits, since, news }, seen) => ({ waits: waits && once([...waits, ...seen]), since, news: news.filter((i) => !seen.includes(whatWaits(i))), came: [] });

const bare = (text) => plain(text).replaceAll("`", "");
/**
 * One notice for all that is new: { title, body, goes, tag }, `goes` being the address that a click leads to. The browser shows one notice of a
 * `tag`, so two open tabs that have the same to tell show it once.
 */
export function noticeOf(s, news) {
  const [i, ...more] = news, tag = names(news).map((name) => name.slice(0, 200)).sort().join("\n");
  if (more.length) return { title: `${news.length} New Things Wait for You`, body: news.map((x) => bare(x.title)).join("\n"), goes: "#/", tag };
  const of = bare(i.title), title = i.need ? headline(bare(asks(i)), 160) : of;
  return { title, body: [...(of === title ? [] : [of]), `${i.need ? wordOf(i) : `${wordOf(i)}${i.stuck ? "" : " for"} your folder`}, ${project(s, i.project).name}`].join("\n"), goes: link(i), tag };
}
