# Design

What a contributor needs beyond the code: how the console learns about a home, its settings file, the data the page
is made of, and the formats it depends on. The rules are in `AGENTS.md`, the look is in `DESIGN.md`.

## How it fits together

```text
SIA home ──(read only)──> tools/export_live.py ──> live.json ─┐
   ^  ├──(read only)──> tools/worktrees.py ───────────────────┤
   │  └──> sia inbox, status and changes --json, gh ──────────┴─> server/ ──> /api/desk ──> page (src/)
   │                                                                                          │
   └── bin/sia, gh <── server/ <── a move, checked twice ─────────────────────────────────────┘
```

`python3 server/main.py` serves the page and the API, with Python 3.10 or newer and its standard library alone. Every `exportSeconds` it runs the
exporter, one round at a time; `GET /api/export` says how the last round went. The page asks for
[what its state is made of](#the-whole-as-one-state) every five seconds while it is seen and about once a minute while it is not, and for
[what a finished change holds](#what-a-finished-change-holds) when a person looks at that issue.

The server reads, checks and runs. It works nothing out of what it read: the page does, in `src/state.js`, so there is one place that says where an
issue stands. What protects the person is in the server: who may ask, which commands there are, and the second look before a click counts.

`server/web.py` has the connection, and `App.answer()` in `server/app.py` gives an answer to a request without one. Each request has a thread of its
own. What somebody else knows (GitHub, SIA's own program, git, the exporter) comes through a `Source` (`server/source.py`): it is asked at most
every so many seconds and never twice at the same time, keeps the last good answer with its time, and says why there is no newer one.

## The key and the address

SIA's agents run on this computer, in a sandbox. On macOS two things get out of it: a proxy that forwards to this computer's
own addresses carries an agent's requests to the page, and an agent may listen on a port itself. So a request that comes from
this computer is not yet the person's.

- **The key.** Each start makes 32 random bytes, held in memory and written after what stands for the home. Only a page that takes the place of
  another one has the key of that one ([when SIA was updated](#when-sia-was-updated)). The server answers with the empty page to anybody, and with
  the state, what SIA wrote and every action only to a request that has the key in `X-SIA-Key`. Without it: 401, and the page
  says how to get in. The key is printed in the link, after `#`, which a browser sends to nobody. The page takes it out of the
  address bar first of all. Once the key has opened something, the page keeps it in this address's `localStorage`, so that a
  reload and more tabs work and an old link locks none of them. It is never in a cookie: the browser sends those to every
  port of this computer. `sia open` keeps the link in a file that SIA's sandbox hides from the agents, to show it a second
  time. Whoever opens the link for a person must not put it on a command line, which an agent can read.
- **The address.** A page that an agent once put on an address can stay there in the browser, as a service worker, and would
  get the next link opened on it. So a page is where no agent has been. `sia open` names a range of ports that its sandbox keeps
  from every agent (`--ports`), and each home takes its own place there, or the next free one. Then the address is the same at each
  start: a tab that stayed open when the page ended works again once the new link is opened. Without a free one, or without
  `--ports`, each start takes a random free port from 49152 to 65535. It is `127.0.0.1` and not `localhost`, because an agent may
  answer on the other address of that name, `::1`.
- **A tab belongs to the home that it was opened for.** Two homes can have the same address one after the other. So the key begins with
  twelve signs that stand for the home's folder, and `door()` in `src/key.js` compares them. When the key that is kept for the address is
  another home's, the tab asks nothing with it. It begins anew as a page of that home and says so. What was typed for the first one is
  not sent. It stays in the tab under the first home's name, and is there again when that home has the address again.
- **What a fixed `--port` costs.** The address is then the same at each start. If you ever opened or reloaded it while the
  console was off and an agent was listening there, the agent's page can get the next link and act as you. The start says so.
- **What stays open** where the port is not from such a range: a page of an agent's that is open in the browser could prepare many
  addresses ahead and hope that the next start takes one of them, and a tab whose page has ended shows whatever is on that address
  now, so close it.

The server prints the link on its first line, `SIA console: <link>`, and `sia open` reads it there.

## When the server ends

Ctrl+C or a SIGTERM ends it. A page that a click opened has no terminal, so SIA starts it with `--until-unused 1440`: the server then
also ends by itself, in the same way, after a day without a request that has the key. Without the option it never ends by itself.

- **A tab counts while it is open.** One that is seen asks every five seconds, and one that is not about once a minute. A tab that is
  closed, or that the browser froze or threw away, asks nothing. `/api/desk` says with `endsUnused` that its server would end.
- **A request without the key does not count.** Otherwise an agent could keep the server up.
- **Sleep does not count.** `server/unused.py` counts the ticks of a timer and never reads the clock.
- **A page that is still there when its server has ended** says to click SIA among the apps again. One that the browser threw away and
  loads again gets no answer, and the browser says so in words of its own.
- **A try of a project's tests ends with the server.** It can last an hour, and nobody waits for it any more. SIA ends the tests when it is told to end,
  and the page of the project then says what SIA knew of them before. The server ends no command that changes something, such as
  the one that connects a project.

## When SIA was updated

Each version of SIA names one commit of the page. A tab can stay open for weeks, and SIA is updated meanwhile. So a page that a click
opened goes over to the one of the new SIA by itself, in two steps.

1. **The server.** Every five seconds it looks which SIA answers for its home (`server/renew.py`). When that is another one, it runs
   `sia open --renew`. SIA gets the newer page first, ends this server, and starts the newer one at the same address with the same key. It
   writes the key to the standard input (`--keep-key`), because an agent can read a command line. The server does this only while a tab is
   open, no click came to it for a minute, SIA writes no issue for the page and no tests of a project run: all that would break off.
2. **Each tab.** `/api/desk` says with `page` which files the page is made of. When those are others than at the first read, the tab loads
   itself again (`renew` in `src/main.js`): one that nobody sees half a minute after the person left it, and one in view once nobody
   touched it for five minutes. It waits while a sheet is open or holds a half connected project, the cursor is in a field, a step is under
   way, the view says why a click did nothing, a notice is on the screen, or the server does not answer. What only the tab knew goes along
   in its entry of the browser's history: what was unfolded, the place in the view, the way through what waits, and what the person was told
   already. So what came meanwhile is told. What was written is kept anyway ("What the browser keeps").

A tab that asks in the second between the two servers asks once more after two seconds, before it says that the server does not answer.
A page in a terminal never does this. It ends with its command, and the person starts it anew.

## What a home says

`server/home.py` reads `kernel/config.json` again on every use, so a project connected later shows up by itself. The
console never writes in a home; `sia` does, and only by [what a person clicks about a project](#connecting-a-project) does the page have it
change the config.

| Question | Answer in the home |
|---|---|
| Where is SIA's program? | `repo` in `kernel/kernels/current.json`, else the stored Kernel's `bin/sia`, else a clone in `../sia` beside the console, which only the command line looks for. `--sia` overrules it. |
| Where is a project's code? | `repo` in `projects.<name>`, in every home alike. `local/<name>` is a folder on this computer, and what SIA finishes comes into SIA's own copy of it. Anything else is a repository on GitHub, and it goes there as a pull request. |
| Where do Orders live? | A project shares the queue with SIA itself, or with `queue: "own"` it has one of its own. The shared one is where `github.kind` says: `local` is in the home, and `gh` is GitHub, in `github.repo` with the label `project:<name>`. One of its own is where the project's code is: in the home, or in its repository. Where the shared one is on GitHub, a folder on this computer always has its own. In the home an Order is filed with `sia order add`, and on GitHub with `gh issue create`. |
| What may be written to? | The projects in `projects`, and SIA itself. Nothing else. |
| Which goal repository? | `picking.goal_repo`. Without one, the page has no goal of SIA's own. |
| What is a project's goal, and its branch? | `goal` and `branch` in `projects.<name>`. SIA itself has neither there. |

The home itself is the one of `--home`, else `siaHome` in the settings file, else `SIA_HOME`. Without one, or with a folder
that is none, the console does not start and says what to run.

## Settings file

`~/.sia-console/config.json`. It is optional, and every key is. It is read at every start, whatever the command line says. A
key that is unknown or malformed stops the start with the reason. `--state <folder>` names another folder than
`~/.sia-console` for the file and the data.

| Key | Default | Meaning |
|---|---|---|
| `port` | a new one each time | The same port at each start. [It costs some safety](#the-key-and-the-address). `--port` overrules it. |
| `proxy` | the environment's | `http://host:port` for `sia` and `gh`. |
| `exportSeconds` | `5` | Seconds between exports. 0 turns them off. |
| `siaHome` | | The home, as an absolute path. With it, plain `python3 server/main.py` is enough. |

The other keys are true of one home only. They count for the home that `siaHome` names, and the start says so when it
leaves them out for another.

| Key | Default | Meaning |
|---|---|---|
| `siaBin` | from the home | SIA's program, as an absolute path. `--sia` overrules it. |
| `goalRepo` | from the home | `owner/name` with `GOAL.md` and the `question`, `plan` and `from-owner` issues. |
| `orderRepos` | from the home | A list of `owner/name`. It replaces the home's projects as the list of places for Orders. |
| `liveJson` | in the home's folder | Where the data is written and read, as an absolute path. |
| `exportArgs` | `[]` | More arguments for the exporter, such as `["--line", "app=my-line"]`. Not `--watch`. |

`model` and `readDirs` belonged to an earlier version. A file that still has them is read without them.

`live.json` and `meters.json` of the home that `siaHome` names are beside the file. Any other home has a folder of its own,
`~/.sia-console/homes/<name>-<hash of its path>/`. A `chat.json` there is from an earlier version, and nothing reads it.

## Exporter

```bash
python3 tools/export_live.py <SIA home> <out.json> [--window 60] [--watch 5] [--sia-repo owner/name] [--line …] [--pipeline …] [--desk]
```

It reads `kernel/records/events.jsonl`, `kernel/config.json`, `kernel/channel/inbox.json` and, in `kernel/state/`,
`plan.json`, `local-queue.json` and `items.json`. For the Lines it also reads the files that "The Lines of a home" names.
It reads no credentials. It writes a temporary file and renames it, so
nobody ever sees half a file. A file, a record or a setting it cannot read is a line in `warnings` and costs nothing else; the
page says in plain words what may be missing.

- `--line <agency>=<line>` names the Line of an Agency's Runs. Without it, the `line` in its pipeline file, else the one
  that the Run's own record names, else `default`.
- `--line <console.json>` adds a Line package: `{"line": "…", "stations": [{"id", "label", "color", "state", "why"}]}`.
  Only `id` is required. It goes into the data as `line`. The page does not show it.
- `--pipeline <agency>=<file>` adds how that Agency's Line is being built, as `pipelines`. The page does not show it.
- `--desk` adds `desk`, what only the person's own page needs: agents' whole words, and what SIA decided alone. For it the script
  also reads `kernel/channel/triage.json` and, for each change that a person can judge, its Run's record in `kernel/state/attempts/`.
  The console's server asks for it. `tools/serve.py`, whose page is for others, never does.
- A finished step under 15 seconds joins the one before it in the `segments` of a Seat. The `stations` of a Run have every step, and one
  that was stopped and went on is there twice, with the time in between left out.
- Titles come out whole. The summary of a version is the first sentence of its change note after any heading.

## Data

Times are ISO 8601 with a zone. No part is required: what is missing is not known. An unknown station, harness, state or kind is
shown as it is written. `src/model.js` reads it. The page needs only a part of it.

```jsonc
{
  "generated_at": "…",                  // also how old the data is
  "records": "read",                    // read | none (a new home) | unreadable; in the last one, no list is whole
  "window": { "start": "…", "end": "…", "minutes": 60 },
  "agencies": ["sia", "my-app"],
  "running": true,                      // whether `sia serve` runs, by the lock that it holds. null: the lock cannot be read
  "version": { "current": 203, "today": 2 },        // SIA's own versions; a home that never installed one has the
                                        // version it came with
  "run_stats": { "total": 295, "active": 1 },       // total: null = not known
  "orders_opened": 3,                   // Orders filed in a local home
  "unapproved": [{ "number": 4, "title": "…", "failed": false }],
                                        // open Orders without an approval; failed: its last Run did not do it, and
                                        // approving runs it again. null: not known, as when Orders are on GitHub
  "orders_open": 1,                     // all open Orders, approved or not. null: not known, for the same reasons
  "lines": [{                           // the way of an Order, see below. null: the settings cannot be read
    "name": "default", "copy": null,    // copy: the number of the installed package; null for SIA's own Line
    "agencies": ["my-app"],             // who is on it now; empty: only an older Run was
    "delivers": "copy",                 // copy (into SIA's copy of a folder on this computer) | merge (a pull request,
                                        // merged) | pr (a pull request, left to a person) | version (SIA's own)
    "copies": false,                    // some of its agencies are such folders and others are not: "delivers" is about the others.
                                        // The page of the Line then says both, and an issue what is so for its project
    "picks": false,                     // SIA picks its next work itself and writes the Orders (its own Line only)
    "keeper_approves": false,           // the keeper may approve its Orders for the person (SIA's own Line only)
    "kernel_approves": false,           // the Kernel may approve some of the Orders that SIA picked (its own Line only)
    "triage_approves": [],              // the Agencies whose follow-up Orders, the ones that a Run filed, the triage agent may
                                        // approve. It never decides an Order that the person asks for
    "triage_waits_for_goal": [],        // those where it may do so as soon as they have a goal
    "purpose": "",                      // as the package says it
    "stations": [{ "id": "review", "station": "review",
      "by": "reviewer",                 // agent | reviewer (another agent) | kernel
      "label": "", "does": "",          // a package's own words, left out where there are none
      "back": { "to": "implement", "most": 2 } }]   // where work goes that does not pass. most: in a row for a review, in
                                        // a whole Run for the Kernel's check; null: no one number, or not known.
                                        // A Station's id is also what a Run's `stations` say. A package's Station that has the
                                        // name of a step of the Kernel's gets the Line's name before it: "page-port check"
  }],                                   // a Line that cannot be read has "error", a sentence, and no stations
  "seats": [{
    "id": 1, "harness": "claude-code", "machine": "local", "state": "busy",   // busy | idle
    "agency": "my-app",                 // whom it works for; when idle, whom it worked for last
    "models": { "implementer": "…" },
    "current": { "item": 4, "title": "…", "station": "implement", "model": "…", "last_line": "…" },
    "segments": [{
      "run": "a-0315", "item": 4, "title": "…", "agency": "my-app",
      "category": "line", "line": "default",        // category "picking" is the Kernel choosing work, "kernel" a change
                                                    // to the Kernel itself
      "station": "implement",                       // implement | review | check | land | pick | wait | triage
      "start": "…", "end": "…", "live": false       // end is after start, or the step is dropped with a warning
    }]
  }],
  "runs": [{                            // not over, or seen in the window
    "id": "a-0315", "item": 4, "order": "#4",       // order: "my-app#4" from the queue in a project's own repository, where
                                        // item is null; "" when the Run has none
    "ref": null,                        // link to the Order's issue
    "title": "…", "agency": "my-app",   // agency: "" until the records say whose work it is; then it is on no Line
    "category": "line", "line": "default", "line_copy": null, "seat": 1,
    "state": "succeeded",               // running | waiting | succeeded | failed | stopped | abandoned
    "kernel_waiting": null,             // a waiting Run whose change to the Kernel waits for a step in a terminal: the
                                        // Kernel's own words on it. The inbox has no item for it
    "carries_on": null,                 // a stopped Run: whether SIA carries it on, by itself or after `sia resume`, or a person has to
    "started": "…", "ended": "…",       // ended: null while it runs
    "stations": [{ "station": "implement", "start": "…", "end": "…" }],   // short and zero-length steps included. One that sent back what had
                                        // passed its review has `why` too: another change had gone in, or the checks did not pass
    "no_delivery": null,                // why a Run that succeeded delivered nothing: "unchanged", it made no change; "already",
                                        // it made one, and the same change was in place before it could deliver. `result` says more
    "to_merge": null,                   // the pull request that SIA left to the person: { "number": 4, "url": "…" }. What
                                        // became of it since only GitHub knows
    "result": "…",
    "link": null                        // a pull request's address, or a version. null: a change that went into SIA's copy of a local project has none
  }],
  "older_runs": [],                     // same shape; the last 200 that ended before the window
  "orders": [{ "order": "#4", "run": "a-0315", "state": "succeeded",   // every Order that had a Run, with its newest one
    "opened": "…", "changed": "…" }],   // these two, and the Orders without a Run, only of those that the home keeps itself.
                                        // null: not recorded
  "deliverables": [{ "at": "…", "agency": "my-app", "kind": "merge", "number": null, "summary": "…", "run": "a-0315", "seat": 1, "link": "" }],
                                        // kind: version | pr | merge (into SIA's copy). A pull request that SIA
                                        // left to the person has "left": true. The newest 60: that many are not a total
  "releases": [{ "version": 203, "at": "…", "summary": "…", "run": "a-0295", "seat": 1 }],
  "decisions": [{ "at": "…", "kind": "approved", "subject": "…", "reason": "…", "waited_seconds": 12 }],
                                        // kind: thinking | approved | rejected | answered
  "feed": [{ "at": "…", "seat": 1, "kind": "end", "text": "…" }],     // kind: end | release | review | deliver
  "capacity": [{ "harness": "claude-code", "percent": 55, "window_days": 7, "resets_at": "…" }],
                                        // or { "harness", "tokens_today", "tokens_limit" }
  "paused": ["picking"],
  "warnings": [],
  "desk": {                             // only with --desk. null: SIA's records cannot be read
    "asked": { "14": "…" },             // since when each open inbox item waits, by its number
    "alone": [{ "at": "…",              // what SIA decided without the person, newest first, 60 at most
      "by": "keeper",                   // keeper | picking | triage
      "did": "approved",                // approved | declined | duplicate | closed | answered | resumed | unpaused
      "order": "#4", "of": "", "run": "",           // of: the Order that it is a duplicate of
      "title": "…", "why": "…", "said": "",         // why: the reason that it wrote down; "" when it wrote none. said: its answer
      "overruled": false }],            // true: the person decided otherwise later
    "runs": [],                         // same shape as `runs`: the ones that are in neither list, for the closed issues that the
                                        // console lists: the newest Run of an Order, the last 30 of each Agency
    "notes": { "a-0315": "…" },         // the reviewer's change note, whole: of these Runs and of a change to the Kernel that waits
    "sent_back": { "a-0315": ["…", null] },       // what the reviewer said each time that it did not pass the work, in order. null: nothing.
                                        // Only Runs of the lists that failed or were at a station twice, and that have such a sentence
    "handed_on": ["a-0315"],            // Runs of the lists that failed after the reviewer had judged their change (a plan is none). SIA hands that on to
                                        // a new try. Not one that another version overtook: its change could take out what came with that
    "by_hand": { "a-0315": 1 },         // in how many files of the person's folder SIA found changes that were not its own, and saved them as a version: before
                                        // that Run began, or before its change went in. Of two such looks the larger number. Only Runs where that happened
    "untested": ["a-0315"],             // the Runs that are not over, and the newest ones of closed Orders, whose project had no tests when
                                        // they began. Their Check ran nothing
    "goal": {                           // SIA's own. null: the version of SIA in use has no list that can be read
      "text": "…",                      // the first paragraph of the goal in `GOAL.md`, as SIA read it last. "": there is none
      "groups": [{ "id": "B1", "text": "…" }],
      "conditions": [{ "id": "B1.6", "group": "B1", "text": "…", "met": false, "how": "…", "now": "…", "by_a_run": true }] },
                                        // what is so once the goal is reached, from docs/bootstrap-acceptance.md. met: null = SIA cannot
                                        // tell. how: how to check it. now: what that showed last. by_a_run: only real work can meet it
    "whose": { "a-0315": "#4" }         // the Order of every Run there ever was; "picking", or "" for one without
  }
}
```

Nothing stands in for data that is not there. The page says what is not known, and since when.

## The Lines of a home

The exporter takes `lines` from the home's own files, so what the page shows is the Line that SIA follows, and it leaves out what
they do not say.

| What | Where in `kernel/` |
|---|---|
| Which Line a project is on | `config.json`: `projects.<name>.line`, else `line`, else `default` |
| The Stations of a Line package, who is at each, and the ways back | `lines/<name>/<copy>/line/definition.json`; the copy is in `lines/<name>/current` |
| Their names and what they do | `console.json` and `stations/*.json` in that folder |
| The Stations of the default Line and how often a review may send work back | `sia/workflow.py` of the version in `versions/current`. It is read as text and never run |
| How often the Kernel hands work back | `kernel/landing.py` of the stored Kernel in `kernels/current.json`, if the home has one |
| How the work is delivered, who picks it, and who may approve | `config.json`: `github.kind`, `merge_projects`, `picking`, `keeper`, `decision_maker.triage` |

- Check and Deliver are the Kernel's. It adds them to every Line, and no Line can leave them out.
- The default Line is made only of a workflow that was read. A home that has no version yet gets the two Stations that SIA
  comes with; so does an older version, whose workflow has no definition. Otherwise the Line has an error.
- A password does not belong in the command of a project's check: SIA writes the command into its records, and gives it to its
  agents. `live.json` is shown to others too (`tools/serve.py`), so the setting is not exported, and neither is the reason of a
  Run that failed at the check, which quotes the command and what it printed. The data says that it failed, the exit code, and
  that `sia status` shows the rest, under the Run's name. Any other reason of a failed Run that quotes a registered command is not exported either.
  With `--desk` both are there, for the person's own page: somebody who uses only the page has no terminal to read them in.
  They are in words for that person then (`not_passed()`): that the tests did not pass with this change, how often SIA repaired
  it, and what the tests printed, without the lines that a program only draws. That the project stays as it was is left out,
  because the page says it in a place of its own.
- In what agents and people wrote (an agent's last words, a version's summary, a question, an answer, a package's words), "…" stands
  for an argument of a registered command that may be a secret: `NAME=value`, an address with a user in it, and what follows an option
  like `--password`, `--token` or `-p`; also the value alone when it is longer than five characters. Only the very same text is found:
  not a part of it, not a command that is no longer registered. The title of an Order is never changed.
- A package's own words on itself are exported, cut to a few hundred characters.
- What is wrong with one Line or setting is that Line's `error`, and the rest is exported. A Line of more than 100 steps is
  left out. A number that JSON does not have is written as null.
- What a Station of the default Line does is a sentence in `src/model.js`. A package's Station has the package's words.
- A review's count starts again when the Kernel hands the work back, so a Run may go back from it more often than its number.
  The Kernel hands back a change of SIA's own when it clashes with a newer version, loses lines of one, or touches a Kernel
  file. Each has a count of its own, so `most` is null.
- A Run on a package is on the copy that it went over. If the home does not have that copy any more, its Line is not known. A Run
  on the default Line has the steps, and the way to deliver, that this home has today. An old one may have begun with a version of
  SIA that had others.
- A change to the Kernel goes another way: a person, or the role that `kernel_line.approver` names, approves it before any of
  it runs. The data does not describe it. The page calls it the Kernel Line, with the four steps of any work, and says so.

## Worktrees

A worktree is a folder of its own with a copy of the project. A project's page (`#/p/<name>`) lists two kinds: the one that each
unfinished Run works in, and the git worktrees of the person's own folder. It only shows them. `#/p/sia` is SIA itself.

`treesOf()` in `src/trees.js` puts them in order, and the same function gives each issue in work its row there:

| | What is in it | How it is shown |
|---|---|---|
| `going` | Each issue in work, also one whose worktree nobody saw yet | First, all of them. There is no "In Work" besides |
| `rest` | The connected folder and the one on the project's own branch, then SIA's others, whose issue waits for the person, was stopped or is not known, then the person's others, the newest commit first | Five, and the others when they are asked for |
| `over` | The person's with nothing uncommitted and nothing that the project's own branch lacks. Never the connected folder, nor one on that branch, nor one of which either is not known | In a fold with their number |

Where SIA saves the versions of the person's folder (`saves`), that person has no git of their own. Their page has "In Work", and the worktrees are
in a fold named "Folders", without a branch or a commit. Just after they turned that on beside the unsaved files, the list stays as it was. As long as
`worktrees` is null or empty there is "In Work" too. `#/projects` says of each project its branch and how many worktrees SIA and the person have (`countSays()`), to
nobody with `saves` either. The page of an issue has where its worktree began, its `files` and its folder, and there is no other list of these files then
(`treeNote()` in `src/views.js`).

Which Runs there are, and what happens in each, comes from `live.json`. What is in the folders comes from `tools/worktrees.py`, which
the server runs while a page that is seen asks for the state, one project after the other and at most every 30 seconds. It is not in `live.json`:
that is shown to others too, and comparing folders every five seconds would be a waste. The next look at a project also waits five
times as long as the last one took. The server names the Runs, 20 at most, so the records of the ones that are over are not read. A
look that takes more than 20 seconds is told to end, with whatever it started, and is stopped for good 2 seconds later. It counts as
failed at once, and there is no other look at this project before it is gone.

What is not there and what could not be read are different facts. `trouble` says when a look failed, and the state keeps what the last
good one saw. As long as no look came back, `worktrees` is null.

```bash
python3 tools/worktrees.py <SIA home> <project> [RUN ...]
```

```jsonc
{
  "runs": [{
    "run": "a-0315",
    "folder": "…/work/a-0315/impl",     // null when the Run's record names no folder of this project
    "from": { "branch": "main", "commit": "…" },    // null until SIA has put the project in the folder. commit: null when the branch
                                        // had none. SIA itself: { "version": 203 }
    "files": { "count": 6, "whole": true,           // whole: false when a limit was reached; count is then the least there are
      "list": [["M", "app.py"]] },      // M changed, A new, D deleted; the first 200. null when they could not be compared
    "problem": null                     // why, as a sentence for the page
  }],
  "own": {                              // null when the home does not record the person's folder
    "folder": "…",                      // null when the record of it could not be read
    "branch": "main",                   // the project's own: as it was connected, and for SIA itself what its clone names as the main one. null: not known
    "problem": null,
    "gone": false,                      // no folder is there any more
    "more": 0,                          // how many are left out: 30 are listed, and none whose place is not known
    "trees": [{ "folder": "…", "branch": "main",    // branch: null on no branch
      "commit": "…", "subject": "…", "at": "…",     // the last commit; null when there is none
      "ahead": 2,                       // its commits that the project's own branch does not have, here or as it was fetched last. One that went in under
                                        // another name, as after a rebase, is in, and so is one that was taken back later: git compares what they change,
                                        // without the spaces. null: not known, as in a clone without the older commits, where only 0 can be told
      "unsaved": 0,                     // files with changes in no commit. null: not known
      "gone": false }]
  }
}
```

**SIA's own worktrees.** Agents write there, so a file, a name, a link or a git setting in one may be a trap for whoever looks.

- No program runs there, and git least of all: `.git/config` and `.gitattributes` can name programs that git starts. The Kernel keeps
  a copy of each folder as it was before any agent began, `kernel/state/baselines/<folder>`. The script compares the two itself.
- It opens each folder and file below the one before and follows no link. Pipes and devices are passed over.
- A file counts as in the change that SIA would deliver: one of the project's own always, a new one only when the project's
  `.gitignore` does not leave it out. git answers that, in a temporary folder that has only copies of the `.gitignore` files.
- A copy has 3 seconds, 200,000 entries, 64 levels and 256 MB to read. All its `.gitignore` files together have 1 MB of text and
  4,000 places in the temporary folder. Past one of these the count is "at least".
- Characters in a name that do not print are written as escapes.
- The page tells the person not to start anything in these folders, nor to use git there, as an agent's program could then run as them.

**The person's own.** The home knows the folder of a project that was connected from one, or that the person named with
`sia project folder <name> <folder>`: it is `folder` in the project's registration, `projects.<name>` in `kernel/config.json`. For
SIA itself it is the clone in `kernel/kernels/current.json`.

- A folder where agents write is not asked, nor one whose repository is there: git would start what their settings name. That is
  `work`, `run`, `commands` and `mcode-login` in a SIA home, this one or another. What has `kernel/config.json` is a home, and no agent can make or
  hide that file. A worktree of the person's that is in such a folder is listed, and its unsaved changes are not known.
- Elsewhere git runs as the person has set it up, with `GIT_OPTIONAL_LOCKS=0`, so that it does not write the index. Hooks and
  `core.fsmonitor` are switched off, and nothing is fetched.
- A filter, such as Git LFS, is a program too. The script first asks for the filters that the settings name, and then switches these off
  for `git status`. One that is added to the settings between the two would run, as it does when the person types `git status`.
- Without its filter, a file that has one can look changed when it is not. So when git has to go by the content of such a file, the
  number of unsaved changes is not known. After the person's own next `git status` it mostly is, as git then knows the file by its time.
- A linked worktree is read through the repository's own note of it, never through the `.git` file in it, which an agent that was let
  into that folder can change. The connected folder itself is where git starts, so its `.git` is believed.
- git names the main worktree after the repository. That is wrong when `.git` is a file, as in a submodule, so the script asks the
  connected folder for its own top level.

## Issues

`issuesOf()` in `src/state.js` puts together which issues each project has, SIA itself last, and where each one stands. The state of the page is
made of it.

```jsonc
{
  "at": "…", "home": null,              // home: why the settings cannot be read; there are no projects then
  "runs": null, "inbox": null,          // why SIA's Runs, or what waits for the person, are not known
  "projects": [{
    "id": "my-app",
    "repo": "owner/name",               // null: the home keeps them itself, or its settings name no place
    "issues": [{                        // null: never read. The last change first, the open ones before the closed ones
      "order": "#4",                    // the name of an issue. In a project's own queue it is "my-app#4": there the number alone names nothing
      "number": 4, "title": "…", "body": "…", "whole": true,   // whole: false when the body was cut, at 65,536 characters, the most that GitHub takes
      "labels": [], "author": "…",      // author: null in a home that keeps its Orders itself
      "opened": "…", "changed": "…", "closed": null,           // null: not recorded, or not closed
      "url": "…",                       // null when it has none
      "from": null,                     // the Run that filed it as a follow-up
      "digest": "…",                    // stands for the title and the whole text. A move on the issue sends it back
      "approved": "…",                  // since when it is approved. null: it is not, or the home does not say when
      "again": null,                    // the Run that failed at it and after which SIA tries it once more by itself, also while the next one works
      "held": null, "first": null,      // since when the person holds it, or had it put before the others. An older SIA writes neither
      "run": { "id": "a-0315", "state": "running" },           // its newest; null when it had none, or that is not known (`runs`)
      "stands": { "state": "held", "why": "blocked", "on": ["#3"] }
    }],
    "at": "…", "error": null,           // when `issues` were read, and why the last try failed. Both null: not known yet
    "whole": true,                      // false: only the 100 open ones that changed last are here
    "closedSince": "…",                 // of the closed ones the last 30 are here, for all projects of a repository together: every one
                                        // closed after this. null: all there are
    "approvals": null                   // why SIA's approvals could not be read
  }]
}
```

`standing()` in `src/issues.js` decides where an issue stands. The first row that fits counts.

| `state` | `why`, with what `on` names | From |
|---|---|---|
| `needs-you` | `question`, `approval`: the numbers of the inbox items | An open inbox item names the Order or its Run |
| `on-hold` | | The person holds it (`held`), and its Run is stopped, or it is not approved and no Run is at work |
| `needs-you` | `kernel-change`, `stopped` | `kernel_waiting`; a stopped Run that SIA does not carry on |
| `in-progress` | none, `answered`, `paused`, `settles` | Its newest Run is at work, has all its answers, or stopped and SIA carries it on by itself. Whether SIA runs at all is not told. `settles`: it failed, and the approval is still its own (`run` in `items.json`), so SIA has not said yet whether it tries once more |
| `done` | | Closed, and its last Run succeeded |
| `closed` | `completed`, `not_planned`, `duplicate` | Closed any other way. SIA before `sia order` also closed as completed what the person refused |
| `outside` | | Its author is neither the owner of the repository nor in `github.trusted_authors`. SIA acts as if it were not there |
| `not-known` | `runs`, `inbox`, `approvals`: which of them would tell. `left`: the inbox too, of one that nobody approved | One of them could not be read, and the state depends on it |
| `held` | `blocked`: Orders. `source`: a Run. `project`: a name. `spec` | Approved, but an Order before it is open, the Run that filed it is not over, or its project is not registered. A spec is never taken itself, only the Orders split from it |
| `up-next` | | Approved. SIA takes the lowest number first, and before all others what the person put first, the last one so named leading. One that failed is here again while SIA tries it once more by itself |
| `failed` | | Not approved, and its last Run failed or it has `sia-failed` |
| `needs-you` | `left` | Not approved, and SIA left the yes to the person: `handed_up` of its inbox names it in `order` |
| `unsorted` | | Not approved, with `needs-triage` and no other label of triage |
| `not-approved` | | Not approved |

- An issue belongs to the project of its approval, and one without that to the project of its label. When SIA works on no project of that name any more, it
  is still that project's (`projectOf` in `src/issues.js`).
- An approval is in `items.json` of the queue, not in a label: `ready-for-agent` stays when the approval is gone, and `needs-triage`
  stays when the issue is sorted. An abandoned Run leaves the approval, so its Order is up next again.
- For a minute after a Run ended the Run counts and not the list, as SIA closes and labels the issue a moment later. An Order that SIA
  could not close on GitHub yet (`github-todo.json`) is done too. What a failed one comes to is in its approval, which is read anew each
  time: still for that Run, for another one, or gone. So nobody is told that something did not work while SIA goes on with it.
- What the home holds is read again on every ask, and `sia inbox` runs at most every ten seconds. GitHub gets one request for each
  repository, at most once a minute and only while somebody asks. The answer never waits for it: it has what the last one said. After
  something was filed, answered or decided on the page, the next ask does not wait for the minute. An approval typed in a terminal
  needs no request, as it is in the home. Where the way to GitHub breaks off, the server asks again after 1, 3 and 6 seconds, both for
  the list and before a move, and no try begins later than 20 seconds after the first. What only stops work, `drop` and `hold`, asks
  once, and is done also without an answer.
- Who comes back to the page's window was in a terminal perhaps, and did what the page named. So the page says `back` with its next
  request. The server then asks what this computer knows without a rest, and waits up to three seconds for what `sia status --json` says.
- What became of the pull requests that SIA left to the person is asked in the same way, with one request for each repository that has
  some. A merged one is not asked about again. While it is open, its issue waits for the person. Merged, the issue is done; closed
  without a merge, it is dropped. As long as GitHub has not said it, the issue waits and says that this is not known.
- Of the open ones the page says whether they still merge, and what the repository's own checks on GitHub say: passed, failed and which, or
  not over. SIA's own check runs before the pull request is opened, so nothing else here knows of these. A login can be allowed to read a
  pull request and not its checks. GitHub refuses the whole question then, so it is asked again without them, and the page says that they
  are not known. An answer that cannot be had any more stays, and the page says from when it is.
- The text of an issue is anybody's. It is passed on as it is, cut to its limits, and never put in `live.json`, which others see too.

## The inbox

`server/inbox.py` runs `sia inbox --json`, which SIA makes from its own records, and checks the shape. SIA's operator guide
describes it. The printed `sia inbox` is never taken apart: an agent's question can hold text that looks like another item.

- An item's `kind` alone decides what it takes: a question an answer, an approval a verdict. An unknown kind takes nothing.
- Each item gets a digest of all that SIA says about it. An answer sends it back; the server reads the inbox again and refuses (409)
  when the item is gone or its digest is another one.
- A SIA without `--json` is told by its refusal of that option. The page then gives the commands of SIA's README that update it, and
  the server refuses an answer. They are not `git pull`: a home with a stored Kernel does not run the clone's code.
- In an item with `"marked": true`, SIA starts every line that an agent wrote with "│ ", and none of its own. The page draws such
  lines as a block with a ground and a line of its own instead of the marks: a long line, or one padded with spaces, wraps into
  rows that would have no mark and would read as SIA's own words. A screen reader hears a quote.
- In a marked question the agent's lines are the question, so they stand without a block, and once. SIA's own lines around them (why
  it asks, what an answer does, until when it waits) stand beside it under "About Your Answer". SIA's title and the line that
  announces the question are left out, as the page has both.
- A marked request begins with SIA's own lines, up to the first empty one. They stand beside it too. Then SIA announces each text of
  an agent's in the line before it. The page shows each as a part under a heading, without a block, and the reason before all: the part
  that SIA announces with "Why", or the `## Why` that the first one begins with. Without a reason, the page says how SIA came to it.
- What a request changes in an approved Order stands in the item's `change`: both texts in one, line by line, as SIA compared them. The
  page draws each line above the choices, as it was written. Only a line that SIA calls `far` may fold, and the page never judges one.
  Without lines, `says` tells why, and all of the new text stands open below.
- An item without `marked` is from an older SIA. An agent can write a "│ " there itself, so nothing is told apart: the item is
  shown as it is.
- An answer stands in a list only when the row shows all that it depends on. On the page of the issue all words of the question or
  the request, with the advice of triage, stand above the choices. A text of more than about twenty lines is folded there, with Read
  All.
- The row of a suggestion has "Do It" beside its title, for who knows it already. When its text is not what they read last on its page, that
  button opens the page and sends nothing (`named` in `src/main.js`).
- An item with `"damaged": true` is a record that SIA could not read. It is shown with SIA's text and nothing to answer it with, and
  the server sends no answer to it. In the inbox of a SIA that does not have the field, it is an item with number 0.
- `advice` has what SIA would answer to what waits: `{item, order, answer, why, alone, at}`. With an `item` it is about that item. Without one
  it is about an Order that waits for a yes, such as one that failed: yes is `sia approve`, no is `sia order drop`. `why` is an agent's
  text. `alone` says why the person has to look at this one themselves, or is `""`. It is in no digest, so an answer still counts when SIA
  changes its mind. An older SIA has no such list. An entry of another form, or one without a reason, counts as
  none: a question is never hidden because of a hint.
- **What SIA left to the person is the issue itself.** `handed_up` has what SIA wants them to look at. With an `order` in it SIA asks for the yes that it
  did not give itself, and `why` is its reason. The issue then stands among what waits, with `need.starts` and no `item`. Its answers are the moves of a
  suggestion, so they go to the issue and count for its text, and there is "Keep for Later". A yes, a no or that takes it out of what waits, also while the
  inbox is older. A yes or a no to it counts only on its own page (`needsLook` in `src/buttons.js`). So it is with each suggestion while the inbox cannot be
  read, because any of them can be one of these. What has no `order`, as from an older SIA, or names an issue that the page does not have, or cannot say
  whether it is approved, stands by itself, with SIA's text and nothing to answer it with.
- SIA may refuse the answers to the others until such a record is repaired. All that SIA says when it refuses is shown.
- What cannot be read is in `trouble`, never an empty inbox. No waiting Run is then said to have all its answers.
- A Run with `kernel_waiting` has no item and is not answered. The page shows the command `sia kernel-pending`.
- `test/fakes/sia.cjs` prints the same shape.

## The whole as one state

`POST /api/desk` answers with the parts that the state is made of, each as the server read it (`server/desk.py`):

```jsonc
{ "now": 1797220800000,
  "page": "9c1f…",                      // stands for the files of the page itself ("When SIA was updated")
  "parts": {
    "home": { "tag": "…",               // stands for value and error, and not for the time
      "at": 1797220799000,              // when that was asked for, in ms. null: never yet, or it has no time. Of `live`: when it was exported
      "value": {}, "error": null },     // the last good answer, and why there is no newer one. Both are left out when the page has this tag
    "live": {},                         // `live.json`, without what changes with every round and nobody reads here
    "issues:sia": {}, "approvals:sia": {},      // of each queue: the list of its issues, and SIA's approvals
    "inbox": {}, "pulls": {}, "doing": {},      // pulls: what became of the pull requests that SIA left to the person
    "meters": {},                       // what the work uses. It has news every ten seconds
    "folders:my-app": {} } }            // of each project: the last look at its worktrees
```

The page keeps the parts and sends the tags of what it has as `have`: `{"have": {"home": "…"}}`. So an answer with nothing new has about 1 KB, however
large the home. A part that is not in an answer is not there any more. With a home that cannot be read there is only `home`, and its `value.error` says
why. The answer waits for neither GitHub nor the folders of the projects: these are looked at beside it, one project after the other and at
most every 30 seconds, and the part has what the last look saw. A `have` that is something else comes from a page of an older console, and gets 409 with
what to do.

A page that nobody sees sends `"unseen": true`, for its title has to say how many things wait. The answer has all parts, but SIA and GitHub are asked only
for what can wait, the inbox and the issues, and only once SIA wrote something: `kernel/records/events.jsonl` or `kernel/channel/inbox.json` is
another one than at the last such answer. Else they are asked every ten minutes, as somebody can also do something on GitHub alone, and at
each read while the last question failed. `sia status` and the look at the folders wait until somebody sees the page. An answer with nothing new
starts no program.

`stateFrom()` in `src/state.js` keeps the parts and asks. `stateOf()` there makes the state of them with `desk()` in `src/desk.js`; both are pure.
`visit` is when the person looked last. This is the state:

All times are in ms. **`null` is not known. `[]` and `""` are none.** What could not be read is in `trouble`.

```jsonc
{
  "now": 0,
  "projects": [{
    "id": "my-app", "name": "my-app", "what": null,
    "connected": true,                  // false: it was taken off SIA, and stands here only for its issues, after the others. null: not known
    "folder": "…", "branch": "main", "repo": null,                  // folder: the person's own; null until the first look, or not recorded
    "folderGone": false,                // that folder is not there any more. null: not known
    "target": "…", "check": "npm test", // what SIA is asked with to connect it again, and the command that tests it, as a person types it
    "saves": null,                      // whether SIA saves a version of that folder each time before it uses it ("Versions of the person's folder"). false also
                                        // for a folder that was connected before SIA could do that. null: the project is no folder, or the settings cannot be read
    "tests": null,                      // { trying, passed, says, notes, at }: whether SIA has seen them pass, and when ("The tests of a project").
                                        // null: nobody tried them, or this SIA does not say
    "bring": null,                      // { changes: [{ key, title }], along: [{ key, title }], stuck: [{ key, title, run, files, buildsOn: [{ key, title }], command }], branch, command }:
                                        // what is finished and only in SIA's copy ("Work that is not in the person's folder yet"). changes: null when SIA cannot tell. null:
                                        // nothing, or this SIA does not say, or nothing here goes into a folder
    "lines": ["default"],
    "autopilot": false,                 // SIA may start work here that nobody approved
    "autopilotWithGoal": false,         // it may do so as soon as this project has a goal
    "merges": "sia",                    // sia; ask: SIA leaves the pull request to the person; copy: SIA puts it into its own copy, and the person
                                        // brings it into their folder
    "goal": { "text": "…", "repo": null, "groups": [], "conditions": [] },     // text: "" is no goal. The rest is of SIA's own goal: where
                                        // it is, and what `desk.goal` in the data says. null: its list cannot be read
    "worktrees": [{ "branch": "main", "from": null, "to": null, "folder": "…", "changed": 2, "atLeast": false, "ahead": 0, "last": { "at": 0, "says": "…" }, "yours": true, "issue": null }],
                                        // yours: false is a Run's, with the key of its issue. It has no branch: `from` says where it began, as "main" or "version 384",
                                        // and `to` which branch its work gets on GitHub, as "sia/a-0315". null: none, or not known
    "moreTrees": 0,                     // how many more the person has than are in the list
    "outside": 0,                       // how many issues are left out, as SIA does not trust their author
    "whole": true, "closedSince": null, "at": 0,                    // as in "Issues"
    "place": { "id": "my-app", "where": null },                     // where an Order for it goes, as `POST /api/waiting/order` takes it
    "closed": null,                     // { since, repo, why, settledBy }: SIA takes no issues for it ("Projects that SIA takes no issues for"). null:
                                        // it does, or this SIA does not say
    "can": ["ask", "pause", "unpause", "connect"]   // "later" as well where asking starts the work, so that keeping it for later is a choice, and
                                        // "open" where the computer can show the person's folder of it
  }],
  "issues": [{
    "key": "#4",                        // names it once and for all: its Order, `run:a-0315`, `item:14` or `matter:3:…`
    "label": "#4", "n": 4,              // "" and null when it has no number
    "project": "my-app", "title": "…", "url": null, "ask": "…", "askWhole": true,
    "added": [{ "by": "you", "says": "…" }],        // what was added with a yes, by "you" or by "sia". It stands at the end of the text of the Order, and
                                        // `ask` is without it. Empty before a yes, and where `from` is somebody else, who could have written it
    "state": "needs",                   // suggested | queued | working | needs | done | dropped
    "unsure": null,                     // what is not known about where it stands, in words
    "since": 0, "begun": 0, "doneAt": null,         // since when it is in this state; when its newest Run started, and delivered
    "can": ["answer", "drop"],          // the moves that SIA can carry out for it now ("Moves"). A page offers no other
    "digest": "…",                      // of the title and the text. null: they are not known, and no move on the Order is offered
    "partWay": null,                    // the number of the Run that stands part-way, and goes on with `accept`, `retry` or
                                        // `sia resume`. SIA takes no words with that
    "need": {                           // only when it needs the person
      "kind": "question",               // question | review (a finished change) | failed
      "text": "…", "why": "…",
      "options": ["…"],
      "tried": null, "suggest": null,   // tried: what the earlier Runs said last. null unless all of them are known
      "handsOn": false,                 // of one that did not work: a new try begins with its change (`handed_on`)
      "byHand": null,                   // the same: in how many files of the person's folder somebody changed something before one of its tries was over (`by_hand`)
      "whole": "…", "marked": true,     // all that it says, to show before a click counts; marked: as in "The inbox"
      "change": null,                   // of a request to change an Order: [{ of, says, lines }], with the text "approved" and the one
                                        // "now". lines: { far, pieces: [{ how, text }] }. how: the words "stays", go "out" or come
                                        // "in". far: nothing changes in its part of the Order. says: SIA's words on it
      "parts": [],                      // of a request: { title, text }, what a yes is for, without the reason, which is in `why`
      "own": ["…"],                     // SIA's own lines around it: why it asks, and what an answer does
      "starts": false,                  // a yes starts the work, and a no ends it
      "item": { "n": 14, "digest": "…", "takes": ["answer"] },      // what a click answers. ["accept", "reject"]: the first and the second of
                                        // the options, and SIA asks for a reason to reject. []: it takes no answer. null: no item asks this. With
                                        // `starts` the person says yes or no to the issue itself then
      "pull": null },                   // { name, url, fits, checks } of a pull request left to the person. fits: it merges; false: something else went
                                        // in at the same place; null: not known. checks: { "says": "passed", "failed": ["build"] }, by the repository's
                                        // own checks: none | passed | failed | running | unread. null: GitHub has not said it yet
    "advice": null,                     // { answer, why, alone, at }: what SIA would answer, "yes" or "no", as in "The inbox". Only of what waits for
                                        // the person or is suggested. null: SIA advises nothing
    "lastTry": null,                    // { why, handsOn } of the Run that failed, while SIA tries the issue once more by itself, in line or in work: the
                                        // approval names it then (`again` in `items.json`). null also when the person said yes again
    "waitsFor": null,                   // why an approved one is not taken yet
    "from": { "who": "sia", "why": "…", "says": null, "run": "a-0301", "issue": "#2", "name": null },   // who: you | sia | other, with
                                      // their name. why: how SIA came to it. says: the `## Why` that an issue SIA chose itself begins with
    "line": "default", "step": 1, "stepSince": 0,                   // step: the place in the Line's `steps` of the station that it is at.
                                        // null: the data does not describe the station
    "doing": null,                      // { step: ["…"] } while it stands still without needing anybody
    "rank": null, "tries": 1,           // rank: the place in the order in which SIA takes them
    "files": [{ "path": "…", "kind": "changed", "plus": null, "minus": null, "what": null, "diff": null }],
    "filesWhole": true,                 // files: of one at work, from the last look. null: not known
    "changedBy": null,                  // the Run whose change the page can ask for. Only of an issue whose change was delivered, or waits as a
                                        // pull request for the person
    "inFolder": null,                   // of a finished one: whether its change is in the person's folder. null: not known, or there is no such folder
    "stuck": false,                     // of a finished one that is not in the folder: its change does not fit there any more
    "leftOut": false, "nothing": false, // of a finished one: SIA offers its change no more; its work changed nothing
    "untested": false,                  // its project had no tests when the Run began, so Check says "no tests to run" and not that it passed
    "review": { "says": null, "rounds": 1 },                        // it passed a review, in this round of its last Run. null: no
    "result": { "says": "…", "tests": null, "try": null, "care": null, "note": "…", "notice": null, "look": null, "link": null },
    "touches": null,                    // what in it always waits for the person
    "held": null, "first": null,        // since when the person holds it, or had it put at the front of the line
    "serves": null,                     // the condition of SIA's own goal that its text says it serves, such as "B1.6"
    "doneWhen": null, "meets": null,    // SIA does not record these
    "log": [{ "at": 0, "who": "sia", "text": "…", "kind": "state" }]          // kind: state | step | review | question. who: you | sia |
                                        // other. null: what happened at a station, and where nobody wrote down who it was
  }],
  "here": { "#4": {                     // what goes on now at the station of an issue in work, by its key. One of which nothing is known is not in it
    "steps": 41,                        // that began at this station so far
    "going": [{ "does": "runs", "about": ["Run the tests"], "at": 0 }],       // under way, the oldest first. []: it thinks
    "last": [{ "does": "reads", "about": ["src/app.js"], "at": null }],       // over, the newest at the end, at most eight. at: when it began
                                        // does: reads | changes | searches | runs | waits | guide | other. about: files, what a command is for, or a pattern
    "since": 0,                         // since when nothing is under way. It says nothing while `going` has a step
    "todo": [{ "text": "Fix the sort", "state": "now" }] } },       // the station's own list. state: done | now | later. []: it keeps none
  "lines": [{ "id": "default", "name": "…", "what": null, "usual": 12, "unsure": null,   // usual: minutes; null under five Runs
    "steps": [{ "id": "check", "name": "Check", "does": "…",        // its stations
      "usual": 1.5, "long": 4,          // minutes that a first time at it takes, and that nine in ten do not go over ("The Lines"). null
      "again": { "usual": 1, "long": 2 },                           // under five. again: the same of what came back to it, or null
      "own": true, "judges": false }] }],
                                        // own: SIA runs it itself. judges: the change is read there, and passes or goes back
  "work": [{                            // an entry for each visit of a Run to a station, the oldest first. null: not known
    "line": "default", "step": 1,       // step: the place in the Line's `steps`. null: the data does not describe the station
    "run": "a-0301",                    // the Run that it is of. An issue can have had several
    "way": "#4",                        // the same in all entries of one issue, also of one that is in no list
    "key": "#4",                        // of the issue in `issues`. null when it is not among them; the title is then the Run's
    "project": "my-app", "n": 4, "title": "…",      // null: not recorded, or it has no number
    "from": 0, "to": null,              // to: null while it is there now
    "wait": false,                      // true: it did not work there, but waited for the person
    "out": "back",                      // how the visit ended, see below. null: it did not, or that is not known
    "why": null }],                     // why it did not pass there: the reviewer's own sentence, or what SIA recorded at Check or Deliver. null: not recorded
  "workWhole": true,                    // each Run that SIA has on record is in `work`. false: older ones are not. null: `work` is not known
  "decided": [{ "at": 0, "project": "my-app", "n": 4, "key": "#4", "text": "…", "why": "…", "back": null, "taken": false }],
  "settings": { "running": true,        // null: not known
    "refused": null,                    // while it does not run: why its last start was refused, in SIA's own words. null: it was not
    "atOnce": 2, "programs": ["Cursor"],                            // programs: that do the work, by the names people know, each once
    "paused": false,                    // { by, since, why }. by: you, as you paused SIA; or sia, as no program gets new work and one of them failed several times
    "stopped": null,                    // { why, until }: every plan is used up, or every limit reached, and it goes on by itself then
    "loggedOut": false,                 // no program gets new work, and that ends only when a person repairs a login
    "held": null,                       // [{ name, kind, why, until, settledBy }]: the programs that get no new work, below. null: SIA does not say
    "lastVisit": 0, "plan": { "used": 40, "resets": "18:00", "program": "Cursor" } },
  "home": { "command": "~/sia/bin/sia --home ~/sia-home",         // what a person types where a text says `sia`. null: the program is not known
    "setup": null,                      // { text, command }: why SIA can do nothing here yet, and what helps
    "local": true,                      // the home keeps SIA's own Orders itself, and not on GitHub. Each project says of its own where
                                        // they are (`place`, `target`). null: not known
    "chooser": true,                    // this computer has a window for choosing a folder. Without one the page takes the path
    "viewOnly": null },                 // on a page that can only show: why
  "meters": { "at": 0, "value": null, "error": null },              // what the work uses, the part as the server gave it. value: null before the first look. null: this
                                        // page has only the records, and nobody measures anything
  "found": [],
  "trouble": [{ "what": "inbox", "project": null, "text": "…", "since": 0,               // since when it is not known any more. null: it never was
    "soon": true }]                     // there only while the first look is under way: nothing failed, and the page says it without a warning
}
```

`standing()` still says where an issue stands; the page has fewer names for it. `up-next` and `held` are `queued`, `unsorted` and
`not-approved` and `on-hold` are `suggested`, `failed` and `needs-you` are `needs`, and `closed` is `dropped`. `outside` is only counted. One that is
`not-known` is where it does the least harm, with `unsure`: with the person when a question may wait. A Run that is not over and
whose issue no list has is an entry too, so work is there before GitHub answered.

The word for a `suggested` issue is "Suggested" only where SIA or somebody else suggested it. One that the person took out of the line, or asked for and did
not start, is "Kept for later" (`isKept` in `src/work.js`), and one that they stopped is "Stopped", from their click on (`wordOf` and `halted` in
`src/parts.js`). Each list and each number keeps these apart from the suggestions. Where it is not known whether the person's own one began, it is "Not certain".

`work` goes back as far as the Runs that the data lists. A Run that only picked work is on no Line and not in it. How a visit ended:

| `out` | What came after it |
|---|---|
| `on` | The next station, or the end of the Line: the change was delivered |
| `nothing` | The end of the Run, as nothing had to change, or the same change was there already |
| `back` | A station that it had come through already. SIA's own versions stand in line at Deliver before their check, so Deliver to Check is `on` |
| `asked` | The person was asked. The wait is the next entry, at the same station |
| `stopped` | The same station after a while, or nothing at all: a person or a limit stopped it |
| `failed` | Nothing: the Run failed there |

A question that SIA answers itself does not end the visit; the time that it took is the station's work. A wait lasts until the Run goes
on, so it has the time after the answer in it, and its `out` is `on` or `back` by where the Run went then. When some of SIA's records
could not be read, a list without any work is not known and not `[]`.

An agent's texts have parts only where they have the form that SIA asks for (`src/forms.js`). Nothing is read out of other words.

- **A question** in the inbox: `text` is how it begins, with its title, or else with its first paragraph or the first question in that.
  `why` is all the rest, in its order. A title that says no more than "Question" is left out. The `- ` lines after a line `Choices:`
  are the `options`. Where the text asks further down, the page does not look for it: of 146 real questions a search by question marks
  found a better headline for three and a worse one for five.
- **A change note**: the first line under `## What changed` is `says`. `tests` comes from the first line under `## What ran`, only
  when it plainly says how many passed. `care` is what stands under `## What did not run`, in SIA's own notes, or under
  `## What was not done`, in those of a project, and `""` when that is nothing. `try` is what stands under `## How to try it`.
- **The findings of a review**, which SIA files as one issue: `1. `, the finding, its text, an empty line, `2. ` and so on. `title` is the
  first finding and how many more there are. What they are called together is on GitHub.

### What goes on now

`server/doing.py` asks `sia status --json`, which SIA makes of what its programs print. That takes more than a second of a processor, so it is asked once
when the server starts, and then beside the answer to a page, only while a page that is seen asks: at most every ten seconds while a Run is at work, and once a minute
while none is. The page reads every five seconds, so it has a new step after about 15 at the latest. Once a Run ended SIA is asked without that rest, and
the page's read waits up to three seconds for the answer: whether the change is in the folder of the person is what they look for then.

- What was heard more than 30 seconds ago is not shown. A page that is opened long after the server started has nothing at first, and the news with its next read.
- What SIA said before the issue came to its station is about the station before, and is left out. So is all of it for an issue that waits or is over.
- A SIA that does not know the option ends with 2. It is asked again when another Kernel answers for the home. The page then says nothing about it.
- An answer with another shape is no news. A `does` that the console does not know is `other`.
- `src/now.js` has the words. The subject of `guide` and `other` is the name of a skill or of a tool, which means nothing to a reader, so it is not said.
- A search says the words of three letters or more that its pattern has, or which files it is after: `roundsAt\(|usualFor` is "Looking for “roundsAt” and
  “usualFor”", and `**/*.test.js` is "Looking for files like *.test.js". One with nothing to read is "Looking through the files". On the page of the
  issue the pattern follows as it was written, where the words do not say all of it.

### What the work uses

`server/meters.py` has a number for each ten seconds of the last hour. A thread of its own looks every ten seconds while the server runs, whether or not
somebody sees the page, so the hour is there when it is opened. It starts no program. A look takes less than a millisecond on a Mac, and some tens of them
on a Linux machine with many processes. The part `meters` is `null` before the first look, and then:

```jsonc
{ "at": 1798519730000, "step": 10000,                      // ms: the end of the newest step, and how long each one is
  "processor": { "all": [null, 28, 29], "sia": [null, 3, 5] },     // percent of all processors together, 360 of each, the oldest first
  "memory": { "used": 14825291776, "size": 17179869184, "level": 1, "all": [86, 86, 86] },    // all: percent. level: 0 enough, 1 short, 2 very short
  "disk": { "free": 42610585600, "size": 494384795648 },          // the one that the home is on
  "tokens": { "now": 118, "all": [900, 1210, null],               // now: written in a second. all: written in each step
    "hour": { "written": 84200, "read": 5100000 },
    "days": [{ "day": "2026-12-29", "written": 1050000, "read": 66000000 }] },    // at most eight. A day on which nothing was asked is not there
  "runs": { "a-0818": { "tokens": 84, "processor": 35 } } }       // each Run at work: written in a second, percent of all processors
```

- `null` in a list is a step in which nobody looked: before the server ran, while the computer slept, and for the processor also the first one of all, because
  what it did is the difference of two looks. `processor`, `memory` or `disk` is `null` as a whole where the computer does not say it (`server/machine.py`
  knows macOS and Linux). It is never a 0.
- The hour is kept in `meters.json` after each look, so a new server goes on with it.
- SIA's part of the processor is what its Runs at work take, each with all that it started, and what this server takes. SIA's dispatcher is not in it: it took
  under one percent of a computer with ten processors when it was measured.
- `level` is what the system itself says. macOS has a word for it; on Linux it is 1 when less than a tenth of the memory can be had, and 2 below a twentieth.
- The tokens come from the log that SIA writes, `kernel/state/token-log/<day>.jsonl` (SIA's operator guide has its form), whether or not this server ran. An
  answer of the model counts evenly over the time in which it came. SIA says every ten seconds how far a long one is, so `now` is the mean of the half
  minute that ended ten seconds ago, and the newest step has no number yet.
- `tokens` is `null` where there is no such log: nothing was asked yet, or this SIA is from before it.
- Some programs ask their model without SIA, which hears of their tokens once a call is over. For a Run of such a program `tokens` is `null`. While one is at
  work, `now` and the steps since its call began lack what it writes.
- A look that fails leaves what was known, with its time, and `error` says so until one goes well.

### Projects that SIA takes no issues for

SIA writes in a repository only when it is private, or when the person said that everyone may read there. While it cannot find out, it writes nothing. The
same answer of `sia status --json` lists the projects that it takes no issues for, as `closed_projects`:

```jsonc
[{ "name": "my-app", "repo": "someone/my-app", "since": 1798284401.17, "why": "…",        // since: in seconds
   "settled_by": "sia project public my-app yes" }]     // what the person types to end it. "": SIA tries again by itself
```

- **The page has it before it shows what waits.** The first answer of the server waits for the first word of SIA, three seconds at most
  (`server/desk.py`). A card that came later would push every row down while a person aims at one. Until SIA said something, which projects they are is not
  known (`closed` of `server/doing.py` is null), and the page says nothing of it.
- **Today has it in two sentences**: since when, and why. A link leads to the project's page, which says what to do. It can stand there for weeks, and the
  work keeps its place.
- **It holds until SIA says otherwise.** An answer that did not come changes nothing about it. A SIA without the list says nothing, and the page is as it
  would be without this.
- **`settledBy` is only shown.** With it the person says that everyone may read what SIA writes there, so no click runs it. It begins with `sia`, or the
  whole answer is no news. The page writes it as this home types it, and leaves the sentence of `why` out that has the command too.
- **What SIA refuses there is in no `can`**: `accept`, `retry` and `first`, and in the project's own queue also `drop`, `dismiss` and `restore`, because
  SIA could not close or open the issue. `later` is not in the project's `can`, so asking files an issue and starts nothing. `closedFor()` in
  `src/buttons.js` keeps back the commands that would say yes, and the yes to an item that starts work. A no, `hold` and an answer to a Run stay.
- An approved issue of such a project has the reason as `waitsFor`, so it comes after all that SIA can take.
- **A project that was taken off is one of these**, with `connected: false` and nothing known of why or since when. Its issues stay its own, by their label
  or approval, and never count as SIA's. "All Projects" has it at the end, for as long as an issue of it is known, and the sidebar and Today do not. Where
  a yes would stand, the page says that it is not connected any more, with "Connect a Project…".

### The tests of a project

SIA merges nothing for a project until it has seen its tests pass. The same answer of `sia status --json` lists the projects where it has not, as
`tests_to_pass`, and those whose tests passed the last time that it ran them as `tests_passed`, with `name` and `at` alone:

```jsonc
[{ "name": "my-app", "passed": false, "says": "It did not pass: exit code 1. Its last lines:\n…", "notes": ["…"],
   "at": 1798305790.4 }]                                  // at: in seconds
```

- A project with the command `true` has no tests yet. An older SIA runs that and says that it passed, but the page takes no result for it. It says that
  only Review looks at each change, and offers "Ask SIA for Tests…" and "Give It a Command…".
- **"Ask SIA for Tests…" opens "Ask for Something" with a text of the page's own** (`FIRST_TESTS` in src/work.js), which the person can change. It asks for a
  handful of tests and for one command, the usual one for such a project or else `make test`. Those are the commands that SIA finds by itself, so
  "Give It a Command…" has it in the field once the tests are in the project. The card goes by the first sentence of that text (`testsAsked`): it names
  the issue and where it stands, and offers no second one unless the first brought nothing. Once that change is in the folder, only the command is
  missing, and the card says so.
- `passed: false`: they did not pass when SIA tried them. `passed: null`: nobody knows, and `says` has why. With `says: ""` nobody has tried them yet.
- `notes` is what SIA said beside the result: why a repair in the person's folder did not reach its copy, or what a project on Linux needs before its
  tests can install packages. A command in a note has a line of its own that begins with four spaces. The page shows it with "Copy", and one of SIA's
  own as this home types it. No click runs it.
- **SIA remembers it, and the browser nothing.** So it stands on the page of the project after a reload and in every tab. When they passed,
  the page says so quietly, and when. A project that is in neither list has no card, and with a SIA that has no such list no project has one.
- The server knows which tries go on (`trying`), and the page says that for each of them. It asks SIA for the list again right after a try, a "Connect", work that was brought in or a project that was taken off
  (`anew()` in `server/doing.py`), so the page has it with the answer.
- Today and the list of projects name a project only when SIA tried its tests and did not see them pass, also when it could not tell. That waits for the
  person. One that nobody has tried is news for its own page.

### Work that is not in the person's folder yet

Of a project that is a folder on this computer SIA works on its own copy, and never by itself in the person's folder. So a finished change is only in
that copy at first. The same answer of `sia status --json` lists what is, as `to_bring_in`:

```jsonc
[{ "name": "my-app", "runs": ["a-0001", "a-0003"],         // whose change is not in the folder yet and fits it, the oldest first
   "command": "sia project bring my-app",                  // what a person types
   "branch": null,                                         // the branch that it comes into, where the person has that open in no folder. Else null
   "along": ["a-0005"],                                    // whose change is there once `runs` are, because one of those makes the same
   "stuck": [{ "run": "a-0004", "files": ["src/list.js"],  // whose change does not fit the folder any more, and where
               "builds_on": ["a-0002"],                    // those in `left_out` that it was made on, and with which it would fit. Mostly none
               "command": "sia project leave-out my-app 4" }],         // what leaves it out
   "left_out": ["a-0002"] }]                               // whose change SIA offers no more: the person left it out, or changed or removed it there since
```

- **One button brings in all of it.** It stands in one card on Today and on the page of the project, and in the same card on the page of each of these issues,
  which says what else comes along. It is `/api/connect/bring`, and that is `sia project bring <name> --json`, which answers
  `{ "brought": true, "says": "…", "runs": ["a-0001"], "stuck": [], "untested": false }` and ends with 0 when nothing waits any more that fits. When
  something does, SIA's words stand in the card with their command. `ui.brought` has them, for as long as that is about what stands there and the person
  stays on that page.
- **What nobody tested together is tried at once.** `untested: true` says that work came and that SIA has not seen the tests pass on what is in the folder
  now, as when the person has newer commits than the Run had. Then the server begins `sia project try` as it does after "Connect", and answers with
  `tries`. When a try goes on already, another one follows it, because that one can have begun before the work came. The card and the notice say in one
  sentence that SIA tries the tests now. Then the card says what came of that, and when they did not pass the card about the tests comes on Today. Two
  changes can each be fine and break each other, so it also says that SIA's own passed. `ui.brought.testedAt` is when SIA had tried the tests last before
  the click. When that is still so after the try, it broke off, and the card says that nobody knows. Nothing is tried when a Run or a try tested just these
  files, or with an older SIA, which does not say `untested`.
- **"Leave It Out" does only that.** It is the same request with `act: "leave-out"` and the `run`, `sia project leave-out`, and nothing comes into the
  folder with it. Each change that does not fit has it in its row, and one that fits on its own page. It asks nothing first, because "Undo" stands in its
  place right after it: `act: "offer"`, `sia project offer`, has SIA offer that change again. So has "Bring It In…" on the page of one that was left out,
  and then the usual card stands there, which says what else comes along. Only `bring` writes into the folder.
- **What does not fit the folder any more stands in a card of its own**, because SIA cannot bring it in, and goes on from the person's files. The card names
  the files. "Ask for It Again…" opens "Ask for Something" with the text of that issue, and says in it that SIA did this once: who writes no code cannot
  take a change over by hand. By that sentence the page finds the new issue (`askedAgain` in `src/work.js`), and names it with its state where the button
  was. Once that one was left out too, the button is there again. The page tells no command of git that brings work in: none of them looks first whether it
  overwrites a file that git ignores.
- **One that was made on a change that the person left out says that** (`buildsOn`), and leads to it. Nothing is wrong with their files then, and "Bring It
  In…" on the page of the other one is the whole way out.
- **One that another finished change makes too is not in the folder before that one is** (`along`). It is not counted, and its own page brings that one in.
- **An issue whose change is not in the folder has no "Take Back…"**: there is nothing there to undo. Nor has one whose work changed nothing (`nothing`). Its
  page says that nothing was changed, in SIA's words why, and that the last station was not needed.
- **SIA's words are never without a place.** The row that was clicked can be gone. Then they stand in the card of what still waits, else in one of their
  own.
- **The branch is named where the person would not see the change.** With `branch` the card says which one it comes into, and that their folder is on another
  one now. So does the page of an issue that is there already.
- **It is no question**, so the number of what needs the person does not count it. Today has the card all the same, and does not say that nothing waits: its
  first sentence says how many there are, and leads to the card (`besides` in `src/today.js`). The issue itself is "Ready", or "Does not fit", and "Done"
  only once the change is in the folder (`isOutside` in `src/work.js`). The lists of finished issues say "Not brought in", and the list of projects says how
  many there are.
- **In the folder is said only when it is known.** A finished issue that is in no list is there, but only when SIA was asked after its Run ended (`heard`,
  in ms). The records have only the second in which it ended, so that second has to be over. While they still have that Run at work, its change stands there
  and not among the finished ones. One that was left out is not there as SIA made it (`leftOut`), and its page says so. A project on GitHub and SIA itself have none of
  this, and a SIA without the list says nothing.
- **`"runs": null` says that nobody can tell**, because SIA knows no folder of the project or cannot read it, and finished work waited there. Then no issue
  is said to be in the folder or not in it. The page of the project, that of each such issue, and Today have the card with "Choose Its Folder…".

### Opening the person's folder

A browser cannot show a folder of the computer, so the page names the project in `POST /api/connect/open`, and the server shows the folder that the home's
settings have for it (`server/opener.py`). It takes no folder from a request: whoever could name one could have any place of the computer opened.

- **On macOS it is `open -a Finder <folder>`.** `open <folder>` alone would start a folder whose name ends in `.app` as a program. For such a name it is
  `open -R`, which only points at the folder. On Linux it is `xdg-open`, where there is a screen, by the same rule as the window for choosing a
  folder. Where the computer has neither, no project has "open" in `can`, and the page no button.
- **The folder is opened, and never a file in it.** What a finished change put there can be a program, and to start that is the person's choice.
- **The button stands where the page says that a change is in the folder**: in the card that says so after "Bring It In", beside the proof on the page of a
  finished issue, and under "Connected to SIA". While the folder is on another branch only the last one has it, because the folder does not show the change
  then.
- **When it opens, the page says nothing**, because the person sees it. When it does not, `ui.opened` has why, and the page says it where the click was, with
  the path. A program that still runs after five seconds has its window open. It goes on when the server ends.

The first time that a change comes into the folder of a project, the card also says that it is on this computer only, and that SIA publishes nothing:
who asked for a page can think that others see it now. `neverIn()` in `src/work.js` says at the click whether it is the first time. Where SIA's
records do not go back far enough to say so, nothing is said.

### The programs that get no new work

SIA stops giving work to a program that failed several times in a row, that reached the limit of its plan, or whose login does not work. The same answer
of `sia status --json` lists them, as `held_programs`:

```jsonc
[{ "name": "cursor", "label": "Cursor", "kind": "login", "why": "The login of Cursor does not work: …",        // kind: login, failures or quota
   "until": null, "settled_by": "sia cursor-login" }]     // until: in seconds, when it opens by itself. settled_by: what a person types to open it, or ""
```

- **A login that does not work stands above every page**, also while other programs go on, because only the person can repair it. The page shows the
  command and runs nothing: such a command asks for a password or a key, or opens a browser. `sia doctor` stands there for a program whose login SIA
  has no command for, and says what is wrong.
- After failures there is "Start Again", which is `sia unpause`. While other programs go on, the page says that a part of the work is paused.
- A limit is said only when every program waits for one. Then all stands still, and the page says until when.
- `why` is SIA's own sentence, and it names the program. The page's own words do not.
- A SIA without the list is read as before: its records tell which programs it stopped, and the page takes it that their work failed.

### What a finished change holds

The state names the Run (`changedBy`), and `POST /api/changes` with `{"run": "a-0034"}` tells what it changed. `server/changes.py` asks
`sia changes a-0034 --json`, which has git compare the Run's work with what it started from. That takes up to about a second, and an answer can have
300 KB. So the page asks when a person looks at that issue, and never for a list. A page for others asks for nothing.

```jsonc
{ "files": [{ "path": "src/app.py", "how": "changed",       // how: new | changed | deleted
    "plus": 3, "minus": 5,                                  // null: the file is not text
    "diff": "@@ -1,4 +1,5 @@\n…",                           // null: not text, and still the same kind of file
    "cut": false }],                                        // true: the diff ends early. plus and minus count all of it
  "more": 0,                                                // files that are not in the list. SIA names 100 at most
  "why": null }                                             // why there is nothing to show, in a sentence or two
```

- `files` is `[]` when SIA has no change to show, and null when nobody could find out. With `why` null as well, this SIA does not know the command.
- **Once for each Run.** The change of a finished Run stays the same, so the server keeps it, for the last 50 Runs that somebody asked for. Pages that
  ask at the same time wait for one answer. A reason is not kept: SIA may have the change an hour later.
- A SIA that does not know the command ends with 2 and other words. It is asked again when another Kernel answers for the home.
- The page keeps the changes of 20 Runs, and asks again for one that came to nothing when the person comes back to the issue.
- The request takes a Run and not an issue. An issue can get another Run, and then what is kept for it would be wrong.
- `src/files.js` takes the diff apart. A line is drawn only in a file that is open, because the page is made again every few seconds. A line that tells of
  the kind of a file, such as `new mode 100755`, is said in words. What nobody can see in a line or a name gets its name, as in the text of an Order.

## Moves

A move is something that a person does with an issue. `src/moves.js` has what each one sends, `siaCommand()` in `src/waiting.js` the one
command that it leads to, and `sia_command()` in `server/commands.py` the same for the server, which runs it with an argument list and never a shell.

| Move | Where the Order stands | Request | Command |
|---|---|---|---|
| `answer` | `needs-you` with an item | `/api/waiting/answer`, `accept` or `reject`, as the item takes it | `sia answer`, `accept`, `reject` |
| `accept` | `not-approved`, `unsorted`, `on-hold` | `/api/order/approve` `{order, digest, note?}` | `sia approve 4 --note "…"` |
| `retry` | `failed` | the same | the same |
| `accept`, `retry` | its Run stands part-way, and SIA is not known to stand still | `/api/waiting/resume` `{n}` | `sia resume 315` |
| `dismiss`, `drop` | anywhere but closed | `/api/order/drop` `{order, digest, reason?}` | `sia order drop 4 "…"` |
| `hold` | `up-next`, `held`, `in-progress` | `/api/order/hold` `{order, digest}` | `sia order hold 4` |
| `first` | `up-next` | `/api/order/first` `{order, digest}` | `sia order first 4` |
| `restore` | `closed` as `not_planned` | `/api/order/back` `{order, digest}` | `sia order back 4` |
| `ask` | | `/api/waiting/order`, with `approve: true` where asking starts the work | `sia order add` or `gh issue create`, then `sia approve` |
| `pause`, `unpause` | | `/api/pause` `{paused, why?}` | `sia pause "…"`, `sia unpause` |

- **`can` has exactly what is possible now**: for this Order, by the table in SIA's operator guide; for its project, when SIA takes no issues for
  that; with this SIA, and whether it runs. `sia order --help` tells whether it knows the moves, the pause and a note with an approval, which came
  together. That is asked once, and again when another Kernel answers for the home (`server/orders.py`). An older SIA can still answer,
  approve and resume, and end a pause.
- **A move counts only for what the page showed.** Every button, key and menu entry carries what its issue was when it was drawn: the
  digest of the question, the try that failed, or the digest of the Order's text (`sawOf()` in `src/work.js`). When something else
  stands there at the click, `act()` sends nothing, and the page opens the issue and says so. Right before the command the server
  reads the item, or that one Order, again, from the home or from GitHub, and refuses (409) when it is gone or its digest is another
  one. When GitHub does not answer, `drop` and `hold` go through, as they only stop work, and the others are refused.
- **Commands run one after the other**, in the order in which they came. `sia stop` alone waits for none.
- **"Start SIA" is `sia service start`** (`POST /api/waiting/start` with `confirm: true`). From then on SIA works in the background, and
  after a restart of the computer it is back once the person logs in. The answer comes when SIA said how its start went, or after half a minute that it is still at it, and its own words on why it did
  not start stand in the place of the banner. A start that is refused later, or by the system's own next try, stands there too (`refused`). An older SIA does not know the command; then the page shows the one to type. The answer to a start or a stop waits for a round
  of the export that began after it, because that says whether SIA runs.
- **`ask` starts the work at once**, or files an issue that waits for a yes: "Keep for Later" does that, and so does every issue of a project
  for which SIA takes none now. The answer has SIA's name for the new Order, as `order`. When it was filed and not approved, it is an error
  that has `order` too. The banner then leads to the issue and does not offer to ask for it once more (`filed`).
- **A terminal alone takes** the last yes to a change of SIA's own Kernel, and `sia resume` where the page cannot start SIA. The page shows the command.

### Following SIA's advice

To follow the advice on an issue is one of the moves above, never a move of its own. `following()` in `src/buttons.js` says which:

| What waits | SIA would say yes | SIA would say no |
|---|---|---|
| An item that takes a verdict | `answer` with the first option | `answer` with the second one and the reason |
| One that failed | `retry` | `drop` with the reason |
| A suggestion | `accept` | `dismiss` with the reason |

- **The reason of a no is SIA's own and says so**: `As SIA advised: …`. For a reason of the person's own, the page of the issue has
  "Say No With Your Own Reason…".
- **A click counts only for the advice that the button showed** (`data-text`), as well as for the question (`sawOf()`). A menu can stay open while SIA
  changes its mind. An advice that comes, turns round or goes under the pointer or the focus takes no click for half a second.
- **`together()` says what can be followed at once.** What has `alone` is not in it, nor is a question that wants words. A suggestion is not either, as
  it does not stand under "Waiting for You".
- **What has `alone` is answered on its page only.** Its row says why the person has to look at it and opens it, also the row of a suggestion.
  A key on the row and the row's menu do no more than that (`inRow()`).
- **The sheet keeps what it showed when it opened** (`toFollow()` in `src/over.js`). A thing that is gone, asks something else or has other advice by
  now drops out of it. A new one does not come in, because nobody has read it.

### The life of a move

```
clicked ──9 s──▶ sending ──▶ sent ──(SIA's records show it, or 60 s)──▶ gone
   └─Undo─▶ gone     ├─no answer came─▶ unsure ──(they show it, or the server says it)──▶ gone, or after 20 s failed
                     └─refused─▶ failed, until the person tries again or puts it away
```

`createStore()` in `src/store.js` holds the last state, and on top of it the moves that this does not show yet. A page draws
`after(state, moves)` of `src/work.js`, so a click shows at once and the records replace it.

- `act(name, args)` returns what to say, the issue as it is now, and `undo()`. It throws, in words for the person, what `can` does not
  have and what the server would refuse for its text. An issue takes one move at a time.
- "Follow SIA on 4" makes four moves with one click. Each is checked and sent by itself, and when SIA refuses one, the others go on. The notice has one
  Undo for all of them, until the last one is sent. It takes back those that still wait, and the notice counts the others by what became of
  them: SIA has it, it is on its way, or it did not reach SIA. Redo does again only what was taken back. When one of them can no longer be
  done at the click, it is left out and the notice counts it.
- Undo takes back the one move that its notice names, as long as that was not sent, and is `false` after that. Then the notice has no
  Undo any more. `pause` and `unpause` are sent at once, so they have none, and the banner of a pause has Start Again.
- Moves are sent one after the other. `flush()` is for a page that closes: it sends at once what still waits, in requests that outlive
  the page. They cannot be undone then.
- A move that failed changes nothing, and stays in `state.moves` with its words (`text`) and the reason (`why`). It is `move` on its
  issue as long as the question or the text that it was for still stands there. It is never sent again by itself. Try Again sends it, and
  opens the field instead when the person wrote something else there since.
- Each request has a name of its own (`move`), and the server keeps how the last 500 ended. A page that did not hear it, because it was
  opened again or the connection broke, sends the names of its moves with `/api/desk` (`moves`) and gets `became`: the answer of each,
  or `null` while SIA is at it.
- A command that does not end within a minute is no failure (504, `unsure`). When neither the server nor SIA's records show within 20
  seconds that SIA has a move, it counts as failed, and the page says that nobody knows.
- The state is read every five seconds while the page is seen or a move is on its way, else about once a minute, and right after each move. When that fails, the last good one stays, and
  `trouble` has `{ "what": "server", "since": … }`, with `"clicked": true` when a click opened the page. Before the first one `asOf` is
  null, and what is empty is not known.

## Connecting a project

SIA's half is one command that prints one object, whether it was done or not:

```
sia project onboard <folder or owner/name> [--name=N] [--check=C] [--same] --json [--dry-run]

{ "name": "my-app", "repo": "local/my-app",
  "connected": false,                   // an Order for the project can be worked on
  "steps": [{ "text": "…", "change": true, "undo": "…", "note": false }],     // what it changes, in SIA's words. []: something is missing
  "needs": "check",                     // check | name | same | public | commit: what SIA has to have first. "": nothing, or nobody can give it
  "says": "…",                          // SIA's sentence for that, or for why what it was given does not do, or for why it cannot be done. The server gives "" when it can
  "command": "git …",                   // the line that makes the commit, or with `needs: ""` the one that repairs what SIA
                                        // lacks for a repository, such as `gh auth login`. "": SIA gives none
  "holds": { "files": 34, "bytes": 123456, "more": 0,      // with "commit": what a first commit would hold,
             "out": [{ "path": ".env", "why": "secret" }] },   // and what stays out: secret | made | large | link. `more` are not named here
  "found": { "check": "npm ci && npm test", "where": "package.json" } }   // with "check", and of a project without tests: what seems to test it, and which
                                        // file says so. null: nothing
```

An older SIA has no `holds` and no `found`, or has `found` only with "check". `sia project first-commit <folder> --json` makes that commit, and prints `{ "made": true, "says": "…" }`. It
ends with 0, also when there is a commit already (`made` is false then), and with 2 and the reason when SIA refuses.

It ends with 0 when it is done, 1 when it failed and 2 when SIA refused. `onboard()` in `src/waiting.js` makes the arguments, and
`server/connect.py` reads the answer. An older SIA ends with 2 and prints no object. For that one the console itself says
`needs: "terminal"`, and the page shows the command to type.

Once a project is connected, SIA can try its tests once, on its own copy and without the plan:

```
sia project try <name> --json

{ "passed": true,                       // null: nobody knows
  "says": "…",                          // what they printed last, or why nobody knows
  "notes": ["…"] }                      // what SIA took from the person's folder first, or why it took nothing. An older SIA has none
```

It takes the newest commits by itself, so after a repair nothing is connected again. An older SIA does not know that command. The server sees it by
`sia project try --help`, and the page then says nothing about tests.

`sia project goal <name> <text>` gives a project its goal, in place of the one that it had. It ends with 0 and says when SIA goes by it, and with 2
and the reason when it takes none, such as one of more than 4000 characters.

`sia project saves <name> yes|no` says whether SIA saves a version of the person's folder each time before it uses it. It ends with 0 and SIA's sentence
for what is so now, and with 2 and the reason where the project is no folder. An older SIA does not know the command.

`sia project remove <name>` takes a project off. It deletes nothing. It ends with 0 and says what stays, and with 2 and the reason while an Order of the
project is approved or at work. An older SIA ends with 2 too, and says on its error output that it does not know the command.

| Request | Body | Answer |
|---|---|---|
| `/api/connect/folder` | | `{ path }`, or null after Cancel. It opens the computer's own window (`server/chooser.py`): `osascript` on macOS, `zenity` or `kdialog` on Linux. The window closes when the page that asked is gone |
| `/api/connect/open` | `{ name }` | nothing but 200, once the computer shows the person's folder of this project (["Opening the person's folder"](#opening-the-persons-folder)) |
| `/api/connect/repositories` | | `{ repositories: [{ name, private, changed, project }] }` (`changed` in ms, or null) from `gh repo list`, the last changed first, without the archived ones and the one that holds SIA's own issues. `project` is the one that SIA has it as, or null. Without a login `error` comes with the `command` for it |
| `/api/connect/look` | `{ target, from?, name?, check?, same? }` | `{ said, tries, saves }`, SIA's object. It runs with `--dry-run` and changes nothing. `tries`: SIA can try its tests. `saves`: it asks for a first version of the folder here, and will save the later ones by itself, as `sia project try --help` names that command |
| `/api/connect/commit` | the same with `holds` | `{ made, says }`, once SIA made the first commit of the folder |
| `/api/connect` | the same with `steps` | the same once the project is connected. With `tries` SIA tries them already |
| `/api/connect/try` | `{ name, goesOn? }` | `{ passed, says, notes }`, or `{ goesOn: true }` after 20 seconds. Only for a project of the home |
| `/api/connect/bring` | `{ name, act?, run? }` | `{ all, brought, says, tries? }`, what SIA says once it brought finished work into the person's folder. With `act` "leave-out" or "offer" it offers the change of that `run` no more, or again. `all`: SIA did it, and else `says` is why not. With `tries` nobody tested yet what is there now, and SIA tries the tests already |
| `/api/connect/goal` | `{ name, text }` | `{ result }`, what SIA says once the project has this goal |
| `/api/connect/saves` | `{ name, on }` | `{ result }`, what SIA says once it saves versions of the person's folder, or does not |
| `/api/connect/remove` | `{ name }` | `{ result }`, what SIA says once it took the project off |

- Each one that did not work has `error`, and `said` too when SIA said something. `unsure` is there when nobody knows whether the project
  is connected, or the folder was changed: SIA took too long, or gave no answer that can be read. The page says the same when its server does not answer.
- `target` is a folder, or `owner/name` for a repository on GitHub. A folder is a whole path, or one that begins with `~/`, for which the
  server puts in the person's own folder. The page makes `ann/shop` of `https://github.com/ann/shop.git`. SIA is given the address
  `https://github.com/ann/shop`, because it takes `ann/shop` for a folder where the server was started beside one of that name.
- **What the person says is a folder is never looked for on GitHub.** With `from: "folder"` only such a path will do, so `code/staged` in the field for
  a path is refused by the page, and by the server too. A path that is written for a project that SIA works on is sent with it as well.
- **"Connect" counts only for the steps that the page showed.** SIA is asked again right before. When it would do something else by now,
  nothing is connected (409), and the page gets the new steps. "Save First Version" counts in the same way for the `holds` that the page showed,
  but for `bytes`: a program that writes in the folder changes its size all the time.
- There is one window and one look at a time. A second click on a window that is open gets 409, and a second look waits for the first. The
  commands of [the moves](#moves) do not wait for either, and nothing waits for a try. The first commit, bringing work in and taking a project
  off wait like a look, and none of them ends with the server.
- **A try belongs to the server and not to the page that asked.** Right after connecting the server begins it by itself, so a page that is
  loaded again loses nothing. There is one for a project at a time, and whoever asks meanwhile gets the end of that one. No request waits
  longer than 20 seconds, because some browsers give up on one that says nothing. The page then asks again with `goesOn`, which never
  begins another try. SIA has its own limit for the tests; the server stops only one that has no end after an hour.
- After a window that did not open, `home.chooser` is false until the server starts again.
- SIA gets a minute to look and five to connect. When it takes longer, the answer is 504, and whether the project is connected is not known.

The page has one value for each project for where this stands, in `ui.connects`: under `""` for the next one, and under its name for one that SIA
works on. So what somebody wrote for one project never takes the place of what they wrote for another. `ui.which` is the one that the sheet
shows, and `ui.connect` its value. There is no flag beside it, and nothing of it is kept on disk:

```js
null | {
  of: "",                                           // the project's name once SIA works on it
  target: "/home/ann/my-app",                       // what the person chose or typed: a folder, or owner/name
  from: "",                                         // folder | github: the way that they took. "": the sheet asks for it
  typed: {},                                        // what they wrote for each way before "Back", so that it is there again
  gave: { name: "", check: "npm test", same: false },   // what they answered so far, and what they are typing now
  keeps: false,                                     // SIA keeps the command that it has: only its folder is another one
  at: "plan",                                       // choose | looks | asks | saves | refuses | plan | connects | tries | connected
  said: null | { … },                               // SIA's object for exactly this target and these answers
  tries: true,                                      // SIA can try its tests, so the plan names that too
  saves: false,                                     // it will save the later versions too, so "Save First Version" says that
  tried: null | { passed, says, notes },            // what came of the tests, once SIA tried them
  fresh: false }                                    // it was connected just now, and the sheet says so
```

`src/connect.js` has the steps from one value to the next and what each one looks like.

- Each step makes a new value, and a request remembers the one it was sent for. When another one stands there by the time the answer
  comes, the answer is dropped.
- `choose` asks first where the project is. An older SIA that keeps its own issues here takes only a folder, and says so itself when it
  gets a repository. The list of repositories is read once the person says that it is there, so for a folder nobody asks GitHub. The answer
  "In a Folder on This Computer…" opens the window at once. `home.chooser` decides between that window and a field for the path. "Back"
  leads to that question from each way, also when SIA refused what was chosen.
- While the sheet says why a step failed, its status line is empty, so a screen reader hears only the alert.
- `refuses` is `asks` once more: SIA said why what the person gave does not do (`no`), and the field has it still, until the sheet is closed.
  "Change the Command…" begins with the command that SIA has then. From the plan and from every
  refusal "Change the Command" and "Change the Name" lead back to `asks`.
- For `needs: "commit"` with `holds` the page says what goes in and what stays out, and "Save First Version" goes by `saves` to the next look. With
  "Look Again" there the person sees the list anew once they took something out. When it is another list by the click, for a file that came
  since, nothing is saved and the page shows that one. Without `holds` the page shows the line to type, and "Look Again".
- With `found` the field for the command has that one, and SIA's sentence on how to write one is left out. The command is not the person's own until
  they change it, so it does not outlive the sheet.
- **Without `found` the first question is whether there are tests at all.** It stands at `asks` with `needs: "tests"`, which is the page's own word. "It
  Has No Tests Yet" goes on at once. "It Has Tests" leads to the field, and only there stands SIA's sentence on what the command needs.
- **A command that SIA found is not lost by "It Has No Tests Yet".** "Give It a Command" in the plan has it in the field again. "Give It a Command…" on
  the page of a project without tests, and in its sheet, asks SIA first and has what SIA finds there by then. SIA's answer without `found` gives
  an empty field.
- **A project without tests has the command `true`** (`NO_TESTS`), which "It Has No Tests Yet" gives. Nothing is tried then, and the sheet ends at
  `connected`.
- When SIA asks whether it is the same project, "It Is Another Project" leads to the question for a name.
- Of a project that SIA works on, `name`, `commit` and `same` all mean that another folder was chosen, or can have been. So they lead back to
  `choose`: "This is not the folder of my-app, as far as SIA can see." with SIA's reason and "Choose Its Folder…". Nothing there makes a new project.
- `needs: "public"` has no button that says the word. The page shows the whole command with `--public`, and the person types it. The page
  goes on by itself once SIA takes issues for that repository, and "Look Again" is for one that was made private.
- **"Connect a Project…" begins anew** (`next`), and an old refusal does not come back. Two things stay when the sheet is closed: what the page waits
  for, and what the person wrote and SIA did not refuse. It stands on the page of all projects, in the menu of SIA, and on Today as long as there is no
  project.
- After "Connect" the page reads the home again and stands at `tries`: `tried` is null while SIA tries the tests. "Open my-app" and "Ask for
  Something…", which begins an issue for it, are there at once. Whoever left the sheet hears by a notice what became of it. With a SIA that
  cannot try them the project's own page opens instead.
- When the tests did not pass, "Try Again" tries once more and asks nothing. `notes` stand there too, because one of them can be why a
  repair did not arrive. "Change the Command…" goes by `asks`, `looks` and `plan`, and its button is "Change It". "Choose Its Folder…" is there only
  when the folder that SIA knows is gone, or it knows none. It asks SIA with the new folder, and since the project is connected already, nothing is left to ask: SIA does what it has to, and tries.
- Where the person's folder is gone (`folderGone`), the page of the project has a card for that with "Choose Its Folder…", and every other page the same in
  one line. It opens the sheet and the window for choosing at once. After each request here the folders are looked at again without their rest.
- The card on the page of the project has the same buttons, and leads to the same sheet.
- "Give It a Goal…" and "Change the Goal…" open a sheet of its own. It has the goal that SIA has now, or what the person wrote in its place
  (`ui.goals`, for each project by itself, with `had`, the goal that stood there when they began). Those words stay until SIA has them or the
  person chooses "Cancel", also while the sheet is closed. When SIA got another goal since then, the sheet shows that one too, so nobody
  replaces a goal that they did not see. Where only a goal is missing for SIA to start work by itself (`autopilotWithGoal`), it says so.
- "Take It Off SIA…" is a sheet of its own (`ui.takeOff`). What SIA says of it stands there until the person closes it.

### Versions of the person's folder

SIA works from the last saved version of a folder, which is a commit. Of a folder in which nobody but SIA made one it saves a new one each time before it
uses what is there, until the person ends that (`saves` of a project, which `server/home.py` reads from the config). The page of the project says so in one of two places (`saves()` in `src/views.js`):

| `saves` | Where | What it says |
|---|---|---|
| true | under "Connected to SIA" | that SIA saves a version each time, and "Stop Saving Versions" |
| false, and something in the folder is unsaved | in the row of that folder under "Worktrees" | that SIA does not see these changes, and "Let SIA Save Versions" |
| false, and nothing is, or nobody knows | | nothing |
| null | | nothing, because not known is not off |

- That folder is the one of the person's that has SIA's branch open. In one that is on another branch SIA saves nothing, so the page offers nothing there.
- After a click both the sentence and the button stay in the place where it was until the person goes to another page (`ui.saves`, `{ at, on, going, error }`), so
  the way back is where they look. There is no question before it, because the same button takes it back and no version is deleted.
- Why SIA did not do it stands there in its words. Whoever went on to another page gets a notice.
- With `saves` a repair of the project reaches SIA by itself, so what the page says of tests that did not pass asks for no commit.

## The page

`index.html` is empty. `src/main.js` listens, keeps what only this window knows (`ui`: what is open, the drafts, the focus), and draws
`shell(state, ui)` into it. `src/morph.js` changes only what is different, so the focus, a half-written answer and the scroll stay.
What has the focus can still move or go. `holdFocus()` then takes the focus to the same issue in its new place, or to what stood beside
one that is gone. After a decision in a list it goes on to the next row, and after "Show 5 More" to the first one that came.

| File | What is in it |
|---|---|
| `src/shell.js` | The addresses, the frame, the banners, the locked page |
| `src/today.js` | Today |
| `src/views.js` | Up Next, the projects, an issue |
| `src/trees.js` | [The worktrees](#worktrees) of a project |
| `src/lines.js` | All Lines, and the page of one |
| `src/meters.js` | [What the work uses](#what-the-work-uses), as Today shows it |
| `src/floor.js` | What the records tell of a Line: where its issues stand, the way of each, what came off, what each station let pass |
| `src/over.js` | What lies over a view: sheets, menus, cards |
| `src/connect.js` | The sheet that connects a project, and where that stands |
| `src/buttons.js` | Every move and command: its words, its key, where it is offered |
| `src/change.js` | What changes in an Order |
| `src/files.js` | [What a finished change holds](#what-a-finished-change-holds): its files and their lines |
| `src/parts.js` | Rows, buttons, times, texts that SIA wrote |
| `src/now.js` | [What goes on now](#what-goes-on-now), in words |
| `src/tell.js` | What a person hears of while they do not see the page |
| `src/work.js`, `src/store.js`, `src/moves.js` | What a view asks of the state, and [the life of a move](#the-life-of-a-move) |
| `src/kept.js`, `src/writer.js`, `src/read-only.js` | What the browser keeps, [the talk in which SIA writes an issue](#let-sia-write-it), a server that only shows |

The addresses are `#/`, `#/next`, `#/lines`, `#/line/<id>`, `#/projects`, `#/p/<project>` and `#/i/<key of the issue>`. An issue that was asked for on
the page has the key `ask:…` until SIA gave it a number; its address then leads to that one.

**The Lines.** Work is shown as issues that pass the stations of a Line. Who works at a station is not shown.

- `#/lines` has each Line that a project uses, each one with an issue on it or before it, and each one that an issue went over since this
  time yesterday. So the Kernel Line, which no project uses, is not gone the moment its work is done. Those that only SIA itself uses come
  last. An issue stands at the station of its last visit in `work`. With one Line, `#/lines` is the page of that Line.
- `#/line/<id>` has the record of the Line, and a row for each station with the last 1, 3, 8 or 24 hours. They reach back to where the
  oldest issue in work began, or went on after it stood still. A visit is drawn as a way back when it came after one with `out: "back"`.
- The colour of a station is its place: `place(k, n)` in `src/parts.js` gives one of seven steps from the first station to the last, and the
  lamps, the hours, the table of stations, the small track and the way of an issue all take it from there. The 13th of 20 has the fifth step.
- The record is of the last 20 issues that came off the Line with a change, or did not work. An issue that needed no change (`nothing`) is
  not in it, nor is one that the person took off. Each one is in the first of these groups that is true of it:

  | In words | What it counts |
  |---|---|
  | did not work | Its last Run failed, and none came after it |
  | needed another try | A station sent it back, or it had more than one Run: the one before did not work, or was stopped and given up |
  | needed your answer | It asked, and waited for the person |
  | went straight through | One try at each station, and no word from the person on the way |

  The yes at the end of a Line is no word on the way: only stations that SIA runs itself come after it. A Run that was stopped and went on
  where it was is no other try. "At the first try" of a station counts the same way.
- A time at a station is all that the station worked on an issue from when it came until it left. A question or a stop in the middle does
  not divide it, and the waits are not in it. An issue shows its own time by the same measure (`roundsAt()` in `src/desk-lines.js`).
- "Usually" is the middle one of the last 20 of these times, five at least. Older ones do not tell how long the work of today takes. What
  came back to a station is there for a repair mostly, so it is measured by what came back before, and all else by the first times.
- "Longer than usual" is said of an issue that is at its station for longer than nine in ten of the same 20 were, and for two minutes more
  than usual. "About 20 min left" counts what is left of the usual time here and at the stations after this one. Once an issue is here for
  longer than usual, nobody knows how long that goes on, and "At least 10 min left" counts only the stations after it. Where the usual times are not
  known, the page says when the work began, "Started 8 min ago". "For 8 min" read like how long it takes.
- "Did not pass lately" names what a station sent back or what did not work there, with the reason where one is recorded.
- The page of a Line names every issue in `floorOf(s, l).here`. The hours name those with a visit that goes on in them, and one of those
  that wait for the person at a station. All others follow below by name, under their station: with no visit yet, or behind the count
  "4 more wait for you", which leads there.
- A Line without `steps` has its issues and no station. An issue with `step: null` stands beside the stations, and the page says so.
- A number counts what is known. It is "30+" when there may be more, and "?" when none is seen and there may be some. What came off since
  yesterday is known when the records could be read, and the closed issues of each project of the Line for a day back (`closedSince`). What
  is up next is known when these projects and SIA's approvals could be read.
- What is empty is one of three things: not known (`work` is null, or `trouble` has `runs`), none yet (`workWhole`), and none lately.
- "Ask for a Change to This Line…" opens the sheet of "Ask for Something…" for SIA itself, and the title of the issue begins with the name
  of the Line and a colon, whoever wrote the rest of it. The sheet shows the name before the field for the title. Where the home has no place for SIA's own work, the page says so and has no button.

**Today.** One screen that shows the whole factory. Its order and its look are in `DESIGN.md`, under Layout.

- Before the first wish it is a question and one button (`firstWish()` in `src/today.js`), and `wishSays()` in `src/parts.js` says what becomes of a wish, from
  `merges`, `autopilot` and `closed` of the project. That is so only while it is known that there was never anything (`nothingYet()`): every issue of every
  project was read, the older closed ones too, each Run that SIA has on record is in `work` and there is none, and SIA decided nothing. As soon as one
  of these is not so, or not known, Today is the whole factory.
- Under each finished title stands `result.says`, the first line of "What changed" in the note that was written at the review. `beside()` in `src/today.js`
  leaves all of these lines out where the list would show fewer titles for them.
- The hour of a Line on Today comes from the same function as on its own page (`drawn()` in `src/lines.js`), with `reach` 1: always one hour.
  From 960 px of content the axis of each Line gives way to one axis for all of them and for the meters. That is only a matter of styles: the
  HTML is the same for every width.
- A Line without a visit in this hour is one row. An issue that stood still all the time does not count as one that moved.
- How much of the second column is open depends on `ui.high` and `ui.across`, the window in the person's text size. `room()` in `src/today.js`
  says how many of the things that wait say all and how many are a line, and `beside()` which parts below them are open. Both go by a rough
  height, which `tall()` takes from the texts of a row. When it is wrong, the page scrolls, and nothing is cut.
- The hour is as high as what is left of the window below the banners (`--above`), and stays in sight while the second column is scrolled.
- A meter shows the mean of each half minute of the clock, because a step of ten seconds shows mostly noise. The value of now is that of the
  last half minute too. The bar of a half minute that still goes on, or that leaves the hour, counts only the tokens that it has. As a mean of
  one step, a single long answer would be the highest bar for a moment, and the axis would jump with each draw.
- "Work goes on." stands beside the tokens only while an issue is in work. What was written just before that ended is "In the last half minute."
- The verdict on the tokens compares today with a usual day, which is the mean of the days before today, once there are three. The verdict on
  the memory is what the system says (`level`). Those on the processor are the page's own: from 95% "At its limit", from 60% "Works hard",
  and "mostly for other programs" where SIA's part is less than a third.
- The first sentence says "SIA runs well." only when work goes on, SIA takes new work and holds none of it back, all of the state could be read,
  the computer has enough memory and room on the disk, and nothing that did not work waits for the person. "SIA is about to start." is for the
  moment in which the first in line begins (`aboutToStart()` in `src/work.js`). Up Next and SIA's menu go by the same.
- `ui.at` is the moment that the person points at, in minutes ago. `pointAt()` in `src/main.js` draws only that part again. It is a slider for
  the keyboard: an arrow goes a minute, Page Up and Page Down go 15, Home goes to the beginning of the hour and End to now.
- Without `meters`, on a page that has only the records, Today is the hour and the lists.

**How far a goal is.** `goalOf()` in `src/work.js` counts it, and `#/p/sia` shows it, because only SIA's own goal has conditions. Under the
number stands first what waits for the person, because work stops there. Then comes the work with its worktrees, then the conditions, and then what is next.

- `conditions: []` is a goal without a list, and the page says nothing of it. `null` is a list that could not be read, and the page says that.
- `met: false` comes first, then `met: null`, which is what SIA cannot tell. What is met is in a fold, by `groups`.
- What can change a condition are the issues with its id in `serves`: the open ones, else the one that was done last. A dropped one does not
  count. With `byRun` the row also says that only real use shows it. "No open issue says it is for this" is said only when the issues of the project could be read (`whole`).
- An issue links back to its condition when that is in the list. The link opens the fold or the cut list that the condition is in.

**The words.** `agent`, `reviewer` and the names of programs stand in no text of the page. SIA's menu alone says once what SIA runs on.
What SIA wrote, such as a question or a note, is shown as it is.

A button, a key and a menu entry name what they do (`data-do`), and `DO` in `src/main.js` is the one list of it. A click counts only
when `isTrusted`, and a move only when `can` has it at that moment. The finder keeps what is chosen by what it is, not by its place.

**What did not work.** The card says first what went wrong, and what the tests printed below it. Then comes what the person may not think of: that
files in their folder had been changed by hand before SIA began (`byHand`), and which of their own words the last try had. A reason that came again
stands there once, with how often it came (`eachOnce()` in `src/views.js`), and a number in it makes no other reason of it: tests take a
little longer or shorter each time. SIA keeps what somebody added with a yes in the text of the issue, with a heading and a sentence for its stations.
The page shows those words as what the person added, or what SIA did (`notesIn()` in `src/forms.js`).

**Half a second.** The page changes by itself: SIA's advice comes, turns round or goes, and a new row pushes the others down. So a
click, a key and Return count only for what the button did half a second before, and do nothing when they come sooner. `watch()` in
`src/main.js` compares all buttons before and after each change that no click or key of the person made: what one does (its `data-*`)
and where it stands, and once more for all that changed while nobody saw the page. A click where a button that does the same stood until
then still counts. A key does something to an issue only when that was on the screen for as long, with what it asks and what SIA advises
(`asks()`). When the focus goes elsewhere by itself, a key says nothing to what it went to, for as long. What a click changes is the
person's own doing, and takes the next click at once, except after a decision on an issue (`decidedAt`). Another issue can stand there
then, so for half a second no key and no button of an issue counts, and what is pressed twice decides once. The second click of a double
click, or tap of a double tap, does nothing anywhere: the first one changed what is under it. What SIA says to a wish changes what "Start" sends
and moves no button, so for as long after it (`answeredAt`) neither the key nor a click sends the wish. While SIA writes, the key sends nothing.

**The person's words.** A text that somebody writes belongs to the question that they saw (`ui.drafts`, by `sawOf()`), not to a
number or a field. Advice that SIA adds to a question later does not make it another one. The text goes only when SIA has exactly
that text, or when the person puts it away. When its question is gone, a banner on every page has the words, with Copy. "Ask for
Something…" holds one wish. When something else has to stand there, the one with words in it is set aside, and the sheet offers
it. An empty one is for the project of the page that it is opened on, or for the only one there is. From then on only the person changes
that: words about a folder on this computer would else go to GitHub without a word. When its project is gone, "Choose a project" stands
there and the wish waits. A sheet has "Cancel" only until SIA has begun with what it is for. After that it can be closed, and a notice says what came of it.

**What comes while nobody sees the page.** "Tell Me When Something Waits" asks the browser for its permission, and nothing else does. It is in SIA's menu.
Most people never look there, so Today offers it once, beside "Nothing Waits for You" (`mayOffer()` in `src/today.js`): while something that the person
asked for is in line or in work, and until they said yes or no. Turning it off in the menu is a no too. When the browser asked and got no answer, nobody
said anything, and the offer stays. With the permission and `sia-tell` the page shows a notice of the browser when `whatIsNew()` in `src/tell.js` finds
something new after a read: what waits for the person now, and what they neither saw nor were told. Finished work that is not in their folder is told too,
as most people wait for just that: once, whether it fits there or not. What waited when the page was loaded is not told, and nothing is while the page is
seen. When the page could not read then what is finished, work from before that time is not new later either (`since`). `whatWaits()` tells one thing from
another, and neither a later advice of SIA nor another text of the issue makes another one of it. What could not be read may wait as before, so it is
neither over nor new later; all else is told meanwhile. An issue of which it is not known whether it waits, with `unsure`, is told once that is known. The
notice stands for all that came since they saw the page, and its `tag` names that, so two open tabs that have the same to tell show it once. The tab that
the person sees tells the others over a `BroadcastChannel` what stands there, and none of them tells it any more. The browser keeps the permission for each
address, so on a new one the menu says that it is off.

**What the browser keeps.** The key is in `localStorage` ([why](#the-key-and-the-address)). A start of the server can be a new address with a storage of
its own, so what should last is in four cookies, which every port of this computer gets. Nothing in them is secret: `sia-theme` (light or dark; none
follows the system), `sia-side` (the sidebar is hidden), `sia-tell` (`on`: the page tells of what waits; `off`: the person said no; none: they never said,
so it is offered), and `sia-visit` (when this visit began to count as new, and when the person last looked). A look after half an hour is a new visit. A
browser that was never here has the last day as new, and Today says "In the last day" then, or nothing where nothing is new. All homes on one computer
share them. The words that were not sent, the goals that were not saved, the wishes and the moves that are not over are in `sessionStorage`, for each home
by itself: they outlive a reload of the tab, and no other program gets them. The talk with SIA about a wish stays with it. A tab that goes leaves its
wishes in `localStorage` (`leave()` in `src/kept.js`), because SIA's app opens a new tab at each click. The next tab takes them out of there and offers
them, and a tab that is loaded again finds only its own. A browser that is ended by force leaves nothing, and a server at another port is another address.
The page of a wish has its issue's address once SIA made that, so a tab that is loaded again finds it.

## Let SIA Write It

"Let SIA Write It" in "Ask for Something…" makes a full issue of the person's words, with whatever program SIA works with. It can be changed
and is sent as every wish is, with the same Undo. Their own words can always be sent instead.

**Every word goes along.** What the person wrote for a wish is in what SIA gets and in the issue, and the sheet shows it before it goes.

- The talk begins with the wish as the person has it (`wishOf()`): their words, and their own title and "Done when" lines, each named.
- Below SIA's draft goes, under "In my own words", what that draft does not know of (`wroteSince()`): a wish that they changed, and what they told SIA
  since.
- Their own words go with everything that they told SIA (`ownWords()`). An answer stands below its question, which is a quote.
- Their wish is called by its first sentence (`draft()`). A long one is cut at the end of a word, with a sign that there is more, and the person can give
  it another name before it goes.
- An answer that is on its way to SIA counts, and so does one that is still in the field.

The page and SIA talk in one list, which the wish has in the page (`talk`, `src/writer.js`). SIA gets it whole each time, but of its own drafts only the last
one. An entry is

- `{"text": "…"}`: what the person said. First the wish, then an answer or what should be different.
- `{"question": "…"}`: what SIA asked.
- `{"title": "…", "body": "…"}`: SIA's draft, as the person has changed it since.

A talk belongs to its project. When the person chooses another one, what SIA wrote or still writes is set aside, and the sheet goes on with all that they
said, in their own words (`anew()`). With the setting `orderRepos` the places for issues are repositories and no projects of SIA, so it writes for none of them.

`POST /api/write` with `{"id", "project", "line", "talk"}` runs `sia order write [--project <name>] --json` (`server/writer.py`). `line` is the
name of the Line that a change is asked for, or null. A wish about SIA itself names no project. The command reads `{"line", "talk"}` on its
standard input, because every program on the computer can read a command line. It prints the next entry of the talk, or `{"why": "…"}` in
words for the person when it has none. It ends with 0 for an entry, 1 when no answer came, and 2 when it refused. An older SIA does not know the command and
says so on its error output. Then the page says that an update brings this. Any other reason is shown as it is.

**No answer is lost.** SIA needs from a quarter of a minute to some minutes, and in that time a tab can be loaded again. So the page makes an
`id` for each request and keeps it with the wish (`writes`), and the server keeps each answer in memory for an hour. `GET /api/write/<id>`
gives the answer, 202 while SIA still writes, and 404 for one that is not known. What SIA says goes to the wish that asked, also when another
one stands in the sheet by then, so two of them can be written at once. One that was sent meanwhile is over, and Undo brings its draft
too. A change to the draft that SIA did not know of is not written over: that draft is set aside, and the sheet offers it. The request is a click, so a
locked page does not send it later by itself. It does not hold up a newer page either, because that one asks by the `id`.

**The focus goes along.** It goes to the note that SIA writes, and from there to the draft or to the field for the answer. Whoever writes somewhere else in the
sheet by then stays there: their own title is still what is sent, and a draft that they write in stays, with SIA's new one beside it. One `role="status"`
area of the sheet says what SIA does. When the sheet is closed, a notice says that SIA has written it.

**A wish that is too big goes on step by step.** SIA writes its first step, and lists the others under "Later, not part of it" in the same text
(`kernel/wish_rules.md` in SIA). Only the text of an issue has them, and the page reads them there (`stepsAfter()` in `src/work.js`). Once that step is
done, "What Comes Next" on its page lists them, and "Ask for the Next Step…" opens "Ask for Something" with the first of them, the issue that it comes after
and the rest of the list. So each step leads to the next one, also when the person sends the words as they are. By the words "This is the next step after
shop#1," the page finds the new issue (`askedNext`) and names it in the place of the list. A draft of SIA's that lacks these words gets them, and the first
draft in a talk also gets the list when it has none (`placed()` in `src/writer.js`). After that one the person may have said that they do not want the rest.
"Not part of it" alone is no such list: it says what nobody asked for.

SIA keeps nothing of the talk, and files nothing. Its limits are 20 entries and 64 KB. A talk that would be longer than 20 entries or 60 KB is full. Then
"Let SIA Write It Again" begins a new one with all that the person said, and the one before is set aside. When the server ends, the command ends with it.

## A read-only page for others

```bash
python3 tools/serve.py <SIA home> --port 8080 --passcode-file <file> [--bind <address>] [--line …]
```

It serves the same page behind a passcode, and takes no write. `POST /api/desk` is refused there with 405, so the page makes its state itself, of
`live.json` (`src/read-only.js`). It says so, and nothing in it can be done: every `can` is empty. The issues are what a Run is at or has finished, without
the text that a person wrote, and what waits is not known. Why Check or Deliver sent work back stands there in words of our own, as SIA's can quote a path
or what a program printed. The passcode file has mode 600 and at least 12 characters. Five wrong tries from one address mean a minute's wait. It has no
HTTPS: with `--bind` to anything but 127.0.0.1 the passcode can be read on the way, so put it behind something that encrypts, and use that passcode nowhere
else.

A login gives the browser a cookie and the page a key, and the data needs both. The cookie alone would not do: the browser
sends it to every program that listens on that host. The cookie has the port in its name, so that two such pages on one host
keep a login each. A login lasts twelve hours, or until `serve.py` stops. After that the page is locked, with a link to
`/login`, which asks for the passcode.

Where SIA's agents run on the same computer, two things stay open. While `serve.py` is off, an agent on macOS can listen on
its port and show a login form of its own, so type the passcode only when you know that it runs. And an agent that gets
there through a proxy can keep the login locked with wrong tries.
