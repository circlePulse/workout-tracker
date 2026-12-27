import { describe, expect, it } from 'vitest'
import { defaultState } from '../engine/engine'
import { stage, unstage, withEdits, type StagedEdits } from './stagedEdits'

const typed = (): StagedEdits => {
  const one = stage({}, 'Barbell weights', 'ohp', (s) => (s.barbell.OHP.s2 = 85))
  return stage(one, 'Accessories', 'curls', (s) => (s.accessories.curls.weight = 20))
}

describe('numbers typed into Settings and not saved', () => {
  it("saves one card without the others'", () => {
    const saved = withEdits(defaultState('A'), typed(), 'Barbell weights')
    expect(saved.barbell.OHP.s2).toBe(85)
    expect(saved.accessories.curls.weight).toBe(0)
  })

  it('stay typed when something else saves, and keep what it saved', () => {
    const shown = withEdits({ ...defaultState('A'), accent: 'amber' }, typed())
    expect(shown.accent).toBe('amber')
    expect(shown.barbell.OHP.s2).toBe(85)
    expect(shown.accessories.curls.weight).toBe(20)
  })

  it('leave the stored value alone once a box is emptied', () => {
    const shown = withEdits(defaultState('A'), unstage(typed(), 'Accessories', 'curls'))
    expect(shown.accessories.curls.weight).toBe(0)
    expect(shown.barbell.OHP.s2).toBe(85)
  })

  it('never write into the program they are laid over', () => {
    const s = defaultState('A')
    withEdits(s, typed())
    expect(s).toEqual(defaultState('A'))
  })
})
