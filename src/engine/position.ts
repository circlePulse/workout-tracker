/**
 * Where the program is, and where finishing sessions takes it. Counted in
 * sessions, never in dates.
 */

import { DAY_SEQUENCE, dayTitle } from './program'
import type { BlockId, ChangeSchedule, DayLabel, ProgramState, SessionLog } from './types'

/** How a session in progress is matched to the day it belongs to. */
export function draftKey(p: Pick<Position, 'block' | 'month' | 'week'>, label: DayLabel): string {
  return `${p.block}-${p.month}-${p.week}-${label}`
}

export function currentDayLabel(state: ProgramState): DayLabel {
  return DAY_SEQUENCE[state.dayIx]
}

export interface Position {
  block: BlockId
  month: number
  week: number
  dayIx: number
}

export function advancePosition(p: Position): Position & { monthRolled: boolean; blockSwitched: boolean } {
  let { block, month, week, dayIx } = p
  let monthRolled = false
  let blockSwitched = false
  dayIx += 1
  if (dayIx >= DAY_SEQUENCE.length) {
    dayIx = 0
    week += 1
    if (week > 4) {
      week = 1
      month += 1
      if (month > 4) {
        // Block transition: Month 4 done → other block, Month 1.
        month = 1
        block = block === 'A' ? 'B' : 'A'
        blockSwitched = true
      } else {
        monthRolled = true
      }
    }
  }
  return { block, month, week, dayIx, monthRolled, blockSwitched }
}

/**
 * Where finishing today's session takes the program. With the main program
 * paused the day still moves on, but the week does not: the last day of the
 * cycle wraps back to the first day of the same week, so the S1 wave and
 * everything keyed to the week stays where it is for as long as the pause does.
 */
export function stepPosition(state: ProgramState): Position & { monthRolled: boolean; blockSwitched: boolean } {
  if (!state.mainPaused) return advancePosition(state)
  return {
    block: state.block,
    month: state.month,
    week: state.week,
    dayIx: (state.dayIx + 1) % DAY_SEQUENCE.length,
    monthRolled: false,
    blockSwitched: false,
  }
}

/**
 * The options offered when a suggestion is accepted. "Now" is the historical
 * behaviour and stays the default; the rest exist because a change landing
 * mid-week can leave a week logged at two different targets.
 */
export const SCHEDULE_OPTIONS: { value: ChangeSchedule; label: string }[] = [
  { value: 'now', label: 'Immediately' },
  { value: 'next-week', label: 'Start of next week' },
  { value: 'next-month', label: 'Start of next month' },
  { value: 'same-day-next-week', label: 'Next week, same day' },
  { value: 'same-day-next-month', label: 'Next month, same day' },
]

/**
 * The same options for an edit made mid-session. "Immediately" is replaced by
 * "next session": the point of editing from a card is to change what the
 * program suggests later without touching the workout in front of you.
 */
export const FUTURE_SCHEDULE_OPTIONS: { value: ChangeSchedule; label: string }[] = [
  { value: 'next-session', label: 'Next session' },
  ...SCHEDULE_OPTIONS.slice(1),
]

const WEEK_DAYS = DAY_SEQUENCE.length

const MONTH_DAYS = WEEK_DAYS * 4

// Two blocks' worth of days: far enough that the search below always settles.
const SEARCH_LIMIT = MONTH_DAYS * 4 * 2

/**
 * Where a schedule lands, counted in sessions rather than dates — the program
 * advances a day only when one is completed, so "next week" is counted in
 * sessions, however long they take to happen.
 */
export function resolveSchedule(
  from: Position,
  schedule: ChangeSchedule,
): { steps: number; due: Position } {
  const pos = (p: Position): Position => ({ block: p.block, month: p.month, week: p.week, dayIx: p.dayIx })
  if (schedule === 'now') return { steps: 0, due: pos(from) }

  // A week is one pass through DAY_SEQUENCE and a month is four of those, so
  // "same day" is a fixed stride; the boundary options search for the day.
  const stride =
    schedule === 'next-session'
      ? 1
      : schedule === 'same-day-next-week'
        ? WEEK_DAYS
        : schedule === 'same-day-next-month'
          ? MONTH_DAYS
          : null

  let p: Position = pos(from)
  let steps = 0
  while (steps < SEARCH_LIMIT) {
    p = pos(advancePosition(p))
    steps += 1
    if (stride !== null) {
      if (steps === stride) break
    } else if (schedule === 'next-week' ? p.dayIx === 0 : p.week === 1 && p.dayIx === 0) {
      break
    }
  }
  return { steps, due: p }
}

/**
 * What a logged session was. Sessions name themselves from the day they were
 * logged. Older ones are named from their label, which is right for every label
 * except FRI: it was the Arms day before it was pull-ups only, so a Friday with
 * any lifting in it was an Arms session.
 */
export function sessionTitle(session: SessionLog): string {
  if (session.title) return session.title
  if (session.dayLabel === 'FRI' && session.exercises.some((e) => e.kind !== 'fpp')) return 'Arms'
  return dayTitle(session.block, session.dayLabel)
}

/** e.g. "Month 2 · Week 1 · Day 1" — what a pending change is waiting for. */
export function describeDue(due: Position): string {
  return `Month ${due.month} · Week ${due.week} · Day ${due.dayIx + 1}`
}

export function samePosition(a: Position, b: Position): boolean {
  return a.block === b.block && a.month === b.month && a.week === b.week && a.dayIx === b.dayIx
}
