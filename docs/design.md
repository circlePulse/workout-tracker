# How the app is designed, and why

The rules of the training itself are in [program.md](program.md). This is about the app around them:
the principles, how each part works, and what was tried and dropped.

- [Principles](#principles)
- [How it behaves](#how-it-behaves)
- [The bars](#the-bars)
- [The workout screen](#the-workout-screen)
- [Finishing a day](#finishing-a-day)
- [Progress](#progress)
- [Settings](#settings)
- [Weights and plates](#weights-and-plates)
- [Data and sync](#data-and-sync)
- [Look and feel](#look-and-feel)
- [Tried and dropped](#tried-and-dropped)

## Principles

- **It is used mid-set.** One hand, tired, phone on the floor or against the rack. Anything the app can
  work out, it should: which way to walk, which plates to swap, what comes next.
- **Say each thing once.** A weight that shows in the box doesn't also need a "suggested" line, a
  caption and a drawing label. Repeated information reads as confusion. When a screen feels crowded,
  remove things rather than rearrange them.
- **Show what to do now.** Then what's next. Everything else is one tap away.
- **Never lose a tick.** A session under way survives switching screens or devices, changing
  settings, and a new version of the app going live. Any change to the day's exercises has to keep it.
- **Nothing is applied silently**, and declining costs nothing.
- **Suggest only what can be done.** If a weight can't be loaded, suggest one that can, instead of
  flagging the problem and leaving the arithmetic to the lifter.
- **Never put words in the log.** A typed number is kept as typed, even when the plates can't make it.
- **Phone and computer are both first-class**, and may deserve different layouts of the same thing.

## How it behaves

**The program never reads the calendar.** It is a sequence of sessions you advance by finishing one.
Skipping a week pauses the program, and you pick it up where you left it. Timestamps on logs are for
the history display only; no rule depends on them.

**Sessions are named for what they are**, such as "Deadlift Focus" or "Working Sets", never for
weekdays. Calling the second session "Thursday" meant that opening the app on a Saturday read as being
two days behind. Names stay short enough for one line on a phone, since the cards already list the
exercises. Internally sessions are still keyed `TUE`, `THU`, `SAT`, `SUN`, because the history is.

**Progress is proposed, not applied.** Finishing a session produces proposals: rep pushes, weight
jumps, hold increases, monthly bumps, ladder moves. Each is accepted or declined on its own, and can
land immediately, next week or next month, counted in sessions. A declined one comes back the next
time it's earned.

**Weights are suggestions.** Type anything over them. Where Settings has no weight, the suggestion is
the last weight logged for that exact rep scheme. Logging something different offers to save it, so
the whole program can be run from the gym floor without opening Settings.

**Changes for later don't touch today.** Editing a lift from the workout screen sets what the program
suggests from a later session on. Settings marks the ones you chose yourself, and tapping the mark
lets you change, apply or drop it.

**Pauses are visible.** Either pause is marked on Today, so it can't be left on by accident.

**Missed barbell reps are proposals too.** A weight that should come down is offered the same way as one
that should go up, and says why and what next week will be. At a month's end the finish screen also names the
lifts that are staying at the same weight, so a missing raise doesn't look like a fault. The rules are in
[program.md](program.md#set-roles).

**Pull-ups-only days are offered at the finish** rather than scheduled. With pull-ups done and nothing
else ticked, the finish screen asks which to log, "Only pull-ups" or "The whole day". One ticked set of
anything else gives the usual finish.

**A tick is the claim.** A blank box ticked logs what was prescribed. A blank is allowed while typing
and is only judged when the set is ticked or the form is submitted.

**The screen stays awake on Today**, because unlocking a phone with chalky hands to tick a box is the
friction the app exists to remove. The browser drops the lock whenever the page is hidden, so it is
taken again on return. Where the browser doesn't support it, nothing changes.

## The bars

**During a workout, the bar holds the workout.** On a computer, the day's title, Undo, pull-ups and Finish day
sit in the top bar beside the tabs, so the first lift starts right under it. On a phone there is no top bar.
The bottom one holds Undo, the day's menu and pull-ups, where a thumb reaches, and the way to Progress and
Settings is in the menu. Everywhere else a phone has the usual three tabs. Leaving mid-workout costs one more
tap, for bigger lifts and no tab to hit by mistake.

**Each kind of thing has one look.** Places to go have no box, and the current one is white. Things to do share
one shape, height and grey, and only Finish day is red. Status is an icon and a word. Every label is one line.

**Pull-ups say what to do now**, such as "3 pull-ups", with a dot for each rung. A goal over 6 singles is
written as a number instead.

**Sync is one button**, which says how it's going and syncs when pressed. A phone keeps it in Settings and the
day's menu. When something is wrong a phone gets a line above the bottom bar, and it stays until a sync gets
through. The app tries again every few seconds without signal, and a line that came and went with each try
would resize the lifts under your thumb.

**Plain mode and Windows 98 keep the old bars**, which they were drawn on.

## The workout screen

**It is two layouts of one session.** On a phone it is *Two bars*: the screen is split in half, the
white half is the bar to lift, and tapping it logs the set and lights the other. Tapping a dark half only
lights it, so only the white one ever logs. A lift on its own
takes the bigger half, and the smaller one shows what to set up next. On a computer (900px and wider)
it is *Whole day*: every set in a table, typed over in place, with Enter ticking the set and moving to
the next.

Both draw the bar as it should look once loaded, with the numbers printed on the plates, and say at
most one thing about it: what to swap, what to wait for, or that the weight can't be made. Undo takes
back the last set, pull-up single or ladder rung. The pull-ups button ticks the next one, and on the ladder
it says how many reps that is. On the phone, a double tap logs one set. A lift's name (or
pencil) opens everything else: every set's numbers, its superset partner, its notes, and changes for
later sessions.

**The old screen is archived, not gone.** Settings → App → Classic workout screen brings back the cards, on
that device only. Both screens write the same draft, so switching mid-workout keeps every ticked set.
Classic does straight sets only. It lives in `src/views/classic/`, and retiring it means deleting that
folder, `FinishSheets.tsx`, the switch, and the card styles in `index.css`. Plain mode and Windows 98 still use it, so they
would have to go or be moved first.

**Supersets change order only.** Pairs are remembered per session, and the lift with a top set goes
first. See [program.md](program.md#supersets).

**Carries say which way to turn.** The direction comes from the set number, not from memory. Four sets
always come out even, so remembering it would add a synced field to answer a question the set number
already answers.

## Finishing a day

**It is one page.** The three sheets before it asked about missed sets, then pull-ups, then each change,
and the last hid half its list under the button. Now, top to bottom:

- **What wasn't ticked, by name.** "4 sets not done" sent you back to look for which. "I did it" ticks the
  rest of a lift as prescribed, and the row stays with an Undo in case of a wrong tap.
- **What goes down, and weights you changed,** always shown, because those are news.
- **Increases, folded into one line.** They are the program doing what it always does, and are on unless
  you open the line and pick another time or "Not now".

Once every set is ticked it takes the place of the two bars, so an ordinary finish is one tap. Finishing
early opens it over the workout: the whole screen on a phone, a dialog on a computer.

**An unfinished ladder repeats its day** unless you choose to go back. Going back used to be ticked
already, so finishing without reading cost a week of the ladder. Classic's sheet still works that way.

**A finished day can be reopened** from the next workout, with every tick where it was. It is offered
only until something else changes, because it puts the whole program back to how it was. It is held in
memory, so closing or reloading the app ends the offer.

## Progress

**One lift at a time.** Trends could only answer for a block's focus lifts, and History meant opening
every session to follow one lift. Progress lists every lift with its line and its last set. Opening one
gives its best, the change since the start, the chart, and every session it was done in. "Sessions" has the
same history by program week.

- A barbell lift has two lines, its top set and its working sets. A top set of 2 and a set of 4 on one
  line would zigzag.
- A dumbbell lift starts a new line at each weight. Reps start again when the weight goes up, and one
  line drew that as a loss.
- Dragging along the chart reads out each session.
- A weight that got no reps is never a best.

## Settings

**Four short pages**, by what you came to do: My weights, Program, Lift numbers, App. Each row says what
it is set to, so most questions are answered without opening it.

**Everything saves as it is changed**, with an Undo for a few seconds. Update buttons lost edits when you
left the page, and once saved another card's half-typed numbers. A typed number saves on leaving the box,
not digit by digit, and leaving the page counts. Import, erase, and signing out with unsent changes ask
first.

**A top set shows this week's weight**, not the Week 1 weight it is stored as. The sum in between was
yours to do.

## Weights and plates

Settings → My weights takes the bars, how many pairs of each plate, and which dumbbells. Until
something is entered, nothing about the program changes. Afterwards:

- A suggestion lands on the closest weight that can be loaded, and the lift's sheet offers the one on
  either side. When two are equally close, it picks the lighter.
- **Only the suggestion bends.** The stored weight and the S1 wave keep the program's own numbers, so a
  week that can only be loaded nearby doesn't drag the rest of the wave with it. Lifting the substitute
  isn't offered as a new weight to save.
- Loads are found by working out every total the plates can make (`src/engine/plates.ts`), not by
  taking the biggest plate that fits, which misses loads once pairs are limited.
- An accessory's weight jump goes to the next dumbbell you own. On the heaviest there is no jump, so
  reps carry on climbing.
- Entering weights mid-session moves only the boxes still sitting on a suggestion. Ticked sets and
  anything typed stay put.

**Two bars share one set of plates.** With a second bar entered, a pair of barbell lifts is loaded on
both, and the two loads are worked out together, so a suggestion never needs the same 45s twice. The
lift pulled from the floor goes on bar 2, leaving the rack to the other, and the bars can be swapped. A
top set has every plate to itself, since the other lift hasn't started. When that means the second bar
has to wait, its half says so.

Plates are drawn in competition colours: 45 blue, 35 yellow, 25 green, 10 white, 5 red, 2.5 silver.
Dumbbells are grey, because theirs aren't standard and the number is what you look for.

## Data and sync

**The server is the record.** D1 holds the whole program as one JSON document, and `localStorage` is a
cache so the app opens instantly. Edits update the cache at once and are sent about a second later, or
straight away when the app is put away.

**Unsent changes are never replaced by a download.** The device records that it holds something unsent,
so it survives the app being closed. On opening, that is sent before anything is fetched, and a download
is ignored if anything changed while it was coming. This was once kept only in memory, and reopening the
app after training without signal erased the workout.

**A save can land without the app hearing.** A request is given up after 20 seconds, so that one stuck on
weak signal doesn't hold up the rest. The device remembers a fingerprint of what it sent, so finding its
own save on the server isn't reported as another device.

**The session in progress syncs too**, so a workout started on the phone shows up on the computer.

**A stale device can't overwrite a newer one.** Every write carries the version it was based on. If the
server has moved on, the app asks which copy to keep, says what is in each, and highlights the one with
more finished sessions. Two devices rarely clash for one person, so it is a choice rather than a merge.
An open app also fetches when it comes back on screen, which avoids most clashes.

**A reset on one device is not undone by another.** A device that still has the old program is asked
whether to erase it too. A new program's version starts from the clock, not from 1, so an old copy can't
match its number by chance.

**It says when something isn't safe.** Setup only appears once the server has said there is no program,
not when it can't be reached. If this device's storage is full, the sync line says so instead of "saved on
this device". Signing out with unsent changes asks first.

**Importing** checks the whole file, shows what is in the backup beside what you have now, and asks. A
damaged file used to be saved, and then crashed the app on every device.

**Only this device:** the Classic switch and Windows 98 are stored locally. The accent colour and plain
mode sync.

**Changing the shape of the data** goes through `normalizeState` in `src/engine/state.ts`, which fills in fields
missing from older saves. Changing the sequence of sessions also needs a new `SCHEDULE_VERSION`:
positions are stored as an index, so they are translated through the sequence they were saved against,
and a session in progress moves with its position. Labels and accessory ids are never renamed or
deleted, because old sessions refer to them.

**Sample data** (Settings → App) swaps in a generated sample program for looking at charts and layouts. It is
kept apart from the real program, is never sent to the server, and shows a banner while it's on.

**Login** is one passphrase, held in Cloudflare's encrypted settings, never in the database or the
bundle. It mints a token that lasts a year and renews itself past the halfway mark, so you log in once
per device. Changing `TOKEN_SIGNING_KEY` logs every device out.

## Look and feel

- Near-black ground, white text, one accent. Oswald for headings, Barlow Condensed for labels, Barlow
  for text. The workout screens, Progress and Settings share
  one set of rounded cards and rows. Setup, login and Classic still have the older square corners.
- Three accents: Signal (red), Safety (orange), Amber (yellow). Text on an accent uses `--on-accent`,
  never a fixed white, because white can't be read on the brighter two.
- Red means "act on this" or "done". Finished work fades back, so what's left stands out, but controls
  that still work never look disabled.
- Icons are drawn as SVG, never typed. Characters like ✎ and ✓ aren't in these fonts and look different
  on every device.
- The fonts are built into the stylesheet, so a bad connection can't break the type.
- Irreversible actions use an outlined button, not a filled one, and say what they erase.
- A press darkens what's under your finger slightly, never in the accent. On the phone that was half the
  screen flashing red with every set.
- Movement is brief, and honours the reduced-motion setting. It always plays over a screen that is already
  up to date, so it never holds up a tap.
- Logging a set draws a tick over it, which drops into its dot while the white light slides to the next
  lift. The tick says the set counted, and the light says where to go. New plates slide onto the bar, and
  the next pair comes in from the side it's on in the row of names. Undo plays it backwards. On a
  computer the white box glides to the next set. Fades alone, the slide alone and the tick alone were
  tried as prototypes first, and a grey blink before that.
- Opened from an iPhone's Home Screen, the bottom bar leaves 24px under its buttons for the line iOS draws there
  (`--home-bar` in `index.css`, which says why it's a fixed size).
- Tapping either half of the phone screen can be felt. On an iPhone that takes one of its own switches, unseen,
  over the button (`haptics.ts`). It follows the phone's System Haptics setting.
- **Plain mode** switches the app's stylesheet off. **Windows 98** is a costume over it. Both are extras:
  keep them working, but don't design around them.

`ui-samples.html` is the page of early style studies that the look was picked from.

## Tried and dropped

What was tried in the training itself is in
[program.md](program.md#what-was-changed-and-why).

| Tried | Why it went |
|---|---|
| Weekday names for sessions | A missed day read as being behind |
| A separate "advance" button for the ladder | Everything else moves when a session is finished, so it does too |
| Pull-up singles counted by calendar date | Two sessions in one evening shared a count |
| Supersets as one numbered list of sets | Confusing, and it repeated each weight up to four times |
| Supersets as a two-column card | The same long form rearranged. The answer was a new screen, not a tidier card |
| *One set* layout: only the current set, with a big Done button | A good mockup, but Two bars fits training on two bars better |
| Rounding a typed weight to one the plates can make | It would log a weight that was never lifted |
| Trends and History as two tabs | Neither could show how one lift was going |
| One long Settings page of cards, each with an Update button | Hard to find things in, and it lost and mixed up edits |
| A bar of tabs with sync on a row of its own | Three rows on a computer before the first lift |
| Pills, circles and rounded rectangles together in the bars | Read as clutter, worst with two lines in one pill |
| "Edit my weights" on every card | Repeated. It's in the menu and in each lift's sheet |

**A program builder** was designed but not built: a way to make your own programs, with blocks and text
as two views of the same rules. The notes were taken out of the main branch and are still readable in
[the commit that added them](https://github.com/circlePulse/workout-tracker/blob/93778429dcf19bbeb7e4c97af8178a7103d1389d/docs/program-builder.md).
They describe the older five-day program and point to a spec file that is no longer used.
