import { describe, expect, it } from 'vitest'
import {
  applyPendingNow,
  cancelPending,
  completeDay,
  currentDayLabel,
  defaultState,
  getPrescription,
  proposeChanges,
  pendingNotesFor,
  pendingValueOf,
  resolveSchedule,
  scheduleChange,
  updatePending,
} from './engine'
import { fieldsFor } from '../views/EditExerciseDialog'
import { DAY_SEQUENCE } from './program'
import type { DayLabel, LoggedExercise, ProgramState } from './types'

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

const dayIxOf = (label: DayLabel): number => DAY_SEQUENCE.indexOf(label)

/** Completes days as prescribed until the program is sitting on `label`. */
function advanceTo(state: ProgramState, label: DayLabel): ProgramState {
  let s = state
  for (let i = 0; i <= DAY_SEQUENCE.length * 2; i++) {
    if (currentDayLabel(s) === label) return s
    s = completeDay(s, asPrescribed(s), [])
  }
  throw new Error(`never reached ${label}`)
}

/** One full pass through the sequence, from wherever the program is sitting. */
function completeCycle(state: ProgramState): ProgramState {
  let s = state
  for (let i = 0; i < DAY_SEQUENCE.length - 1; i++) s = completeDay(s, asPrescribed(s), [])
  return s
}

describe('resolveSchedule (calendar-free)', () => {
  const at = (week: number, label: DayLabel) => ({ block: 'A' as const, month: 1, week, dayIx: dayIxOf(label) })

  it('counts a week as one pass through the day sequence', () => {
    // Tuesday of week 1 → Tuesday of week 2 is the whole sequence.
    expect(resolveSchedule(at(1, 'TUE'), 'next-week')).toMatchObject({
      steps: DAY_SEQUENCE.length,
      due: { week: 2, dayIx: 0 },
    })
    // From the last position in the cycle it is the very next session.
    expect(resolveSchedule(at(1, 'SUN'), 'next-week')).toMatchObject({ steps: 1, due: { week: 2, dayIx: 0 } })
  })

  it('lands the same position a week or a month on', () => {
    expect(resolveSchedule(at(1, 'THU'), 'same-day-next-week')).toMatchObject({
      steps: DAY_SEQUENCE.length,
      due: { week: 2, dayIx: dayIxOf('THU') },
    })
    expect(resolveSchedule(at(2, 'SAT'), 'same-day-next-month')).toMatchObject({
      steps: DAY_SEQUENCE.length * 4,
      due: { month: 2, week: 2, dayIx: dayIxOf('SAT') },
    })
  })

  it('finds the first day of the next month from anywhere in this one', () => {
    expect(resolveSchedule(at(3, 'THU'), 'next-month')).toMatchObject({
      due: { month: 2, week: 1, dayIx: 0 },
    })
  })

  it('carries the block transition past Month 4', () => {
    expect(resolveSchedule({ block: 'A', month: 4, week: 4, dayIx: dayIxOf('SAT') }, 'next-week')).toMatchObject({
      due: { block: 'B', month: 1, week: 1, dayIx: 0 },
    })
  })

  it('is a no-op for "now"', () => {
    expect(resolveSchedule(at(2, 'THU'), 'now')).toEqual({ steps: 0, due: at(2, 'THU') })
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

    // Nothing changes on the way round the rest of the cycle.
    while (currentDayLabel(s) !== 'TUE') {
      expect(topReps(s)).toBe(12)
      s = completeDay(s, asPrescribed(s), [])
    }
    expect(currentDayLabel(s)).toBe('TUE')
    expect(s.week).toBe(2)
    expect(topReps(s)).toBe(13)
    expect(s.pending).toHaveLength(0)
  })

  it('shows the new target in the prescription the day it lands', () => {
    let s = pushDay()
    s = completeDay(s, asPrescribed(s), { 'push:lateral-raises': 'next-week' })
    s = completeCycle(s)
    const lat = getPrescription(s).exercises.find((e) => e.id === 'lateral-raises')!
    expect(lat.sets.map((x) => x.reps)).toEqual([13, 13, 13, 13]) // landed, on the week that repeats
  })

  it('does not re-offer a suggestion already queued unchanged', () => {
    let s = pushDay()
    s = completeDay(s, asPrescribed(s), { 'push:lateral-raises': 'same-day-next-month' })
    // Come back around, past the week that repeats, with the same work logged.
    s = completeCycle(completeDay(completeCycle(s), [], []))
    expect(getPrescription(s).exercises.find((e) => e.id === 'lateral-raises')!.pushReps).toBe(true)
    const ids = proposeChanges(s, asPrescribed(s)).map((p) => p.id)
    expect(ids).not.toContain('push:lateral-raises')
  })

  it('re-offers it when the session earns something different', () => {
    let s = pushDay()
    s = completeDay(s, asPrescribed(s), { 'push:lateral-raises': 'same-day-next-month' })
    s = completeCycle(completeDay(completeCycle(s), [], []))
    // Raised by hand since, so the push now earns more than the queued one.
    s.accessories['lateral-raises'].topReps = 15
    const logged = asPrescribed(s)
    const p = proposeChanges(s, logged).find((x) => x.id === 'push:lateral-raises')
    expect(p?.label).toContain('16')
    // Accepting replaces the queued copy rather than stacking a second one.
    const next = completeDay(s, logged, { 'push:lateral-raises': 'now' })
    expect(topReps(next)).toBe(16)
    expect(next.pending!.filter((c) => c.id === 'push:lateral-raises')).toHaveLength(0)
  })

  it('spends a hold streak when the bump is deferred, so it is not earned twice', () => {
    let s = defaultState('A')
    s.holds['plank'].cleanStreak = 3
    s = advanceTo(s, 'THU')
    s = completeDay(s, asPrescribed(s), { 'hold:plank': 'next-month' }) // 4th clean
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
    s = completeCycle(s)
    // The position it was waiting for is long gone, so the session count is
    // what lands it: one full cycle from where it was accepted.
    expect(topReps(s)).toBe(13)
    expect(s.pending).toHaveLength(0)
  })

  it('counts sessions, not days, so a paused program still lands it', () => {
    let s = pushDay()
    s = completeDay(s, asPrescribed(s), { 'push:lateral-raises': 'same-day-next-week' })
    const due = s.pending![0].dueSeq
    expect(due).toBe(s.seq! + DAY_SEQUENCE.length - 1) // one cycle on, 1 already logged
  })
})

describe('editing a movement from its card', () => {
  it('leaves today alone and lands on the next session', () => {
    const s = pushDay()
    const before = getPrescription(s).exercises.find((e) => e.id === 'lateral-raises')!
    const edited = scheduleChange(s, {
      id: 'w:lateral-raises',
      label: 'Lateral Raises: working weight 15 → 20',
      effect: { target: 'accessory', id: 'lateral-raises', weight: 20 },
      schedule: 'next-session',
    })
    // Today is untouched: same weight on the card, nothing applied yet.
    const after = getPrescription(edited).exercises.find((e) => e.id === 'lateral-raises')!
    expect(after.sets[0].weight).toBe(before.sets[0].weight)
    expect(edited.accessories['lateral-raises'].weight).toBe(15)
    expect(edited.pending).toHaveLength(1)

    const next = completeDay(edited, asPrescribed(edited), [])
    expect(next.accessories['lateral-raises'].weight).toBe(20)
    expect(next.pending).toHaveLength(0)
  })

  it('can be held back further than the next session', () => {
    const s = scheduleChange(pushDay(), {
      id: 'w:S2:OHP',
      label: 'OHP: S2 weight 75 → 80',
      effect: { target: 'barbell', id: 'OHP', field: 'S2', value: 80 },
      schedule: 'next-month',
    })
    expect(s.pending![0].due).toMatchObject({ month: 2, week: 1, dayIx: 0 })
    expect(s.barbell['OHP'].s2).toBeUndefined()
  })

  it('is replaced when the same field is edited again', () => {
    let s = scheduleChange(pushDay(), {
      id: 'push:lateral-raises',
      label: 'Lateral Raises: top-set reps 12 → 14',
      effect: { target: 'accessory', id: 'lateral-raises', topReps: 14 },
      schedule: 'next-week',
    })
    s = scheduleChange(s, {
      id: 'push:lateral-raises',
      label: 'Lateral Raises: top-set reps 12 → 16',
      effect: { target: 'accessory', id: 'lateral-raises', topReps: 16 },
      schedule: 'next-week',
    })
    expect(s.pending).toHaveLength(1)
    expect(s.pending![0].effect).toMatchObject({ topReps: 16 })
  })

  it('offers the fields that movement actually stores', () => {
    const s = pushDay()
    const of = (id: string) => {
      const ex = getPrescription(s).exercises.find((e) => e.id === id)!
      return fieldsFor(s, ex).map((f) => f.label)
    }
    expect(of('lateral-raises')).toEqual(['Working weight', 'Top-set reps'])
    // Barbell reps come from the block table, so only the weight is editable.
    expect(of('OHP')).toEqual(['S1 base'])
  })

  it('writes an S1 edit to the wave base the program reads', () => {
    const s = pushDay()
    const ex = getPrescription(s).exercises.find((e) => e.id === 'OHP' && e.type === 'S1')!
    const [weight] = fieldsFor(s, ex)
    expect(weight.id).toBe('w:S1:OHP')
    expect(weight.effect(120)).toEqual({ target: 'barbell', id: 'OHP', field: 'S1', value: 120 })
  })
})

describe('flagging queued edits in Settings', () => {
  const edit = (s: ProgramState, over: Partial<Parameters<typeof scheduleChange>[1]> = {}) =>
    scheduleChange(s, {
      id: 'w:S2:OHP',
      label: 'OHP: S2 weight 75 → 80',
      effect: { target: 'barbell', id: 'OHP', field: 'S2', value: 80 },
      schedule: 'next-month',
      ...over,
    })

  it('reports what a queued edit changes and when', () => {
    const [note] = pendingNotesFor(edit(pushDay()), 'barbell', 'OHP')
    expect(note.what).toBe('S2 → 80')
    expect(note.when).toBe('Month 2 · Week 1 · Day 1')
  })

  it('leaves out the progression scheme running itself', () => {
    // A rep push is the program doing its job; flagging every one would bury
    // the number you actually chose.
    const s = completeDay(pushDay(), asPrescribed(pushDay()), {
      'push:lateral-raises': 'next-month',
    })
    expect(s.pending).toHaveLength(1)
    expect(s.pending![0].manual).toBeFalsy()
    expect(pendingNotesFor(s, 'accessory', 'lateral-raises')).toHaveLength(0)
  })

  it('counts a weight you lifted and confirmed as yours', () => {
    // Rows stored at 85, logged at 75, suggestion accepted. That 75 came from
    // you, not from the progression scheme, so it gets flagged.
    let s = pushDay()
    s.barbell['Barbell Row'].s2 = 85
    s = advanceTo(s, 'THU') // the next day that runs rows
    const logged = asPrescribed(s).map((e) =>
      e.id === 'Barbell Row' && e.type === 'S2'
        ? { ...e, sets: e.sets.map((set) => ({ ...set, weight: 75 })) }
        : e,
    )
    const proposal = proposeChanges(s, logged).find((p) => p.id === 'w:S2:Barbell Row')
    expect(proposal?.kind).toBe('weight-update')

    const next = completeDay(s, logged, { 'w:S2:Barbell Row': 'next-month' })
    expect(next.pending![0].manual).toBe(true)
    const [note] = pendingNotesFor(next, 'barbell', 'Barbell Row')
    expect(note.what).toBe('S2 → 75')
    // and the stored weight is untouched until it lands
    expect(next.barbell['Barbell Row'].s2).toBe(85)
  })

  it('does not flag a threshold bump, which is the scheme, not you', () => {
    let s = pushDay()
    s.accessories['lateral-raises'].topReps = 19 // one push from the threshold
    const next = completeDay(s, asPrescribed(s), { 'threshold:lateral-raises': 'next-month' })
    expect(next.pending![0].id).toBe('threshold:lateral-raises')
    expect(next.pending![0].manual).toBeFalsy()
    expect(pendingNotesFor(next, 'accessory', 'lateral-raises')).toHaveLength(0)
  })

  it('only reports the movement asked about', () => {
    const s = edit(pushDay())
    expect(pendingNotesFor(s, 'barbell', 'Deadlift')).toHaveLength(0)
    expect(pendingNotesFor(s, 'accessory', 'OHP')).toHaveLength(0)
  })

  it('names the rep scheme for a per-scheme weight', () => {
    const s = scheduleChange(pushDay(), {
      id: 'w:slot:RDL:MAINT:8',
      label: 'RDL: save the ×8 weight 185 → 195',
      effect: { target: 'barbell', id: 'RDL', field: 'slot', slotKey: 'MAINT:8', value: 195 },
      schedule: 'next-session',
    })
    expect(pendingNotesFor(s, 'barbell', 'RDL')[0].what).toBe('MAINT ×8 → 195')
  })

  it('describes accessory and hold edits in their own terms', () => {
    let s = scheduleChange(pushDay(), {
      id: 'push:curls',
      label: 'Regular Curls: top-set reps 8 → 11',
      effect: { target: 'accessory', id: 'curls', topReps: 11 },
      schedule: 'next-week',
    })
    s = scheduleChange(s, {
      id: 'hold:plank',
      label: 'Plank: top set 30s → 45s',
      effect: { target: 'hold', id: 'plank', topSeconds: 45 },
      schedule: 'next-week',
    })
    expect(pendingNotesFor(s, 'accessory', 'curls')[0].what).toBe('Top reps → 11')
    expect(pendingNotesFor(s, 'hold', 'plank')[0].what).toBe('Top set → 45s')
  })

  it('lists several edits on one movement soonest first', () => {
    let s = edit(pushDay(), { schedule: 'next-month' })
    s = scheduleChange(s, {
      id: 'w:S1:OHP',
      label: 'OHP: S1 base 95 → 100',
      effect: { target: 'barbell', id: 'OHP', field: 'S1', value: 100 },
      schedule: 'next-session',
    })
    expect(pendingNotesFor(s, 'barbell', 'OHP').map((n) => n.what)).toEqual([
      'S1 base → 100',
      'S2 → 80',
    ])
  })
})

describe('revisiting a queued change', () => {
  const queued = () => {
    const s = pushDay()
    s.barbell['OHP'].s2 = 75 // what the program has stored today
    return scheduleChange(s, {
      id: 'w:S2:OHP',
      label: 'OHP: S2 75 → 80',
      effect: { target: 'barbell', id: 'OHP', field: 'S2', value: 80 },
      schedule: 'next-month',
    })
  }

  it('changes the number without disturbing the date', () => {
    const s = updatePending(queued(), 'w:S2:OHP', { value: 90 })
    const [c] = s.pending!
    expect(pendingValueOf(c.effect)).toBe(90)
    expect(c.due).toMatchObject({ month: 2, week: 1, dayIx: 0 })
    expect(c.manual).toBe(true) // still yours
  })

  it('changes the date without disturbing the number', () => {
    const s = updatePending(queued(), 'w:S2:OHP', { schedule: 'next-session' })
    const [c] = s.pending!
    expect(pendingValueOf(c.effect)).toBe(80)
    expect(c.dueSeq).toBe((queued().seq ?? 0) + 1)
  })

  it('rewrites the label, so it never names a value that is not landing', () => {
    const s = updatePending(queued(), 'w:S2:OHP', { value: 90 })
    expect(s.pending![0].label).toBe('OHP: S2 75 → 90')
  })

  it('leaves other queued changes alone', () => {
    let s = queued()
    s = scheduleChange(s, {
      id: 'hold:plank',
      label: 'Plank: top set 30s → 45s',
      effect: { target: 'hold', id: 'plank', topSeconds: 45 },
      schedule: 'next-week',
    })
    const after = updatePending(s, 'w:S2:OHP', { value: 90 })
    expect(after.pending!.find((c) => c.id === 'hold:plank')!.effect).toMatchObject({
      topSeconds: 45,
    })
  })

  it('applies nothing to the program until it comes due', () => {
    const s = updatePending(queued(), 'w:S2:OHP', { value: 90 })
    expect(s.barbell['OHP'].s2).toBe(75) // untouched until it lands
  })
})
