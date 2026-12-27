import { describe, expect, it } from 'vitest'
import { defaultState, getPrescription, setPairs } from './engine'
import { blocksFor, currentStep, loadsFor, numbersAt, orderOf, stepKey, type Lift } from './session'
import type { BlockId, Equipment, LoggedExercise, ProgramState } from './types'

const gym = (over: Partial<Equipment> = {}): Equipment => ({
  bar: 45,
  bar2: 45,
  pairs: { '45': 2, '25': 2, '10': 2, '5': 2 },
  dumbbells: [10, 15, 20, 25],
  ...over,
})

function on(block: BlockId, dayIx: number, over: Partial<ProgramState> = {}): ProgramState {
  const s = { ...defaultState(block), dayIx, equipment: gym(), ...over }
  s.barbell = {
    'Bench Press': { s1Base: 185, s2: 155 },
    Squat: { s1Base: 235, s2: 205 },
    'Zercher Squat': { s2: 135 },
    'Barbell Row': { slots: { 'MAINT:3': 155, 'MAINT:6': 135 } },
    OHP: { slots: { 'MAINT:2': 115, 'MAINT:3': 95, 'MAINT:4': 95 } },
    RDL: { slots: { 'MAINT:3': 185, 'MAINT:8': 145 } },
    Deadlift: { maint: 225, s2: 185 },
  }
  s.accessories['lateral-raises'].weight = 15
  return s
}

/** A session with its first `done` sets ticked, in order, and any numbers typed over. */
function session(s: ProgramState, done = 0, typed: Record<string, number> = {}) {
  const { exercises } = getPrescription(s)
  const blocks = blocksFor(s, exercises)
  const order = orderOf(blocks)
  const ticked = new Set(order.slice(0, done).map(stepKey))
  const draft: LoggedExercise[] = exercises.map((ex, exIx) => ({
    kind: ex.kind,
    id: ex.id,
    type: ex.type,
    sets: ex.sets.map((x, setIx) => {
      const key = `${exIx}.${setIx}`
      return { weight: typed[key] ?? x.weight ?? undefined, reps: x.reps, seconds: x.seconds, done: ticked.has(key) }
    }),
  }))
  const loads = loadsFor(s, exercises, blocks, draft)
  const lift = (id: string): Lift => blocks.flat().find((l) => l.id === id)!
  const step = (id: string) => currentStep(lift(id), draft)!
  return { exercises, blocks, order, draft, loads, lift, step, note: (id: string) => loads.note(step(id))?.text ?? null }
}

describe('the day as lifts', () => {
  it('puts a top set and its working sets in one lift, and a pair in one block', () => {
    const { blocks } = session(on('B', 0))
    expect(blocks.slice(0, 3).map((b) => b.map((l) => `${l.name} ${l.steps.length}`))).toEqual([
      ['Bench Press 4'],
      ['Barbell Row 3', 'Zercher Squat 3'],
      ['Lateral Raises 4'],
    ])
  })

  it('covers every set once, in every session of both blocks', () => {
    for (const block of ['A', 'B'] as const) {
      for (const dayIx of [0, 1, 2, 3]) {
        const { order, exercises } = session(on(block, dayIx))
        const every = exercises.flatMap((ex, i) => ex.sets.map((_, j) => `${i}.${j}`))
        expect(order.map(stepKey).sort()).toEqual(every.sort())
      }
    }
  })

  it('reads an empty box as the suggestion', () => {
    const { exercises, draft, step } = session(on('B', 0))
    const first = step('Bench Press')
    draft[first.exIx].sets[first.setIx] = { done: false }
    expect(numbersAt(exercises, draft, first)).toMatchObject({ weight: 185, reps: 2, done: false })
  })
})

describe('what each set is loaded with', () => {
  it('says what to change once, and stops when the set is done', () => {
    const s = on('B', 0)
    expect(session(s, 0).note('Bench Press')).toBeNull()
    expect(session(s, 1).note('Bench Press')).toBe('Swap the 25s for the 10s')
    expect(session(s, 2).note('Bench Press')).toBeNull()
  })

  it('starts a lift from what the one before left on that bar', () => {
    expect(session(on('B', 0), 4).note('Zercher Squat')).toBe('From Bench Press: take off the 10s')
    // Nothing lifted yet, so nothing is on it.
    expect(session(on('B', 0), 0).note('Zercher Squat')).toBeNull()
  })

  it('has the second bar wait for a top set that needs its plates', () => {
    const s = on('B', 3)
    expect(session(s, 0).note('Bench Press')).toBe('Uses the same plates as Deadlift. Load it after that set.')
    expect(session(s, 0).note('Deadlift')).toBeNull()
    expect(session(s, 1).note('Bench Press')).toBeNull()
    expect(session(s, 1).note('Deadlift')).toBe('Swap one pair of 45s for the 25s')
  })

  it('says when two typed weights need the same plates, and still draws them', () => {
    const typed = { '0.0': 225, '0.1': 225, '0.2': 225, '2.0': 225, '2.1': 225 }
    const { loads, step, note } = session(on('B', 3), 1, typed)
    expect(note('Bench Press')).toBe('Not enough plates for both bars.')
    expect(loads.plates(step('Bench Press'))).toEqual([45, 45])
  })

  it('names the closest weights to one that cannot be made', () => {
    expect(session(on('B', 0), 0, { '0.0': 187 }).note('Bench Press')).toBe("Your plates can't make 187. Closest: 185 or 195.")
    const raises = session(on('B', 0)).lift('lateral-raises').steps[0]
    const key = stepKey(raises)
    expect(session(on('B', 0), 0, { [key]: 22 }).note('lateral-raises')).toBe("You don't have 22s. Closest: 20 or 25.")
  })

  it('steps only to weights that can be loaded', () => {
    const { loads, step } = session(on('B', 0))
    expect(loads.next(step('Bench Press'), 1)).toBe(195)
    expect(loads.next(step('Bench Press'), -1)).toBe(175)
    expect(loads.next(step('lateral-raises'), 1)).toBe(20)
    const heaviest = session({ ...on('B', 0), equipment: gym({ dumbbells: [10, 15] }) })
    expect(heaviest.loads.next(heaviest.step('lateral-raises'), 1)).toBeNull()
  })

  it('leaves the other bar its plates when stepping up beside it', () => {
    // Bench holds a 45 and a 10 a side, so RDL can have what's left of two of each.
    const { loads, step } = session(on('B', 1), 1)
    const up = loads.next(step('RDL'), 1)!
    expect(up).toBe(155)
    let weight = up
    for (let top: number | null = up; top; ) {
      weight = top
      const typed = { '0.0': 185, '1.0': weight, '1.1': weight }
      const at = session(on('B', 1), 1, typed)
      expect(at.note('RDL')).not.toBe('Not enough plates for both bars.')
      top = at.loads.next(at.step('RDL'), 1)
    }
    expect(weight).toBe(275)
  })

  it('has nothing to say about plates it was never told about', () => {
    const { loads, step, note } = session({ ...on('B', 0), equipment: undefined })
    expect(loads.plates(step('Bench Press'))).toBeNull()
    expect(note('Bench Press')).toBeNull()
    expect(loads.next(step('Bench Press'), 1)).toBe(190)
  })

  it('does not guess what is on one bar shared by two lifts', () => {
    const s = { ...on('B', 0), equipment: gym({ bar2: undefined }) }
    expect(session(s, 5).note('Barbell Row')).toBeNull()
    // Straight sets on the one bar are still followed.
    expect(session(setPairs(s, []), 7).note('Barbell Row')).toMatch(/^From Zercher Squat: put on/)
  })
})
