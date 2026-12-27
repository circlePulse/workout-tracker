# Workout Tracker

A local-first tracker for a two-block barbell strength program with a hypertrophy isolation layer.
The app knows the program's rules, so it tells you exactly what to do today, and logging a session
advances the program state.

The rules come from `program_spec.md` (kept outside this repo, in OneDrive under
`Riverburst/post-ramadan/`). That document is the source of truth for §-numbered rules referenced
throughout the code.

## Running it

```bash
npm install
npm run dev
```

| Command | What it does |
|---|---|
| `npm run dev` | Vite dev server on :5173 (UI only — no API) |
| `npm run dev:full` | Build, then serve UI + API + local D1 on :8788 |
| `npm test` | Vitest — the engine's rule coverage |
| `npm run typecheck` | Type-check the client and the Functions |
| `npm run build` | Type-check and production build |
| `npm run db:local` / `db:remote` | Apply `schema.sql` to the local / deployed database |

`npm run dev` is enough for UI work. Anything touching login or sync needs
`dev:full`, which runs the real Functions against a local SQLite database — no
Cloudflare account required.

## Layout

```
src/engine/    Pure rules. No React, no storage, no clock.
  program.ts     Static program data: block tables, accessory schemes, schedule
  engine.ts      Prescription, progression state machines, change proposals
  plates.ts      What your weights can make: loads, nearest fits, plate changes
  superset.ts    Which exercises alternate, in what order, and on which bar
  session.ts     A session as it's worked through: lifts, set order, what's on each bar
  fpp.ts         Fighter Pull-up ladder (Pavel's 3RM/5RM tables)
  types.ts       Shared types
src/views/     React UI
src/state/     api.ts (HTTP) · storage.ts (local cache, draft, export) · sync.ts (orchestration)
functions/     Cloudflare Pages Functions — the API, same origin as the app
  api/login.ts   Passphrase → long-lived token
  api/state.ts   GET/PUT the program state, with optimistic concurrency
  _lib/auth.ts   HMAC token issue/verify, constant-time comparison
schema.sql     D1 schema (one row holds the whole program state)
```

The engine is deliberately UI-free and deterministic: `getPrescription(state)` returns today's
prescription, `completeDay(state, logged, acceptedIds)` returns the next state. Everything is
covered by tests that pin the spec's tables verbatim.

## Design decisions worth knowing

**The program never reads the calendar.** A cycle is four training days you advance by finishing
one, never by the clock. Nothing moves until you complete a day, so skipping a week just pauses the
program, and you pick it up where you left it rather than behind. Timestamps on logs are for history
display only; no rule depends on them.

Sessions are named for what they are — "Deadlift Focus", "Row Focus", "Working Sets" — rather than for
weekdays. The internal identifiers are still weekday abbreviations, because every logged session and
in-progress draft is keyed by them, but nothing shows them to you. Labelling the second session
"Thursday" meant opening the app on a Saturday read as being two days behind, which is how one missed
session turned into a missed week.

**Rest lives on the calendar, not in the program.** Tuesday and Thursday are days training can't
happen, so they are the rest days, and the four sessions fall on four of the other five. The cycle had
rest positions for a while; with fixed rest days they work against you, because once a missed day
slides the cycle against the week the app puts a rest day on a day you could train, and you take that
as well as Tuesday and Thursday. Sessions logged on those rest positions are still in the history.

**Four lifting days.** The third session used to be an Arms day — no barbell work, just five
accessories — so it is the one that went. Its accessories moved rather than went: every movement
still runs as often in a week as before, nothing lands twice in one session, and no barbell session
moved, so the gaps between heavy days are unchanged. Old Arms sessions are still called Arms in the
history.

**Arm work leans to the upper arm.** Wrist curls are out: they train the muscles that close the
hand, which every deadlift, row, pull-up, hang and carry already loads. Wrist extensions stay at
twice a week, since nothing else trains that side. The freed time went to a third day of curls and a
fourth of tricep extensions. Logged wrist curls are still in the history.

**Pull-ups-only days happen when they happen.** For a while the Arms slot was a pull-ups day, but
days with room for nothing except pull-ups don't arrive on a schedule, so a fixed slot was always in
the wrong place. Instead, finishing with pull-ups done and no other set ticked asks whether it was
only pull-ups today. Say yes and the pull-ups are logged the way any finish logs them — singles to
the log, the ladder moved on if every rung was done, or a back-off offered (which you can decline)
if only some were — and nothing else moves: the same lifting session is still next, nothing
scheduled for a later session lands early, and hold streaks, rep targets and weights are untouched.
History lists the day as "Pull-ups only". Tick one set of anything else and Finish is the usual
finish, as is **Finish anyway** on the pull-ups question. Pull-ups count toward the set total at the
bottom of Today like everything else.

The order still protects the heavy days while the cycle lines up with the week: Working Sets, which
has OHP at working weight (bench in Block B), is the last session before Tuesday and OHP Focus (Bench
Focus) the first after it, so at least Tuesday falls between them. A missed day shifts that
alignment; if it puts Working Sets and the Focus day after it on consecutive days, jumping the
pointer in Settings puts it back.

The fourth day is called Working Sets because it is the only one with no top set: every lift is at
working weight. Sessions logged under its old names, OHP Volume and Bench Volume, keep them in the
history.

**Progression can be paused — the main program and the pull-up ladder separately.** Pausing the
main program keeps days coming round in order but stops the week turning over, so the S1 wave stays
on the same week and the progression scheme offers nothing: no rep pushes, threshold bumps, hold
increases or monthly bumps, and hold streaks wait where they are. Offers to save a weight you actually
lifted still come, since that number is yours. Pausing the ladder holds it on its current day,
neither advancing nor backing off, though ladder rest days still pass. Either pause is marked on
Today, so it can't be left on by accident.

**Nothing is applied silently.** Completing a day produces *proposals* (rep pushes, threshold weight
bumps, hold increases, monthly S1 base bumps) that you accept or decline individually. Declining
loses nothing: a declined suggestion is re-offered the next time it's earned.

**Weights are suggestions, not fixtures.** Each card shows a persistent suggested weight × reps.
Type anything over it; a reset chip restores the suggestion. Where Settings has no weight, the
suggestion falls back to the last weight logged for that exact slot shape (so a heavy RDL triple and
its lighter 8s keep separate memories). Logging something different offers to save it — which means
the program can be run entirely from the gym floor without opening Settings.

**Tell it what weights you own and it says what to load.** Settings → My weights takes the bar, how
many pairs of each plate, and which dumbbells. Today then draws the bar for every barbell
lift, in competition plate colours, with what to change from what's on the bar already. Until
something is entered, nothing about the program changes. Afterwards:

- A suggestion lands on the closest weight that can be loaded, and the card offers the one either
  side. Only the suggestion bends: the stored weight and the S1 wave keep the program's own numbers,
  so a week that can only be loaded nearby doesn't drag the rest of the wave with it. Lifting the
  substitute is not offered as a new weight to save.
- Loads are found by working out every total the plates can make (`src/engine/plates.ts`), not by
  taking the biggest plate that fits, which misses loads once pairs are limited.
- A threshold jump goes to the next dumbbell you own. On the heaviest one there is no jump, so reps
  carry on climbing, exactly as if the weight were held.
- Entering weights mid-session moves the boxes still sitting on a suggestion. Ticked sets and
  anything typed stay put.

**The workout screen is two layouts of one session.** On a phone it is *Two bars*: the screen is split
in half, the white half is the bar to lift, and tapping it logs the set and lights the other. A lift
on its own takes the bigger half, and the smaller one shows what to set up next. On a computer it is
*Whole day*: every set in a table, typed over in place, with Enter ticking the set and moving to the
next. Both show the bar as it should look once loaded, with the numbers printed on the plates, and
say one thing about it at most: what to swap, what to wait for, or that the weight can't be made.
Undo takes back the last set ticked, and a lift's name (or pencil) opens the rest of it: − and + that
stop only at weights you can load, its superset partner, its notes, and what to plan for later.

**The old screen is archived, not gone.** Settings → Workout screen → Classic brings back the cards, on
that device only. Both screens write the same draft, so switching mid-workout keeps every ticked set.
Classic does straight sets only. It lives in `src/views/classic/` with nothing else depending on it,
so retiring it is deleting that folder, the switch, and the card styles in `index.css`. Until then
Plain mode and Windows 98 still use it.

**Any two exercises can be a superset.** The lift with a top set goes first: A top, B A B A B A. With no
top set it's whichever has more sets, so they alternate for as long as possible. Block B starts out
with the pairs it is actually trained in (`DEFAULT_SUPERSETS`); Block A has none until they're picked.
Pairs are remembered per session, and they change order only: sets, reps and progression are the same
either way.

With a second bar in My weights, a pair of barbell lifts is loaded on both. The two loads are worked
out together, because they draw on one set of plates: a suggestion is never a pair of weights that
needs the same 45s twice. The lift pulled from the floor goes on bar 2, leaving the rack to the
other, and the bars can be swapped. A top set has every plate to itself, since the other lift hasn't
started; when that means the second bar has to wait, its half says so.

**Farmer carries alternate direction, and each set says which way.** Set 1 goes clockwise and every
set after it turns the other way, so the same shoulder isn't on the inside of every lap. Which way a
set goes is derived from the set number rather than remembered: four sets means every session already
comes out level at two turns each way, so carrying a direction between sessions would add a field to
sync and migrate in order to answer a question the set number already answers. This is the app's own
cue rather than a rule from `program_spec.md`.

**The screen stays awake on Today.** A phone propped against a rack locks itself somewhere between
sets, and unlocking it with chalky hands to tick a box is friction worth removing. Today holds a
screen wake lock for as long as it's the tab you're on. Leaving it releases the lock, and so does the
browser whenever the page is hidden — locking the phone, taking a call — so it's re-taken on the way
back. Where the API isn't there (older iOS, any origin that isn't HTTPS) nothing changes.

**Your data lives on the server, not in the browser.** D1 is the system of
record; `localStorage` is a cache so the app opens instantly and keeps working
with no signal in a gym. Clearing it costs nothing — the next load re-fetches.
Writes update the cache immediately and push in the background, holding changes
when offline and draining them on reconnect. A version number on every write
means a device with stale data gets a conflict prompt instead of silently
overwriting a newer session.

The mid-session draft (the half-filled sets you're typing) is deliberately
local-only and never synced.

**Login** is one passphrase, held in Cloudflare's encrypted env — never in the
database, never in the bundle. It mints a token that lasts a year and renews
itself past the halfway mark, so you log in once per device. Rotating
`TOKEN_SIGNING_KEY` invalidates every token, which is the revocation path.

## Deploying

One-time setup:

1. `npx wrangler login`
2. `npx wrangler d1 create workout-tracker` — put the returned id into `wrangler.toml`
3. `npm run db:remote` to create the table
4. Create a Pages project pointed at this repo. Build command `npm run build`, output directory `dist`
5. In the Pages project, bind the D1 database as `DB`, and add two encrypted variables:
   `APP_PASSPHRASE` (your passphrase) and `TOKEN_SIGNING_KEY` (`openssl rand -hex 32`)

After that, pushing to `main` deploys. For local work, `.dev.vars` holds the same
two variables and is gitignored.

## Not implemented

Trends/charts (spec §6.5), hosting and offline PWA support, and the items the spec defers in §8
(ab rollouts replacing planks, rotational core work). Push-ups are deliberately out of scope —
tracked elsewhere. The FPP ladder covers maxes of 3–12; above that the source document switches to
15RM/25RM patterns with faster rep drop-off, which aren't specced here.
