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
- **Does it hold up on a real iPhone?** It was tested in Chrome at phone sizes, not in Safari.

If it stays, Classic can go, but Plain mode and Windows 98 depend on it. Decide what happens to those
first.

**The barbell progression rules** (raises earned monthly, missed reps lower the weight, jumps sized to the
lift) are from 27 December 2026 and haven't been through a real month yet. Watch for:

- **Is an all-reps month too strict for S2?** One skipped or missed set holds the raise for a month.
- **Are the jump sizes right?** The 150 and 300 lb lines are a judgement from typical percentages per RPE,
  not measured on these lifts.

## Known problems

- **Changes made without signal can be lost.** They are kept on the device, but if the app is closed or
  reloaded before they are sent, the next load with signal replaces them with the server's copy. The
  initial load in `src/state/sync.ts` doesn't check whether the cached copy has unsent changes. The
  same thing can lose a tick made about a second before a reload.
- **Setup still says "Tuesday"** for the first session (`src/views/SetupView.tsx`). Sessions aren't
  named for weekdays anywhere else.

## Not decided

- Block A's superset pairs, until Block A is run.
- Marking ladder reps as band-assisted, so History can tell them from strict ones.
- A push-up card with set sizes that step up. Push-ups are out of scope today.

## Not built

- Installing the app for offline use. It keeps working if the signal drops, but has to load once first.
- Pull-up ladders for a max above 12.
- Ab rollouts in place of planks, and rotational core work.
- The [program builder](design.md#tried-and-dropped).
