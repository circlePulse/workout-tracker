/**
 * Which stored weight each set reads, and how to read and write it.
 */

import { S1_WEEKLY_JUMP, hasMultipleSchemes, schemesFor, slotKeyFor } from './program'
import type { BlockId, LoggedExercise, ProgramState, SetType } from './types'

export function s1Weight(base: number | undefined, week: number, step = S1_WEEKLY_JUMP): number | null {
  if (base === undefined || base <= 0) return null
  return base + step * (week - 1)
}

export function s1TargetRpe(week: number): number {
  return 5 + week // Week 1 = 6 ... Week 4 = 9
}

export interface WeightField {
  exercise: string
  type: SetType
  /** Set only when the role needs splitting; absent means the field is the role's single weight. */
  slotKey?: string
  reps?: number
  label: string
}

/**
 * The weight inputs a block actually needs, in first-appearance order. A role
 * run at one rep scheme gets a single field; a role run at several gets one per
 * scheme, so Block A's bench offers a weight for its doubles and another for
 * its fours instead of pretending they're the same lift.
 */
export function weightFieldsFor(block: BlockId): { exercise: string; fields: WeightField[] }[] {
  const { order, map } = schemesFor(block)
  const typeOrder: SetType[] = ['S1', 'S2', 'MAINT']
  return order.map((exercise) => {
    const byType = map.get(exercise)!
    const fields: WeightField[] = []
    for (const type of typeOrder) {
      const schemes = byType.get(type)
      if (!schemes) continue
      // S1 is computed from its wave base, so it never splits by scheme.
      if (type === 'S1') {
        fields.push({ exercise, type, label: 'S1 base' })
        continue
      }
      const base = type === 'S2' ? 'S2' : 'Maint'
      const repsList = [...schemes].sort((a, b) => a - b)
      if (repsList.length === 1) {
        fields.push({ exercise, type, label: base })
        continue
      }
      for (const reps of repsList) {
        fields.push({ exercise, type, slotKey: slotKeyFor(type, reps), reps, label: `${base} ×${reps}` })
      }
    }
    return { exercise, fields }
  })
}

/**
 * Reads the weight behind a field. A scheme-specific field falls back to the
 * role's weight, so an existing single number pre-fills both halves after a
 * role splits rather than leaving blanks.
 */
export function readWeight(state: ProgramState, exercise: string, field: WeightField): number | undefined {
  const w = state.barbell[exercise] ?? {}
  if (field.type === 'S1') return w.s1Base
  const roleWeight = field.type === 'S2' ? w.s2 : w.maint
  if (field.slotKey) return w.slots?.[field.slotKey] ?? roleWeight
  return roleWeight
}

/** Mutates — callers clone first. */
export function writeWeight(
  state: ProgramState,
  exercise: string,
  field: WeightField,
  value: number | undefined,
): void {
  const w = (state.barbell[exercise] ??= {})
  if (field.type === 'S1') {
    w.s1Base = value
    return
  }
  if (field.slotKey) {
    const slots = { ...(w.slots ?? {}) }
    if (value === undefined) delete slots[field.slotKey]
    else slots[field.slotKey] = value
    w.slots = slots
    return
  }
  if (field.type === 'S2') w.s2 = value
  else w.maint = value
}

/** Every weight field across both blocks, so settings can edit anything regardless of the active block. */
export function allWeightFields(): { exercise: string; fields: WeightField[] }[] {
  const merged = new Map<string, WeightField[]>()
  const order: string[] = []
  for (const block of ['A', 'B'] as BlockId[]) {
    for (const { exercise, fields } of weightFieldsFor(block)) {
      if (!merged.has(exercise)) {
        merged.set(exercise, [])
        order.push(exercise)
      }
      const existing = merged.get(exercise)!
      for (const field of fields) {
        const duplicate = existing.some((f) => f.type === field.type && f.slotKey === field.slotKey)
        if (!duplicate) existing.push(field)
      }
    }
  }
  const typeRank: Record<SetType, number> = { S1: 0, S2: 1, MAINT: 2 }
  for (const [, fields] of merged) {
    // A role can be single-scheme in one block and split in the other; drop the
    // unsplit field so the same weight isn't editable in two contradictory ways.
    const split = new Set(fields.filter((f) => f.slotKey).map((f) => f.type))
    const kept = fields.filter((f) => f.slotKey || !split.has(f.type))
    // Merging block by block leaves the order dependent on which block saw the
    // lift first; sort so every row reads S1, S2, then maintenance.
    kept.sort((a, b) => typeRank[a.type] - typeRank[b.type] || (a.reps ?? 0) - (b.reps ?? 0))
    fields.length = 0
    fields.push(...kept)
  }
  return order.map((exercise) => ({ exercise, fields: merged.get(exercise)! }))
}

/**
 * Which rep scheme a logged exercise belongs to. The reps typed in stood in for
 * this once, so an RDL 8 that stopped at 7 was offered as a new ×7 weight that
 * nothing reads, and an OHP 4 that stopped at 3 overwrote the weight for the 3s.
 * Older sessions only have the typed reps to go by.
 */
export function slotRepsOf(entry: LoggedExercise): number | undefined {
  return entry.plannedReps ?? entry.sets[0]?.reps
}

/**
 * Which stored weight a slot on today's card reads from. Mirrors the branching
 * completeDay uses, so an edit made from a card writes exactly the field the
 * program will look at when that slot next comes round.
 */
export function weightFieldForSlot(
  block: BlockId,
  exercise: string,
  type: SetType,
  reps: number | undefined,
): WeightField {
  if (type === 'S1') return { exercise, type: 'S1', label: 'S1 base' }
  if (reps !== undefined && hasMultipleSchemes(block, exercise, type)) {
    return { exercise, type, reps, slotKey: slotKeyFor(type, reps), label: `${type} ×${reps}` }
  }
  return { exercise, type, label: type === 'S2' ? 'S2' : 'Maintenance' }
}
