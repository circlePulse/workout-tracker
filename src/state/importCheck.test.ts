import { describe, expect, it } from 'vitest'
import { defaultState, normalizeState } from '../engine/engine'
import { generateTestState } from '../engine/testData'
import { describeCopy, furtherAlong, programFrom } from './importCheck'

const good = () => JSON.parse(JSON.stringify(generateTestState(2, 0)))
const read = (raw: unknown) => programFrom(JSON.stringify(raw))

describe('programFrom', () => {
  it('reads back what the app exports', () => {
    expect(read(good())).toEqual(normalizeState(good()))
    expect(read(defaultState('B')).block).toBe('B')
  })

  it('still reads a backup from before most fields existed', () => {
    const old = good()
    for (const key of ['scheduleVersion', 'pending', 'seq', 'draft', 'accent', 'plain', 'fppLadderLog']) delete old[key]
    expect(read(old).history).toHaveLength(old.history.length)
  })

  it.each<[string, (s: ReturnType<typeof good>) => void]>([
    ['an unknown block', (s) => (s.block = 'Z')],
    ['no place in the program', (s) => delete s.week],
    ['a day off the end', (s) => (s.dayIx = 40)],
    ['no accessories in it', (s) => (s.accessories = {})],
    ['accessory weights that are text', (s) => (Object.values<{ weight: unknown }>(s.accessories)[0].weight = '20')],
    ['history that is not a list', (s) => (s.history = {})],
    ['a session with no exercises', (s) => delete s.history[0].exercises],
    ['a set that is nothing', (s) => (s.history[0].exercises[0].sets[0] = null)],
    ['a broken workout in progress', (s) => (s.draft = { dayKey: 'x' })],
    ['unreadable holds', (s) => (s.holds = { plank: null })],
    ['a newer app’s sessions', (s) => (s.scheduleVersion = 99)],
  ])('refuses a file with %s', (_, spoil) => {
    const s = good()
    spoil(s)
    expect(() => read(s)).toThrow(/backup/)
  })

  it('refuses things that are not backups', () => {
    for (const text of ['', '{', 'null', '[]', '"hello"', '{"a":1}']) expect(() => programFrom(text)).toThrow(/backup/)
  })
})

describe('choosing between two copies', () => {
  it('recommends the one with more sessions, and neither when they match', () => {
    const more = generateTestState(3)
    const less = generateTestState(2)
    expect(furtherAlong(more, less)).toBe('mine')
    expect(furtherAlong(less, more)).toBe('server')
    expect(furtherAlong(less, less)).toBeNull()
    expect(furtherAlong(less, null)).toBeNull()
  })

  it('counts the sets ticked in the workout under way', () => {
    const s = defaultState('A')
    s.draft = {
      dayKey: 'x',
      exercises: [{ kind: 'accessory', id: 'flyes', sets: [{ done: true }, { done: false }] }],
      rungs: { 0: true, 1: false },
      singles: 2,
    }
    expect(describeCopy(s)).toBe('0 finished sessions, 4 sets ticked in the workout under way')
    expect(describeCopy(null)).toMatch(/erased/)
  })
})
