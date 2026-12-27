# Working on this repo

A personal workout tracker, used live in the gym by the person who owns it. The README has the overview
and is loaded here:

@README.md

Read these when the task touches them:

- `docs/program.md`: the training program and its reasons. Read before changing `src/engine/` or
  giving training advice.
- `docs/design.md`: how the app behaves, and what was already tried and dropped. Read before changing
  or proposing any screen.
- `docs/status.md`: what's on trial, known problems, and open questions. Read when picking up work.

## Rules

- **Merging to `main` deploys to the live app in about a minute.** Don't merge without the owner's
  go-ahead for that change. Work on a branch from the latest `main`, and never push to `main`.
- **Assume a workout is in progress when it ships.** Ticked sets and typed numbers must survive. If the
  day's exercises or the stored data change, test with a session saved by the old version.
- **This repo is public.** Never commit personal details: body measurements, working weights, rep
  maxes, injuries, exported data, or secrets. Use made-up numbers in tests and examples.
- **A question gets an answer, not a change.** Build only when asked to.
- **Ask about training facts instead of guessing**, such as how a session is really done. List the
  actual exercises and sets in the question, so it can be answered without looking them up.
- **Show a new screen before building it.** For more than a small tweak, make a few different versions as
  working HTML pages, for phone and computer, that can be switched between and tapped through. Use real
  sessions with example weights, and recommend one. Don't use a design canvas.
- **When feedback says a screen is confusing or repetitive, take things out.** Rearranging the same
  content has already failed once.
- **Keep the docs true in the same change.** New rules go in `docs/program.md`, new behaviour in
  `docs/design.md`, and anything unsettled in `docs/status.md`.

## Before calling work done

1. `npm run typecheck`, `npm test` and `npm run build` all pass.
2. For anything visible, run it in a browser at phone width (390px, and 320px for tight layouts) and
   at 1280px. Use it, don't just look: tick, undo, reload, finish the day.
3. Say plainly what was and wasn't checked. Browser tests here are not a real iPhone.

## Code

- The engine (`src/engine/`) is pure: no React, no storage, no clock. Rules go there, with tests.
- Session labels (`TUE`, `THU`, `SAT`, `SUN`) are identifiers, not weekdays. Never rename or delete a
  label or an exercise id, because the saved history is keyed by them.
- Changes to stored data need handling in `normalizeState`, and changes to the order of sessions need a
  new `SCHEDULE_VERSION`.
- Comments and commit messages say why, and what was tried before, rather than what the code does.
