import { describe, expect, it } from 'vitest'
import {
  accessorySetReps,
  completeDay,
  currentDayLabel,
  defaultState,
  earnedTopReps,
  getPrescription,
  holdSetSeconds,
  normalizeState,
  peekNext,
  proposeChanges,
  hasMultipleSchemes,
  readWeight,
  weightFieldsFor,
  s1LiftsOf,
  s1TargetRpe,
  s1Weight,
} from './engine'
import { DAY_SEQUENCE, HOLDS, accessoryDef, holdDays, holdKey } from './program'
import { startLadder } from './fpp'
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

describe('migrating a program saved before holds were per-day', () => {
  it('seeds every day of a hold from the one target it used to have', () => {
    // The old shape: one entry per hold, keyed by id alone.
    const old = { ...defaultState('A'), holds: { carries: { topSeconds: 45, cleanStreak: 1 } } }
    const s = normalizeState(old as never)
    expect(s.holds['carries:THU']).toEqual({ topSeconds: 45, cleanStreak: 1 })
    expect(s.holds['carries:SAT']).toEqual({ topSeconds: 45, cleanStreak: 1 })
  })

  it('gives the days separate objects, so editing one leaves the other alone', () => {
    const old = { ...defaultState('A'), holds: { plank: { topSeconds: 60, cleanStreak: 0 } } }
    const s = normalizeState(old as never)
    s.holds['plank:THU'].topSeconds = 20
    expect(s.holds['plank:SUN'].topSeconds).toBe(60)
  })

  it('fills in a hold the saved program never had at all', () => {
    const s = normalizeState({ ...defaultState('A'), holds: {} } as never)
    for (const h of HOLDS) {
      for (const day of holdDays(h.id)) {
        expect(s.holds[holdKey(h.id, day)], `${h.id} ${day}`).toBeDefined()
      }
    }
  })

  it('leaves an already-migrated program untouched', () => {
    const s = defaultState('A')
    s.holds['carries:THU'].topSeconds = 20
    expect(normalizeState(s).holds['carries:THU'].topSeconds).toBe(20)
  })
})

describe('timed holds (§4.3)', () => {
  it('descends 5s per set', () => {
    expect(holdSetSeconds(30, 4)).toEqual([30, 25, 20, 15])
  })

  it('adds 5s after 2 clean sessions on the same day', () => {
    let s = defaultState('A')
    s.holds['plank:SUN'].topSeconds = 30
    // Plank runs THU and SUN; only SUN is logged clean here.
    for (let week = 0; week < 2; week++) {
      for (const _ of DAY_SEQUENCE) s = completeDay(s, asPrescribed(s))
    }
    expect(s.holds['plank:SUN'].topSeconds).toBe(35)
    expect(s.holds['plank:SUN'].cleanStreak).toBe(0)
  })

  it("keeps each day's streak to itself", () => {
    let s = defaultState('A')
    s = completeDay(s, asPrescribed(s)) // TUE
    s = completeDay(s, asPrescribed(s)) // THU — plank clean
    expect(s.holds['plank:THU'].cleanStreak).toBe(1)
    expect(s.holds['plank:SUN'].cleanStreak).toBe(0) // untouched
  })

  it("a dropped set breaks that day's streak", () => {
    let s = defaultState('A')
    s.holds['plank:THU'].cleanStreak = 1
    s = completeDay(s, asPrescribed(s)) // TUE
    const logged = asPrescribed(s).map((e) =>
      e.id === 'plank'
        ? { ...e, sets: e.sets.map((set, i) => (i === 3 ? { ...set, done: false } : set)) }
        : e,
    )
    s = completeDay(s, logged) // THU with a miss
    expect(s.holds['plank:THU'].cleanStreak).toBe(0)
  })

  it('a set held short of its target breaks the streak, even ticked off', () => {
    // Ticking means "I did this" and a blank box is filled with what was
    // prescribed, so the number in the box is the claim. Reading only the tick
    // let an 8-second plank bank a clean session toward +5s.
    let s = defaultState('A')
    s.holds['plank:THU'].topSeconds = 30
    s = completeDay(s, asPrescribed(s)) // TUE
    const logged = asPrescribed(s).map((e) =>
      e.id === 'plank' ? { ...e, sets: e.sets.map((set) => ({ ...set, seconds: 8 })) } : e,
    )
    s = completeDay(s, logged) // THU, plank held 8s against 30·25·20·15
    expect(s.holds['plank:THU'].cleanStreak).toBe(0)
  })

  it('counts a set held past its target', () => {
    let s = defaultState('A')
    s = completeDay(s, asPrescribed(s)) // TUE
    const logged = asPrescribed(s).map((e) =>
      e.id === 'plank'
        ? { ...e, sets: e.sets.map((set) => ({ ...set, seconds: (set.seconds ?? 0) + 4 })) }
        : e,
    )
    s = completeDay(s, logged)
    expect(s.holds['plank:THU'].cleanStreak).toBe(1)
  })

  it('breaks the streak when only the last, shortest set comes up short', () => {
    let s = defaultState('A')
    s = completeDay(s, asPrescribed(s)) // TUE
    const logged = asPrescribed(s).map((e) =>
      e.id === 'plank'
        ? { ...e, sets: e.sets.map((set, i) => (i === 3 ? { ...set, seconds: 11 } : set)) }
        : e,
    )
    s = completeDay(s, logged) // 30·25·20·11 against 30·25·20·15
    expect(s.holds['plank:THU'].cleanStreak).toBe(0)
  })

  it('lets a hard day sit lower than an easy one without dragging it down', () => {
    // Thursday carries come after heavy deadlifts and four sets of deadhangs;
    // Saturday's follow flyes and calf raises. This is the whole point of
    // per-day targets — Thursday used to need forgiving by hand or it would
    // have frozen the shared carry target forever.
    let s = defaultState('A')
    s.holds['carries:THU'].topSeconds = 20
    s.holds['carries:SAT'].topSeconds = 45
    const thu = getPrescription({ ...s, dayIx: 1 }).exercises.find((e) => e.id === 'carries')!
    const sat = getPrescription({ ...s, dayIx: 3 }).exercises.find((e) => e.id === 'carries')!
    expect(thu.sets.map((x) => x.seconds)).toEqual([20, 15, 10, 5])
    expect(sat.sets.map((x) => x.seconds)).toEqual([45, 40, 35, 30])

    // Falling short on Thursday leaves Saturday's streak alone.
    s.holds['carries:SAT'].cleanStreak = 1
    let t = completeDay(s, asPrescribed(s)) // TUE
    const short = asPrescribed(t).map((e) =>
      e.id === 'carries' ? { ...e, sets: e.sets.map((set) => ({ ...set, seconds: 2 })) } : e,
    )
    t = completeDay(t, short) // THU, carries nowhere near
    expect(t.holds['carries:THU'].cleanStreak).toBe(0)
    expect(t.holds['carries:SAT'].cleanStreak).toBe(1)
  })

  it('a short set is a short set, with no way to excuse it', () => {
    // The grip-fatigue tag is gone; an old session carrying one is ignored.
    let s = defaultState('A')
    s = completeDay(s, asPrescribed(s)) // TUE
    const logged = asPrescribed(s).map((e) =>
      e.id === 'carries'
        ? { ...e, sets: e.sets.map((set) => ({ ...set, seconds: 5, gripFatigue: true })) }
        : e,
    )
    s = completeDay(s, logged) // THU
    expect(s.holds['carries:THU'].cleanStreak).toBe(0)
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

  it('declined hold bump keeps the streak banked and re-proposes next time that day comes round', () => {
    let s = defaultState('A')
    s.holds['plank:THU'].cleanStreak = 1
    s = completeDay(s, asPrescribed(s), []) // TUE (no plank)
    const thuLog = asPrescribed(s)
    expect(proposeChanges(s, thuLog).some((p) => p.id === 'hold:plank:THU')).toBe(true)
    s = completeDay(s, thuLog, []) // decline the +5s
    expect(s.holds['plank:THU'].topSeconds).toBe(30)
    expect(s.holds['plank:THU'].cleanStreak).toBe(2) // banked, not lost

    // Targets are per day now, so the next chance is next Thursday.
    for (const _ of ['FRI', 'SAT', 'SUN', 'TUE']) s = completeDay(s, asPrescribed(s), [])
    const nextThu = asPrescribed(s)
    expect(proposeChanges(s, nextThu).some((p) => p.id === 'hold:plank:THU')).toBe(true)
    s = completeDay(s, nextThu, ['hold:plank:THU'])
    expect(s.holds['plank:THU'].topSeconds).toBe(35)
    expect(s.holds['plank:THU'].cleanStreak).toBe(0)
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

    let sat = s
    for (let i = 0; i < 3; i++) sat = completeDay(sat, [], [])
    expect(currentDayLabel(sat)).toBe('SAT')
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
    for (let i = 0; i < 2; i++) s = completeDay(s, [], [])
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
