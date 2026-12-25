# SIA console

A page on your own computer that shows what your [SIA](https://github.com/William2333ZZ/sia) is doing: which agent works
on what, what it finished, and what waits for you. You can answer SIA's questions there, stop it, and file Orders.

It has no dependencies and nothing to install or set up.

## Open it

You need [Node.js](https://nodejs.org) 22 or newer and an up-to-date clone of SIA. In that clone, type:

```bash
bin/sia open
```

SIA gets the page from GitHub the first time, opens it in your browser and prints its link. The page shows `~/sia-home`,
the home that `bin/sia start` suggests, or the one you name: `bin/sia open <folder>`. Ctrl+C in the terminal closes the
page, and SIA goes on without it.

No home yet? `bin/sia demo` makes a sample one and needs no account. At its end it offers to open the page.

The link is the key to the page. Each start makes a new one, on a new address, and the old one opens nothing any more. Do
not give it to anybody: with it they can do on the page what you can. When a page has ended, close its tab.

### From a clone of your own

To try a change to the page, start it yourself. Clone it **beside** your clone of SIA, so that it finds SIA's own program.
This needs Python 3 too.

```bash
git clone https://github.com/William2333ZZ/sia-console.git
cd sia-console
npm start -- --home ~/sia-home
```

Then open the link that it prints.

| Option | When you need it |
|---|---|
| `--home <folder>` | Always, unless you exported `SIA_HOME` as SIA's own README does. |
| `--sia <folder>` | Your clone of SIA is not beside the console. |
| `--port <number>` | You want the same port at each start, for a tunnel perhaps. It costs some safety: see [docs/design.md](docs/design.md#the-key-and-the-address). |

## What you see

| Page | What is on it |
|---|---|
| Home | A chat with the leader. Beside it: what SIA is doing now, what needs you, and the latest delivery. Before your first Run, the steps to get there; after it, what SIA did and what to do next. |
| Factory | A timeline with one row for each Seat, which is room for one Run at a time. Select a bar to open its Run. |
| Runs | Every Run with its state. Open one to see where it is on its Line, each step, how long it took, and the result. |
| Needs you | SIA's questions and approvals with a box for your answer, Orders to approve, Stop, and a form for a new Order. |
| Results | What was delivered, what was decided, and the latest events. |
| Lines | The way an Order takes: who does each step, where work goes back when it does not pass, and how much of your plan is used. SIA changes its own Kernel another way, which is not drawn. |
| Projects | What SIA works on. A project's page lists its worktrees, the separate copies of it that exist now: what each is for, how far it is, which files changed, and its folder to copy. It also lists the git worktrees of your own folder, when your home knows that folder. |

The page reads your home again every few seconds. When it cannot, it says so and says how old the data is. It is light;
the button at the top right turns it dark, and your browser remembers that.

**The leader** is Claude Code on your own login. You say what you want, it writes the Order, and you decide whether to
file it. Each message you send uses some of your Claude plan. The other pages call no model.

## What it can and cannot do

It can:

- run `sia inbox`, `answer`, `accept`, `reject`, `stop`, `resume` and `abandon` for you;
- file an Order: in your home, or as a GitHub issue if your home keeps its Orders on GitHub.

It does these only when you click. Reading the inbox and open questions it does by itself.

It cannot:

- approve an Order. You do that in a terminal with `sia approve <number>`, and nothing runs before;
- change SIA's configuration, limits or logins;
- file to a project or repository that your home does not name;
- be opened from another computer, or without its link. It listens on 127.0.0.1 only, and refuses requests from other web
  sites and from programs that do not have the link, SIA's own agents among them.

The leader has three tools, and all of them only read. It cannot change files, run commands or file anything itself.

It works without some programs, and says on the page what is missing:

| Not on your computer | What you lose |
|---|---|
| `claude` | The chat. |
| `gh` | Filing Orders and reading open questions, and only for a home that uses GitHub. |

## Troubleshooting

| You see | Do this |
|---|---|
| `Not started: name your SIA home` | Add `-- --home <folder>`. The first `--` is needed, or npm keeps the option for itself. |
| `is not a SIA home` | Name the folder that has `kernel/config.json` in it. |
| `This home does not say where SIA's own program is` | Start again with `--sia <your clone of SIA>`. |
| `Port … is already in use` | Leave out `--port`, and the page gets a free one. |
| `This page is locked` | Open the link in the terminal where the page was started, or run the same command again: it shows a link that works. |
| `The inbox could not be read` | The text after it is SIA's own. Run `sia doctor` in a terminal. |
| `This SIA is too old` | Follow [Upgrade](https://github.com/William2333ZZ/sia/blob/master/docs/operator-guide.md#upgrade) in SIA's operator guide. Then click Refresh. |
| The page says that the data is old | Look in the terminal where the console runs. It says why the export failed; often `python3` is missing. |
| A Run that has all its answers does not go on | If your home does one Run at a time, type the `sia resume` command that the page shows. |
| The leader did not reply | Run `claude` in a terminal, and check that it is logged in and that your plan has usage left. Then send again. |

The console keeps its chat in `~/.sia-console/homes/`, one folder for each home. Delete that folder to start over; SIA is
not affected. Settings such as a proxy or the leader's model go in `~/.sia-console/config.json`, which you write yourself;
[docs/design.md](docs/design.md#settings-file) lists them.

## Change it

[AGENTS.md](AGENTS.md) has the rules and the tests. [docs/design.md](docs/design.md) has the settings, the data
format and the read-only web server.
