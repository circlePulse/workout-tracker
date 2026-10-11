import { describe, expect, it } from 'vitest'
import { generateTestState } from './testData'
import { prSeries, s1GapSeries, tonnageSeries } from './trends'
import { DAY_SEQUENCE } from './program'

describe('generated test data', () => {
  const state = generateTestState(6)

  it('logs a session for every position of every cycle, rest days included', () => {
    expect(state.history).toHaveLength(6 * DAY_SEQUENCE.length)
  })

  it('lands in the past, in order', () => {
    const times = state.history.map((s) => s.ts)
    expect([...times].sort((a, b) => a - b)).toEqual(times)
    expect(times[times.length - 1]).toBeLessThanOrEqual(Date.now())
  })

  it('advances the program the way the engine would', () => {
    // Six weeks from Month 1 Week 1 lands in Month 2 Week 3.
    expect(state.block).toBe('A')
    expect(state.month).toBe(2)
    expect(state.week).toBe(3)
  })

  it('runs the progressions rather than faking them', () => {
    // Accepting every proposal for six weeks should have moved accessory reps
    // and lifted at least one hold off its starting time.
    expect(state.accessories['lateral-raises'].topReps).toBeGreaterThan(12)
    expect(state.holds.deadhangs.topSeconds).toBeGreaterThan(40)
    // The S1 wave should have taken its monthly step up.
    expect(state.barbell['OHP'].s1Base).toBeGreaterThan(140)
  })

  it('gives every chart something to draw', () => {
    expect(s1GapSeries(state).every((s) => s.points.length > 0)).toBe(true)
    expect(prSeries(state).length).toBeGreaterThan(0)
    expect(tonnageSeries(state).points.at(-1)!.v).toBeGreaterThan(0)
    expect(state.fppLog.length).toBeGreaterThan(0)
  })
})
