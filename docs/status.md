# Where things stand

Last updated 27 December 2026. Update this when something here is settled, and move anything worth
keeping into [program.md](program.md) or [design.md](design.md).

## On trial

**The new workout screen** (Two bars on a phone, Whole day on a computer) went live on 27 December 2026.
Classic is one switch away in Settings while it is tried out. Questions the trial should answer:

- **Is the superset order right?** Squat & Bench starts OHP before Squat, because neither has a top set
  and OHP has more sets. That order was a guess.
- **Do stray taps log sets by accident?** Half the screen is a button. If it keeps happening, make the
  tap area smaller.
- **Does the movement get in the way mid-workout?** The tick, slide and vibration came on 27 December 2026.
- **Is lighting a dark half before logging it better?** It used to log straight away in a superset, and only
  move there otherwise.
- **Does it hold up on a real iPhone?** It was tested in Chrome at phone sizes, not in Safari. That goes
  for saving without signal too: try a few sets in airplane mode, close the app, and reopen it.

If it stays, Classic can go, but Plain mode and Windows 98 depend on it, and on the old bars. Decide what happens to those
first.

**The finish screen, Progress and Settings** were rebuilt on 27 December 2026. Watch for:

- **Does "I did it" get used to skip ticking?** It logs what was prescribed, so it is only as true as you are.
- **Is Reopen needed after closing the app?** It is only offered until then.
- **Is anything missed from the old Settings?** Editing the ladder's start day and a hold's progress towards
  its next increase went, and so did a jump size for accessories once your dumbbells are entered.

**The bars** were redesigned on 27 December 2026, with the workout's buttons in them. Watch for:

- **Is Undo hit by mistake?** It is at the bottom of the phone now, near the lifts.
- **Are Progress and Settings missed mid-workout?** They are in the day's menu.

**The barbell progression rules** (raises earned monthly, missed reps lower the weight, jumps sized to the
lift) are from 27 December 2026 and haven't been through a real month yet. Watch for:

- **Is an all-reps month too strict for S2?** One skipped or missed set holds the raise for a month.
- **Are the jump sizes right?** The 150 and 300 lb lines are a judgement from typical percentages per RPE,
  not measured on these lifts.

**Half-speed accessories and holds** are from 27 December 2026. Watch for:

- **Do the starting reps hold up on a new dumbbell?** If the first weeks fall well short, that exercise moves
  up too soon. If they are easy, it could move up sooner.

## Known problems

- **There are no earlier versions of your data.** The server keeps one copy. Until the app keeps its own,
  the fallback is Cloudflare's history of the database (D1 Time Travel: 7 days on the free plan, 30 on
  paid), restored with `npx wrangler d1 time-travel restore workout-tracker --timestamp=<unix time>`. It
  replaces the whole database, so export first.

## Not decided

- How to keep and restore earlier versions of the program, for undoing an import, a reset or a mistake.
- Block A's superset pairs, until Block A is run.
- Marking ladder reps as band-assisted, so Progress can tell them from strict ones.
- A push-up card with set sizes that step up. Push-ups are out of scope today.

## Not built

- Installing the app for offline use. It keeps working if the signal drops, but has to load once first.
- Pull-up ladders for a max above 12.
- Ab rollouts in place of planks, and rotational core work.
- The [program builder](design.md#tried-and-dropped).
