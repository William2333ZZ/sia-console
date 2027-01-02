---
name: SIA
description: "A work app for one person who follows several projects. A quiet window: ink with violet in it for what is read and pressed, hairlines and fills made of that same ink, a colour for each station from blue at the start of a Line to magenta at its end, one amber lamp for what waits, and a serif name in violet that SIA puts under what it decided alone and what it advises."

colors:
  canvas: "#ffffff"
  canvas-dark: "#0e0b1c"
  ground: "#f4f2fe"
  ground-dark: "#080614"
  group: "#f4f2fe"
  group-dark: "#19162d"
  raised: "#ffffff"
  raised-dark: "#211d38"
  knob: "#ffffff"
  knob-dark: "#343052"
  glass: "#f7f5fee0"
  glass-dark: "#151228e0"
  ink: "#1b0c51"
  ink-dark: "#ebe9f9"
  ink-2: "#565473"
  ink-2-dark: "#b0adcc"
  hairline: "#3b2b9c24"
  hairline-dark: "#cfc6ff24"
  edge: "#3b2b9c96"
  edge-dark: "#cfc6ff80"
  fill: "#3b2b9c12"
  fill-dark: "#cfc6ff14"
  fill-2: "#3b2b9c1a"
  fill-2-dark: "#cfc6ff26"
  violet: "#573bee"
  violet-dark: "#af9dff"
  violet-soft: "#e5e3ff"
  violet-soft-dark: "#2a2252"
  way-1: "#0073ca"
  way-1-dark: "#83bbff"
  way-2: "#3050ff"
  way-2-dark: "#89a6fe"
  way-3: "#6333f3"
  way-3-dark: "#948dfe"
  way-4: "#800ddc"
  way-4-dark: "#a76bfe"
  way-5: "#a002c7"
  way-5-dark: "#c645f8"
  way-6: "#bb02aa"
  way-6-dark: "#d92fd3"
  way-7: "#d2008b"
  way-7-dark: "#e70ca9"
  wait: "#a25101"
  wait-dark: "#feb344"
  wait-edge: "#d07105"
  wait-edge-dark: "#feb344"
  lamp: "#ffb33b"
  lamp-dark: "#feb344"
  wait-soft: "#fff8e7"
  wait-soft-dark: "#2a1a1e"
  bad: "#960018"
  bad-dark: "#fe7680"
  ok: "#00593d"
  ok-dark: "#4fe9b4"
  veil: "#1b0c514d"
  veil-dark: "#00000090"

typography:
  view: { fontSize: 15px, lineHeight: 20px, fontWeight: 600 }
  view-phone: { fontSize: 34px, lineHeight: 41px, fontWeight: 600 }
  issue: { fontSize: 22px, lineHeight: 28px, fontWeight: 600 }
  issue-phone: { fontSize: 28px, lineHeight: 34px, fontWeight: 600 }
  goal: { fontSize: 22px, lineHeight: 28px, fontWeight: 400 }
  goal-phone: { fontSize: 22px, lineHeight: 28px, fontWeight: 400 }
  lead: { fontSize: 17px, lineHeight: 24px, fontWeight: 400 }
  lead-phone: { fontSize: 20px, lineHeight: 26px, fontWeight: 400 }
  ask: { fontSize: 15px, lineHeight: 20px, fontWeight: 500 }
  ask-phone: { fontSize: 17px, lineHeight: 22px, fontWeight: 500 }
  section: { fontSize: 13px, lineHeight: 18px, fontWeight: 600 }
  section-phone: { fontSize: 20px, lineHeight: 25px, fontWeight: 600 }
  body: { fontSize: 13px, lineHeight: 18px, fontWeight: 400 }
  body-phone: { fontSize: 17px, lineHeight: 22px, fontWeight: 400 }
  strong: { fontSize: 13px, lineHeight: 18px, fontWeight: 500 }
  strong-phone: { fontSize: 17px, lineHeight: 22px, fontWeight: 500 }
  small: { fontSize: 12px, lineHeight: 16px, fontWeight: 400 }
  small-phone: { fontSize: 15px, lineHeight: 20px, fontWeight: 400 }
  tiny: { fontSize: 11px, lineHeight: 14px, fontWeight: 500 }
  tiny-phone: { fontSize: 13px, lineHeight: 18px, fontWeight: 500 }
  code: { fontSize: 12px, lineHeight: 16px, fontWeight: 400, fontFamily: mono }
  code-phone: { fontSize: 14px, lineHeight: 20px, fontWeight: 400, fontFamily: mono }
  name: { fontSize: 25px, lineHeight: 28px, fontWeight: 700, fontFamily: serif }
  name-phone: { fontSize: 34px, lineHeight: 41px, fontWeight: 700, fontFamily: serif }
  signature: { fontSize: 17px, lineHeight: 20px, fontWeight: 700, fontFamily: serif }
  signature-phone: { fontSize: 21px, lineHeight: 24px, fontWeight: 700, fontFamily: serif }

rounded:
  xs: 4px
  sm: 7px
  md: 10px
  lg: 14px
  xl: 26px
  full: 999px

spacing:
  xxs: 2px
  xs: 4px
  snug: 6px
  sm: 8px
  md: 12px
  lg: 16px
  xl: 24px
  xxl: 32px
  end: 64px

size:
  control: 28px
  control-phone: 44px
  small-control: 24px
  small-control-phone: 34px
  toolbar: 52px
  sidebar: 224px
  aside: 280px
  state: 116px
  icon: 16px
  icon-phone: 20px

components:
  button: { backgroundColor: "{colors.fill}", textColor: "{colors.ink}", typography: "{typography.strong}", rounded: "{rounded.sm}", height: "{size.control}" }
  button-hover: { backgroundColor: "{colors.fill-2}" }
  button-solid: { backgroundColor: "{colors.ink}", textColor: "{colors.canvas}" }
  button-on-box: { backgroundColor: "{colors.knob}" }
  button-plain: { textColor: "{colors.ink}", borderColor: "{colors.hairline}" }
  row: { typography: "{typography.body}", rounded: "{rounded.sm}" }
  row-focused: { backgroundColor: "{colors.fill}", borderColor: "{colors.ink}" }
  waiting: { backgroundColor: "{colors.wait-soft}", borderColor: "{colors.wait-edge}", rounded: "{rounded.md}" }
  choice: { backgroundColor: "{colors.violet-soft}", rounded: "{rounded.md}" }
  box: { backgroundColor: "{colors.group}", rounded: "{rounded.md}" }
  badge: { backgroundColor: "{colors.lamp}", borderColor: "{colors.wait-edge}", textColor: "{colors.ink}", typography: "{typography.tiny}", rounded: "{rounded.full}" }
  badge-dark: { textColor: "{colors.canvas}" }
  sidebar: { backgroundColor: "{colors.ground}", rounded: "{rounded.lg}", width: "{size.sidebar}" }
  toolbar: { backgroundColor: "{colors.glass}", height: "{size.toolbar}" }
  menu: { backgroundColor: "{colors.raised}", rounded: "{rounded.md}" }
  menu-item-hover: { backgroundColor: "{colors.ink}", textColor: "{colors.canvas}" }
  sheet: { backgroundColor: "{colors.raised}", rounded: "{rounded.lg}" }
  sheet-phone: { rounded: "{rounded.xl}" }
  signature: { textColor: "{colors.violet}", typography: "{typography.signature}" }
  focus: { borderColor: "{colors.ink}" }
  tick: { textColor: "{colors.ok}" }
  pick: { typography: "{typography.body}", rounded: "{rounded.sm}", height: "{size.control}" }
  pick-mark: { borderColor: "{colors.edge}", rounded: "{rounded.xs}", size: "{size.icon}" }
  pick-mark-on: { backgroundColor: "{colors.ink}", textColor: "{colors.canvas}" }
  track: { backgroundColor: "{colors.fill-2}", height: "{spacing.xs}" }
  lamp: { backgroundColor: "{colors.canvas}", borderColor: "{colors.edge}", rounded: "{rounded.full}", size: "{size.icon}" }
  lamp-busy: { backgroundColor: "{colors.way-1}" }
  lamp-lit: { backgroundColor: "{colors.lamp}", borderColor: "{colors.wait-edge}" }
  piece: { textColor: "{colors.ink}", typography: "{typography.strong}", rounded: "{rounded.sm}" }
  piece-lit: { backgroundColor: "{colors.wait-soft}", borderColor: "{colors.wait-edge}" }
  piece-still: { backgroundColor: "{colors.fill-2}", borderColor: "{colors.edge}" }
  piece-failed: { backgroundColor: "{colors.wait-soft}", borderColor: "{colors.bad}" }
  hours-row: { height: "{size.control}" }
  hours-piece: { borderColor: "{colors.way-1}", textColor: "{colors.ink}", typography: "{typography.small}", rounded: "{rounded.xs}" }
  hours-piece-now: { backgroundColor: "{colors.way-1}", textColor: "{colors.canvas}" }
  hours-piece-waits: { backgroundColor: "{colors.wait-soft}", borderColor: "{colors.wait-edge}" }
  quote: { backgroundColor: "{colors.group}", rounded: "{rounded.md}" }
  command: { backgroundColor: "{colors.fill}", textColor: "{colors.ink}", typography: "{typography.code}", rounded: "{rounded.sm}" }
  banner: { backgroundColor: "{colors.group}", rounded: "{rounded.md}" }
---

## Overview

SIA is opened for three minutes, many times a day. The person decides what waits, sees what happened, and leaves. So the window is quiet and dense, and nothing in it advertises. A ground of its own lies only under what the person can act on as a group: what waits, the line of what comes next, the choices of a question, and a word from SIA about the whole window. Everything else is text on the canvas, parted by hairlines.

SIA is a factory. An issue passes the stations of a Line, one after the other, and comes out as a finished change. A station says what it does and what is on it. It has no face and no temper. SIA itself does the rest: it proposes, starts, puts changes in and asks.

Two things make this window known. A station that stands still for the person has a lit lamp. And under what SIA decided alone, and under what it advises, stands its name, in its serif, as under a letter.

## Colors

Each colour says one thing, and a symbol, a word or a shape beside it says the same.

`ink` is for what the person reads and presses. It has violet in it, and hairlines, fills and secondary text are the same ink, thinner. It fills the one likely action of a view and the chosen line of a menu, it is the line of now in the hours and SIA’s own part in a meter, and it goes around what has the focus, 2 px wide. A word that can be clicked inside other text has a thin line under it. In a list the whole row can be clicked, and nothing marks it.

`violet` is SIA itself: its name, the line under what it would put into a text, and `violet-soft` as the ground there and under the answer that sets it to work. Where SIA advises an answer, that ground is under this one alone.

`way-1` to `way-7` say which station it is. The hue goes from blue over indigo and violet to magenta, step by step from the first station to the last. A station gets its step from its place and never from its name: the first has 1, the last has 7, and those between share out the rest. Up to seven stations each have a colour of their own. On a longer Line neighbours share a step, and the name tells them apart: the 13th of twenty has step 5. The steps stop before red and never come near amber or green, so no station can look like something that waits, failed or is finished. A station has its colour wherever it is shown: the lamp and the card on the floor, the hours, the bars under "Usually", the small track, and the way of an issue. The full colour, with `canvas` as text, is for what runs now. Its pale one, mixed in `tokens.css` as `--pale`, lies under what is past in the hours, with a thin edge in the full colour, and under a card on the floor, whose lamp has the full one. Where the station is not known it is grey.

Three colours carry a state. `wait` is the words that say what needs the person, in a title, a row, a sentence or a button. `lamp` fills its signs and its numbers, which carry a dark sign on it, `wait-edge` goes around them, and `wait-soft` is the ground under it. Ground and edge are the same wherever something waits: on Today, on the page of a project, on the floor and in the hours. `bad` is for what did not work, and `ok` for what passed or is finished. What stands still has an edge, and what is in work has none and is filled. When all of SIA stands still, no station has its colour.

The page is light or dark as the system is, until the person chooses one of the two in the SIA menu.

`glass` lies only under what floats over moving content: the toolbar, the tab bar, the phone's bar of answers, the notice. With less transparency asked for it turns solid. Where more contrast is asked for, `ink-2` becomes `ink` and `hairline` becomes `edge`.

## Typography

The system's sans does everything that is operated or read. Size and the strength of the ink make the order, and weights stay at 400 and 500. Weight 600 is for the title of a view, an issue or a section.

The serif is a voice of its own and says one word. It never sets a heading, a number or a sentence.

Between 600 and 1000 px every desk size grows by 15 percent. Below 600 px the names with `-phone` hold. All sizes follow the text size that the person set. Only the bars of the phone stop growing: the tab bar at 14 px, the toolbar at 18 px, the bar of answers at 22 px. They would cover the work.

## Layout

A wide window has a sidebar, a toolbar with the title and the actions, and one column of work. From 960 px of content a second column holds what is good to know.

Today is one screen. It is looked at from time to time and not read from top to bottom, so it takes the whole width of the window, and at 1920 by 810 px nothing of it scrolls. One sentence stands first. It says whether SIA runs well, then what is in work, what waits for the person, and what else has a card there. Below it all Lines and the meters stand on one axis of the last hour, so that the eye goes down one moment: Check works, and the processor climbs. To the right of the line of now stands what is so now, in the same rows. The second column has what waits for the person, and below that what is good to know. When many things wait and nothing is in work, it gets more of the width.

Space on Today follows weight. A Line on which nothing moved in this hour is one row. With many rows each gets as low as 20 px, then the meters lose height, and only then the page scrolls. Of what waits, the first ones say all and take their answer in their row, and the others are a line each that opens the issue. There are as many lines as have room, but at least three below the first one, and a button shows the rest. A row that takes no answer shows the first three lines of SIA’s reason. A part that has no room is folded to its title and its number, and these titles stay in sight. What is finished has under its title, in one line that is cut at its end, what is so now, because the title says only what was asked for. That line stands there when the whole list has room with it: no title gives way to it. With room for one column only, what waits comes first, then each Line with an hour of its own and each meter below its words, and what is good to know comes last.

A Line runs from left to right where 960 px of content are there, and from top to bottom where they are not. The order of the stations and what stands at each stays the same.

Rows line up: the state in words, the title, what matters now, the action. Actions stand at the end. Long choices stand under the text.

## Elevation

Depth comes from steps of the surface: `ground` under the canvas, `group` on it, `knob` for a control on a group, `raised` for what floats. In the dark each step up is lighter. On a phone the page itself is `ground`, and groups lie on it in the colour of the canvas. Only what floats has a shadow: menus, sheets, the notice, the tab bar.

## Shapes

`sm` for buttons and rows, `md` for groups and menus, `lg` for sheets and the sidebar, `full` for buttons in a toolbar and on a phone.

## Components

- **Button.** A quiet fill. One per view is `button-solid`, in ink, and none where SIA knows too little to push towards a yes. On Today it is Follow SIA where two or more can be followed together, and else Go Through. While a card asks for words, its own button is the filled one and the one behind it is quiet. `button-plain` has a thin edge and no fill, and is for the least likely action. A key is never written on a button. It stands in the tooltip and in the menu.
- **Row.** The whole row opens the issue. Its buttons act at once and can be undone. An answer stands in a row only when the row shows all that it depends on, or the answer that SIA advises. Else the row shows the first sentence and opens the issue, and so do the keys.
- **Advice.** What SIA would answer to something that waits, and why: "SIA would say yes." and its reason, one or two sentences in SIA's own words. A row first asks, with the title of the issue, and SIA's answer stands under the question, whole. What the row says else is one small line at its end. Where there is more to know than the row shows, that line says "more to read". The row then has one button for an answer, the one that follows SIA, and "Look at It". On the page of the issue the advice stands right above the choices with the signature under it, and the choice that follows it says so. Where SIA wants a look of the person's own, the row says why and only opens.
- **Follow SIA.** The sheet for several at once, first those with a yes, then those with a no. A row is the reason and under it the question, with a tick that can be taken out. All of the row is the control. The button at the end says how many it sends. What changed since the sheet opened goes from it, and nothing new comes in.
- **Signature.** In a list: what was decided, the reason, the name, the way back. In a row: the name alone, which opens the reason. Taken back, a line goes through the name. Under advice: the name, and when SIA said it.
- **Verdict.** A symbol, a few words, one sentence behind them. The proof of a finished change is a column of these: first what is left open and what is not known, then what speaks for it.
- **Closed project.** A verdict on a ground of its own, with a lock: SIA takes no issues for this project, since when, why, and what the person does about it. The command stands there to be copied, never to be clicked, because it is their word that everyone may read there. Under it stands the other way out. It has the look of what waits for the person, and where SIA only has to try again the quiet one, with nothing to do in it. It is the same card on the page of the project, on an issue that SIA would not start, and, when the person has to end it, at the top of Today. The lists say it in a few words. Where a row had Do It, it has "Why Not Now", which opens the issue with the card. A project that was taken off SIA has the quiet card too, with "Connect a Project…" in it.
- **Tests of a project.** The same card for a project whose tests SIA has not seen pass, so that it merges nothing for it: that they did not pass and when, what they printed, how a repair comes to SIA, and "Try Again" beside "Change the Command…". Where they did not pass it has the look of what waits for the person, with the symbol in `bad`. Where nobody has tried them its button is "Try Them", and while SIA tries them it has the quiet look and no button. Once they passed it says so without a frame, and when. It stands at the top of the page of the project. Today has it in short, with a link to the rest, and only when they did not pass. A project without tests has it in the quiet look: that it has none yet, that only Review looks at each change, "Ask SIA for Tests…", and beside it "Give It a Command…" for who has some. Once SIA was asked, a sentence with a link says where that is, in place of the first button.
- **Work to bring in.** The same card for what is finished and only in SIA's own copy of a project, with an arrow into a tray: how many changes, which, and one filled button that brings all of it into the person's folder. It has the quiet look, because nothing stands still for it. It stands on Today, at the top of the page of the project, and on that of each of these issues, where it says what else comes along and has "Leave It Out" too. A refusal stands above the button in SIA's words. What does not fit the folder any more has a second card of this kind, with the symbol of what did not work, its files, and for each "Ask for It Again…", or the issue that asks for it by now, and "Leave It Out". After a click the card says in SIA's words what is so now, with the symbol in `ok`, until the person goes on: that it is in the folder, with "Open the Folder" in the quiet look and, the first time, one sentence on who sees it, or that it is left out, with "Undo". What was left out has "Bring It In…" beside the proof on its own page. Until the change is in the folder its issue is "Ready" and not "Done", and a list of finished issues says "Not brought in".
- **Open the Folder.** A quiet button that shows the person's folder in the computer's file manager. It stands only where the page says something of that folder: in the card above, beside the proof of a change that is in it, and first under "Connected to SIA". The page says nothing when the folder opens. When it does not, that stands above the button with the folder's path.
- **Folder of a project.** The same card where the person's folder of a project is gone, or SIA cannot read it or knows none, with the look of what waits for the person and "Choose Its Folder…". Where the folder is gone it has "Take It Off SIA…" too. It stands on the page of the project, and while finished work waits for that folder also on Today and on the page of each such issue. On every other page the banner says that a folder is gone, with the same button.
- **Printed.** What a program printed, in fixed-width type on a ground of its own. It wraps, and is never cut.
- **Notice.** What was just done, the name of the issue as a link, and Undo until it is sent. For several at once it says how many, and one Undo takes back all that were not sent yet and says what became of the others. It floats at the bottom. On a phone it would cover the proof of the next issue, so there it stands above it in the page until the person goes on. A phone gets no hints about keys.
- **Notice of the browser.** The one thing that reaches a person who does not see the page: something new waits for them. What SIA asks is its title, and below stand the issue, what it is, and its project. For several it says how many, and their titles. There is one at a time, for all that came since they were here, and it goes when they are back or nothing of it waits any more. It has no buttons: a click opens the issue, or Today. The person turns it on in the SIA menu, which has a check mark then, or where Today offers it once. Nothing else ever uses it.
- **State.** A symbol and a word, never a colour alone.
- **Command.** What SIA takes only from a terminal: all of the command in fixed-width type on a ground of its own, with Copy beside it. It wraps and is never cut. Several commands stand in one block, each on a line of its own. The button that opens it ends with "…".
- **Banner.** A word about the whole window, above the view: what could not be read and since when, that SIA is not running, a pause, and what of the person's own did not reach SIA, with Try Again and Put Away. Words to a question that is gone stand there in a field, with Copy. When more than three things could not be read, two are shown and the rest is asked for.
- **Refusal.** Why a click did nothing stands under the field where the words still are, with the symbol in `bad`. Without a field it stands in a card at the button. Where nobody asks for the words any more, the banner still has them.
- **Line on the floor.** One track with a lamp for each station. The track itself has no colour: only a lamp has one, where something is. What is up next stands at its start, and what came off it since yesterday at its end, each with a number and one title. The number at the end is `ok` once something came off. The name of the Line opens its page. A Line with nothing on it is one row, which says when the last issue came off it. A long name takes more rows above the track, and all names of a Line end on the same row, so that the track stays straight.
- **Lamp.** Hollow where nothing is, in the colour of the station where something is in work, `lamp` with a ring around it where something stands still for the person. The words beside it say the same.
- **Piece.** An issue at its station: its title, what happens to it there, its project, and for how long. The project is named only where more than one uses the Line, before the time. When the issue is there once more, the reason stands first: the station that sent it back, or where it failed or was stopped. A time is strong only when it is much longer than usual. What is in work stands first. More than four at one station are folded.
- **Mark of work.** Where an issue is in work, one small mark blinks: a cursor in `ink` at the end of its piece, in the hours and on the page with all Lines, and at its station in the small track of a row. On the way of an issue it is a light in the sign of the present station. The navigation has one too, right after the word Lines, as long as at least one issue has its own. In a narrow window what waits for the person can fill the first screen and push all other marks below its edge, and the navigation does not scroll away. It is a cursor and no number, because the orange number beside Today says that something waits. A screen reader finds there how many are in work. It comes and goes over what stands there without it, so at its dimmest all says the same as before. One beat takes two seconds: there for one, gone for half of one, with a short fade between. All marks beat as one. They stop, and are gone, while time stands still on the page: SIA does not run, its plan is used up, its login does not work, or the page has had no news of the work for a while. They begin again by themselves. Nothing else blinks: not what waits for the person, not what stands still by itself, not what is finished, and never a word. With less motion asked for, each mark stands there in full.
- **Verdict.** The first words of Today, and of each meter, in strong ink: "SIA runs well.", "Works hard.", "Fairly full." One sentence after it says what that means. It has a sign, and a colour, only where the person should do something about it. A computer that works hard is as it should be, and so is a memory that is fairly full, because the system makes room there by itself. Where the processor is busy and SIA has little part in it, the verdict itself says so: "At its limit, mostly for other programs."
- **Meter.** What the work uses, in ink and in no colour of a station or of a state: a name, the last hour as a picture, the value of now as the largest number on the page, a verdict and a sentence. Tokens are written in portions, so each half minute is a bar, 2 px from the next. How much of the processor and the memory is in use goes up and down, so that is a line over a pale ground, and SIA’s own part of it is darker. The axis ends where it means something: at 100%, at all of the memory, and for the tokens at a round number that is never under 200, so that a quiet hour does not look like a busy one. Memory says the least and is the lowest of the three. The disk has no past and is a short bar. It counts tokens and never money. Where nobody measured, the picture is empty and says since when it is measured. A meter that this system does not have is not there.
- **What a piece uses.** Beside the title and the time of a piece in work stands what its station uses now: "84 tokens a second", or "66% of the processor" where that is much. Where neither is known, or says anything, nothing stands.
- **A moment of the hour.** Pointing at a meter draws one line down through the whole hour, with the stations that worked then and every value of then beside it. The arrow keys lead along it too, from the row of the times. Nothing that matters needs it.
- **Record.** One sentence on how the last issues came off a Line: how many went straight through, needed another try, needed an answer, or did not work. Only the first of these is strong. A group with none is left out. On Today it is a row of small marks beside the name of the Line, one for each issue and the oldest first: full for one that went straight through, open for one that needed another try or an answer, low and in `bad` for one that did not work. The number stands beside them, and the whole sentence in their tooltip.
- **Hours.** The last hour of a Line, or as many as its oldest work needs. A row for each station, a piece as long as the issue was there, and a thin line down to where it went next. The names stand before the rows, in a column as wide as the longest one. When a name has more than 24 letters, and on a phone, each name has a row of its own above its pieces. Nothing lies over a name. On Today all Lines share one axis. The right edge is now, and beside it stands what is on the Line, in the same rows. A piece has the colour of its station: full while it is in work, pale with a thin edge once it is past. While it stands still for the person it has the ground and the edge of what waits. What went back carries an arrow, and what failed ends with a line in `bad`. Pointing at one shows its whole way. On a phone the pieces carry no words, and what is on the Line follows below as a list. An issue that the hours do not name stands below them as a piece, under its station: "Also at Review", but not on Today, where all that waits has its own list. Where many wait at one station, one is named beside it and the count leads to the others.
- **How far.** For a goal that has conditions: how many of them are met, as one large line under the goal's words, and a sentence on the rest. No bar and no percentage: the conditions differ in weight, so a length would claim a distance that nobody knows. A goal without conditions says nothing here, and a list that cannot be read is "Not Known How Far It Is".
- **Condition.** What is to be so, two lines of what is in the way (three on a phone), and beside them what can change it: the issue, where that stands and its title as a link, that no issue is for it, or that only real use shows it. The heading above says how these conditions stand, so a row has no sign for that. First what is not met, then what SIA cannot tell. A row opens where it stands, with all that the last check showed and how to check it. What is met is folded, by the parts of the goal.
- **Worktrees.** The first part of the page of a project, right below what waits for the person. The heading names the project's own branch and says how many are SIA's and how many the person's. What SIA works in comes first: an issue in work has the row that it has everywhere, and under its title stands where its worktree began, how many files are different in it, and its folder. So it has no list of its own there. Then comes the connected folder, and then all others that hold something, SIA's first. An issue that waits for the person "stands still" here, because the list above says what it asks. The person's have the same three columns: the branch in `code` with its folder, what is not committed and what the project's own branch lacks with the last commit below it, and the time of that commit. What has neither is folded under "Already in main" with its number. A branch or a folder never takes more than one line, and a folder is cut at its beginning, because its end tells it apart. There is no picture of branches: every one would leave the same line at the same place. "All Projects" says the same of each project in one line under its goal. The page of an issue has where its worktree began, the first four files by name, a button that says how many more there are, and its folder. The sidebar has the projects alone: worktrees there would come and go with each issue, and move the projects below them. Whoever lets SIA save the versions of a folder has no git of their own. They see "In Work", and a closed "Folders" beside it, where no word of git stands.
- **Way.** The stations of an issue from top to bottom, with the time at each visit, whether it went back and when it passed: "Passed at the second try." The station that it is at says what goes on there now, and how far its plan is.
- **What goes on now.** One line, on Today in the tooltip of the piece, or below it where the room is for one column, and on the issue's page at the station itself: "Running: Run the tests · 4 min". Of several at once it names the one that began first, and says how many more there are. The time is there from one minute on. The end of the line is never cut, the words before it may be. The verb says what goes on and stands first, without a subject, and in the past once it is over: "Changed src/app.js". On the issue's page the plan and the last five steps follow, the newest first. Each step is one row, and the rows have their room from the start, so nothing moves when one comes. No word blinks, and a screen reader is not told of each step. Where nothing is known, nothing stands.
- **Stations.** A row for each: what it does, its usual time with a bar, how many passed at the first try, and what did not pass lately. A column that has nothing to say is not there.
- **Connect a Project.** One sheet with one thing on it at a time: which project, that SIA looks, a question, what SIA will do. Whether the project is in a folder or on GitHub is the first question. Its two answers stand under each other, each goes on at once, and the ground is under the folder, which most people have. From the second step on the project stands at the top, by its name and its place. SIA's own sentence stands above the one field, with the symbol in `bad` when it says why what was written there does not do. Return picks the only repository that is left in the list, and else does what the filled button does. Before a folder gets its first version the sheet says what goes in, how much that is, what stays out and why, and what SIA writes in the folder, now and each time before it uses it. What stays out is grouped by the reason, with the names first. "Save First Version" and "Connect" are the only buttons that change something, and each stands under what it changes. A command that SIA found stands in the field, with the file that SIA goes by below, and nothing above says how to write one. "It Has No Tests Yet" is a quiet button under that. Where SIA found no command, the sheet first asks whether there are tests and says what they are for. Its two answers have the same rank, and only "It Has Tests" leads to the field. A quiet button under that list leads back to each field that was filled in. A command in a note of SIA's stands in a line of its own with "Copy". The last line of the list is that SIA then runs the test command once. What is so already is folded under it. What cannot be done says why at the same place, with "Try Again" and "Choose Another…", and with the line that repairs it where SIA has one, such as a login to GitHub. After "Connect" the sheet says that the project is connected and that SIA tries its tests, and "Ask for Something…" is the filled button, with "Open my-app" beside it. Tests that did not pass say why, what they printed and how a repair comes to SIA, and "Try Again" is the filled button, with "Change the Command…" beside it. Tests that passed show quietly what they printed, because a command that finds no tests can pass too. For a repository that everyone can read the command stands in a card like that of a closed project. The card has no lock, because here a lock means private. A repository that SIA works on already stays in the list, says so, and leads to its page. A step always begins at its top, also in large text.
- **Goal of a project.** What the person wants from it, in the type `goal` and in the lines in which they wrote it. Where there is none, "What is the goal of my-app?" stands in its place. A small button stands beside it, "Give It a Goal…" or "Change the Goal…". Its sheet has one field, and under it stands what SIA does with a goal, and whether SIA starts work by itself once there is one. Where the page cannot do it, the command for it stands there.
- **Versions of a folder.** One sentence on whether SIA saves what is in the person's folder before it works on it, and one quiet button that turns it on or off. It has no switch and no page of its own, because it is about this one folder and the button says what happens. While it is on it stands under what SIA is connected to. While it is off it stands only beside changes that SIA does not see. After a click the sentence says at the same place what is so now, and the button there is the way back. It says "version", never "commit".
- **Take It Off SIA….** The last thing on the page of a project, under what SIA works on and with which command it tests that. Its sheet says that nothing is deleted, and what stays. What SIA answers stands there too: its reason when it refuses, and else what it left.
- **Next step.** Where nothing is yet, one filled button says what to do next: "Connect a Project…" in a home without one, "Ask for Something…" in a project without an issue. What can wait, such as the goal, has a small button.
- **First wish.** Today in a home that has a project and never had an issue: the question "What should SIA do for my-app?" in the type `issue`, the filled "Ask for Something…" under it, and one or two sentences in `lead` and `ink-2` on what becomes of a wish. It stands at the left edge like every other view, and nothing of the factory stands beside it, because an empty chart says nothing. A banner and a card about what stands in the way come before the question, and then its button is a quiet one.
- **Offer to be told.** One sentence and two quiet buttons under "Nothing Waits for You", while something that the person asked for is not over. It has no ground, no symbol and no colour, because nothing depends on it. A yes or a no takes it away for good, and the SIA menu has the same under the same words.
- **Ask for a Change to This Line….** A quiet button above the stations, below them on a phone. Its sheet says that the wish is for SIA itself and which Line makes the change. It becomes an issue like any other, and its title names the Line.
- **Change.** What a yes changes in a text: all of the text, line by line and as it was written, its marks too. What comes in has a line in `violet` under it and the ground `violet-soft`, what goes out a line through it, and what stays is `ink-2`, its headings `t-strong`. "Put in" or "Taken out" stands in the margin, or in a small frame at the words. An empty line, blanks and a sign that nobody can see have no ink of their own, so a frame says what they are. No text can draw a frame. A button may stand over lines that stay, only where SIA says so, and it says how many it holds. The reason above it folds after four lines.
- **What Changed.** What a finished change did to the files, and one that waits as a pull request. It is the first part under the result and its proof. The size stands beside the heading in words: "3 files, 41 lines added and 7 removed". Then comes a row for each file: the folder in `ink-2` and the name in `ink`, "New", "Changed" or "Deleted", and its + and −. From ten files on, the list is folded after eight. A row opens in its place, and it stays in sight below the toolbar while its lines go by, so one always sees which file it is and can close it there. Each line has its place before and its place now. A line that came in has a + and the ground `violet-soft`, one that went out a − and the ground `fill`, and one that stays is `ink-2`. No line is struck through as in **Change**, because code has to stay readable. Long lines go on below, so nothing scrolls sideways. A rule stands where lines are left out. A file that is not text, one without lines and one that is cut say so. While SIA looks, and when it has nothing, one quiet sentence stands there. When SIA cannot tell, nothing does.
- **Quote.** What SIA only quotes stands on a ground of its own with a line around it, so that it cannot pass for the words of SIA.

## Do's and Don'ts

- Do say what is not known. An unknown number is left out or said as unknown, never shown as zero. A number that may be too small has a plus.
- Do keep the answers in sight without scrolling. Only what a yes changes may push them down.
- Do let every act be undone, and then do not ask before it. Where SIA cannot undo it, offer no Undo and promise none. To stop SIA is the one thing that asks first.
- Do offer only what SIA can carry out for this issue now, in every button, menu and key. Where the person has to go elsewhere, one button takes them there or shows the command.
- Do say Line, station, issue and project, and no second word for any of them.
- Do leave out a usual time where fewer than five came off a Line, and the usual wait for a yes where most of them had none.
- Do say which it is: not known, none yet, or none lately.
- Do keep the line breaks of a text that somebody decides on, and never cut it on the page of its issue.
- Don't let a held key do a move twice, or a double click two things, or a click or a key answer what nobody can have read yet: what the page changed by itself takes none for half a second, and no issue takes one for as long after a decision.
- Don't let a word go that somebody wrote, unless exactly that text was sent.
- Don't fill a second button in one view.
- Don't put a colour on a surface to decorate it.
- Don't use the serif for anything but the name.
- Don't add a sign that needs a legend.
- Don't show a pattern, a tool's name or a whole path where a word or the name of the file says it. Where there is room, the pattern may follow.
- Don't give work a face. No name, no picture and no role stands for who did it. The station says where it happened.

## Responsive Behavior

| Room, in the person's text size | Form |
|---|---|
| from 1000 px | Sidebar and toolbar. Popovers and menus. |
| 600 to 999 px | Tab bar in the toolbar, the sidebar slides over. |
| below 600 px | Tab bar and answers at the bottom, large titles, sheets from below. Every button and link is 44 px high to the finger. |

## Known Gaps

- No pictures: SIA does not record any of a change, and there are none of people or logos of projects.
- Why something was sent back is not shown, because SIA does not record it for the page.
- What the work used is known for the last hour. Of the days before there are only the tokens, and the page shows them as a week where Today has room for it.
- A Line with more than six stations runs from top to bottom everywhere.
- On a phone a piece of the past in the hours does not say which issue it was. The issue's own page has its way.
- How far a project is on its goal is shown only for SIA itself, because SIA records for no other project what the goal asks for one by one.
- The serif is Bodoni 72, which every Mac has. Elsewhere the next serif of the system stands in for it.
