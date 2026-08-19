import { describe, expect, it } from 'vitest'
import {
  applyPendingNow,
  cancelPending,
  completeDay,
  currentDayLabel,
  defaultState,
  getPrescription,
  proposeChanges,
  resolveSchedule,
} from './engine'
import { DAY_SEQUENCE } from './program'
import type { LoggedExercise, ProgramState } from './types'

function asPrescribed(state: ProgramState): LoggedExercise[] {
  return getPrescription(state).exercises.map((ex) => ({
    kind: ex.kind,
    id: ex.id,
    type: ex.type,
    sets: ex.sets.map((s) => ({
      weight: s.weight ?? undefined,
      reps: s.reps,
      seconds: s.seconds,
      done: true,
    })),
  }))
}

/** A Tuesday where the lateral raise top set earns its rep push. */
function pushDay(): ProgramState {
  const s = defaultState('A')
  s.accessories['lateral-raises'].weight = 15
  return s
}

const topReps = (s: ProgramState) => s.accessories['lateral-raises'].topReps

describe('resolveSchedule (§ calendar-free)', () => {
  const at = (week: number, dayIx: number) => ({ block: 'A' as const, month: 1, week, dayIx })

  it('counts a week as one pass through the day sequence', () => {
    // Tuesday of week 1 → Tuesday of week 2 is the whole sequence.
    expect(resolveSchedule(at(1, 0), 'next-week')).toMatchObject({
      steps: DAY_SEQUENCE.length,
      due: { week: 2, dayIx: 0 },
    })
    // From Sunday it is the very next session.
    expect(resolveSchedule(at(1, 4), 'next-week')).toMatchObject({ steps: 1, due: { week: 2, dayIx: 0 } })
  })

  it('lands the same weekday a week or a month on', () => {
    expect(resolveSchedule(at(1, 2), 'same-day-next-week')).toMatchObject({
      steps: 5,
      due: { week: 2, dayIx: 2 },
    })
    expect(resolveSchedule(at(2, 3), 'same-day-next-month')).toMatchObject({
      steps: 20,
      due: { month: 2, week: 2, dayIx: 3 },
    })
  })

  it('finds the first day of the next month from anywhere in this one', () => {
    expect(resolveSchedule(at(3, 2), 'next-month')).toMatchObject({
      due: { month: 2, week: 1, dayIx: 0 },
    })
  })

  it('carries the block transition past Month 4', () => {
    expect(resolveSchedule({ block: 'A', month: 4, week: 4, dayIx: 3 }, 'next-week')).toMatchObject({
      due: { block: 'B', month: 1, week: 1, dayIx: 0 },
    })
  })

  it('is a no-op for "now"', () => {
    expect(resolveSchedule(at(2, 1), 'now')).toEqual({ steps: 0, due: at(2, 1) })
  })
})

describe('scheduled changes', () => {
  it('applies immediately when asked to, exactly as before', () => {
    const s = pushDay()
    const next = completeDay(s, asPrescribed(s), { 'push:lateral-raises': 'now' })
    expect(topReps(next)).toBe(13)
    expect(next.pending).toHaveLength(0)
  })

  it('leaves the program untouched until a deferred change comes due', () => {
    let s = pushDay()
    s = completeDay(s, asPrescribed(s), { 'push:lateral-raises': 'next-week' })
    expect(topReps(s)).toBe(12) // still the old target
    expect(s.pending).toHaveLength(1)
    expect(s.pending![0]).toMatchObject({ schedule: 'next-week', due: { week: 2, dayIx: 0 } })

    // THU, FRI, SAT, SUN — nothing changes on the way there.
    for (let i = 0; i < 3; i++) {
      s = completeDay(s, asPrescribed(s), [])
      expect(topReps(s)).toBe(12)
    }
    s = completeDay(s, asPrescribed(s), []) // SUN done → week 2 TUE
    expect(currentDayLabel(s)).toBe('TUE')
    expect(s.week).toBe(2)
    expect(topReps(s)).toBe(13)
    expect(s.pending).toHaveLength(0)
  })

  it('shows the new target in the prescription the day it lands', () => {
    let s = pushDay()
    s = completeDay(s, asPrescribed(s), { 'push:lateral-raises': 'next-week' })
    for (let i = 0; i < 4; i++) s = completeDay(s, asPrescribed(s), [])
    const lat = getPrescription(s).exercises.find((e) => e.id === 'lateral-raises')!
    expect(lat.sets.map((x) => x.reps)).toEqual([14, 13, 12, 11]) // 13 earned, pushed to 14
  })

  it('does not re-offer a suggestion already queued unchanged', () => {
    let s = pushDay()
    s = completeDay(s, asPrescribed(s), { 'push:lateral-raises': 'same-day-next-month' })
    // Come back around to the next push day with the same work logged.
    for (let i = 0; i < 4; i++) s = completeDay(s, asPrescribed(s), [])
    const ids = proposeChanges(s, asPrescribed(s)).map((p) => p.id)
    expect(ids).not.toContain('push:lateral-raises')
  })

  it('re-offers it when the session earns something different', () => {
    let s = pushDay()
    s = completeDay(s, asPrescribed(s), { 'push:lateral-raises': 'same-day-next-month' })
    for (let i = 0; i < 4; i++) s = completeDay(s, asPrescribed(s), [])
    // A bigger top set than the queued change would apply.
    const logged = asPrescribed(s).map((e) =>
      e.id === 'lateral-raises'
        ? { ...e, sets: e.sets.map((set, i) => (i === 0 ? { ...set, reps: 16 } : set)) }
        : e,
    )
    const p = proposeChanges(s, logged).find((x) => x.id === 'push:lateral-raises')
    expect(p?.label).toContain('16')
    // Accepting replaces the queued copy rather than stacking a second one.
    const next = completeDay(s, logged, { 'push:lateral-raises': 'now' })
    expect(topReps(next)).toBe(16)
    expect(next.pending!.filter((c) => c.id === 'push:lateral-raises')).toHaveLength(0)
  })

  it('spends a hold streak when the bump is deferred, so it is not earned twice', () => {
    let s = defaultState('A')
    s.holds['plank'].cleanStreak = 1
    s = completeDay(s, asPrescribed(s), []) // TUE
    s = completeDay(s, asPrescribed(s), { 'hold:plank': 'next-month' }) // THU, 2nd clean
    expect(s.holds['plank'].topSeconds).toBe(30) // not yet
    expect(s.holds['plank'].cleanStreak).toBe(0) // but banked and spent
    expect(s.pending!.some((c) => c.id === 'hold:plank')).toBe(true)
  })

  it('can be applied early or discarded from Settings', () => {
    let s = pushDay()
    s = completeDay(s, asPrescribed(s), { 'push:lateral-raises': 'next-month' })
    expect(topReps(applyPendingNow(s, 'push:lateral-raises'))).toBe(13)
    expect(applyPendingNow(s, 'push:lateral-raises').pending).toHaveLength(0)
    expect(topReps(cancelPending(s, 'push:lateral-raises'))).toBe(12)
    expect(cancelPending(s, 'push:lateral-raises').pending).toHaveLength(0)
  })

  it('is never stranded by moving the pointer in Settings', () => {
    let s = pushDay()
    s = completeDay(s, asPrescribed(s), { 'push:lateral-raises': 'same-day-next-week' })
    // Jump the pointer clean past the position it was queued for.
    s = { ...s, month: 3, week: 1, dayIx: 0 }
    for (let i = 0; i < 4; i++) s = completeDay(s, asPrescribed(s), [])
    // The position it was waiting for is long gone, so the session count is
    // what lands it: five sessions from where it was accepted.
    expect(topReps(s)).toBe(13)
    expect(s.pending).toHaveLength(0)
  })

  it('counts sessions, not days, so a paused program still lands it', () => {
    let s = pushDay()
    s = completeDay(s, asPrescribed(s), { 'push:lateral-raises': 'same-day-next-week' })
    const due = s.pending![0].dueSeq
    expect(due).toBe(s.seq! + 4) // 5 sessions from acceptance, 1 already logged
  })
})
