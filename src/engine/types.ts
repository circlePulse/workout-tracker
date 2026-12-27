export type BlockId = 'A' | 'B'
/**
 * A position in the cycle. The identifiers are the weekday abbreviations the
 * program was first written with and they stay that way on purpose: every
 * logged session and every in-progress draft is keyed by them. What the app
 * *shows* is a description of the session, not a weekday — see `dayTitle`.
 *
 * WED and MON were rest positions for a while and are no longer in the cycle.
 * They stay in the type because sessions logged on them are in the history.
 */
export type DayLabel = 'TUE' | 'WED' | 'THU' | 'FRI' | 'SAT' | 'SUN' | 'MON'
export type SetType = 'S1' | 'S2' | 'MAINT'
/** Accent colour, chosen in Settings. Rides with the program so it syncs. */
export type AccentId = 'signal' | 'safety' | 'amber'

// ---------- static program definition ----------

export interface BarbellSlot {
  exercise: string
  sets: number
  reps: number
  type: SetType
}

export interface BarbellDay {
  label: DayLabel
  /** The full heading: everything the day trains. Not displayed. */
  title: string
  /**
   * What the app calls the day. Short on purpose: the cards underneath already
   * list every exercise in the session, so the heading only has to give the day
   * an identity, and the full heading wrapped to two lines on a phone.
   */
  shortTitle: string
  slots: BarbellSlot[]
}

export type RepScheme = 'descending' | 'flat' // descending = 1-rep drop per set

export interface AccessoryDef {
  id: string
  name: string
  sets: number
  scheme: RepScheme
  resetTopReps: number // top-set reps at a fresh weight
  threshold: number // top-set reps that trigger a weight increase
  pushDay: DayLabel // TUE for all except tricep ext (THU)
  /** How many dumbbells it takes, for saying which to pick up. */
  dumbbells: 1 | 2
  /** The first set is a light feeler, so progress is judged on the sets after it. */
  feelerFirst?: boolean
  note?: string
}

export interface HoldDef {
  id: string
  name: string
  sets: number // 4, descending 5 sec per set
  /**
   * Walked in a loop, turning the other way each set, so the same shoulder
   * isn't on the inside of every turn. Which way any given set goes is the
   * app's to work out — see `turnFor`.
   */
  alternatesTurn?: boolean
  note?: string
}

// ---------- mutable state ----------

export interface BarbellWeights {
  s1Base?: number // Week-1 weight of the current month's wave
  /** What the wave adds each week. Absent means the one that suits the base; see s1StepOf. */
  s1Step?: number
  s2?: number
  maint?: number
  /**
   * Per-rep-scheme weights, keyed `${type}:${reps}`, for lifts the program runs
   * at more than one scheme in the same role — a heavy RDL triple and its
   * back-off eights are not the same load. Falls back to the role weight above
   * when absent, so a lift with a single scheme needs nothing here.
   */
  slots?: Record<string, number>
}

export interface AccessoryState {
  weight: number
  topReps: number // current top-set rep target
  increment: number // lbs added when threshold is hit
  /**
   * Stop offering the weight jump — the dumbbells don't go any heavier yet.
   * Reps keep climbing past the threshold while this is set, so the lift still
   * progresses on the one axis the equipment allows. Clear it when the heavier
   * pair arrives and the jump is offered at whatever rep count you reached.
   */
  holdWeight?: boolean
  /**
   * The next push day repeats instead, because the last one was a raise. A flag
   * rather than odd and even weeks, so a missed push is tried again a week later
   * and not two, and rather than a session count, which moving the position in
   * Settings would throw off.
   */
  repeatNext?: boolean
}

export interface HoldState {
  topSeconds: number // first set; sets 2-4 are -5s each
  cleanStreak: number // consecutive clean sessions, spent on +5s
}

export type FppTable = '3RM' | '5RM'

export interface FppState {
  mode: 'singles' | 'ladder' // greased singles or the Fighter Pull-up ladder
  /**
   * Holds the ladder on the day it is on: finishing a session neither moves it
   * on nor backs it off. A ladder rest day still passes, or a paused ladder
   * that stopped on one would never prescribe a pull-up again. Greased singles
   * have no progression of their own, so this changes nothing for them.
   */
  paused?: boolean
  goal: number // singles/day target, used in 'singles' mode
  max?: number // tested max reps in a row, used to program the ladder
  table?: FppTable
  day: number // 1-indexed position in the table
  startDay: number // where the current run began (drives the 5-cycle retest)
}

export interface FppLadderEntry {
  ts: number
  table: FppTable
  day: number
  reps: number[] // empty on a rest day
}

/**
 * The session in progress. Part of the synced state so a workout started on one
 * device is visible on another — ticking sets mid-workout used to live only in
 * the browser it was typed into.
 */
export interface SessionDraft {
  /** Block/month/week/day this belongs to; a draft from a past day is discarded. */
  dayKey: string
  exercises: LoggedExercise[]
  /** Pull-up ladder rungs ticked so far. */
  rungs: Record<number, boolean>
  /** Greased singles done in this session. */
  singles?: number
}

// ---------- scheduled changes ----------

/**
 * When an accepted suggestion takes effect. The program has no calendar, so
 * every option is expressed in program positions: a "week" is one pass through
 * DAY_SEQUENCE, a "month" is four of those.
 */
export type ChangeSchedule =
  | 'now'
  /** The next session, so today's workout is left exactly as it is. */
  | 'next-session'
  | 'next-week'
  | 'next-month'
  | 'same-day-next-week'
  | 'same-day-next-month'

/**
 * The write a scheduled change performs when it comes due. Values are absolute
 * and resolved at the moment you accept, so what the suggestion said is what
 * eventually lands — a later session can't quietly move the target.
 */
export type ChangeEffect =
  | { target: 'accessory'; id: string; weight?: number; topReps?: number }
  | { target: 'barbell'; id: string; field: 'S1' | 'S2' | 'MAINT' | 'step'; value: number }
  | { target: 'barbell'; id: string; field: 'slot'; slotKey: string; value: number }
  | { target: 'hold'; id: string; topSeconds: number }

/**
 * Which suggestions were accepted, and when each takes effect. A plain array of
 * ids means "all of them, now" — the shape this took before changes could be
 * scheduled, and what the engine tests still pass.
 */
export type Acceptance = string[] | Record<string, ChangeSchedule>

export interface PendingChange {
  /** The proposal's id; accepting the same suggestion again replaces this one. */
  id: string
  /** The suggestion exactly as it read when accepted. */
  label: string
  schedule: ChangeSchedule
  /** Program position it becomes active at. */
  due: { block: BlockId; month: number; week: number; dayIx: number }
  /** Completed-session count it becomes active at; survives a manual jump. */
  dueSeq: number
  /**
   * True when the number came from you rather than from the progression scheme:
   * a pencil edit, or the app offering to remember a weight you actually
   * lifted. False for a rep push, a threshold bump, a hold's +5s, the monthly
   * S1 reset and the pull-up ladder — those are the program running itself.
   *
   * Only the first kind is flagged in Settings. Marking every rep push would
   * bury the one number you chose.
   */
  manual?: boolean
  effect: ChangeEffect
}

// ---------- equipment ----------

/** The weights you own. Entered in Settings; see engine/plates.ts. */
export interface Equipment {
  bar: number
  /** A second bar, if there is one. Both load from the same plates. */
  bar2?: number
  /** Pairs of each plate, keyed by its weight: one pair is one plate a side. */
  pairs: Record<string, number>
  /** Dumbbells owned, lightest first. */
  dumbbells: number[]
}

/** Two exercises done as a superset, by id. */
export interface SupersetPair {
  a: string
  b: string
  /** Puts each lift on the other bar from the one it would get. */
  swapBars?: boolean
}

export interface ProgramState {
  block: BlockId
  month: number // 1-4
  week: number // 1-4
  dayIx: number // index into DAY_SEQUENCE
  barbell: Record<string, BarbellWeights>
  accessories: Record<string, AccessoryState>
  holds: Record<string, HoldState>
  fpp: FppState
  fppLog: { ts: number }[] // singles mode
  fppLadderLog: FppLadderEntry[] // ladder mode
  draft?: SessionDraft | null
  /** Accepted suggestions waiting for the position they were scheduled for. */
  pending?: PendingChange[]
  /** Sessions completed. Orders scheduled changes; no program rule reads it. */
  seq?: number
  /**
   * Which shape of DAY_SEQUENCE this program's positions were written against:
   * absent means the original five training days, 2 the seven-position cycle
   * with rest days in it, 3 five again with Friday as pull-ups, 4 the four
   * lifting days. See SEQUENCE_BY_VERSION.
   */
  scheduleVersion?: number
  /** Set once a program knows about jumps sized to each lift; see keepOldJumps. */
  sizedJumps?: boolean
  /**
   * Holds the main program where it is. Days still cycle — finish one and the
   * next comes up — but the week never turns over, so the S1 wave stays on the
   * same week and nothing the progression scheme does is offered: no rep
   * pushes, threshold bumps, hold increases or monthly S1 bumps, and hold
   * streaks neither build nor break. Offers to save a weight you actually
   * lifted still come, because that number is yours, not the scheme's.
   */
  mainPaused?: boolean
  /**
   * The weights you own. Absent until they're entered, and while it is absent
   * nothing about the program changes. Once it's there, suggestions land on
   * weights that can be loaded and jumps on dumbbells that exist.
   */
  equipment?: Equipment
  /**
   * Supersets by session, keyed by block and day. A session missing from here
   * uses the pairs it starts out with; an empty list means none, on purpose.
   */
  supersets?: Record<string, SupersetPair[]>
  /** "Not now" on the question Today asks until the weights are entered. */
  equipmentDismissed?: boolean
  /** Chosen accent. Cosmetic — no program rule reads it. */
  accent?: AccentId
  /** Styling off entirely. Cosmetic — no program rule reads it. */
  plain?: boolean
  history: SessionLog[]
}

// ---------- prescriptions & logging ----------

/** Which way round a lap is walked. Only set on holds that alternate. */
export type Turn = 'cw' | 'ccw'

export interface PrescribedSet {
  weight: number | null // null = not set yet (user must enter)
  reps?: number
  seconds?: number
  turn?: Turn
}

export interface PrescribedExercise {
  kind: 'barbell' | 'accessory' | 'hold'
  id: string // accessory/hold id, or barbell exercise name
  name: string
  type?: SetType
  sets: PrescribedSet[]
  rpe?: string
  /** An accessory's day to add a rep. */
  pushReps?: boolean
  /** Where the top set is in its wave, e.g. "S1: Week 1 → RPE 6 @ 100". */
  wave?: string
  /** Remarks to show as they are. Anything a screen has to act on is its own field. */
  flags: string[]
  note?: string
  // Where the suggested weight came from: the program's stored setting, or the
  // last time this exact slot was logged. Absent when no weight is known yet.
  weightSource?: 'program' | 'history'
  /**
   * The weight the program actually calls for, set only when it can't be made
   * with the weights you own and the sets carry the closest one instead.
   */
  idealWeight?: number
  /** The makeable weights either side of `idealWeight`, set along with it. */
  fitOptions?: number[]
}

export interface DayPrescription {
  block: BlockId
  month: number
  week: number
  dayLabel: DayLabel
  /** What this session is, e.g. "Deadlift Focus + OHP Working". */
  title: string
  /** 1-based position in the cycle, for "Day 3 of 5". */
  dayNumber: number
  cycleLength: number
  exercises: PrescribedExercise[]
}

/**
 * missed: a set at the weight asked for came up short of its reps.
 * light: every rep, but at less than was asked. partial: a set left unticked, or
 * short at a heavier weight than asked. skipped: nothing ticked.
 */
export type Outcome = 'made' | 'missed' | 'light' | 'partial' | 'skipped'

export interface LoggedSet {
  weight?: number
  reps?: number
  seconds?: number
  done: boolean
  rpe?: number
  /**
   * Set only by builds where a short Thursday carry could be excused by hand.
   * Kept so old sessions still parse; nothing reads it any more.
   */
  gripFatigue?: boolean
}

export interface LoggedExercise {
  /** 'fpp' carries the day's pull-up ladder, submitted with the rest of the session. */
  kind: 'barbell' | 'accessory' | 'hold' | 'fpp'
  id: string
  type?: SetType
  /**
   * The reps a barbell slot asked for, which is what tells two slots of one lift
   * apart. The reps in the boxes can't: a set of 8 that stopped at 7 is still
   * the 8s. Absent on sessions logged before this was recorded; see slotRepsOf.
   */
  plannedReps?: number
  /** How a barbell slot went against what was asked. Absent on older sessions. */
  outcome?: Outcome
  sets: LoggedSet[]
}

export interface SessionLog {
  ts: number // display/history only — no program rule reads time
  block: BlockId
  month: number
  week: number
  dayLabel: DayLabel
  /**
   * What the day was called when it was logged. Kept because a label's name
   * can change under it — FRI was the Arms day before it was pull-ups only —
   * and history should say what the session was, not what the slot is now.
   * Absent on sessions logged before this was recorded; see sessionTitle.
   */
  title?: string
  /**
   * A day that was only pull-ups. It holds nothing but the pull-up entry, and
   * the lifting session it was logged against was left exactly where it was —
   * see completePullUpsOnly. dayLabel is that untouched session's position.
   */
  pullUpsOnly?: boolean
  exercises: LoggedExercise[]
}
