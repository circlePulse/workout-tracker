import {
  ACCESSORIES,
  BARBELL_EXERCISES,
  BLOCKS,
  DAY_SEQUENCE,
  HOLDS,
  HOLD_CLEAN_SESSIONS_REQUIRED,
  HOLD_PROGRESS_INCREMENT,
  HOLD_SET_DROP,
  ISOLATION_SCHEDULE,
  RACK_SETTINGS,
  S1_MONTHLY_JUMP,
  S1_WEEKLY_JUMP,
  accessoryDef,
  barbellDayFor,
  holdDef,
} from './program'
import type {
  BlockId,
  DayLabel,
  DayPrescription,
  LoggedExercise,
  PrescribedExercise,
  ProgramState,
  SessionLog,
  SetType,
} from './types'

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
    history: [],
  }
}

// Fills in fields added after a state was saved, so old exports keep loading.
export function normalizeState(raw: ProgramState): ProgramState {
  const base = defaultState(raw.block ?? 'A')
  return {
    ...raw,
    fpp: { ...base.fpp, ...(raw.fpp ?? {}) },
    fppLog: raw.fppLog ?? [],
    fppLadderLog: raw.fppLadderLog ?? [],
    history: raw.history ?? [],
  }
}

// ---------- S1 wave math (§3.1) ----------

export function s1Weight(base: number | undefined, week: number): number | null {
  if (base === undefined || base <= 0) return null
  return base + S1_WEEKLY_JUMP * (week - 1)
}

export function s1TargetRpe(week: number): number {
  return 5 + week // Week 1 = 6 ... Week 4 = 9
}

// Which weight roles (S1/S2/MAINT) each exercise actually has in a block,
// in first-appearance order — drives onboarding and settings field display.
export function rolesFor(block: BlockId): { exercise: string; roles: SetType[] }[] {
  const order: string[] = []
  const map = new Map<string, Set<SetType>>()
  for (const day of BLOCKS[block]) {
    for (const slot of day.slots) {
      if (!map.has(slot.exercise)) {
        map.set(slot.exercise, new Set())
        order.push(slot.exercise)
      }
      map.get(slot.exercise)!.add(slot.type)
    }
  }
  const typeOrder: SetType[] = ['S1', 'S2', 'MAINT']
  return order.map((exercise) => ({
    exercise,
    roles: typeOrder.filter((t) => map.get(exercise)!.has(t)),
  }))
}

// S1 lifts of a block (used for the monthly base bump)
export function s1LiftsOf(block: BlockId): string[] {
  const lifts = new Set<string>()
  for (const day of BLOCKS[block]) {
    for (const slot of day.slots) if (slot.type === 'S1') lifts.add(slot.exercise)
  }
  return [...lifts]
}

// ---------- prescription (§6.1) ----------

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

// A slot's shape, used to tell same-exercise slots apart (e.g. Block A Saturday
// runs RDL as both a 1×3 and a 2×8 — different work, likely different weights).
function signature(sets: number, reps: number | undefined): string {
  return `${sets}x${reps ?? '?'}`
}

// Most recent weight actually logged for this exact slot. Lets the app suggest
// something useful before anything is entered in Settings.
export function lastLoggedWeight(
  state: ProgramState,
  id: string,
  type: SetType | undefined,
  sig: string,
): number | undefined {
  for (let i = state.history.length - 1; i >= 0; i--) {
    for (const ex of state.history[i].exercises) {
      if (ex.id !== id || ex.type !== type) continue
      if (signature(ex.sets.length, ex.sets[0]?.reps) !== sig) continue
      for (const s of ex.sets) {
        if (s.done && s.weight && s.weight > 0) return s.weight
      }
    }
  }
  return undefined
}

export function getPrescription(state: ProgramState): DayPrescription {
  const label = currentDayLabel(state)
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
        weight = s1Weight(w.s1Base, state.week)
        const target = s1TargetRpe(state.week)
        rpe = String(target)
        flags.push(`S1: Week ${state.week} → RPE ${target}${weight !== null ? ` @ ${weight}` : ''}`)
      } else if (slot.type === 'S2') {
        weight = w.s2 && w.s2 > 0 ? w.s2 : null
        rpe = '6–8'
      } else {
        weight = w.maint && w.maint > 0 ? w.maint : null
        flags.push('Maintenance')
      }
      if (weight !== null) {
        weightSource = 'program'
      } else {
        const fallback = lastLoggedWeight(state, slot.exercise, slot.type, signature(slot.sets, slot.reps))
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
      const isPush = aDef.pushDay === label
      const targetTop = st.topReps + (isPush ? 1 : 0)
      const reps = accessorySetReps(targetTop, aDef.sets, aDef.scheme)
      const flags: string[] = []
      if (isPush) flags.push('Push reps today')
      else flags.push(`Repeat this week's reps`)
      if (targetTop >= aDef.threshold) {
        flags.push(`Threshold: ${aDef.threshold} clean top-set reps → +${st.increment} lbs, reset to ${aDef.resetTopReps}`)
      }
      let weight: number | null = st.weight > 0 ? st.weight : null
      let weightSource: 'program' | 'history' | undefined = weight !== null ? 'program' : undefined
      if (weight === null) {
        const fallback = lastLoggedWeight(state, id, undefined, signature(aDef.sets, reps[0]))
        if (fallback !== undefined) {
          weight = fallback
          weightSource = 'history'
        }
      }
      exercises.push({
        kind: 'accessory',
        id,
        name: aDef.name,
        sets: reps.map((r) => ({ weight, reps: r })),
        flags,
        note: aDef.note,
        weightSource,
      })
      continue
    }
    const hDef = holdDef(id)
    if (hDef) {
      const st = state.holds[id]
      const secs = holdSetSeconds(st.topSeconds, hDef.sets)
      const flags: string[] = [
        `Clean streak: ${st.cleanStreak}/${HOLD_CLEAN_SESSIONS_REQUIRED} (2 clean sessions → +${HOLD_PROGRESS_INCREMENT}s all sets)`,
        'Eyes off the timer',
      ]
      exercises.push({
        kind: 'hold',
        id,
        name: hDef.name,
        sets: secs.map((s) => ({ weight: null, seconds: s })),
        flags,
        note: hDef.note,
        gripFatigueTaggable: label === 'THU' && id === 'carries',
      })
    }
  }

  return { block: state.block, month: state.month, week: state.week, dayLabel: label, exercises }
}

// ---------- state advancement (§6.3) ----------
// Nothing is applied silently: completing a day generates Proposals, and only
// the ones the user accepts are applied. Declined proposals re-appear the next
// time they are earned (nothing is lost by declining).

export type ProposalKind =
  | 'accessory-push'
  | 'accessory-threshold'
  | 'hold-progress'
  | 's1-monthly-bump'
  | 'weight-update'

export interface Proposal {
  id: string
  kind: ProposalKind
  label: string
}

interface Position {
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
        // Block transition (§1): Month 4 done → other block, Month 1.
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

// What completing today would do — shown to the user before anything is applied.
export function peekNext(state: ProgramState) {
  const next = advancePosition(state)
  return { ...next, dayLabel: DAY_SEQUENCE[next.dayIx] }
}

// First weight actually logged on a completed set.
function loggedWeightOf(entry: LoggedExercise): number | undefined {
  for (const s of entry.sets) {
    if (s.done && s.weight && s.weight > 0) return s.weight
  }
  return undefined
}

// The rep target a logged top set earns: at least the +1 push, or more if the
// user simply did more than asked.
export function earnedTopReps(currentTop: number, loggedTop: number | undefined): number {
  return Math.max(currentTop + 1, loggedTop ?? 0)
}

export function proposeChanges(state: ProgramState, logged: LoggedExercise[]): Proposal[] {
  const label = currentDayLabel(state)
  const proposals: Proposal[] = []

  // If the same lift+role was logged at two different weights today (e.g. a
  // heavy RDL triple and lighter 8s), there is no single number to store — skip
  // proposing a stored-weight change for it rather than guessing.
  const byRole = new Map<string, Set<number>>()
  for (const entry of logged) {
    if (entry.kind === 'hold') continue
    const w = loggedWeightOf(entry)
    if (w === undefined) continue
    const key = `${entry.id}:${entry.type ?? ''}`
    if (!byRole.has(key)) byRole.set(key, new Set())
    byRole.get(key)!.add(w)
  }
  const ambiguous = (entry: LoggedExercise) => (byRole.get(`${entry.id}:${entry.type ?? ''}`)?.size ?? 0) > 1

  for (const entry of logged) {
    if (entry.kind === 'accessory') {
      const def = accessoryDef(entry.id)
      const st = state.accessories[entry.id]
      if (!def || !st) continue

      // Log a different dumbbell than the program has stored? Offer to save it.
      const loggedW = loggedWeightOf(entry)
      const thresholdHit =
        def.pushDay === label &&
        entry.sets[0]?.done &&
        earnedTopReps(st.topReps, entry.sets[0]?.reps) >= def.threshold
      if (loggedW !== undefined && loggedW !== st.weight && !ambiguous(entry) && !thresholdHit) {
        proposals.push({
          id: `w:${entry.id}`,
          kind: 'weight-update',
          label: `${def.name}: save working weight ${st.weight > 0 ? st.weight : '—'} → ${loggedW}`,
        })
      }

      if (def.pushDay !== label) continue
      const top = entry.sets[0]
      const pushedTarget = st.topReps + 1
      if (top?.done && (top.reps ?? 0) >= pushedTarget) {
        const earned = earnedTopReps(st.topReps, top.reps)
        if (earned >= def.threshold) {
          proposals.push({
            id: `threshold:${entry.id}`,
            kind: 'accessory-threshold',
            label: `${def.name}: threshold hit — weight ${st.weight} → ${st.weight + st.increment}, top reps reset to ${def.resetTopReps}`,
          })
        } else {
          proposals.push({
            id: `push:${entry.id}`,
            kind: 'accessory-push',
            label: `${def.name}: top-set reps ${st.topReps} → ${earned} for the rest of the cycle`,
          })
        }
      }
    } else if (entry.kind === 'barbell') {
      const w = loggedWeightOf(entry)
      if (w === undefined || ambiguous(entry)) continue
      const stored = state.barbell[entry.id] ?? {}
      if (entry.type === 'S1') {
        // Store the wave's Week-1 base implied by what was lifted this week.
        const impliedBase = w - S1_WEEKLY_JUMP * (state.week - 1)
        if (stored.s1Base !== impliedBase) {
          proposals.push({
            id: `w:S1:${entry.id}`,
            kind: 'weight-update',
            label: `${entry.id}: S1 base ${stored.s1Base ?? '—'} → ${impliedBase} (matches the ${w} you logged in Week ${state.week})`,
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
      if (isCleanHoldSession(entry, label) && st.cleanStreak + 1 >= HOLD_CLEAN_SESSIONS_REQUIRED) {
        proposals.push({
          id: `hold:${entry.id}`,
          kind: 'hold-progress',
          label: `${def.name}: ${HOLD_CLEAN_SESSIONS_REQUIRED} clean sessions — every set +${HOLD_PROGRESS_INCREMENT}s (top set ${st.topSeconds} → ${st.topSeconds + HOLD_PROGRESS_INCREMENT})`,
        })
      }
    }
  }

  const next = advancePosition(state)
  if (next.monthRolled) {
    for (const lift of s1LiftsOf(state.block)) {
      const base = state.barbell[lift]?.s1Base
      if (base && base > 0) {
        proposals.push({
          id: `s1:${lift}`,
          kind: 's1-monthly-bump',
          label: `${lift}: S1 base ${base} → ${base + S1_MONTHLY_JUMP} for Month ${next.month} (monthly reset, §3.1)`,
        })
      }
    }
  }

  // A lift can fill several slots in one day; one proposal per change.
  const seen = new Set<string>()
  return proposals.filter((p) => {
    if (seen.has(p.id)) return false
    seen.add(p.id)
    return true
  })
}

function isCleanHoldSession(entry: LoggedExercise, label: DayLabel): boolean {
  const exemptable = label === 'THU' && entry.id === 'carries'
  return entry.sets.every((s) => s.done || (exemptable && s.gripFatigue))
}

// acceptedIds omitted = accept every proposal (used by tests; the UI always passes an explicit list).
export function completeDay(
  state: ProgramState,
  logged: LoggedExercise[],
  acceptedIds?: string[],
  ts = Date.now(),
): ProgramState {
  const label = currentDayLabel(state)
  const accepted = new Set(acceptedIds ?? proposeChanges(state, logged).map((p) => p.id))
  const next: ProgramState = structuredClone(state)

  const log: SessionLog = {
    ts,
    block: state.block,
    month: state.month,
    week: state.week,
    dayLabel: label,
    exercises: logged,
  }
  next.history.push(log)

  // Accessory double progression (§4.2) — only on the exercise's push day, only
  // if the logged top set met the pushed target, and only if the user accepted.
  for (const entry of logged) {
    if (entry.kind === 'accessory') {
      const def = accessoryDef(entry.id)
      const st = next.accessories[entry.id]
      if (!def || !st) continue
      if (def.pushDay !== label) continue
      // A logged weight the user chose to save (applied before the threshold
      // bump, which is computed from the stored weight).
      if (accepted.has(`w:${entry.id}`)) {
        const w = loggedWeightOf(entry)
        if (w !== undefined) st.weight = w
      }
      const top = entry.sets[0]
      const pushedTarget = st.topReps + 1
      if (top?.done && (top.reps ?? 0) >= pushedTarget) {
        const earned = earnedTopReps(st.topReps, top.reps)
        if (earned >= def.threshold) {
          if (accepted.has(`threshold:${entry.id}`)) {
            st.weight += st.increment
            st.topReps = def.resetTopReps
          }
        } else if (accepted.has(`push:${entry.id}`)) {
          st.topReps = earned
        }
      }
    } else if (entry.kind === 'barbell') {
      const w = loggedWeightOf(entry)
      if (w === undefined) continue
      const stored = next.barbell[entry.id] ?? (next.barbell[entry.id] = {})
      if (entry.type === 'S1' && accepted.has(`w:S1:${entry.id}`)) {
        stored.s1Base = w - S1_WEEKLY_JUMP * (state.week - 1)
      } else if (entry.type === 'S2' && accepted.has(`w:S2:${entry.id}`)) {
        stored.s2 = w
      } else if (entry.type === 'MAINT' && accepted.has(`w:MAINT:${entry.id}`)) {
        stored.maint = w
      }
    } else if (entry.kind === 'hold') {
      const st = next.holds[entry.id]
      if (!st) continue
      if (isCleanHoldSession(entry, label)) {
        // Streak counting is bookkeeping; the +5s itself needs acceptance. A
        // declined bump keeps the streak banked, so it is re-proposed on the
        // next clean session instead of being lost.
        st.cleanStreak += 1
        if (st.cleanStreak >= HOLD_CLEAN_SESSIONS_REQUIRED && accepted.has(`hold:${entry.id}`)) {
          st.topSeconds += HOLD_PROGRESS_INCREMENT
          st.cleanStreak = 0
        }
      } else {
        st.cleanStreak = 0
      }
    }
  }

  // Advance the sequence pointer. Nothing here reads the calendar.
  const pos = advancePosition(state)
  next.block = pos.block
  next.month = pos.month
  next.week = pos.week
  next.dayIx = pos.dayIx
  if (pos.monthRolled) {
    // Monthly reset (§3.1): next month Week 1 = prev Week 1 + 5 — per-lift, if accepted.
    for (const lift of s1LiftsOf(next.block)) {
      const w = next.barbell[lift]
      if (w?.s1Base && w.s1Base > 0 && accepted.has(`s1:${lift}`)) w.s1Base += S1_MONTHLY_JUMP
    }
  }
  return next
}

// ---------- FPP (§3.4) ----------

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
