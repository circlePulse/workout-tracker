import {
  ACCESSORIES,
  BARBELL_EXERCISES,
  DAY_SEQUENCE,
  HOLDS,
  HOLD_CLEAN_SESSIONS_REQUIRED,
  HOLD_PROGRESS_INCREMENT,
  HOLD_SET_DROP,
  ISOLATION_SCHEDULE,
  PULL_UPS_ONLY,
  RACK_SETTINGS,
  S1_WEEKLY_JUMP,
  accessoryDef,
  barbellDayFor,
  dayTitle,
  hasMultipleSchemes,
  holdDef,
  s1LiftsOf,
  schemesFor,
  slotKeyFor,
} from './program'
import { barbellProposals, outcomeOf, s1StepOf, slotTargetOf, sameField, dueNext } from './progression'
import { fitBarbell, fitBoth, fitDumbbell, hasDumbbells, hasPlates, loaderFor, nextDumbbell } from './plates'
import { activePairs, barOf, equipmentOn, isBarbellPair, isTopSet, withPairs } from './superset'
import { FPP_CYCLE_DAYS, backOffWeek, completeFppDay, isRunComplete, todaysLadder } from './fpp'
import type {
  Acceptance,
  BlockId,
  ChangeEffect,
  ChangeSchedule,
  DayLabel,
  DayPrescription,
  Equipment,
  LoggedExercise,
  PendingChange,
  PrescribedExercise,
  LoggedSet,
  ProgramState,
  SupersetPair,
  SessionLog,
  SetType,
  Turn,
} from './types'

export { hasMultipleSchemes, s1LiftsOf, slotKeyFor }

// ---------- state creation ----------

export function defaultState(block: BlockId): ProgramState {
  const barbell: ProgramState['barbell'] = {}
  for (const ex of BARBELL_EXERCISES) barbell[ex] = {}
  const accessories: ProgramState['accessories'] = {}
  for (const a of ACCESSORIES) {
    accessories[a.id] = { weight: 0, topReps: a.resetTopReps, increment: 5 }
  }
  const holds: ProgramState['holds'] = {}
  for (const h of HOLDS) holds[h.id] = { topSeconds: 30, cleanStreak: 0 }
  return {
    block,
    month: 1,
    week: 1,
    dayIx: 0,
    barbell,
    accessories,
    holds,
    fpp: { mode: 'singles', goal: 5, day: 1, startDay: 1 },
    fppLog: [],
    fppLadderLog: [],
    draft: null,
    pending: [],
    seq: 0,
    // Stamped from the start, so the next change to the cycle knows what shape
    // this program was written against rather than having to guess.
    scheduleVersion: SCHEDULE_VERSION,
    sizedJumps: true,
    accent: 'signal',
    plain: false,
    history: [],
  }
}

/**
 * Holds briefly kept a target per day it ran on, keyed `id:DAY`. That turned out
 * to be solving a problem that hadn't actually come up, so they are back to one
 * target each — and a program saved in between needs folding back down.
 *
 * The two days are collapsed to the longer of them: they were seeded from the
 * same number and will almost always still match, and where they don't, keeping
 * the higher one never quietly takes away time already earned.
 */
function foldPerDayHolds(raw: ProgramState['holds'] | undefined): ProgramState['holds'] {
  if (!raw) return {}
  const out: ProgramState['holds'] = {}
  for (const [key, st] of Object.entries(raw)) {
    const id = key.split(':')[0]
    const prev = out[id]
    out[id] = prev
      ? {
          topSeconds: Math.max(prev.topSeconds, st.topSeconds),
          cleanStreak: Math.max(prev.cleanStreak, st.cleanStreak),
        }
      : { ...st }
  }
  for (const h of HOLDS) out[h.id] ??= { topSeconds: 30, cleanStreak: 0 }
  return out
}

// Fills in fields added after a state was saved, so old exports keep loading.
/**
 * Every shape the day sequence has had, by the version a program records.
 * Absent (version 1) is the original five days; 2 was seven positions with the
 * rest days in them; 3 was five again, rest on the calendar and Friday as the
 * pull-ups day; 4 is the four lifting days, with pull-ups-only days taken
 * whenever they happen rather than in a slot of their own.
 */
const SEQUENCE_BY_VERSION: Record<number, DayLabel[]> = {
  1: ['TUE', 'THU', 'FRI', 'SAT', 'SUN'],
  2: ['TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN', 'MON'],
  3: ['TUE', 'THU', 'FRI', 'SAT', 'SUN'],
  4: DAY_SEQUENCE,
}

export const SCHEDULE_VERSION = 4

/** How a session in progress is matched to the day it belongs to. */
export function draftKey(p: Pick<Position, 'block' | 'month' | 'week'>, label: DayLabel): string {
  return `${p.block}-${p.month}-${p.week}-${label}`
}

/**
 * Re-reads a stored position through the sequence it was written against.
 *
 * A bare index means nothing on its own once the sequence changes shape — a 1
 * was Thursday, then the Wednesday rest day, and is Thursday again — so the
 * position is translated through its label, which is why the labels were
 * never renamed.
 *
 * A position that no longer exists moves forward to the next one that does,
 * in the order it was written against: sitting on the Wednesday rest day means
 * Thursday is next. Monday's rest day closed the week, so sitting on it means
 * the start of the next week, which can roll the month with it. That is the one
 * case where moving costs something — a month rolled here was not rolled by
 * finishing a day, so the monthly S1 bump that finishing it would have offered
 * is not offered. It is still there to make in Settings.
 */
function liftPosition(p: Position, from: DayLabel[]): Position {
  const keep = (dayIx: number): Position => ({ block: p.block, month: p.month, week: p.week, dayIx })
  if (p.dayIx < 0 || p.dayIx >= from.length) return keep(0)
  for (let j = p.dayIx; j < from.length; j++) {
    const at = DAY_SEQUENCE.indexOf(from[j])
    if (at >= 0) return keep(at)
  }
  const { block, month, week, dayIx } = advancePosition(keep(DAY_SEQUENCE.length - 1))
  return { block, month, week, dayIx }
}

/**
 * Every lift climbed 5 a week before jumps were sized to it. A program saved
 * then keeps 5 until it accepts another, because sizing it on load would move
 * this week's top set without asking.
 */
function keepOldJumps(barbell: ProgramState['barbell'] | undefined): ProgramState['barbell'] {
  return Object.fromEntries(
    Object.entries(barbell ?? {}).map(([lift, w]) => [
      lift,
      w.s1Base && w.s1Step === undefined ? { ...w, s1Step: S1_WEEKLY_JUMP } : w,
    ]),
  )
}

export function normalizeState(raw: ProgramState): ProgramState {
  const base = defaultState(raw.block ?? 'A')
  // Done once, marked, and never repeated: a program already carrying the
  // current version is a position that has been moved, not one still to move.
  // A version this build has never heard of is left exactly as it is.
  const from = SEQUENCE_BY_VERSION[raw.scheduleVersion ?? 1]
  const lifting = raw.scheduleVersion !== SCHEDULE_VERSION && from !== undefined
  const move = (p: Position): Position => (lifting ? liftPosition(p, from) : p)
  const was: Position = {
    block: raw.block ?? 'A',
    month: raw.month ?? 1,
    week: raw.week ?? 1,
    dayIx: raw.dayIx ?? 0,
  }
  const here = move(was)
  // A session in progress on a position that stopped existing goes with the
  // program to where it lands — pull-ups already ticked on the old Friday slot
  // turn up on the next lifting day rather than vanishing. On a position that
  // still exists the key comes out the same, so this changes nothing.
  let draft = raw.draft ?? null
  const wasLabel = lifting ? from[was.dayIx] : undefined
  if (draft && wasLabel && draft.dayKey === draftKey(was, wasLabel)) {
    draft = { ...draft, dayKey: draftKey(here, DAY_SEQUENCE[here.dayIx]) }
  }
  return {
    ...raw,
    ...here,
    scheduleVersion: lifting ? SCHEDULE_VERSION : raw.scheduleVersion,
    holds: foldPerDayHolds(raw.holds),
    barbell: raw.sizedJumps ? raw.barbell : keepOldJumps(raw.barbell),
    sizedJumps: true,
    fpp: { ...base.fpp, ...(raw.fpp ?? {}) },
    fppLog: raw.fppLog ?? [],
    fppLadderLog: raw.fppLadderLog ?? [],
    draft,
    // A queued change names the position it comes due at, so it moves with
    // everything else. Its dueSeq is a count of completed sessions rather than
    // a position, so it is left as it was.
    pending: (raw.pending ?? []).map((c) => (lifting ? { ...c, due: move(c.due) } : c)),
    // Programs saved before scheduling existed get a counter that matches the
    // sessions they have already logged, so a change scheduled now lands right.
    seq: raw.seq ?? raw.history?.length ?? 0,
    accent: raw.accent ?? 'signal',
    plain: raw.plain ?? false,
    mainPaused: raw.mainPaused ?? false,
    history: raw.history ?? [],
  }
}

// ---------- S1 wave math ----------

export function s1Weight(base: number | undefined, week: number, step = S1_WEEKLY_JUMP): number | null {
  if (base === undefined || base <= 0) return null
  return base + step * (week - 1)
}

export function s1TargetRpe(week: number): number {
  return 5 + week // Week 1 = 6 ... Week 4 = 9
}

export interface WeightField {
  exercise: string
  type: SetType
  /** Set only when the role needs splitting; absent means the field is the role's single weight. */
  slotKey?: string
  reps?: number
  label: string
}

/**
 * The weight inputs a block actually needs, in first-appearance order. A role
 * run at one rep scheme gets a single field; a role run at several gets one per
 * scheme, so Block A's bench offers a weight for its doubles and another for
 * its fours instead of pretending they're the same lift.
 */
export function weightFieldsFor(block: BlockId): { exercise: string; fields: WeightField[] }[] {
  const { order, map } = schemesFor(block)
  const typeOrder: SetType[] = ['S1', 'S2', 'MAINT']
  return order.map((exercise) => {
    const byType = map.get(exercise)!
    const fields: WeightField[] = []
    for (const type of typeOrder) {
      const schemes = byType.get(type)
      if (!schemes) continue
      // S1 is computed from its wave base, so it never splits by scheme.
      if (type === 'S1') {
        fields.push({ exercise, type, label: 'S1 base' })
        continue
      }
      const base = type === 'S2' ? 'S2' : 'Maint'
      const repsList = [...schemes].sort((a, b) => a - b)
      if (repsList.length === 1) {
        fields.push({ exercise, type, label: base })
        continue
      }
      for (const reps of repsList) {
        fields.push({ exercise, type, slotKey: slotKeyFor(type, reps), reps, label: `${base} ×${reps}` })
      }
    }
    return { exercise, fields }
  })
}

/**
 * Reads the weight behind a field. A scheme-specific field falls back to the
 * role's weight, so an existing single number pre-fills both halves after a
 * role splits rather than leaving blanks.
 */
export function readWeight(state: ProgramState, exercise: string, field: WeightField): number | undefined {
  const w = state.barbell[exercise] ?? {}
  if (field.type === 'S1') return w.s1Base
  const roleWeight = field.type === 'S2' ? w.s2 : w.maint
  if (field.slotKey) return w.slots?.[field.slotKey] ?? roleWeight
  return roleWeight
}

/** Mutates — callers clone first. */
export function writeWeight(
  state: ProgramState,
  exercise: string,
  field: WeightField,
  value: number | undefined,
): void {
  const w = (state.barbell[exercise] ??= {})
  if (field.type === 'S1') {
    w.s1Base = value
    return
  }
  if (field.slotKey) {
    const slots = { ...(w.slots ?? {}) }
    if (value === undefined) delete slots[field.slotKey]
    else slots[field.slotKey] = value
    w.slots = slots
    return
  }
  if (field.type === 'S2') w.s2 = value
  else w.maint = value
}

/** Every weight field across both blocks, so settings can edit anything regardless of the active block. */
export function allWeightFields(): { exercise: string; fields: WeightField[] }[] {
  const merged = new Map<string, WeightField[]>()
  const order: string[] = []
  for (const block of ['A', 'B'] as BlockId[]) {
    for (const { exercise, fields } of weightFieldsFor(block)) {
      if (!merged.has(exercise)) {
        merged.set(exercise, [])
        order.push(exercise)
      }
      const existing = merged.get(exercise)!
      for (const field of fields) {
        const duplicate = existing.some((f) => f.type === field.type && f.slotKey === field.slotKey)
        if (!duplicate) existing.push(field)
      }
    }
  }
  const typeRank: Record<SetType, number> = { S1: 0, S2: 1, MAINT: 2 }
  for (const [, fields] of merged) {
    // A role can be single-scheme in one block and split in the other; drop the
    // unsplit field so the same weight isn't editable in two contradictory ways.
    const split = new Set(fields.filter((f) => f.slotKey).map((f) => f.type))
    const kept = fields.filter((f) => f.slotKey || !split.has(f.type))
    // Merging block by block leaves the order dependent on which block saw the
    // lift first; sort so every row reads S1, S2, then maintenance.
    kept.sort((a, b) => typeRank[a.type] - typeRank[b.type] || (a.reps ?? 0) - (b.reps ?? 0))
    fields.length = 0
    fields.push(...kept)
  }
  return order.map((exercise) => ({ exercise, fields: merged.get(exercise)! }))
}

// ---------- prescription ----------

export function currentDayLabel(state: ProgramState): DayLabel {
  return DAY_SEQUENCE[state.dayIx]
}

export function accessorySetReps(topReps: number, sets: number, scheme: 'descending' | 'flat'): number[] {
  return Array.from({ length: sets }, (_, i) =>
    scheme === 'descending' ? Math.max(1, topReps - i) : topReps,
  )
}

export function holdSetSeconds(topSeconds: number, sets: number): number[] {
  return Array.from({ length: sets }, (_, i) => Math.max(5, topSeconds - HOLD_SET_DROP * i))
}

/**
 * Which way round set `index` is walked: the first set goes clockwise and every
 * set after it turns the other way.
 *
 * Deliberately a function of the set number and nothing else. The alternative —
 * remembering where the last session finished and carrying on from there — buys
 * nothing, because these run four sets, so every session already comes out
 * level at two turns each way. It would cost a field that has to sync, migrate
 * and survive a half-finished session, to answer a question the set number
 * already answers.
 */
export function turnFor(index: number): Turn {
  return index % 2 === 0 ? 'cw' : 'ccw'
}

/**
 * Which rep scheme a logged exercise belongs to. The reps typed in stood in for
 * this once, so an RDL 8 that stopped at 7 was offered as a new ×7 weight that
 * nothing reads, and an OHP 4 that stopped at 3 overwrote the weight for the 3s.
 * Older sessions only have the typed reps to go by.
 */
function slotRepsOf(entry: LoggedExercise): number | undefined {
  return entry.plannedReps ?? entry.sets[0]?.reps
}

// Most recent weight logged at this rep scheme, so the app can suggest
// something useful before anything is entered in Settings. Matching on reps
// rather than sets×reps keeps a 3×6 and a 2×6 row sharing one memory while
// keeping an RDL triple apart from its eights.
export function lastLoggedWeight(
  state: ProgramState,
  id: string,
  type: SetType | undefined,
  reps: number | undefined,
): number | undefined {
  for (let i = state.history.length - 1; i >= 0; i--) {
    for (const ex of state.history[i].exercises) {
      if (ex.id !== id || ex.type !== type) continue
      if (slotRepsOf(ex) !== reps) continue
      for (const s of ex.sets) {
        if (s.done && s.weight && s.weight > 0) return s.weight
      }
    }
  }
  return undefined
}

/**
 * The closest dumbbell you own to the one the program calls for. With none
 * entered, that is the weight itself: the program only bends to what you own
 * once it knows what you own.
 */
export function loadableDumbbell(state: ProgramState, weight: number): number {
  const eq = state.equipment
  return hasDumbbells(eq) ? fitDumbbell(eq, weight).weight : weight
}

/** Moves an exercise to the weight it will really be done at, keeping the one it stands in for. */
function bendTo(ex: PrescribedExercise, loaded: number, options: number[]): void {
  const ideal = ex.idealWeight ?? ex.sets[0]?.weight
  if (ideal === null || ideal === undefined || loaded === ideal) return
  ex.idealWeight = ideal
  ex.fitOptions = options
  for (const s of ex.sets) s.weight = loaded
}

/**
 * Bends the day's barbell weights to what the plates can make. Two lifts
 * alternating on two bars are worked out together, because both are loaded at
 * once from the same plates. A top set isn't part of that: the other lift
 * hasn't started, so it gets every plate there is.
 */
function fitBarbells(state: ProgramState, exercises: PrescribedExercise[]): void {
  const eq = state.equipment
  if (!hasPlates(eq)) return
  const eqFor = (id: string) => equipmentOn(eq, barOf(state, exercises, id))
  if (eq.bar2) {
    for (const pair of activePairs(state, exercises)) {
      if (!isBarbellPair(exercises, pair)) continue
      const working = (id: string) => exercises.find((ex, i) => ex.id === id && !isTopSet(exercises, i))
      const [a, b] = [working(pair.a), working(pair.b)]
      const [idealA, idealB] = [a?.sets[0]?.weight, b?.sets[0]?.weight]
      if (!a || !b || !idealA || !idealB) continue
      const [eqA, eqB] = [eqFor(a.id), eqFor(b.id)]
      const [wA, wB] = fitBoth({ eq: eqA, weight: idealA }, { eq: eqB, weight: idealB })
      bendTo(a, wA, loaderFor(eqA, { eq: eqB, weight: wB }).options(idealA))
      bendTo(b, wB, loaderFor(eqB, { eq: eqA, weight: wA }).options(idealB))
    }
  }
  // Everything else, on its own bar. A pair just worked out comes through this
  // unchanged, since what fits beside another bar also fits alone.
  for (const ex of exercises) {
    const ideal = ex.sets[0]?.weight
    if (ex.kind !== 'barbell' || !ideal) continue
    const fit = fitBarbell(eqFor(ex.id), ideal)
    bendTo(ex, fit.weight, fit.options)
  }
}

/**
 * Where a threshold jump would take an accessory, or null when there is no jump
 * to make: held by hand, or already on the heaviest dumbbell you own. Either
 * way reps carry on climbing past the threshold instead.
 *
 * Counted from the dumbbell in your hand rather than the number on file: with
 * 22 saved and 20s being lifted, one step up is the 25s, not the 30s.
 */
export function jumpFrom(state: ProgramState, id: string, weight: number): number | null {
  const st = state.accessories[id]
  if (!st || st.holdWeight) return null
  const from = weight > 0 ? loadableDumbbell(state, weight) : weight
  return hasDumbbells(state.equipment)
    ? nextDumbbell(state.equipment, from, st.increment)
    : weight + st.increment
}

export function getPrescription(state: ProgramState): DayPrescription {
  const label = currentDayLabel(state)
  const position = {
    block: state.block,
    month: state.month,
    week: state.week,
    dayLabel: label,
    title: dayTitle(state.block, label),
    dayNumber: DAY_SEQUENCE.indexOf(label) + 1,
    cycleLength: DAY_SEQUENCE.length,
  }

  const exercises: PrescribedExercise[] = []

  // Barbell portion (none on FRI)
  const day = barbellDayFor(state.block, label)
  if (day) {
    for (const slot of day.slots) {
      const w = state.barbell[slot.exercise] ?? {}
      let weight: number | null = null
      let rpe: string | undefined
      let weightSource: 'program' | 'history' | undefined
      const flags: string[] = []
      if (slot.type === 'S1') {
        weight = s1Weight(w.s1Base, state.week, s1StepOf(w))
        const target = s1TargetRpe(state.week)
        rpe = String(target)
      } else {
        // A weight set for this exact rep scheme wins; otherwise the role's
        // single weight covers it.
        const specific = w.slots?.[slotKeyFor(slot.type, slot.reps)]
        const roleWeight = slot.type === 'S2' ? w.s2 : w.maint
        const chosen = specific ?? roleWeight
        weight = chosen && chosen > 0 ? chosen : null
        if (slot.type === 'S2') rpe = '6–8'
        else flags.push('Maintenance')
      }
      if (weight !== null) {
        weightSource = 'program'
      } else {
        const fallback = lastLoggedWeight(state, slot.exercise, slot.type, slot.reps)
        if (fallback !== undefined) {
          weight = fallback
          weightSource = 'history'
        }
      }
      exercises.push({
        kind: 'barbell',
        id: slot.exercise,
        name: slot.exercise,
        type: slot.type,
        sets: Array.from({ length: slot.sets }, () => ({ weight, reps: slot.reps })),
        rpe,
        flags,
        note: RACK_SETTINGS[slot.exercise],
        weightSource,
      })
    }
  }

  // Isolation/accessory portion
  for (const id of ISOLATION_SCHEDULE[label]) {
    const aDef = accessoryDef(id)
    if (aDef) {
      const st = state.accessories[id]
      // Paused, every day is a repeat day: the push is the progression.
      const isPush = aDef.pushDay === label && !state.mainPaused
      const targetTop = st.topReps + (isPush ? 1 : 0)
      const reps = accessorySetReps(targetTop, aDef.sets, aDef.scheme)
      const flags: string[] = []
      if (isPush) flags.push('Push reps today')
      else flags.push(`Repeat this week's reps`)
      // Said only when there is a jump to make: held, or already on the
      // heaviest dumbbell, reaching the threshold earns more reps instead.
      const jump = jumpFrom(state, id, st.weight)
      if (targetTop >= aDef.threshold && !state.mainPaused && jump !== null) {
        flags.push(`Threshold: ${aDef.threshold} clean top-set reps → +${jump - loadableDumbbell(state, st.weight)} lbs, reset to ${aDef.resetTopReps}`)
      }
      let weight: number | null = st.weight > 0 ? st.weight : null
      let weightSource: 'program' | 'history' | undefined = weight !== null ? 'program' : undefined
      if (weight === null) {
        const fallback = lastLoggedWeight(state, id, undefined, reps[0])
        if (fallback !== undefined) {
          weight = fallback
          weightSource = 'history'
        }
      }
      const loaded = weight === null ? null : loadableDumbbell(state, weight)
      exercises.push({
        kind: 'accessory',
        id,
        name: aDef.name,
        sets: reps.map((r) => ({ weight: loaded, reps: r })),
        flags,
        note: aDef.note,
        weightSource,
        idealWeight: weight !== null && loaded !== weight ? weight : undefined,
      })
      continue
    }
    const hDef = holdDef(id)
    if (hDef) {
      const st = state.holds[id]
      const secs = holdSetSeconds(st.topSeconds, hDef.sets)
      const flags: string[] = [
        // Paused, the streak is frozen, so promising +5s would be a lie.
        ...(state.mainPaused
          ? []
          : [`Clean streak: ${st.cleanStreak}/${HOLD_CLEAN_SESSIONS_REQUIRED} (2 clean sessions → +${HOLD_PROGRESS_INCREMENT}s all sets)`]),
        'Eyes off the timer',
      ]
      exercises.push({
        kind: 'hold',
        id,
        name: hDef.name,
        sets: secs.map((s, i) => ({
          weight: null,
          seconds: s,
          turn: hDef.alternatesTurn ? turnFor(i) : undefined,
        })),
        flags,
        // How you record a miss, which is otherwise invisible: the box is the
        // claim, and a set short of its time is what resets the streak.
        note: [hDef.note, 'Log the time you actually held — a set short of its target resets the streak.']
          .filter(Boolean)
          .join(' '),
      })
    }
  }

  // Last, once every exercise is known, because pairs decide what shares plates.
  fitBarbells(state, exercises)
  for (const ex of exercises) {
    if (ex.type !== 'S1') continue
    const at = ex.sets[0]?.weight
    ex.flags.push(`S1: Week ${state.week} → RPE ${ex.rpe}${at ? ` @ ${at}` : ''}`)
  }

  return { ...position, exercises }
}

/** Saves the weights you own. */
export function setEquipment(state: ProgramState, equipment: Equipment): ProgramState {
  return carryDraft(state, {
    ...state,
    equipment: {
      bar: equipment.bar,
      ...(equipment.bar2 ? { bar2: equipment.bar2 } : {}),
      pairs: { ...equipment.pairs },
      dumbbells: [...new Set(equipment.dumbbells)].sort((a, b) => a - b),
    },
  })
}

/** Saves today's supersets, for this session every time it comes round. */
export function setPairs(state: ProgramState, pairs: SupersetPair[]): ProgramState {
  return carryDraft(state, { ...state, supersets: withPairs(state, pairs) })
}

/**
 * Carries a session already under way over to a change in what can be loaded.
 * The boxes in a session in progress hold the numbers it was opened with, so
 * without this, entering your plates mid-workout would leave every card still
 * asking for the weight it asked for before. Only boxes that were left on the
 * suggestion move; a ticked set, or a number you typed, stays as it is.
 */
function carryDraft(state: ProgramState, changed: ProgramState): ProgramState {
  const next = structuredClone(changed)
  const before = getPrescription(state)
  if (next.draft?.dayKey !== draftKey(before, before.dayLabel)) return next
  const after = getPrescription(next)
  next.draft.exercises.forEach((ex, i) => {
    const was = before.exercises[i]
    const now = after.exercises[i]
    if (!was || !now || was.id !== ex.id || was.type !== ex.type) return
    ex.sets.forEach((s, j) => {
      if (!s.done && s.weight !== undefined && s.weight === was.sets[j]?.weight) {
        s.weight = now.sets[j]?.weight ?? undefined
      }
    })
  })
  return next
}

// ---------- state advancement ----------
// Nothing is applied silently: completing a day generates Proposals, and only
// the ones the user accepts are applied. Declined proposals re-appear the next
// time they are earned (nothing is lost by declining).

export type ProposalKind =
  | 'fpp-advance'
  | 'fpp-backoff'
  | 'accessory-push'
  | 'accessory-threshold'
  | 'hold-progress'
  | 's1-monthly-bump'
  | 's1-step'
  | 's2-monthly-raise'
  | 'barbell-miss'
  | 'weight-update'

export interface Proposal {
  id: string
  kind: ProposalKind
  label: string
  /** What accepting it writes. The older kinds work theirs out in completeDay. */
  effect?: ChangeEffect
}

export interface Position {
  block: BlockId
  month: number
  week: number
  dayIx: number
}

export function advancePosition(p: Position): Position & { monthRolled: boolean; blockSwitched: boolean } {
  let { block, month, week, dayIx } = p
  let monthRolled = false
  let blockSwitched = false
  dayIx += 1
  if (dayIx >= DAY_SEQUENCE.length) {
    dayIx = 0
    week += 1
    if (week > 4) {
      week = 1
      month += 1
      if (month > 4) {
        // Block transition: Month 4 done → other block, Month 1.
        month = 1
        block = block === 'A' ? 'B' : 'A'
        blockSwitched = true
      } else {
        monthRolled = true
      }
    }
  }
  return { block, month, week, dayIx, monthRolled, blockSwitched }
}

/**
 * Where finishing today's session takes the program. With the main program
 * paused the day still moves on, but the week does not: the last day of the
 * cycle wraps back to the first day of the same week, so the S1 wave and
 * everything keyed to the week stays where it is for as long as the pause does.
 */
export function stepPosition(state: ProgramState): Position & { monthRolled: boolean; blockSwitched: boolean } {
  if (!state.mainPaused) return advancePosition(state)
  return {
    block: state.block,
    month: state.month,
    week: state.week,
    dayIx: (state.dayIx + 1) % DAY_SEQUENCE.length,
    monthRolled: false,
    blockSwitched: false,
  }
}

/** Progression the main program does on its own — what pausing it stops. */
const MAIN_PROGRESSION: ReadonlySet<ProposalKind> = new Set([
  'accessory-push',
  'accessory-threshold',
  'hold-progress',
  's1-monthly-bump',
  's1-step',
  's2-monthly-raise',
  'barbell-miss',
])

/** Whether a pause holds this proposal back. */
function heldByPause(state: ProgramState, p: Proposal): boolean {
  if (state.mainPaused && MAIN_PROGRESSION.has(p.kind)) return true
  if (state.fpp.paused) {
    if (p.kind === 'fpp-backoff') return true
    // A rest day on the ladder still passes, or a ladder paused on one would
    // never prescribe a pull-up again. Working days are what the pause holds.
    if (p.kind === 'fpp-advance' && todaysLadder(state.fpp) !== 'off') return true
  }
  return false
}

// ---------- scheduled changes ----------

/**
 * The options offered when a suggestion is accepted. "Now" is the historical
 * behaviour and stays the default; the rest exist because a change landing
 * mid-week can leave a week logged at two different targets.
 */
export const SCHEDULE_OPTIONS: { value: ChangeSchedule; label: string }[] = [
  { value: 'now', label: 'Immediately' },
  { value: 'next-week', label: 'Start of next week' },
  { value: 'next-month', label: 'Start of next month' },
  { value: 'same-day-next-week', label: 'Next week, same day' },
  { value: 'same-day-next-month', label: 'Next month, same day' },
]

/**
 * The same options for an edit made mid-session. "Immediately" is replaced by
 * "next session": the point of editing from a card is to change what the
 * program suggests later without touching the workout in front of you.
 */
export const FUTURE_SCHEDULE_OPTIONS: { value: ChangeSchedule; label: string }[] = [
  { value: 'next-session', label: 'Next session' },
  ...SCHEDULE_OPTIONS.slice(1),
]

const WEEK_DAYS = DAY_SEQUENCE.length
const MONTH_DAYS = WEEK_DAYS * 4
// Two blocks' worth of days: far enough that the search below always settles.
const SEARCH_LIMIT = MONTH_DAYS * 4 * 2

/**
 * Where a schedule lands, counted in sessions rather than dates — the program
 * advances a day only when one is completed, so "next week" is counted in
 * sessions, however long they take to happen.
 */
export function resolveSchedule(
  from: Position,
  schedule: ChangeSchedule,
): { steps: number; due: Position } {
  const pos = (p: Position): Position => ({ block: p.block, month: p.month, week: p.week, dayIx: p.dayIx })
  if (schedule === 'now') return { steps: 0, due: pos(from) }

  // A week is one pass through DAY_SEQUENCE and a month is four of those, so
  // "same day" is a fixed stride; the boundary options search for the day.
  const stride =
    schedule === 'next-session'
      ? 1
      : schedule === 'same-day-next-week'
        ? WEEK_DAYS
        : schedule === 'same-day-next-month'
          ? MONTH_DAYS
          : null

  let p: Position = pos(from)
  let steps = 0
  while (steps < SEARCH_LIMIT) {
    p = pos(advancePosition(p))
    steps += 1
    if (stride !== null) {
      if (steps === stride) break
    } else if (schedule === 'next-week' ? p.dayIx === 0 : p.week === 1 && p.dayIx === 0) {
      break
    }
  }
  return { steps, due: p }
}

/**
 * What a logged session was. Sessions name themselves from the day they were
 * logged. Older ones are named from their label, which is right for every label
 * except FRI: it was the Arms day before it was pull-ups only, so a Friday with
 * any lifting in it was an Arms session.
 */
export function sessionTitle(session: SessionLog): string {
  if (session.title) return session.title
  if (session.dayLabel === 'FRI' && session.exercises.some((e) => e.kind !== 'fpp')) return 'Arms'
  return dayTitle(session.block, session.dayLabel)
}

/** e.g. "Month 2 · Week 1 · Day 1" — what a pending change is waiting for. */
export function describeDue(due: Position): string {
  return `Month ${due.month} · Week ${due.week} · Day ${due.dayIx + 1}`
}

export function samePosition(a: Position, b: Position): boolean {
  return a.block === b.block && a.month === b.month && a.week === b.week && a.dayIx === b.dayIx
}

/** Writes an effect into a state. Values are absolute, so this is idempotent. */
function applyEffect(state: ProgramState, effect: ChangeEffect): void {
  if (effect.target === 'accessory') {
    const st = state.accessories[effect.id]
    if (!st) return
    if (effect.weight !== undefined) st.weight = effect.weight
    if (effect.topReps !== undefined) st.topReps = effect.topReps
    return
  }
  if (effect.target === 'hold') {
    const st = state.holds[effect.id]
    if (st) st.topSeconds = effect.topSeconds
    return
  }
  const w = (state.barbell[effect.id] ??= {})
  if (effect.field === 'slot') w.slots = { ...(w.slots ?? {}), [effect.slotKey]: effect.value }
  else if (effect.field === 'S1') {
    // Pin the jump first: moving the base must not quietly change how fast it climbs.
    if (w.s1Base) w.s1Step = s1StepOf(w)
    w.s1Base = effect.value
  } else if (effect.field === 'step') w.s1Step = effect.value
  else if (effect.field === 'S2') w.s2 = effect.value
  else w.maint = effect.value
}

/**
 * Applies every scheduled change the program has now reached, and returns what
 * is still waiting.
 *
 * Two ways to come due, because the pointer can be moved by hand in Settings.
 * The position match is what fires on the normal path — landing on the exact
 * day the change was queued for. The session count is the backstop: it only
 * ever climbs, so a change can never be stranded by a jump past its position,
 * it just lands on the session it would have landed on anyway.
 */
function releaseDue(state: ProgramState): PendingChange[] {
  const waiting: PendingChange[] = []
  for (const change of state.pending ?? []) {
    if ((state.seq ?? 0) >= change.dueSeq || samePosition(state, change.due)) applyEffect(state, change.effect)
    else waiting.push(change)
  }
  return waiting
}

/**
 * Which stored weight a slot on today's card reads from. Mirrors the branching
 * completeDay uses, so an edit made from a card writes exactly the field the
 * program will look at when that slot next comes round.
 */
export function weightFieldForSlot(
  block: BlockId,
  exercise: string,
  type: SetType,
  reps: number | undefined,
): WeightField {
  if (type === 'S1') return { exercise, type: 'S1', label: 'S1 base' }
  if (reps !== undefined && hasMultipleSchemes(block, exercise, type)) {
    return { exercise, type, reps, slotKey: slotKeyFor(type, reps), label: `${type} ×${reps}` }
  }
  return { exercise, type, label: type === 'S2' ? 'S2' : 'Maintenance' }
}

/**
 * Queues a change the user wrote themselves rather than one the program
 * suggested. Shares the proposal id space on purpose: a suggestion for the
 * same field supersedes a manual edit and vice versa, so the most recent
 * decision is the one that lands.
 */
export function scheduleChange(
  state: ProgramState,
  change: { id: string; label: string; effect: ChangeEffect; schedule: ChangeSchedule },
): ProgramState {
  const next = structuredClone(state)
  next.pending = (next.pending ?? []).filter((c) => c.id !== change.id)
  if (change.schedule === 'now') {
    applyEffect(next, change.effect)
    return next
  }
  const { steps, due } = resolveSchedule(state, change.schedule)
  next.pending.push({
    id: change.id,
    label: change.label,
    schedule: change.schedule,
    due,
    dueSeq: (state.seq ?? 0) + steps,
    // Yours, not the program's — this is what Settings flags.
    manual: true,
    effect: change.effect,
  })
  return next
}

/**
 * What a queued change will do to one row in Settings.
 *
 * Read off the effect rather than the stored label: the label is a sentence
 * written when you accepted it ("Squat: S2 weight 155 → 185"), which is right
 * for a list of changes and far too long to sit under a row of inputs.
 */
export interface PendingNote {
  change: PendingChange
  /** The field and its new value, e.g. "S2 → 185" or "Top set → 45s". */
  what: string
  /** Where it lands, e.g. "Month 2 · Week 1 · TUE". */
  when: string
}

function describeEffect(effect: ChangeEffect): string {
  if (effect.target === 'hold') return `Top set → ${effect.topSeconds}s`
  if (effect.target === 'accessory') {
    const parts: string[] = []
    if (effect.weight !== undefined) parts.push(`Weight → ${effect.weight}`)
    if (effect.topReps !== undefined) parts.push(`Top reps → ${effect.topReps}`)
    return parts.join(' · ')
  }
  if (effect.field === 'slot') {
    // slotKey is `${type}:${reps}` — the rep scheme is what makes it its own slot.
    const [type, reps] = effect.slotKey.split(':')
    return `${type} ×${reps} → ${effect.value}`
  }
  if (effect.field === 'step') return `Weekly jump → ${effect.value}`
  return `${effect.field === 'S1' ? 'S1 base' : effect.field === 'S2' ? 'S2' : 'Maintenance'} → ${effect.value}`
}

/**
 * The changes you queued by hand against one movement, soonest first. Changes
 * the program suggested are left out on purpose — see PendingChange.manual.
 */
export function pendingNotesFor(
  state: ProgramState,
  target: ChangeEffect['target'],
  id: string,
): PendingNote[] {
  return (state.pending ?? [])
    .filter((c) => c.manual && c.effect.target === target && c.effect.id === id)
    .sort((a, b) => a.dueSeq - b.dueSeq)
    .map((change) => ({
      change,
      what: describeEffect(change.effect),
      when: describeDue(change.due),
    }))
}

/** The number a queued change will write, so a dialog can edit it. */
export function pendingValueOf(effect: ChangeEffect): number | undefined {
  if (effect.target === 'hold') return effect.topSeconds
  if (effect.target === 'accessory') return effect.weight ?? effect.topReps
  return effect.value
}

/** The same change carrying a different number. */
export function withPendingValue(effect: ChangeEffect, value: number): ChangeEffect {
  if (effect.target === 'hold') return { ...effect, topSeconds: value }
  if (effect.target === 'accessory') {
    // Whichever field this change was carrying; a pencil edit only ever sets one.
    return effect.weight !== undefined ? { ...effect, weight: value } : { ...effect, topReps: value }
  }
  return { ...effect, value }
}

/** What the program has stored for whatever an effect targets, right now. */
function storedValueFor(state: ProgramState, effect: ChangeEffect): number | undefined {
  if (effect.target === 'hold') return state.holds[effect.id]?.topSeconds
  if (effect.target === 'accessory') {
    const st = state.accessories[effect.id]
    if (!st) return undefined
    return effect.weight !== undefined ? (st.weight > 0 ? st.weight : undefined) : st.topReps
  }
  const w = state.barbell[effect.id]
  if (!w) return undefined
  if (effect.field === 'slot') return w.slots?.[effect.slotKey]
  if (effect.field === 'S1') return w.s1Base
  if (effect.field === 'step') return s1StepOf(w)
  if (effect.field === 'S2') return w.s2
  return w.maint
}

/** The sentence a change is listed under, e.g. "OHP: S2 120 → 130". */
export function describeChange(state: ProgramState, effect: ChangeEffect): string {
  const from = storedValueFor(state, effect) ?? '—'
  if (effect.target === 'hold') {
    return `${holdDef(effect.id)?.name ?? effect.id}: top set ${from}s → ${effect.topSeconds}s`
  }
  if (effect.target === 'accessory') {
    const name = accessoryDef(effect.id)?.name ?? effect.id
    const what = effect.weight !== undefined ? 'working weight' : 'top-set reps'
    return `${name}: ${what} ${from} → ${pendingValueOf(effect)}`
  }
  return `${effect.id}: ${describeEffect(effect).replace(' → ', ` ${from} → `)}`
}

/**
 * Rewrites a queued change — a different number, a different date, or both.
 *
 * The date is recomputed from where the program is *now*, not from where it was
 * when the change was first queued, so "next month" means next month as of the
 * edit. The label is regenerated too, since the old one names a value that may
 * no longer be the one landing.
 */
export function updatePending(
  state: ProgramState,
  id: string,
  edit: { value?: number; schedule?: ChangeSchedule },
): ProgramState {
  const next = structuredClone(state)
  next.pending = (next.pending ?? []).map((c) => {
    if (c.id !== id) return c
    const effect = edit.value === undefined ? c.effect : withPendingValue(c.effect, edit.value)
    const schedule = edit.schedule ?? c.schedule
    const { steps, due } = resolveSchedule(state, schedule)
    return {
      ...c,
      effect,
      schedule,
      due,
      dueSeq: (state.seq ?? 0) + steps,
      label: describeChange(state, effect),
    }
  })
  return next
}

/** Drops a scheduled change without applying it. */
export function cancelPending(state: ProgramState, id: string): ProgramState {
  const next = structuredClone(state)
  next.pending = (next.pending ?? []).filter((c) => c.id !== id)
  return next
}

/** Applies a scheduled change ahead of its date. */
export function applyPendingNow(state: ProgramState, id: string): ProgramState {
  const next = structuredClone(state)
  for (const change of next.pending ?? []) {
    if (change.id === id) applyEffect(next, change.effect)
  }
  next.pending = (next.pending ?? []).filter((c) => c.id !== id)
  return next
}

// What completing today would do — shown to the user before anything is applied.
export function peekNext(state: ProgramState) {
  const next = stepPosition(state)
  const dayLabel = DAY_SEQUENCE[next.dayIx]
  return { ...next, dayLabel, title: dayTitle(next.block, dayLabel) }
}

/**
 * A session's barbell lifts, each marked with how it went against what the card
 * asked for. Worked out once, when it is logged: the weight that was asked for
 * is gone from the program as soon as it changes.
 */
function judged(state: ProgramState, logged: LoggedExercise[]): LoggedExercise[] {
  const today = getPrescription(state).exercises
  return logged.map((entry, i) => {
    if (entry.kind !== 'barbell') return entry
    const reps = slotTargetOf(state.block, currentDayLabel(state), logged, i)
    const ex = today.find((e) => e.id === entry.id && e.type === entry.type && e.sets[0]?.reps === reps)
    if (!ex || reps === undefined) return entry
    const asked = ex.sets[0].weight
    // Either side of an S1 weight that can't be loaded is doing what it said.
    const near = asked === null ? [] : [asked, ...(ex.type === 'S1' ? (ex.fitOptions ?? []) : [])]
    return { ...entry, outcome: outcomeOf(entry, reps, near) }
  })
}

/** What finishing today leaves unsaid by its proposals: which lifts stay put, and what the next block lacks. */
export function finishNotes(state: ProgramState, logged: LoggedExercise[]): string[] {
  return state.mainPaused ? [] : barbellProposals(state, judged(state, logged), stepPosition(state)).notes
}

// First weight actually logged on a completed set.
function loggedWeightOf(entry: LoggedExercise): number | undefined {
  for (const s of entry.sets) {
    if (s.done && s.weight && s.weight > 0) return s.weight
  }
  return undefined
}

/** The weight an accessory was done at, for offering to remember it. */
function accessoryWeightOf(entry: LoggedExercise): number | undefined {
  return accessoryDef(entry.id)?.feelerFirst ? topSetOf(entry)?.weight : loggedWeightOf(entry)
}

/**
 * The set an accessory is judged on. That is the first one, except on a movement
 * whose first set is a light feeler: there it is the first at the day's heaviest
 * weight. Judging the feeler earned reps, and saved a weight, nobody had worked at.
 */
function topSetOf(entry: LoggedExercise): LoggedSet | undefined {
  if (!accessoryDef(entry.id)?.feelerFirst) return entry.sets[0]
  const done = entry.sets.filter((s) => s.done)
  const heaviest = Math.max(0, ...done.map((s) => s.weight ?? 0))
  return done.find((s) => (s.weight ?? 0) === heaviest) ?? entry.sets[0]
}

/**
 * What an accessory's push day earned, or null. Reps count only at the weight on
 * file or above: 25 with a lighter dumbbell says nothing about the next one up.
 * With no weight on file, the jump counts from the one that was lifted.
 */
function accessoryEarned(
  state: ProgramState,
  entry: LoggedExercise,
): { reps: number; from: number; jump: number | null } | null {
  const def = accessoryDef(entry.id)
  const st = state.accessories[entry.id]
  const top = topSetOf(entry)
  if (!def || !st || def.pushDay !== currentDayLabel(state) || !top?.done) return null
  if ((top.reps ?? 0) < st.topReps + 1) return null
  if (st.weight > 0 && top.weight !== undefined && top.weight < loadableDumbbell(state, st.weight)) return null
  const from = st.weight > 0 ? st.weight : (top.weight ?? 0)
  const reps = earnedTopReps(st.topReps, top.reps)
  return { reps, from, jump: reps >= def.threshold ? jumpFrom(state, entry.id, from) : null }
}

// The rep target a logged top set earns: at least the +1 push, or more if the
// user simply did more than asked.
export function earnedTopReps(currentTop: number, loggedTop: number | undefined): number {
  return Math.max(currentTop + 1, loggedTop ?? 0)
}

/**
 * Whether a logged barbell weight is just the program's own number as near as
 * your plates get to it, and so nothing to save.
 *
 * For S1 that means either neighbour. The wave climbs 5 a week, and without
 * 2.5s every other week of it can't be loaded exactly; storing the base implied
 * by whichever side you went would ratchet the whole wave by 5 every time it
 * happened. For the fixed weights only the suggested one is passed over — going
 * the other way was a choice, and is offered like any other.
 */
function tookTheFit(today: PrescribedExercise[], entry: LoggedExercise, w: number): boolean {
  const same = today.filter((ex) => ex.id === entry.id && ex.type === entry.type)
  // A lift can have two slots in one role, told apart by reps. With only one,
  // it is that one however many reps were done.
  const ex = same.length > 1 ? same.find((e) => e.sets[0]?.reps === slotRepsOf(entry)) : same[0]
  // From history there is no number on file yet, so what was lifted is worth saving.
  if (!ex || ex.idealWeight === undefined || ex.weightSource !== 'program') return false
  return ex.type === 'S1' ? !!ex.fitOptions?.includes(w) : ex.sets[0]?.weight === w
}

export function proposeChanges(state: ProgramState, logged: LoggedExercise[]): Proposal[] {
  const today = getPrescription(state).exercises
  const proposals: Proposal[] = []

  // If the very same slot was logged at two different weights today there is no
  // single number to store, so no change is proposed rather than guessing.
  // Keyed by rep scheme, so a heavy RDL triple and its back-off eights are two
  // slots that each get their own suggestion instead of cancelling out.
  const byRole = new Map<string, Set<number>>()
  for (const entry of logged) {
    if (entry.kind === 'hold') continue
    const w = loggedWeightOf(entry)
    if (w === undefined) continue
    const key = `${entry.id}:${entry.type ?? ''}:${slotRepsOf(entry) ?? ''}`
    if (!byRole.has(key)) byRole.set(key, new Set())
    byRole.get(key)!.add(w)
  }
  const ambiguous = (entry: LoggedExercise) =>
    (byRole.get(`${entry.id}:${entry.type ?? ''}:${slotRepsOf(entry) ?? ''}`)?.size ?? 0) > 1

  for (const entry of logged) {
    if (entry.kind === 'accessory') {
      const def = accessoryDef(entry.id)
      const st = state.accessories[entry.id]
      if (!def || !st) continue

      // Log a different dumbbell than the program has stored? Offer to save it.
      const loggedW = accessoryWeightOf(entry)
      const earned = accessoryEarned(state, entry)
      const thresholdHit = !!earned && earned.jump !== null
      // Lifting the closest dumbbell you own to a weight you don't is doing what
      // the card said, not a new number to remember.
      const asSuggested = st.weight > 0 && loggedW === loadableDumbbell(state, st.weight)
      if (loggedW !== undefined && loggedW !== st.weight && !asSuggested && !ambiguous(entry) && !thresholdHit) {
        proposals.push({
          id: `w:${entry.id}`,
          kind: 'weight-update',
          label: `${def.name}: save working weight ${st.weight > 0 ? st.weight : '—'} → ${loggedW}`,
        })
      }

      if (!earned) continue
      // No jump to make: it is off the table, so reps carry on climbing
      // instead. Without this the threshold branch is the only one that ever
      // fires once you reach it, and declining it just freezes the rep target.
      if (earned.jump !== null) {
        proposals.push({
          id: `threshold:${entry.id}`,
          kind: 'accessory-threshold',
          label: `${def.name}: threshold hit — weight ${earned.from} → ${earned.jump}, top reps reset to ${def.resetTopReps}`,
        })
      } else {
        proposals.push({
          id: `push:${entry.id}`,
          kind: 'accessory-push',
          label: `${def.name}: top-set reps ${st.topReps} → ${earned.reps} for the rest of the cycle`,
        })
      }
    } else if (entry.kind === 'barbell') {
      const w = loggedWeightOf(entry)
      if (w === undefined || ambiguous(entry)) continue
      const stored = state.barbell[entry.id] ?? {}
      if (tookTheFit(today, entry, w)) continue
      if (entry.type === 'S1') {
        // Store the wave's Week-1 base implied by what was lifted this week.
        // Short of its reps, the weight wasn't managed, so it isn't one to build
        // on. barbellProposals has the answer to that. In Week 4 there is no
        // next week to lower, so a lighter weight is still worth saving.
        const s1 = today.find((ex) => ex.id === entry.id && ex.type === 'S1')?.sets[0]
        const cameUpShort = entry.sets.some((x) => x.done && x.reps !== undefined && x.reps < (s1?.reps ?? 0))
        const asked = s1?.weight
        if (cameUpShort && !(state.week === 4 && asked && w < asked)) continue
        const impliedBase = w - s1StepOf(stored) * (state.week - 1)
        if (stored.s1Base !== impliedBase) {
          proposals.push({
            id: `w:S1:${entry.id}`,
            kind: 'weight-update',
            label: `${entry.id}: S1 base ${stored.s1Base ?? '—'} → ${impliedBase} (matches the ${w} you logged in Week ${state.week})`,
          })
        }
      } else if (entry.type && hasMultipleSchemes(state.block, entry.id, entry.type)) {
        // This lift runs at several rep schemes in this role, so the weight is
        // saved against the scheme. Without this, a bench double and a bench
        // four would take turns overwriting each other every week.
        const reps = slotRepsOf(entry)
        if (reps === undefined) continue
        const key = slotKeyFor(entry.type, reps)
        if (stored.slots?.[key] !== w) {
          proposals.push({
            id: `w:slot:${entry.id}:${key}`,
            kind: 'weight-update',
            label: `${entry.id}: save the ×${reps} weight ${stored.slots?.[key] ?? '—'} → ${w}`,
          })
        }
      } else if (entry.type === 'S2' && stored.s2 !== w) {
        proposals.push({
          id: `w:S2:${entry.id}`,
          kind: 'weight-update',
          label: `${entry.id}: save S2 working weight ${stored.s2 ?? '—'} → ${w}`,
        })
      } else if (entry.type === 'MAINT' && stored.maint !== w) {
        proposals.push({
          id: `w:MAINT:${entry.id}`,
          kind: 'weight-update',
          label: `${entry.id}: save maintenance weight ${stored.maint ?? '—'} → ${w}`,
        })
      }
    } else if (entry.kind === 'hold') {
      const def = holdDef(entry.id)
      const st = state.holds[entry.id]
      if (!def || !st) continue
      const targets = holdSetSeconds(st.topSeconds, def.sets)
      if (
        isCleanHoldSession(entry, targets) &&
        st.cleanStreak + 1 >= HOLD_CLEAN_SESSIONS_REQUIRED
      ) {
        proposals.push({
          id: `hold:${entry.id}`,
          kind: 'hold-progress',
          label: `${def.name}: ${HOLD_CLEAN_SESSIONS_REQUIRED} clean sessions — every set +${HOLD_PROGRESS_INCREMENT}s (top set ${st.topSeconds} → ${st.topSeconds + HOLD_PROGRESS_INCREMENT})`,
        })
      }
    }
  }

  proposals.push(...ladderProposals(state, logged))

  // Lifting something else today already offers to save that number, and two
  // offers for one weight would leave whichever landed last.
  const saving = new Set(proposals.filter((p) => p.kind === 'weight-update').map((p) => p.id))
  const savedAs = (e: ChangeEffect) =>
    e.target !== 'barbell' ? '' : e.field === 'slot' ? `w:slot:${e.id}:${e.slotKey}` : `w:${e.field}:${e.id}`
  proposals.push(
    ...barbellProposals(state, judged(state, logged), stepPosition(state)).proposals.filter(
      (p) => !p.effect || !saving.has(savedAs(p.effect)),
    ),
  )

  // A lift can fill several slots in one day; one proposal per change.
  // A suggestion already queued for a later date is not offered again — but
  // only while it still says the same thing. Earn more reps than the queued
  // change would apply and it is proposed afresh, and accepting supersedes it.
  const queued = new Set((state.pending ?? []).map((c) => `${c.id}\u0000${c.label}`))
  const seen = new Set<string>()
  return proposals.filter((p) => {
    if (heldByPause(state, p)) return false
    if (seen.has(p.id) || queued.has(`${p.id}\u0000${p.label}`)) return false
    seen.add(p.id)
    return true
  })
}

/**
 * The pull-up ladder rides along with the session rather than advancing on a
 * button of its own — finishing the day's rungs moves it on, and coming up
 * short is the document's "snag", which backs off a week.
 * Shared by an ordinary finish and a pull-ups-only one, so a part-done ladder
 * is judged the same way whichever it is.
 */
function ladderProposals(state: ProgramState, logged: LoggedExercise[]): Proposal[] {
  const out: Proposal[] = []
  for (const entry of logged) {
    if (entry.kind !== 'fpp') continue
    if (state.fpp.mode !== 'ladder' || !state.fpp.table) continue
    // A finished run waits for a retest, however many sessions go by first.
    if (isRunComplete(state.fpp)) continue
    // Nothing ticked is a day without pull-ups, not a ladder that was too hard.
    if (entry.sets.length && entry.sets.every((s) => !s.done)) continue
    const everyRung = entry.sets.every((s) => s.done)
    if (everyRung) {
      out.push({
        id: 'fpp:advance',
        kind: 'fpp-advance',
        label: entry.sets.length
          ? `Pull-ups: ladder Day ${state.fpp.day} done → Day ${state.fpp.day + 1}`
          : `Pull-ups: rest day → Day ${state.fpp.day + 1}`,
      })
    } else {
      const target = Math.max(1, state.fpp.day - FPP_CYCLE_DAYS)
      out.push({
        id: 'fpp:backoff',
        kind: 'fpp-backoff',
        label: `Pull-ups: Day ${state.fpp.day} unfinished → back off a week to Day ${target}`,
      })
    }
  }
  return out
}

/** Moves the ladder as accepted, writing into `next`. */
function applyLadder(next: ProgramState, logged: LoggedExercise[], accepted: Set<string>, ts: number): void {
  for (const entry of logged) {
    if (entry.kind !== 'fpp') continue
    if (next.fpp.mode !== 'ladder' || !next.fpp.table) continue
    if (accepted.has('fpp:advance')) {
      const reps = entry.sets.filter((s) => s.done).map((s) => s.reps ?? 0)
      const advanced = completeFppDay(next, reps, ts)
      next.fpp = advanced.fpp
      next.fppLadderLog = advanced.fppLadderLog
    } else if (accepted.has('fpp:backoff')) {
      next.fpp = backOffWeek(next).fpp
    }
  }
}

/**
 * Greased singles are counted per session like everything else, so they are
 * written to the permanent log when the session is, rather than accumulating
 * against the wall-clock date — which is why finishing a day used to leave the
 * next one already counted if both happened the same evening. Stamped with the
 * session's own time, which is how History finds them again.
 */
function logSingles(next: ProgramState, state: ProgramState, ts: number): void {
  const singles = state.draft?.singles ?? 0
  if (state.fpp.mode === 'singles') {
    for (let i = 0; i < singles; i++) next.fppLog.push({ ts })
  }
}

/**
 * A hold session counts as clean only if every set actually reached its target.
 *
 * Ticking a set means "I did this", and a blank box is filled with what was
 * prescribed, so the number in the box is the claim. Reading only the tick
 * meant an 8-second plank against a 30-second target banked a clean session.
 * Logging what you really held is how you record a miss.
 *
 * Thursday carries used to be exempt, on the grounds that they come last on
 * the grip-heaviest day of the week. Every hold has a harder day and an easier
 * one, though — deadhangs run that same Thursday — so one of them carrying a
 * hand-operated excuse was a patch, not a rule. Carries are just a hold.
 */
function isCleanHoldSession(entry: LoggedExercise, targets: number[]): boolean {
  return entry.sets.every((s, i) => s.done && (s.seconds ?? 0) >= (targets[i] ?? 0))
}

// acceptedIds omitted = accept every proposal (used by tests; the UI always passes an explicit list).
export function completeDay(
  state: ProgramState,
  logged: LoggedExercise[],
  acceptedIds?: Acceptance,
  ts = Date.now(),
): ProgramState {
  const label = currentDayLabel(state)
  const proposals = proposeChanges(state, logged)
  const schedules: Record<string, ChangeSchedule> = Array.isArray(acceptedIds)
    ? Object.fromEntries(acceptedIds.map((id) => [id, 'now' as const]))
    : (acceptedIds ?? Object.fromEntries(proposals.map((p) => [p.id, 'now' as const])))
  const labels = new Map(proposals.map((p) => [p.id, p.label]))
  const kinds = new Map(proposals.map((p) => [p.id, p.kind]))
  // Only what was offered can be accepted. Without this an id passed in for a
  // change that was never proposed — one a pause is holding back, say — would
  // still be applied, because the routing below works the change out afresh.
  for (const id of Object.keys(schedules)) if (!kinds.has(id)) delete schedules[id]
  const accepted = new Set(Object.keys(schedules))
  const next: ProgramState = structuredClone(state)

  /**
   * Routes an accepted change: straight into the state, or onto the queue for
   * the position it was scheduled for. Accepting the same suggestion again
   * replaces whatever it had queued rather than stacking a second copy.
   */
  const route = (id: string, effect: ChangeEffect) => {
    const schedule = schedules[id]
    if (schedule === undefined) return
    // A change to the same number that lands with the next session is already
    // counted in this one, so leaving it queued would undo what was accepted.
    next.pending = (next.pending ?? []).filter(
      (c) => c.id !== id && !(sameField(c.effect, effect) && dueNext(state, c, stepPosition(state))),
    )
    if (schedule === 'now') return applyEffect(next, effect)
    const { steps, due } = resolveSchedule(state, schedule)
    next.pending.push({
      id,
      label: labels.get(id) ?? id,
      schedule,
      due,
      dueSeq: (state.seq ?? 0) + steps,
      // A weight-update is the app offering to remember a number you lifted —
      // log 75 against a stored 85 and it asks whether to keep the 75. That
      // number is yours, so it gets flagged like a pencil edit. Every other
      // kind is the progression scheme moving on its own.
      manual: kinds.get(id) === 'weight-update',
      effect,
    })
  }

  logSingles(next, state, ts)

  // The session is logged, so the in-progress draft has served its purpose.
  next.draft = null

  const log: SessionLog = {
    ts,
    block: state.block,
    month: state.month,
    week: state.week,
    dayLabel: label,
    title: dayTitle(state.block, label),
    exercises: judged(state, logged),
  }
  next.history.push(log)

  // Accessory double progression — only on the exercise's push day, only
  // if the logged top set met the pushed target, and only if the user accepted.
  for (const entry of logged) {
    if (entry.kind === 'accessory') {
      const def = accessoryDef(entry.id)
      const st = next.accessories[entry.id]
      if (!def || !st) continue
      // A logged weight the user chose to save. Offered on any day the movement
      // runs, so it is applied on any day; only the rep push below waits for the
      // push day. Read before the threshold bump, which is figured from whatever
      // the working weight becomes.
      const savedW = accepted.has(`w:${entry.id}`) ? accessoryWeightOf(entry) : undefined
      if (savedW !== undefined) route(`w:${entry.id}`, { target: 'accessory', id: entry.id, weight: savedW })
      const earned = accessoryEarned(state, entry)
      if (!earned) continue
      // Same gate as proposeChanges — no jump to make means reps, never weight.
      if (earned.jump !== null) {
        route(`threshold:${entry.id}`, {
          target: 'accessory',
          id: entry.id,
          weight: earned.jump,
          topReps: def.resetTopReps,
        })
      } else {
        route(`push:${entry.id}`, { target: 'accessory', id: entry.id, topReps: earned.reps })
      }
    } else if (entry.kind === 'barbell') {
      const w = loggedWeightOf(entry)
      if (w === undefined) continue
      if (entry.type === 'S1') {
        route(`w:S1:${entry.id}`, {
          target: 'barbell',
          id: entry.id,
          field: 'S1',
          value: w - s1StepOf(state.barbell[entry.id] ?? {}) * (state.week - 1),
        })
      } else if (entry.type && hasMultipleSchemes(state.block, entry.id, entry.type)) {
        const reps = slotRepsOf(entry)
        if (reps === undefined) continue
        const key = slotKeyFor(entry.type, reps)
        route(`w:slot:${entry.id}:${key}`, {
          target: 'barbell',
          id: entry.id,
          field: 'slot',
          slotKey: key,
          value: w,
        })
      } else if (entry.type === 'S2') {
        route(`w:S2:${entry.id}`, { target: 'barbell', id: entry.id, field: 'S2', value: w })
      } else if (entry.type === 'MAINT') {
        route(`w:MAINT:${entry.id}`, { target: 'barbell', id: entry.id, field: 'MAINT', value: w })
      }
    } else if (entry.kind === 'hold') {
      const def = holdDef(entry.id)
      const st = next.holds[entry.id]
      if (!def || !st) continue
      // Paused, a streak neither builds nor breaks; it is waiting for you.
      if (state.mainPaused) continue
      // Targets read from the pre-session state, which is what was on the card.
      const targets = holdSetSeconds(state.holds[entry.id].topSeconds, def.sets)
      if (isCleanHoldSession(entry, targets)) {
        // Streak counting is bookkeeping; the +5s itself needs acceptance. A
        // declined bump keeps the streak banked, so it is re-proposed on the
        // next clean session instead of being lost.
        st.cleanStreak += 1
        if (st.cleanStreak >= HOLD_CLEAN_SESSIONS_REQUIRED && accepted.has(`hold:${entry.id}`)) {
          // The streak is spent whether the +5s lands now or later; leaving it
          // banked would re-earn the same bump on the next clean session.
          st.cleanStreak = 0
          route(`hold:${entry.id}`, {
            target: 'hold',
            id: entry.id,
            topSeconds: st.topSeconds + HOLD_PROGRESS_INCREMENT,
          })
        }
      } else {
        st.cleanStreak = 0
      }
    }
  }

  // The pull-up ladder moves with the session, if its proposal was accepted.
  applyLadder(next, logged, accepted, ts)

  // Advance the sequence pointer. Nothing here reads the calendar.
  const pos = stepPosition(state)
  next.block = pos.block
  next.month = pos.month
  next.week = pos.week
  next.dayIx = pos.dayIx
  next.seq = (state.seq ?? 0) + 1
  for (const p of proposals) if (p.effect) route(p.id, p.effect)

  // Anything scheduled for the day just reached lands before its prescription
  // is read, so the new numbers are what you see when you open the session.
  next.pending = releaseDue(next)
  return next
}

// ---------- pull-ups-only days ----------

/**
 * Whether finishing should offer a pull-ups-only day: some pull-ups done, and
 * not one set of anything else. Any other set ticked — a single warm-up deadlift,
 * one plank — means you trained, and the ordinary finish is the right one.
 * Part of a ladder counts: whatever was done is what gets logged.
 */
export function offersPullUpsOnly(lifting: LoggedExercise[], pullUpsDone: number): boolean {
  return pullUpsDone > 0 && lifting.every((ex) => ex.kind === 'fpp' || ex.sets.every((s) => !s.done))
}

/**
 * What a pull-ups-only day can change: the ladder, and nothing else. The ladder
 * is judged exactly as an ordinary finish judges it — every rung done moves it
 * on, a rung left undone proposes backing off a week — and a paused ladder
 * offers neither.
 */
export function proposePullUpsOnly(state: ProgramState, logged: LoggedExercise[]): Proposal[] {
  return ladderProposals(state, logged.filter((e) => e.kind === 'fpp')).filter((p) => !heldByPause(state, p))
}

/**
 * Logs a day that was only pull-ups and leaves everything else where it was.
 *
 * The pull-ups are logged as they would be on any finish: singles to the log,
 * the ladder moved as accepted, part-done or not. Nothing else moves. The
 * position stays put, so the lifting session it stood in for is still next.
 * The session count stays put too, so nothing scheduled for "next week" lands a
 * session early, and no scheduled change is released. Hold streaks, rep
 * targets and weights are untouched, because no lifting is read: only pull-up
 * entries are accepted here, whatever is passed in.
 *
 * The lifting part of the session in progress is left as it was, so numbers
 * typed into it without being ticked are still there next time. Only the
 * pull-ups, now logged, are cleared from it.
 */
export function completePullUpsOnly(
  state: ProgramState,
  logged: LoggedExercise[],
  acceptedIds?: Acceptance,
  ts = Date.now(),
): ProgramState {
  const pulls = logged.filter((e) => e.kind === 'fpp')
  const proposals = proposePullUpsOnly(state, pulls)
  const offered = new Set(proposals.map((p) => p.id))
  const ids =
    acceptedIds === undefined
      ? [...offered]
      : Array.isArray(acceptedIds)
        ? acceptedIds
        : Object.keys(acceptedIds)
  // Only what was offered can be accepted, as on an ordinary finish.
  const accepted = new Set(ids.filter((id) => offered.has(id)))
  const next: ProgramState = structuredClone(state)

  logSingles(next, state, ts)
  applyLadder(next, pulls, accepted, ts)

  const label = currentDayLabel(state)
  next.history.push({
    ts,
    block: state.block,
    month: state.month,
    week: state.week,
    dayLabel: label,
    title: PULL_UPS_ONLY,
    pullUpsOnly: true,
    exercises: pulls,
  })

  next.draft = state.draft ? { ...state.draft, rungs: {}, singles: 0 } : null
  return next
}

// ---------- FPP ----------

export function logFppSingle(state: ProgramState, ts = Date.now()): ProgramState {
  const next = structuredClone(state)
  next.fppLog.push({ ts })
  return next
}

export function undoFppSingle(state: ProgramState): ProgramState {
  const next = structuredClone(state)
  next.fppLog.pop()
  return next
}

// Device-date grouping is for display only — no program rule depends on it.
export function fppCountForDate(state: ProgramState, date = new Date()): number {
  const key = date.toDateString()
  return state.fppLog.filter((e) => new Date(e.ts).toDateString() === key).length
}
