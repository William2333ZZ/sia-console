// What a person hears of while nobody sees the page, and what stays silent. The click, the permission and the way back are in tell-page.test.js.
import { test } from "node:test";
import assert from "node:assert/strict";
import { NOTHING_YET, noticeOf, seenThere, whatIsNew } from "../src/tell.js";
import { whatWaits } from "../src/work.js";
import { NOW, advice, done, empty, failed, issue, left as leftTo, mayStart, project, question, review, stateOf, suggested, unread, working } from "./page-state.js";

const of = (...issues) => stateOf({ issues });
/** The issues in the notice after each of these reads, and none where a read brings no notice: [state, whether the person sees the page]. */
const told = (...reads) => {
  let known = NOTHING_YET;
  return reads.map(([s, isSeen = false]) => { known = whatIsNew(known, s, isSeen); return known.came.length ? known.news.map((i) => i.label) : []; });
};
const notice = (...news) => { const { tag, ...shown } = noticeOf(of(...news), news); return shown; };
/** The same state while something of it could not be read, or is read for the first time. */
const without = (what, s, soon = false) => ({ ...s, trouble: [{ what, project: null, text: "No answer.", since: null, ...(soon && { soon }) }] });

test("what comes while nobody sees the page is told once, and what waited before is not", () => {
  assert.deepEqual(told([of(question(1))], [of(question(1))], [of(question(1), failed(4))], [of(question(1), failed(4))]), [[], [], ["#4"], []], "the first read after the page was loaded tells nothing");
  assert.deepEqual(told([of()], [of(question(1))], [of(question(1), failed(4), review(3))]), [[], ["#1"], ["#1", "#3", "#4"]], "one notice stands for all that came since the person was here");
});

test("a tab that loaded itself again goes on with what it knew, and tells what came meanwhile", () => {
  const begun = whatIsNew({ ...NOTHING_YET, waits: [whatWaits(question(1))] }, unread(), false);
  assert.deepEqual(whatIsNew(begun, of(question(1), question(2)), false).came.map((i) => i.label), ["#2"]);
});

test("what the person saw, or has before them, is not told", () => {
  assert.deepEqual(told([of()], [of(question(1)), true], [of(question(1))], [of(question(1), question(2))]), [[], [], [], ["#2"]]);
  assert.deepEqual(told([of()], [of(question(1))], [of(question(1)), true], [of(question(1), question(2))]), [[], ["#1"], [], ["#2"]], "they came back in between");
});

test("the same thing with another advice is no news, and another question about the same issue is", () => {
  const asks = question(1), more = { ...asks, ...advice("yes"), need: { ...asks.need, why: "SIA would say: Text.", item: { ...asks.need.item, digest: "with the opinion" } } };
  const broke = failed(4), next = { ...asks, need: { ...asks.need, whole: "Which colour?", item: { ...asks.need.item, n: 9 } } };
  assert.deepEqual(told([of()], [of(asks, broke)], [of(more, { ...broke, ...advice("no") })], [of(next, { ...broke, begun: broke.begun + 1 })]), [[], ["#1", "#4"], [], ["#1", "#4"]]);
  assert.deepEqual(told([of(broke)], [of({ ...broke, title: "Another", ask: "Another text.", digest: "another" })]), [[], []], "somebody wrote the issue anew: it is the same failure");
  assert.deepEqual(told([of(broke)], [of({ ...broke, begun: broke.begun + 1 })]), [[], ["#4"]], "another try failed too");
});

test("what could not be read is neither over nor new later, and all else is told", () => {
  const [one, two] = [question(1), question(2)], away = without("inbox", of());
  assert.deepEqual(told([of(one)], [away], [of(one)], [of(one, two)]), [[], [], [], ["#2"]]);
  assert.deepEqual(told([of()], [of(one)], [away], [of(one)]), [[], ["#1"], [], []]);
  assert.deepEqual(told([without("runs", of())], [without("runs", of(one))]), [[], ["#1"]], "a record that stays broken silences nothing");
  assert.deepEqual(told([without("runs", of(one)), true], [of(one)]), [[], []], "they saw it beside the trouble");
  assert.deepEqual(told([away], [of(one)]), [[], ["#1"]], "nobody was shown that it waits");
});

test("before each part was looked at once nothing is told, as what comes then may wait for long", () => {
  assert.deepEqual(told([without("issues", of(), true)], [of(failed(4))], [of(failed(4), question(1))]), [[], [], ["#1"]]);
  assert.deepEqual(told([empty()], [stateOf({ issues: [question(1)], home: { ...empty().home, viewOnly: true } })], [stateOf({ issues: [question(1), question(2)], home: { ...empty().home, viewOnly: true } })]), [[], [], []], "SIA asks somebody else");
});

test("finished work that only a click of the person brings into their folder is told once, and no other finished work is", () => {
  const ready = done(7, { inFolder: false }), there = done(7, { inFolder: true }), unsure = done(7, { inFolder: null });
  assert.deepEqual(told([of()], [of(ready)], [of(ready)], [of(ready, question(1))]), [[], ["#7"], [], ["#1", "#7"]]);
  assert.deepEqual(told([of()], [of(there)], [of(unsure)], [of(done(7, { inFolder: false, leftOut: true }))]), [[], [], [], []]);
  assert.deepEqual(told([of()], [of(ready)], [of(unsure)], [of(ready)]), [[], ["#7"], [], []], "nobody could look into the folder in between");
  assert.deepEqual(told([of(ready)], [of(there)], [of(ready)]), [[], [], ["#7"]], "it was taken out of the folder, and SIA offers it again");
  const known = whatIsNew(whatIsNew(NOTHING_YET, of(), false), of(ready), false), left = (s) => whatIsNew(known, s, false).news.map((i) => i.label);
  assert.deepEqual([left(of(unsure)), left(without("runs", of())), left(of(there))], [["#7"], ["#7"], []], "its notice goes once it is in the folder");
  assert.deepEqual(notice(ready), { title: "Title 7", body: "Ready for your folder, my-app", goes: "#/i/%237" });
});

test("finished work that does not fit the folder any more is told as that, and not once more when that comes later", () => {
  const ready = done(7, { inFolder: false }), stuck = { ...ready, stuck: true };
  assert.deepEqual(told([of()], [of(stuck)], [of(stuck)]), [[], ["#7"], []]);
  assert.deepEqual(told([of()], [of(ready)], [of(stuck)], [of(ready)]), [[], ["#7"], [], []], "the person works on the same file, and Today has the card");
  assert.deepEqual(notice(stuck), { title: "Title 7", body: "Does not fit your folder, my-app", goes: "#/i/%237" });
});

test("finished work that may have waited when the page was loaded is no news, and one that the person left out is over", () => {
  const ready = done(7, { inFolder: false }), unsure = done(7, { inFolder: null }), out = done(7, { inFolder: null, leftOut: true });
  assert.deepEqual(told([of(unsure)], [of(ready)], [of(ready, question(1))]), [[], [], ["#1"]], "SIA had not looked into the folder yet");
  assert.deepEqual(told([of()], [of(unsure)], [of(ready)]), [[], [], ["#7"]], "it was finished after that, and SIA looks a few seconds later");
  const maybe = suggested(7, { unsure: "It may be in work." }), late = done(8, { inFolder: false, doneAt: NOW + 1 }), lands = { ...working(7), begun: ready.begun };
  for (const first of [without("issues", of()), without("runs", of(maybe)), without("server", of())]) {
    assert.deepEqual(told([first], [of(ready)], [of(ready, question(1))]), [[], [], ["#1"]], `${first.trouble[0].what} could not be read then`);
    assert.deepEqual(told([first], [first], [of(ready, late)], [of(ready, late)]), [[], [], ["#8"], []], "that one was finished since");
  }
  assert.deepEqual(told([of(lands)], [of(ready)]), [[], ["#7"]], "its work was over when the page was loaded, and it was on its way in");
  const known = whatIsNew(whatIsNew(NOTHING_YET, of(), false), of(ready), false);
  assert.deepEqual(whatIsNew(known, of(out), false).news, [], "its notice goes");
  const seen = seenThere(whatIsNew(NOTHING_YET, without("issues", of()), false), [whatWaits(question(1))]);
  assert.deepEqual(whatIsNew(seen, of(ready, question(1)), false).came, [], "another open tab changes nothing of that");
});

test("what is told waits for certain", () => {
  const left = review(3), maybe = { ...left, unsure: "Whether you merged it already is not known." };
  assert.deepEqual(told([of()], [of(maybe)], [of(left)]), [[], [], ["#3"]], "once that is known");
  assert.deepEqual(told([of(maybe)], [of(left)]), [[], []], "it was there when the page was loaded");
  assert.deepEqual(told([of()], [of(maybe), true], [of(left)]), [[], [], []], "they saw it");
  assert.deepEqual(told([of()], [of(left)], [of(maybe, question(1))]), [[], ["#3"], ["#1", "#3"]], "and one that was told stays, though GitHub does not answer now");
});

test("it is over when nothing of it waits any more, or the person is back", () => {
  const both = whatIsNew(whatIsNew(NOTHING_YET, of(), false), of(question(1), question(2)), false), left = (known) => known.news.map((i) => i.label).sort();
  const one = whatIsNew(both, of(question(2)), false);
  assert.deepEqual([left(both), left(one), one.came], [["#1", "#2"], ["#2"], []]);
  assert.deepEqual(whatIsNew(one, of(question(1), question(2)), true).came, [], "what comes while they look is on the page");
  assert.deepEqual(left(whatIsNew(one, of(), false)), []);
  assert.deepEqual(left(whatIsNew(both, of(question(1), question(2)), true)), []);
  const mixed = whatIsNew(whatIsNew(NOTHING_YET, of(), false), of(question(1), failed(4), leftTo(8)), false);
  assert.deepEqual([left(whatIsNew(mixed, without("runs", of()), false)), left(whatIsNew(mixed, without("inbox", of()), false))], [["#4", "#8"], ["#1", "#8"]], "where it could not be read whether that one still waits, it stays");
});

test("what the person saw in another open tab is not told, and what came after that is", () => {
  const [one, two, three] = [question(1), question(2), question(3)], left = (known) => known.news.map((i) => i.label);
  const known = whatIsNew(whatIsNew(NOTHING_YET, of(), false), of(one), false), saw = seenThere(known, [one, two].map(whatWaits));
  assert.deepEqual([left(known), left(saw)], [["#1"], []], "its notice goes");
  const then = whatIsNew(saw, of(one, two, three), false);
  assert.deepEqual([left(then), then.came.map((i) => i.label)], [["#3"], ["#3"]]);
  assert.deepEqual(whatIsNew(seenThere(NOTHING_YET, [whatWaits(one)]), of(one, two), false).came, [], "the first read of this tab tells nothing, as before");
  const often = (next) => Array.from({ length: 9 }).reduce(next, known).waits.length;
  assert.deepEqual([often((k) => seenThere(k, [one, two].map(whatWaits))), often((k) => whatIsNew(k, of(one, two), true))], [2, 2], "that is said every five seconds, and kept once");
});

test("a notice about one thing: what SIA asks, as Today has it, then the issue, then what it is and its project", () => {
  assert.deepEqual(notice(question(1)), { title: "Which format?", body: "Title 1\nQuestion, my-app", goes: "#/i/%231" });
  assert.deepEqual(notice(mayStart(2)), { title: "May SIA start this?", body: "Title 2\nQuestion, my-app", goes: "#/i/%232" });
  assert.deepEqual(notice(review(3)), { title: "The list is sorted by date.", body: "Title 3\nReady to judge, my-app", goes: "#/i/%233" });
  assert.deepEqual(notice(failed(4)), { title: "The check failed: 3 tests.", body: "Title 4\nDid not work, my-app", goes: "#/i/%234" });
  assert.deepEqual(notice(failed(4, { need: { ...failed(4).need, text: null } })), { title: "Title 4", body: "Did not work, my-app", goes: "#/i/%234" }, "SIA did not say why, and the title does not stand there twice");
});

test("its texts are plain: no marks, and of a long question the first sentence", () => {
  const long = `Should \`npm test\` go on **without** the old files? ${"There is more to say about it. ".repeat(20)}\n\nAnd more.`;
  assert.deepEqual(notice(question(1, { text: long }, { title: "Drop `old/` **now**" })), { title: "Should npm test go on without the old files?", body: "Drop old/ now\nQuestion, my-app", goes: "#/i/%231" });
});

test("a notice about several: how many, and their titles", () => {
  assert.deepEqual(notice(question(1), failed(4)), { title: "2 New Things Wait for You", body: "Title 1\nTitle 4", goes: "#/" });
});

test("two open tabs that have the same to tell give the notice one name, and with something more in it it is another", () => {
  const s = of(question(1), question(2)), [one, two] = s.issues, tag = (...news) => noticeOf(s, news).tag;
  assert.equal(tag(one, two), tag(two, one), "one tab heard of them one by one, the other of both at once");
  assert.notEqual(tag(one), tag(one, two));
  assert.ok(tag({ ...one, need: { ...one.need, whole: "A long question. ".repeat(999) } }).length < 300);
});
