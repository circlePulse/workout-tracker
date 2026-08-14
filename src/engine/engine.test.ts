import { describe, expect, it } from 'vitest'
import {
  accessorySetReps,
  completeDay,
  currentDayLabel,
  defaultState,
  earnedTopReps,
  getPrescription,
  holdSetSeconds,
  peekNext,
  proposeChanges,
  rolesFor,
  s1LiftsOf,
  s1TargetRpe,
  s1Weight,
} from './engine'
import { DAY_SEQUENCE, accessoryDef } from './program'
import type { LoggedExercise, ProgramState } from './types'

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

function completeWeeks(state: ProgramState, weeks: number): ProgramState {
  let s = state
  for (let i = 0; i < weeks * DAY_SEQUENCE.length; i++) {
    s = completeDay(s, asPrescribed(s))
  }
  return s
}

describe('S1 wave (§3.1)', () => {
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

  it('computes weight roles per exercise per block (onboarding fields)', () => {
    const a = Object.fromEntries(rolesFor('A').map((r) => [r.exercise, r.roles]))
    expect(a['OHP']).toEqual(['S1', 'S2'])
    expect(a['Bench Press']).toEqual(['MAINT'])
    expect(a['Squat']).toEqual(['MAINT'])
    expect(a['Zercher Squat']).toEqual(['S2'])
    const b = Object.fromEntries(rolesFor('B').map((r) => [r.exercise, r.roles]))
    expect(b['Bench Press']).toEqual(['S1', 'S2'])
    expect(b['Deadlift']).toEqual(['S2', 'MAINT']) // B Sunday has both a maint double and S2 work
    expect(b['OHP']).toEqual(['MAINT'])
  })

  it('bumps s1Base by 5 on month rollover', () => {
    let s = defaultState('A')
    s.barbell['OHP'].s1Base = 140
    s = completeWeeks(s, 4) // finish month 1
    expect(s.month).toBe(2)
    expect(s.week).toBe(1)
    expect(s.barbell['OHP'].s1Base).toBe(145)
  })
})

describe('sequence pointer', () => {
  it('advances TUE→THU→FRI→SAT→SUN then wraps to next week', () => {
    let s = defaultState('A')
    expect(currentDayLabel(s)).toBe('TUE')
    s = completeDay(s, asPrescribed(s))
    expect(currentDayLabel(s)).toBe('THU')
    s = completeDay(s, asPrescribed(s))
    s = completeDay(s, asPrescribed(s))
    s = completeDay(s, asPrescribed(s))
    expect(currentDayLabel(s)).toBe('SUN')
    expect(s.week).toBe(1)
    s = completeDay(s, asPrescribed(s))
    expect(currentDayLabel(s)).toBe('TUE')
    expect(s.week).toBe(2)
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

describe('double progression (§4.2)', () => {
  it('pushes reps on TUE and repeats the rest of the week', () => {
    let s = defaultState('A')
    s.accessories['lateral-raises'].weight = 15
    // TUE prescription shows pushed reps (13) with descending scheme
    const tue = getPrescription(s)
    const lat = tue.exercises.find((e) => e.id === 'lateral-raises')!
    expect(lat.sets.map((x) => x.reps)).toEqual([13, 12, 11, 10])
    expect(lat.flags).toContain('Push reps today')
    s = completeDay(s, asPrescribed(s)) // hit the push
    expect(s.accessories['lateral-raises'].topReps).toBe(13)
    // FRI repeats 13
    s = completeDay(s, asPrescribed(s)) // THU
    const fri = getPrescription(s)
    const latFri = fri.exercises.find((e) => e.id === 'lateral-raises')!
    expect(latFri.sets.map((x) => x.reps)).toEqual([13, 12, 11, 10])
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

  it('tricep extensions push on FRI, not TUE', () => {
    expect(accessoryDef('tricep-ext')!.pushDay).toBe('FRI')
    let s = defaultState('A')
    s.accessories['tricep-ext'].weight = 20
    s = completeDay(s, asPrescribed(s)) // TUE (no tricep)
    s = completeDay(s, asPrescribed(s)) // THU
    const fri = getPrescription(s)
    const tri = fri.exercises.find((e) => e.id === 'tricep-ext')!
    expect(tri.flags).toContain('Push reps today')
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

  it('rep schemes render correctly', () => {
    expect(accessorySetReps(12, 4, 'descending')).toEqual([12, 11, 10, 9])
    expect(accessorySetReps(10, 4, 'flat')).toEqual([10, 10, 10, 10])
  })
})

describe('timed holds (§4.3)', () => {
  it('descends 5s per set', () => {
    expect(holdSetSeconds(30, 4)).toEqual([30, 25, 20, 15])
  })

  it('adds 5s to every set after 2 clean sessions', () => {
    let s = defaultState('A')
    s.holds['plank'].topSeconds = 30
    // Plank appears THU and SUN
    s = completeDay(s, asPrescribed(s)) // TUE
    s = completeDay(s, asPrescribed(s)) // THU (clean 1)
    expect(s.holds['plank'].cleanStreak).toBe(1)
    s = completeDay(s, asPrescribed(s)) // FRI
    s = completeDay(s, asPrescribed(s)) // SAT
    s = completeDay(s, asPrescribed(s)) // SUN (clean 2 → +5s)
    expect(s.holds['plank'].topSeconds).toBe(35)
    expect(s.holds['plank'].cleanStreak).toBe(0)
  })

  it('a dropped set breaks the streak', () => {
    let s = defaultState('A')
    s.holds['plank'].cleanStreak = 1
    s = completeDay(s, asPrescribed(s)) // TUE
    const logged = asPrescribed(s).map((e) =>
      e.id === 'plank'
        ? { ...e, sets: e.sets.map((set, i) => (i === 3 ? { ...set, done: false } : set)) }
        : e,
    )
    s = completeDay(s, logged) // THU with a miss
    expect(s.holds['plank'].cleanStreak).toBe(0)
  })

  it('THU grip-fatigue miss on carries does not break the streak', () => {
    let s = defaultState('A')
    s.holds['carries'].cleanStreak = 1
    s = completeDay(s, asPrescribed(s)) // TUE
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
    s = completeDay(s, logged) // THU: tagged miss counts as clean → streak 2 → +5s
    expect(s.holds['carries'].topSeconds).toBe(35)
    expect(s.holds['carries'].cleanStreak).toBe(0)
  })

  it('grip-fatigue tag does NOT protect carries on SAT', () => {
    let s = defaultState('A')
    s.holds['carries'].cleanStreak = 1
    for (let i = 0; i < 3; i++) s = completeDay(s, asPrescribed(s)) // TUE,THU,FRI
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
    expect(s.accessories['lateral-raises'].topReps).toBe(19)
  })

  it('declined hold bump keeps the streak banked and re-proposes next clean session', () => {
    let s = defaultState('A')
    s.holds['plank'].cleanStreak = 1
    s = completeDay(s, asPrescribed(s), []) // TUE (no plank)
    const thuLog = asPrescribed(s)
    expect(proposeChanges(s, thuLog).some((p) => p.id === 'hold:plank')).toBe(true)
    s = completeDay(s, thuLog, []) // decline the +5s
    expect(s.holds['plank'].topSeconds).toBe(30)
    expect(s.holds['plank'].cleanStreak).toBe(2) // banked, not lost
    s = completeDay(s, asPrescribed(s), []) // FRI
    s = completeDay(s, asPrescribed(s), []) // SAT
    const sunLog = asPrescribed(s)
    expect(proposeChanges(s, sunLog).some((p) => p.id === 'hold:plank')).toBe(true) // re-proposed
    s = completeDay(s, sunLog, ['hold:plank'])
    expect(s.holds['plank'].topSeconds).toBe(35)
    expect(s.holds['plank'].cleanStreak).toBe(0)
  })

  it('proposes S1 monthly bumps on month rollover, applied per-lift by acceptance', () => {
    let s = defaultState('A')
    s.barbell['OHP'].s1Base = 140
    s.barbell['Deadlift'].s1Base = 300
    s = completeWeeks(s, 4 - 1) // through week 3
    for (let i = 0; i < DAY_SEQUENCE.length - 1; i++) s = completeDay(s, asPrescribed(s)) // to SUN of week 4
    const sunLog = asPrescribed(s)
    const props = proposeChanges(s, sunLog)
    expect(props.some((p) => p.id === 's1:OHP')).toBe(true)
    expect(props.some((p) => p.id === 's1:Deadlift')).toBe(true)
    s = completeDay(s, sunLog, ['s1:OHP']) // accept OHP, decline Deadlift
    expect(s.month).toBe(2)
    expect(s.barbell['OHP'].s1Base).toBe(145)
    expect(s.barbell['Deadlift'].s1Base).toBe(300)
  })

  it('peekNext reports the position completing today would reach', () => {
    const s = defaultState('A')
    const n = peekNext(s)
    expect(n.dayLabel).toBe('THU')
    expect(n.week).toBe(1)
    expect(n.blockSwitched).toBe(false)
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
    // Thursday also runs OHP 3×4 S2 — the same slot shape
    const thu = getPrescription(s).exercises.find((e) => e.id === 'OHP' && e.type === 'S2')!
    expect(thu.sets[0].weight).toBe(115)
    expect(thu.weightSource).toBe('history')
  })

  it('keeps same-exercise slots of different shapes apart', () => {
    let s = defaultState('A')
    for (let i = 0; i < 3; i++) s = completeDay(s, asPrescribed(s), []) // to SAT
    expect(currentDayLabel(s)).toBe('SAT')
    // Saturday runs RDL as a 1×3 and a 2×8 — log them at different weights
    const logged = asPrescribed(s).map((e) =>
      e.id === 'RDL'
        ? { ...e, sets: e.sets.map((set) => ({ ...set, weight: e.sets.length === 1 ? 245 : 185 })) }
        : e,
    )
    s = completeDay(s, logged, [])
    for (let i = 0; i < 4; i++) s = completeDay(s, asPrescribed(s), []) // back to SAT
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
    s.barbell['OHP'].s1Base = 140
    s = completeWeeks(s, 1) // now Week 2: suggestion would be 145
    const logged = logWith(s, 'OHP', 'S1', 150)
    const p = proposeChanges(s, logged).find((p) => p.id === 'w:S1:OHP')!
    expect(p.label).toContain('140 → 145')
    s = completeDay(s, logged, ['w:S1:OHP'])
    expect(s.barbell['OHP'].s1Base).toBe(145)
  })

  it('does not guess a stored weight when one role is logged at two weights', () => {
    let s = defaultState('A')
    for (let i = 0; i < 3; i++) s = completeDay(s, asPrescribed(s), [])
    const logged = asPrescribed(s).map((e) =>
      e.id === 'RDL' ? { ...e, sets: e.sets.map((set) => ({ ...set, weight: e.sets.length === 1 ? 245 : 185 })) } : e,
    )
    expect(proposeChanges(s, logged).some((p) => p.id === 'w:S2:RDL')).toBe(false)
  })

  it('credits extra reps beyond the pushed target', () => {
    expect(earnedTopReps(12, 15)).toBe(15)
    expect(earnedTopReps(12, 13)).toBe(13)
    expect(earnedTopReps(12, undefined)).toBe(13)
    let s = defaultState('A')
    s.accessories['lateral-raises'].weight = 15
    const logged = asPrescribed(s).map((e) =>
      e.id === 'lateral-raises' ? { ...e, sets: e.sets.map((set, i) => (i === 0 ? { ...set, reps: 15 } : set)) } : e,
    )
    s = completeDay(s, logged, ['push:lateral-raises'])
    expect(s.accessories['lateral-raises'].topReps).toBe(15)
  })
})

describe('prescription content (§6.1)', () => {
  it('Block A Tuesday matches the §2.1 table', () => {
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
    expect(s1.flags[0]).toContain('Week 1 → RPE 6 @ 100')
  })

  it('FRI has no barbell work', () => {
    let s = defaultState('A')
    s = completeDay(s, asPrescribed(s)) // TUE
    s = completeDay(s, asPrescribed(s)) // THU
    const rx = getPrescription(s)
    expect(rx.dayLabel).toBe('FRI')
    expect(rx.exercises.every((e) => e.kind !== 'barbell')).toBe(true)
  })

  it('Row S1 is a triple', () => {
    let s = defaultState('A')
    s.barbell['Barbell Row'] = { s1Base: 155, s2: 135 }
    s = completeDay(s, asPrescribed(s))
    s = completeDay(s, asPrescribed(s))
    s = completeDay(s, asPrescribed(s))
    const rx = getPrescription(s) // SAT
    const rowS1 = rx.exercises.find((e) => e.kind === 'barbell' && e.type === 'S1')!
    expect(rowS1.name).toBe('Barbell Row')
    expect(rowS1.sets[0].reps).toBe(3)
  })
})
