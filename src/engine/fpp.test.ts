import { describe, expect, it } from 'vitest'
import { defaultState } from './engine'
import {
  FPP_RUN_DAYS,
  TABLE_3RM,
  TABLE_3RM_DAYS,
  backOffWeek,
  completeFppDay,
  cyclesDone,
  graduateTo5RM,
  isRunComplete,
  ladder5RM,
  ladderFor,
  programFor,
  pullUpSets,
  setFppMode,
  startLadder,
} from './fpp'
import type { FppState, FppTable } from './types'

// Every day of the 5RM table exactly as printed in Pavel's "The Fighter Pullup".
// The implementation generates these; this pins the generator to the source.
const PRINTED_5RM: (number[] | 'off')[] = [
  [5, 4, 3, 2, 1], // 1
  [5, 4, 3, 2, 2], // 2
  [5, 4, 3, 3, 2], // 3
  [5, 4, 4, 3, 2], // 4
  [5, 5, 4, 3, 2], // 5
  'off', // 6
  [6, 5, 4, 3, 2], // 7
  [6, 5, 4, 3, 3], // 8
  [6, 5, 4, 4, 3], // 9
  [6, 5, 5, 4, 3], // 10
  [6, 6, 5, 4, 3], // 11
  'off', // 12
  [7, 6, 5, 4, 3], // 13
  [7, 6, 5, 4, 4], // 14
  [7, 6, 5, 5, 4], // 15
  [7, 6, 6, 5, 4], // 16
  [7, 7, 6, 5, 4], // 17
  'off', // 18
  [8, 7, 6, 5, 4], // 19
  [8, 7, 6, 5, 5], // 20
  [8, 7, 6, 6, 5], // 21
  [8, 7, 7, 6, 5], // 22
  [8, 8, 7, 6, 5], // 23
  'off', // 24
  [9, 8, 7, 6, 5], // 25
  [9, 8, 7, 6, 6], // 26
  [9, 8, 7, 7, 6], // 27
  [9, 8, 8, 7, 6], // 28
  [9, 9, 8, 7, 6], // 29
  'off', // 30
]

describe('5RM table matches the source document', () => {
  it.each(PRINTED_5RM.map((reps, i) => [i + 1, reps] as const))('Day %i', (day, reps) => {
    expect(ladder5RM(day)).toEqual(reps)
  })

  it('rests every sixth day', () => {
    for (const day of [6, 12, 18, 24, 30, 36]) expect(ladder5RM(day)).toBe('off')
  })

  it('continues the pattern past the printed table', () => {
    expect(ladder5RM(31)).toEqual([10, 9, 8, 7, 6]) // next cycle, top rung +1
    expect(ladder5RM(43)).toEqual([12, 11, 10, 9, 8])
  })
})

describe('3RM table matches the source document', () => {
  it('is transcribed verbatim, including the repeated Day 1/Day 2', () => {
    expect(TABLE_3RM.length).toBe(12)
    expect(ladderFor('3RM', 1)).toEqual([3, 2, 1, 1])
    expect(ladderFor('3RM', 2)).toEqual([3, 2, 1, 1])
    expect(ladderFor('3RM', 3)).toEqual([3, 2, 2, 1])
    expect(ladderFor('3RM', 4)).toEqual([3, 3, 2, 1])
    expect(ladderFor('3RM', 5)).toEqual([4, 3, 2, 1])
    expect(ladderFor('3RM', 6)).toBe('off')
    expect(ladderFor('3RM', 7)).toEqual([4, 3, 2, 1, 1])
    expect(ladderFor('3RM', 8)).toEqual([4, 3, 2, 2, 1])
    expect(ladderFor('3RM', 9)).toEqual([4, 3, 3, 2, 1])
    expect(ladderFor('3RM', 10)).toEqual([4, 4, 3, 2, 1])
    expect(ladderFor('3RM', 11)).toEqual([5, 4, 3, 2, 1])
    expect(ladderFor('3RM', 12)).toBe('off')
  })
})

describe('starting day from a tested max', () => {
  it('uses the days the document spells out', () => {
    expect(programFor(3)).toEqual({ table: '3RM', day: 1 })
    expect(programFor(5)).toEqual({ table: '5RM', day: 1 })
    expect(programFor(6)).toEqual({ table: '5RM', day: 7 }) // stated in the doc
    expect(programFor(8)).toEqual({ table: '5RM', day: 19 }) // stated in the doc
    expect(programFor(7)).toEqual({ table: '5RM', day: 13 })
    expect(programFor(9)).toEqual({ table: '5RM', day: 25 })
  })

  it('extends the same rule to 4 and to 10-12', () => {
    expect(programFor(4)).toEqual({ table: '3RM', day: 5 })
    expect(programFor(10)).toEqual({ table: '5RM', day: 31 })
    expect(programFor(12)).toEqual({ table: '5RM', day: 43 })
  })

  it('starts every run on a ladder whose top rung is the tested max', () => {
    for (let max = 5; max <= 12; max++) {
      const { day } = programFor(max)
      expect((ladder5RM(day) as number[])[0]).toBe(max)
    }
    expect((ladderFor('3RM', programFor(4).day) as number[])[0]).toBe(4)
  })

  it('clamps out-of-range maxes when starting', () => {
    expect(startLadder(defaultState('A'), 2).fpp.max).toBe(3)
    expect(startLadder(defaultState('A'), 20).fpp.max).toBe(12)
  })
})

describe('switching modes', () => {
  it('programs a ladder when one is turned on with nothing set up', () => {
    const s = setFppMode(defaultState('A'), 'ladder')
    expect(s.fpp.table).toBe('3RM')
    expect(ladderFor(s.fpp.table!, s.fpp.day)).toEqual([3, 2, 1, 1])
  })

  it('keeps the existing run when toggling back and forth', () => {
    let s = startLadder(defaultState('A'), 8) // 5RM, day 19
    s = completeFppDay(s, [8, 7, 6, 5, 4])
    const dayBefore = s.fpp.day
    s = setFppMode(s, 'singles')
    s = setFppMode(s, 'ladder')
    expect(s.fpp).toMatchObject({ table: '5RM', day: dayBefore, max: 8 })
  })
})

describe('running the ladder', () => {
  it('advances a day at a time and logs what was done', () => {
    let s = startLadder(defaultState('A'), 6)
    expect(s.fpp).toMatchObject({ mode: 'ladder', table: '5RM', day: 7, startDay: 7 })
    s = completeFppDay(s, [6, 5, 4, 3, 2])
    expect(s.fpp.day).toBe(8)
    expect(s.fppLadderLog).toHaveLength(1)
    expect(s.fppLadderLog[0]).toMatchObject({ table: '5RM', day: 7, reps: [6, 5, 4, 3, 2] })
  })

  it('backs off one cycle after a snag', () => {
    let s = startLadder(defaultState('A'), 8) // day 19
    s = backOffWeek(s)
    expect(s.fpp.day).toBe(13)
    // never below the first day of the table
    s.fpp.day = 3
    expect(backOffWeek(s).fpp.day).toBe(1)
  })

  it('flags the retest after five cycles', () => {
    let s = startLadder(defaultState('A'), 5)
    expect(isRunComplete(s.fpp)).toBe(false)
    for (let i = 0; i < FPP_RUN_DAYS; i++) s = completeFppDay(s, [])
    expect(cyclesDone(s.fpp)).toBe(5)
    expect(isRunComplete(s.fpp)).toBe(true)
  })

  it('graduates the 3RM run to the 5RM program', () => {
    let s = startLadder(defaultState('A'), 3)
    for (let i = 0; i < 12; i++) s = completeFppDay(s, [])
    expect(isRunComplete(s.fpp)).toBe(true)
    s = graduateTo5RM(s)
    expect(s.fpp).toMatchObject({ table: '5RM', day: 1, startDay: 1 })
    expect(ladderFor(s.fpp.table!, s.fpp.day)).toEqual([5, 4, 3, 2, 1])
  })
})

describe('pull-ups as sets in the session total', () => {
  const singles = (goal: number): FppState => ({ mode: 'singles', goal, day: 1, startDay: 1 })
  const ladder = (table: FppTable, day: number, startDay = 1): FppState => ({
    mode: 'ladder',
    goal: 5,
    table,
    day,
    startDay,
  })

  it('counts each single toward the day\'s goal', () => {
    expect(pullUpSets(singles(5), {}, 0)).toEqual({ done: 0, total: 5 })
    expect(pullUpSets(singles(5), {}, 3)).toEqual({ done: 3, total: 5 })
  })

  it('does not count singles past the goal as more than a finished day', () => {
    expect(pullUpSets(singles(5), {}, 8)).toEqual({ done: 5, total: 5 })
  })

  it('counts each ladder rung as a set, ticked or not', () => {
    // 3RM Day 1 is 3·2·1·1.
    expect(pullUpSets(ladder('3RM', 1), {}, 0)).toEqual({ done: 0, total: 4 })
    expect(pullUpSets(ladder('3RM', 1), { 0: true, 2: true }, 0)).toEqual({ done: 2, total: 4 })
  })

  it('counts nothing on a ladder rest day', () => {
    expect(ladderFor('3RM', 6)).toBe('off')
    expect(pullUpSets(ladder('3RM', 6), {}, 0)).toEqual({ done: 0, total: 0 })
  })

  it('counts nothing once a run is finished and waiting on a retest', () => {
    expect(pullUpSets(ladder('3RM', TABLE_3RM_DAYS + 1), {}, 0)).toEqual({ done: 0, total: 0 })
  })

  it('counts nothing for a ladder with no table yet', () => {
    expect(pullUpSets({ mode: 'ladder', goal: 5, day: 1, startDay: 1 }, {}, 0)).toEqual({ done: 0, total: 0 })
  })
})
