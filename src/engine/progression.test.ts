import { describe, expect, it } from 'vitest'
import { draftFrom, ladderEntry } from '../views/draft'
import {
  completeDay,
  defaultState,
  draftKey,
  finishNotes,
  getPrescription,
  normalizeState,
  proposeChanges,
  scheduleChange,
} from './engine'
import { cyclesDone } from './fpp'
import { DAY_SEQUENCE } from './program'
import { outcomeOf, s1StepOf, stepFor } from './progression'
import { prSeries } from './trends'
import type { DayLabel, LoggedExercise, LoggedSet, PrescribedExercise, ProgramState, SetType } from './types'

type Change = (ex: PrescribedExercise, set: LoggedSet, i: number) => Partial<LoggedSet>

/** Today done as prescribed, bar whatever `change` says otherwise. */
function log(s: ProgramState, change: Change = () => ({})): LoggedExercise[] {
  const rx = getPrescription(s).exercises
  return draftFrom(rx).map((e, ix) => ({
    ...e,
    sets: e.sets.map((set, i) => ({ ...set, done: true, ...change(rx[ix], set, i) })),
  }))
}

const only =
  (id: string, type: SetType, change: Partial<LoggedSet>): Change =>
  (ex) =>
    ex.id === id && ex.type === type ? change : {}

/** Block B with made-up weights. */
function blockB(at: Partial<ProgramState> = {}): ProgramState {
  const s = defaultState('B')
  s.barbell = {
    'Bench Press': { s1Base: 185, s2: 165 },
    Squat: { s1Base: 245, s2: 215 },
    'Zercher Squat': { s2: 135 },
    'Barbell Row': { maint: 155, slots: { 'MAINT:3': 175 } },
    RDL: { maint: 185, slots: { 'MAINT:3': 225 } },
    OHP: { maint: 95, slots: { 'MAINT:2': 115, 'MAINT:3': 105 } },
    Deadlift: { s2: 255, maint: 295 },
  }
  return Object.assign(s, at)
}

const dayIx = (label: DayLabel) => DAY_SEQUENCE.indexOf(label)
const day = (s: ProgramState, change?: Change, accepted?: string[]) => completeDay(s, log(s, change), accepted)
const ids = (s: ProgramState, change?: Change) => proposeChanges(s, log(s, change)).map((p) => p.id)

function weeks(s: ProgramState, n: number, change?: Change): ProgramState {
  for (let i = 0; i < n * DAY_SEQUENCE.length; i++) s = day(s, change)
  return s
}

describe('the weekly jump suits the lift', () => {
  it('is 2.5 under 150, 5 under 300, then 10', () => {
    expect([145, 150, 295, 300].map(stepFor)).toEqual([2.5, 5, 5, 10])
  })

  it('drives the wave', () => {
    const s = blockB({ week: 4 })
    s.barbell['Bench Press'].s1Base = 100
    expect(getPrescription(s).exercises[0].sets[0].weight).toBe(107.5)
    s.barbell['Bench Press'].s1Base = 300
    expect(getPrescription(s).exercises[0].sets[0].weight).toBe(330)
  })

  it('leaves a wave already under way alone, and offers the new jump at the month end', () => {
    const { sizedJumps: _, ...old } = blockB({ week: 3 })
    old.barbell['Bench Press'].s1Base = 100
    let s = normalizeState(old as ProgramState)
    expect(getPrescription(s).exercises[0].sets[0].weight).toBe(110)
    expect(normalizeState(s)).toEqual(s)
    s = weeks(s, 1)
    for (let i = 0; i < 3; i++) s = day(s)
    const offer = proposeChanges(s, log(s)).find((p) => p.id === 'step:Bench Press')
    expect(offer?.label).toContain('5 → 2.5')
    expect(s1StepOf(day(s, undefined, []).barbell['Bench Press'])).toBe(5)
    expect(s1StepOf(day(s).barbell['Bench Press'])).toBe(2.5)
  })

  it('does not change by itself when the base crosses a line', () => {
    const s = blockB({ week: 2 })
    s.barbell['Bench Press'].s1Base = 150
    const next = day(s, only('Bench Press', 'S1', { reps: 1 }))
    expect(next.barbell['Bench Press']).toMatchObject({ s1Base: 140, s1Step: 5 })
  })
})

describe('how a set went', () => {
  const entry = (...sets: LoggedSet[]): LoggedExercise => ({ kind: 'barbell', id: 'Squat', type: 'S2', sets })
  const at = (weight: number, reps: number, done = true) => ({ weight, reps, done })
  it.each([
    ['made', [at(200, 4), at(200, 5)]],
    ['missed', [at(200, 4), at(200, 3)]],
    ['missed', [at(200, 0), at(200, 4, false)]],
    ['light', [at(200, 4), at(190, 4)]],
    ['partial', [at(200, 4), at(200, 4, false)]],
    ['partial', [at(210, 3), at(200, 4)]],
    ['skipped', [at(200, 4, false)]],
  ])('%s', (outcome, sets) => {
    expect(outcomeOf(entry(...sets), 4, [200])).toBe(outcome)
  })
})

describe('a missed top set', () => {
  it('puts next week one jump under the weight that was missed', () => {
    for (const week of [1, 2, 3]) {
      const s = blockB({ week })
      const missed = getPrescription(s).exercises[0].sets[0].weight!
      let next = day(s, only('Bench Press', 'S1', { reps: 1 }))
      while (next.dayIx !== 0) next = day(next)
      expect(getPrescription(next).exercises[0].sets[0].weight).toBe(missed - 5)
    }
  })

  it('can be declined', () => {
    const s = blockB({ week: 2 })
    expect(day(s, only('Bench Press', 'S1', { reps: 1 }), []).barbell['Bench Press'].s1Base).toBe(185)
  })

  it('takes nothing from a set left unticked, or from one at a heavier weight', () => {
    const s = blockB({ week: 2 })
    expect(ids(s, only('Bench Press', 'S1', { done: false, reps: 0 }))).not.toContain('miss:S1:Bench Press')
    const heavy = ids(s, only('Bench Press', 'S1', { weight: 205, reps: 1 }))
    expect(heavy).not.toContain('miss:S1:Bench Press')
    expect(heavy).not.toContain('w:S1:Bench Press')
  })

  it('comes down from the weight on the bar when that was already lighter', () => {
    const s = blockB({ week: 2 }) // asks for 190
    const next = day(s, only('Bench Press', 'S1', { weight: 180, reps: 1 }))
    expect(next.barbell['Bench Press'].s1Base).toBe(165) // Week 3 is 175
  })

  it('counts either weight beside one that cannot be loaded', () => {
    const s = blockB({ week: 2 })
    s.equipment = { bar: 45, pairs: { '45': 2, '25': 1, '10': 2, '5': 1 }, dumbbells: [] }
    const ex = getPrescription(s).exercises[0]
    expect(ex.fitOptions).toHaveLength(2)
    for (const weight of ex.fitOptions!) {
      expect(ids(s, only('Bench Press', 'S1', { weight, reps: 1 }))).toContain('miss:S1:Bench Press')
    }
  })

  it('in Week 4 changes nothing that day, and holds the base next month', () => {
    let s = blockB({ week: 4 })
    const miss = only('Bench Press', 'S1', { reps: 1 })
    expect(ids(s, miss)).toEqual(expect.not.arrayContaining(['miss:S1:Bench Press', 'w:S1:Bench Press']))
    s = day(s, miss)
    s = day(day(s))
    expect(ids(s)).toContain('s1:Squat')
    expect(ids(s)).not.toContain('s1:Bench Press')
    expect(finishNotes(s, log(s))[0]).toContain('Bench Press top set')
    expect(day(s).barbell['Bench Press'].s1Base).toBe(185)
  })

  it('is not offered while the main program is paused', () => {
    expect(ids(blockB({ week: 2, mainPaused: true }), only('Bench Press', 'S1', { reps: 1 }))).not.toContain(
      'miss:S1:Bench Press',
    )
  })
})

describe('working sets', () => {
  it('go up after a month with every rep made, and maintenance does not', () => {
    const s = weeks(blockB(), 4)
    expect(s.barbell['Bench Press']).toMatchObject({ s1Base: 190, s2: 170 })
    expect(s.barbell.Squat).toMatchObject({ s1Base: 250, s2: 220 })
    expect(s.barbell['Zercher Squat'].s2).toBe(137.5)
    expect(s.barbell.Deadlift).toMatchObject({ s2: 260, maint: 295 })
    expect(s.barbell['Barbell Row']).toMatchObject({ maint: 155, slots: { 'MAINT:3': 175 } })
  })

  it('stay put after one missed, light or unticked set', () => {
    for (const change of [{ reps: 3 }, { weight: 155 }, { done: false }]) {
      const s = blockB()
      const first = completeDay(s, log(s, (ex, _, i) => (ex.id === 'Bench Press' && ex.type === 'S2' && i === 2 ? change : {})), [])
      let next = first
      for (let i = 0; i < 15; i++) next = day(next)
      expect(next.month).toBe(2)
      expect(next.barbell['Bench Press'].s2).toBe(165)
      expect(next.barbell.Squat.s2).toBe(220)
    }
  })

  it('need most of the month, not just its last week', () => {
    expect(weeks(blockB({ week: 4 }), 1).barbell['Bench Press'].s2).toBe(165)
  })

  it('do not pass the Week 1 top set', () => {
    const s = blockB()
    s.barbell['Bench Press'].s2 = 185
    expect(weeks(s, 4).barbell['Bench Press'].s2).toBe(185)
  })

  it('keep a heavier weight saved on the last day rather than the smaller raise', () => {
    let s = weeks(blockB(), 3)
    for (let i = 0; i < 3; i++) s = day(s)
    const heavier = only('Bench Press', 'S2', { weight: 180 })
    expect(day(s, heavier).barbell['Bench Press'].s2).toBe(180)
  })

  it('come down after misses in two sessions running, not one, and then start again', () => {
    const miss = only('Bench Press', 'S2', { reps: 3 })
    let s = blockB()
    expect(ids(s, miss)).not.toContain('miss:S2:Bench Press')
    s = day(s, miss)
    s = day(s, miss) // Squat & Bench
    expect(s.barbell['Bench Press'].s2).toBe(160)
    s = day(s) // Squat Focus has no bench
    expect(ids(s, miss)).not.toContain('miss:S2:Bench Press')
  })

  it('come down on a maintenance scheme too, without touching the other one', () => {
    const eights = (ex: PrescribedExercise) => (ex.id === 'RDL' && ex.sets[0].reps === 8 ? { reps: 6 } : {})
    let s = blockB({ dayIx: dayIx('THU') })
    s = day(s, eights)
    s.dayIx = dayIx('THU')
    s = day(s, eights)
    expect(s.barbell.RDL.slots).toEqual({ 'MAINT:3': 225, 'MAINT:8': 180 })
  })
})

it('runs the nine weeks the rules were chosen from', () => {
  let s = blockB()
  const seen: (number | null)[][] = []
  for (let week = 0; week < 9; week++) {
    const [top, work] = getPrescription(s).exercises
    seen.push([top.sets[0].weight, work.sets[0].weight])
    const miss = week === 6
    s = day(s, miss ? only('Bench Press', 'S1', { reps: 1 }) : undefined)
    while (s.dayIx !== 0) s = day(s)
  }
  expect(seen).toEqual([
    [185, 165], [190, 165], [195, 165], [200, 165],
    [190, 170], [195, 170], [200, 170], [195, 170],
    [185, 175],
  ])
})

describe('a month joined from the old version', () => {
  it('judges sessions that recorded neither the target nor the outcome', () => {
    const strip = (s: ProgramState): ProgramState => {
      const { sizedJumps: _, ...old } = structuredClone(s)
      for (const h of old.history) for (const e of h.exercises) (delete e.outcome, delete e.plannedReps)
      return normalizeState(old as ProgramState)
    }
    const upTo = (first: Change) => {
      let s = completeDay(blockB(), log(blockB(), first), [])
      for (let i = 0; i < 9; i++) s = day(s)
      s = strip(s)
      while (s.month === 1) s = day(s)
      return s
    }
    expect(upTo(() => ({})).barbell['Bench Press'].s2).toBe(170)
    expect(upTo(only('Bench Press', 'S2', { reps: 3 })).barbell['Bench Press'].s2).toBe(165)
  })

  it('keeps the ticks and numbers of a session under way', () => {
    const { sizedJumps: _, ...old } = blockB({ week: 3 })
    const exercises = log(old as ProgramState, (_ex, _s, i) => ({ done: i === 0, reps: 1 })).map(
      ({ plannedReps: _p, ...e }) => e,
    )
    old.draft = { dayKey: draftKey({ block: 'B', month: 1, week: 3 }, 'TUE'), exercises, rungs: {} }
    expect(normalizeState(old as ProgramState).draft).toEqual(old.draft)
  })
})

describe('a month end with a change already queued', () => {
  it('raises from the queued base rather than losing the raise', () => {
    let s = blockB({ week: 4, dayIx: dayIx('SAT') })
    s = scheduleChange(s, {
      id: 'w:S1:Squat',
      label: 'Squat: S1 base',
      effect: { target: 'barbell', id: 'Squat', field: 'S1', value: 235 },
      schedule: 'next-month',
    })
    s = day(s, undefined, [])
    expect(proposeChanges(s, log(s)).find((p) => p.id === 's1:Squat')!.label).toContain('235 → 240')
    expect(day(s).barbell.Squat.s1Base).toBe(240)
    expect(day(s).pending).toEqual([])
    expect(day(s, undefined, []).barbell.Squat.s1Base).toBe(235)
  })
})

it('says when the next block has no top-set weights', () => {
  const s = blockB({ month: 4, week: 4, dayIx: dayIx('SUN') })
  expect(finishNotes(s, log(s)).join()).toContain('OHP, Deadlift, Barbell Row')
})

describe('accessories', () => {
  const tricep = (sets: [number, number][]) => {
    const s = blockB({ dayIx: dayIx('THU') })
    s.accessories['tricep-ext'] = { weight: 40, topReps: 11, increment: 5 }
    return proposeChanges(
      s,
      log(s, (ex, _, i) => (ex.id === 'tricep-ext' ? { weight: sets[i][0], reps: sets[i][1] } : {})),
    )
      .map((p) => p.id)
      .filter((id) => id.endsWith('tricep-ext'))
  }
  it('are judged on the working sets when the first is a light feeler', () => {
    expect(tricep([[30, 12], [40, 11], [40, 11], [40, 11]])).toEqual([])
    expect(tricep([[30, 12], [40, 12], [40, 11], [40, 11]])).toEqual(['push:tricep-ext'])
    expect(tricep([[40, 12], [40, 12], [40, 12], [40, 12]])).toEqual(['push:tricep-ext'])
  })

  const raise = (stored: number, weight: number, reps: number) => {
    const s = blockB()
    s.accessories['lateral-raises'] = { weight: stored, topReps: 24, increment: 5 }
    return proposeChanges(s, log(s, (ex) => (ex.id === 'lateral-raises' ? { weight, reps } : {})))
      .filter((p) => p.id.endsWith('lateral-raises'))
      .map((p) => p.label)
  }
  it('earn a jump only at the weight on file', () => {
    expect(raise(20, 10, 25)).toEqual(['Lateral Raises: save working weight 20 → 10'])
    expect(raise(20, 10, 15)).toEqual(['Lateral Raises: save working weight 20 → 10'])
    expect(raise(20, 20, 25)[0]).toContain('20 → 25')
  })
  it('jump from the weight lifted when none is on file', () => {
    expect(raise(0, 15, 25)[0]).toContain('15 → 20')
  })
})

describe('the pull-up ladder', () => {
  const on = (fpp: Partial<ProgramState['fpp']>) => {
    const s = blockB()
    s.fpp = { ...s.fpp, mode: 'ladder', table: '5RM', day: 3, startDay: 1, ...fpp }
    return s
  }
  const pulls = (s: ProgramState, rungs: Record<number, boolean>) =>
    proposeChanges(s, ladderEntry(s, rungs)).map((p) => p.id)

  it('stays where it is on a day without pull-ups, and backs off only from a part-done one', () => {
    expect(pulls(on({}), {})).toEqual([])
    expect(pulls(on({}), { 0: true })).toEqual(['fpp:backoff'])
    expect(pulls(on({ day: 6 }), {})).toEqual(['fpp:advance'])
  })

  it.each([
    ['3RM', 13],
    ['5RM', 31],
  ] as const)('waits for a retest once the %s run is done', (table, d) => {
    const s = on({ table, day: d })
    expect(pulls(s, {})).toEqual([])
    expect(proposeChanges(s, [{ kind: 'fpp', id: 'pull-ups', sets: [] }])).toEqual([])
  })

  it('never counts fewer than no cycles', () => {
    expect(cyclesDone(on({ day: 1, startDay: 7 }).fpp)).toBe(0)
  })
})

it('does not call a weight that got no reps a record', () => {
  let s = blockB()
  s = day(s, undefined, [])
  s.dayIx = 0
  s = day(s, only('Bench Press', 'S1', { weight: 300, reps: 0 }), [])
  expect(prSeries(s).find((x) => x.label === 'Bench Press')).toBeUndefined()
})
