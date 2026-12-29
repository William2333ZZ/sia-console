// The page in a real browser on the real server; only `sia`, `gh` and `claude` are fakes. Skipped where there is no Chrome.
import { test } from "node:test";
import assert from "node:assert/strict";
import { CHROME } from "./chrome.js";
import { QUESTION, at, browser, issue, line, open, run } from "./window.js";

/** What stands over the edge or is cut, by the width of the screen: a phone shows a page that is too wide smaller, and then innerWidth is that of the page. */
const tooWide = (w) => `(() => { const cut = (e) => { const c = getComputedStyle(e); return c.overflowX === "hidden" && e.scrollWidth > e.clientWidth + 1 && c.textOverflow !== "ellipsis"; };
  return [...document.querySelectorAll("#app *")].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 1 && !e.closest("svg, .sr, .sidebar, .skip") && (r.right > ${w} + 1 || cut(e)); }).map((e) => e.outerHTML.slice(0, 120)); })()`;

/** Where a comma or a stop stands apart from its word: in a row with a gap, words and what stands beside them are pieces of their own. */
const TORN = `[...document.querySelectorAll("#app *")].filter((e) => /flex|grid/.test(getComputedStyle(e).display) && [...e.childNodes].some((n) => n.nodeType === 3 && n !== e.firstChild && /^\\s*[,.;:)]/.test(n.data))).map((e) => e.outerHTML.slice(0, 160))`;

test("the page in a browser", { skip: !CHROME && "there is no Chrome here", concurrency: 6, timeout: 100_000 }, async (t) => {
  const it = (name, f) => t.test(name, f);

  it("the key leaves the address; a click answers, Undo takes it back, a key answers again, and SIA gets it once", async () => {
    const p = await open();
    assert.equal(await p.evaluate("location.hash"), "#/");
    await p.sees("Which day starts a week?");
    await p.click("text=Monday");
    await p.sees("Undo");
    await p.gone("Which day starts a week?");
    await p.click("text=Undo");
    await p.sees("Which day starts a week?");
    assert.deepEqual(p.calls(), [], "nothing was sent");
    await p.evaluate(`location.hash = "#/i/%235"`);
    await p.sees("In your own words".replace("In", "Or in"));
    await new Promise((ok) => setTimeout(ok, 600)); // a key answers only what the person had the time to read
    await p.key("2");
    await p.gone("Which day starts a week?");
    assert.equal(await p.ran("answer"), "answer 14 Sunday");
    await p.gone("Undo");
    assert.deepEqual(p.calls(), ["answer 14 Sunday"]);
    assert.deepEqual(p.faults, []);
  });

  it("what SIA refuses: why, on the page; the issue is back, the words are in their field, and Try Again sends them", async () => {
    const p = await open({ hash: "#/i/%235", sia: { items: [QUESTION], refuse: { answer: "Item 14 is closed already." } } });
    await p.click("#own");
    await p.type("The first of the two, please");
    await p.key("Meta+Enter");
    await at(p, "#/i/#6"); // the next one that waits
    await p.sees("Your answer on #5 did not reach SIA. Item 14 is closed already.");
    await p.evaluate(`location.hash = "#/i/%235"`);
    assert.equal(await p.until(`document.querySelector("#own")?.value`), "The first of the two, please");
    p.script({ items: [QUESTION] });
    await p.click("text=Try Again");
    assert.equal(await p.ran("answer"), "answer 14 The first of the two, please");
    await p.gone("did not reach SIA");
    assert.deepEqual(p.faults.filter((f) => !/status of 502/.test(f)), []);
  });

  it("Undo takes back the move that it names, until that one is sent, and never ends a pause", async () => {
    const p = await open({ hash: "#/i/%232" }), notice = () => p.evaluate(`document.querySelector("#notice").innerText.replace(/\\s+/g, " ")`);
    await p.sees("Text 2");
    await p.goOn(600);
    await p.key("x");
    await p.sees("Dropped #2");
    await p.key("p");
    await p.sees("You paused SIA");
    assert.doesNotMatch(await notice(), /Undo/, "a pause is sent at once");
    await p.key("Meta+z");
    await p.sees("Undone: Dropped #2");
    await p.key("Meta+z");
    await p.sees("Too late to undo.");
    assert.match(await p.says(), /You paused SIA/);
    await p.ran("pause");
    p.script({ items: [QUESTION], refuse: { order: "SIA is updating itself." } });
    await p.goOn(600);
    await p.key("x");
    await p.hover("#notice .notice");
    assert.match(await notice(), /Dropped #2 .*Undo/);
    await p.sees("Your no on #2 did not reach SIA. SIA is updating itself.");
    assert.doesNotMatch(await notice(), /Undo/, "it is sent, and the notice still stands under the pointer");
    await p.key("Meta+z");
    await p.sees("Nothing to undo. It did not reach SIA");
    assert.deepEqual(p.calls().filter((c) => /pause/.test(c)), ["pause"]);
  });

  it("a server that goes away: since when, and what was clicked meanwhile did not arrive and can be put away", async () => {
    const p = await open();
    await p.sees("Which day starts a week?");
    await p.stop();
    await p.sees("does not answer. What you see is from");
    await p.click("text=Monday");
    await p.sees("Your answer on #5 did not reach SIA. The page's server does not answer. Nothing was sent.");
    await p.sees("Which day starts a week?");
    await p.click("text=Put Away");
    await p.gone("did not reach SIA");
    assert.deepEqual(p.faults.filter((f) => !/ERR_CONNECTION_REFUSED|ERR_EMPTY_RESPONSE/.test(f)), []); // the second: it went away while a request was under way
  });

  it("the keyboard alone: through the rows, into an issue, back, to the views, the menus, the finder and the sheet", async () => {
    const p = await open(), focus = () => p.evaluate("document.activeElement.innerText || document.activeElement.id");
    await p.sees("Which day starts a week?");
    await p.goOn(600);
    for (const key of ["j", "j"]) await p.key(key);
    assert.match(await focus(), /did not|failed/i);
    await p.key("Enter");
    await p.until(`document.querySelector(".issue")`);
    await p.key("Escape");
    await at(p, "#/");
    for (const key of ["g", "n"]) await p.key(key);
    await p.until(`document.querySelector(".queue")`);
    await p.key("j");
    await p.key("Shift+F10");
    await p.until(`document.querySelector("#pop [role=menu]")`);
    await p.key("ArrowDown");
    assert.match(await focus(), /Keep for Later/);
    await p.key("Enter");
    await p.sees("waits among the suggestions");
    await p.key("Meta+z");
    await p.sees("Undone:");
    await p.key("Meta+k");
    await p.type("lines");
    await p.key("Enter");
    await p.until(`document.querySelector("main[data-view=lines]")`);
    await p.key("?");
    await p.sees("Keyboard Shortcuts");
    await p.key("Escape");
    await p.until(`!document.querySelector("dialog")`);
    await p.key("n");
    await p.type("my words come first");
    assert.equal(await p.until(`document.querySelector("#asktext")?.value`), "my words come first");
    assert.equal(await p.evaluate(`document.querySelector("[data-in=askProject]").value`), "my-app", "with one project of one's own, that is the one");
    await p.key("Escape");
    await p.until(`!document.querySelector("dialog")`);
    assert.deepEqual([p.calls(), p.faults], [[], []]);
  });

  it("asking, with the leader's help: its draft can be changed, SIA gets it, and its page is found under the new number", async () => {
    const card = JSON.stringify({ kind: "order", repo: "my-app", title: "Show the week number", body: "Beside each week.\n\nDone when: it is there." });
    const p = await open({ claude: { reply: `I wrote it down.\n\n\`\`\`sia-proposal\n${card}\n\`\`\`` } });
    await p.key("n");
    await p.type("I want to see the number of the week.");
    await p.click("text=Let SIA Write It");
    await p.until(`document.querySelector('[data-in=cardTitle]')?.value === "Show the week number"`);
    await p.click("[data-in=cardTitle]");
    await p.type(" in the calendar");
    await p.click("text=Start");
    await p.click("#notice a");
    assert.match(await p.ran("order add"), /--project=my-app --title=Show the week number in the calendar/);
    await p.until(`document.querySelector(".issue")?.innerText.includes("#7")`);
    assert.equal(await p.ran("approve"), "approve 7");
    assert.deepEqual(p.faults, []);
  });

  const ago = (min) => new Date(Date.now() - min * 6e4).toISOString(), visits = (...all) => ({ started: ago(all[0][1]), stations: all.map(([station, from, to]) => ({ station, start: ago(from), end: to === undefined ? null : ago(to) })) });
  const LONG = "paper-forms-to-web-pages-for-all-offices-in-the-whole-country";
  const LINES = [line("default", ["my-app"]), line(LONG, ["forms"], { copy: 2, purpose: "It reads each form, plans the pages, draws them and builds them. ".repeat(4) }), line("default", ["sia"], { delivers: "version" })];
  const TWO = { projects: { "my-app": { repo: "me/my-app", goal: "A calendar for everybody." }, forms: { repo: "me/forms" } } };
  const WORK = [run(5, 5, "waiting", visits(["implement", 50, 21], ["wait", 21])), run(6, 6, "failed", visits(["implement", 90, 80], ["review", 80, 70])), run(2, 2, "running", { ...visits(["implement", 110, 10], ["review", 10, 9.9], ["implement", 9.9, 4], ["review", 4]), ended: null })];

  // Names and titles that a person may well write: a path, one long word, a station with a sentence for a name
  const PATH = "src/components/workbench/panels/timeline/hours-of-one-line/index.integration.test.js", WORD = "Donaudampfschifffahrtselektrizitaetenhauptbetriebswerkbauunterbeamtengesellschaft";
  const NAMES = ["Read the forms", "Accessibility review", "Compare each page with the paper that it came from", "Rechtsschutzversicherungsgesellschaftspruefstelle", "Deliver"];
  const named = (id, names) => line(id, [id], { stations: names.map((label, k) => ({ id: `s${k}`, station: `s${k}`, label, by: k < names.length - 1 ? "agent" : "kernel", back: null })) });
  const LONG_NAMES = {
    lines: [...LINES, named("long", NAMES), named("short", NAMES.filter((x) => x.length < 24)), named("calm", NAMES)],
    config: { projects: { ...TWO.projects, long: { repo: "me/long" }, short: { repo: "me/short" }, calm: { repo: "me/calm" } } },
    issues: [2, 3, 4, 5, issue(6, { title: `Move ${PATH} to where the others are` }), ...[[7, "long"], [8, "long"], [9, "long"], [10, "short"], [11, "short"]].map(([n, id]) => issue(n, { labels: [`project:${id}`], title: n % 2 ? `See to ${PATH}` : WORD }))],
    runs: [...WORK, ...[[7, "long", "failed", ["s0", 170, 120], ["s1", 120, 90], ["s2", 90, 80]], [8, "long", "running", ["s0", 150, 100], ["s1", 100, 70], ["s2", 70, 60], ["s3", 60]], [9, "long", "running", ["s0", 100, 90], ["s1", 90]], [10, "short", "failed", ["s0", 100, 90], ["s1", 90, 60]], [11, "short", "running", ["s0", 70, 60], ["s1", 60]]]
      .map(([n, id, state, ...way]) => run(n, n, state, { agency: id, line: id, ...visits(...way), ...(state === "running" ? { ended: null } : {}) }))],
  };

  it("the name of a station is never covered, on the page of its Line, among all Lines and on Today, however long it is", async () => {
    const p = await open(LONG_NAMES);
    // What is painted over a part of a name, or that it is cut off there. The place for a finger may be larger than what one sees.
    const covered = `(() => {
      const texts = (e) => { const all = document.createRange(); all.selectNodeContents(e); return [...all.getClientRects()].filter((r) => r.width > 2); };
      const paints = (e, x, y) => { const c = getComputedStyle(e), filled = c.backgroundColor !== "rgba(0, 0, 0, 0)" || c.backgroundImage !== "none"; return [...(filled ? e.getClientRects() : []), ...[...e.childNodes].filter((n) => n.nodeType === 3).flatMap(texts)].some((r) => x >= r.left && x <= r.right && y >= r.top && y <= r.bottom); };
      document.querySelectorAll(".count").forEach((e) => (e.textContent = "30+"));
      return [...document.querySelectorAll(".bands h3, .nows .at, .stop h3, .stations b, .axis i, .way small")].filter((e) => e.getClientRects().length).flatMap((e) => {
        e.scrollIntoView({ block: "center" });
        const over = texts(e).flatMap((r) => Array.from({ length: Math.floor(r.width / 6) }, (_, k) => [r.left + 1 + k * 6, r.top + r.height / 2])).flatMap(([x, y]) => {
          const stack = document.elementsFromPoint(x, y), k = stack.findIndex((o) => o === e || e.contains(o));
          return k < 0 ? ["is cut off"] : stack.slice(0, k).filter((o) => paints(o, x, y)).map((o) => "is under " + o.outerHTML.slice(0, 90));
        });
        return over.length ? [e.innerText + " " + over[0]] : [];
      });
    })()`;
    for (const [w, h] of [[1440, 900], [1024, 768], [768, 1024], [375, 812]]) for (const hash of ["#/", "#/lines", "#/line/long", "#/line/short"]) {
      await p.size(w, h);
      await p.evaluate(`location.hash = "${hash}"`);
      await p.until(hash.length < 8 ? `document.querySelector("${hash === "#/" ? ".rec .bands" : ".floor"}")` : `document.querySelector(".hours") && document.querySelector("h1").innerText === "${hash.slice(7)}"`);
      assert.deepEqual(await p.evaluate(covered), [], `${hash} at ${w}`);
    }
    assert.deepEqual(p.faults, []);
  });

  it("an issue that takes longer than usual says so on its page, and it can be seen there", async () => {
    const before = [21, 22, 23, 24, 25].map((n) => run(n, n, "succeeded", { ...visits(["implement", 210, 205], ["review", 205, 200], ["check", 200, 199], ["land", 199, 198]), ended: ago(198) }));
    const p = await open({ lines: LINES, config: TWO, runs: [...before, run(2, 2, "running", { ...visits(["implement", 40]), ended: null })], hash: "#/i/%232" });
    await p.sees("Longer than usual");
    assert.ok(await p.evaluate(`[...document.querySelectorAll("main *")].find((e) => !e.children.length && e.textContent === "Longer than usual").checkVisibility({ opacityProperty: true })`));
  });

  it("the Lines: an issue stands at its station; a click or Enter opens a Line and the issue, Escape goes back; the wish for a Line names it", async () => {
    const p = await open({ lines: LINES, config: TWO, runs: WORK, hash: "#/lines" });
    assert.match(await p.until(`document.querySelector(".stop.busy.lit")?.innerText`), /Implement\s+1 waits for you\s+Order 5\s+Question/);
    await p.click("text=Default Line");
    await at(p, "#/line/default");
    await p.hover(".nows a");
    assert.ok(await p.until(`document.querySelectorAll(".bands .same").length`), "pointing at an issue shows its way");
    await p.click(".nows a");
    await p.until(`document.querySelector(".issue")`);
    await p.key("Escape");
    await at(p, "#/line/default");
    await p.click("text=Ask for a Change to This Line…");
    await p.sees("Ask for a Change to “Default Line”");
    await p.type("Look at the pictures too");
    await p.key("Escape");
    await p.until(`!document.querySelector("dialog")`);
    await p.click("text=Ask for a Change to This Line…");
    assert.equal(await p.until(`document.querySelector("#asktext")?.value`), "Look at the pictures too", "what was typed is still there");
    await p.key("Meta+Enter");
    const wish = await p.ran("order add");
    assert.match(wish, /--title=Default Line: Look at the pictures too/);
    assert.doesNotMatch(wish, /--project/, "it is for SIA itself");
    await p.key("Escape");
    await p.key("Meta+k");
    await p.type("all-offices");
    await p.key("Enter");
    await at(p, `#/line/${LONG}-2`);
    assert.deepEqual(p.faults, []);
  });

  it("the keyboard keeps its place: it goes with an issue to the next station, and on to a neighbour when the issue is gone", async () => {
    const p = await open({ lines: LINES, config: TWO, runs: WORK, hash: "#/lines" }), RUN3 = run(3, 3, "running", { ...visits(["implement", 1]), ended: null });
    const now = (text) => p.until(`document.activeElement.innerText?.startsWith(${JSON.stringify(text)}) && (document.activeElement.closest(".stop")?.querySelector("h3").innerText ?? "nowhere")`), focus = (css) => p.evaluate(`document.querySelector(${JSON.stringify(css)}).focus()`);
    await p.until(`document.querySelectorAll(".piece").length === 3`);
    await focus(".piece[data-issue='#2'] .main");
    assert.match(await now("Order 2"), /^Review/);
    p.tell.runs([...WORK.slice(0, 2), run(2, 2, "running", { ...visits(["implement", 110, 10], ["review", 10, 9.9], ["implement", 9.9, 4], ["review", 4, 1], ["check", 1]), ended: null })]);
    await p.until(`document.querySelector(".piece[data-issue='#2']")?.closest(".stop").innerText.startsWith("Check")`);
    assert.match(await now("Order 2"), /^Check/);
    await focus(".stop.in .end"); // Order 3 is the next one
    p.tell.runs([...WORK, RUN3]);
    await p.until(`document.querySelector(".piece[data-issue='#3']")`);
    assert.match(await now("Order 3"), /^Implement/, "it began, and stands at its first station");
    await focus(".piece[data-issue='#6'] .main");
    p.tell.issues([2, 3, 4, 5, issue(6, { state: "closed", state_reason: "not_planned", closed_at: ago(0) })]);
    await p.until(`!document.querySelector(".piece[data-issue='#6']")`);
    assert.match(await now("Order 2"), /^Review/, "the one that stood beside it");
    assert.deepEqual(p.faults, []);
  });

  it("Return decides only on what the person had the time to read: not on a question that just came, nor on a neighbour", async () => {
    const other = { ...QUESTION, number: 15, text: QUESTION.text.replaceAll("Which day starts a week?", "Which month starts a year?").replace("Monday", "January").replace("Sunday", "April") };
    const p = await open(), clock = (ms) => p.evaluate(`performance.now = () => ${ms}`), focused = () => p.evaluate(`document.activeElement.innerText`);
    await p.sees("Which day starts a week?");
    await p.evaluate(`document.querySelector("[data-do=answer]").focus()`);
    await clock(1e7);
    p.script({ items: [other] });
    await p.sees("Which month starts a year?");
    assert.match(await focused(), /January/, "the focus is where it was, on the first choice, and that is another one now");
    await p.key("Enter");
    assert.match(await p.says(), /Which month starts a year\?/);
    await clock(1e7 + 500);
    await p.key("Enter");
    assert.equal(await p.ran("answer"), "answer 15 January");
    assert.deepEqual([p.calls(), p.faults], [["answer 15 January"], []]);
  });

  it("an issue that starts by itself: what was meant to keep it for later does not stop its work", async () => {
    const p = await open({ hash: "#/i/%233" }), button = `document.querySelector(".toolbar [data-do=hold]")`;
    await p.until(`${button}?.innerText === "Keep for Later"`);
    await p.evaluate(`${button}.focus()`);
    await p.holdClock();
    p.tell.runs([run(3, 3, "running")]);
    await p.until(`${button}?.innerText === "Stop"`);
    for (const key of ["l", "Enter"]) await p.key(key);
    assert.equal(await p.evaluate(`document.querySelector("#notice").innerText`), "");
    await p.goOn(600);
    await p.key("l");
    await p.sees("Stopped. What was changed so far is kept");
  });

  it("where an issue goes from under the focus, its neighbour's title has it, and no button of the neighbour", async () => {
    const p = await open({ sia: {}, runs: [], issues: [4, 7, 8], hash: "#/next" }), rows = `[...document.querySelectorAll("main [data-row]:has([data-do=dismiss])")]`;
    const [, near, last] = await p.until(`${rows}.length === 3 && ${rows}.map((e) => e.dataset.issue)`);
    await p.evaluate(`${rows}[2].querySelector("[data-do=dismiss]").focus()`);
    p.tell.issues([4, 7, 8].map((n) => (`#${n}` === last ? issue(n, { state: "closed", state_reason: "not_planned", closed_at: new Date().toISOString() }) : issue(n))));
    await p.until(`${rows}.length === 2`);
    assert.deepEqual([await p.evaluate(`[document.activeElement.className, document.activeElement.closest("[data-row]")?.dataset.issue]`), p.calls(), p.faults], [["main", near], [], []]);
  });

  it("the keyboard after a list unfolds: it stands on the first one that came", async () => {
    const lost = (n) => run(n, n, "failed", visits(["implement", 100 + n, 90 + n], ["review", 90 + n, 40 + n])), p = await open({ lines: LINES, config: TWO, issues: [4, 5, 7, 8, 9, 10], runs: [4, 5, 6, 7, 8, 9, 10].map(lost), hash: "#/lines" }); // Order 6 is in no list any more, so its title is no link
    const unfold = async (css) => {
      const all = `[...document.querySelectorAll("${css} li:not(.rest)")]`, had = await p.until(`${all}.length`);
      await p.evaluate(`document.querySelector("${css} [data-do=open]").focus()`);
      await p.key("Enter");
      await p.until(`${all}.length > ${had}`);
      for (const width of [1400, 1440]) await p.size(width, 900); // the page is drawn anew
      await p.evaluate("new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)))");
      return [await p.evaluate(`${all}.indexOf(document.activeElement.closest("li"))`), had];
    };
    for (const [hash, css] of [["#/lines", ".stop.lit"], ["#/line/default", ".stations"]]) {
      await p.evaluate(`location.hash = "${hash}"`);
      const [focused, first] = await unfold(css);
      assert.equal(focused, first, hash);
    }
    assert.deepEqual(p.faults, []);
  });

  it("many that wait at one station: the count on the page of the Line leads to the first of the others, by name", async () => {
    const p = await open({ lines: LINES, config: TWO, hash: "#/line/default", runs: [4, 5, 6].map((n) => run(n, n, "failed", visits(["implement", 60 + n, 40 + n]))) });
    await p.click("text=2 more wait for you");
    assert.match(await p.evaluate("document.activeElement.innerText"), /^Order 5\s+Question, /);
    assert.equal(await p.evaluate("location.hash"), "#/line/default");
    assert.deepEqual(p.faults, []);
  });

  it("a phone stays a phone while something on the page is wider than it, as when it is turned", async () => {
    const p = await open({ lines: LINES, config: TWO, runs: WORK, size: [390, 844] });
    await p.evaluate(`document.body.style.minWidth = "700px"`);
    await p.until("innerWidth === 700");
    await p.evaluate(`dispatchEvent(new Event("resize"))`);
    assert.equal(await p.evaluate("document.documentElement.dataset.room"), "phone");
  });

  it("on the phone the bar at the end covers nothing: the last thing of a page stands above it", async () => {
    const p = await open({ lines: LINES, config: TWO, runs: WORK, size: [375, 600] });
    for (const [hash, last, bar] of [["#/line/default", ".stations + .btn", ".low-bar"], ["#/", "main > :last-child", ".low-bar"], ["#/i/%234", "main > :last-child", ".actions"], ["#/i/%232", "main > :last-child", ".actions"]]) {
      await p.evaluate(`location.hash = "${hash}"`);
      await p.until(`document.querySelector(${JSON.stringify(last)}) && document.querySelector("${bar}")`);
      await p.evaluate("scrollTo(0, 1e6)");
      assert.ok(await p.evaluate(`document.querySelector(${JSON.stringify(last)}).getBoundingClientRect().bottom <= document.querySelector("${bar}").getBoundingClientRect().top`), hash);
    }
  });

  it("Do It puts a suggestion in line and Start what is asked for, and nothing is sent while it can be undone", async () => {
    const p = await open({ hash: "#/i/%234" });
    await p.click("text=Do It");
    await p.sees("#4 is up next");
    await p.click("text=Undo");
    await p.sees("Undone:");
    await p.click("text=Do It");
    await p.sees("#4 is up next");
    assert.deepEqual(p.calls(), []);
    await p.key("n");
    await p.type("Something new");
    await p.key("Tab");
    await p.key("m"); // the project, by its first letter
    await p.sees("Keep for Later");
    await p.key("Meta+Enter");
    await p.ran("order add");
    await p.ran("approve 7");
    await p.key("n");
    await p.type("Another day");
    await p.click("dialog [data-do=askLater]");
    await p.sees("saved among the suggestions");
    await p.ran("order add --project=my-app --title=Another day");
    await new Promise((ok) => setTimeout(ok, 500)); // a yes would come right after it
    assert.deepEqual(p.calls().map((c) => c.replace(/ --body-file.*/, "")), ["approve 4", "order add --project=my-app --title=Something new", "approve 7", "order add --project=my-app --title=Another day"]);
    assert.deepEqual(p.faults, []);
  });

  it("an issue that SIA left to the person is read and started from what waits for them", async () => {
    const left = { number: 3, at: new Date(Date.now() - 6e4).toISOString(), by: "keeper", text: "Approve this Order? #4 “Order 4”\nWhy you are asked: The keeper leaves this one to you.", marked: true, order: "#4", why: "Two ways are open." };
    const p = await open({ sia: { items: [], handed_up: [left] }, runs: [] });
    await p.sees("SIA left it to you. Its reason: Two ways are open.");
    await p.click("text=Look at It");
    await at(p, "#/i/#4");
    await p.sees("Text 4");
    await p.click("text=Start it");
    await p.sees("#4 is up next");
    assert.equal(await p.ran("approve"), "approve 4");
    await p.click("text=Today");
    await p.sees("Nothing Waits for You");
    assert.deepEqual([p.calls(), p.faults], [["approve 4"], []]);
  });

  it("what is pressed twice decides once: what stands there then takes a key or a click only half a second later", async () => {
    const p = await open({ hash: "#/next", sia: {}, runs: [], issues: [2, 3, 4, 7, 8, 9] }), left = () => p.evaluate(`[...document.querySelectorAll("main .suggested")].map((r) => r.dataset.issue).join(" ")`);
    await p.sees("Order 9");
    await p.goOn(600);
    await p.holdClock();
    await p.evaluate(`document.querySelector('[data-issue="#7"] .main').focus()`);
    await p.key("a");
    assert.equal(await p.evaluate(`document.activeElement.closest("[data-row]").dataset.issue`), "#4", "the next one has the focus");
    await p.key("a");
    assert.equal(await left(), "#4 #8 #9");
    await p.goOn(600);
    await p.key("a");
    assert.equal(await left(), "#8 #9");
    const its = '[data-issue="#9"] [data-do=accept]', { x, y } = await p.evaluate(`(({ x, y, width, height }) => ({ x: x + width / 2, y: y + height / 2 }))(document.querySelector(${JSON.stringify(its)}).getBoundingClientRect())`);
    const press = async () => { for (const type of ["mousePressed", "mouseReleased"]) await p.send("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1 }); };
    await p.click(its);
    await p.until(`document.elementFromPoint(${x}, ${y})?.closest('[data-issue="#8"] [data-do=accept]')`);
    await press();
    assert.equal(await left(), "#8");
    await p.goOn(600);
    await press();
    assert.equal(await left(), "");
    assert.deepEqual(p.faults, []);
  });

  it("Do It in the row of a suggestion that is not what the person read any more: its page opens, and nothing is sent before they say it there", async () => {
    const p = await open({ hash: "#/i/%234", sia: {}, runs: [], issues: [4] });
    await p.sees("Text 4");
    await p.evaluate(`location.hash = "#/next"`);
    p.tell.issues([issue(4, { body: "Another text" }), 8]);
    await p.evaluate(`dispatchEvent(new Event("focus"))`);
    await p.sees("Order 8");
    await p.click('[data-issue="#4"] [data-do=accept]');
    await at(p, "#/i/#4");
    await p.sees("#4 is not what you read any more. Nothing was sent; read it again.");
    await p.sees("Another text");
    await p.click("text=OK");
    await p.click("text=Do It");
    await p.sees("#4 is up next");
    assert.deepEqual(p.faults, []);
  });

  it("what is asked for is filed, and SIA does not start it: the page leads there and does not offer to ask for it once more", async () => {
    const p = await open({ sia: { items: [QUESTION], refuse: { approve: "Order #7 has no goal." } } });
    await p.key("n");
    await p.type("Something new");
    await p.key("Tab");
    await p.key("m"); // the project, by its first letter
    await p.sees("Keep for Later");
    await p.key("Meta+Enter");
    await p.sees("What you asked for, “Something new”, did not start. It is filed as #7, and it waits for a yes: SIA did not start it. Order #7 has no goal.");
    assert.deepEqual(await p.evaluate(`[...document.querySelectorAll(".banner button")].map((b) => b.innerText)`), ["Put Away"]);
    await p.click(".banner a");
    await at(p, "#/i/#7");
    await p.sees("Do It");
    assert.deepEqual(p.faults.filter((f) => !/status of 502/.test(f)), []);
  });

  it("only a person's click counts, and a held key does nothing twice", async () => {
    const p = await open();
    await p.sees("Which day starts a week?");
    await p.evaluate(`[...document.querySelectorAll("[data-do=answer]")].forEach((b) => b.click()); dispatchEvent(new KeyboardEvent("keydown", { key: "p", bubbles: true }))`);
    assert.doesNotMatch(await p.says(), /Undo|You paused/);
    await p.key("p");
    await p.sees("You paused SIA");
    assert.match(await p.ran("pause"), /^pause/);
    await p.click("text=Start Again");
    await p.gone("You paused SIA");
    await p.ran("unpause");
    assert.deepEqual(p.faults, []);
  });

  it("a page without its key is locked and says nothing of the home; the right link opens it", async () => {
    const p = await open(), fresh = await browser.page();
    await fresh.goto(`${p.link.split("#")[0]}#key=wrong`);
    await fresh.until(`document.body.innerText.includes("This Page Is Locked")`);
    assert.doesNotMatch(await fresh.evaluate("document.body.innerText + document.title"), /my-app|week/);
    await fresh.key("n");
    assert.equal(await fresh.evaluate(`document.querySelector("dialog")`), null);
    await fresh.evaluate(`location.hash = ${JSON.stringify(new URL(p.link).hash)}`);
    await fresh.until(`document.body.innerText.includes("Which day starts a week?")`);
    assert.equal(await fresh.evaluate("location.hash"), "#/");
  });

  it("the look follows the system until the person chooses one, which holds after a reload; stopping SIA takes two clicks", async () => {
    const p = await open(), ground = () => p.evaluate("getComputedStyle(document.documentElement).backgroundColor");
    await p.look("light");
    const day = await ground();
    await p.look("dark");
    const night = await ground();
    assert.notEqual(night, day);
    await p.click("[data-do=app]");
    await p.click("text=Light");
    assert.equal(await ground(), day);
    await p.send("Page.reload");
    await p.sees("Which day starts a week?");
    assert.equal(await ground(), day);
    await p.click("[data-do=app]");
    await p.click("text=As the System");
    assert.equal(await ground(), night);
    await p.click("[data-do=app]");
    await p.click("text=Stop SIA");
    await p.sees("All work stops where it is");
    assert.deepEqual(p.calls(), []);
    await p.click("dialog [data-do=stop]");
    await p.sees("SIA stopped");
    assert.deepEqual([p.calls(), p.faults], [["stop"], []]);
  });

  it("SIA starts again with one click where the page says that it does not run; when it does not start, its own words stand there", async () => {
    const p = await open({ sia: { items: [QUESTION], refuse: { service: "SIA did not start: no login." } } });
    await p.sees("Which day starts a week?");
    p.tell.runs([], false);
    await p.sees("SIA is not running");
    await p.click(".banner [data-do=start]");
    await p.sees("SIA did not start: no login.");
    assert.doesNotMatch(await p.says(), /SIA is not running/);
    p.tell.runs([], false, "no login."); // now it is on record too
    await new Promise((ok) => setTimeout(ok, 6000)); // the page reads it within five seconds
    await p.sees("SIA did not start: no login.");
    p.tell.runs([], false, "the config is wrong."); // the login is repaired, and the system tried again
    await p.sees("Its last start was refused: the config is wrong.");
    assert.doesNotMatch(await p.says(), /no login/);
    p.tell.runs([], true); // the person started it in a terminal
    await p.gone("did not start");
    p.tell.runs([], false);
    await p.sees("SIA is not running");
    p.script({ items: [QUESTION], delayMs: { service: 1500 }, startSays: "SIA is starting. It still checks that its programs can log in.\nThe system starts it again after a crash." });
    await p.click(".banner [data-do=start]");
    await p.sees("Starting…");
    await p.sees("SIA is not running");
    p.tell.runs([], true);
    await p.sees("SIA is starting");
    assert.doesNotMatch(await p.says(), /SIA is not running|did not start|Start SIA|still checks/);
    assert.deepEqual(p.calls(), ["service start", "service start"]);
    assert.deepEqual(p.faults.filter((f) => !/status of 502/.test(f)), []);
  });

  it("on a phone the one line for the title of an issue that waits says as much of a path as there is room for", async () => {
    const p = await open({ issues: [issue(5, { title: `See to ${PATH}` })], size: [375, 812] });
    const filled = await p.until(`(() => { const e = document.querySelector(".wait .one"); if (!e) return; const all = document.createRange(); all.selectNodeContents(e); return all.getClientRects()[0].width / e.clientWidth; })()`);
    assert.ok(filled > .8, `only ${Math.round(filled * 100)} % of the line`);
  });

  it("a request to change an Order: each line is in sight at every width, and the button over the lines that stay opens them and keeps the focus", async () => {
    const far = "word".repeat(120), line = (...pieces) => ({ far: false, pieces: pieces.map(([how, text]) => ({ how, text })) });
    const change = [{ of: "approved", says: [], lines: [...Array.from({ length: 25 }, (_, k) => ({ ...line(["stays", `- Entry ${k}.`]), far: true })), line(["stays", `## ${far}`]), line(["out", ""]), line(["in", `\t\t\t\t- ${far}`]),
      line(["stays", `<b>${far}</b> `], ["out", `${far}.`], ["in", "    "], ["stays", far]), line(["stays", ""]), line(["out", `# ${far}`]), line(["out", "\u202e".repeat(200)]), line(["stays", "It stays."])] }];
    const p = await open({ hash: "#/i/%235", sia: { items: [{ number: 14, kind: "approval", approval: "change", run: "a-0005", order: "#5", about: "Change this approved Order?", text: "Why.", triage: "", change }] } });
    await p.sees("What Would Change");
    const boxes = (which) => p.evaluate(`[...document.querySelectorAll(${JSON.stringify(which)})].map((e) => { const r = e.getBoundingClientRect(); return r.left >= 0 && r.width > 20 && r.height > 8 && e.innerText.trim(); })`);
    for (const [w, h, room] of [[1440, 900, "mac"], [1024, 768, "mac"], [768, 1024, "pad"], [375, 812, "phone"]]) for (const look of ["light", "dark"]) {
      await p.size(w, h);
      await p.look(look);
      await p.until(`document.documentElement.dataset.room === "${room}"`);
      assert.deepEqual(await p.evaluate(tooWide(w)), [], `${w} ${look}`);
      assert.deepEqual(await boxes(".how"), ["Taken out", "Put in", "Taken out", "Put in", "Taken out"], `${w} ${look}`);
      assert.deepEqual(await boxes("small.sign"), ["empty line", "4 blanks"], `${w} ${look}`);
      assert.equal((await boxes(".lines :is(p, h3):not(:empty)")).filter(Boolean).length, 7, `${w} ${look}`);
    }
    await p.size(1440, 900);
    await p.until(`document.documentElement.dataset.room === "mac"`);
    await p.click("text=Show 25 Lines That Stay");
    await p.sees("Entry 17.");
    assert.equal(await p.evaluate("document.activeElement.innerText"), "Show Less");
    await p.key("Enter");
    await p.gone("Entry 17.");
    assert.equal(await p.evaluate("document.activeElement.innerText"), "Show 25 Lines That Stay");
    assert.deepEqual([p.calls(), p.faults], [[], []]);
  });

  const GOAL = { text: `Work that goes on alone, with ${WORD}.`, groups: [{ id: "B1", text: `Alone ${WORD}` }], conditions: Array.from({ length: 21 }, (_, k) => ({ id: `B1.${k}`, group: "B1", text: k % 4 ? `So is ${k}` : `${k} ${PATH}`, met: [false, null, true][k % 3], how: `Look at \`${PATH}\``, now: k % 4 ? `${WORD} ${"It stood still again. ".repeat(80)}` : "", by_a_run: k % 2 === 0 })) };
  const OWN = (n, serves, title = `Order ${n}`) => issue(n, { labels: [], title, body: `Text ${n}\n\nServes: ${serves}` });

  it("a condition of the goal: from the issue that serves it to its row, which a key opens, and it stays open and has the focus while SIA's records change", async () => {
    const p = await open({ goal: GOAL, issues: [2, OWN(4, "B1.19"), OWN(7, "B1.5")], runs: [], sia: { items: [] }, hash: "#/i/%234" }), here = () => p.evaluate(`document.activeElement.closest("[data-key]")?.closest(".condition")?.dataset.key`);
    const shown = (id) => p.evaluate(`document.querySelector('[data-key="${id}"] .note')?.checkVisibility({ contentVisibilityAuto: true }) ?? null`);
    await p.sees("Serves the goal");
    await p.evaluate(`document.querySelector('[data-do="condition"]').focus()`);
    await p.key("Enter");
    await at(p, "#/p/sia");
    await p.sees("7 of 21 Met");
    await p.until(`document.activeElement.matches("summary")`);
    assert.equal(await here(), "B1.19", "its list was cut before it, and is open now");
    assert.equal(await shown("B1.19"), false);
    await p.key("Enter");
    assert.equal(await shown("B1.19"), true);
    p.tell.issues([2, OWN(4, "B1.19", "Another title"), OWN(7, "B1.5")]);
    await p.sees("Another title");
    assert.deepEqual([await shown("B1.19"), await here()], [true, "B1.19"]);
    await p.key("j");
    assert.equal(await here(), undefined, "the next row is the one of an issue");
    await p.key("k");
    assert.equal(await here(), "B1.19");
    await p.key(" ");
    assert.equal(await shown("B1.19"), false);
    assert.equal(await shown("B1.5"), false, "what is met is closed");
    await p.evaluate(`location.hash = "#/i/%237"`);
    await p.sees("Met: So is 5");
    await p.click("text=So is 5");
    await at(p, "#/p/sia");
    await p.until(`document.activeElement.closest(".condition")?.dataset.key === "B1.5"`);
    assert.ok(await p.evaluate(`document.activeElement.checkVisibility()`), "the list of what is met opened for it");
    await p.click("text=Another title");
    await at(p, "#/i/#4");
    assert.deepEqual([p.calls(), p.faults], [[], []]);
  });

  it("what a person opened stays open when the window gets another width, and when a banner comes above it", async () => {
    const p = await open({ goal: GOAL, issues: [2], runs: [], sia: { items: [] }, hash: "#/p/sia" }), isOpen = () => p.evaluate(`document.querySelector(".condition details").open`);
    await p.sees("7 of 21 Met");
    await p.evaluate(`document.querySelector(".condition summary").focus()`);
    await p.key("Enter");
    for (const [w, h, room] of [[768, 1024, "pad"], [375, 812, "phone"], [1440, 900, "mac"], [375, 812, "phone"], [768, 1024, "pad"]]) {
      await p.size(w, h);
      await p.until(`document.documentElement.dataset.room === "${room}"`);
      assert.ok(await isOpen(), `open at ${w}`);
    }
    await p.key("p");
    await p.sees("You paused SIA");
    assert.ok(await isOpen(), "open below the banner");
    assert.deepEqual(p.faults, []);
  });

  it("a new step at a station comes without a reload, and moves neither what is below it, nor the scroll, nor the focus", async () => {
    const sec = (ago) => Date.now() / 1000 - ago, step = (does, ago, ...about) => ({ does, about, at: sec(ago) });
    const at_work = (now) => ({ items: [], at_work: [{ run: "a-0002", station: "Implement", now: { since: sec(1), todo: [{ text: "Fix the sort", state: "now" }], ...now } }] }), READ = step("reads", 200, "src/app.js");
    const p = await open({ hash: "#/i/%232", size: [800, 420], lines: [line("default", ["my-app"])], runs: [run(2, 2, "running", { ended: null, stations: [{ station: "implement", start: new Date(Date.now() - 6e5).toISOString(), end: null }] })], sia: at_work({ steps: 1, going: [], last: [READ] }) });
    await p.sees("1 at this station so far");
    const stands = () => p.evaluate(`JSON.stringify([scrollY, document.activeElement.textContent, document.querySelector(".steps > .todo").getBoundingClientRect().top])`);
    await p.evaluate(`(document.querySelector(".issue header a").focus(), scrollTo(0, 90))`);
    const before = await stands();
    assert.match(before, /^\[90,"my-app",/);
    p.script(at_work({ steps: 3, going: [step("runs", 130, `Run the tests ${"of the list ".repeat(20)}`)], last: [READ, step("changes", 190, "src/list.js")] }));
    await p.sees("Running: Run the tests of the list");
    await p.sees("3 at this station so far");
    assert.match((await p.says()).replace(/\s+/g, " "), / · 2 min .*Changed src\/list\.js .*Read src\/app\.js/);
    assert.equal(await stands(), before);
    assert.deepEqual(p.calls(), [], "SIA was only asked");
    assert.deepEqual(p.faults, []);
  });

  // A finished issue, #2, and what its Run changed
  const OVER = issue(2, { state: "closed", state_reason: "completed", closed_at: ago(5) }), part = (path, more = {}) => ({ path, how: "changed", plus: 1, minus: 1, cut: false, diff: "@@ -1,3 +1,3 @@\n first\n-second\n+third\n last", ...more });
  const finished = (files, more = {}) => ({ hash: "#/i/%232", issues: [OVER, 4, 7], runs: [run(2, 2, "succeeded")], sia: { items: [], changes: { "a-0002": { run: "a-0002", order: "#2", files, more: 0 } }, ...more } });
  const fileAt = (n) => `document.querySelector('.changed [data-open="a-0002.${n}"]')`, linesOf = (n) => `${fileAt(n)}?.nextElementSibling?.innerText`;

  it("what a finished issue changed: SIA is asked when somebody looks at it, and once for two pages; a key opens a file in its place, and it stays open where it is while the page is made again", async () => {
    const p = await open({ ...finished([part("src/a.js"), part("src/b.js", { diff: `@@ -1 +1,60 @@\n-old\n${Array.from({ length: 60 }, (_, k) => `+line ${k}`).join("\n")}` }), part("src/c.js")]), hash: "", size: [1000, 600] });
    await p.sees("Finished 5 min ago");
    assert.deepEqual(p.asked("changes"), [], "not for a list");
    const other = await browser.page(p.person);
    await other.goto(p.link);
    await other.until(`document.querySelector("main h1, .toolbar h1")`);
    for (const x of [p, other]) await x.evaluate(`location.hash = "#/i/%232"`);
    for (const x of [p, other]) await x.until(`${fileAt(1)} && document.querySelector('[data-key=sWhatChanged]').innerText.replace(/\\s+/g, " ").startsWith("What Changed 3 files, 3 lines added and 3 removed")`);
    await p.goOn(600);
    await p.evaluate(`${fileAt(1)}.focus()`);
    await p.key("Enter");
    assert.match(await p.until(linesOf(1)), /old[^]*line 0\n[^]*line 59/);
    assert.equal(await p.evaluate(linesOf(0)), undefined);
    await p.evaluate("scrollBy(0, 400)");
    const stands = () => p.evaluate(`JSON.stringify([document.activeElement === ${fileAt(1)}, ${fileAt(1)}.getBoundingClientRect().top, [...document.querySelectorAll(".diff p")].at(-1).getBoundingClientRect().top])`), before = await stands();
    assert.ok(await p.evaluate(`${fileAt(1)}.contains(document.elementFromPoint(${fileAt(1)}.getBoundingClientRect().left + 40, document.querySelector(".toolbar").offsetHeight + 8))`), "its name stays in sight while its lines go by");
    p.tell.issues([{ ...OVER, title: `Another title, and a longer one. ${"It takes more than one line. ".repeat(6)}` }, 4, 7]);
    await p.sees("Another title");
    assert.equal(await stands(), before);
    await p.key("Enter");
    await p.until(`!document.querySelector(".diff")`);
    assert.ok(await p.evaluate(`document.activeElement === ${fileAt(1)} && ${fileAt(1)}.getBoundingClientRect().top >= document.querySelector(".toolbar").offsetHeight`), "it closes where one stands");
    await p.evaluate(`location.hash = "#/"`);
    await p.sees("Finished");
    await p.evaluate("history.back()");
    await p.until(fileAt(1));
    assert.deepEqual([p.asked("changes"), p.calls(), p.faults, other.faults], [["changes a-0002 --json"], [], [], []]);
  });

  it("while SIA looks up a change the page says so; what went wrong is said, and asked again when the person comes back", async () => {
    const p = await open(finished([part("src/a.js")], { delayMs: { changes: 1500 }, fail: { changes: "git is not there" } }));
    await p.sees("SIA looks up what it changed.");
    await p.sees("What changed could not be read: git is not there.");
    p.script(finished([part("src/a.js")]).sia);
    await p.evaluate(`location.hash = "#/"`);
    await p.gone("could not be read");
    await p.evaluate(`location.hash = "#/i/%232"`);
    await p.sees("1 file, 1 line added and 1 removed");
    assert.deepEqual([p.asked("changes").length, p.faults], [2, []]);
  });

  it("a SIA that does not know what a Run changed: nothing about it stands on the page", async () => {
    const p = await open(finished([], { oldChanges: true }));
    for (const end = Date.now() + 15_000; !p.asked("changes").length && Date.now() < end; ) await new Promise((ok) => setTimeout(ok, 50));
    p.tell.issues([{ ...OVER, title: "Read again" }, 4, 7]);
    await p.sees("Read again");
    assert.doesNotMatch(await p.says(), /What Changed/);
    assert.deepEqual([p.asked("changes").length, p.faults], [1, []]);
  });

  it("a change of many files with long names and long lines: folded at first, nothing over the edge, and each line is in sight at every width", async () => {
    const files = [part(PATH, { plus: 12345, minus: 6789, diff: `@@ -99998,3 +99998,3 @@\n ${WORD.repeat(4)}\n-\t\t${PATH.repeat(3)}\n+${"a ".repeat(300)}\u0336\n last` }), part(`${WORD}/${WORD}.txt`), ...Array.from({ length: 98 }, (_, k) => part(`${"deep/".repeat(k)}${k}.js`))], p = await open(finished(files));
    await p.sees("Show 92 More");
    await p.click("text=Show 92 More");
    await p.until(fileAt(99));
    assert.ok(await p.evaluate(`document.activeElement === ${fileAt(8)}`), "the keyboard goes on with the first one that came");
    await p.evaluate(`${fileAt(0)}.focus()`);
    await p.key("Enter");
    await p.until(linesOf(0));
    for (const [w, h, room] of [[1440, 900, "mac"], [1024, 768, "mac"], [768, 1024, "pad"], [375, 812, "phone"]]) for (const look of ["light", "dark"]) {
      await p.size(w, h);
      await p.look(look);
      await p.until(`document.documentElement.dataset.room === "${room}"`);
      assert.deepEqual(await p.evaluate(tooWide(w)), [], `${w} ${look}`);
      assert.ok(await p.evaluate(`document.documentElement.scrollWidth <= ${w}`), `${w} scrolls sideways`);
      assert.deepEqual(await p.evaluate(`[...document.querySelectorAll(".diff p")].filter((e) => { const all = document.createRange(), box = e.closest(".diff").getBoundingClientRect(); all.selectNodeContents(e); return [...all.getClientRects()].some((r) => r.left < box.left + 60 || r.right > box.right); }).length`), 0, `a line runs over its edge or its number at ${w}`);
    }
    assert.deepEqual(p.faults, []);
  });

  it("a project of which SIA takes no issues: the page runs nothing for it, what one asks for is filed, and the card fits every width", async () => {
    const closed_projects = [{ name: "my-app", repo: `someone/${LONG}`, since: Date.now() / 1000 - 4 * 86400, why: `someone/${LONG} is a public repository, and SIA writes nothing there.`, settled_by: "sia project public my-app yes" }];
    const p = await open({ sia: { items: [], closed_projects }, hash: "#/i/#4" });
    await p.sees("SIA takes no issues for my-app");
    await p.goOn(600);
    await p.key("a");
    await p.click(".closed .typed .btn");
    await p.sees("Copied");
    await p.key("n");
    await p.type("Something new");
    await p.sees("This one waits among the suggestions until it does.");
    await p.click("text=Send");
    assert.match(await p.ran("order add"), /--title=Something new/);
    assert.deepEqual(p.calls().filter((c) => !c.startsWith("order add")), []);
    for (const [w, h] of [[1440, 900], [1024, 768], [768, 1024], [375, 812]]) for (const hash of ["#/", "#/projects", "#/p/my-app", "#/i/%234", "#/i/%236"]) {
      await p.size(w, h);
      await p.evaluate(`location.hash = "${hash}"`);
      await p.until(`document.querySelector("${hash === "#/projects" ? ".proj" : ".closed"}")`);
      assert.deepEqual(await p.evaluate(tooWide(w)), [], `${hash} at ${w}`);
      assert.ok(await p.evaluate(`document.documentElement.scrollWidth <= ${w}`), `${hash} at ${w} scrolls sideways`);
    }
    assert.deepEqual(p.faults, []);
  });

  it("nothing goes over the edge or is cut, at any width, in both looks", async () => {
    const p = await open({ ...LONG_NAMES, goal: GOAL, issues: [...LONG_NAMES.issues, OWN(12, "B1.0", `See to ${PATH}`), OWN(13, "B1.1", WORD), OWN(14, "B1.3", WORD)] });
    for (const [w, h] of [[1440, 900], [1024, 768], [768, 1024], [375, 812]]) for (const look of ["light", "dark"]) {
      await p.size(w, h);
      await p.look(look);
      for (const hash of ["#/", "#/projects", "#/p/my-app", "#/p/sia", "#/next", "#/lines", "#/line/default", `#/line/${LONG}-2`, "#/line/long", "#/i/%2312", "#/i/%238", "#/i/%239", "#/i/%232", "#/i/%234", "#/i/%235", "#/i/%236"]) {
        await p.evaluate(`location.hash = "${hash}"`);
        await p.until(`document.querySelector("main h1, .toolbar h1")`);
        if (hash === "#/p/sia") await p.evaluate(`document.querySelectorAll("details").forEach((d) => (d.open = true))`);
        assert.deepEqual(await p.evaluate(tooWide(w)), [], `${hash} at ${w} ${look}`);
        assert.deepEqual(await p.evaluate(TORN), [], `${hash} at ${w}`);
        assert.ok(await p.evaluate(`document.documentElement.scrollWidth <= ${w}`), `${hash} at ${w} scrolls sideways`);
      }
    }
    assert.deepEqual(p.faults, []);
  });
});
