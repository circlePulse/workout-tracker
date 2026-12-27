/**
 * Changes to the program: writing one, or holding it until it's due.
 */

import { s1StepOf } from './progression'
import { describeDue, resolveSchedule, samePosition } from './position'
import { accessoryDef, holdDef } from './program'
import type { ChangeEffect, ChangeSchedule, PendingChange, ProgramState } from './types'

/** Writes an effect into a state. Values are absolute, so this is idempotent. */
export function applyEffect(state: ProgramState, effect: ChangeEffect): void {
  if (effect.target === 'accessory') {
    const st = state.accessories[effect.id]
    if (!st) return
    if (effect.weight !== undefined) st.weight = effect.weight
    if (effect.topReps !== undefined) st.topReps = effect.topReps
    return
  }
  if (effect.target === 'hold') {
    const st = state.holds[effect.id]
    if (st) st.topSeconds = effect.topSeconds
    return
  }
  const w = (state.barbell[effect.id] ??= {})
  if (effect.field === 'slot') w.slots = { ...(w.slots ?? {}), [effect.slotKey]: effect.value }
  else if (effect.field === 'S1') {
    // Pin the jump first: moving the base must not quietly change how fast it climbs.
    if (w.s1Base) w.s1Step = s1StepOf(w)
    w.s1Base = effect.value
  } else if (effect.field === 'step') w.s1Step = effect.value
  else if (effect.field === 'S2') w.s2 = effect.value
  else w.maint = effect.value
}

/**
 * Applies every scheduled change the program has now reached, and returns what
 * is still waiting.
 *
 * Two ways to come due, because the pointer can be moved by hand in Settings.
 * The position match is what fires on the normal path — landing on the exact
 * day the change was queued for. The session count is the backstop: it only
 * ever climbs, so a change can never be stranded by a jump past its position,
 * it just lands on the session it would have landed on anyway.
 */
export function releaseDue(state: ProgramState): PendingChange[] {
  const waiting: PendingChange[] = []
  for (const change of state.pending ?? []) {
    if ((state.seq ?? 0) >= change.dueSeq || samePosition(state, change.due)) applyEffect(state, change.effect)
    else waiting.push(change)
  }
  return waiting
}

/**
 * Queues a change the user wrote themselves rather than one the program
 * suggested. Shares the proposal id space on purpose: a suggestion for the
 * same field supersedes a manual edit and vice versa, so the most recent
 * decision is the one that lands.
 */
export function scheduleChange(
  state: ProgramState,
  change: { id: string; label: string; effect: ChangeEffect; schedule: ChangeSchedule },
): ProgramState {
  const next = structuredClone(state)
  next.pending = (next.pending ?? []).filter((c) => c.id !== change.id)
  if (change.schedule === 'now') {
    applyEffect(next, change.effect)
    return next
  }
  const { steps, due } = resolveSchedule(state, change.schedule)
  next.pending.push({
    id: change.id,
    label: change.label,
    schedule: change.schedule,
    due,
    dueSeq: (state.seq ?? 0) + steps,
    // Yours, not the program's — this is what Settings flags.
    manual: true,
    effect: change.effect,
  })
  return next
}

/**
 * What a queued change will do to one row in Settings.
 *
 * Read off the effect rather than the stored label: the label is a sentence
 * written when you accepted it ("Squat: S2 weight 155 → 185"), which is right
 * for a list of changes and far too long to sit under a row of inputs.
 */
export interface PendingNote {
  change: PendingChange
  /** The field and its new value, e.g. "S2 → 185" or "Top set → 45s". */
  what: string
  /** Where it lands, e.g. "Month 2 · Week 1 · Day 1". */
  when: string
}

function describeEffect(effect: ChangeEffect): string {
  if (effect.target === 'hold') return `Top set → ${effect.topSeconds}s`
  if (effect.target === 'accessory') {
    const parts: string[] = []
    if (effect.weight !== undefined) parts.push(`Weight → ${effect.weight}`)
    if (effect.topReps !== undefined) parts.push(`Top reps → ${effect.topReps}`)
    return parts.join(' · ')
  }
  if (effect.field === 'slot') {
    // slotKey is `${type}:${reps}` — the rep scheme is what makes it its own slot.
    const [type, reps] = effect.slotKey.split(':')
    return `${type} ×${reps} → ${effect.value}`
  }
  if (effect.field === 'step') return `Weekly jump → ${effect.value}`
  return `${effect.field === 'S1' ? 'S1 base' : effect.field === 'S2' ? 'S2' : 'Maintenance'} → ${effect.value}`
}

/**
 * The changes you queued by hand against one movement, soonest first. Changes
 * the program suggested are left out on purpose — see PendingChange.manual.
 */
export function pendingNotesFor(
  state: ProgramState,
  target: ChangeEffect['target'],
  id: string,
): PendingNote[] {
  return (state.pending ?? [])
    .filter((c) => c.manual && c.effect.target === target && c.effect.id === id)
    .sort((a, b) => a.dueSeq - b.dueSeq)
    .map((change) => ({
      change,
      what: describeEffect(change.effect),
      when: describeDue(change.due),
    }))
}

/** The number a queued change will write, so a dialog can edit it. */
export function pendingValueOf(effect: ChangeEffect): number | undefined {
  if (effect.target === 'hold') return effect.topSeconds
  if (effect.target === 'accessory') return effect.weight ?? effect.topReps
  return effect.value
}

/** The same change carrying a different number. */
export function withPendingValue(effect: ChangeEffect, value: number): ChangeEffect {
  if (effect.target === 'hold') return { ...effect, topSeconds: value }
  if (effect.target === 'accessory') {
    // Whichever field this change was carrying; a pencil edit only ever sets one.
    return effect.weight !== undefined ? { ...effect, weight: value } : { ...effect, topReps: value }
  }
  return { ...effect, value }
}

/** What the program has stored for whatever an effect targets, right now. */
function storedValueFor(state: ProgramState, effect: ChangeEffect): number | undefined {
  if (effect.target === 'hold') return state.holds[effect.id]?.topSeconds
  if (effect.target === 'accessory') {
    const st = state.accessories[effect.id]
    if (!st) return undefined
    return effect.weight !== undefined ? (st.weight > 0 ? st.weight : undefined) : st.topReps
  }
  const w = state.barbell[effect.id]
  if (!w) return undefined
  if (effect.field === 'slot') return w.slots?.[effect.slotKey]
  if (effect.field === 'S1') return w.s1Base
  if (effect.field === 'step') return s1StepOf(w)
  if (effect.field === 'S2') return w.s2
  return w.maint
}

/** The sentence a change is listed under, e.g. "OHP: S2 120 → 130". */
export function describeChange(state: ProgramState, effect: ChangeEffect): string {
  const from = storedValueFor(state, effect) ?? '—'
  if (effect.target === 'hold') {
    return `${holdDef(effect.id)?.name ?? effect.id}: top set ${from}s → ${effect.topSeconds}s`
  }
  if (effect.target === 'accessory') {
    const name = accessoryDef(effect.id)?.name ?? effect.id
    const what = effect.weight !== undefined ? 'working weight' : 'top-set reps'
    return `${name}: ${what} ${from} → ${pendingValueOf(effect)}`
  }
  return `${effect.id}: ${describeEffect(effect).replace(' → ', ` ${from} → `)}`
}

/**
 * Rewrites a queued change — a different number, a different date, or both.
 *
 * The date is recomputed from where the program is *now*, not from where it was
 * when the change was first queued, so "next month" means next month as of the
 * edit. The label is regenerated too, since the old one names a value that may
 * no longer be the one landing.
 */
export function updatePending(
  state: ProgramState,
  id: string,
  edit: { value?: number; schedule?: ChangeSchedule },
): ProgramState {
  const next = structuredClone(state)
  next.pending = (next.pending ?? []).map((c) => {
    if (c.id !== id) return c
    const effect = edit.value === undefined ? c.effect : withPendingValue(c.effect, edit.value)
    const schedule = edit.schedule ?? c.schedule
    const { steps, due } = resolveSchedule(state, schedule)
    return {
      ...c,
      effect,
      schedule,
      due,
      dueSeq: (state.seq ?? 0) + steps,
      label: describeChange(state, effect),
    }
  })
  return next
}

/** Drops a scheduled change without applying it. */
export function cancelPending(state: ProgramState, id: string): ProgramState {
  const next = structuredClone(state)
  next.pending = (next.pending ?? []).filter((c) => c.id !== id)
  return next
}

/** Applies a scheduled change ahead of its date. */
export function applyPendingNow(state: ProgramState, id: string): ProgramState {
  const next = structuredClone(state)
  for (const change of next.pending ?? []) {
    if (change.id === id) applyEffect(next, change.effect)
  }
  next.pending = (next.pending ?? []).filter((c) => c.id !== id)
  return next
}
