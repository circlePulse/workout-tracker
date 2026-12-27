# Workout Tracker

A tracker for a two-block barbell strength program with accessories, timed holds and pull-ups. The app
knows the program's rules, so it says exactly what to do today, and finishing a session moves the
program on.

It runs on Cloudflare Pages behind a passphrase. The address is at the end of the latest
[deploy log](https://github.com/circlePulse/workout-tracker/actions/workflows/deploy.yml).

## Where everything is

| Document | What's in it |
|---|---|
| [docs/program.md](docs/program.md) | The training program: philosophy, every session, how each part progresses, and why it changed |
| [docs/design.md](docs/design.md) | The app: principles, how each part behaves, the look, and what was tried and dropped |
| [docs/status.md](docs/status.md) | What's on trial, known problems, open questions, and what isn't built |
| [CLAUDE.md](CLAUDE.md) | Instructions for Claude, loaded automatically in every session on this repo |

These files and the code are the whole record. No outside document is needed.

This repo is public, so personal training notes (rep maxes, working weights, injuries) are kept out of
it. They belong in the files of the Claude Project that works on it.

## In short

- **A session moves the program, not the calendar.** Four sessions make a week. Miss a day and it waits.
- **Nothing is applied silently.** Every increase is offered, and can be declined or scheduled.
- **Weights are suggestions**, fitted to the plates and dumbbells you own.
- **It is built for mid-set use.** Show what to do now, say it once, and never lose a tick.

## Running it

```bash
npm install
npm run dev
```

| Command | What it does |
|---|---|
| `npm run dev` | Vite dev server on :5173 (screens only, no API) |
| `npm run dev:full` | Build, then serve the app, API and a local database on :8788 |
| `npm test` | Vitest: the program's rules, and the workout session |
| `npm run typecheck` | Type-check the client and the Functions |
| `npm run build` | Type-check and production build |
| `npm run db:local` / `db:remote` | Apply `schema.sql` to the local / deployed database |

Anything touching login or sync needs `dev:full`, which runs the real Functions against a local SQLite
database. It needs no Cloudflare account, only a `.dev.vars` file (gitignored) holding
`APP_PASSPHRASE` and `TOKEN_SIGNING_KEY`. Run `npm run db:local` once first.

## Layout

```
src/engine/      Pure rules. No React, no storage, no clock.
  program.ts       The program as data: sessions, accessories, schedule, superset pairs
  engine.ts        The engine's front door: re-exports what screens and storage use
  prescription.ts  Today's session: exercises, sets and weights
  proposals.ts     What a finished session earned
  complete.ts      Finishing a day, and pull-ups-only days
  pending.ts       Applying changes, now or when they're due
  position.ts      Block, month, week and day, and what comes next
  weights.ts       Which stored weight each set reads
  state.ts         New programs, and bringing old saves up to date
  progression.ts   How the barbell lifts go up, stay put or come down
  fpp.ts           Fighter Pull-up ladder
  plates.ts        What your weights can make: loads, nearest fits, plate changes
  superset.ts      Which exercises alternate, in what order, and on which bar
  session.ts       A session as it's worked through: lifts, set order, what's on each bar
  lifts.ts         The history by lift: bests, lines, and sets in words
  trends.ts        Totals, and the geometry behind the charts
  testData.ts      The generated sample program
  types.ts         Shared types
src/views/       Screens: Today, Setup, Login, and the dialogs
  workout/         The workout screen: Two bars (phone) and Whole day (computer)
  progress/        Every lift's history and chart, and the session log
  settings/        My weights, Program, Lift numbers, App
  classic/         The previous workout screen, kept behind a switch
src/components/  Shared pieces and hooks
src/state/       api.ts (HTTP) · storage.ts (cache, device settings, export) ·
                 syncStore.ts (what gets sent and fetched, and when) · sync.ts (its React hook) ·
                 importCheck.ts (backups)
functions/       Cloudflare Pages Functions: the API, same origin as the app
  api/login.ts     Passphrase → long-lived token
  api/state.ts     Read, write and erase the program, with version checks
  _lib/auth.ts     Token issue and verify
schema.sql       One row holds the whole program
ui-samples.html  Early style studies the look was picked from
```

`getPrescription(state)` returns today's session, and `completeDay(state, logged, accepted)` returns the
next state. Both are pure, and the tests pin the program's tables.

## Deploying

Pushing to `main` deploys. `.github/workflows/deploy.yml` runs the type-check, tests and build first, then
ships to Cloudflare Pages, so a failing build never reaches the live app. It takes about a minute.
Pull requests run the same checks (`.github/workflows/check.yml`), so a failure shows before merging.

Setting it up from scratch:

1. `npx wrangler login`
2. `npx wrangler d1 create workout-tracker`, and put the returned id into `wrangler.toml`
3. `npm run db:remote` to create the table
4. Create a Cloudflare Pages project named `workout-tracker`
5. In the Pages project, bind the D1 database as `DB`, and add two encrypted variables: `APP_PASSPHRASE`
   (your passphrase) and `TOKEN_SIGNING_KEY` (`openssl rand -hex 32`)
6. In the GitHub repo, add the secrets `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`
