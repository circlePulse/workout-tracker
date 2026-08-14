import { describe, expect, it } from 'vitest'
import { defaultState } from './engine'
import type { LoggedExercise, ProgramState, SessionLog } from './types'
import {
  formatDuration,
  niceTicks,
  plot,
  prSeries,
  s1GapSeries,
  timeUnderTensionSeries,
  durationAxisFormatter,
  tonnageComparison,
  tonnageSeries,
} from './trends'

const DAY = 24 * 60 * 60 * 1000

function barbell(id: string, type: 'S1' | 'S2' | 'MAINT', weight: number, reps: number, sets = 1): LoggedExercise {
  return {
    kind: 'barbell',
    id,
    type,
    sets: Array.from({ length: sets }, () => ({ weight, reps, done: true })),
  }
}

function hold(id: string, seconds: number[]): LoggedExercise {
  return { kind: 'hold', id, sets: seconds.map((s) => ({ seconds: s, done: true })) }
}

function session(ts: number, exercises: LoggedExercise[], block: 'A' | 'B' = 'A'): SessionLog {
  return { ts, block, month: 1, week: 1, dayLabel: 'TUE', exercises }
}

function withHistory(history: SessionLog[], block: 'A' | 'B' = 'A'): ProgramState {
  const state = defaultState(block)
  state.history = history
  return state
}

describe('S1–S2 gap', () => {
  it('tracks the spread between top set and working weight', () => {
    const state = withHistory([
      session(DAY, [barbell('OHP', 'S1', 140, 2), barbell('OHP', 'S2', 115, 4, 3)]),
      session(2 * DAY, [barbell('OHP', 'S1', 145, 2), barbell('OHP', 'S2', 115, 4, 3)]),
      session(3 * DAY, [barbell('OHP', 'S1', 150, 2), barbell('OHP', 'S2', 115, 4, 3)]),
    ])
    const ohp = s1GapSeries(state).find((s) => s.label === 'OHP')!
    expect(ohp.points.map((p) => p.v)).toEqual([25, 30, 35]) // widens as the wave climbs
  })

  it('covers each S1 lift of the block and nothing else', () => {
    expect(s1GapSeries(defaultState('A')).map((s) => s.label).sort()).toEqual([
      'Barbell Row',
      'Deadlift',
      'OHP',
    ])
    expect(s1GapSeries(defaultState('B')).map((s) => s.label).sort()).toEqual(['Bench Press', 'Squat'])
  })

  it('ignores sessions from the other block', () => {
    const state = withHistory([
      session(DAY, [barbell('OHP', 'S1', 140, 2), barbell('OHP', 'S2', 115, 4)], 'A'),
      session(2 * DAY, [barbell('OHP', 'S1', 200, 2), barbell('OHP', 'S2', 100, 4)], 'B'),
    ])
    expect(s1GapSeries(state, 'A').find((s) => s.label === 'OHP')!.points).toHaveLength(1)
  })

  it('skips a session that logged no weight', () => {
    const state = withHistory([
      session(DAY, [
        { kind: 'barbell', id: 'OHP', type: 'S1', sets: [{ reps: 2, done: true }] },
        barbell('OHP', 'S2', 115, 4),
      ]),
    ])
    expect(s1GapSeries(state).find((s) => s.label === 'OHP')!.points).toHaveLength(0)
  })
})

describe('PR timeline', () => {
  it('marks only weights that beat a previous best', () => {
    const state = withHistory([
      session(DAY, [barbell('OHP', 'S1', 140, 2)]), // baseline, not a PR
      session(2 * DAY, [barbell('OHP', 'S1', 140, 2)]), // equal — not a PR
      session(3 * DAY, [barbell('OHP', 'S1', 145, 2)]),
      session(4 * DAY, [barbell('OHP', 'S1', 142, 2)]), // below best
      session(5 * DAY, [barbell('OHP', 'S1', 150, 2)]),
    ])
    const ohp = prSeries(state).find((s) => s.label === 'OHP')!
    expect(ohp.points.map((p) => p.v)).toEqual([145, 150])
  })

  it('keeps each lift in its own series, so unrelated PRs are never joined', () => {
    const state = withHistory([
      session(DAY, [barbell('OHP', 'S1', 140, 2), barbell('Deadlift', 'S1', 300, 2)]),
      session(2 * DAY, [barbell('OHP', 'S1', 145, 2), barbell('Deadlift', 'S1', 305, 2)]),
    ])
    const series = prSeries(state)
    expect(series.map((s) => s.label).sort()).toEqual(['Deadlift', 'OHP'])
    expect(series.every((s) => s.points.length === 1)).toBe(true)
  })

  it('returns nothing when no lift has improved', () => {
    const state = withHistory([session(DAY, [barbell('OHP', 'S1', 140, 2)])])
    expect(prSeries(state)).toEqual([])
  })
})

describe('cumulative tonnage', () => {
  it('accumulates weight × reps across sessions', () => {
    const state = withHistory([
      session(DAY, [barbell('OHP', 'S2', 100, 5, 2)]), // 1000
      session(2 * DAY, [barbell('OHP', 'S2', 100, 5, 1)]), // +500
    ])
    expect(tonnageSeries(state).points.map((p) => p.v)).toEqual([1000, 1500])
  })

  it('ignores sets that were not completed, and unweighted work', () => {
    const state = withHistory([
      session(DAY, [
        { kind: 'barbell', id: 'OHP', type: 'S2', sets: [{ weight: 100, reps: 5, done: false }] },
        hold('plank', [30, 25]),
      ]),
    ])
    expect(tonnageSeries(state).points.map((p) => p.v)).toEqual([0])
  })

  it('describes the total as something absurd', () => {
    expect(tonnageComparison(500)).toBeNull() // below the smallest reference
    expect(tonnageComparison(2_800)).toContain('grand piano')
    expect(tonnageComparison(180_000)).toContain('Boeing 737')
  })
})

describe('time under tension', () => {
  it('accumulates completed hold seconds only', () => {
    const state = withHistory([
      session(DAY, [hold('deadhangs', [40, 35, 30, 25])]), // 130
      session(2 * DAY, [
        { kind: 'hold', id: 'plank', sets: [{ seconds: 60, done: true }, { seconds: 55, done: false }] },
      ]), // +60
    ])
    expect(timeUnderTensionSeries(state).points.map((p) => p.v)).toEqual([130, 190])
  })

  it('ignores weighted work', () => {
    const state = withHistory([session(DAY, [barbell('OHP', 'S2', 100, 5)])])
    expect(timeUnderTensionSeries(state).points.map((p) => p.v)).toEqual([0])
  })

  it('formats durations readably', () => {
    expect(formatDuration(45)).toBe('45s')
    expect(formatDuration(300)).toBe('5.0 min')
    expect(formatDuration(7200)).toBe('2.0 hr')
  })

  it('keeps every axis tick in a single unit', () => {
    const hours = durationAxisFormatter(6500)
    expect([0, 2000, 6500].map(hours)).toEqual(['0.0h', '0.6h', '1.8h'])
    const minutes = durationAxisFormatter(600)
    expect([0, 300, 600].map(minutes)).toEqual(['0m', '5m', '10m'])
  })
})

describe('chart geometry', () => {
  it('picks round tick values', () => {
    expect(niceTicks(0, 100)).toEqual([0, 25, 50, 75, 100])
    expect(niceTicks(0, 10)).toEqual([0, 2.5, 5, 7.5, 10])
    expect(niceTicks(5, 5)).toEqual([5])
  })

  it('maps points into the plot area, larger values sitting higher', () => {
    const result = plot([{ id: 'a', label: 'A', unit: 'lb', points: [{ t: 0, v: 0 }, { t: 100, v: 10 }] }], {
      width: 200,
      height: 100,
      padLeft: 20,
      padRight: 10,
      padTop: 10,
      padBottom: 20,
    })
    const [first, last] = result.series[0].dots
    expect(first.x).toBeCloseTo(20) // left edge of the plot area
    expect(last.x).toBeCloseTo(190) // right edge
    expect(last.y).toBeLessThan(first.y) // SVG y grows downward, so higher value = smaller y
    expect(result.series[0].path.startsWith('M')).toBe(true)
  })

  it('reports empty rather than dividing by nothing', () => {
    expect(plot([{ id: 'a', label: 'A', unit: 'lb', points: [] }]).empty).toBe(true)
  })

  it('gives a flat series a readable band instead of a zero-height axis', () => {
    const result = plot([
      { id: 'a', label: 'A', unit: 'lb', points: [{ t: 0, v: 25 }, { t: 100, v: 25 }] },
    ])
    expect(result.empty).toBe(false)
    expect(result.series[0].dots.every((d) => Number.isFinite(d.y))).toBe(true)
  })

  it('sorts points chronologically before drawing', () => {
    const result = plot([
      { id: 'a', label: 'A', unit: 'lb', points: [{ t: 300, v: 3 }, { t: 100, v: 1 }, { t: 200, v: 2 }] },
    ])
    expect(result.series[0].dots.map((d) => d.v)).toEqual([1, 2, 3])
  })
})
