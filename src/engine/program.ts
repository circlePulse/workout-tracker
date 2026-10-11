import type { AccessoryDef, BarbellDay, BlockId, DayLabel, HoldDef } from './types'

// Program day sequence within a week. MON/WED are untracked rest days; the
// program never reads the calendar. (Push-ups are deliberately out of scope —
// tracked outside this app.)
/**
 * The cycle, in order. Seven positions: five training days and the two rest
 * days that were previously only implied by the gaps between them.
 *
 * Making rest a position you finish rather than a gap you fall into is the
 * point — a rest day you have to tick is one you notice taking. It also makes
 * a program "week" seven completions instead of five, so the S1 wave advances
 * at the rate a real week does rather than whenever five sessions happen to
 * add up.
 */
export const DAY_SEQUENCE: DayLabel[] = ['TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN', 'MON']

/** Positions that prescribe nothing. */
export const REST_DAYS: readonly DayLabel[] = ['WED', 'MON']

export function isRestDay(label: DayLabel): boolean {
  return REST_DAYS.includes(label)
}

/**
 * What each position is called. Barbell days carry their own title in the
 * block table; these cover the two rest days and the one training day with no
 * barbell work in it.
 *
 * Deliberately not weekday names. The sequence is a cycle you advance by
 * finishing a day, never by the calendar, and labelling position three
 * "Thursday" meant that opening the app on a Saturday read as being two days
 * behind — which is what turned one missed session into a missed week.
 */
const UNTITLED_DAYS: Partial<Record<DayLabel, string>> = {
  FRI: 'Arms',
  WED: 'Rest',
  MON: 'Rest',
}

const REST_NOTES: Partial<Record<DayLabel, string>> = {
  WED:
    'Nothing today. This sits between the two heaviest pressing days on purpose — ' +
    'taking it is what makes the next one worth doing.',
  MON:
    'Nothing today. Four training days run back to back before this one, so it is ' +
    'carrying the whole cycle. Finish it to roll into the next week.',
}

export function dayTitle(block: BlockId, label: DayLabel): string {
  return barbellDayFor(block, label)?.shortTitle ?? UNTITLED_DAYS[label] ?? label
}

export function restNoteFor(label: DayLabel): string | undefined {
  return REST_NOTES[label]
}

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
    shortTitle: 'OHP Focus',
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
    shortTitle: 'Deadlift Focus',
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
    shortTitle: 'Row Focus',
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
    shortTitle: 'OHP Volume',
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
    shortTitle: 'Bench Focus',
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
    shortTitle: 'Squat & Bench',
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
    shortTitle: 'Squat Focus',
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
    shortTitle: 'Bench Volume',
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
    scheme: 'flat',
    resetTopReps: 12,
    // A long runway on purpose: the smallest dumbbell step is 5lb, which on a
    // 15lb raise is a third more load. Banking reps to 25 first is what earns
    // a jump that size on a small muscle.
    threshold: 25,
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
    threshold: 30,
    pushDay: 'TUE',
    note: 'Set ends when shoulder blades roll off the bench or the bottom stretch loses control. Threshold credit requires 30 clean reps.',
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
  {
    id: 'carries',
    name: 'Farmer Carries',
    sets: 4,
    alternatesTurn: true,
    note: 'Real rest between sets (2–3 min).',
  },
]

// §4.1 Isolation/accessory schedule (ordered; order is meaningful)
export const ISOLATION_SCHEDULE: Record<DayLabel, string[]> = {
  TUE: ['lateral-raises', 'curls', 'flyes', 'calf-raises', 'wrist-ext', 'wrist-curls', 'tricep-ext'],
  THU: ['deadhangs', 'plank', 'carries'],
  FRI: ['lateral-raises', 'curls', 'tricep-ext', 'wrist-ext', 'wrist-curls'],
  SAT: ['flyes', 'calf-raises', 'carries'],
  SUN: ['lateral-raises', 'tricep-ext', 'plank', 'deadhangs'],
  WED: [],
  MON: [],
}

export function accessoryDef(id: string): AccessoryDef | undefined {
  return ACCESSORIES.find((a) => a.id === id)
}

export function holdDef(id: string): HoldDef | undefined {
  return HOLDS.find((h) => h.id === id)
}
