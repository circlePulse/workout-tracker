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
| `npm run dev` | Vite dev server on :5173 |
| `npm test` | Vitest — the engine's rule coverage |
| `npm run build` | Type-check and production build |

## Layout

```
src/engine/    Pure rules. No React, no storage, no clock.
  program.ts     Static program data: block tables, accessory schemes, schedule
  engine.ts      Prescription, progression state machines, change proposals
  fpp.ts         Fighter Pull-up ladder (Pavel's 3RM/5RM tables)
  types.ts       Shared types
src/views/     React UI
src/state/     localStorage persistence, draft, JSON export/import
```

The engine is deliberately UI-free and deterministic: `getPrescription(state)` returns today's
prescription, `completeDay(state, logged, acceptedIds)` returns the next state. Everything is
covered by tests that pin the spec's tables verbatim.

## Design decisions worth knowing

**The program never reads the calendar.** Day labels (TUE/THU/FRI/SAT/SUN) are positions in a fixed
sequence, not real weekdays. Nothing advances until you complete a day, so skipping a week just
pauses the program. Timestamps on logs are for history display only — no rule depends on them.

**Nothing is applied silently.** Completing a day produces *proposals* (rep pushes, threshold weight
bumps, hold increases, monthly S1 base bumps) that you accept or decline individually. Declining
loses nothing: a declined suggestion is re-offered the next time it's earned.

**Weights are suggestions, not fixtures.** Each card shows a persistent suggested weight × reps.
Type anything over it; a reset chip restores the suggestion. Where Settings has no weight, the
suggestion falls back to the last weight logged for that exact slot shape (so a heavy RDL triple and
its lighter 8s keep separate memories). Logging something different offers to save it — which means
the program can be run entirely from the gym floor without opening Settings.

## Not implemented

Trends/charts (spec §6.5), hosting and offline PWA support, and the items the spec defers in §8
(ab rollouts replacing planks, rotational core work). Push-ups are deliberately out of scope —
tracked elsewhere. The FPP ladder covers maxes of 3–12; above that the source document switches to
15RM/25RM patterns with faster rep drop-off, which aren't specced here.
