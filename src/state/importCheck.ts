import { SCHEDULE_VERSION, getPrescription, normalizeState } from '../engine/engine'
import { DAY_SEQUENCE } from '../engine/program'
import type { ProgramState } from '../engine/types'

type Loose = Record<string, unknown>
const isObject = (v: unknown): v is Loose => typeof v === 'object' && v !== null && !Array.isArray(v)
const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const isNumberOrAbsent = (v: unknown) => v === undefined || v === null || isNumber(v)
const listOf = (v: unknown, ok: (item: unknown) => boolean) => v === undefined || (Array.isArray(v) && v.every(ok))

const isLogged = (ex: unknown) =>
  isObject(ex) &&
  typeof ex.id === 'string' &&
  Array.isArray(ex.sets) &&
  ex.sets.every((s) => isObject(s) && [s.weight, s.reps, s.seconds].every(isNumberOrAbsent))

/**
 * Turns a backup file into a program, or says what is wrong with it.
 *
 * An import replaces everything, on every device. A file that was only checked
 * for having the right three fields could be saved to the server and then crash
 * the app each time it opened, with no screen left to fix it from.
 */
export function programFrom(text: string): ProgramState {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    throw new Error('This file is damaged or isn’t a backup.')
  }
  if (!isObject(raw) || !raw.block || !raw.barbell || !raw.accessories) {
    throw new Error('This isn’t a Workout Tracker backup.')
  }
  const damaged = (what: string) => new Error(`This backup is damaged: ${what}.`)

  if (raw.block !== 'A' && raw.block !== 'B') throw damaged('it names a block that doesn’t exist')
  if (isNumber(raw.scheduleVersion) && raw.scheduleVersion > SCHEDULE_VERSION) {
    throw new Error('This backup is from a newer version of the app. Reload the page and try again.')
  }
  for (const [value, most] of [[raw.month, 4], [raw.week, 4]]) {
    if (!Number.isInteger(value) || (value as number) < 1 || (value as number) > (most as number)) {
      throw damaged('its place in the program is wrong')
    }
  }
  if (!Number.isInteger(raw.dayIx) || (raw.dayIx as number) < 0) throw damaged('its place in the program is wrong')
  if (!isObject(raw.barbell) || !Object.values(raw.barbell).every(isObject)) throw damaged('the barbell weights are unreadable')
  if (
    !isObject(raw.accessories) ||
    !Object.values(raw.accessories).every((a) => isObject(a) && [a.weight, a.topReps, a.increment].every(isNumber))
  ) {
    throw damaged('the accessory weights are unreadable')
  }
  if (raw.holds !== undefined && !(isObject(raw.holds) && Object.values(raw.holds).every((h) => isObject(h) && isNumber(h.topSeconds)))) {
    throw damaged('the holds are unreadable')
  }
  if (!listOf(raw.history, (s) => isObject(s) && isNumber(s.ts) && Array.isArray(s.exercises) && s.exercises.every(isLogged))) {
    throw damaged('the history is unreadable')
  }
  if (
    !listOf(raw.fppLog, (s) => isObject(s) && isNumber(s.ts)) ||
    !listOf(raw.fppLadderLog, (s) => isObject(s) && isNumber(s.ts) && Array.isArray(s.reps))
  ) {
    throw damaged('the pull-up log is unreadable')
  }
  if (!listOf(raw.pending, (c) => isObject(c) && isObject(c.due) && isObject(c.effect))) {
    throw damaged('the scheduled changes are unreadable')
  }
  if (raw.draft && !(isObject(raw.draft) && Array.isArray(raw.draft.exercises) && raw.draft.exercises.every(isLogged))) {
    throw damaged('the workout in progress is unreadable')
  }

  // Whatever the checks above don't know to look for: every session the program
  // can reach has to come out, not just the one it is on.
  try {
    const state = normalizeState(raw as unknown as ProgramState)
    if (!DAY_SEQUENCE[state.dayIx]) throw new Error('no such day')
    for (const block of ['A', 'B'] as const) {
      for (let dayIx = 0; dayIx < DAY_SEQUENCE.length; dayIx++) getPrescription({ ...state, block, dayIx })
    }
    return state
  } catch {
    throw damaged('some of the program is missing')
  }
}

/** What a copy holds, for choosing between two. */
export function describeCopy(state: ProgramState | null): string {
  if (!state) return 'Nothing. It was erased.'
  const n = state.history.length
  const last = state.history[n - 1]
  const ticked =
    (state.draft?.exercises ?? []).reduce((sum, ex) => sum + ex.sets.filter((s) => s.done).length, 0) +
    Object.values(state.draft?.rungs ?? {}).filter(Boolean).length +
    (state.draft?.singles ?? 0)
  return [
    `${n} finished session${n === 1 ? '' : 's'}`,
    last && `last on ${new Date(last.ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`,
    ticked > 0 && `${ticked} set${ticked === 1 ? '' : 's'} ticked in the workout under way`,
  ]
    .filter(Boolean)
    .join(', ')
}

/** The copy with more training in it, or null when they can't be told apart. */
export function furtherAlong(mine: ProgramState, server: ProgramState | null): 'mine' | 'server' | null {
  if (!server) return null
  const gap = mine.history.length - server.history.length
  return gap === 0 ? null : gap > 0 ? 'mine' : 'server'
}
