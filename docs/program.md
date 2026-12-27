# The program

What the app prescribes, how it progresses, and why it is built this way. This file and
`src/engine/program.ts` are the program: there is no other document behind them. The code is what
runs, so if the two disagree, fix whichever is wrong in the same change. `src/engine/program.test.ts`
holds the same numbers a third time, so none of them can change by accident.

- [Principles](#principles)
- [Shape](#shape)
- [Set roles](#set-roles)
- [Block A](#block-a--ohp-row-and-deadlift-focus) · [Block B](#block-b--bench-and-squat-focus)
- [Supersets](#supersets)
- [Accessories](#accessories)
- [Timed holds](#timed-holds)
- [Pull-ups](#pull-ups)
- [When progression stops](#when-progression-stops)
- [What was changed, and why](#what-was-changed-and-why)

## Principles

- **A missed day is a pause, not a debt.** The program moves when a session is finished and never
  because time passed. Being "behind" is what turned one missed session into a missed week.
- **Moving your own body counts as much as moving a barbell.** Pull-ups are part of every session,
  count toward the day's total, and have a progression of their own.
- **Nothing changes without being agreed to.** The program proposes; the lifter accepts, declines or
  schedules it.
- **What was actually done is the truth.** A set short of its target is logged short. A tick means
  "I did this", and the number in the box is the claim.
- **Fit the program to the week there really is.** Four days, on fixed available days, with every
  movement kept. When time got short, volume was moved around rather than cut.
- **Earn big jumps.** Dumbbells go up in steps that are huge for a small muscle, so reps have to
  climb a long way first.
- **Heavy work first, grip work last.** Barbell lifts open the session, and anything that tires the
  grip goes after the work that needs it.

## Shape

| | |
|---|---|
| Block | 4 months, then switch to the other block at Month 1 |
| Month | 4 weeks |
| Week | 4 sessions, in order |

"Week" and "month" count finished sessions, not dates. Tuesday and Thursday are the fixed rest days,
because training can't happen on them. They live on the calendar and the app never mentions them.

The code still labels the sessions `TUE`, `THU`, `SAT`, `SUN`. **These are identifiers, not days.**
`TUE` is session 1, whatever day it is done on. They can't be renamed, because every logged session
is stored under them.

## Set roles

| Role | What it is | Weight | RPE |
|---|---|---|---|
| **S1** | The top set: one heavy double (a triple on rows) | Climbs each week | 6, 7, 8, 9 across Weeks 1–4 |
| **S2** | Working sets | Goes up after a clean month | 6–8 |
| **MAINT** | Keeps a lift ticking over while the other block focuses on it | Fixed until you change it | — |

**The S1 wave.** This week's top set is `base + jump × (week − 1)`. The jump suits the lift, so that four
weeks climb from about RPE 6 to 9 and not past it:

| S1 base | Jump a week | Raise at a month's end |
|---|---|---|
| Under 150 lb | 2.5 lb | 2.5 lb |
| 150 to 295 lb | 5 lb | 5 lb |
| 300 lb or more | 10 lb | 5 lb |

A lift that crosses a line is offered its new jump at the end of the month, never in the middle of a wave.

**Going up.** Raises are offered when a new month starts within a block. Switching blocks offers none.

- **S1** goes up if Week 4's top set was made.
- **S2** goes up if every working set of the month was made at the weight asked for, over at least three
  of its weeks. It never passes the S1 base, where sets of 4 are already around RPE 8.
- **MAINT** never goes up by itself.

**Missed reps.** A ticked set with fewer reps than asked is a miss. A set left unticked was skipped: it
lowers nothing, but the month doesn't earn a raise.

- **S1, Weeks 1–3**: offers to take two jumps off the base, which puts next week one jump under the weight
  that was missed.
- **S1, Week 4**: nothing comes down. The base stays the same next month.
- **S2 and MAINT**: one bad session changes nothing. Missing at the same weight in two sessions running
  offers 5 lb less (2.5 under 150 lb).

A top set missed at a heavier weight than asked changes nothing. If it was missed at a lighter one, the
base comes down from that weight instead.

**Weights are stored per rep scheme**, not per lift. A heavy RDL triple and its lighter 8s are
different weights. A 3×6 and a 2×6 are the same weight done more or fewer times. A set
belongs to the scheme it was planned at, whatever was managed: 8s that stop at 7 are still the 8s.

## Block A — OHP, row and deadlift focus

| Session | Barbell | Then |
|---|---|---|
| **1. OHP Focus** (`TUE`) | OHP 1×2 S1, 3×4 S2 · Barbell Row 3×6 S2 · Bench 2×4 maint · Zercher Squat 3×6 S2 | Lateral raises, curls, flyes, calf raises, wrist extensions, tricep extensions |
| **2. Deadlift Focus** (`THU`) | Deadlift 1×2 S1, 3×4 S2 · OHP 3×4 S2 · Barbell Row 2×6 S2 · Squat 2×4 maint | Lateral raises, tricep extensions, deadhangs, plank, carries |
| **3. Row Focus** (`SAT`) | Barbell Row 1×3 S1, 3×6 S2 · RDL 1×3 S2, 2×8 S2 · Bench 2×2 maint | Curls, flyes, calf raises, tricep extensions, carries |
| **4. Working Sets** (`SUN`) | OHP 3×4 S2 · Barbell Row 3×6 S2 · Zercher Squat 3×6 S2 · Bench 2×2 maint | Lateral raises, tricep extensions, plank, deadhangs, curls, wrist extensions |

## Block B — bench and squat focus

| Session | Barbell | Then |
|---|---|---|
| **1. Bench Focus** (`TUE`) | Bench 1×2 S1, 3×4 S2 · Zercher Squat 3×6 S2 · Barbell Row 1×3 maint, 2×6 maint | As Block A session 1 |
| **2. Squat & Bench** (`THU`) | RDL 1×3 maint, 2×8 maint · Squat 2×4 S2 · Bench 4×4 S2 · OHP 3×4 maint | As Block A session 2 |
| **3. Squat Focus** (`SAT`) | Squat 1×2 S1, 2×4 S2 · Barbell Row 3×6 maint · OHP 1×2 maint, 2×3 maint | As Block A session 3 |
| **4. Working Sets** (`SUN`) | Bench 3×4 S2 · Deadlift 1×2 maint, 2×4 S2 | As Block A session 4 |

Session 4 is named for having no S1 set: everything is at working weight. It is not called "Volume"
because in Block B it is the lightest day of the week.

Rack settings: OHP J-cup 21 · Bench J-cup 13, safety 6 · Squat J-cup 23, safety 6.

## Supersets

Any two exercises can alternate. The order is **A top set, then B A B A B A**: the lift that opens
with a heavy set goes first and gets it done fresh. With no top set, the lift with more sets starts,
so the two alternate for as long as possible.

Block B's pairs are the ones it is really trained in:

| Session | Pairs |
|---|---|
| Bench Focus | Zercher Squat + Barbell Row (bench is done on its own first) |
| Squat & Bench | RDL + Bench, then Squat + OHP |
| Squat Focus | Barbell Row + OHP (squat is done on its own first) |
| Working Sets | Deadlift + Bench |

Block A has none. It hasn't been run with supersets, so its pairs wait to be picked rather than
guessed. Dumbbell exercises can pair with each other or with a barbell lift.

Pairing changes the order only. Sets, reps and progression are the same either way.

## Accessories

Four sets each. *Flat* repeats the same reps; *descending* drops one rep a set.

| Exercise | Scheme | Starts at | Weight goes up at | Reps go up on |
|---|---|---|---|---|
| Lateral raises | Flat | 12 | 20 | Session 1 |
| Curls | Descending | 8 | 15 | Session 1 |
| Flyes | Flat | 10 | 20 | Session 1 |
| Calf raises | Flat | 10 | 15 | Session 1 |
| Wrist extensions | Descending | 8 | 20 | Session 1 |
| DB overhead tricep extensions | Flat | 10 | 15 | Session 2 |

**Double progression.** Each exercise has one push day a week, where the target is one more rep than
last time. Hit it on the first set and the app offers to keep the new number. The next push day then
repeats it, so reps go up at most every two weeks. Miss the target, or decline the raise, and the push
comes round again a week later. The other days repeat the current reps. Extra reps still count as one,
unless they reach the threshold. Reps count only at the weight on file or above.
Tricep extensions open with a light feeler, so they are judged on the first set at the day's heaviest
weight instead. When the first set reaches the threshold, the app
offers the next dumbbell up and the reps go back to the start.

If you hold an exercise's weight in Settings, or already use your heaviest dumbbells, reps keep
climbing past the threshold instead.

## Timed holds

Deadhangs, plank and farmer carries: four sets, each 5 seconds shorter than the one before. Four clean
sessions in a row, two weeks' worth, earn 5 seconds on every set.

- **Clean means every set reached its time.** One short set resets the streak, on every hold and
  every day. Log the time really held.
- Rest fully between sets, 2–3 minutes for carries. Don't watch the timer.
- Carries alternate direction: set 1 clockwise, set 2 counter-clockwise, and so on, so the same
  shoulder isn't on the inside of every lap.

## Pull-ups

Every session has them, in one of two modes, switched in Settings. Each mode keeps its own place.

**Greased singles.** Single reps spread through the day, never to failure. The goal is 5 unless
changed. No progression of its own.

**The Fighter Pull-up ladder**, from Pavel's *The Fighter Pullup*. The first rung is all-out, with
full rest between rungs.

- The **3RM table** is 12 days and leads to the 5RM program. It is irregular in the original (Days 1
  and 2 are the same). Don't tidy it.

  | Day | Rungs | Day | Rungs |
  |---|---|---|---|
  | 1 | 3 2 1 1 | 7 | 4 3 2 1 1 |
  | 2 | 3 2 1 1 | 8 | 4 3 2 2 1 |
  | 3 | 3 2 2 1 | 9 | 4 3 3 2 1 |
  | 4 | 3 3 2 1 | 10 | 4 4 3 2 1 |
  | 5 | 4 3 2 1 | 11 | 5 4 3 2 1 |
  | 6 | Rest | 12 | Rest |

- The **5RM program** is five 6-day cycles. A cycle opens with a descending ladder (5 4 3 2 1), adds
  one rep a day from the last rung upward, and rests on day 6. The next cycle starts one rep higher.
  After day 30, take 2–3 days off and retest.
- **Starting day by tested max**: 3 → 3RM Day 1 · 4 → 3RM Day 5 · 5 → 5RM Day 1, and six days later
  for each extra rep up to 12. Above 12 the original uses other tables, which aren't in the app.
- **Every rung done** moves the ladder on a day. **Some rungs missed** repeats the day, unless you
  choose to go back a week. **None done** is a day without pull-ups, and the ladder stays where it is.
- **A finished run waits** for a retest, however many sessions go by first.

**Pull-ups-only days** happen when they happen. Finish with pull-ups done and nothing else ticked,
and the app asks if it was only pull-ups today. Say yes and only the pull-ups are logged: the same
lifting session is still next and nothing else moves.

Push-ups are deliberately not in the app.

## When progression stops

The main program and the ladder can each be paused in Settings.

- **Main program paused**: sessions still come round in order, but the week never turns over. No rep
  pushes, weight changes, hold increases or monthly raises are offered. Hold streaks wait.
- **Ladder paused**: it stays on its day, neither advancing nor backing off. Its rest days still pass.

Saving a weight you really lifted is offered either way, because that number is yours.

## What was changed, and why

- **Reps started to count on the barbell.** Top sets used to climb and be raised every month whether or not
  they were made, and working sets never moved unless edited. The advice for a stall was to raise S2 and
  watch the S1–S2 gap, but the gap only grew because S2 stood still. Tying S2 to a share of the top set was
  considered, but several lifts have no top set. Rating every lift's effort was too, but it costs a tap a
  lift for similar strength gains.
- **Weekly jumps are sized to the lift.** A flat 5 lb overshot RPE 9 on a light press and fell well short on
  a heavy deadlift.
- **Accessories and holds went to half speed.** Reps went up weekly, by as many extra as were done, and holds
  after two clean sessions. Both outran what one good set can prove. A push every other week was
  considered, but one miss would have cost two weeks.
- **Five days became four.** The third session used to be an Arms day with no barbell work, so that is
  the one that went. Its accessories moved into the other sessions: every movement kept its weekly
  frequency, none lands twice in a session, and the gaps between heavy days didn't change.
- **Rest days were in the cycle, then taken out.** Once a missed day slid the cycle against the week,
  the app put a rest day on a day that was free to train, on top of Tuesday and Thursday.
- **Pull-ups had their own Friday slot, then lost it.** Days with room for only pull-ups don't arrive
  on a schedule.
- **Arm work moved from the forearms to the upper arms.** Wrist curls came out: they train the muscles
  that close the hand, which every deadlift, row, pull-up, hang and carry already loads. Wrist
  extensions stayed at twice a week because nothing else trains that side, and they help keep the
  elbows comfortable. The time went to a third day of curls and a fourth of tricep extensions.
- **Lateral raises, flyes and wrist extensions move up at 20, tricep extensions at 15.** They ran to 25, 30, 30
  and 20, because a 5 lb jump on a light dumbbell is a big one and the reps have to earn it. At half speed that
  meant up to ten months on one dumbbell. The new numbers are about what it takes to still manage the
  starting reps 5 lb heavier. They are estimates, and assume a tricep dumbbell of 30 lb or more.
- **Carries lost their exemption.** Short carries used to be forgiven on session 2, when grip is
  already tired. Now a short set is a short set.
- **Each hold briefly had a target per day.** It was put back to one: it halved progress to solve a
  stall that had never happened.
- **Order protects the heavy days.** Session 4 comes before Tuesday's rest and session 1 after it, so
  heavy pressing isn't on back-to-back days while the cycle lines up with the week. If a missed day
  breaks that, move the position in Settings.
