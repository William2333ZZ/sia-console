---
name: SIA
description: "A work app for one person who follows several projects. A quiet window in one hue: ink with violet in it, hairlines and fills made of that same ink, one violet for what can be done, and a serif name that SIA puts under what it decided alone."

colors:
  canvas: "#ffffff"
  canvas-dark: "#17151f"
  ground: "#f3f2f8"
  ground-dark: "#0f0e15"
  group: "#f3f2f8"
  group-dark: "#221f2d"
  raised: "#ffffff"
  raised-dark: "#242131"
  knob: "#ffffff"
  knob-dark: "#3b374c"
  glass: "#f7f6fbe0"
  glass-dark: "#1e1b29e0"
  ink: "#1b1838"
  ink-dark: "#f3f1fb"
  ink-2: "#5b5872"
  ink-2-dark: "#aaa6bd"
  hairline: "#1b18381f"
  hairline-dark: "#f3f1fb24"
  edge: "#1b183880"
  edge-dark: "#f3f1fb80"
  fill: "#1b18380f"
  fill-dark: "#f3f1fb14"
  fill-2: "#1b18381c"
  fill-2-dark: "#f3f1fb26"
  accent: "#5a45f0"
  accent-dark: "#6a57f2"
  on-accent: "#ffffff"
  on-accent-dark: "#ffffff"
  violet: "#4f3bdc"
  violet-dark: "#a99dff"
  violet-soft: "#efecfe"
  violet-soft-dark: "#2e2850"
  wait: "#9a4a00"
  wait-dark: "#ffa757"
  bad: "#b8233a"
  bad-dark: "#ff8f96"
  ok: "#17724a"
  ok-dark: "#64cf9a"
  veil: "#1b18384d"
  veil-dark: "#00000080"
  ring: "#5a45f0"
  ring-dark: "#a99dff"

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
  small-control: 22px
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
  button-solid: { backgroundColor: "{colors.accent}", textColor: "{colors.on-accent}" }
  button-on-box: { backgroundColor: "{colors.knob}" }
  button-plain: { textColor: "{colors.violet}" }
  row: { typography: "{typography.body}", rounded: "{rounded.sm}" }
  row-focused: { backgroundColor: "{colors.violet-soft}" }
  box: { backgroundColor: "{colors.group}", rounded: "{rounded.md}" }
  sidebar: { backgroundColor: "{colors.ground}", rounded: "{rounded.lg}", width: "{size.sidebar}" }
  toolbar: { backgroundColor: "{colors.glass}", height: "{size.toolbar}" }
  menu: { backgroundColor: "{colors.raised}", rounded: "{rounded.md}" }
  menu-item-hover: { backgroundColor: "{colors.accent}", textColor: "{colors.on-accent}" }
  sheet: { backgroundColor: "{colors.raised}", rounded: "{rounded.lg}" }
  sheet-phone: { rounded: "{rounded.xl}" }
  signature: { textColor: "{colors.ink}", typography: "{typography.signature}" }
  signature-in-row: { textColor: "{colors.violet}" }
  focus: { borderColor: "{colors.ring}" }
  tick: { textColor: "{colors.ok}" }
  quote: { backgroundColor: "{colors.group}", rounded: "{rounded.md}" }
  command: { backgroundColor: "{colors.fill}", textColor: "{colors.ink}", typography: "{typography.code}", rounded: "{rounded.sm}" }
  banner: { backgroundColor: "{colors.group}", rounded: "{rounded.md}" }
  lane: { height: "{size.control}" }
  lane-piece: { backgroundColor: "{colors.fill-2}", textColor: "{colors.ink}", typography: "{typography.small}", rounded: "{rounded.xs}" }
  lane-piece-now: { backgroundColor: "{colors.accent}", textColor: "{colors.on-accent}" }
---

## Overview

SIA is opened for three minutes, many times a day. The person decides what waits, sees what happened, and leaves. So the window is quiet and dense, and nothing in it advertises. A ground of its own lies only under what the person can act on as a group: what waits, the line of what comes next, the choices of a question, and a word from SIA about the whole window. Everything else is text on the canvas, parted by hairlines.

Agents decide some things without the person. Under each of those stands the name SIA, in its serif, as under a letter. That is what this window is known by.

## Colors

There is one hue. The ink has violet in it, and hairlines, fills and secondary text are the same ink, thinner. `accent` fills the one likely action of a view. `violet` is the same colour for text and symbols. A word in it can always be clicked. A symbol may carry it to say that work goes on, and then the word beside it stays in `ink`. `ring` goes around what has the focus, at full strength and 2 px wide.

Three colours carry a state, always beside a symbol and a word: `wait` for what needs the person, `bad` for what did not work, `ok` for what passed.

The page is light or dark as the system is, until the person chooses one of the two in the SIA menu.

`glass` lies only under what floats over moving content: the toolbar, the tab bar, the phone's bar of answers, the notice. With less transparency asked for it turns solid. Where more contrast is asked for, `ink-2` becomes `ink` and `hairline` becomes `edge`.

## Typography

The system's sans does everything that is operated or read. Size and the strength of the ink make the order, and weights stay at 400 and 500. Weight 600 is for the title of a view, an issue or a section.

The serif is a voice of its own and says one word. It never sets a heading, a number or a sentence.

Between 600 and 1000 px every desk size grows by 15 percent. Below 600 px the names with `-phone` hold. All sizes follow the text size that the person set. Only the bars of the phone stop growing: the tab bar at 14 px, the toolbar at 18 px, the bar of answers at 22 px. They would cover the work.

## Layout

A wide window has a sidebar, a toolbar with the title and the actions, and one column of work. From 960 px of content a second column holds what is good to know. With room for one column only, what is good to know on Today follows right after what waits, and what is in work comes last.

Rows line up: the state in words, the title, what matters now, the action. Actions stand at the end. Long choices stand under the text.

## Elevation

Depth comes from steps of the surface: `ground` under the canvas, `group` on it, `knob` for a control on a group, `raised` for what floats. In the dark each step up is lighter. On a phone the page itself is `ground`, and groups lie on it in the colour of the canvas. Only what floats has a shadow: menus, sheets, the notice, the tab bar.

## Shapes

`sm` for buttons and rows, `md` for groups and menus, `lg` for sheets and the sidebar, `full` for buttons in a toolbar and on a phone.

## Components

- **Button.** A quiet fill. One per view is `button-solid`, and none where SIA knows too little to push towards a yes. While a card asks for words, its own button is the filled one and the one behind it is quiet. `button-plain` has no fill and is for the least likely action. A key is never written on a button. It stands in the tooltip and in the menu.
- **Row.** The whole row opens the issue. Its buttons act at once and can be undone. An answer stands in a row only when the row shows all that it depends on. Else the row shows the first sentence and opens the issue, and so do the keys.
- **Signature.** In a list: what was decided, the reason, the name, the way back. In a row: the name alone in `violet`, which opens the reason. Taken back, a line goes through the name.
- **Verdict.** A symbol, a few words, one sentence behind them. The proof of a finished change is a column of these: first what is left open and what is not known, then what speaks for it.
- **Notice.** What was just done, the name of the issue as a link, and Undo. It floats at the bottom. On a phone it would cover the proof of the next issue, so there it stands above it in the page until the person goes on. A phone gets no hints about keys.
- **State.** A symbol and a word, never a colour alone.
- **Lane.** The last hour of an agent, as wide as the hour. A piece is as long as the work took, carries the symbol of its step and opens its issue. The right edge is now, and only what goes on now is filled with `accent` and touches it. A piece never gets shorter than its symbol. Pointing at one shows the same issue in the hours of the other agents.
- **Command.** What SIA takes only from a terminal: all of the command in fixed-width type on a ground of its own, with Copy beside it. It wraps and is never cut. The button that opens it ends with "…".
- **Banner.** A word about the whole window, above the view: what could not be read and since when, that SIA is not running, a pause, and what of the person's own did not reach SIA, with Try Again and Put Away. When more than three things could not be read, two are shown and the rest is asked for.
- **Refusal.** Why a click did nothing stands under the field where the words still are, with the symbol in `bad`. Without a field it stands in a card at the button. Where nobody asks for the words any more, the banner still has them.
- **Quote.** What an agent wrote stands on a ground of its own with a line around it, so that it cannot pass for the words of SIA.

## Do's and Don'ts

- Do say what is not known. An unknown number is left out or said as unknown, never shown as zero.
- Do keep the answers in sight without scrolling.
- Do let every act be undone, and then do not ask before it. Where SIA cannot undo it, offer no Undo and promise none. To stop SIA is the one thing that asks first.
- Do offer only what SIA can carry out for this issue now, in every button, menu and key. Where the person has to go elsewhere, one button takes them there or shows the command.
- Do keep the line breaks of a text that somebody decides on, and never cut it on the page of its issue.
- Don't let a held key do a move twice.
- Don't fill a second button in one view.
- Don't put a colour on a surface to decorate it.
- Don't use the serif for anything but the name.
- Don't add a sign that needs a legend. The steps in a lane are the one exception, and their words stand right above them.

## Responsive Behavior

| Room, in the person's text size | Form |
|---|---|
| from 1000 px | Sidebar and toolbar. Popovers and menus. |
| 600 to 999 px | Tab bar in the toolbar, the sidebar slides over. |
| below 600 px | Tab bar and answers at the bottom, large titles, sheets from below. Every button and link is 44 px high to the finger. |

## Known Gaps

- No pictures: SIA does not record any of a change, and there are none of people or logos of projects.
- How far a project is on its goal is not shown, because SIA does not record what the goal asks for one by one.
- The serif is Bodoni 72, which every Mac has. Elsewhere the next serif of the system stands in for it.
