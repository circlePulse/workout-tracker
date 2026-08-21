import type { AccessoryDef, BarbellDay, BlockId, DayLabel, HoldDef } from './types'

// Program day sequence within a week. MON/WED are untracked rest days; the
// program never reads the calendar. (Push-ups are deliberately out of scope —
// tracked outside this app.)
export const DAY_SEQUENCE: DayLabel[] = ['TUE', 'THU', 'FRI', 'SAT', 'SUN']

export const S1_WEEKLY_JUMP = 5 // lbs per week within a month
export const S1_MONTHLY_JUMP = 5 // Week 1 of next month = prev Week 1 + 5
export const HOLD_SET_DROP = 5 // seconds dropped per set
export const HOLD_PROGRESS_INCREMENT = 5 // +5s to every set after 2 clean sessions
export const HOLD_CLEAN_SESSIONS_REQUIRED = 2

// §2.1 Block A — OHP / Rows / Deadlift focus
const BLOCK_A: BarbellDay[] = [
  {
    label: 'TUE',
    title: 'OHP Focus + Row Working',
    slots: [
      { exercise: 'OHP', sets: 1, reps: 2, type: 'S1' },
      { exercise: 'OHP', sets: 3, reps: 4, type: 'S2' },
      { exercise: 'Barbell Row', sets: 3, reps: 6, type: 'S2' },
      { exercise: 'Bench Press', sets: 2, reps: 4, type: 'MAINT' },
      { exercise: 'Zercher Squat', sets: 3, reps: 6, type: 'S2' },
    ],
  },
  {
    label: 'THU',
    title: 'Deadlift Focus + OHP Working',
    slots: [
      { exercise: 'Deadlift', sets: 1, reps: 2, type: 'S1' },
      { exercise: 'Deadlift', sets: 3, reps: 4, type: 'S2' },
      { exercise: 'OHP', sets: 3, reps: 4, type: 'S2' },
      { exercise: 'Barbell Row', sets: 2, reps: 6, type: 'S2' },
      { exercise: 'Squat', sets: 2, reps: 4, type: 'MAINT' },
    ],
  },
  {
    label: 'SAT',
    title: 'Row Focus + Deadlift',
    slots: [
      { exercise: 'Barbell Row', sets: 1, reps: 3, type: 'S1' },
      { exercise: 'Barbell Row', sets: 3, reps: 6, type: 'S2' },
      { exercise: 'RDL', sets: 1, reps: 3, type: 'S2' },
      { exercise: 'RDL', sets: 2, reps: 8, type: 'S2' },
      { exercise: 'Bench Press', sets: 2, reps: 2, type: 'MAINT' },
    ],
  },
  {
    label: 'SUN',
    title: 'OHP Working + Rows',
    slots: [
      { exercise: 'OHP', sets: 3, reps: 4, type: 'S2' },
      { exercise: 'Barbell Row', sets: 3, reps: 6, type: 'S2' },
      { exercise: 'Zercher Squat', sets: 3, reps: 6, type: 'S2' },
      { exercise: 'Bench Press', sets: 2, reps: 2, type: 'MAINT' },
    ],
  },
]

// §2.2 Block B — Bench / Squat focus
const BLOCK_B: BarbellDay[] = [
  {
    label: 'TUE',
    title: 'Bench Focus + Zercher Working',
    slots: [
      { exercise: 'Bench Press', sets: 1, reps: 2, type: 'S1' },
      { exercise: 'Bench Press', sets: 3, reps: 4, type: 'S2' },
      { exercise: 'Zercher Squat', sets: 3, reps: 6, type: 'S2' },
      { exercise: 'Barbell Row', sets: 1, reps: 3, type: 'MAINT' },
      { exercise: 'Barbell Row', sets: 2, reps: 6, type: 'MAINT' },
    ],
  },
  {
    label: 'THU',
    title: 'Squat/Bench Working + OHP',
    slots: [
      { exercise: 'RDL', sets: 1, reps: 3, type: 'MAINT' },
      { exercise: 'RDL', sets: 2, reps: 8, type: 'MAINT' },
      { exercise: 'Squat', sets: 2, reps: 4, type: 'S2' },
      { exercise: 'Bench Press', sets: 4, reps: 4, type: 'S2' },
      { exercise: 'OHP', sets: 3, reps: 4, type: 'MAINT' },
    ],
  },
  {
    label: 'SAT',
    title: 'Squat Focus + OHP + Rows',
    slots: [
      { exercise: 'Squat', sets: 1, reps: 2, type: 'S1' },
      { exercise: 'Squat', sets: 2, reps: 4, type: 'S2' },
      { exercise: 'Barbell Row', sets: 3, reps: 6, type: 'MAINT' },
      { exercise: 'OHP', sets: 1, reps: 2, type: 'MAINT' },
      { exercise: 'OHP', sets: 2, reps: 3, type: 'MAINT' },
    ],
  },
  {
    label: 'SUN',
    title: 'Bench Working + Deadlift',
    slots: [
      { exercise: 'Bench Press', sets: 3, reps: 4, type: 'S2' },
      { exercise: 'Deadlift', sets: 1, reps: 2, type: 'MAINT' },
      { exercise: 'Deadlift', sets: 2, reps: 4, type: 'S2' },
    ],
  },
]

export const BLOCKS: Record<BlockId, BarbellDay[]> = { A: BLOCK_A, B: BLOCK_B }

export function barbellDayFor(block: BlockId, label: DayLabel): BarbellDay | undefined {
  return BLOCKS[block].find((d) => d.label === label)
}

// All barbell exercises (for settings/setup screens)
export const BARBELL_EXERCISES = [
  'OHP',
  'Bench Press',
  'Squat',
  'Deadlift',
  'RDL',
  'Barbell Row',
  'Zercher Squat',
]

// §2.3 Rack settings
export const RACK_SETTINGS: Record<string, string> = {
  OHP: 'J-cup 21',
  'Bench Press': 'J-cup 13 · Safety 6',
  Squat: 'J-cup 23 · Safety 6',
}

// §4.2 Weighted accessories — double progression
export const ACCESSORIES: AccessoryDef[] = [
  {
    id: 'lateral-raises',
    name: 'Lateral Raises',
    sets: 4,
    scheme: 'descending',
    resetTopReps: 12,
    threshold: 20,
    pushDay: 'TUE',
  },
  {
    id: 'curls',
    name: 'Regular Curls',
    sets: 4,
    scheme: 'descending',
    resetTopReps: 8,
    threshold: 15,
    pushDay: 'TUE',
    note: '3 positions per set',
  },
  {
    id: 'flyes',
    name: 'Dumbbell Flyes',
    sets: 4,
    scheme: 'flat',
    resetTopReps: 10,
    threshold: 20,
    pushDay: 'TUE',
    note: 'Set ends when shoulder blades roll off the bench or the bottom stretch loses control. Threshold credit requires 20 clean reps.',
  },
  {
    id: 'calf-raises',
    name: 'Standing Calf Raises',
    sets: 4,
    scheme: 'flat',
    resetTopReps: 10,
    threshold: 15,
    pushDay: 'TUE',
  },
  {
    id: 'tricep-ext',
    name: 'DB Overhead Tricep Extension',
    sets: 4,
    scheme: 'flat',
    resetTopReps: 10,
    threshold: 20,
    pushDay: 'FRI',
    note: 'Seated, one DB, two hands. Elbow flare ends the set; upper arms vertical and still. First set light as a feeler; never grind at low reps.',
  },
  {
    id: 'wrist-ext',
    name: 'Wrist Extensions',
    sets: 4,
    scheme: 'descending',
    resetTopReps: 8,
    threshold: 30,
    pushDay: 'TUE',
    note: 'Palms down. Do before wrist curls.',
  },
  {
    id: 'wrist-curls',
    name: 'Wrist Curls',
    sets: 4,
    scheme: 'descending',
    resetTopReps: 8,
    threshold: 30,
    pushDay: 'TUE',
    note: 'Palms up.',
  },
]

// §4.3 Timed holds
export const HOLDS: HoldDef[] = [
  { id: 'deadhangs', name: 'Deadhangs', sets: 4, note: 'Most grip-limited hold — rest fully between sets.' },
  { id: 'plank', name: 'Plank', sets: 4 },
  { id: 'carries', name: 'Farmer Carries', sets: 4, note: 'Real rest between sets (2–3 min).' },
]

// §4.1 Isolation/accessory schedule (ordered; order is meaningful)
export const ISOLATION_SCHEDULE: Record<DayLabel, string[]> = {
  TUE: ['lateral-raises', 'curls', 'flyes', 'calf-raises', 'wrist-ext', 'wrist-curls'],
  THU: ['deadhangs', 'plank', 'carries'],
  FRI: ['lateral-raises', 'curls', 'tricep-ext', 'wrist-ext', 'wrist-curls'],
  SAT: ['flyes', 'calf-raises', 'carries'],
  SUN: ['lateral-raises', 'tricep-ext', 'plank', 'deadhangs'],
}

export function accessoryDef(id: string): AccessoryDef | undefined {
  return ACCESSORIES.find((a) => a.id === id)
}

/**
 * Hold state is kept per day, not per hold.
 *
 * Every hold runs on two days, and they don't arrive equally fresh: Thursday's
 * carries come after heavy deadlifts, rows and four sets of deadhangs, while
 * Saturday's follow flyes and calf raises. One shared target means the harder
 * day either drags the easier one down or has to be forgiven by hand.
 */
export function holdKey(id: string, day: DayLabel): string {
  return `${id}:${day}`
}

/** The days a hold runs, in sequence order. */
export function holdDays(id: string): DayLabel[] {
  return DAY_SEQUENCE.filter((d) => ISOLATION_SCHEDULE[d].includes(id))
}

export function holdDef(id: string): HoldDef | undefined {
  return HOLDS.find((h) => h.id === id)
}
