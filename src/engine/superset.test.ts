import { describe, expect, it } from 'vitest'
import {
  completeDay,
  defaultState,
  draftKey,
  getPrescription,
  normalizeState,
  proposeChanges,
  setEquipment,
  setPairs,
} from './engine'
import { fitBoth, loaderFor, onSecondBar, platesForBoth, shareable } from './plates'
import { BLOCKS, DAY_SEQUENCE, DEFAULT_SUPERSETS } from './program'
import { activePairs, barOf, pairsFor, supersetColumns, supersetSteps } from './superset'
import type { BlockId, Equipment, LoggedExercise, ProgramState } from './types'

const gym = (over: Partial<Equipment> = {}): Equipment => ({
  bar: 45,
  bar2: 45,
  pairs: { '45': 2, '25': 2, '10': 2, '5': 2 },
  dumbbells: [10, 15, 20, 25, 30, 35],
  ...over,
})

function on(block: BlockId, dayIx: number, over: Partial<ProgramState> = {}): ProgramState {
  return { ...defaultState(block), dayIx, ...over }
}

/** Today's pair as a line of set names: "OHP 1×2" becomes "OHP*", working sets just the lift. */
function order(s: ProgramState, ix = 0): string {
  const { exercises } = getPrescription(s)
  return supersetSteps(exercises, activePairs(s, exercises)[ix])
    .map((st) => exercises[st.exIx].id + (st.top ? '*' : ''))
    .join(' ')
}

const asSuggested = (s: ProgramState): LoggedExercise[] =>
  getPrescription(s).exercises.map((ex) => ({
    kind: ex.kind,
    id: ex.id,
    type: ex.type,
    sets: ex.sets.map((x) => ({ weight: x.weight ?? undefined, reps: x.reps, seconds: x.seconds, done: true })),
  }))

describe('the order sets are done in', () => {
  it('runs Block B the way it is trained', () => {
    // A top set, then B A B A until they run out.
    expect(order(on('B', 0))).toBe('Barbell Row* Zercher Squat Barbell Row Zercher Squat Barbell Row Zercher Squat')
    expect(order(on('B', 1), 0)).toBe('RDL* Bench Press RDL Bench Press RDL Bench Press Bench Press')
    expect(order(on('B', 1), 1)).toBe('OHP Squat OHP Squat OHP')
    expect(order(on('B', 2))).toBe('OHP* Barbell Row OHP Barbell Row OHP Barbell Row')
    expect(order(on('B', 3))).toBe('Deadlift* Bench Press Deadlift Bench Press Deadlift Bench Press')
  })

  it('gives the lift that did its top set the rest, even with equal sets left', () => {
    // A top set, B A B A B A.
    const s = setPairs(on('B', 0), [{ a: 'Bench Press', b: 'Zercher Squat' }])
    expect(order(s)).toBe(
      'Bench Press* Zercher Squat Bench Press Zercher Squat Bench Press Zercher Squat Bench Press',
    )
  })

  it('starts with the other lift whichever way round the pair was picked', () => {
    const s = setPairs(on('B', 3), [{ a: 'Deadlift', b: 'Bench Press' }])
    expect(order(s)).toBe('Deadlift* Bench Press Deadlift Bench Press Deadlift Bench Press')
  })

  it('does both top sets first when both lifts have one', () => {
    const s = setPairs(on('B', 0), [{ a: 'Bench Press', b: 'Barbell Row' }])
    expect(order(s)).toBe('Bench Press* Barbell Row* Bench Press Barbell Row Bench Press Barbell Row Bench Press')
  })

  it('pairs a barbell lift with a dumbbell one, and dumbbells with each other', () => {
    const s = setPairs(on('B', 0), [
      { a: 'Bench Press', b: 'curls' },
      { a: 'lateral-raises', b: 'calf-raises' },
    ])
    expect(order(s)).toBe('Bench Press* curls Bench Press curls Bench Press curls Bench Press curls')
    expect(order(s, 1).split(' ').slice(0, 4)).toEqual(['lateral-raises', 'calf-raises', 'lateral-raises', 'calf-raises'])
  })

  it('does every set exactly once, for any two exercises on any day', () => {
    for (const block of ['A', 'B'] as const) {
      for (let dayIx = 0; dayIx < 4; dayIx++) {
        const s = on(block, dayIx)
        const { exercises } = getPrescription(s)
        const ids = [...new Set(exercises.map((ex) => ex.id))]
        for (const a of ids) for (const b of ids) {
          if (a === b) continue
          const steps = supersetSteps(exercises, { a, b })
          const all = exercises.filter((ex) => ex.id === a || ex.id === b).reduce((n, ex) => n + ex.sets.length, 0)
          expect(new Set(steps.map((x) => `${x.exIx}:${x.setIx}`)).size).toBe(all)
          expect(steps.length).toBe(all)
        }
      }
    }
  })
})

describe('a pair as two columns', () => {
  it('gives each lift its own column, with the one that starts on the left', () => {
    const { exercises } = getPrescription(on('B', 1))
    const [first, second] = supersetColumns(exercises, { a: 'Bench Press', b: 'RDL' })
    expect([first.id, second.id]).toEqual(['RDL', 'Bench Press'])
    expect(first.steps.map((st) => exercises[st.exIx].sets[st.setIx].reps)).toEqual([3, 8, 8])
    expect(second.steps.map((st) => exercises[st.exIx].sets[st.setIx].reps)).toEqual([4, 4, 4, 4])
  })

  it('reads the same whichever way round the pair was picked, when a top set decides it', () => {
    for (let day = 0; day < DAY_SEQUENCE.length; day++) {
      const s = on('B', day)
      const { exercises } = getPrescription(s)
      for (const { a, b } of activePairs(s, exercises)) {
        const ids = (p: { a: string; b: string }) => supersetColumns(exercises, p).map((c) => c.id)
        expect(ids({ a, b })).toEqual(ids({ a: b, b: a }))
      }
    }
  })
})

describe('which exercises are paired', () => {
  it('starts Block B with its own pairs and Block A with none', () => {
    for (let i = 0; i < 4; i++) {
      expect(pairsFor(on('A', i))).toEqual([])
      expect(pairsFor(on('B', i)).length).toBeGreaterThan(0)
    }
  })

  it('only starts with lifts that are really on that day', () => {
    for (const [key, pairs] of Object.entries(DEFAULT_SUPERSETS)) {
      const [block, label] = key.split(':')
      const ids = BLOCKS[block as BlockId].find((d) => d.label === label)!.slots.map((x) => x.exercise)
      for (const p of pairs) expect(ids).toEqual(expect.arrayContaining([p.a, p.b]))
      expect(DAY_SEQUENCE).toContain(label)
    }
  })

  it('remembers a change for that session only, including splitting everything up', () => {
    const s = setPairs(on('B', 1), [])
    expect(pairsFor(s)).toEqual([])
    expect(pairsFor({ ...s, dayIx: 2 })).toEqual(DEFAULT_SUPERSETS['B:SAT'])
    expect(pairsFor(normalizeState(JSON.parse(JSON.stringify(s))))).toEqual([])
  })

  it('ignores a pair that no longer makes sense', () => {
    const s = setPairs(on('B', 0), [
      { a: 'Bench Press', b: 'gone' },
      { a: 'Bench Press', b: 'curls' },
      { a: 'curls', b: 'Barbell Row' },
    ])
    expect(activePairs(s, getPrescription(s).exercises)).toEqual([{ a: 'Bench Press', b: 'curls' }])
  })

  it('changes nothing about the sets, reps or progression', () => {
    const plain = setPairs(on('B', 2), [])
    const paired = on('B', 2)
    expect(getPrescription(paired).exercises).toEqual(getPrescription(plain).exercises)
    const strip = (s: ProgramState) => ({ ...completeDay(s, asSuggested(s), undefined, 1), supersets: null })
    expect(strip(paired)).toEqual(strip(plain))
  })
})

describe('which bar', () => {
  const bars = (s: ProgramState, ...ids: string[]) => ids.map((id) => barOf(s, getPrescription(s).exercises, id))

  it('puts the lift from the floor on the second bar and keeps the rack for the other', () => {
    expect(bars(on('B', 0, { equipment: gym() }), 'Bench Press', 'Zercher Squat', 'Barbell Row')).toEqual([1, 1, 2])
    expect(bars(on('B', 1, { equipment: gym() }), 'RDL', 'Bench Press', 'Squat', 'OHP')).toEqual([2, 1, 1, 2])
  })

  it('swaps on request', () => {
    const s = setPairs(on('B', 0, { equipment: gym() }), [{ a: 'Zercher Squat', b: 'Barbell Row', swapBars: true }])
    expect(bars(s, 'Zercher Squat', 'Barbell Row')).toEqual([2, 1])
  })

  it('has only the one until a second is entered, and only for two barbell lifts', () => {
    expect(bars(on('B', 0, { equipment: gym({ bar2: undefined }) }), 'Zercher Squat', 'Barbell Row')).toEqual([1, 1])
    const s = setPairs(on('B', 0, { equipment: gym() }), [{ a: 'Barbell Row', b: 'curls' }])
    expect(bars(s, 'Barbell Row')).toEqual([1])
  })
})

describe('two bars sharing one set of plates', () => {
  const eq = gym()
  const at = (weight: number, e = eq) => ({ eq: e, weight })

  it('never puts the same plate on both', () => {
    expect(platesForBoth(at(185), at(135))).toEqual([[45, 25], [45]])
    expect(platesForBoth(at(225), at(95))).toEqual([[45, 45], [25]])
    // Either is fine alone. Together they need 180 a side, and there is 170.
    expect(platesForBoth(at(225), at(225))).toBeNull()
  })

  it('finds a split that loading either bar first would miss', () => {
    // Alone, 135 takes a 45 and 225 takes two. There are only two, so 225 makes
    // up its second one from smaller plates.
    expect(platesForBoth(at(135), at(225))).toEqual([[45], [45, 25, 10, 10]])
  })

  it('agrees with trying every split', () => {
    const e = gym({ pairs: { '45': 1, '25': 1, '10': 2, '5': 1 } })
    const possible = new Set<string>()
    const share = [[45], [25], [10, 10], [5]].reduce<[number, number][]>(
      (acc, plates) =>
        acc.flatMap(([a, b]) => {
          const out: [number, number][] = []
          for (let i = 0; i <= plates.length; i++) for (let j = 0; i + j <= plates.length; j++)
            out.push([a + i * plates[0], b + j * plates[0]])
          return out
        }),
      [[0, 0]],
    )
    for (const [a, b] of share) possible.add(`${a}|${b}`)
    for (let a = 0; a <= 100; a += 5) for (let b = 0; b <= 100; b += 5) {
      const got = platesForBoth(at(45 + 2 * a, e), at(45 + 2 * b, e))
      expect(got !== null, `${a} and ${b}`).toBe(possible.has(`${a}|${b}`))
      if (!got) continue
      expect(got.map((p) => p.reduce((x, y) => x + y, 0))).toEqual([a, b])
      expect(shareable(e, got[0], got[1])).toBe(true)
    }
  })

  it('counts each bar at its own weight', () => {
    const light = gym({ bar2: 35 })
    expect(platesForBoth(at(135, light), at(125, onSecondBar(light)))).toEqual([[45], [45]])
  })

  it('gets as close as the plates allow when there are not enough', () => {
    expect(fitBoth(at(185), at(135))).toEqual([185, 135])
    const [a, b] = fitBoth(at(225), at(225))
    expect([a, b]).toEqual([225, 205])
    expect(platesForBoth(at(a), at(b))).not.toBeNull()
  })

  it('gives each bar its half of one split, never the same plate twice', () => {
    for (let a = 45; a <= 385; a += 10) for (let b = 45; b <= 385; b += 10) {
      const first = loaderFor(eq, at(b)).plates(a)
      const second = loaderFor(eq, at(a), true).plates(b)
      expect(first === null).toBe(second === null)
      if (first && second) expect(shareable(eq, first, second), `${a} and ${b}`).toBe(true)
    }
  })

  it('says it is the other bar that is in the way', () => {
    const beside = loaderFor(eq, at(225))
    expect(beside.plates(225)).toBeNull()
    expect(beside.why(225)).toMatchObject({ missing: 10, text: 'With 225 on the other bar, 225 needs another pair of 10s.' })
    expect(beside.why(190).text).toMatch(/needs a 2.5 on each side/)
    expect(beside.options(225)).toEqual([205])
  })

  it('stays quick with a full rack', () => {
    const full = gym({ pairs: { '45': 9, '35': 9, '25': 9, '10': 9, '5': 9, '2.5': 9 } })
    const t = performance.now()
    fitBoth(at(407.5, full), at(312.5, full))
    fitBoth(at(5000, full), at(5000, full))
    expect(performance.now() - t).toBeLessThan(1500)
  })
})

describe('suggestions for a pair', () => {
  /** Working Sets: Bench 3×4 with Deadlift 1×2, 2×4. */
  const day = (bench: number, top: number, work: number, equipment = gym()) => {
    const s = on('B', 3, { equipment })
    s.barbell['Bench Press'] = { s2: bench }
    s.barbell['Deadlift'] = { s2: work, maint: top }
    return s
  }
  const weights = (s: ProgramState) =>
    getPrescription(s).exercises.filter((ex) => ex.kind === 'barbell').map((ex) => ex.sets[0].weight)

  it('always suggests two weights that can be loaded together', () => {
    for (const bench of [95, 130, 155, 205]) for (const work of [185, 225, 275]) {
      const s = day(bench, 255, work)
      const [b, , d] = weights(s) as number[]
      expect(platesForBoth({ eq: gym(), weight: b }, { eq: gym(), weight: d }), `${bench} with ${work}`).not.toBeNull()
    }
  })

  it('gives the top set every plate, because the other lift has not started', () => {
    const [bench, top] = weights(day(135, 225, 185))
    expect([bench, top]).toEqual([135, 225])
  })

  it('leaves both alone when there is one bar, or the lifts are split up', () => {
    expect(weights(day(225, 225, 225, gym({ bar2: undefined })))).toEqual([225, 225, 225])
    expect(weights(setPairs(day(225, 225, 225), []))).toEqual([225, 225, 225])
  })

  it('does not offer to save a weight that was only lifted because plates ran out', () => {
    for (const block of ['A', 'B'] as const) for (let dayIx = 0; dayIx < 4; dayIx++) {
      const s = on(block, dayIx, { equipment: gym({ bar2: 35 }), week: 2 })
      for (const lift of ['OHP', 'Deadlift', 'Barbell Row', 'Bench Press', 'RDL', 'Squat', 'Zercher Squat']) {
        s.barbell[lift] = { s1Base: 225, s2: 210, maint: 190 }
      }
      const saves = proposeChanges(s, asSuggested(s)).filter((p) => p.kind === 'weight-update')
      expect(saves, `${block} day ${dayIx + 1}`).toEqual([])
    }
  })

  it('moves only untouched boxes when a pair or a bar changes mid-session', () => {
    const before = day(225, 225, 225, gym({ bar2: undefined }))
    const rx = getPrescription(before)
    before.draft = {
      dayKey: draftKey(rx, rx.dayLabel),
      exercises: asSuggested(before).map((ex) => ({ ...ex, sets: ex.sets.map((x) => ({ ...x, done: false })) })),
      rungs: {},
      singles: 0,
    }
    before.draft.exercises[2].sets[0].done = true
    const after = setEquipment(before, gym())
    expect(after.equipment!.bar2).toBe(45)
    const [, , suggested] = weights(after)
    expect(suggested).toBe(205)
    expect(after.draft!.exercises[2].sets.map((x) => x.weight)).toEqual([225, suggested])
    const split = setPairs(after, [])
    expect(split.draft!.exercises[2].sets.map((x) => x.weight)).toEqual([225, 225])
  })
})
