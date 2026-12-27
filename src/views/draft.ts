import { isRunComplete, pullUpSets, todaysLadder } from '../engine/fpp'
import type { LoggedExercise, LoggedSet, PrescribedExercise, PrescribedSet, ProgramState } from '../engine/types'

/**
 * The session in progress, as numbers in boxes. Shared by both workout screens,
 * which is what lets you change from one to the other halfway through.
 */

export function draftFrom(exercises: PrescribedExercise[]): LoggedExercise[] {
  return exercises.map((ex) => ({
    kind: ex.kind,
    id: ex.id,
    type: ex.type,
    // Merging a saved draft starts from here too, so a session that was under
    // way before this was recorded picks it up.
    ...(ex.kind === 'barbell' ? { plannedReps: ex.sets[0]?.reps } : {}),
    sets: ex.sets.map((s) => ({
      weight: s.weight ?? undefined,
      reps: s.reps,
      seconds: s.seconds,
      done: false,
    })),
  }))
}

/** Any field the user left blank falls back to what was suggested. */
export function fillBlanks(set: LoggedSet, suggested: PrescribedSet | undefined): LoggedSet {
  if (!suggested) return set
  return {
    ...set,
    weight: set.weight ?? suggested.weight ?? undefined,
    reps: set.reps ?? suggested.reps,
    seconds: set.seconds ?? suggested.seconds,
  }
}

export function sameAsSuggested(logged: LoggedSet, suggested: PrescribedSet): boolean {
  return (
    (logged.weight ?? null) === suggested.weight &&
    logged.reps === suggested.reps &&
    logged.seconds === suggested.seconds
  )
}

/**
 * Reconciles the saved draft with today's prescription.
 *
 * What you typed wins outright, blanks included. Falling back to the suggested
 * number per field is what made these boxes feel like they enforced a minimum:
 * clearing one put the suggestion straight back in, so deleting the last digit
 * of a 12 you wanted to make a 9 bounced the 12 back at you. A blank box is a
 * legitimate state while you type; it's resolved against the suggestion when
 * the set is checked off (fillBlanks), not on every keystroke.
 */
export function mergeDraft(saved: LoggedExercise[], exercises: PrescribedExercise[]): LoggedExercise[] {
  const fresh = draftFrom(exercises)
  // Matched by what an exercise is rather than where it sits. Matching by
  // position meant that taking one exercise out of a day, or adding one, threw
  // away every set already ticked in a session that was under way.
  const keyOf = (ex: LoggedExercise) => `${ex.kind}:${ex.id}:${ex.type ?? ''}`
  const waiting = new Map<string, LoggedExercise[]>()
  for (const ex of saved) waiting.set(keyOf(ex), [...(waiting.get(keyOf(ex)) ?? []), ex])
  return fresh.map((ex) => {
    const savedEx = waiting.get(keyOf(ex))?.shift()
    // A shape mismatch means the prescription moved on — start that one over.
    if (!savedEx || savedEx.sets.length !== ex.sets.length) return ex
    return { ...ex, sets: savedEx.sets }
  })
}

/** The ladder as a logged entry, so it rides along with everything else. */
export function ladderEntry(state: ProgramState, rungs: Record<number, boolean>): LoggedExercise[] {
  // A finished run has no rungs on its card, so there is nothing to log.
  if (state.fpp.mode !== 'ladder' || !state.fpp.table || isRunComplete(state.fpp)) return []
  const ladder = todaysLadder(state.fpp)
  return [
    {
      kind: 'fpp',
      id: 'pull-ups',
      sets: (Array.isArray(ladder) ? ladder : []).map((reps, i) => ({ reps, done: !!rungs[i] })),
    },
  ]
}

/**
 * Pull-ups count as sets alongside everything else, so the total says what was
 * done whether the day turns out to be lifting or pull-ups only.
 */
export function countSets(
  state: ProgramState,
  draft: LoggedExercise[],
  rungs: Record<number, boolean>,
  singles: number,
): { done: number; total: number; pulls: { done: number; total: number } } {
  const pulls = pullUpSets(state.fpp, rungs, singles)
  return {
    done: draft.reduce((n, ex) => n + ex.sets.filter((s) => s.done).length, 0) + pulls.done,
    total: draft.reduce((n, ex) => n + ex.sets.length, 0) + pulls.total,
    pulls,
  }
}
