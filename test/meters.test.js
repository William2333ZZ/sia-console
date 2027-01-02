// What the work uses, on Today: what each channel draws and says, and that nothing is drawn or said which nobody measured.
import test from "node:test";
import assert from "node:assert/strict";
import { channels, isShort, moment, week } from "../src/meters.js";
import { min, stateOf, meters, dayBefore, line, wayOf, working } from "./page-state.js";

const GB = 1e9, words = (html) => html.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
const page = (more, shape, state = {}) => stateOf({ ...state, meters: meters(more, shape) });
/** One channel: { html, says, heard }, where `heard` is what stands for its picture. */
function channel(s, name) {
  const html = channels(s).split("<section ").find((x) => x.includes(`data-key="${name}"`));
  return html && { html, says: words(`<${html}`), heard: /class="strip".*? aria-label="([^"]*)"/.exec(html)?.[1] };
}
const lately = (n, value, before = null) => (k) => (k >= 360 - n ? value : before); // measured only in the last `n` steps

test("a page without meters has none, and one that has not looked yet, or could not, says so", () => {
  assert.equal(channels(stateOf({ meters: null })), "");
  assert.match(words(channels(stateOf({ meters: { at: null, value: null, error: null } }))), /^What the Work Uses Measuring…$/);
  assert.match(words(channels(stateOf({ meters: { at: null, value: null, error: "The disk is gone." } }))), /It could not be read: The disk is gone\.$/);
  assert.match(words(channels(stateOf({ meters: { ...meters(), at: min(5), error: "The disk is gone." } }))), /Tokens .* This is from \d+:\d\d\. Since then it could not be read: The disk is gone\.$/);
});

test("what this system cannot measure has no channel", () => {
  const names = (more) => [...channels(page(more)).matchAll(/<section class="channel[^s][^>]*data-key="(\w+)"/g)].map((m) => m[1]);
  assert.deepEqual(names({}), ["Tokens", "Processor", "Memory"]);
  assert.deepEqual(names({ processor: null }), ["Tokens", "Memory"]);
  assert.deepEqual(names({ processor: null, memory: null }), ["Tokens", "Disk"], "the disk stands with the memory, or alone");
  assert.deepEqual(names({ processor: null, memory: null, disk: null }), ["Tokens"]);
  assert.deepEqual(names({ tokens: null }), ["Processor", "Memory"], "a SIA that keeps no log of its tokens did not write 0 of them");
  assert.equal(week(page({ tokens: null })), "");
});

test("the time that nobody measured stays empty, and the channel says since when it is measured", () => {
  const { html, says, heard } = channel(page({}, { processor: lately(12, 50), sia: lately(12, 20) }), "Processor");
  const line = /class="whole" d="([^"]*)"/.exec(html)[1], xs = [...line.matchAll(/([\d.]+) [\d.]+/g)].map((m) => Number(m[1]));
  assert.equal(line.match(/M/g).length, 1);
  assert.ok(Math.min(...xs) > 960, `nothing is drawn before it was measured: from ${Math.min(...xs)} of 1000`);
  assert.match(says, /Measured since \d+:\d\d 50% of the processor in use/);
  assert.match(heard, /in the last hour\. Measured since \d+:\d\d\. At most 50% at/);
  const gap = channel(page({}, { processor: (k) => (k > 100 && k < 200 ? null : 50) }), "Processor").html;
  assert.equal(/class="whole" d="([^"]*)"/.exec(gap)[1].match(/M/g).length, 2, "a pause parts the line");
  assert.doesNotMatch(gap, /Measured since/);
  const none = channel(page({}, { processor: () => null, sia: () => null }), "Processor");
  assert.match(none.says, /Not known at this moment$/);
  assert.doesNotMatch(none.says, /\b0%/);
});

test("each channel has one verdict in plain words, and only what needs the person has a sign and a colour", () => {
  const says = (more, shape, name) => { const c = channel(page(more, shape), name); return [/<b>([^<]*)<\/b> [^<]*<\/span><\/p>/.exec(c.html)[1], /k-failed/.test(c.html)]; };
  for (const [now, word] of [[3, "At rest."], [30, "Normal."], [75, "Works hard."], [99, "At its limit."]]) assert.deepEqual(says({}, { processor: now, sia: now }, "Processor"), [word, false]);
  const memory = (level) => ({ memory: { used: 10 * 2 ** 30, size: 16 * 2 ** 30, level, all: Array(360).fill(62) } });
  assert.deepEqual([0, 1, 2].map((level) => says(memory(level), {}, "Memory")), [["Enough.", false], ["Fairly full.", false], ["Too full.", true]]);
  assert.match(channel(page({}, { processor: 78, sia: 68 }), "Processor").says, /78% of the processor in use Works hard\. It has room left\. SIA’s work 68% other programs 10%$/);
});

test("a processor that is busy with other programs says so before anything else", () => {
  const says = (processor, sia) => channel(page({}, { processor, sia }), "Processor").says.split("in use ").pop();
  assert.equal(says(100, 1.6), "At its limit, mostly for other programs. All work goes slower. SIA’s work 2% other programs 98%");
  assert.match(says(70, 5), /^Works hard, mostly for other programs\. It has room left\./);
  assert.match(says(98, 50), /^At its limit\. All work goes slower\. SIA’s work 50% other programs 48%$/, "of two about equal ones it names none");
  assert.match(says(100, () => null), /^At its limit\. All work goes slower\.$/, "where nobody knows SIA’s part, nothing is said of it");
  assert.match(says(20, 1), /^Normal\./, "whose it is matters only where it is much");
});

test("of the disk only how much is free is said, and below 10 GB what that means", () => {
  const disk = (free) => { const s = page({ disk: { free: free * GB, size: 994 * GB } }); return [channel(s, "Memory").says.split("by itself. ").pop().split("for more. ").pop(), isShort(s)]; };
  assert.deepEqual(disk(212), ["Disk: 212 GB free of 994 GB", []]);
  assert.deepEqual(disk(6.4), ["Little room on the disk: 6.4 GB free. SIA needs room to copy and test projects.", ["room on the disk"]]);
  assert.deepEqual([0, 1, 2].map((level) => isShort(page({ memory: { used: 1, size: 2, level, all: [] } }))), [[], [], ["memory"]], "a memory that is fairly full is no trouble: on many computers it is that every day");
  assert.deepEqual([stateOf({ meters: null }), page({ memory: null, disk: null })].map(isShort), [[], []]);
});

test("the tokens: what is written now, in this hour and today, and what is usual only once three days are known", () => {
  const day = (n, written) => ({ day: dayBefore(n), written, read: 0 }), tokens = (more) => ({ tokens: { ...meters().value.tokens, ...more } }), says = (more, state) => channel(page(tokens(more), {}, state), "Tokens").says;
  assert.match(says({ now: 118 }), /118 tokens a second Work goes on\. 324 thousand written and 20 million read in this hour\. Today 1\.05 million written\.$/);
  assert.match(says({ days: [day(2, 2e6), day(1, 4e6), day(0, 1e6)] }), /Work goes on\. .* Today 1 million written\.$/, "two days are no habit");
  for (const [today, word] of [[1e6, "A quiet day so far."], [3e6, "A usual day."], [5e6, "A busy day."]]) assert.match(says({ days: [day(3, 1e6), day(2, 3e6), day(1, 5e6), day(0, today)] }), new RegExp(`second ${word.replace(".", "\\.")} .*usually 3 million a day\\.$`));
  assert.match(says({ now: 0 }, { issues: [] }), /0 tokens a second At rest\. 324 thousand/);
  assert.match(says({ now: 4 }, { issues: [] }), /4 tokens a second In the last half minute\. 324 thousand/, "nothing is in work any more");
  const late = (tokens, state) => channel(page({ runs: { "a-4": { tokens: 0, processor: 3 }, "a-5": { tokens, processor: 3 } } }, {}, state), "Tokens").says;
  assert.match(late(null), /324 thousand tokens in this hour Counted late\. Some are known only once a call is over\./, "the number of now says nothing while one of the stations does not tell its own");
  assert.match(late(0), /90 tokens a second Work goes on\./);
  assert.match(late(null, { issues: [] }), /90 tokens a second/, "nothing is at work any more");
});

test("a bar of the tokens is the mean a second of half a minute, on an axis that ends at a round number", () => {
  const { html, heard } = channel(page({}, { tokens: (k) => (k <= 180 ? 2000 : 4000) }), "Tokens");
  const heights = [...new Set([...html.matchAll(/100V([\d.]+)h/g)].map((m) => 100 - Number(m[1])))];
  assert.match(html, /<small>400<\/small>/);
  assert.deepEqual(heights, [50, 100, 66.7], "of the newest half minute 20 seconds are known, and its bar still grows");
  assert.match(heard, /^Tokens that SIA wrote a second in the last hour\. At most 400 at \d+:\d\d\. 324 thousand written/);
  assert.match(channel(page({}, { tokens: 10 }), "Tokens").html, /<small>200<\/small>/, "a quiet hour does not look like a busy one");
});

test("the axis of the tokens stays while answers come and go: a long one at the edge of its half minute makes no higher bar for a moment", () => {
  const START = Math.floor(min(0) / 3e4) * 3e4, wrote = [506, 243, 1562, 859, 0, 0, 5100, 0, 0, 320, 0, 0]; // tokens in ten seconds, as SIA's real answers come: short ones, and a long one now and then
  const tops = Array.from({ length: 36 }, (_, n) => {
    const now = START + n * 1e4, all = Array.from({ length: 360 }, (_, k) => (k === 359 ? null : wrote[(((n + k) % 12) + 12) % 12])), s = { ...page({}, {}), now };
    return /class="scale"[^>]*><small>([^<]*)/.exec(channel({ ...s, meters: { ...s.meters, value: { ...s.meters.value, at: now, tokens: { ...s.meters.value.tokens, all } } } }, "Tokens").html)[1];
  });
  assert.deepEqual([...new Set(tops)], ["200"]);
});

test("a moment of the hour: which stations worked then, and every value of then", () => {
  const s = page({}, { processor: (k) => (k < 180 ? 20 : 80), sia: 10, memory: 60, tokens: 900 }, { issues: [working(5, { step: 0 })], lines: [line("default")], work: wayOf(5, ["0 50 40 on", "1 40 now"]) }), at = (ago) => words(moment(s, { at: ago }));
  assert.match(at(45), /45 min ago Implement Title 5 90 tokens a second Processor 20%, SIA’s work 10% Memory 60%$/);
  assert.match(at(5), /5 min ago Review Title 5 90 tokens a second Processor 80%/);
  assert.match(at(55), /No station worked/);
  assert.match(at(0), /, now Review Title 5 90 tokens a second Processor 80%/, "now is what the channels say");
  assert.match(words(moment(page({}, { processor: 50, sia: () => null }), { at: 5 })), /Processor 50% Memory/, "what is not known is no 0");
  const late = (visits, ago) => words(moment(page({ runs: { "a-5": { tokens: null, processor: 3 } } }, {}, { issues: [working(5, { step: 0 })], lines: [line("default")], work: wayOf(5, visits) }), { at: ago }));
  for (const ago of [0, 5]) assert.match(late(["0 50 40 on", "1 40 now"], ago), /Review Title 5 Processor/, "what this station writes is known once its call is over");
  assert.match(late(["0 50 40 on", "1 40 now"], 45), /Implement Title 5 90 tokens a second/, "and is known by now");
  assert.match(late(["1 40 10 on", "2 10 now"], 5), /Deliver Title 5 90 tokens a second/, "a station of SIA’s own writes none");
  assert.match(words(moment(page({ tokens: null }), { at: 0 })), /, now Implement Title 5 Processor/);
  const none = moment(s, { at: null });
  assert.equal(words(none), "", "nothing stands over the hour until somebody asks");
  assert.match(none, /role="slider" tabindex="0"[^>]* aria-valuenow="0" aria-valuetext="\d+:\d\d, now\. Review: Title 5\. /);
});

test("the week: a day on which nothing was asked had none, and a single day is no week", () => {
  const day = (n, written) => ({ day: dayBefore(n), written, read: 0 }), of = (days) => week(page({ tokens: { ...meters().value.tokens, days } }));
  assert.equal(of([day(0, 5)]), "");
  const html = of([day(3, 2e6), day(1, 4e6), day(0, 1e6)]);
  assert.deepEqual([...html.matchAll(/<li[^>]*><small>([\d.]+)<\/small><i style="height:([\d.]+)%/g)].map((m) => [m[1], m[2]]), [["2.0", "50.0"], ["0", "0.0"], ["4.0", "100.0"], ["1.0", "25.0"]]);
  assert.equal(week(stateOf({ meters: null })), "");
});
