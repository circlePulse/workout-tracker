import { describe, expect, it } from 'vitest'
import { defaultState } from './engine'
import { bestOf, latestText, liftHistories, liftSeries, sessionsByWeek, setsText } from './lifts'
import { generateTestState } from './testData'
import type { LoggedExercise, LoggedSet, ProgramState, SessionLog } from './types'

const set = (weight: number | undefined, reps: number, done = true): LoggedSet => ({ weight, reps, done })
const bench = (type: 'S1' | 'S2', ...sets: LoggedSet[]): LoggedExercise => ({ kind: 'barbell', id: 'Bench Press', type, sets })
const raises = (...sets: LoggedSet[]): LoggedExercise => ({ kind: 'accessory', id: 'lateral-raises', sets })

const session = (ts: number, exercises: LoggedExercise[], over: Partial<SessionLog> = {}): SessionLog => ({
  ts,
  block: 'B',
  month: 1,
  week: 1,
  dayLabel: 'TUE',
  exercises,
  ...over,
})
const logged = (...history: SessionLog[]): ProgramState => ({ ...defaultState('B'), history })
const lift = (state: ProgramState, id: string) => liftHistories(state).find((l) => l.id === id)!

describe('a lift through the history', () => {
  it('tells a top set from working sets, and knows a day with only one of them', () => {
    const { days } = lift(
      logged(
        session(1, [bench('S1', set(185, 2)), bench('S2', set(155, 4), set(155, 4))]),
        session(2, [bench('S2', set(155, 4))]),
        session(3, [bench('S1', set(190, 2)), bench('S2', set(155, 4, false))]),
      ),
      'Bench Press',
    )
    expect(days.map((d) => [d.top, d.working])).toEqual([[185, 155], [undefined, 155], [190, undefined]])
  })

  it('does not count a weight that got no reps', () => {
    const missed = logged(
      session(1, [bench('S1', set(185, 2)), bench('S2', set(155, 4))]),
      session(2, [bench('S1', set(300, 0)), bench('S2', set(155, 4))]),
    )
    expect(lift(missed, 'Bench Press').days.map((d) => [d.top, d.working])).toEqual([[185, 155], [undefined, 155]])
    expect(bestOf(lift(missed, 'Bench Press')).text).toBe('185 lb')
  })

  it('leaves out sessions where the lift was skipped, and lifts never done', () => {
    const state = logged(session(1, [bench('S2', set(155, 4, false)), raises(set(15, 12))]))
    expect(liftHistories(state).map((l) => l.id)).toEqual(['lateral-raises'])
  })

  it('keeps a lift the program no longer has', () => {
    const state = logged(session(1, [{ kind: 'accessory', id: 'gone', sets: [set(10, 5)] }, bench('S2', set(155, 4))]))
    expect(liftHistories(state).map((l) => l.id)).toEqual(['Bench Press', 'gone'])
  })

  it('counts singles with the session they were done in, and older ones by day', () => {
    const rungs: LoggedExercise = { kind: 'fpp', id: 'pull-ups', sets: [set(undefined, 5), set(undefined, 4, false)] }
    const old = new Date(2026, 0, 5, 9).getTime()
    const state = { ...logged(session(old + 9e8, [rungs]), session(old + 9.9e8, [])), fppLog: [{ ts: old }, { ts: old + 60_000 }, { ts: old + 9.9e8 }] }
    expect(lift(state, 'pull-ups').days.map((d) => d.sets.map((s) => s.reps))).toEqual([[1, 1], [5], [1]])
  })
})

describe('the lines on a chart', () => {
  it('starts a new line when the dumbbell changes, so reps starting again is not a fall', () => {
    const state = logged(session(1, [raises(set(15, 24))]), session(2, [raises(set(15, 25))]), session(3, [raises(set(20, 12))]))
    expect(liftSeries(lift(state, 'lateral-raises')).map((s) => [s.label, s.points.map((p) => p.v)])).toEqual([
      ['15 lb', [24, 25]],
      ['20 lb', [12]],
    ])
  })

  it('draws something for every lift in the sample program', () => {
    for (const l of liftHistories(generateTestState(6))) {
      expect(liftSeries(l).flatMap((s) => s.points).length, l.name).toBeGreaterThan(0)
      expect(latestText(l), l.name).not.toMatch(/NaN|undefined|^0/)
    }
  })
})

describe('a lift in words', () => {
  it('says sets the short way', () => {
    expect(setsText([set(185, 2), set(155, 4), set(155, 4)])).toBe('185 × 2 · 155 × 4, 2 sets')
    expect(setsText([set(25, 14), set(25, 13)])).toBe('25 × 14, 13')
    expect(setsText([set(undefined, 5), set(undefined, 4)])).toBe('5, 4')
    expect(setsText([{ seconds: 40, done: true }, { seconds: 35, done: true }])).toBe('40, 35 sec')
  })

  it('ranks a heavier dumbbell over more reps, and dates a best to when it was first reached', () => {
    const state = logged(session(1, [raises(set(15, 25))]), session(2, [raises(set(20, 12))]), session(3, [raises(set(20, 12))]))
    expect(bestOf(lift(state, 'lateral-raises'))).toEqual({ text: '20 × 12', ts: 2, gain: '+5 lb' })
  })

  it('claims no gain before there is one', () => {
    expect(bestOf(lift(logged(session(1, [bench('S2', set(155, 4))])), 'Bench Press')).gain).toBeNull()
  })
})

describe('sessions by week', () => {
  it('puts the newest first and keeps a week in another month apart', () => {
    const weeks = sessionsByWeek([session(1, []), session(2, []), session(3, [], { month: 2 })])
    expect(weeks.map((w) => [w.month, w.sessions.map((s) => s.ts)])).toEqual([[2, [3]], [1, [2, 1]]])
  })
})
