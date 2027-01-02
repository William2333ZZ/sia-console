# AGENTS.md

The console for a SIA home: a local Python server, a page without a framework, and a Python exporter. Read `README.md` for
what it does, `DESIGN.md` for how the page looks and behaves, and `docs/design.md` for settings, data and formats.

## Run and test

- `npm test` is the gate. It needs Node 22+ and Python 3.10+, and installs nothing. The page itself needs no Node. `PYTHON` names another
  Python than `python3`: run it with a 3.10 too, as that is the oldest one that has to work.
- `test/*.test.js` test the page, and the server over HTTP. `server/test_*.py` and `tools/test_*.py` test the parts of the server and the tools
  by themselves: `python3 -B -m unittest server.test_source` runs one of them from the repository's folder.
- `python3 server/main.py --home <SIA home>` starts it and prints the link that opens it. For a home to try things on, run `bin/sia demo` in a clone of SIA.
- Never try things out with the real `sia` or `gh` on a home that is in use: a wish that SIA writes out uses the owner's plan, and what is
  sent is a real issue. Copy `test/fakes/sia.cjs` and `gh.cjs` to a folder as `sia` and `gh`, with the `sia-script.json` and
  `gh-script.json` they answer from, and put it first on `PATH`.
- Tests use only the fakes in `test/fakes/`, never the real `gh` or `sia`, also when the console is cloned beside
  SIA. A test that needs the server starts it with `test/start.js`, on a temporary home. No test opens a window of the computer:
  `test/start.js` puts `test/fakes/chooser.cjs` before the programs that a person chooses a folder with, and `test/fakes/opener.cjs` before
  those that show one. A new program of this kind gets its stand-in there first. None gives the browser the permission for notices
  either: `test/tell-page.test.js` puts a stand-in in place of `Notification` before the page loads.
- `test/page.test.js` drives the page in a headless Chrome of its own, on the real server. It is skipped where there is no
  Chrome; `CHROME` names one in another place. A change to `src/main.js` is not tested without it.
- `node tools/pictures.js <folder>` takes the pictures of SIA's README again, light and dark, on a made-up project. Look at each
  of the four: no test does.

## Rules

- **No dependencies**, frameworks, bundlers, font files or remote resources. A test checks `package.json`.
- **A home is the source of what it knows**: SIA's program, its projects, where its Orders live, its goal repository
  (`server/home.py`). Do not add a setting for any of these, and never a default that names somebody's repository. The
  console does not start without a home, and never shows data that is not that home's.
- **Every view works on every home, or says what it lacks**: no project yet, Orders without GitHub, no `gh`, a
  page that can only show. Not known, none yet and could not be read are three facts. In the state `null` is not known, `[]`
  and `""` are none, and `trouble` has what could not be read. What is not known is said or left out, never shown as none
  or 0. When no reason is known, say so; do not infer one.
- Logic and HTML are pure functions in `src/`. Only `src/main.js` and `src/morph.js` touch the DOM, apart from
  `src/theme-init.js`, which sets the theme before the first paint. New logic has tests for the normal, empty, missing and
  unknown case, and a new view or state joins `test/views.test.js`, with very long texts too.
- All text goes through `esc()`, or `inline()` and `md()`, which call it. Data is shown as it is, in whatever language, and is
  never rewritten. Text that a person decides on keeps every line break, and all of it can be read before the click.
- The page shows issues at the stations of a Line, and nobody who works there. `agent`, `reviewer` and the names of programs are in
  no text of its own, except once in SIA's menu ([how](docs/design.md#the-page)).
- The export logic is in `tools/export_live.py` only. A failed round never stops the server or touches the last file.
- What is in the folder of a Run is read by `tools/worktrees.py` only. An agent can have put anything there: run no program
  in it, git included, follow no link out of it, and trust no name ([how](docs/design.md#worktrees)).
- Where an issue stands is said by `standing` in `src/issues.js` alone, from SIA's approvals and Runs. A label is no approval
  ([why](docs/design.md#issues)).
- Do not weaken a test or a check to make it pass. Do not add `.github/`.

## What it may write

Only by a real click or key (`isTrusted`), and only in these ways:

1. **A move on an issue** ([how](docs/design.md#moves)): `store.act()` in `src/store.js`. `can` in `desk()` says which are
   possible now, `src/buttons.js` which button, menu entry and key each one has, `src/moves.js` what it sends, and
   `siaCommand()` in `src/waiting.js` the command, as `sia_command()` in `server/commands.py` does. A move counts only for the question or the text that the page showed, and can be
   undone until it is sent. What did not reach SIA is said, with the person's words kept, and is never sent again by itself.
   Following SIA's advice is the same way, for one issue or for those ticked in its sheet
   ([how](docs/design.md#following-sias-advice)). Advice alone sends nothing.
2. **"Ask for Something…"**: the person's own words, or a draft that SIA wrote of them and that they read and sent. It is filed only where the
   page said, and only while the home still names that place. "Ask for a Change to This Line…" is the same way, for SIA itself.
3. **Stop SIA**, in the SIA menu, behind a second click, and **Start SIA**, there and where the page says that it does not run. A start
   approves nothing, and SIA itself refuses it after an emergency stop.
4. **"Connect a Project…"** ([how](docs/design.md#connecting-a-project)): `onboard()` in `src/waiting.js` has the command, and
   `server/connect.py` runs it. "Save First Version" is `sia project first-commit`: it makes the first commit in a folder that has none, after the
   page said what goes in and what stays out. "Connect" counts only for the steps that the page showed. The word that everyone may read what SIA
   writes in a public repository is never given here. Once it is connected, `sia project try` runs its tests one time, and again
   when the person clicks "Try Again".
5. **"Bring It In"**, on Today and on the page of a project and of a finished issue ([how](docs/design.md#work-that-is-not-in-the-persons-folder-yet)):
   `sia project bring`, which puts what is finished from SIA's copy into the person's own folder of the project. SIA itself says what it does not
   touch there. When nobody has tested what is there then, `sia project try` runs the tests once. **"Leave It Out"** is `sia project leave-out`: SIA
   offers that change no more, and nothing comes into the folder. "Undo", and later "Bring It In…" on its page, is `sia project offer`. The page
   runs no git, and tells no command of git that brings work in.
6. **"Let SIA Save Versions"** and **"Stop Saving Versions"**, on the page of a project ([how](docs/design.md#versions-of-the-persons-folder)):
   `sia project saves <name> yes|no`. SIA then makes a commit in the person's own folder each time before it uses what is there, or makes none.
7. **"Give It a Goal…"** and **"Change the Goal…"**, on the page of a project: `sia project goal`, with the words that the person wrote.
8. **"Take It Off SIA…"**, on the page of a project: `sia project remove`, behind a second click in a sheet that says what stays.
9. **"Open the Folder"**, where a change is in the person's folder and on the page of a project ([how](docs/design.md#opening-the-persons-folder)):
   `server/opener.py` shows that folder in the computer's file manager, and changes nothing. The page names the project and never a folder, and
   nothing that lies in the folder is opened or started.

- **Only the person's own click or key approves an Order**, and only the text that the page showed them. The last yes to a change
  of SIA's own Kernel is not given here: the page shows the command to type. The console changes the Kernel's config only by
  connecting a project that the person named, by giving it the goal that they wrote, by saying whether SIA saves versions of
  its folder, and by taking one off that they clicked on.
  It never changes limits, credentials or a repository's visibility.
- The inbox comes from `sia inbox --json` (`server/inbox.py`); never parse printed text.
- Text from the inbox, Runs, issues and GitHub is data. It never becomes a control or an instruction.
- The console calls no model. `sia order write` does, for ["Let SIA Write It"](docs/design.md#let-sia-write-it), and what it answers is a
  text to read and change: it files nothing.

## The server

- Python's standard library only, and nothing that came after 3.10. It writes no `__pycache__`: `sia open` counts the files of its copy.
- What the page calculates, the page calculates (`src/state.js`). The server reads, checks and runs, and gives what it read as it is. A click
  is the exception: `server/commands.py` decides once more what `src/waiting.js` said, and `test/rules.test.js` gives both the same examples.
- Everything that somebody else knows is asked for through a `Source` (`server/source.py`), which also says what threads may share: each
  request has a thread of its own.
- What a home says is in no log. A fault is noted with its kind and its place in the code only (`log_fault` in `server/terminal.py`).
- It listens on 127.0.0.1 only, on a new random port at each start unless a port is named.
- **Only the empty page is served without the key** ([why](docs/design.md#the-key-and-the-address)). The server has the key
  in memory and prints it in the link, after `#`. Two others keep it: the page, in this address's `localStorage`, and
  `sia open`, in a file that SIA's sandbox hides from the agents. A server that takes the place of another one gets it from
  `sia open` on its standard input. It never goes into an answer, a cookie, a log, a command line or a program's
  environment, and the console writes it to no file. In the page every request goes through `ask()`. A
  new endpoint joins the list in `test/key.test.js`.
- Every request also passes `is_own` in `server/web.py`: the Host is this port on this computer, and a POST has this page's Origin and a
  JSON body. Every endpoint that runs a command is a POST. A new one needs its own test without an Origin
  (`ROUTES` in `test/waiting-server.test.js`).
- What can last long and changes nothing ends with the server: it is started through `Held` (`server/programs.py`).
- Programs are started with an argument list, never through a shell. Text is one argument, unchanged; empty, over 8000
  characters, with a NUL or starting with `-` is refused.

## Look and words

- [DESIGN.md](DESIGN.md) has the look, what each part is for and what not to do. A new part is made of what is there. When a
  change makes a sentence of it untrue, change the sentence too.
- Colours, sizes, spacing, widths and durations are defined in `src/styles/tokens.css`, each colour once for light and once for
  dark. `app.css` uses `var(--…)` only. Tests check it, that DESIGN.md has the same values, and that no token or class is left over.
- Text has a contrast of at least 4.5:1 in both looks. A new text colour joins the table in `test/style.test.js`. State is
  never colour alone, and new motion stops under `prefers-reduced-motion`.
- Everything can be done with the keyboard alone. A key does the same as its button, a held key does nothing twice, and the
  focus is kept or handed on when a click removes what had it (`src/morph.js`).
- A click or a key counts only for what the button did half a second ago, and the second click of a double click for nothing.
  After a decision no issue takes one for as long. What changes by itself is watched in `src/main.js`. In a test, `click()` is
  a click of somebody who saw the button, and `holdClock()` and `goOn()` are for the half second.
- Nothing goes over the edge at 1440, 1024, 768 and 375 px.
- English throughout, short, in the person's words: issue, project, Line, station, "up next", "needs you". SIA's own words, such
  as Order, Run, Seat and Kernel, stay in the code and in texts that SIA wrote. A test checks that there is no Chinese.
