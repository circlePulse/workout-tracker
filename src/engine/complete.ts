/**
 * Finishing a day: log it, apply what was accepted, and move on.
 */

import { currentDayLabel, resolveSchedule, stepPosition } from './position'
import {
  DAY_SEQUENCE,
  ACCESSORIES,
  HOLD_CLEAN_SESSIONS_REQUIRED,
  HOLD_PROGRESS_INCREMENT,
  PULL_UPS_ONLY,
  accessoryDef,
  dayTitle,
  hasMultipleSchemes,
  holdDef,
  slotKeyFor,
} from './program'
import { backOffWeek, completeFppDay } from './fpp'
import {
  accessoryEarned,
  accessoryWeightOf,
  heldByPause,
  isCleanHoldSession,
  judged,
  ladderProposals,
  loggedWeightOf,
  proposeChanges,
} from './proposals'
import { dueNext, s1StepOf, sameField } from './progression'
import { applyEffect, releaseDue } from './pending'
import { slotRepsOf } from './weights'
import { holdSetSeconds } from './prescription'
import type {
  Acceptance,
  ChangeEffect,
  ChangeSchedule,
  LoggedExercise,
  ProgramState,
  SessionLog,
} from './types'
import type { Proposal } from './proposals'

// What completing today would do — shown to the user before anything is applied.
export function peekNext(state: ProgramState) {
  const next = stepPosition(state)
  const dayLabel = DAY_SEQUENCE[next.dayIx]
  return { ...next, dayLabel, title: dayTitle(next.block, dayLabel) }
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

  // A repeat lasts one push day, whether or not the exercise was done on it.
  for (const def of ACCESSORIES) {
    if (def.pushDay === label && next.accessories[def.id]) delete next.accessories[def.id].repeatNext
  }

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
      // Spent once accepted, whenever it lands, like a hold's streak.
      if (accepted.has(`threshold:${entry.id}`) || accepted.has(`push:${entry.id}`)) st.repeatNext = true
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

export function logFppSingle(state: ProgramState, ts = Date.now()): ProgramState {
  const next = structuredClone(state)
  next.fppLog.push({ ts })
  return next
}
