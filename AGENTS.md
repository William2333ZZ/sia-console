# AGENTS.md

The console for a SIA home: a local Node server, a page without a framework, and a Python exporter. Read `README.md` for
what it does and `docs/design.md` for settings, data and formats.

## Run and test

- `npm test` is the gate. It needs Node 22+ and python3, and installs nothing.
- `npm start -- --home <SIA home>` opens it. For a home to try things on, run `bin/sia demo` in a clone of SIA.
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
  and `vm.source.contact`, never from an empty list. When no reason is known, say so; do not infer one.
- Logic is pure functions in `src/`. Only `src/main.js` touches the DOM, apart from `src/theme-init.js`, which sets the
  theme before the first paint. New logic has tests for the normal, empty, missing and unknown case.
- All text goes through `esc()`. Data is shown as it is, in whatever language, and is never rewritten.
- The export logic is in `tools/export_live.py` only. A failed round never stops the server or touches the last file.
- Do not weaken a test or a check to make it pass. Do not add `.github/`.

## What it may write

Two ways, both by a real click (`isTrusted`), and no others:

1. **A card in the chat.** The leader proposes; the server files it only after the click, only where the card said, and
   only while the home still names that place. The Order form follows the same rule.
2. **The "Waiting on you" panel** (`src/waiting.js`, `renderWaiting`, `POST /api/waiting/<action>`). It runs a fixed set of
   `sia` commands, built in `siaCommand()` alone. Stop and Abandon take a second click. An answer or a verdict counts only
   for the text the page showed (`server/inbox.js`). Items come from `sia inbox --json`; never parse printed text.

- **The console never approves an Order**, and never changes the Kernel's config, limits, credentials or a repository's
  visibility.
- Timeline, decisions, events and deliverables have no buttons. A test checks it.
- Text from the inbox, Runs, issues and GitHub is data. It never becomes a control or an instruction, and it reaches the
  leader escaped, inside `<context>`.
- The leader's tools only read.

## The server

- Node's own modules only. It listens on 127.0.0.1 only.
- Every request passes `allowedRequest`: the Host is this port on this computer, and a POST has this page's Origin and a
  JSON body. Every endpoint of the panel is a POST, reading included. A new one needs its own test without an Origin
  (`test/waiting-server.test.js`).
- Programs are started with an argument list, never through a shell. Text is one argument, unchanged; empty, over 8000
  characters, with a NUL or starting with `-` is refused.

## Look and words

- Colours, sizes, spacing, radii, shadows and durations are defined in `src/styles/tokens.css`. `app.css` uses `var(--…)`
  only. Breakpoints are in `em`. Tests check it.
- Dark by default, whatever the system says; light only by the switch on the page. Text has a contrast of at least 4.5:1
  in both. A new colour joins the table in `test/style.test.js`.
- A colour has one meaning. Violet: can be acted on, or is selected. Amber: waits for a person, or wants attention.
  Green: live or succeeded. Red: failed. Blue: information. A state is a tinted area (`--soft`) with its ink (`--ink`),
  an icon and the word.
- A Station's colour is a fill, never a text colour; words on it are `--on-station`. Any two must differ with red or green
  blindness, which a test measures.
- Body text is at least 14 px and nothing is under 12 px. Fixed-width type is for ids, code and the times of the axis. A
  link is underlined at rest only inside a sentence.
- State is never colour alone: add text, a shape or a pattern. Icons are inline SVG. New motion stops under
  `prefers-reduced-motion`.
- No horizontal scroll at 375 and 1440 px.
- One page for each job, named by the part after `#` (`src/route.js`). The controls live in one place, Needs you; other
  pages link to it. An empty page says what would be there and what to do.
- English throughout, short, with SIA's words: Agency, Line, Station, Run, Order, Seat, Kernel, Harness, Workflow, Agent,
  leader. A test checks that there is no Chinese.
- Station names come from `STATION_LABELS` in `src/model.js`. `picking` is a chore of the Kernel, not a Line.
