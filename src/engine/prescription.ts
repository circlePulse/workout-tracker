/**
 * Today's session: every exercise, set and weight, fitted to what you own.
 */

import {
  DAY_SEQUENCE,
  HOLD_CLEAN_SESSIONS_REQUIRED,
  HOLD_PROGRESS_INCREMENT,
  HOLD_SET_DROP,
  ISOLATION_SCHEDULE,
  RACK_SETTINGS,
  accessoryDef,
  barbellDayFor,
  dayTitle,
  holdDef,
  slotKeyFor,
} from './program'
import { s1TargetRpe, s1Weight, slotRepsOf } from './weights'
import {
  fitBarbell,
  fitBoth,
  fitDumbbell,
  hasDumbbells,
  hasPlates,
  loaderFor,
  nextDumbbell,
} from './plates'
import { activePairs, barOf, equipmentOn, isBarbellPair, isTopSet, withPairs } from './superset'
import { currentDayLabel, draftKey } from './position'
import { s1StepOf } from './progression'
import type {
  DayPrescription,
  Equipment,
  PrescribedExercise,
  ProgramState,
  SetType,
  SupersetPair,
  Turn,
} from './types'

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

  // Barbell portion
  const day = barbellDayFor(state.block, label)
  if (day) {
    for (const slot of day.slots) {
      const w = state.barbell[slot.exercise] ?? {}
      let weight: number | null = null
      let rpe: string | undefined
      let weightSource: 'program' | 'history' | undefined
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
        flags: [],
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
      const repeating = aDef.pushDay === label && !!st.repeatNext
      const isPush = aDef.pushDay === label && !repeating && !state.mainPaused
      const targetTop = st.topReps + (isPush ? 1 : 0)
      const reps = accessorySetReps(targetTop, aDef.sets, aDef.scheme)
      const flags: string[] = []
      if (!isPush) flags.push(repeating && !state.mainPaused ? 'Repeat last week’s reps, push next week' : `Repeat this week's reps`)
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
        pushReps: isPush,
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
          : [`Clean streak: ${st.cleanStreak}/${HOLD_CLEAN_SESSIONS_REQUIRED} (${HOLD_CLEAN_SESSIONS_REQUIRED} clean sessions → +${HOLD_PROGRESS_INCREMENT}s all sets)`]),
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
    ex.wave = `S1: Week ${state.week} → RPE ${ex.rpe}${at ? ` @ ${at}` : ''}`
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
