/**
 * What a finished session earned. Nothing here changes the program.
 */

import { FPP_CYCLE_DAYS, isRunComplete, todaysLadder } from './fpp'
import { getPrescription, holdSetSeconds, jumpFrom, loadableDumbbell } from './prescription'
import { barbellProposals, lb, outcomeOf, s1StepOf, slotTargetOf } from './progression'
import { currentDayLabel, stepPosition } from './position'
import {
  HOLD_CLEAN_SESSIONS_REQUIRED,
  HOLD_PROGRESS_INCREMENT,
  accessoryDef,
  hasMultipleSchemes,
  holdDef,
  slotKeyFor,
} from './program'
import { s1Weight, slotRepsOf } from './weights'
import type {
  ChangeEffect,
  LoggedExercise,
  LoggedSet,
  PrescribedExercise,
  ProgramState,
} from './types'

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
  /** The same thing in parts, for a screen that lays it out rather than reading it. */
  change: { name: string; from: string; to: string; note?: string }
  /** What accepting it writes. The older kinds work theirs out in completeDay. */
  effect?: ChangeEffect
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
export function heldByPause(state: ProgramState, p: Proposal): boolean {
  if (state.mainPaused && MAIN_PROGRESSION.has(p.kind)) return true
  if (state.fpp.paused) {
    if (p.kind === 'fpp-backoff') return true
    // A rest day on the ladder still passes, or a ladder paused on one would
    // never prescribe a pull-up again. Working days are what the pause holds.
    if (p.kind === 'fpp-advance' && todaysLadder(state.fpp) !== 'off') return true
  }
  return false
}

/**
 * A session's barbell lifts, each marked with how it went against what the card
 * asked for. Worked out once, when it is logged: the weight that was asked for
 * is gone from the program as soon as it changes.
 */
export function judged(state: ProgramState, logged: LoggedExercise[]): LoggedExercise[] {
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
export function loggedWeightOf(entry: LoggedExercise): number | undefined {
  for (const s of entry.sets) {
    if (s.done && s.weight && s.weight > 0) return s.weight
  }
  return undefined
}

/** The weight an accessory was done at, for offering to remember it. */
export function accessoryWeightOf(entry: LoggedExercise): number | undefined {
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
export function accessoryEarned(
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
          change: { name: def.name, from: lb(st.weight), to: lb(loggedW) },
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
          change: {
            name: def.name,
            from: lb(earned.from),
            to: lb(earned.jump),
            note: `Reps start again at ${def.resetTopReps}`,
          },
        })
      } else {
        proposals.push({
          id: `push:${entry.id}`,
          kind: 'accessory-push',
          label: `${def.name}: top-set reps ${st.topReps} → ${earned.reps} for the rest of the cycle`,
          change: { name: def.name, from: `${st.topReps} reps`, to: `${earned.reps} reps` },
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
            change: {
              name: `${entry.id} top set`,
              from: lb(s1Weight(stored.s1Base, state.week, s1StepOf(stored)) ?? undefined),
              to: lb(w),
              note: `For Week ${state.week}. The other weeks move with it`,
            },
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
            change: { name: `${entry.id} ×${reps}`, from: lb(stored.slots?.[key]), to: lb(w) },
          })
        }
      } else if (entry.type === 'S2' && stored.s2 !== w) {
        proposals.push({
          id: `w:S2:${entry.id}`,
          kind: 'weight-update',
          label: `${entry.id}: save S2 working weight ${stored.s2 ?? '—'} → ${w}`,
          change: { name: `${entry.id} working sets`, from: lb(stored.s2), to: lb(w) },
        })
      } else if (entry.type === 'MAINT' && stored.maint !== w) {
        proposals.push({
          id: `w:MAINT:${entry.id}`,
          kind: 'weight-update',
          label: `${entry.id}: save maintenance weight ${stored.maint ?? '—'} → ${w}`,
          change: { name: entry.id, from: lb(stored.maint), to: lb(w) },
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
          change: {
            name: def.name,
            from: `${st.topSeconds} sec`,
            to: `${st.topSeconds + HOLD_PROGRESS_INCREMENT} sec`,
          },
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
export function ladderProposals(state: ProgramState, logged: LoggedExercise[]): Proposal[] {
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
        change: { name: 'Pull-up ladder', from: `Day ${state.fpp.day}`, to: `Day ${state.fpp.day + 1}` },
      })
    } else {
      const target = Math.max(1, state.fpp.day - FPP_CYCLE_DAYS)
      out.push({
        id: 'fpp:backoff',
        kind: 'fpp-backoff',
        label: `Pull-ups: Day ${state.fpp.day} unfinished → back off a week to Day ${target}`,
        change: { name: 'Pull-up ladder', from: `Day ${state.fpp.day}`, to: `Day ${target}` },
      })
    }
  }
  return out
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
export function isCleanHoldSession(entry: LoggedExercise, targets: number[]): boolean {
  return entry.sets.every((s, i) => s.done && (s.seconds ?? 0) >= (targets[i] ?? 0))
}
