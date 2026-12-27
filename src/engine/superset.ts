import { DAY_SEQUENCE, DEFAULT_SUPERSETS, FLOOR_LIFTS } from './program'
import { onSecondBar } from './plates'
import type { BlockId, DayLabel, Equipment, PrescribedExercise, ProgramState, SupersetPair } from './types'

/**
 * Supersets: which exercises alternate, in what order their sets run, and which
 * bar each one is on. Pairs change the order of a session and what is loaded
 * when. They never change the sets, reps or progression themselves.
 */

/** Pairs belong to a session of a block, so each is remembered separately. */
export function sessionKey(block: BlockId, label: DayLabel): string {
  return `${block}:${label}`
}

const todaysKey = (state: ProgramState) => sessionKey(state.block, DAY_SEQUENCE[state.dayIx])

/** Today's pairs as chosen, or the ones the session starts out with. */
export function pairsFor(state: ProgramState): SupersetPair[] {
  const key = todaysKey(state)
  return state.supersets?.[key] ?? DEFAULT_SUPERSETS[key] ?? []
}

/** Replaces today's pairs, leaving every other session's alone. */
export function withPairs(state: ProgramState, pairs: SupersetPair[]): Record<string, SupersetPair[]> {
  return { ...state.supersets, [todaysKey(state)]: pairs }
}

export interface Step {
  exIx: number
  setIx: number
  /** A single heavier set that opens the lift. */
  top: boolean
}

/**
 * Whether an exercise is a lift's top set: one set, with more of the same lift
 * to come at a lighter weight. It covers S1 and also the heavy single sets the
 * maintenance lifts open with, because they are done the same way.
 */
export function isTopSet(exercises: PrescribedExercise[], exIx: number): boolean {
  const ex = exercises[exIx]
  return (
    ex.sets.length === 1 &&
    exercises.findIndex((e) => e.id === ex.id) === exIx &&
    exercises.some((e, i) => i > exIx && e.id === ex.id)
  )
}

/** One lift of a pair, with its sets in order. */
export interface Column {
  id: string
  steps: Step[]
}

/**
 * A pair as two columns to read across and then down, which is the order the
 * sets are done in: first, second, first, second, and whatever is left over.
 *
 * The lift with a top set goes first. That is all "A top set, then B A B A"
 * comes to, since the other lift then gets in before its next one. With no top
 * set, or one on each, it is the lift with more sets, so that they alternate for
 * as long as possible.
 */
export function supersetColumns(exercises: PrescribedExercise[], pair: SupersetPair): [Column, Column] {
  const column = (id: string): Column => ({
    id,
    steps: exercises.flatMap((ex, exIx) =>
      ex.id === id ? ex.sets.map((_, setIx) => ({ exIx, setIx, top: isTopSet(exercises, exIx) })) : [],
    ),
  })
  const [a, b] = [column(pair.a), column(pair.b)]
  const [topA, topB] = [a, b].map((c) => c.steps.some((st) => st.top))
  const bFirst = topA !== topB ? topB : b.steps.length > a.steps.length
  return bFirst ? [b, a] : [a, b]
}

/** The same pair as one list, in the order the sets are done. */
export function supersetSteps(exercises: PrescribedExercise[], pair: SupersetPair): Step[] {
  const [first, second] = supersetColumns(exercises, pair).map((c) => c.steps)
  return Array.from({ length: Math.max(first.length, second.length) }, (_, i) => [first[i], second[i]])
    .flat()
    .filter((st): st is Step => st !== undefined)
}

/** The pairs that really apply to a list of exercises: both there, neither used twice. */
export function activePairs(state: ProgramState, exercises: PrescribedExercise[]): SupersetPair[] {
  const free = new Set(exercises.map((ex) => ex.id))
  return pairsFor(state).filter((p) => {
    if (p.a === p.b || !free.has(p.a) || !free.has(p.b)) return false
    free.delete(p.a)
    free.delete(p.b)
    return true
  })
}

export function isBarbellPair(exercises: PrescribedExercise[], pair: SupersetPair): boolean {
  return [pair.a, pair.b].every((id) => exercises.some((ex) => ex.id === id && ex.kind === 'barbell'))
}

/**
 * Which bar a lift is on. Everything uses the first one except half of a barbell
 * pair. That half is the lift pulled from the floor when only one of them is,
 * since the other needs the rack, and otherwise the second of the two. Either
 * way it can be swapped.
 */
export function barOf(state: ProgramState, exercises: PrescribedExercise[], id: string): 1 | 2 {
  if (!state.equipment?.bar2) return 1
  const pair = activePairs(state, exercises).find((p) => p.a === id || p.b === id)
  if (!pair || !isBarbellPair(exercises, pair)) return 1
  const floorA = FLOOR_LIFTS.includes(pair.a)
  const floorB = FLOOR_LIFTS.includes(pair.b)
  const second = floorA && !floorB ? pair.a : pair.b
  return (id === second) !== !!pair.swapBars ? 2 : 1
}

/** The equipment list as seen from the bar a lift is on. */
export function equipmentOn(eq: Equipment, bar: 1 | 2): Equipment {
  return bar === 2 ? onSecondBar(eq) : eq
}
