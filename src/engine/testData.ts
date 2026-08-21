import { completeDay, defaultState, getPrescription, logFppSingle } from './engine'
import { holdDays, holdKey } from './program'
import type { LoggedExercise, ProgramState } from './types'

// Sample data for trying the app out. Rather than hand-writing session logs,
// this runs the real engine — prescribe a day, log it as prescribed, complete
// it — so the history is exactly what the program would have produced, and the
// progressions, thresholds and hold streaks are genuine rather than plausible.

const DAY_MS = 24 * 60 * 60 * 1000

// Real gaps between sessions in the fixed sequence, so timestamps land on
// believable weekdays: TUE→THU is two days, SUN→TUE is two, the rest one.
const DAYS_UNTIL_NEXT = [2, 1, 1, 1, 2]

function logAsPrescribed(state: ProgramState): LoggedExercise[] {
  return getPrescription(state).exercises.map((ex) => ({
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

export function generateTestState(weeks = 6, now = Date.now()): ProgramState {
  let state = defaultState('A')

  // Starting weights in the range the spec's seed notes describe (§7).
  state.barbell = {
    OHP: { s1Base: 140, s2: 115 },
    'Bench Press': { maint: 185, slots: { 'MAINT:2': 195 } },
    Squat: { maint: 225 },
    Deadlift: { s1Base: 300, s2: 250 },
    RDL: { s2: 185, slots: { 'S2:3': 225 } },
    'Barbell Row': { s1Base: 155, s2: 135 },
    'Zercher Squat': { s2: 95 },
  }
  for (const [id, weight] of Object.entries({
    'lateral-raises': 15,
    curls: 25,
    flyes: 20,
    'calf-raises': 45,
    'tricep-ext': 20,
    'wrist-ext': 10,
    'wrist-curls': 10,
  })) {
    state.accessories[id].weight = weight
  }
  // Per day, and deliberately uneven: Thursday's carries come after heavy
  // deadlifts and four sets of deadhangs, so they sit lower than Saturday's.
  for (const [id, secs] of [
    ['deadhangs', 40],
    ['plank', 60],
    ['carries', 45],
  ] as const) {
    for (const day of holdDays(id)) state.holds[holdKey(id, day)].topSeconds = secs
  }
  state.holds[holdKey('carries', 'THU')].topSeconds = 35
  state.holds[holdKey('deadhangs', 'THU')].topSeconds = 30

  let ts = now - weeks * 7 * DAY_MS
  for (let session = 0; session < weeks * 5; session++) {
    const dayIx = state.dayIx
    // Accepting every proposal keeps the sample moving, which is the point of it.
    state = completeDay(state, logAsPrescribed(state), undefined, ts)
    for (let i = 0; i < 4; i++) state = logFppSingle(state, ts + i * 2 * 60 * 60 * 1000)
    ts += DAYS_UNTIL_NEXT[dayIx] * DAY_MS
  }

  return state
}
