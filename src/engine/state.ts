/**
 * The stored program: a new one, and old saves brought up to date.
 */

import { ACCESSORIES, BARBELL_EXERCISES, DAY_SEQUENCE, HOLDS, S1_WEEKLY_JUMP } from './program'
import { advancePosition, draftKey } from './position'
import type { BlockId, DayLabel, ProgramState } from './types'
import type { Position } from './position'

export function defaultState(block: BlockId): ProgramState {
  const barbell: ProgramState['barbell'] = {}
  for (const ex of BARBELL_EXERCISES) barbell[ex] = {}
  const accessories: ProgramState['accessories'] = {}
  for (const a of ACCESSORIES) {
    accessories[a.id] = { weight: 0, topReps: a.resetTopReps, increment: 5 }
  }
  const holds: ProgramState['holds'] = {}
  for (const h of HOLDS) holds[h.id] = { topSeconds: 30, cleanStreak: 0 }
  return {
    block,
    month: 1,
    week: 1,
    dayIx: 0,
    barbell,
    accessories,
    holds,
    fpp: { mode: 'singles', goal: 5, day: 1, startDay: 1 },
    fppLog: [],
    fppLadderLog: [],
    draft: null,
    pending: [],
    seq: 0,
    // Stamped from the start, so the next change to the cycle knows what shape
    // this program was written against rather than having to guess.
    scheduleVersion: SCHEDULE_VERSION,
    sizedJumps: true,
    accent: 'signal',
    plain: false,
    history: [],
  }
}

/**
 * Holds briefly kept a target per day it ran on, keyed `id:DAY`. That turned out
 * to be solving a problem that hadn't actually come up, so they are back to one
 * target each — and a program saved in between needs folding back down.
 *
 * The two days are collapsed to the longer of them: they were seeded from the
 * same number and will almost always still match, and where they don't, keeping
 * the higher one never quietly takes away time already earned.
 */
function foldPerDayHolds(raw: ProgramState['holds'] | undefined): ProgramState['holds'] {
  if (!raw) return {}
  const out: ProgramState['holds'] = {}
  for (const [key, st] of Object.entries(raw)) {
    const id = key.split(':')[0]
    const prev = out[id]
    out[id] = prev
      ? {
          topSeconds: Math.max(prev.topSeconds, st.topSeconds),
          cleanStreak: Math.max(prev.cleanStreak, st.cleanStreak),
        }
      : { ...st }
  }
  for (const h of HOLDS) out[h.id] ??= { topSeconds: 30, cleanStreak: 0 }
  return out
}

// Fills in fields added after a state was saved, so old exports keep loading.
/**
 * Every shape the day sequence has had, by the version a program records.
 * Absent (version 1) is the original five days; 2 was seven positions with the
 * rest days in them; 3 was five again, rest on the calendar and Friday as the
 * pull-ups day; 4 is the four lifting days, with pull-ups-only days taken
 * whenever they happen rather than in a slot of their own.
 */
const SEQUENCE_BY_VERSION: Record<number, DayLabel[]> = {
  1: ['TUE', 'THU', 'FRI', 'SAT', 'SUN'],
  2: ['TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN', 'MON'],
  3: ['TUE', 'THU', 'FRI', 'SAT', 'SUN'],
  4: DAY_SEQUENCE,
}

export const SCHEDULE_VERSION = 4

/**
 * Re-reads a stored position through the sequence it was written against.
 *
 * A bare index means nothing on its own once the sequence changes shape — a 1
 * was Thursday, then the Wednesday rest day, and is Thursday again — so the
 * position is translated through its label, which is why the labels were
 * never renamed.
 *
 * A position that no longer exists moves forward to the next one that does,
 * in the order it was written against: sitting on the Wednesday rest day means
 * Thursday is next. Monday's rest day closed the week, so sitting on it means
 * the start of the next week, which can roll the month with it. That is the one
 * case where moving costs something — a month rolled here was not rolled by
 * finishing a day, so the monthly S1 bump that finishing it would have offered
 * is not offered. It is still there to make in Settings.
 */
function liftPosition(p: Position, from: DayLabel[]): Position {
  const keep = (dayIx: number): Position => ({ block: p.block, month: p.month, week: p.week, dayIx })
  if (p.dayIx < 0 || p.dayIx >= from.length) return keep(0)
  for (let j = p.dayIx; j < from.length; j++) {
    const at = DAY_SEQUENCE.indexOf(from[j])
    if (at >= 0) return keep(at)
  }
  const { block, month, week, dayIx } = advancePosition(keep(DAY_SEQUENCE.length - 1))
  return { block, month, week, dayIx }
}

/**
 * Every lift climbed 5 a week before jumps were sized to it. A program saved
 * then keeps 5 until it accepts another, because sizing it on load would move
 * this week's top set without asking.
 */
function keepOldJumps(barbell: ProgramState['barbell'] | undefined): ProgramState['barbell'] {
  return Object.fromEntries(
    Object.entries(barbell ?? {}).map(([lift, w]) => [
      lift,
      w.s1Base && w.s1Step === undefined ? { ...w, s1Step: S1_WEEKLY_JUMP } : w,
    ]),
  )
}

export function normalizeState(raw: ProgramState): ProgramState {
  const base = defaultState(raw.block ?? 'A')
  // Done once, marked, and never repeated: a program already carrying the
  // current version is a position that has been moved, not one still to move.
  // A version this build has never heard of is left exactly as it is.
  const from = SEQUENCE_BY_VERSION[raw.scheduleVersion ?? 1]
  const lifting = raw.scheduleVersion !== SCHEDULE_VERSION && from !== undefined
  const move = (p: Position): Position => (lifting ? liftPosition(p, from) : p)
  const was: Position = {
    block: raw.block ?? 'A',
    month: raw.month ?? 1,
    week: raw.week ?? 1,
    dayIx: raw.dayIx ?? 0,
  }
  const here = move(was)
  // A session in progress on a position that stopped existing goes with the
  // program to where it lands — pull-ups already ticked on the old Friday slot
  // turn up on the next lifting day rather than vanishing. On a position that
  // still exists the key comes out the same, so this changes nothing.
  let draft = raw.draft ?? null
  const wasLabel = lifting ? from[was.dayIx] : undefined
  if (draft && wasLabel && draft.dayKey === draftKey(was, wasLabel)) {
    draft = { ...draft, dayKey: draftKey(here, DAY_SEQUENCE[here.dayIx]) }
  }
  return {
    ...raw,
    ...here,
    scheduleVersion: lifting ? SCHEDULE_VERSION : raw.scheduleVersion,
    holds: foldPerDayHolds(raw.holds),
    barbell: raw.sizedJumps ? raw.barbell : keepOldJumps(raw.barbell),
    sizedJumps: true,
    fpp: { ...base.fpp, ...(raw.fpp ?? {}) },
    fppLog: raw.fppLog ?? [],
    fppLadderLog: raw.fppLadderLog ?? [],
    draft,
    // A queued change names the position it comes due at, so it moves with
    // everything else. Its dueSeq is a count of completed sessions rather than
    // a position, so it is left as it was.
    pending: (raw.pending ?? []).map((c) => (lifting ? { ...c, due: move(c.due) } : c)),
    // Programs saved before scheduling existed get a counter that matches the
    // sessions they have already logged, so a change scheduled now lands right.
    seq: raw.seq ?? raw.history?.length ?? 0,
    accent: raw.accent ?? 'signal',
    plain: raw.plain ?? false,
    mainPaused: raw.mainPaused ?? false,
    history: raw.history ?? [],
  }
}
