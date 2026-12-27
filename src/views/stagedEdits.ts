import type { ProgramState } from '../engine/types'

/**
 * What has been typed into Settings and not saved yet, by card and then by box.
 *
 * Kept as the edits alone, laid over whatever the program is now. It used to be
 * one edited copy of the whole program shared by every card, so one card's
 * Update saved the others' half-typed numbers, and any switch that saves at once
 * replaced the copy and threw typed numbers away.
 */
export type Edit = (s: ProgramState) => void
export type StagedEdits = Record<string, Record<string, Edit>>

export function stage(staged: StagedEdits, card: string, box: string, edit: Edit): StagedEdits {
  return { ...staged, [card]: { ...staged[card], [box]: edit } }
}

/** Forgets one box, so saving leaves its stored value alone. */
export function unstage(staged: StagedEdits, card: string, box: string): StagedEdits {
  const { [box]: _, ...rest } = staged[card] ?? {}
  return { ...staged, [card]: rest }
}

/** The program with one card's edits made, or every card's when none is named. */
export function withEdits(state: ProgramState, staged: StagedEdits, card?: string): ProgramState {
  const next = structuredClone(state)
  for (const edits of card === undefined ? Object.values(staged) : [staged[card] ?? {}]) {
    for (const edit of Object.values(edits)) edit(next)
  }
  return next
}
