# SIA console

A page on your own computer to work with your [SIA](https://github.com/William2333ZZ/sia). You see what waits for you and
answer it, how far the work for each project is, and what SIA decided without you. You ask for something new there too.

It has no dependencies and nothing to install or set up.

## Open it

You need Python 3.10 or newer, as SIA does, and an up-to-date clone of SIA. In that clone, type:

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

```bash
git clone https://github.com/William2333ZZ/sia-console.git
cd sia-console
python3 server/main.py --home ~/sia-home
```

Then open the link that it prints.

| Option | When you need it |
|---|---|
| `--home <folder>` | Always, unless you exported `SIA_HOME` as SIA's own README does. |
| `--sia <folder>` | Your clone of SIA is not beside the console. |
| `--port <number>` | You want the same port at each start, for a tunnel perhaps. It costs some safety: see [docs/design.md](docs/design.md#the-key-and-the-address). |
| `--ports <first>-<last>` | No agent can listen on these ports, as SIA's sandbox sees to it for `sia open`. The page takes the same one of them at each start, so a tab that is still open works again. |
| `--until-unused <minutes>` | No terminal shows the console, so it has to end by itself: once no tab has had the page open for that long. A tab that the browser put to sleep does not count. |
| `--keep-key` | The page takes the place of another one of the same home whose tabs are still open. `sia open` does this after an update of SIA, and writes the key of that page to the standard input. |

## What you see

| View | What is on it |
|---|---|
| Today | The whole factory on one screen. What happened at the stations of each Line in the last hour, and below that the tokens, the processor and the memory that it took. Beside it stands what waits for you, with what SIA would answer and why, what SIA decided alone, and what is new since you were last here: of what is finished, also what it does now. |
| Up Next | What SIA does next, in order, and what it suggests. |
| Lines | Each Line with its stations: which issue is at which one, what comes next and what came off. |
| A Line | How its last issues did, the last hours at each station, how long each one usually takes, and what did not pass there. |
| A project | Its goal, its worktrees, and what is next and finished. The worktrees are the separate copies that SIA works in, with what happens in each, and your own, with their branches and what the project's main branch does not have yet. For SIA itself also how far the goal is, what is missing, and which issue is for it. |
| An issue | What it needs from you, what you asked for, what changed, and what happened so far. While SIA works on it also its worktree, with the files that are different by now. |

Click, and it is done: a line says what you did, and for nine seconds Undo takes it back. Then it goes to SIA. What SIA does not
take stays on the page with the reason and your words, until you try again or put it away. What you wrote and did not send stays too,
also when SIA asks something else by then, or when you load the page again.

**Follow SIA on 4…**, above what waits for you, lists what SIA would answer to each thing and why. Take out the tick where you see it
differently, and one more click answers the rest. Where SIA wants you to look yourself, it says so and leaves that one out. An older SIA
advises nothing, and then there is no such button.

**Connect a Project…**, on the empty page, under "All Projects" and in the SIA menu, takes a folder on your computer, or a repository on
GitHub. For a repository SIA needs `gh` with your login, and what it finishes goes there as a pull request. Its issues stay in your
home, unless you keep them on GitHub. An older SIA takes a repository only if it keeps its own Orders there. SIA starts from a commit. A
folder without one gets it by a click, after the page said what goes in and what stays out, such as a file that may hold a password. SIA
asks for what it has to know, such as the command that runs your tests, or that there are none yet. It lists what it will do, and
changes nothing before you click "Connect". After that it tries your tests once, which uses none of your plan, and says whether they
pass. When they do not, the page of the project keeps what SIA found, and says how a repair comes to SIA. Then click "Try Again". When
SIA saved the first version of a folder it saves a new one each time before it works on what is there, so you need no git. The page of
the project says so, and **Stop Saving Versions** ends it. Where SIA does not see what you changed in a folder, the page says that
beside it, with **Let SIA Save Versions**. **Give It a Goal…**, on the same page, takes what you want from the project in your own
words. SIA reads that before it works on an issue, and before it says what it thinks of one. **Take It Off SIA…** is the way back, and
deletes nothing. An older SIA cannot connect a project from here. The page then shows the command to type.

**Bring It In** puts finished work into your folder. SIA works on its own copy of a folder, so a finished change is only there at first.
Today, the page of the project and the page of the issue say so, and one click adds all that is finished, each change as a commit on
top of yours. Where you changed the same lines since, the page names the change and its files. **Ask for It Again…** has SIA make it
anew from your files as they are now, and **Leave It Out** has it offer the old one no more. A project on GitHub needs none of this.
**Open the Folder** shows you the folder on your computer once a change is in it, and at any time on the page of the project.

**Ask for Something…** takes what you want in your own words. Until you asked for something once, Today has only that question, and says
what becomes of a wish. **Ask for a Change to This Line…**, on the page of a Line, does the same for SIA itself. "Let SIA Write It" makes a
full issue of your words, often in less than a minute, or asks you something first. You can change the issue and say what should be
different before you send it. That uses some of the plan that SIA works with. Nothing else on the page calls a model.

**Tell Me When Something Waits**, in the SIA menu, is off until you click it. While SIA works on something that you asked for, Today offers
it too, until you said yes or no once. Your browser then asks whether the page may show notices. From then on you get one when something new
waits for you, or a change is ready for your folder, while you do not see the page and for as long as it is open in a tab. A click on the
notice opens the issue. In the title of the tab stands how many things wait, with or without this.

`⌘K` finds everything, `?` lists the keys, and the SIA menu at the top left has the look, a pause, and Stop SIA or Start SIA. The page
is light or dark as your system is, unless you choose one there.

The page reads your home again every few seconds, and about once a minute in a tab that you do not look at. When something cannot be read, it says what, and since when.

## What it can and cannot do

It can, for a click or a key of yours:

- answer SIA's questions, and accept or reject what it asks you to approve;
- start an issue, and try one again that did not work;
- put an issue first, keep it for later, drop it, or bring it back;
- resume a Run that stands still, pause SIA, stop it, and start it again in the background;
- connect a project that you name, try its tests, give it a goal, bring finished work into your folder of it, and take it off again;
- ask for something. It becomes an issue, in your home, or on GitHub if your home or that project keeps its Orders there. It starts at once, or
  waits until you say so.

What you say to an issue can be undone for nine seconds. Then it is sent, or at once when you close or reload the page before. Whoever
controls your browser can click for you, and that includes an AI program that you let use it.

A button is there only when your SIA can do it now. An older SIA cannot put first, keep, drop, bring back, pause, start or connect.

It cannot:

- let in a change to SIA's own Kernel. The page shows the command, and you type it in a terminal;
- say that everyone may read what SIA writes in a public repository. The page shows the command, and you type it;
- change SIA's limits or logins, or anything else in its configuration;
- file to a project or repository that your home does not name;
- be opened from another computer, or without its link. It listens on 127.0.0.1 only, and refuses requests from other web
  sites and from programs that do not have the link, SIA's own agents among them.

The part of SIA that writes issues with you has three tools, and all of them only read. It cannot change files, run commands or
file anything itself.

It works without some programs:

| Not on your computer | What you lose |
|---|---|
| `gh` | Projects on GitHub: the list of your repositories, and the issues that you keep there. |
| A window to choose a folder (`zenity` or `kdialog` on Linux) | Choosing the folder of a project. You can write its path. |
| A program that shows a folder (`xdg-open` on Linux) | **Open the Folder**. The page still says where the folder is. |

## Troubleshooting

| You see | Do this |
|---|---|
| `Not started: name your SIA home` | Add `--home <folder>`. |
| `is not a SIA home` | Name the folder that has `kernel/config.json` in it. |
| `This home does not say where SIA's own program is` | Start again with `--sia <your clone of SIA>`. |
| `Port … is already in use` | Leave out `--port`, and the page gets a free one. |
| `This Page Is Locked` | Open the link in the terminal where the page was started, or run the same command again: it shows a link that works. |
| `What waits for you could not be read` | The text after it is SIA's own. Run `sia doctor` in a terminal. |
| `This SIA is too old` | Follow [Upgrade](https://github.com/William2333ZZ/sia/blob/master/docs/operator-guide.md#upgrade) in SIA's operator guide. |
| `What SIA does is known as of …` | Look in the terminal where the console runs. When the export failed, it has the command that says why. |
| `SIA is not running` | Click `Start SIA`. It then works in the background until you stop it. |
| No notice comes when something waits | See in the SIA menu whether that is on; at a new address of the page it is off again. When it is on, look whether your computer lets the browser show notices. |
| `Let SIA Write It` brings a reason and no issue | The reason is SIA's own and says what helps, such as a login. Your words can be sent as they are meanwhile. |
| `This SIA is older than this page, and cannot write an issue yet` | Update SIA, as for `This SIA is too old`. |

What the page measures of SIA's work is kept in `~/.sia-console/homes/`, one folder for each home. Delete that folder to start over; SIA is
not affected. Settings such as a proxy or a port go in `~/.sia-console/config.json`, which you write yourself;
[docs/design.md](docs/design.md#settings-file) lists them.

## Change it

[AGENTS.md](AGENTS.md) has the rules and the tests, and [DESIGN.md](DESIGN.md) the look. [docs/design.md](docs/design.md) has the settings, the data
format and the read-only web server.
