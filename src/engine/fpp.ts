// Fighter Pull-up Program — Pavel, "The Fighter Pullup" (© 2004, 2007 Power by
// Pavel, Inc.). Encodes the printed 3RM and 5RM Russian Pullup Program tables.
//
// This is a different animal from greased singles: the
// first rung of each ladder is an all-out set, not a fresh single. The two modes
// are switched by hand in Settings.

import type { FppState, FppTable, ProgramState } from './types'

export const FPP_MIN_MAX = 3
export const FPP_MAX_SUPPORTED = 12
export const FPP_CYCLE_DAYS = 6 // five ladder days + one rest day
export const FPP_RUN_DAYS = 30 // five cycles — the doc's "intended for four weeks"

// The 3RM table is transcribed verbatim. Its shape is irregular: Days 1 and 2
// are identical in the source, and the ladder grows from four rungs to five in
// the second cycle. Do not "tidy" this — it is what the document prints.
export const TABLE_3RM: (number[] | 'off')[] = [
  [3, 2, 1, 1], // Day 1
  [3, 2, 1, 1], // Day 2 — identical to Day 1 in the source
  [3, 2, 2, 1], // Day 3
  [3, 3, 2, 1], // Day 4
  [4, 3, 2, 1], // Day 5
  'off', // Day 6
  [4, 3, 2, 1, 1], // Day 7
  [4, 3, 2, 2, 1], // Day 8
  [4, 3, 3, 2, 1], // Day 9
  [4, 4, 3, 2, 1], // Day 10
  [5, 4, 3, 2, 1], // Day 11
  'off', // Day 12 — "now you are ready to move up to the 5RM program"
]

export const TABLE_3RM_DAYS = TABLE_3RM.length

// The 5RM table is perfectly regular, so it is generated rather than transcribed.
// fpp.test.ts pins this against all 30 printed days.
//
// Each 6-day cycle raises the top rung by one. Day 1 of a cycle is a straight
// descending ladder; each following day adds a rep to the last set, then the set
// before that, and so on — so on day n, the final (n-1) sets each carry +1.
export function ladder5RM(day: number): number[] | 'off' {
  const cycle = Math.floor((day - 1) / FPP_CYCLE_DAYS)
  const n = ((day - 1) % FPP_CYCLE_DAYS) + 1
  if (n === FPP_CYCLE_DAYS) return 'off'
  const top = 5 + cycle
  return Array.from({ length: 5 }, (_, i) => top - i + (i >= FPP_CYCLE_DAYS - n ? 1 : 0))
}

export function ladderFor(table: FppTable, day: number): number[] | 'off' {
  if (table === '3RM') return TABLE_3RM[day - 1] ?? 'off'
  return ladder5RM(day)
}

// "If you can already do between 6 and 12 reps start the program with the first
// day your PR shows up" — max 6 → Day 7, max 8 → Day 19. Each cycle lifts the
// top rung by one, so the start day is a straight linear map.
export function programFor(max: number): { table: FppTable; day: number } {
  if (max <= FPP_MIN_MAX) return { table: '3RM', day: 1 }
  if (max === 4) return { table: '3RM', day: 5 } // first day a 4 tops the ladder
  return { table: '5RM', day: 1 + (max - 5) * FPP_CYCLE_DAYS }
}

export function startLadder(state: ProgramState, max: number): ProgramState {
  const capped = Math.min(Math.max(max, FPP_MIN_MAX), FPP_MAX_SUPPORTED)
  const { table, day } = programFor(capped)
  const next = structuredClone(state)
  next.fpp = { ...next.fpp, mode: 'ladder', max: capped, table, day, startDay: day }
  return next
}

export function setFppMode(state: ProgramState, mode: 'singles' | 'ladder'): ProgramState {
  const next = structuredClone(state)
  next.fpp.mode = mode
  // Switching to the ladder with nothing programmed yet would render a card
  // with no rungs on it. Start at the floor so there is always a day to do; the
  // max is editable right below the toggle.
  if (mode === 'ladder' && !next.fpp.table) {
    return startLadder(next, next.fpp.max ?? FPP_MIN_MAX)
  }
  return next
}

export function todaysLadder(fpp: FppState): number[] | 'off' | null {
  if (!fpp.table) return null
  return ladderFor(fpp.table, fpp.day)
}

/**
 * The day's pull-ups as sets, so they count in the session total with
 * everything else rather than sitting beside it.
 *
 * A ladder rung is a set. In singles mode each single is one, up to the day's
 * goal — extras beyond it are logged but don't make the day more than
 * complete. A ladder rest day, a finished run waiting on a retest, or a ladder
 * with no table yet has nothing to do, so it contributes nothing either way.
 */
export function pullUpSets(
  fpp: FppState,
  rungs: Record<number, boolean>,
  singles: number,
): { done: number; total: number } {
  if (fpp.mode === 'singles') {
    const total = Math.max(0, fpp.goal)
    return { done: Math.min(Math.max(0, singles), total), total }
  }
  if (isRunComplete(fpp)) return { done: 0, total: 0 }
  const ladder = todaysLadder(fpp)
  if (!Array.isArray(ladder)) return { done: 0, total: 0 }
  return { done: ladder.filter((_, i) => rungs[i]).length, total: ladder.length }
}

// The 3RM table graduates to the 5RM program; the 5RM table runs five cycles
// before the doc's "take two or three days off and then test yourself".
export function isRunComplete(fpp: FppState): boolean {
  if (!fpp.table) return false
  if (fpp.table === '3RM') return fpp.day > TABLE_3RM_DAYS
  return fpp.day - fpp.startDay >= FPP_RUN_DAYS
}

export function cyclesDone(fpp: FppState): number {
  // Backing off can land before the day the run started on.
  return Math.max(0, Math.floor((fpp.day - fpp.startDay) / FPP_CYCLE_DAYS))
}

// Logs the day (rest days log an empty ladder) and steps the counter. The FPP
// day is independent of the barbell sequence — pull-ups run every day, including
// the untracked Mon/Wed rest days.
export function completeFppDay(state: ProgramState, reps: number[], ts = Date.now()): ProgramState {
  const next = structuredClone(state)
  if (next.fpp.table) {
    next.fppLadderLog.push({ ts, table: next.fpp.table, day: next.fpp.day, reps })
  }
  next.fpp.day += 1
  return next
}

// "If you run into a snag with this routine, back off a week and build up again."
export function backOffWeek(state: ProgramState): ProgramState {
  const next = structuredClone(state)
  next.fpp.day = Math.max(1, next.fpp.day - FPP_CYCLE_DAYS)
  return next
}

// After the 3RM run: "now you are ready to move up to the 5RM program."
export function graduateTo5RM(state: ProgramState): ProgramState {
  const next = structuredClone(state)
  next.fpp = { ...next.fpp, table: '5RM', day: 1, startDay: 1, max: 5 }
  return next
}
