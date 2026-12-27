import { describe, expect, it } from 'vitest'
import {
  accessorySetReps,
  completeDay,
  completePullUpsOnly,
  currentDayLabel,
  defaultState,
  draftKey,
  getPrescription,
  holdSetSeconds,
  normalizeState,
  offersPullUpsOnly,
  turnFor,
  peekNext,
  proposeChanges,
  proposePullUpsOnly,
  scheduleChange,
  hasMultipleSchemes,
  readWeight,
  sessionTitle,
  weightFieldsFor,
  s1LiftsOf,
  s1TargetRpe,
  s1Weight,
} from './engine'
import {
  ACCESSORIES,
  ACTIVE_ACCESSORIES,
  DAY_SEQUENCE,
  HOLDS,
  ISOLATION_SCHEDULE,
  PULL_UPS_ONLY,
  accessoryDef,
  dayTitle,
} from './program'
import { startLadder } from './fpp'
import { draftFrom } from '../views/draft'
import type { DayLabel, LoggedExercise, ProgramState } from './types'

// Log "as prescribed" for the current day
function asPrescribed(state: ProgramState): LoggedExercise[] {
  const rx = getPrescription(state)
  return rx.exercises.map((ex) => ({
    kind: ex.kind,
    id: ex.id,
    type: ex.type,
    sets: ex.sets.map((s) => ({
      weight: s.weight ?? undefined,
      reps: s.reps,
      seconds: s.seconds,
      done: true,
    })),
  }))
}

/**
 * Completes days as prescribed until the program is sitting on `label`.
 *
 * Tests used to count completeDay calls to get somewhere, which meant adding
 * the two rest days to the sequence silently moved every one of them a day or
 * two off. Saying which position you want survives the sequence changing again.
 */
function advanceTo(state: ProgramState, label: DayLabel, accepted: string[] = []): ProgramState {
  let s = state
  for (let i = 0; i <= DAY_SEQUENCE.length * 2; i++) {
    if (currentDayLabel(s) === label) return s
    s = completeDay(s, asPrescribed(s), accepted)
  }
  throw new Error(`never reached ${label}`)
}

/** Moves the pointer to `label` without logging anything on the way. */
function skipTo(state: ProgramState, label: DayLabel): ProgramState {
  let s = state
  for (let i = 0; i <= DAY_SEQUENCE.length * 2; i++) {
    if (currentDayLabel(s) === label) return s
    s = completeDay(s, [], [])
  }
  throw new Error(`never reached ${label}`)
}

const dayIxOf = (label: DayLabel): number => DAY_SEQUENCE.indexOf(label)

function completeWeeks(state: ProgramState, weeks: number): ProgramState {
  let s = state
  for (let i = 0; i < weeks * DAY_SEQUENCE.length; i++) {
    s = completeDay(s, asPrescribed(s))
  }
  return s
}

describe('S1 wave', () => {
  it('computes weekly weight and RPE', () => {
    expect(s1Weight(140, 1)).toBe(140)
    expect(s1Weight(140, 2)).toBe(145)
    expect(s1Weight(140, 4)).toBe(155)
    expect(s1TargetRpe(1)).toBe(6)
    expect(s1TargetRpe(4)).toBe(9)
    expect(s1Weight(undefined, 2)).toBeNull()
  })

  it('identifies S1 lifts per block', () => {
    expect(s1LiftsOf('A').sort()).toEqual(['Barbell Row', 'Deadlift', 'OHP'])
    expect(s1LiftsOf('B').sort()).toEqual(['Bench Press', 'Squat'])
  })

  it('computes the weight fields each block needs', () => {
    const labels = (block: 'A' | 'B') =>
      Object.fromEntries(weightFieldsFor(block).map((r) => [r.exercise, r.fields.map((f) => f.label)]))
    const a = labels('A')
    expect(a['OHP']).toEqual(['S1 base', 'S2'])
    expect(a['Zercher Squat']).toEqual(['S2'])
    const b = labels('B')
    expect(b['Bench Press']).toEqual(['S1 base', 'S2'])
    expect(b['Squat']).toEqual(['S1 base', 'S2'])
  })

  it('raises s1Base on month rollover', () => {
    let s = defaultState('A')
    s.barbell['OHP'].s1Base = 160
    s = completeWeeks(s, 4) // finish month 1
    expect(s.month).toBe(2)
    expect(s.week).toBe(1)
    expect(s.barbell['OHP'].s1Base).toBe(165)
  })
})

describe('sequence pointer', () => {
  it('runs the four lifting days in order, then wraps', () => {
    let s = defaultState('A')
    const walked: string[] = [currentDayLabel(s)]
    for (let i = 1; i < DAY_SEQUENCE.length; i++) {
      s = completeDay(s, asPrescribed(s))
      walked.push(currentDayLabel(s))
    }
    // No rest positions and no pull-ups slot: rest is on the calendar, and a
    // pull-ups-only day is taken whenever it happens.
    expect(walked).toEqual(['TUE', 'THU', 'SAT', 'SUN'])
    expect(s.week).toBe(1)
    s = completeDay(s, asPrescribed(s))
    expect(currentDayLabel(s)).toBe('TUE')
    expect(s.week).toBe(2)
  })

  it('names a training day by what it is rather than by a weekday', () => {
    const rx = getPrescription(defaultState('A'))
    expect(rx.title).toBe('OHP Focus')
    expect(rx.dayNumber).toBe(1)
    expect(rx.cycleLength).toBe(4)
  })

  it('keeps every day name short enough for one line on a phone', () => {
    // The full headings are kept on BarbellDay.title, and they are what
    // the heading showed first — "Deadlift Focus + OHP Working" wrapped to two
    // lines at 390px. The cards underneath already list the whole session, so
    // the heading only has to identify the day. This stops it creeping back.
    for (const block of ['A', 'B'] as const) {
      for (const label of DAY_SEQUENCE) {
        const name = dayTitle(block, label)
        expect(name.length, `Block ${block} ${label}: "${name}"`).toBeLessThanOrEqual(16)
      }
    }
  })

  it('names the day with no top set for that, in both blocks', () => {
    for (const block of ['A', 'B'] as const) {
      expect(dayTitle(block, 'SUN')).toBe('Working Sets')
      const rx = getPrescription({ ...defaultState(block), dayIx: dayIxOf('SUN') })
      expect(rx.exercises.some((e) => e.type === 'S1'), `Block ${block}`).toBe(false)
    }
  })

  it('still names a rest day logged while rest days were positions', () => {
    // They are in the history, so the history needs something to call them.
    expect(dayTitle('A', 'WED')).toBe('Rest')
    expect(dayTitle('B', 'MON')).toBe('Rest')
  })

  it('does not advance without completion (pause semantics)', () => {
    const s = defaultState('A')
    // No time passes in the model; only completeDay moves the pointer.
    expect(getPrescription(s).dayLabel).toBe('TUE')
    expect(getPrescription(s).dayLabel).toBe('TUE')
  })

  it('switches block after month 4 week 4', () => {
    let s = defaultState('A')
    s = completeWeeks(s, 16)
    expect(s.block).toBe('B')
    expect(s.month).toBe(1)
    expect(s.week).toBe(1)
    s = completeWeeks(s, 16)
    expect(s.block).toBe('A')
  })
})

describe('double progression', () => {
  it('pushes reps on TUE and repeats the rest of the week', () => {
    let s = defaultState('A')
    s.accessories['lateral-raises'].weight = 15
    // TUE prescription shows pushed reps (13), flat across all four sets
    const tue = getPrescription(s)
    const lat = tue.exercises.find((e) => e.id === 'lateral-raises')!
    expect(lat.sets.map((x) => x.reps)).toEqual([13, 13, 13, 13])
    expect(lat.pushReps).toBe(true)
    s = completeDay(s, asPrescribed(s)) // hit the push
    expect(s.accessories['lateral-raises'].topReps).toBe(13)
    // The next day lateral raises run repeats 13 rather than pushing again
    s = advanceTo(s, 'THU')
    const thu = getPrescription(s)
    const latThu = thu.exercises.find((e) => e.id === 'lateral-raises')!
    expect(latThu.sets.map((x) => x.reps)).toEqual([13, 13, 13, 13])
    expect(latThu.pushReps).toBe(false)
  })

  describe('reps go up at most every two weeks', () => {
    const lat = (s: ProgramState) => getPrescription(s).exercises.find((e) => e.id === 'lateral-raises')!
    const start = () => {
      const s = defaultState('A')
      s.accessories['lateral-raises'].weight = 15
      return s
    }
    const nextWeek = (s: ProgramState) => advanceTo(completeDay(s, [], []), 'TUE')
    const firstSet = (s: ProgramState, reps: number) =>
      asPrescribed(s).map((e) =>
        e.id === 'lateral-raises' ? { ...e, sets: e.sets.map((x, i) => (i === 0 ? { ...x, reps } : x)) } : e,
      )

    it('repeats for a week after a raise, then pushes again', () => {
      let s = start()
      const seen: number[] = []
      for (let week = 0; week < 6; week++) {
        seen.push(lat(s).sets[0].reps!)
        s = advanceTo(completeDay(s, asPrescribed(s)), 'TUE')
      }
      expect(seen).toEqual([13, 13, 14, 14, 15, 15])
    })

    it('offers nothing on the repeat week, even for extra reps or the threshold', () => {
      const s = advanceTo(completeDay(start(), asPrescribed(start())), 'TUE')
      expect(lat(s).pushReps).toBe(false)
      expect(lat(s).flags.join()).toContain('push next week')
      const ids = proposeChanges(s, firstSet(s, 20)).map((p) => p.id)
      expect(ids.filter((id) => id.endsWith(':lateral-raises'))).toEqual([])
    })

    it('tries again the next week after a miss, a skip or a declined raise', () => {
      const s = start()
      expect(lat(advanceTo(completeDay(s, firstSet(s, 12)), 'TUE')).pushReps).toBe(true)
      expect(lat(nextWeek(s)).pushReps).toBe(true)
      expect(lat(advanceTo(completeDay(s, asPrescribed(s), []), 'TUE')).pushReps).toBe(true)
    })

    it('gives one rep for extra reps, and the next weight only at the threshold', () => {
      const s = start()
      expect(completeDay(s, firstSet(s, 16)).accessories['lateral-raises'].topReps).toBe(13)
      const jumped = completeDay(s, firstSet(s, 20))
      expect(jumped.accessories['lateral-raises']).toMatchObject({ weight: 20, topReps: 12 })
      expect(lat(advanceTo(jumped, 'TUE')).pushReps).toBe(false)
    })

    it('uses up the repeat week even if the exercise is skipped on it', () => {
      const s = advanceTo(completeDay(start(), asPrescribed(start())), 'TUE')
      expect(lat(nextWeek(s)).pushReps).toBe(true)
    })

    it('survives a save and load, and an older save with no flag still pushes', () => {
      const s = advanceTo(completeDay(start(), asPrescribed(start())), 'TUE')
      const loaded = normalizeState(JSON.parse(JSON.stringify(s)))
      expect(lat(loaded).pushReps).toBe(false)
      delete loaded.accessories['lateral-raises'].repeatNext
      expect(lat(loaded).sets[0].reps).toBe(14)
    })
  })

  it('does not advance reps when the push is missed', () => {
    let s = defaultState('A')
    s.accessories['lateral-raises'].weight = 15
    const logged = asPrescribed(s).map((e) =>
      e.id === 'lateral-raises'
        ? { ...e, sets: e.sets.map((set, i) => (i === 0 ? { ...set, reps: 12 } : set)) }
        : e,
    )
    s = completeDay(s, logged)
    expect(s.accessories['lateral-raises'].topReps).toBe(12)
  })

  it('tricep extensions push on THU, not TUE', () => {
    // FRI until it became the pull-ups day; THU is the next session they run in.
    expect(accessoryDef('tricep-ext')!.pushDay).toBe('THU')
    let s = defaultState('A')
    s.accessories['tricep-ext'].weight = 20
    s = completeDay(s, asPrescribed(s)) // TUE (tricep at prescribed reps, no push)
    s = advanceTo(s, 'THU')
    const thu = getPrescription(s)
    const tri = thu.exercises.find((e) => e.id === 'tricep-ext')!
    expect(tri.pushReps).toBe(true)
    expect(tri.sets.map((x) => x.reps)).toEqual([11, 11, 11, 11]) // flat scheme
    s = completeDay(s, asPrescribed(s))
    expect(s.accessories['tricep-ext'].topReps).toBe(11)
  })

  it('threshold hit increases weight and resets reps', () => {
    let s = defaultState('A')
    s.accessories['lateral-raises'].weight = 15
    s.accessories['lateral-raises'].topReps = 19 // push to 20 = threshold
    s = completeDay(s, asPrescribed(s)) // TUE push hits 20
    expect(s.accessories['lateral-raises'].weight).toBe(20)
    expect(s.accessories['lateral-raises'].topReps).toBe(12) // reset scheme top
  })

  it('holds the weight jump when there is no heavier pair, and keeps pushing reps', () => {
    // Declining the jump every week does not work: once the threshold is
    // reached the threshold branch is the only one that fires, so the rep
    // target freezes and the same proposal returns every push day.
    let s = defaultState('A')
    s.accessories['calf-raises'].weight = 40
    s.accessories['calf-raises'].topReps = 14 // one push from the threshold of 15
    s.accessories['calf-raises'].holdWeight = true

    const logged = asPrescribed(s)
    const ids = proposeChanges(s, logged).map((p) => p.id)
    expect(ids).toContain('push:calf-raises')
    expect(ids).not.toContain('threshold:calf-raises')

    s = completeDay(s, logged)
    expect(s.accessories['calf-raises'].weight).toBe(40) // unchanged
    expect(s.accessories['calf-raises'].topReps).toBe(15) // straight past the threshold
  })

  it('keeps climbing reps well beyond the threshold while held', () => {
    let s = defaultState('A')
    s.accessories['calf-raises'].weight = 40
    s.accessories['calf-raises'].topReps = 22
    s.accessories['calf-raises'].holdWeight = true
    s = completeDay(s, asPrescribed(s))
    expect(s.accessories['calf-raises'].topReps).toBe(23)
    expect(s.accessories['calf-raises'].weight).toBe(40)
  })

  it('offers the jump again as soon as the hold is cleared', () => {
    let s = defaultState('A')
    s.accessories['calf-raises'].weight = 40
    s.accessories['calf-raises'].topReps = 22 // banked well past the threshold
    s.accessories['calf-raises'].holdWeight = false // the heavier pair arrived
    const ids = proposeChanges(s, asPrescribed(s)).map((p) => p.id)
    expect(ids).toContain('threshold:calf-raises')

    s = completeDay(s, asPrescribed(s))
    expect(s.accessories['calf-raises'].weight).toBe(45)
    expect(s.accessories['calf-raises'].topReps).toBe(10)
  })

  it('leaves every other accessory alone', () => {
    let s = defaultState('A')
    s.accessories['calf-raises'].holdWeight = true
    s.accessories['lateral-raises'].weight = 15
    s.accessories['lateral-raises'].topReps = 19 // at its own threshold
    const ids = proposeChanges(s, asPrescribed(s)).map((p) => p.id)
    expect(ids).toContain('threshold:lateral-raises')
  })

  it('keeps a note that quotes a rep count honest', () => {
    // The flyes note repeats the threshold in prose, so moving the threshold
    // and forgetting the note leaves the card contradicting the rule. This
    // catches that rather than trusting anyone to remember.
    for (const def of ACCESSORIES) {
      const quoted = def.note?.match(/(\d+)\s+clean reps/)
      if (quoted) {
        expect(Number(quoted[1]), `${def.name} note vs threshold`).toBe(def.threshold)
      }
    }
  })

  it('takes dumbbell flyes to 20', () => {
    const def = accessoryDef('flyes')!
    expect(def.threshold).toBe(20)

    let s = defaultState('A')
    s.accessories['flyes'].weight = 20
    s.accessories['flyes'].topReps = 19
    const flyes = getPrescription(s).exercises.find((e) => e.id === 'flyes')!
    expect(flyes.sets.map((x) => x.reps)).toEqual([20, 20, 20, 20])

    s = completeDay(s, asPrescribed(s))
    expect(s.accessories['flyes'].weight).toBe(25)
    expect(s.accessories['flyes'].topReps).toBe(10)
  })

  it('runs lateral raises flat, to 20', () => {
    // The dumbbell step is 5lb — a third more load on a 15lb raise — so the
    // runway to the jump is long on purpose.
    const def = accessoryDef('lateral-raises')!
    expect(def.scheme).toBe('flat')
    expect(def.threshold).toBe(20)

    let s = defaultState('A')
    s.accessories['lateral-raises'].weight = 15
    s.accessories['lateral-raises'].topReps = 19
    const lat = getPrescription(s).exercises.find((e) => e.id === 'lateral-raises')!
    expect(lat.sets.map((x) => x.reps)).toEqual([20, 20, 20, 20])

    // 20 earns the jump; 19 would not have.
    s = completeDay(s, asPrescribed(s))
    expect(s.accessories['lateral-raises'].weight).toBe(20)
    expect(s.accessories['lateral-raises'].topReps).toBe(12)
  })

  it('rep schemes render correctly', () => {
    expect(accessorySetReps(12, 4, 'descending')).toEqual([12, 11, 10, 9])
    expect(accessorySetReps(10, 4, 'flat')).toEqual([10, 10, 10, 10])
  })
})

describe('which way round a carry is walked', () => {
  const carriesOn = (label: DayLabel) => {
    const s = { ...defaultState('A'), dayIx: dayIxOf(label) }
    return getPrescription(s).exercises.find((e) => e.id === 'carries')
  }

  it('starts clockwise and turns the other way each set', () => {
    expect([0, 1, 2, 3].map(turnFor)).toEqual(['cw', 'ccw', 'cw', 'ccw'])
  })

  it('puts a turn on every carry set', () => {
    const carries = carriesOn('THU')
    expect(carries?.sets.map((set) => set.turn)).toEqual(['cw', 'ccw', 'cw', 'ccw'])
  })

  it('walks the same way round on both of its days', () => {
    // The turn is the set number, not the day. SAT reads the same as THU, so
    // there is nothing to remember between sessions.
    expect(carriesOn('SAT')?.sets.map((set) => set.turn)).toEqual(
      carriesOn('THU')?.sets.map((set) => set.turn),
    )
  })

  it('comes out level, two turns each way', () => {
    const turns = carriesOn('THU')?.sets.map((set) => set.turn) ?? []
    expect(turns.filter((t) => t === 'cw')).toHaveLength(2)
    expect(turns.filter((t) => t === 'ccw')).toHaveLength(2)
  })

  it('leaves the holds that stay on the spot alone', () => {
    const rx = getPrescription({ ...defaultState('A'), dayIx: dayIxOf('THU') }) // deadhangs, plank, carries
    for (const id of ['deadhangs', 'plank']) {
      const ex = rx.exercises.find((e) => e.id === id)
      expect(ex?.sets.every((set) => set.turn === undefined)).toBe(true)
    }
  })
})

describe('four lifting days', () => {
  const at = (label: DayLabel) => getPrescription({ ...defaultState('A'), dayIx: dayIxOf(label) })

  it('has no pull-ups slot in the cycle', () => {
    // Pull-ups-only days are taken whenever they happen; see completePullUpsOnly.
    expect(DAY_SEQUENCE).not.toContain('FRI')
  })

  it('has barbell work on every day of the cycle', () => {
    for (const block of ['A', 'B'] as const) {
      for (const label of DAY_SEQUENCE) {
        const rx = getPrescription({ ...defaultState(block), dayIx: dayIxOf(label) })
        expect(rx.exercises.some((e) => e.kind === 'barbell'), `${block} ${label}`).toBe(true)
      }
    }
  })

  it('runs each accessory the intended number of times a week', () => {
    // Weekly frequency is the volume that matters for these, so a change to the
    // schedule must not quietly add or drop a session of anything. Wrist curls
    // are out and curls and tricep extensions each gained a day: arm work moved
    // from the forearms to the upper arms.
    const perWeek = new Map<string, number>()
    for (const label of DAY_SEQUENCE) {
      for (const id of ISOLATION_SCHEDULE[label]) perWeek.set(id, (perWeek.get(id) ?? 0) + 1)
    }
    expect(Object.fromEntries(perWeek)).toEqual({
      'lateral-raises': 3,
      'tricep-ext': 4,
      curls: 3,
      flyes: 2,
      'calf-raises': 2,
      'wrist-ext': 2,
      deadhangs: 2,
      plank: 2,
      carries: 2,
    })
  })

  it('never puts the same movement in a session twice', () => {
    for (const label of DAY_SEQUENCE) {
      const ids = ISOLATION_SCHEDULE[label]
      expect(new Set(ids).size, label).toBe(ids.length)
    }
  })

  it('keeps wrist work off the day that already loads grip hardest', () => {
    // Thursday already has deadlifts (or RDLs), deadhangs and carries.
    expect(ISOLATION_SCHEDULE.THU).not.toContain('wrist-ext')
    // And on Sunday it comes after the deadhangs, not before them — as do the
    // curls, so nothing tires the grip ahead of the hang.
    const sun = ISOLATION_SCHEDULE.SUN
    expect(sun.indexOf('wrist-ext')).toBeGreaterThan(sun.indexOf('deadhangs'))
    expect(sun.indexOf('curls')).toBeGreaterThan(sun.indexOf('deadhangs'))
  })

  it('keeps wrist curls out of the cycle and out of what Settings asks about, but still named', () => {
    for (const label of DAY_SEQUENCE) expect(ISOLATION_SCHEDULE[label], label).not.toContain('wrist-curls')
    expect(ACTIVE_ACCESSORIES.map((a) => a.id)).not.toContain('wrist-curls')
    expect(ACTIVE_ACCESSORIES).toHaveLength(ACCESSORIES.length - 1)
    // Sessions that logged them are still in the history and still need a name.
    expect(accessoryDef('wrist-curls')?.name).toBe('Wrist Curls')
    expect(defaultState('A').accessories['wrist-curls']).toBeDefined()
  })

  it('leaves every barbell session exactly where it was', () => {
    expect(at('TUE').exercises.filter((e) => e.kind === 'barbell').map((e) => e.name)).toContain('OHP')
    expect(at('THU').exercises.some((e) => e.kind === 'barbell' && e.name === 'Deadlift')).toBe(true)
  })

  it('names a session by what it was when it was logged', () => {
    let s = { ...defaultState('A'), dayIx: dayIxOf('THU') }
    s = completeDay(s, [], [])
    expect(s.history[s.history.length - 1].title).toBe('Deadlift Focus')
    expect(sessionTitle(s.history[s.history.length - 1])).toBe('Deadlift Focus')
  })

  it('still calls an Arms day an Arms day in the history', () => {
    // Logged before sessions recorded their name, on a FRI that had lifting in it.
    const old = {
      ts: 0,
      block: 'A' as const,
      month: 1,
      week: 1,
      dayLabel: 'FRI' as const,
      exercises: [{ kind: 'accessory' as const, id: 'curls', sets: [{ reps: 10, done: true }] }],
    }
    expect(sessionTitle(old)).toBe('Arms')
    // An old FRI with nothing but pull-ups in it gets today's name.
    expect(sessionTitle({ ...old, exercises: [{ kind: 'fpp' as const, id: 'pull-ups', sets: [] }] })).toBe('Pull-ups')
    // Other labels are unaffected.
    expect(sessionTitle({ ...old, dayLabel: 'THU', exercises: [] })).toBe('Deadlift Focus')
  })
})

describe('pausing the main program', () => {
  const paused = (extra: Partial<ProgramState> = {}) => ({ ...defaultState('A'), mainPaused: true, ...extra }) as ProgramState
  const cycle = (state: ProgramState) => {
    let s = state
    for (let i = 0; i < DAY_SEQUENCE.length; i++) s = completeDay(s, asPrescribed(s))
    return s
  }

  it('cycles the days but never turns the week over', () => {
    let s = paused({ month: 2, week: 3 })
    s = cycle(s)
    expect(currentDayLabel(s)).toBe('TUE')
    expect(s).toMatchObject({ month: 2, week: 3 })
    for (let i = 0; i < 5; i++) s = cycle(s)
    expect(s).toMatchObject({ block: 'A', month: 2, week: 3 })
  })

  it('keeps the S1 weight where the week puts it', () => {
    let s = paused({ week: 2 })
    s.barbell['OHP'].s1Base = 160
    const ohpS1 = (st: ProgramState) => getPrescription(st).exercises.find((e) => e.id === 'OHP' && e.type === 'S1')!
    expect(ohpS1(s).sets[0].weight).toBe(165)
    s = cycle(cycle(s))
    expect(ohpS1(s).sets[0].weight).toBe(165)
  })

  it('never rolls the month, so never offers the monthly bump', () => {
    const s = paused({ week: 4, dayIx: dayIxOf('SUN') })
    s.barbell['OHP'].s1Base = 140
    expect(peekNext(s)).toMatchObject({ week: 4, monthRolled: false })
    expect(proposeChanges(s, asPrescribed(s)).some((p) => p.kind === 's1-monthly-bump')).toBe(false)
    expect(completeDay(s, asPrescribed(s))).toMatchObject({ month: 1, week: 4 })
  })

  it('prescribes no rep push, and offers none', () => {
    const s = paused()
    s.accessories['lateral-raises'].weight = 15
    const lat = getPrescription(s).exercises.find((e) => e.id === 'lateral-raises')!
    expect(lat.pushReps).toBe(false)
    expect(lat.sets.map((x) => x.reps)).toEqual([12, 12, 12, 12])
    // Even beating the old push target earns nothing while paused.
    const logged = asPrescribed(s).map((e) =>
      e.id === 'lateral-raises' ? { ...e, sets: e.sets.map((set) => ({ ...set, reps: 14 })) } : e,
    )
    expect(proposeChanges(s, logged).some((p) => p.kind === 'accessory-push')).toBe(false)
    expect(completeDay(s, logged).accessories['lateral-raises'].topReps).toBe(12)
  })

  it('does not apply a held change even if it is passed in as accepted', () => {
    const s = paused()
    s.accessories['lateral-raises'].weight = 15
    const next = completeDay(s, asPrescribed(s), ['push:lateral-raises'])
    expect(next.accessories['lateral-raises'].topReps).toBe(12)
  })

  it('freezes hold streaks — a clean session does not build one, a short one does not break it', () => {
    let s = paused()
    s.holds['plank'].cleanStreak = 1
    s = advanceTo(s, 'THU')
    s = completeDay(s, asPrescribed(s))
    expect(s.holds['plank'].cleanStreak).toBe(1)
    const short = (st: ProgramState) =>
      asPrescribed(st).map((e) => (e.id === 'plank' ? { ...e, sets: e.sets.map((set) => ({ ...set, seconds: 3 })) } : e))
    s = advanceTo(s, 'SUN')
    s = completeDay(s, short(s))
    expect(s.holds['plank'].cleanStreak).toBe(1)
    expect(getPrescription(advanceTo(s, 'THU')).exercises.find((e) => e.id === 'plank')!.flags.join()).not.toContain('streak')
  })

  it('still offers to save a weight you actually lifted', () => {
    const s = paused()
    const logged = asPrescribed(s).map((e) =>
      e.id === 'OHP' && e.type === 'S2' ? { ...e, sets: e.sets.map((set) => ({ ...set, weight: 115 })) } : e,
    )
    const p = proposeChanges(s, logged).find((x) => x.id === 'w:S2:OHP')
    expect(p?.kind).toBe('weight-update')
    expect(completeDay(s, logged, ['w:S2:OHP']).barbell['OHP'].s2).toBe(115)
  })

  it('picks up exactly where it stopped when resumed', () => {
    let s = paused({ week: 2 })
    s = cycle(cycle(s))
    expect(s.week).toBe(2)
    s = { ...s, mainPaused: false }
    s = cycle(s)
    expect(s.week).toBe(3)
  })

  it('leaves the pull-up ladder running', () => {
    const s = paused({ fpp: { mode: 'ladder', goal: 5, table: '3RM', day: 1, startDay: 1 } })
    const rungs = { kind: 'fpp' as const, id: 'pull-ups', sets: [3, 2, 1, 1].map((reps) => ({ reps, done: true })) }
    expect(proposeChanges(s, [rungs]).some((p) => p.id === 'fpp:advance')).toBe(true)
    expect(completeDay(s, [rungs]).fpp.day).toBe(2)
  })
})

describe('pausing the pull-up ladder', () => {
  const ladder = (day: number) =>
    ({ ...defaultState('A'), fpp: { mode: 'ladder', goal: 5, table: '3RM', day, startDay: 1, paused: true } }) as ProgramState
  const rungs = (reps: number[], done = true) => ({
    kind: 'fpp' as const,
    id: 'pull-ups',
    sets: reps.map((r) => ({ reps: r, done })),
  })

  it('holds the day when every rung is done', () => {
    const s = ladder(1)
    expect(proposeChanges(s, [rungs([3, 2, 1, 1])]).some((p) => p.id.startsWith('fpp:'))).toBe(false)
    expect(completeDay(s, [rungs([3, 2, 1, 1])]).fpp.day).toBe(1)
  })

  it('does not back off when rungs are left undone', () => {
    const s = ladder(9)
    expect(completeDay(s, [rungs([4, 3, 3, 2, 1], false)]).fpp.day).toBe(9)
  })

  it('still lets a ladder rest day pass, so a pause never leaves you with no pull-ups', () => {
    const s = ladder(6) // 3RM Day 6 is off
    expect(proposeChanges(s, [rungs([])]).some((p) => p.id === 'fpp:advance')).toBe(true)
    expect(completeDay(s, [rungs([])]).fpp.day).toBe(7)
  })

  it('leaves the main program progressing', () => {
    let s = ladder(1)
    s.accessories['lateral-raises'].weight = 15
    expect(proposeChanges(s, asPrescribed(s)).some((p) => p.id === 'push:lateral-raises')).toBe(true)
    s = { ...s, dayIx: dayIxOf('SUN') }
    expect(completeDay(s, asPrescribed(s)).week).toBe(2)
  })
})

describe('moving a program between shapes of the cycle', () => {
  // Version 1: the original five days, no marker.
  const v1 = (dayIx: number, extra: Partial<ProgramState> = {}) =>
    ({ ...defaultState('A'), dayIx, scheduleVersion: undefined, ...extra }) as ProgramState
  // Version 2: seven positions, rest days in them.
  const V2: DayLabel[] = ['TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN', 'MON']
  const v2 = (label: DayLabel, extra: Partial<ProgramState> = {}) =>
    ({ ...defaultState('A'), dayIx: V2.indexOf(label), scheduleVersion: 2, ...extra }) as ProgramState
  // Version 3: five again, Friday the pull-ups-only slot.
  const V3: DayLabel[] = ['TUE', 'THU', 'FRI', 'SAT', 'SUN']
  const v3 = (label: DayLabel, extra: Partial<ProgramState> = {}) =>
    ({ ...defaultState('A'), dayIx: V3.indexOf(label), scheduleVersion: 3, ...extra }) as ProgramState

  it('leaves a program from before rest days pointing at the same session', () => {
    // Version 1's Friday was the Arms day, which no longer has a slot; it moves
    // on to the next session in the same week. Every other day stays put.
    for (const [oldIx, label] of [[0, 'TUE'], [1, 'THU'], [2, 'SAT'], [3, 'SAT'], [4, 'SUN']] as const) {
      const s = normalizeState(v1(oldIx, { week: 2 }))
      expect(currentDayLabel(s), `v1 ${oldIx}`).toBe(label)
      expect(s.week).toBe(2)
    }
  })

  it('keeps every lifting day from the seven-position cycle on the same session', () => {
    for (const label of ['TUE', 'THU', 'SAT', 'SUN'] as const) {
      const s = normalizeState(v2(label, { week: 2 }))
      expect(currentDayLabel(s), label).toBe(label)
      expect(s.week).toBe(2)
    }
    // Its Friday moves on to Saturday's session, in the same week.
    expect(normalizeState(v2('FRI', { week: 2 }))).toMatchObject({ week: 2, dayIx: dayIxOf('SAT') })
  })

  it('moves a program sitting on the mid-week rest day on to the next session', () => {
    const s = normalizeState(v2('WED', { week: 3 }))
    expect(currentDayLabel(s)).toBe('THU')
    expect(s.week).toBe(3)
  })

  it('moves a program sitting on the closing rest day into the next week', () => {
    // Monday closed the week, so what comes after it is next week's first day,
    // not this week's — landing on this week's would repeat a whole week.
    const s = normalizeState(v2('MON', { month: 2, week: 2 }))
    expect(currentDayLabel(s)).toBe('TUE')
    expect(s.month).toBe(2)
    expect(s.week).toBe(3)
  })

  it('rolls the month and the block when the closing rest day ended them', () => {
    expect(normalizeState(v2('MON', { month: 1, week: 4 }))).toMatchObject({ month: 2, week: 1, dayIx: 0 })
    expect(normalizeState(v2('MON', { month: 4, week: 4 }))).toMatchObject({ block: 'B', month: 1, week: 1, dayIx: 0 })
  })

  it('does not move a program that has already been moved', () => {
    const once = normalizeState(v2('WED'))
    expect(currentDayLabel(once)).toBe('THU')
    // Normalising runs on every load, so this has to be idempotent — a second
    // pass must not shunt Thursday along to Friday.
    expect(currentDayLabel(normalizeState(once))).toBe('THU')
    expect(currentDayLabel(normalizeState(normalizeState(once)))).toBe('THU')
    expect(once.scheduleVersion).toBe(4)
  })

  it('moves the position a queued change is waiting for', () => {
    const change = (due: { block: 'A'; month: number; week: number; dayIx: number }) => ({
      id: 'push:lateral-raises',
      label: 'Lateral Raises: top-set reps 12 → 13',
      schedule: 'next-week' as const,
      due,
      dueSeq: 9,
      effect: { target: 'accessory' as const, id: 'lateral-raises', topReps: 13 },
    })
    const sat = normalizeState(v2('TUE', { pending: [change({ block: 'A', month: 2, week: 1, dayIx: V2.indexOf('SAT') })] }))
    expect(DAY_SEQUENCE[sat.pending![0].due.dayIx]).toBe('SAT')
    // dueSeq counts completed sessions rather than naming a position, so it is
    // left exactly as it was.
    expect(sat.pending![0].dueSeq).toBe(9)

    const wed = normalizeState(v2('TUE', { pending: [change({ block: 'A', month: 2, week: 1, dayIx: V2.indexOf('WED') })] }))
    expect(wed.pending![0].due).toMatchObject({ week: 1, dayIx: dayIxOf('THU') })
  })

  it('leaves a session in progress attached to the day it was started on', () => {
    // The draft is matched by block-month-week-label, and the labels did not
    // change — which is the whole reason they were left alone.
    const draft = {
      dayKey: 'A-1-1-THU',
      exercises: [{ kind: 'hold' as const, id: 'plank', sets: [{ seconds: 60, done: true }] }],
      rungs: {},
    }
    const s = normalizeState(v2('THU', { draft }))
    const rx = getPrescription(s)
    expect(`${rx.block}-${rx.month}-${rx.week}-${rx.dayLabel}`).toBe('A-1-1-THU')
    expect(s.draft).toEqual(draft)
  })

  it('moves a program off the old pull-ups slot on to the next lifting session', () => {
    for (const label of ['TUE', 'THU', 'SAT', 'SUN'] as const) {
      expect(currentDayLabel(normalizeState(v3(label, { week: 3 }))), label).toBe(label)
    }
    const moved = normalizeState(v3('FRI', { month: 2, week: 3 }))
    expect(moved).toMatchObject({ month: 2, week: 3, dayIx: dayIxOf('SAT'), scheduleVersion: 4 })
    expect(normalizeState(moved)).toMatchObject({ month: 2, week: 3, dayIx: dayIxOf('SAT') })
  })

  it('takes pull-ups ticked on the old Friday slot along with it', () => {
    const draft = { dayKey: 'A-1-3-FRI', exercises: [], rungs: { 0: true, 1: true }, singles: 0 }
    const s = normalizeState(v3('FRI', { week: 3, draft }))
    expect(s.draft).toEqual({ ...draft, dayKey: 'A-1-3-SAT' })
    // Which is the key Today looks for, so the ticks are on screen.
    const rx = getPrescription(s)
    expect(s.draft?.dayKey).toBe(draftKey(rx, rx.dayLabel))
  })

  it('leaves a draft from some other day where it was', () => {
    const draft = { dayKey: 'A-1-2-FRI', exercises: [], rungs: { 0: true }, singles: 0 }
    expect(normalizeState(v3('FRI', { week: 3, draft })).draft).toEqual(draft)
  })

  it('reads a position it cannot account for as the start of the cycle', () => {
    expect(currentDayLabel(normalizeState(v1(99)))).toBe('TUE')
  })

  it('stamps a new program with the current version', () => {
    expect(defaultState('A').scheduleVersion).toBe(4)
  })

  it('leaves alone a version it has never heard of', () => {
    const future = { ...defaultState('A'), dayIx: 3, scheduleVersion: 99 } as ProgramState
    expect(normalizeState(future)).toMatchObject({ dayIx: 3, scheduleVersion: 99 })
  })
})

describe('folding back a program saved while holds were per-day', () => {
  it('collapses the two days into one target', () => {
    const raw = {
      ...defaultState('A'),
      holds: {
        'carries:THU': { topSeconds: 30, cleanStreak: 0 },
        'carries:SAT': { topSeconds: 45, cleanStreak: 2 },
      },
    }
    const s = normalizeState(raw as never)
    // The longer of the two, so nothing already earned is quietly taken away.
    expect(s.holds['carries']).toEqual({ topSeconds: 45, cleanStreak: 2 })
    expect(s.holds['carries:THU']).toBeUndefined()
  })

  it('leaves a program that never went per-day alone', () => {
    const raw = { ...defaultState('A'), holds: { plank: { topSeconds: 60, cleanStreak: 1 } } }
    const s = normalizeState(raw as never)
    expect(s.holds['plank']).toEqual({ topSeconds: 60, cleanStreak: 1 })
  })

  it('fills in any hold the saved program is missing', () => {
    const s = normalizeState({ ...defaultState('A'), holds: {} } as never)
    for (const h of HOLDS) expect(s.holds[h.id], h.id).toBeDefined()
  })
})

describe('timed holds', () => {
  it('descends 5s per set', () => {
    expect(holdSetSeconds(30, 4)).toEqual([30, 25, 20, 15])
  })

  it('adds 5s to every set after 4 clean sessions, two weeks of a hold', () => {
    let s = defaultState('A')
    s.holds['plank'].topSeconds = 30
    // Plank appears THU and SUN
    for (const [label, streak] of [['THU', 1], ['SUN', 2], ['THU', 3]] as const) {
      s = advanceTo(s, label)
      s = completeDay(s, asPrescribed(s))
      expect(s.holds['plank']).toEqual({ topSeconds: 30, cleanStreak: streak })
    }
    s = advanceTo(s, 'SUN')
    s = completeDay(s, asPrescribed(s))
    expect(s.week).toBe(3)
    expect(s.holds['plank']).toEqual({ topSeconds: 35, cleanStreak: 0 })
  })

  it('a dropped set breaks the streak', () => {
    let s = defaultState('A')
    s.holds['plank'].cleanStreak = 1
    s = advanceTo(s, 'THU')
    const logged = asPrescribed(s).map((e) =>
      e.id === 'plank'
        ? { ...e, sets: e.sets.map((set, i) => (i === 3 ? { ...set, done: false } : set)) }
        : e,
    )
    s = completeDay(s, logged) // THU with a miss
    expect(s.holds['plank'].cleanStreak).toBe(0)
  })

  it('a set held short of its target breaks the streak, even ticked off', () => {
    // Ticking means "I did this" and a blank box is filled with what was
    // prescribed, so the number in the box is the claim. Reading only the tick
    // let an 8-second plank bank a clean session toward +5s.
    let s = defaultState('A')
    s.holds['plank'].topSeconds = 30
    s = advanceTo(s, 'THU')
    const logged = asPrescribed(s).map((e) =>
      e.id === 'plank' ? { ...e, sets: e.sets.map((set) => ({ ...set, seconds: 8 })) } : e,
    )
    s = completeDay(s, logged) // THU, plank held 8s against 30·25·20·15
    expect(s.holds['plank'].cleanStreak).toBe(0)
  })

  it('counts a set held past its target', () => {
    let s = defaultState('A')
    s.holds['plank'].topSeconds = 30
    s = advanceTo(s, 'THU')
    const logged = asPrescribed(s).map((e) =>
      e.id === 'plank'
        ? { ...e, sets: e.sets.map((set) => ({ ...set, seconds: (set.seconds ?? 0) + 4 })) }
        : e,
    )
    s = completeDay(s, logged)
    expect(s.holds['plank'].cleanStreak).toBe(1)
  })

  it('breaks the streak when only the last, shortest set comes up short', () => {
    let s = defaultState('A')
    s.holds['plank'].topSeconds = 30
    s = advanceTo(s, 'THU')
    const logged = asPrescribed(s).map((e) =>
      e.id === 'plank'
        ? { ...e, sets: e.sets.map((set, i) => (i === 3 ? { ...set, seconds: 11 } : set)) }
        : e,
    )
    s = completeDay(s, logged) // 30·25·20·11 against 30·25·20·15
    expect(s.holds['plank'].cleanStreak).toBe(0)
  })

  it('treats carries like any other hold, with no way to excuse a short set', () => {
    // Thursday carries were once forgiven by hand. Every hold has a harder day
    // and an easier one — deadhangs run that same Thursday — so one of them
    // carrying an excuse was a patch rather than a rule.
    let s = defaultState('A')
    s.holds['carries'].cleanStreak = 1
    s = advanceTo(s, 'THU')
    const logged = asPrescribed(s).map((e) =>
      e.id === 'carries'
        ? { ...e, sets: e.sets.map((set) => ({ ...set, seconds: 5, gripFatigue: true })) }
        : e,
    )
    s = completeDay(s, logged) // THU: short, and the old tag means nothing
    expect(s.holds['carries'].cleanStreak).toBe(0)
    expect(s.holds['carries'].topSeconds).toBe(30)
  })

  it('breaks the streak on a dropped carry set, tag or no tag', () => {
    let s = defaultState('A')
    s.holds['carries'].cleanStreak = 1
    s = advanceTo(s, 'THU')
    const logged = asPrescribed(s).map((e) =>
      e.id === 'carries'
        ? {
            ...e,
            sets: e.sets.map((set, i) =>
              i === 3 ? { ...set, done: false, gripFatigue: true } : set,
            ),
          }
        : e,
    )
    s = completeDay(s, logged) // THU: a dropped set is a dropped set
    expect(s.holds['carries'].topSeconds).toBe(30)
    expect(s.holds['carries'].cleanStreak).toBe(0)
  })

  it('grip-fatigue tag does NOT protect carries on SAT', () => {
    let s = defaultState('A')
    s.holds['carries'].cleanStreak = 1
    s = advanceTo(s, 'SAT')
    expect(currentDayLabel(s)).toBe('SAT')
    const logged = asPrescribed(s).map((e) =>
      e.id === 'carries'
        ? {
            ...e,
            sets: e.sets.map((set, i) =>
              i === 3 ? { ...set, done: false, gripFatigue: true } : set,
            ),
          }
        : e,
    )
    s = completeDay(s, logged)
    expect(s.holds['carries'].cleanStreak).toBe(0)
  })
})

describe('suggested changes (nothing is forced)', () => {
  it('proposes a rep push and applies it only when accepted', () => {
    let s = defaultState('A')
    s.accessories['lateral-raises'].weight = 15
    const logged = asPrescribed(s)
    const proposals = proposeChanges(s, logged)
    expect(proposals.some((p) => p.id === 'push:lateral-raises')).toBe(true)
    // Declined: reps stay put
    const declined = completeDay(s, logged, [])
    expect(declined.accessories['lateral-raises'].topReps).toBe(12)
    // Accepted: reps advance
    const acceptedState = completeDay(s, logged, ['push:lateral-raises'])
    expect(acceptedState.accessories['lateral-raises'].topReps).toBe(13)
  })

  it('declined threshold bump keeps weight and reps unchanged', () => {
    let s = defaultState('A')
    s.accessories['lateral-raises'].weight = 15
    s.accessories['lateral-raises'].topReps = 19
    const logged = asPrescribed(s)
    expect(proposeChanges(s, logged).some((p) => p.id === 'threshold:lateral-raises')).toBe(true)
    s = completeDay(s, logged, [])
    expect(s.accessories['lateral-raises'].weight).toBe(15)
    expect(s.accessories['lateral-raises'].topReps).toBe(19) // declined, so untouched
  })

  it('declined hold bump keeps the streak banked and re-proposes next clean session', () => {
    let s = defaultState('A')
    s.holds['plank'].cleanStreak = 3
    s = advanceTo(s, 'THU') // plank doesn't run before this
    const thuLog = asPrescribed(s)
    expect(proposeChanges(s, thuLog).some((p) => p.id === 'hold:plank')).toBe(true)
    s = completeDay(s, thuLog, []) // decline the +5s
    expect(s.holds['plank'].topSeconds).toBe(30)
    expect(s.holds['plank'].cleanStreak).toBe(4) // banked, not lost
    s = advanceTo(s, 'SUN') // the next day plank runs
    const sunLog = asPrescribed(s)
    expect(proposeChanges(s, sunLog).some((p) => p.id === 'hold:plank')).toBe(true) // re-proposed
    s = completeDay(s, sunLog, ['hold:plank'])
    expect(s.holds['plank'].topSeconds).toBe(35)
    expect(s.holds['plank'].cleanStreak).toBe(0)
  })

  it('proposes S1 monthly bumps on month rollover, applied per-lift by acceptance', () => {
    let s = defaultState('A')
    s.barbell['OHP'].s1Base = 160
    s.barbell['Deadlift'].s1Base = 300
    s = completeWeeks(s, 4 - 1) // through week 3
    // The month rolls when the cycle's last day is finished.
    s = advanceTo(s, 'SUN')
    const lastLog = asPrescribed(s)
    const props = proposeChanges(s, lastLog)
    expect(props.some((p) => p.id === 's1:OHP')).toBe(true)
    expect(props.some((p) => p.id === 's1:Deadlift')).toBe(true)
    s = completeDay(s, lastLog, ['s1:OHP']) // accept OHP, decline Deadlift
    expect(s.month).toBe(2)
    expect(s.barbell['OHP'].s1Base).toBe(165)
    expect(s.barbell['Deadlift'].s1Base).toBe(300)
  })

  it('peekNext reports the position completing today would reach', () => {
    const s = defaultState('A')
    const n = peekNext(s)
    expect(n.dayLabel).toBe('THU')
    expect(n.title).toBe('Deadlift Focus')
    expect(n.week).toBe(1)
    expect(n.blockSwitched).toBe(false)
  })
})

describe('lifts run at more than one rep scheme', () => {
  it('splits exactly the roles the program runs at two schemes', () => {
    const fieldsFor = (block: 'A' | 'B', exercise: string) =>
      weightFieldsFor(block).find((r) => r.exercise === exercise)!.fields.map((f) => f.label)

    // Block A: bench maintenance is 2×4 on Tuesday but 2×2 on Sat/Sun.
    expect(fieldsFor('A', 'Bench Press')).toEqual(['Maint ×2', 'Maint ×4'])
    // Block A: RDL is a heavy triple and back-off eights on the same Saturday.
    expect(fieldsFor('A', 'RDL')).toEqual(['S2 ×3', 'S2 ×8'])
    // Block B: OHP maintenance runs at three different schemes.
    expect(fieldsFor('B', 'OHP')).toEqual(['Maint ×2', 'Maint ×3', 'Maint ×4'])
    expect(fieldsFor('B', 'Barbell Row')).toEqual(['Maint ×3', 'Maint ×6'])
    expect(fieldsFor('B', 'RDL')).toEqual(['Maint ×3', 'Maint ×8'])
  })

  it('does not split rows that differ only in set count', () => {
    // Block A rows are 3×6 and 2×6 — the same load, done twice or three times.
    expect(hasMultipleSchemes('A', 'Barbell Row', 'S2')).toBe(false)
    expect(weightFieldsFor('A').find((r) => r.exercise === 'Barbell Row')!.fields.map((f) => f.label)).toEqual([
      'S1 base',
      'S2',
    ])
  })

  it('prescribes each scheme its own weight', () => {
    const s = defaultState('A')
    s.barbell['Bench Press'] = { maint: 175, slots: { 'MAINT:2': 195 } }
    const tuesday = getPrescription(s).exercises.find((e) => e.id === 'Bench Press')!
    expect(tuesday.sets[0].reps).toBe(4)
    expect(tuesday.sets[0].weight).toBe(175) // no ×4 override, so the role weight

    const sat = skipTo(s, 'SAT')
    const saturday = getPrescription(sat).exercises.find((e) => e.id === 'Bench Press')!
    expect(saturday.sets[0].reps).toBe(2)
    expect(saturday.sets[0].weight).toBe(195) // the ×2 override wins
  })

  it('pre-fills a newly split scheme from the existing single weight', () => {
    const s = defaultState('A')
    s.barbell['Bench Press'] = { maint: 185 }
    const fields = weightFieldsFor('A').find((r) => r.exercise === 'Bench Press')!.fields
    // Nothing stored per scheme yet, so both read the old single number.
    expect(fields.map((f) => readWeight(s, 'Bench Press', f))).toEqual([185, 185])
  })

  it('saves each scheme separately instead of overwriting the other', () => {
    let s = defaultState('A')
    s.barbell['Bench Press'] = { maint: 185 }

    // Tuesday's 2×4 logged at 175
    const tueLog = [
      { kind: 'barbell' as const, id: 'Bench Press', type: 'MAINT' as const, sets: [{ weight: 175, reps: 4, done: true }] },
    ]
    const tueProposal = proposeChanges(s, tueLog).find((p) => p.id === 'w:slot:Bench Press:MAINT:4')
    expect(tueProposal).toBeDefined()
    s = completeDay(s, tueLog, ['w:slot:Bench Press:MAINT:4'])
    expect(s.barbell['Bench Press'].slots).toEqual({ 'MAINT:4': 175 })

    // Saturday's 2×2 logged at 195 — must not disturb the ×4 weight
    s = skipTo(s, 'SAT')
    const satLog = [
      { kind: 'barbell' as const, id: 'Bench Press', type: 'MAINT' as const, sets: [{ weight: 195, reps: 2, done: true }] },
    ]
    s = completeDay(s, satLog, ['w:slot:Bench Press:MAINT:2'])
    expect(s.barbell['Bench Press'].slots).toEqual({ 'MAINT:4': 175, 'MAINT:2': 195 })
  })

  it('stops proposing once each scheme matches what is logged', () => {
    const s = defaultState('A')
    s.barbell['Bench Press'] = { maint: 185, slots: { 'MAINT:4': 175 } }
    const log = [
      { kind: 'barbell' as const, id: 'Bench Press', type: 'MAINT' as const, sets: [{ weight: 175, reps: 4, done: true }] },
    ]
    expect(proposeChanges(s, log).some((p) => p.id.startsWith('w:slot:Bench Press'))).toBe(false)
  })

  it('proposes both RDL schemes from one Saturday rather than cancelling out', () => {
    let s = defaultState('A')
    for (let i = 0; i < 3; i++) s = completeDay(s, [], [])
    const log = [
      { kind: 'barbell' as const, id: 'RDL', type: 'S2' as const, sets: [{ weight: 245, reps: 3, done: true }] },
      { kind: 'barbell' as const, id: 'RDL', type: 'S2' as const, sets: [{ weight: 185, reps: 8, done: true }] },
    ]
    const ids = proposeChanges(s, log).map((p) => p.id)
    expect(ids).toContain('w:slot:RDL:S2:3')
    expect(ids).toContain('w:slot:RDL:S2:8')
  })

  // The regression: a set was filed under the reps typed in, so one that came up
  // short looked like a different slot.
  describe('when a set comes up short', () => {
    const thursday = (): ProgramState => {
      const s = defaultState('B')
      s.dayIx = DAY_SEQUENCE.indexOf('THU')
      s.barbell.RDL = { maint: 150, slots: { 'MAINT:3': 190, 'MAINT:8': 150 } }
      s.barbell.OHP = { maint: 80, slots: { 'MAINT:2': 100, 'MAINT:3': 90, 'MAINT:4': 80 } }
      return s
    }
    const logged = (s: ProgramState, id: string, plannedReps: number, weight: number, reps: number) =>
      draftFrom(getPrescription(s).exercises).map((e) =>
        e.id === id && e.plannedReps === plannedReps
          ? { ...e, sets: e.sets.map((set) => ({ ...set, weight, reps, done: true })) }
          : e,
      )
    const saves = (s: ProgramState, log: LoggedExercise[]) =>
      proposeChanges(s, log).filter((p) => p.kind === 'weight-update').map((p) => p.id)

    it('saves a new weight where the program will read it', () => {
      const s = thursday()
      const log = logged(s, 'RDL', 8, 160, 7)
      expect(saves(s, log)).toEqual(['w:slot:RDL:MAINT:8'])
      const next = completeDay(s, log)
      expect(next.barbell.RDL.slots).toEqual({ 'MAINT:3': 190, 'MAINT:8': 160 })
    })

    it('offers nothing when the weight was the one asked for', () => {
      const s = thursday()
      expect(saves(s, logged(s, 'RDL', 8, 150, 7))).toEqual([])
    })

    it("does not take the 4s stopping at 3 for the 3s' weight", () => {
      const s = thursday()
      const log = logged(s, 'OHP', 4, 80, 3)
      expect(saves(s, log)).toEqual([])
      expect(completeDay(s, log).barbell.OHP).toEqual(s.barbell.OHP)
    })

    it('does not muddle a triple with eights that stopped at three', () => {
      const s = thursday()
      const log = logged(s, 'RDL', 8, 160, 3).map((e) =>
        e.plannedReps === 3 ? { ...e, sets: e.sets.map((set) => ({ ...set, weight: 195, done: true })) } : e,
      )
      expect(saves(s, log)).toEqual(['w:slot:RDL:MAINT:3', 'w:slot:RDL:MAINT:8'])
    })

    it('still suggests that weight next time when none is saved', () => {
      let s = thursday()
      s.barbell.RDL = {}
      s = completeDay(s, logged(s, 'RDL', 8, 160, 7), [])
      s.dayIx = DAY_SEQUENCE.indexOf('THU')
      const [triple, eights] = getPrescription(s).exercises.filter((e) => e.id === 'RDL')
      expect(triple.sets[0].weight).toBeNull()
      expect(eights.sets[0].weight).toBe(160)
    })
  })
})

describe('weight suggestions (log anything, save if you want)', () => {
  // Log a session with an explicit weight on every set of one exercise.
  function logWith(state: ProgramState, id: string, type: string | undefined, weight: number) {
    return asPrescribed(state).map((e) =>
      e.id === id && e.type === type
        ? { ...e, sets: e.sets.map((s) => ({ ...s, weight })) }
        : e,
    )
  }

  it('suggests the last logged weight when nothing is stored in settings', () => {
    let s = defaultState('A')
    expect(getPrescription(s).exercises.find((e) => e.id === 'OHP' && e.type === 'S2')!.sets[0].weight).toBeNull()
    s = completeDay(s, logWith(s, 'OHP', 'S2', 115), []) // decline saving it
    // The next day that runs OHP 3×4 S2 — the same slot shape
    s = advanceTo(s, 'THU')
    const thu = getPrescription(s).exercises.find((e) => e.id === 'OHP' && e.type === 'S2')!
    expect(thu.sets[0].weight).toBe(115)
    expect(thu.weightSource).toBe('history')
  })

  it('keeps same-exercise slots of different shapes apart', () => {
    let s = defaultState('A')
    s = advanceTo(s, 'SAT')
    expect(currentDayLabel(s)).toBe('SAT')
    // Saturday runs RDL as a 1×3 and a 2×8 — log them at different weights
    const logged = asPrescribed(s).map((e) =>
      e.id === 'RDL'
        ? { ...e, sets: e.sets.map((set) => ({ ...set, weight: e.sets.length === 1 ? 245 : 185 })) }
        : e,
    )
    s = completeDay(s, logged, [])
    s = advanceTo(s, 'SAT') // back round to it
    const rx = getPrescription(s).exercises.filter((e) => e.id === 'RDL')
    expect(rx[0].sets[0].weight).toBe(245) // the 1×3
    expect(rx[1].sets[0].weight).toBe(185) // the 2×8
  })

  it('offers to save a logged S2 weight, and only applies it when accepted', () => {
    const s = defaultState('A')
    const logged = logWith(s, 'OHP', 'S2', 115)
    expect(proposeChanges(s, logged).some((p) => p.id === 'w:S2:OHP')).toBe(true)
    expect(completeDay(s, logged, []).barbell['OHP'].s2).toBeUndefined()
    expect(completeDay(s, logged, ['w:S2:OHP']).barbell['OHP'].s2).toBe(115)
  })

  it('derives the S1 base from a weight logged mid-wave', () => {
    let s = defaultState('A')
    s.barbell['OHP'].s1Base = 160
    s = completeWeeks(s, 1) // now Week 2: suggestion would be 165
    const logged = logWith(s, 'OHP', 'S1', 170)
    const p = proposeChanges(s, logged).find((p) => p.id === 'w:S1:OHP')!
    expect(p.label).toContain('160 → 165')
    s = completeDay(s, logged, ['w:S1:OHP'])
    expect(s.barbell['OHP'].s1Base).toBe(165)
  })

  it('does not guess a stored weight when one role is logged at two weights', () => {
    let s = defaultState('A')
    s = advanceTo(s, 'SAT')
    const logged = asPrescribed(s).map((e) =>
      e.id === 'RDL' ? { ...e, sets: e.sets.map((set) => ({ ...set, weight: e.sets.length === 1 ? 245 : 185 })) } : e,
    )
    expect(proposeChanges(s, logged).some((p) => p.id === 'w:S2:RDL')).toBe(false)
  })

})

describe('in-progress session', () => {
  it('is part of the synced state so another device can see it', () => {
    const s = defaultState('A')
    const draft = { dayKey: 'A-1-1-TUE', exercises: [], rungs: { 0: true } }
    // Whatever holds the state syncs it; the engine just has to carry it.
    expect(normalizeState({ ...s, draft }).draft).toEqual(draft)
  })

  it('defaults to nothing in progress, and survives an older export', () => {
    expect(defaultState('A').draft).toBeNull()
    const legacy = { ...defaultState('A') } as Record<string, unknown>
    delete legacy.draft
    expect(normalizeState(legacy as never).draft).toBeNull()
  })

  it('resets pull-up singles for the next session, even on the same calendar day', () => {
    // The bug: singles were counted by wall-clock date, so finishing one day and
    // starting the next the same evening arrived with them already counted.
    const s = {
      ...defaultState('A'),
      draft: { dayKey: 'A-1-1-TUE', exercises: [], rungs: {}, singles: 5 },
    }
    const next = completeDay(s, [], [], Date.now())
    expect(next.draft).toBeNull() // next session starts at zero
    expect(next.fppLog).toHaveLength(5) // but the five are recorded for good
  })

  it('only records singles when that is the mode in use', () => {
    const s = {
      ...defaultState('A'),
      fpp: { ...defaultState('A').fpp, mode: 'ladder' as const, table: '3RM' as const },
      draft: { dayKey: 'A-1-1-TUE', exercises: [], rungs: {}, singles: 4 },
    }
    expect(completeDay(s, [], []).fppLog).toHaveLength(0)
  })

  it('is cleared once the session is logged', () => {
    const s = { ...defaultState('A'), draft: { dayKey: 'A-1-1-TUE', exercises: [], rungs: {} } }
    expect(completeDay(s, [], []).draft).toBeNull()
  })
})

describe('pull-up ladder rides with the session', () => {
  function ladderState() {
    let s = startLadder(defaultState('A'), 6) // 5RM, day 7 → 6·5·4·3·2
    return s
  }
  const entry = (done: boolean[]) => ({
    kind: 'fpp' as const,
    id: 'pull-ups',
    sets: done.map((d, i) => ({ reps: 6 - i, done: d })),
  })

  it('advances the ladder when every rung was done', () => {
    const s = ladderState()
    const logged = [entry([true, true, true, true, true])]
    expect(proposeChanges(s, logged).some((p) => p.id === 'fpp:advance')).toBe(true)
    expect(completeDay(s, logged, ['fpp:advance']).fpp.day).toBe(8)
  })

  it("backs off a week when the day wasn't finished", () => {
    const s = ladderState() // day 7
    const logged = [entry([true, true, true, false, false])]
    const proposal = proposeChanges(s, logged).find((p) => p.id === 'fpp:backoff')
    expect(proposal?.label).toContain('back off a week')
    expect(completeDay(s, logged, ['fpp:backoff']).fpp.day).toBe(1) // 7 - 6
  })

  it('leaves the ladder alone when the proposal is declined', () => {
    const s = ladderState()
    expect(completeDay(s, [entry([true, true, true, true, true])], []).fpp.day).toBe(7)
    expect(completeDay(s, [entry([false, false, false, false, false])], []).fpp.day).toBe(7)
  })

  it('records what was actually done', () => {
    const s = ladderState()
    const next = completeDay(s, [entry([true, true, true, true, true])], ['fpp:advance'])
    expect(next.fppLadderLog.at(-1)).toMatchObject({ table: '5RM', day: 7, reps: [6, 5, 4, 3, 2] })
  })

  it('ignores the ladder entirely in singles mode', () => {
    const s = defaultState('A') // singles by default
    const logged = [entry([false, false, false, false, false])]
    expect(proposeChanges(s, logged).some((p) => p.id.startsWith('fpp:'))).toBe(false)
  })
})

describe('pull-ups-only days', () => {
  // 5RM Day 7 (6·5·4·3·2), sitting on a lifting day partway through the week.
  const ladder = (extra: Partial<ProgramState> = {}) =>
    ({ ...startLadder(defaultState('A'), 6), dayIx: dayIxOf('SAT'), ...extra }) as ProgramState
  const pulls = (done: boolean[]) => ({
    kind: 'fpp' as const,
    id: 'pull-ups',
    sets: done.map((d, i) => ({ reps: 6 - i, done: d })),
  })
  const every = pulls([true, true, true, true, true])
  const some = pulls([true, true, false, false, false])
  /** The day's lifting with nothing ticked, the way Today holds it before you start. */
  const unticked = (s: ProgramState) =>
    asPrescribed(s).map((ex) => ({ ...ex, sets: ex.sets.map((set) => ({ ...set, done: false })) }))
  /** Everything a pull-ups-only day must leave exactly as it found it. */
  const rest = (s: ProgramState) => {
    const { block, month, week, dayIx, seq, barbell, accessories, holds, pending, mainPaused } = s
    return { block, month, week, dayIx, seq, barbell, accessories, holds, pending, mainPaused }
  }

  describe('when it is offered', () => {
    it('offers it when pull-ups are done and nothing else is ticked', () => {
      const day = unticked(ladder())
      expect(offersPullUpsOnly(day, 5)).toBe(true)
      // Numbers typed into a set without ticking it are not a set done.
      day[0].sets[0].weight = 225
      expect(offersPullUpsOnly(day, 5)).toBe(true)
    })

    it('offers it for part of a ladder too', () => {
      expect(offersPullUpsOnly(unticked(ladder()), 2)).toBe(true)
    })

    it('does not offer it with no pull-ups done', () => {
      expect(offersPullUpsOnly(unticked(ladder()), 0)).toBe(false)
    })

    it('does not offer it once one set of anything else is ticked', () => {
      const s = ladder()
      const day = unticked(s)
      expect(day.length).toBeGreaterThan(1)
      for (let i = 0; i < day.length; i++) {
        const one = unticked(s)
        one[i].sets[0].done = true
        expect(offersPullUpsOnly(one, 5), one[i].id).toBe(false)
      }
    })
  })

  describe('what it moves', () => {
    it('moves nothing but the pull-ups', () => {
      let s = ladder()
      s.accessories['curls'].weight = 30
      s = scheduleChange(s, {
        id: 'push:curls',
        label: 'Curls: top-set reps → 13',
        effect: { target: 'accessory', id: 'curls', topReps: 13 },
        schedule: 'next-week',
      })
      const next = completePullUpsOnly(s, [every])
      expect(rest(next)).toEqual(rest(s))
      expect(next.fpp.day).toBe(8)
    })

    it('reads no lifting, even when it is handed some', () => {
      const s = ladder()
      // A normal finish of this would bank a clean carry session, at least.
      expect(rest(completeDay(s, asPrescribed(s)))).not.toEqual(rest(s))
      const next = completePullUpsOnly(s, [...asPrescribed(s), every])
      expect(rest(next)).toEqual(rest(s))
      expect(next.history.at(-1)?.exercises).toEqual([every])
    })

    it('leaves the same lifting session next, for the next finish to move on as usual', () => {
      const s = ladder()
      const next = completePullUpsOnly(s, [every])
      expect(currentDayLabel(next)).toBe('SAT')
      expect(getPrescription(next).exercises).toEqual(getPrescription(s).exercises)
      const after = completeDay(next, asPrescribed(next))
      expect(currentDayLabel(after)).toBe('SUN')
      expect(after.seq).toBe((s.seq ?? 0) + 1)
    })

    it('releases nothing scheduled, and the next finish releases it as usual', () => {
      let s = ladder()
      s = scheduleChange(s, {
        id: 'push:lateral-raises',
        label: 'Lateral Raises: top-set reps → 13',
        effect: { target: 'accessory', id: 'lateral-raises', topReps: 13 },
        schedule: 'next-session',
      })
      const before = s.accessories['lateral-raises'].topReps
      const next = completePullUpsOnly(s, [every])
      expect(next.pending).toHaveLength(1)
      expect(next.accessories['lateral-raises'].topReps).toBe(before)
      const after = completeDay(next, [], [])
      expect(after.pending).toHaveLength(0)
      expect(after.accessories['lateral-raises'].topReps).toBe(13)
    })
  })

  describe('the ladder', () => {
    it('moves on when every rung is done', () => {
      const s = ladder()
      expect(proposePullUpsOnly(s, [every]).map((p) => p.id)).toEqual(['fpp:advance'])
      const next = completePullUpsOnly(s, [every], ['fpp:advance'])
      expect(next.fpp.day).toBe(8)
      expect(next.fppLadderLog.at(-1)).toMatchObject({ table: '5RM', day: 7, reps: [6, 5, 4, 3, 2] })
    })

    it('judges part of a ladder exactly as an ordinary finish does', () => {
      const s = ladder()
      const offered = proposePullUpsOnly(s, [some])
      expect(offered.map((p) => p.id)).toEqual(['fpp:backoff'])
      expect(offered).toEqual(proposeChanges(s, [some]).filter((p) => p.id.startsWith('fpp:')))
      expect(completePullUpsOnly(s, [some], ['fpp:backoff']).fpp.day).toBe(1) // 7 - 6
    })

    it('stays put when backing off is declined, and keeps the rungs that were done', () => {
      const next = completePullUpsOnly(ladder(), [some], [])
      expect(next.fpp.day).toBe(7)
      expect(next.history.at(-1)?.exercises[0].sets.map((set) => set.done)).toEqual([true, true, false, false, false])
    })

    it('takes only what it offered', () => {
      const s = ladder()
      expect(completePullUpsOnly(s, [some], ['fpp:advance']).fpp.day).toBe(7)
      expect(completePullUpsOnly(s, [some], { 'fpp:advance': 'now' }).fpp.day).toBe(7)
    })

    it('holds while the ladder is paused', () => {
      const s = ladder()
      s.fpp.paused = true
      expect(proposePullUpsOnly(s, [every])).toEqual([])
      expect(proposePullUpsOnly(s, [some])).toEqual([])
      expect(completePullUpsOnly(s, [every]).fpp.day).toBe(7)
      expect(completePullUpsOnly(s, [every], ['fpp:advance']).fpp.day).toBe(7)
    })

    it('still moves while only the main program is paused', () => {
      expect(completePullUpsOnly(ladder({ mainPaused: true }), [every]).fpp.day).toBe(8)
    })
  })

  it('logs the singles done, short of the goal or not', () => {
    const s = defaultState('A') // singles, goal 5
    s.draft = { dayKey: draftKey(s, 'TUE'), exercises: unticked(s), rungs: {}, singles: 2 }
    expect(proposePullUpsOnly(s, [])).toEqual([])
    const next = completePullUpsOnly(s, [], undefined, 1234)
    expect(next.fppLog).toEqual([{ ts: 1234 }, { ts: 1234 }])
    expect(next.draft?.singles).toBe(0)
  })

  it('is logged as a pull-ups day, against the session it stood in for', () => {
    const s = ladder({ month: 2, week: 3 })
    const session = completePullUpsOnly(s, [every], undefined, 1234).history.at(-1)!
    expect(session).toMatchObject({
      ts: 1234,
      block: 'A',
      month: 2,
      week: 3,
      dayLabel: 'SAT',
      title: PULL_UPS_ONLY,
      pullUpsOnly: true,
    })
    expect(sessionTitle(session)).toBe('Pull-ups only')
  })

  it('keeps the lifting part of the session in progress and clears the pull-ups from it', () => {
    const s = ladder()
    const exercises = unticked(s)
    exercises[0].sets[0].weight = 225
    s.draft = { dayKey: draftKey(s, 'SAT'), exercises, rungs: { 0: true, 1: true }, singles: 0 }
    const next = completePullUpsOnly(s, [some])
    expect(next.draft).toEqual({ dayKey: draftKey(s, 'SAT'), exercises, rungs: {}, singles: 0 })
    expect(completePullUpsOnly(ladder(), [some]).draft).toBeNull()
  })
})

describe('prescription content', () => {
  it('Block A OHP Focus matches the program', () => {
    const s = defaultState('A')
    s.barbell['OHP'] = { s1Base: 100, s2: 90 }
    const rx = getPrescription(s)
    const barbell = rx.exercises.filter((e) => e.kind === 'barbell')
    expect(barbell.map((e) => `${e.name}/${e.type}/${e.sets.length}x${e.sets[0].reps}`)).toEqual([
      'OHP/S1/1x2',
      'OHP/S2/3x4',
      'Barbell Row/S2/3x6',
      'Bench Press/MAINT/2x4',
      'Zercher Squat/S2/3x6',
    ])
    const s1 = barbell[0]
    expect(s1.sets[0].weight).toBe(100)
    expect(s1.wave).toContain('Week 1 → RPE 6 @ 100')
  })

  it('Row S1 is a triple', () => {
    let s = defaultState('A')
    s.barbell['Barbell Row'] = { s1Base: 155, s2: 135 }
    s = advanceTo(s, 'SAT')
    const rx = getPrescription(s)
    const rowS1 = rx.exercises.find((e) => e.kind === 'barbell' && e.type === 'S1')!
    expect(rowS1.name).toBe('Barbell Row')
    expect(rowS1.sets[0].reps).toBe(3)
  })
})
