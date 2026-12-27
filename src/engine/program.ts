// The program itself. docs/program.md is the same rules in words, with the
// reasons; change them together.

import type { AccessoryDef, BarbellDay, BlockId, DayLabel, HoldDef, SetType, SupersetPair } from './types'

/**
 * The cycle, in order: the four lifting days. (Push-ups are deliberately out of
 * scope — tracked outside this app.)
 *
 * Rest is not in here. Tuesday and Thursday are days training cannot happen at
 * all, so rest belongs to the calendar rather than to the program. Rest
 * positions were tried, and with a fixed calendar they work against you: once
 * a missed day slides the cycle against the week, the app puts a rest day on a
 * day you could train, you take it, and you take Tuesday and Thursday as well.
 *
 * Nor are pull-ups-only days. They had a slot of their own (FRI) for a while,
 * but the days that only have room for pull-ups don't arrive on a schedule, so
 * a fixed slot was always in the wrong place. Instead, any session finished
 * with pull-ups done and nothing else becomes a pull-ups day, and the lifting
 * session it was standing in for stays next — see completePullUpsOnly.
 *
 * The program still never reads the calendar. Nothing moves until a day is
 * finished, so a missed day is a pause, not a gap to make up.
 */
export const DAY_SEQUENCE: DayLabel[] = ['TUE', 'THU', 'SAT', 'SUN']

/** What a pull-ups-only day is called, in History and at the finish. */
export const PULL_UPS_ONLY = 'Pull-ups only'

/**
 * What each day is called. Barbell days carry their own name in the block
 * table. The rest are positions no longer in the cycle — the pull-ups slot and
 * the two rest days — kept because sessions logged on them while they were are
 * still in the history and still need a name there.
 *
 * Deliberately not weekday names. Labelling the second session "Thursday" meant
 * that opening the app on a Saturday read as being two days behind — which is
 * what turned one missed session into a missed week.
 */
const UNTITLED_DAYS: Partial<Record<DayLabel, string>> = {
  FRI: 'Pull-ups',
  WED: 'Rest',
  MON: 'Rest',
}

export function dayTitle(block: BlockId, label: DayLabel): string {
  return barbellDayFor(block, label)?.shortTitle ?? UNTITLED_DAYS[label] ?? label
}

export const S1_WEEKLY_JUMP = 5 // what every lift climbed a week before jumps were sized; see stepFor
export const MONTHLY_RAISE_MAX = 5 // most a base or a working weight goes up at a month's end
export const HOLD_SET_DROP = 5 // seconds dropped per set
export const HOLD_PROGRESS_INCREMENT = 5 // seconds added to every set by a full clean streak
export const HOLD_CLEAN_SESSIONS_REQUIRED = 4 // two weeks of a twice-a-week hold; 2 moved too fast

// Block A — OHP / Rows / Deadlift focus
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
    // Named for having no top set: every lift is at working weight. OHP's sets
    // here are the same 3×4 it does on Deadlift Focus, so nothing about OHP is
    // special, and the day is no bigger than the others, so not "Volume" either.
    shortTitle: 'Working Sets',
    slots: [
      { exercise: 'OHP', sets: 3, reps: 4, type: 'S2' },
      { exercise: 'Barbell Row', sets: 3, reps: 6, type: 'S2' },
      { exercise: 'Zercher Squat', sets: 3, reps: 6, type: 'S2' },
      { exercise: 'Bench Press', sets: 2, reps: 2, type: 'MAINT' },
    ],
  },
]

// Block B — Bench / Squat focus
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
    // As in Block A. This one is the lightest day of the block, which "Volume"
    // said the opposite of.
    shortTitle: 'Working Sets',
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

// Weights are keyed by rep scheme rather than set count on purpose: Block A
// rows run 3×6 and 2×6, which is the same load done twice or three times, while
// RDLs run 1×3 and 2×8, which plainly is not. Reps distinguish the second case
// without splitting the first.
export function slotKeyFor(type: SetType, reps: number): string {
  return `${type}:${reps}`
}

// exercise -> role -> the distinct rep schemes the block runs it at
export function schemesFor(block: BlockId): { order: string[]; map: Map<string, Map<SetType, Set<number>>> } {
  const order: string[] = []
  const map = new Map<string, Map<SetType, Set<number>>>()
  for (const day of BLOCKS[block]) {
    for (const slot of day.slots) {
      if (!map.has(slot.exercise)) {
        map.set(slot.exercise, new Map())
        order.push(slot.exercise)
      }
      const byType = map.get(slot.exercise)!
      if (!byType.has(slot.type)) byType.set(slot.type, new Set())
      byType.get(slot.type)!.add(slot.reps)
    }
  }
  return { order, map }
}

/** True when a block runs this lift and role at more than one rep scheme, so one weight can't cover it. */
export function hasMultipleSchemes(block: BlockId, exercise: string, type: SetType): boolean {
  return (schemesFor(block).map.get(exercise)?.get(type)?.size ?? 0) > 1
}

// S1 lifts of a block (used for the monthly base bump)
export function s1LiftsOf(block: BlockId): string[] {
  const lifts = new Set<string>()
  for (const day of BLOCKS[block]) {
    for (const slot of day.slots) if (slot.type === 'S1') lifts.add(slot.exercise)
  }
  return [...lifts]
}

/**
 * The supersets each session starts out with, keyed `block:day`. These are the
 * pairs Block B is actually trained in. Block A has none until they're picked:
 * it hasn't been run yet, and a guess would just be something to undo.
 */
export const DEFAULT_SUPERSETS: Record<string, SupersetPair[]> = {
  'B:TUE': [{ a: 'Zercher Squat', b: 'Barbell Row' }],
  'B:THU': [
    { a: 'RDL', b: 'Bench Press' },
    { a: 'Squat', b: 'OHP' },
  ],
  'B:SAT': [{ a: 'Barbell Row', b: 'OHP' }],
  'B:SUN': [{ a: 'Bench Press', b: 'Deadlift' }],
}

/** Lifts that start on the floor rather than in a rack. */
export const FLOOR_LIFTS = ['Deadlift', 'RDL', 'Barbell Row']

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

// Rack settings
export const RACK_SETTINGS: Record<string, string> = {
  OHP: 'J-cup 21',
  'Bench Press': 'J-cup 13 · Safety 6',
  Squat: 'J-cup 23 · Safety 6',
}

// Weighted accessories — double progression
export const ACCESSORIES: AccessoryDef[] = [
  {
    id: 'lateral-raises',
    name: 'Lateral Raises',
    sets: 4,
    dumbbells: 2,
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
    dumbbells: 2,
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
    dumbbells: 2,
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
    dumbbells: 2,
    scheme: 'flat',
    resetTopReps: 10,
    threshold: 15,
    pushDay: 'TUE',
  },
  {
    id: 'tricep-ext',
    name: 'DB Overhead Tricep Extension',
    sets: 4,
    dumbbells: 1,
    scheme: 'flat',
    resetTopReps: 10,
    threshold: 20,
    // Was FRI, the Arms day. That day is pull-ups only now, so the push moved to
    // the next session tricep extensions run in — still not TUE, where every
    // other accessory pushes.
    pushDay: 'THU',
    feelerFirst: true,
    note: 'Seated, one DB, two hands. Elbow flare ends the set; upper arms vertical and still. First set light as a feeler; never grind at low reps.',
  },
  {
    id: 'wrist-ext',
    name: 'Wrist Extensions',
    sets: 4,
    dumbbells: 2,
    scheme: 'descending',
    resetTopReps: 8,
    threshold: 30,
    pushDay: 'TUE',
    note: 'Palms down.',
  },
  // No longer in the cycle (see ISOLATION_SCHEDULE); kept so sessions that
  // logged it still have a name in the history.
  {
    id: 'wrist-curls',
    name: 'Wrist Curls',
    sets: 4,
    dumbbells: 2,
    scheme: 'descending',
    resetTopReps: 8,
    threshold: 30,
    pushDay: 'TUE',
    note: 'Palms up.',
  },
]

// Timed holds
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

// Isolation/accessory schedule (ordered; order is meaningful)
//
// Friday was the Arms day — no barbell work, just these five accessories — so
// it is the one that went when lifting moved to four sessions. Its accessories
// moved rather than went: every movement still runs as often in a week as it
// did (lateral raises and tricep extensions three times, the rest twice), and
// nothing lands twice in one session.
//
// Where each went is about what the day already asks of you. Lateral raises and
// tricep extensions joined the Thursday press work. Curls joined the rowing on
// Saturday. Wrist work went to Sunday, the lightest day, and after the deadhangs
// rather than before — they are the most grip-limited hold, and pre-tiring the
// forearms would cost them more than it costs the wrist work to go last.
// Thursday, the day with the most grip work already, got none.
//
// Wrist curls then came out altogether, to shift arm work from the forearms to
// the upper arms. They train the muscles that close the hand, which every
// deadlift, row, pull-up, hang and carry already loads, and which are most of
// the forearm's size. Wrist extensions stayed at twice a week: nothing else
// trains that side, and it is what keeps the elbows happy under all the
// gripping. The freed time went to a third day of curls (Sunday, before the
// wrist extensions and still after the deadhangs) and a fourth of tricep
// extensions (Saturday, the shortest list).
export const ISOLATION_SCHEDULE: Record<DayLabel, string[]> = {
  TUE: ['lateral-raises', 'curls', 'flyes', 'calf-raises', 'wrist-ext', 'tricep-ext'],
  THU: ['lateral-raises', 'tricep-ext', 'deadhangs', 'plank', 'carries'],
  SAT: ['curls', 'flyes', 'calf-raises', 'tricep-ext', 'carries'],
  SUN: ['lateral-raises', 'tricep-ext', 'plank', 'deadhangs', 'curls', 'wrist-ext'],
  // Retired positions; kept only because the record is keyed by every label.
  FRI: [],
  WED: [],
  MON: [],
}

/** The accessories the cycle actually runs — what Settings and setup ask about. */
export const ACTIVE_ACCESSORIES: AccessoryDef[] = ACCESSORIES.filter((a) =>
  DAY_SEQUENCE.some((label) => ISOLATION_SCHEDULE[label].includes(a.id)),
)

export function accessoryDef(id: string): AccessoryDef | undefined {
  return ACCESSORIES.find((a) => a.id === id)
}

export function holdDef(id: string): HoldDef | undefined {
  return HOLDS.find((h) => h.id === id)
}
