// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { useState } from 'react'
import { describe, expect, it } from 'vitest'
import { DAY_SEQUENCE } from '../../engine/program'
import { defaultState } from '../../engine/engine'
import type { ProgramState } from '../../engine/types'
import { useSession, type Place, type Session } from './useSession'

/** Block B's second session: RDL with bench, then squat with OHP. Made-up weights. */
function thursday(): ProgramState {
  const s = defaultState('B')
  s.dayIx = DAY_SEQUENCE.indexOf('THU')
  s.barbell.RDL = { slots: { 'MAINT:3': 190, 'MAINT:8': 150 } }
  s.barbell['Bench Press'] = { s2: 120 }
  s.barbell.Squat = { s2: 160 }
  s.barbell.OHP = { slots: { 'MAINT:4': 80 } }
  return s
}

/** The hook with the program and your place held above it, as App does. */
function open(initial: ProgramState = thursday()) {
  const { result, unmount } = renderHook(() => {
    const [state, setState] = useState(initial)
    const [place, onPlace] = useState<Place | null>(null)
    const s = useSession({
      state,
      place,
      onPlace,
      onDraftChange: (draft) => setState({ ...state, draft }),
      onStateChange: setState,
    })
    return { s, state }
  })
  const lift = (id: string) => result.current.s.lifts.find((l) => l.id === id)!
  return {
    get s() {
      return result.current.s
    },
    get state() {
      return result.current.state
    },
    lift,
    /** The numbers a lift's sets are at, with a tick on the done ones. */
    sets: (id: string) =>
      lift(id).steps.map((x) => {
        const { weight, reps, seconds, done } = result.current.s.at(x)
        return `${seconds ?? `${weight}×${reps}`}${done ? '✓' : ''}`
      }),
    do: (fn: (s: Session) => void) => act(() => fn(result.current.s)),
    /** Ticks whichever set is up, and says which lift it was. */
    tick: () => {
      const id = result.current.s.onLift!.id
      act(() => result.current.s.mark(result.current.s.now!))
      return id
    },
    unmount,
  }
}

describe('working through a session', () => {
  it('opens with the top set, then takes turns, then moves to the next pair', () => {
    const w = open()
    const order = Array.from({ length: 9 }, () => w.tick())
    expect(order).toEqual([
      'RDL', 'Bench Press', 'RDL', 'Bench Press', 'RDL', 'Bench Press', 'Bench Press', 'OHP', 'Squat',
    ])
  })

  it('has nothing up once every set is ticked', () => {
    const w = open()
    const total = w.s.lifts.reduce((n, l) => n + l.steps.length, 0)
    for (let i = 0; i < total; i++) w.tick()
    expect(w.s.now).toBeNull()
    expect(w.s.counts.done).toBe(total)
  })

  it('goes back for a lift that was skipped', () => {
    const w = open()
    w.do((s) => s.jump(w.lift('Squat')))
    expect(w.tick()).toBe('Squat')
    w.do((s) => s.toggleAll(w.lift('OHP')))
    expect(w.s.onLift?.id).not.toBe('OHP')
    expect(w.sets('RDL').some((x) => x.endsWith('✓'))).toBe(false)
  })

  it('logs what was asked for when a box was left empty', () => {
    const w = open()
    const first = w.lift('RDL').steps[1]
    w.do((s) => s.setWeight(first, undefined))
    w.do((s) => s.setCount(first, undefined))
    w.do((s) => s.mark(first))
    expect(w.state.draft!.exercises[first.exIx].sets[first.setIx]).toMatchObject({ weight: 150, reps: 8, done: true })
  })

  it('ticking a ticked set changes nothing', () => {
    const w = open()
    const first = w.lift('RDL').steps[0]
    w.do((s) => s.mark(first))
    const before = w.state
    w.do((s) => s.mark(first))
    expect(w.state).toBe(before)
  })

  it('carries a session over when the screen is closed and opened again', () => {
    const w = open()
    w.tick()
    w.tick()
    const saved = w.state
    w.unmount()
    const again = open(saved)
    expect(again.sets('RDL')).toEqual(['190×3✓', '150×8', '150×8'])
    expect(again.sets('Bench Press')[0]).toBe('120×4✓')
    expect(again.s.onLift?.id).toBe('RDL')
  })

  it('leaves out ticks that belong to another day', () => {
    const w = open()
    w.tick()
    const next = open({ ...w.state, week: 2 })
    expect(next.s.counts.done).toBe(0)
  })
})

describe('undo', () => {
  it('takes back sets newest first, and goes back to that lift', () => {
    const w = open()
    w.tick()
    w.tick()
    w.do((s) => s.undo())
    expect(w.sets('Bench Press')[0]).toBe('120×4')
    expect(w.s.onLift?.id).toBe('Bench Press')
    w.do((s) => s.undo())
    expect(w.sets('RDL')[0]).toBe('190×3')
    expect(w.s.canUndo).toBe(false)
  })

  it('takes back a pull-up when that was the last thing done', () => {
    const w = open()
    w.tick()
    w.do((s) => s.addSingle())
    w.do((s) => s.undo())
    expect(w.s.singles).toBe(0)
    expect(w.sets('RDL')[0]).toBe('190×3✓')
  })

  it('still works after a reload, from the last set ticked in the order of the day', () => {
    const w = open()
    w.tick()
    w.tick()
    const again = open(w.state)
    again.do((s) => s.undo())
    expect(again.sets('Bench Press')[0]).toBe('120×4')
    expect(again.sets('RDL')[0]).toBe('190×3✓')
  })

  it('keeps the numbers that were typed', () => {
    const w = open()
    const first = w.lift('RDL').steps[0]
    w.do((s) => s.setWeight(first, 195))
    w.do((s) => s.mark(first))
    w.do((s) => s.undo())
    expect(w.sets('RDL')[0]).toBe('195×3')
  })
})

describe('ticking from the finish screen', () => {
  it('ticks what was missed as it was asked for, and takes only that back', () => {
    const w = open()
    const steps = w.lift('Bench Press').steps
    w.do((s) => s.mark(steps[0]))
    w.do((s) => s.setWeight(steps[2], undefined))
    const left = steps.slice(1)
    w.do((s) => s.setDone(left, true))
    expect(w.sets('Bench Press')).toEqual(['120×4✓', '120×4✓', '120×4✓', '120×4✓'])
    w.do((s) => s.setDone(left, false))
    expect(w.sets('Bench Press')).toEqual(['120×4✓', '120×4', '120×4', '120×4'])
  })
})

describe('changing the numbers', () => {
  it('carries a weight on to the sets after it, but not to ticked or already different ones', () => {
    const w = open()
    const [one, two, three, four] = w.lift('Bench Press').steps
    w.do((s) => s.mark(two))
    w.do((s) => s.setWeight(four, 100))
    w.do((s) => s.setWeight(one, 110))
    expect(w.sets('Bench Press')).toEqual(['110×4', '120×4✓', '110×4', '100×4'])
    w.do((s) => s.setWeight(three, 115))
    expect(w.sets('Bench Press')).toEqual(['110×4', '120×4✓', '115×4', '100×4'])
  })

  it('never carries from the eights to the triple', () => {
    const w = open()
    w.do((s) => s.setWeight(w.lift('RDL').steps[1], 155))
    expect(w.sets('RDL')).toEqual(['190×3', '155×8', '155×8'])
  })

  it('goes back to the suggestion, leaving ticked sets as they were done', () => {
    const w = open()
    const [one] = w.lift('Bench Press').steps
    w.do((s) => s.setWeight(one, 110))
    w.do((s) => s.mark(one))
    expect(w.s.altered(w.lift('Bench Press'))).toBe(true)
    w.do((s) => s.restore(w.lift('Bench Press')))
    expect(w.sets('Bench Press')).toEqual(['110×4✓', '120×4', '120×4', '120×4'])
    expect(w.s.altered(w.lift('Bench Press'))).toBe(false)
  })

  it('ticks a whole lift, and only then offers to clear it', () => {
    const w = open()
    w.do((s) => s.mark(w.lift('Squat').steps[0]))
    w.do((s) => s.toggleAll(w.lift('Squat')))
    expect(w.sets('Squat')).toEqual(['160×4✓', '160×4✓'])
    w.do((s) => s.toggleAll(w.lift('Squat')))
    expect(w.sets('Squat')).toEqual(['160×4', '160×4'])
  })
})

describe('changing supersets part-way through', () => {
  it('keeps every tick and breaks up the pairs the two lifts were in', () => {
    const w = open()
    w.tick()
    w.tick()
    w.do((s) => s.pairUp(w.lift('RDL'), 'Squat'))
    expect(w.s.partnerOf(w.lift('RDL'))?.id).toBe('Squat')
    expect(w.s.partnerOf(w.lift('Bench Press'))).toBeNull()
    expect(w.s.partnerOf(w.lift('OHP'))).toBeNull()
    expect(w.sets('RDL')[0]).toBe('190×3✓')
    expect(w.sets('Bench Press')[0]).toBe('120×4✓')
  })

  it('takes a lift out of its pair', () => {
    const w = open()
    w.do((s) => s.pairUp(w.lift('RDL'), null))
    expect(w.s.partnerOf(w.lift('RDL'))).toBeNull()
    expect(w.s.partnerOf(w.lift('Squat'))?.id).toBe('OHP')
  })
})
