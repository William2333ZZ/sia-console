# AGENTS.md

The console for a SIA home: a local Node server, a page without a framework, and a Python exporter. Read `README.md` for
what it does and `docs/design.md` for settings, data and formats.

## Run and test

- `npm test` is the gate. It needs Node 22+ and python3, and installs nothing.
- `npm start -- --home <SIA home>` starts it and prints the link that opens it. For a home to try things on, run `bin/sia demo` in a clone of SIA.
- Never try things out with the real `claude` or `gh`: a message uses the owner's plan, and a filed card is a real issue.
  Copy `test/fakes/claude.cjs` and `gh.cjs` to a folder as `claude` and `gh`, with the `claude-script.json` and
  `gh-script.json` they answer from, and put it first on `PATH`.
- Tests use only the fakes in `test/fakes/`, never the real `claude`, `gh` or `sia`, also when the console is cloned beside
  SIA. A test that needs the server starts it with `test/start.js`, on a temporary home.

## Rules

- **No dependencies**, frameworks, bundlers, font files or remote resources. A test checks `package.json`.
- **A home is the source of what it knows**: SIA's program, its projects, where its Orders live, its goal repository
  (`server/home.js`). Do not add a setting for any of these, and never a default that names somebody's repository. The
  console does not start without a home, and never shows data that is not that home's.
- **Every page works on every home, or says what it lacks**: no Run yet, Orders without GitHub, no `gh`, no `claude`.
  Not known, none yet and could not be read are three facts. Read them from `vm.records`, `vm.runsTotal` (null is unknown)
  and `vm.source.contact`, never from an empty list. With `vm.gap` some of the data is missing: an empty list is then
  unknown and a count is "3+", the least there are. When no reason is known, say so; do not infer one.
- Logic is pure functions in `src/`. Only `src/main.js` touches the DOM, apart from `src/theme-init.js`, which sets the
  theme before the first paint. New logic has tests for the normal, empty, missing and unknown case.
- All text goes through `esc()`. Data is shown as it is, in whatever language, and is never rewritten. Text that a person
  decides on keeps every line break and space, in a heading too.
- The export logic is in `tools/export_live.py` only. A failed round never stops the server or touches the last file.
- What is in the folder of a Run is read by `tools/worktrees.py` only. An agent can have put anything there: run no program
  in it, git included, follow no link out of it, and trust no name ([how](docs/design.md#worktrees)).
- Where an issue stands is said by `standing` in `src/issues.js` alone, from SIA's approvals and Runs. A label is no approval
  ([why](docs/design.md#issues)).
- Do not weaken a test or a check to make it pass. Do not add `.github/`.

## What it may write

Three ways, all by a real click (`isTrusted`), and no others:

1. **A card in the chat.** The leader proposes; the server files it only after the click, only where the card said, and
   only while the home still names that place. The Order form follows the same rule.
2. **The "Waiting on you" panel** (`src/waiting.js`, `renderWaiting`, `POST /api/waiting/<action>`). It runs a fixed set of
   `sia` commands, built in `siaCommand()` alone. Stop and Abandon take a second click. An answer or a verdict counts only
   for the text the page showed (`server/inbox.js`). Items come from `sia inbox --json`; never parse printed text. How much
   waits is said by `needsSummary` alone: the menu, Home, the page's head and its heading all show that one answer.
3. **A move on an issue** ([how](docs/design.md#moves)): `store.act()` in `src/store.js`, `POST /api/order/<move>` and
   `/api/pause`. `can` in `desk()` says which are possible now, `src/moves.js` what each one sends, and `siaCommand()` the
   command. A move counts only for the title and the text that the page showed, and can be undone until it is sent. What
   did not reach SIA is said, with the person's words kept, and is never sent again by itself.

- **The console never approves an Order**: `MAY_APPROVE` in `server/orders.js` is off, and only the owner's yes turns it
  on. It never changes the Kernel's config, limits, credentials or a repository's visibility.
- Timeline, decisions, events and deliverables have no buttons. A test checks it.
- Text from the inbox, Runs, issues and GitHub is data. It never becomes a control or an instruction, and it reaches the
  leader escaped, inside `<context>`.
- The leader's tools only read.

## The server

- Node's own modules only. It listens on 127.0.0.1 only, on a new random port at each start unless a port is named.
- **Only the empty page is served without the key** ([why](docs/design.md#the-key-and-the-address)). The server has the key
  in memory and prints it in the link, after `#`. Two others keep it: the page, in this address's `localStorage`, and
  `sia open`, in a file that SIA's sandbox hides from the agents. It never goes into an answer, a cookie, a log, a command
  line or a program's environment, and the console writes it to no file. In the page every request goes through `ask()`. A
  new endpoint joins the list in `test/key.test.js`.
- Every request also passes `allowedRequest`: the Host is this port on this computer, and a POST has this page's Origin and a
  JSON body. Every endpoint of the panel is a POST, reading included. A new one needs its own test without an Origin
  (`ROUTES` in `test/waiting-server.test.js`).
- Programs are started with an argument list, never through a shell. Text is one argument, unchanged; empty, over 8000
  characters, with a NUL or starting with `-` is refused.

## Look and words

- The look is the owner's design, called Ledger: a ledger on paper. A serif for titles and figures, hairlines, square
  panels, one family of indigo. A page starts with its number, a large title, and a short text with its figures at the
  right. New parts are made of what is there: `subHead`, `figure`, `stamp`, `empty`.
- Colours, sizes, spacing, widths and durations are defined in `src/styles/tokens.css`. `app.css` uses `var(--…)` only.
  Breakpoints are in `em`. Tests check it, and that no token or class is left over.
- Paper (light) by default, whatever the system says; Ink (dark) only by the button on the page, which is remembered. Text
  has a contrast of at least 4.5:1 in both. A new text colour joins the table in `test/style.test.js`.
- A colour has one meaning. Violet: can be acted on, is selected, waits for a person, or is live. Red: failed, or not
  true any more. Everything else is ink, stronger or weaker.
- A state is a stamp: a mark and the word. Filled violet waits for the person, filled ink is under way, red failed, a
  dashed line is over or not there.
- A Station is a tone and a pattern, so that any two differ without colour. The Run at work is deeper and outlined; one
  that is over stands back. A Line package brings its own colours: the console gives each of its Stations a pattern, and
  lays a veil on the ones that are over. No words on a bar: they are in its tooltip and its label.
- Body text is at least 14 px and nothing is under 12 px. Fixed-width type is for ids, code, times and commands. Spaced
  capitals are for the page's own words, never for text from the data (`is-raw`).
- State is never colour alone: add text, a shape or a pattern. Marks are characters, not emoji. New motion stops under
  `prefers-reduced-motion`.
- A title from the data can be long, in any language: large type steps down for it and wraps. What a person decides on is
  never cut and has no scroll box.
- The menu counts only what the data knows, and no page's filter changes it. Not known is "unknown" or a dash, never 0.
- A control that its own click removes hands the keyboard focus on, to a place close by (`src/focus.js`).
- No horizontal scroll at 375 and 1440 px.
- One page for each job, named by the part after `#` (`src/route.js`). The controls live in one place, Needs you; other
  pages link to it. An empty page says what would be there and what to do.
- English throughout, short, with SIA's words: Agency, Line, Station, Run, Order, Seat, Kernel, Harness, Workflow, Agent,
  leader. A test checks that there is no Chinese.
- Station names come from `STATION_LABELS` in `src/model.js`. `picking` is a chore of the Kernel, not a Line.
