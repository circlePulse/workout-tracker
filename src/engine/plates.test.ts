import { describe, expect, it } from 'vitest'
import {
  completeDay,
  defaultState,
  draftKey,
  getPrescription,
  jumpFrom,
  loadableDumbbell,
  normalizeState,
  proposeChanges,
  setEquipment,
} from './engine'
import {
  barbellStep,
  emptyEquipment,
  fitBarbell,
  fitDumbbell,
  hasDumbbells,
  hasPlates,
  maxBarbell,
  nextDumbbell,
  plateChange,
  platesFor,
  whyNot,
} from './plates'
import type { Equipment, LoggedExercise, ProgramState } from './types'

/** The mockup's gym: no 2.5s, dumbbells 10 to 35. */
const gym = (over: Partial<Equipment> = {}): Equipment => ({
  bar: 45,
  pairs: { '45': 2, '25': 2, '10': 2, '5': 2 },
  dumbbells: [10, 15, 20, 25, 30, 35],
  ...over,
})

/** Everything on today's list, done exactly as suggested. */
function asSuggested(s: ProgramState, change?: (ex: LoggedExercise) => void): LoggedExercise[] {
  return getPrescription(s).exercises.map((ex) => {
    const out: LoggedExercise = {
      kind: ex.kind,
      id: ex.id,
      type: ex.type,
      sets: ex.sets.map((set) => ({
        weight: set.weight ?? undefined,
        reps: set.reps,
        seconds: set.seconds,
        done: true,
      })),
    }
    change?.(out)
    return out
  })
}

describe('what the plates can make', () => {
  it('adds up the bar and both sides', () => {
    expect(maxBarbell(gym())).toBe(45 + 2 * 2 * (45 + 25 + 10 + 5))
    expect(maxBarbell(gym())).toBe(385)
  })

  it('puts the biggest plates on first', () => {
    expect(platesFor(gym(), 115)).toEqual([25, 10])
    expect(platesFor(gym(), 185)).toEqual([45, 25])
    expect(platesFor(gym(), 45)).toEqual([])
  })

  it('never uses more of a plate than there is', () => {
    const one45 = gym({ pairs: { '45': 1, '25': 3 } })
    expect(platesFor(one45, 225)).toBeNull() // two 45s a side
    expect(platesFor(one45, 185)).toEqual([45, 25])
  })

  it('finds a load that taking the biggest plate first would miss', () => {
    const eq = gym({ pairs: { '25': 1, '10': 3 } })
    expect(platesFor(eq, 105)).toEqual([10, 10, 10])
  })

  it('returns null rather than an approximation', () => {
    expect(platesFor(gym(), 190)).toBeNull()
    expect(platesFor(gym(), 35)).toBeNull()
    expect(platesFor(gym(), 500)).toBeNull()
  })

  it('agrees with trying every combination', () => {
    const eq = gym({ pairs: { '35': 1, '25': 1, '10': 2, '2.5': 1 } })
    const every = new Set<number>()
    for (const a of [0, 35]) for (const b of [0, 25]) for (const c of [0, 10, 20]) for (const d of [0, 2.5])
      every.add(45 + 2 * (a + b + c + d))
    for (let w = 40; w <= 260; w += 2.5) {
      const plates = platesFor(eq, w)
      expect(plates !== null, `${w}`).toBe(every.has(w))
      if (plates) expect(45 + 2 * plates.reduce((x, y) => x + y, 0)).toBe(w)
    }
  })

  it('steps by the smallest gap it can really make', () => {
    expect(barbellStep(gym())).toBe(10)
    expect(barbellStep(gym({ pairs: { ...gym().pairs, '2.5': 1 } }))).toBe(5)
    expect(barbellStep(gym({ pairs: { '45': 2 } }))).toBe(90)
  })

  it('offers the weights either side, and ties go lighter', () => {
    expect(fitBarbell(gym(), 190)).toEqual({ weight: 185, options: [185, 195] })
    expect(fitBarbell(gym(), 185)).toEqual({ weight: 185, options: [] })
    expect(fitBarbell(gym(), 500)).toEqual({ weight: 385, options: [385] })
    expect(fitBarbell(gym(), 20)).toEqual({ weight: 45, options: [45] })
    expect(fitDumbbell(gym(), 24)).toEqual({ weight: 25, options: [20, 25] })
  })

  it('says why, and which pair would fix it', () => {
    expect(whyNot(gym(), 190)).toMatchObject({ missing: 2.5, have: false })
    expect(whyNot(gym({ pairs: { '45': 1 } }), 225).text).toMatch(/more than your plates/)
    expect(whyNot(gym(), 35).text).toMatch(/lighter than your 45 lb bar/)
    expect(whyNot(gym({ pairs: { '45': 1, '10': 1 } }), 85)).toMatchObject({ missing: 10, have: true })
    expect(whyNot(gym(), 187)).toEqual({ text: "Your plates can't make 187 exactly." })
  })
})

describe('getting from one lift to the next', () => {
  it('says only what changes', () => {
    expect(plateChange([25, 10], [25])).toMatchObject({ kind: 'off', off: [10], text: 'take off the 10s' })
    expect(plateChange([25], [45])).toMatchObject({ kind: 'swap', text: 'swap the 25s for the 45s' })
    expect(plateChange([45], [45, 10, 5])).toMatchObject({ kind: 'on', text: 'put on the 10s and the 5s' })
    expect(plateChange([45], [45]).kind).toBe('same')
    expect(plateChange([45, 10, 10], [45]).text).toBe('take off 2 pairs of 10s')
  })

  it('does not sound like every 45 comes off when one pair stays', () => {
    expect(plateChange([45, 45], [45, 25]).text).toBe('swap one pair of 45s for the 25s')
    expect(plateChange([45], [45, 45]).text).toBe('put on another pair of 45s')
    expect(plateChange([10], [10, 10, 10]).text).toBe('put on 2 more pairs of 10s')
  })
})

describe('the program with no weights entered', () => {
  it('is untouched', () => {
    const s = defaultState('A')
    s.barbell['OHP'] = { s1Base: 112, s2: 93 }
    const rx = getPrescription(s)
    expect(rx.exercises[0].sets[0].weight).toBe(112)
    expect(rx.exercises.every((ex) => ex.idealWeight === undefined)).toBe(true)
  })

  it('treats an empty list as one not filled in, not a gym with nothing in it', () => {
    const s = { ...defaultState('A'), equipment: emptyEquipment() }
    expect(hasPlates(s.equipment)).toBe(false)
    expect(hasDumbbells(s.equipment)).toBe(false)
    expect(jumpFrom(s, 'curls', 22)).toBe(27)
    expect(loadableDumbbell(s, 22)).toBe(22)
  })

  it('keeps the list through a reload', () => {
    const s = { ...defaultState('A'), equipment: gym(), equipmentDismissed: true }
    const back = normalizeState(JSON.parse(JSON.stringify(s)))
    expect(back.equipment).toEqual(gym())
    expect(back.equipmentDismissed).toBe(true)
  })
})

describe('suggestions that fit what you own', () => {
  const withOhp = (s1Base: number, week = 1) => {
    const s = defaultState('A')
    s.barbell['OHP'] = { s1Base, s2: 95 }
    s.week = week
    s.equipment = gym()
    return s
  }

  it('suggests the closest weight and remembers the one it stands in for', () => {
    const top = getPrescription(withOhp(110)).exercises.find((ex) => ex.id === 'OHP' && ex.type === 'S1')!
    expect(top.sets[0].weight).toBe(105)
    expect(top.idealWeight).toBe(110)
    expect(top.flags.join()).toContain('@ 105')
  })

  it('leaves the wave alone when a week of it can only be loaded nearby', () => {
    // 105 → 110 → 115 → 120 with nothing smaller than 5s: weeks 2 and 4 don't fit.
    for (const lifted of [105, 115]) {
      const s = withOhp(105, 2)
      const logged = asSuggested(s, (ex) => {
        if (ex.id === 'OHP' && ex.type === 'S1') ex.sets.forEach((set) => (set.weight = lifted))
      })
      expect(proposeChanges(s, logged).map((p) => p.id)).not.toContain('w:S1:OHP')
      expect(completeDay(s, logged).barbell['OHP'].s1Base).toBe(105)
    }
  })

  it('still offers to save a weight that was a real choice', () => {
    const s = withOhp(105, 2)
    const logged = asSuggested(s, (ex) => {
      if (ex.id === 'OHP' && ex.type === 'S1') ex.sets.forEach((set) => (set.weight = 125))
    })
    expect(proposeChanges(s, logged).map((p) => p.id)).toContain('w:S1:OHP')
  })

  it('does not ask to save a day done exactly as suggested', () => {
    for (const block of ['A', 'B'] as const) {
      for (let dayIx = 0; dayIx < 4; dayIx++) {
        const s = defaultState(block)
        s.dayIx = dayIx
        s.week = 2
        s.equipment = gym()
        for (const lift of ['OHP', 'Deadlift', 'Barbell Row', 'Bench', 'RDL', 'Squat']) {
          s.barbell[lift] = { s1Base: 125, s2: 130, maint: 150 }
        }
        for (const a of Object.values(s.accessories)) a.weight = 22
        const saves = proposeChanges(s, asSuggested(s)).filter((p) => p.kind === 'weight-update')
        expect(saves, `${block} day ${dayIx + 1}`).toEqual([])
      }
    }
  })
})

describe('dumbbells you own', () => {
  it('jumps to one that exists', () => {
    expect(nextDumbbell(gym(), 25, 5)).toBe(30)
    expect(nextDumbbell(gym({ dumbbells: [20, 30, 40] }), 20, 5)).toBe(30)
    expect(nextDumbbell(gym({ dumbbells: [20, 22.5] }), 20, 5)).toBe(22.5)
    expect(nextDumbbell(gym(), 35, 5)).toBeNull()
  })

  it('counts the step from the pair being lifted, not the number on file', () => {
    const s = { ...defaultState('A'), equipment: gym() }
    expect(jumpFrom(s, 'curls', 22)).toBe(25)
  })

  const atThreshold = (weight: number, dumbbells: number[]) => {
    const s = defaultState('A')
    s.equipment = gym({ dumbbells })
    s.accessories['calf-raises'].weight = weight
    s.accessories['calf-raises'].topReps = 14 // one push from the threshold of 15
    return s
  }

  it('moves to the next pair owned at the threshold', () => {
    const s = atThreshold(20, [20, 30])
    expect(proposeChanges(s, asSuggested(s)).find((p) => p.id === 'threshold:calf-raises')?.label).toContain('20 → 30')
    const next = completeDay(s, asSuggested(s))
    expect(next.accessories['calf-raises']).toMatchObject({ weight: 30, topReps: 10 })
  })

  it('climbs in reps on the heaviest pair, without being told to hold', () => {
    const s = atThreshold(35, [30, 35])
    const ids = proposeChanges(s, asSuggested(s)).map((p) => p.id)
    expect(ids).toContain('push:calf-raises')
    expect(ids).not.toContain('threshold:calf-raises')
    expect(completeDay(s, asSuggested(s)).accessories['calf-raises']).toMatchObject({ weight: 35, topReps: 15 })
    expect(getPrescription(s).exercises.find((ex) => ex.id === 'calf-raises')!.flags.join()).not.toContain('Threshold')
  })

  it('still respects a hold set by hand', () => {
    const s = atThreshold(20, [20, 30])
    s.accessories['calf-raises'].holdWeight = true
    expect(jumpFrom(s, 'calf-raises', 20)).toBeNull()
  })

  it('saves an accessory weight on a day that is not its push day', () => {
    // Row Focus runs curls, whose push day is OHP Focus.
    const s = defaultState('A')
    s.dayIx = 2
    s.accessories['curls'].weight = 20
    const logged = asSuggested(s, (ex) => {
      if (ex.id === 'curls') ex.sets.forEach((set) => (set.weight = 25))
    })
    expect(proposeChanges(s, logged).map((p) => p.id)).toContain('w:curls')
    expect(completeDay(s, logged).accessories['curls'].weight).toBe(25)
    expect(completeDay(s, logged, []).accessories['curls'].weight).toBe(20)
  })
})

describe('entering weights in the middle of a workout', () => {
  it('moves only the boxes left on the suggestion', () => {
    const s = defaultState('A')
    s.barbell['OHP'] = { s1Base: 110, s2: 100 }
    const rx = getPrescription(s)
    s.draft = {
      dayKey: draftKey(rx, rx.dayLabel),
      exercises: asSuggested(s).map((ex) => ({ ...ex, sets: ex.sets.map((x) => ({ ...x, done: false })) })),
      rungs: {},
      singles: 0,
    }
    const working = s.draft.exercises.findIndex((ex) => ex.id === 'OHP' && ex.type === 'S2')
    s.draft.exercises[working].sets[0].done = true
    s.draft.exercises[working].sets[1].weight = 92

    const next = setEquipment(s, gym({ dumbbells: [30, 10, 10] }))
    const sets = next.draft!.exercises[working].sets
    expect(sets.map((x) => x.weight)).toEqual([100, 92, ...sets.slice(2).map(() => 95)])
    expect(next.draft!.exercises.find((ex) => ex.type === 'S1')!.sets[0].weight).toBe(105)
    expect(next.equipment!.dumbbells).toEqual([10, 30])
    expect(s.equipment).toBeUndefined()
  })
})
