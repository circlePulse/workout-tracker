import {
  BLOCKS,
  DAY_SEQUENCE,
  MONTHLY_RAISE_MAX,
  S1_WEEKLY_JUMP,
  barbellDayFor,
  hasMultipleSchemes,
  s1LiftsOf,
  slotKeyFor,
} from './program'
import type { Position } from './position'
import type { Proposal } from './proposals'
import type {
  BarbellWeights,
  BlockId,
  ChangeEffect,
  DayLabel,
  LoggedExercise,
  Outcome,
  PendingChange,
  ProgramState,
  SessionLog,
  SetType,
} from './types'

/**
 * How the barbell lifts move. docs/program.md has the rules in words.
 *
 * Until this, nothing read whether the reps were made: the top set climbed and
 * was raised every month regardless, and the working sets never moved at all.
 */

/** A weight as the finish screen says it. */
export const lb = (w: number | undefined): string => (w ? `${w} lb` : 'Not set')

// ---------- how big a jump ----------

/**
 * What a wave adds each week, from its Week 1 weight. Four weeks are meant to go
 * from RPE 6 to 9, about 8.5% of a max. A flat 5 overshot that on a light press
 * and fell well short of it on a heavy deadlift. These never climb past it.
 */
export function stepFor(base: number): number {
  return base < 150 ? 2.5 : base < 300 ? S1_WEEKLY_JUMP : 10
}

export function s1StepOf(w: BarbellWeights): number {
  return w.s1Step ?? (w.s1Base ? stepFor(w.s1Base) : S1_WEEKLY_JUMP)
}

/** A month's raise. Capped, or a heavy lift's 10 would come round every month as well as every week. */
function raiseFor(weight: number): number {
  return Math.min(MONTHLY_RAISE_MAX, stepFor(weight))
}

// ---------- how a lift went ----------

/** `near` is the weight asked for, with any others that count as it. Empty when none was known. */
export function outcomeOf(entry: LoggedExercise, reps: number, near: number[]): Outcome {
  const low = near.length ? Math.min(...near) : 0
  const high = near.length ? Math.max(...near) : Infinity
  const done = entry.sets.filter((s) => s.done)
  if (!done.length) return 'skipped'
  const short = done.filter((s) => (s.reps ?? reps) < reps)
  const at = (w: number | undefined) => w === undefined || (w >= low && w <= high)
  if (short.some((s) => at(s.weight))) return 'missed'
  if (done.length < entry.sets.length) return 'partial'
  if (done.some((s) => s.weight !== undefined && s.weight < low)) return 'light'
  return short.length ? 'partial' : 'made'
}

/**
 * The reps a logged lift was meant to get. Older sessions didn't record it, so
 * it is read off the program: the nth entry of a lift in a role is its nth slot.
 */
export function slotTargetOf(
  block: BlockId,
  label: DayLabel,
  exercises: LoggedExercise[],
  index: number,
): number | undefined {
  const entry = exercises[index]
  if (entry.plannedReps !== undefined) return entry.plannedReps
  const same = (e: { id: string; type?: SetType }) => e.id === entry.id && e.type === entry.type
  const nth = exercises.slice(0, index).filter(same).length
  const slots = barbellDayFor(block, label)?.slots.filter((s) => same({ id: s.exercise, type: s.type })) ?? []
  // Logged on its own, a lift with several slots can only be told by its reps.
  const alone = exercises.filter(same).length < slots.length
  return alone ? slots.find((s) => s.reps === entry.sets[0]?.reps)?.reps ?? slots[0]?.reps : slots[nth]?.reps
}

/** One stored weight: a lift in a role, and its rep scheme where the role has several. */
interface Slot {
  exercise: string
  type: SetType
  reps: number
  slotKey?: string
}

function slotOf(block: BlockId, exercise: string, type: SetType, reps: number): Slot {
  return hasMultipleSchemes(block, exercise, type)
    ? { exercise, type, reps, slotKey: slotKeyFor(type, reps) }
    : { exercise, type, reps }
}

interface Judged {
  week: number
  outcome: Outcome
  weight?: number
}

function readSlot(session: Pick<SessionLog, 'block' | 'week' | 'dayLabel' | 'exercises'>, slot: Slot): Judged[] {
  return session.exercises.flatMap((entry, i) => {
    if (entry.kind !== 'barbell' || entry.id !== slot.exercise || entry.type !== slot.type) return []
    const reps = slotTargetOf(session.block, session.dayLabel, session.exercises, i)
    if (reps === undefined || (slot.slotKey && reps !== slot.reps)) return []
    const outcome = entry.outcome ?? outcomeOf(entry, reps, [])
    return [{ week: session.week, outcome, weight: entry.sets.find((s) => s.done)?.weight }]
  })
}

// ---------- queued changes to the same number ----------

export function sameField(a: ChangeEffect, b: ChangeEffect): boolean {
  if (a.target !== 'barbell' || b.target !== 'barbell' || a.id !== b.id || a.field !== b.field) return false
  return a.field !== 'slot' || b.field !== 'slot' || a.slotKey === b.slotKey
}

/** Whether a queued change lands as today's session finishes. */
export function dueNext(state: ProgramState, c: PendingChange, next: Position): boolean {
  const { due } = c
  return (
    c.dueSeq <= (state.seq ?? 0) + 1 ||
    (due.block === next.block && due.month === next.month && due.week === next.week && due.dayIx === next.dayIx)
  )
}

// ---------- what a session earns ----------

/**
 * What today's barbell work changes, given how each lift went. `notes` say what
 * the proposals can't: a raise that wasn't earned would otherwise just be absent.
 */
export function barbellProposals(
  state: ProgramState,
  today: LoggedExercise[],
  next: Position & { monthRolled: boolean; blockSwitched: boolean },
): { proposals: Proposal[]; notes: string[] } {
  const proposals: Proposal[] = []
  const notes: string[] = []
  const { block, week } = state
  const label = DAY_SEQUENCE[state.dayIx]
  const now = { block, week, dayLabel: label, exercises: today }
  const lifted = state.history.filter((h) => !h.pullUpsOnly)

  const effectFor = (slot: Slot, value: number): ChangeEffect =>
    slot.slotKey
      ? { target: 'barbell', id: slot.exercise, field: 'slot', slotKey: slot.slotKey, value }
      : { target: 'barbell', id: slot.exercise, field: slot.type, value }
  // The number that will be in force next session, counting a change queued for it.
  const weightOf = (slot: Slot): number | undefined => {
    const probe = effectFor(slot, 0)
    const queued = (state.pending ?? []).find((c) => sameField(c.effect, probe) && dueNext(state, c, next))
    if (queued?.effect.target === 'barbell') return queued.effect.value
    const w = state.barbell[slot.exercise] ?? {}
    if (slot.type === 'S1') return w.s1Base
    return (slot.slotKey && w.slots?.[slot.slotKey]) || (slot.type === 'S2' ? w.s2 : w.maint)
  }
  const nameOf = (slot: Slot) =>
    slot.type === 'S1'
      ? `${slot.exercise} top set`
      : `${slot.exercise}${slot.slotKey ? ` ×${slot.reps}` : ''}${slot.type === 'S2' ? ' working sets' : ''}`

  // ---- missed reps
  today.forEach((entry, i) => {
    if (entry.kind !== 'barbell' || !entry.type) return
    const reps = slotTargetOf(block, label, today, i)
    if (reps === undefined) return
    const slot = slotOf(block, entry.id, entry.type, reps)
    const weight = weightOf(slot)
    if (slot.type === 'S1') {
      if (week === 4) return
      const step = s1StepOf(state.barbell[entry.id] ?? {})
      const did = entry.sets.find((s) => s.done)
      const lightAndShort = entry.outcome === 'light' && (did?.reps ?? reps) < reps
      // Short at a lighter weight than asked: that weight is the one to come down from.
      const from = lightAndShort || !weight ? (did?.weight ?? 0) - step * (week - 1) : weight
      if (entry.outcome !== 'missed' && !lightAndShort) return
      const base = from - 2 * step
      if (base <= 0) return
      // Two jumps off the base puts next week one jump under what was missed.
      proposals.push({
        id: `miss:S1:${entry.id}`,
        kind: 'barbell-miss',
        label: `${entry.id}: top set missed — S1 base ${weight ?? '—'} → ${base}, so next week is ${base + step * week}`,
        change: {
          name: nameOf(slot),
          from: lb(from + step * (week - 1)),
          to: lb(base + step * week),
          note: 'Today’s set was missed',
        },
        effect: effectFor(slot, base),
      })
      return
    }
    // One bad day is a bad day. Two running, at the same weight, is the weight.
    if (entry.outcome !== 'missed' || !weight) return
    const before = [...lifted]
      .reverse()
      .filter((h) => h.block === block)
      .flatMap((h) => readSlot(h, slot))
      .find((r) => r.outcome !== 'skipped')
    if (before?.outcome !== 'missed' || before.weight !== entry.sets.find((s) => s.done)?.weight) return
    const lower = weight - raiseFor(weight)
    proposals.push({
      id: `miss:${slot.slotKey ?? slot.type}:${entry.id}`,
      kind: 'barbell-miss',
      label: `${nameOf(slot)}: missed two sessions running — ${weight} → ${lower}`,
      change: { name: nameOf(slot), from: lb(weight), to: lb(lower), note: 'Missed two sessions running' },
      effect: effectFor(slot, lower),
    })
  })

  // ---- a month's end
  const sizeJump = (lift: string, base: number) => {
    const step = s1StepOf(state.barbell[lift] ?? {})
    const better = stepFor(base)
    if (better === step) return
    proposals.push({
      id: `step:${lift}`,
      kind: 's1-step',
      label: `${lift}: weekly jump ${step} → ${better} lb, to suit its weight`,
      change: { name: `${lift} weekly jump`, from: lb(step), to: lb(better), note: 'To suit its weight' },
      effect: { target: 'barbell', id: lift, field: 'step', value: better },
    })
  }

  if (next.monthRolled) {
    const slots = new Map<string, Slot>()
    for (const day of BLOCKS[block]) {
      for (const s of day.slots) {
        if (s.type === 'MAINT') continue
        const slot = slotOf(block, s.exercise, s.type, s.reps)
        slots.set(`${s.exercise}:${slot.slotKey ?? s.type}`, slot)
      }
    }
    // This month's sessions run back from the end of the history until it changes.
    const sessions: Pick<SessionLog, 'block' | 'week' | 'dayLabel' | 'exercises'>[] = [now]
    for (let i = lifted.length - 1; i >= 0; i--) {
      if (lifted[i].block !== block || lifted[i].month !== state.month) break
      sessions.unshift(lifted[i])
    }

    const held: string[] = []
    for (const slot of slots.values()) {
      const weight = weightOf(slot)
      if (!weight) continue
      const results = sessions.flatMap((h) => readSlot(h, slot))
      if (slot.type === 'S1') {
        const last = results.filter((r) => r.week === 4 && r.outcome !== 'skipped').at(-1)
        const earned = last?.outcome === 'made'
        const to = earned ? weight + raiseFor(weight) : weight
        if (earned) {
          proposals.push({
            id: `s1:${slot.exercise}`,
            kind: 's1-monthly-bump',
            label: `${slot.exercise}: S1 base ${weight} → ${to} for Month ${next.month} (monthly reset)`,
            change: { name: nameOf(slot), from: lb(weight), to: lb(to), note: `Week 1 of Month ${next.month}` },
            effect: effectFor(slot, to),
          })
        } else held.push(nameOf(slot))
        sizeJump(slot.exercise, to)
        continue
      }
      // Three weeks of it, so that joining a month at its end earns nothing.
      const earned = results.every((r) => r.outcome === 'made') && new Set(results.map((r) => r.week)).size >= 3
      if (!earned) {
        held.push(nameOf(slot))
        continue
      }
      const to = weight + raiseFor(weight)
      // Fours at the Week 1 top weight are already about RPE 8.
      const base = s1LiftsOf(block).includes(slot.exercise) ? state.barbell[slot.exercise]?.s1Base : undefined
      if (base && to > base) continue
      proposals.push({
        id: `raise:${slot.slotKey ?? slot.type}:${slot.exercise}`,
        kind: 's2-monthly-raise',
        label: `${nameOf(slot)}: every rep made this month — ${weight} → ${to}`,
        change: { name: nameOf(slot), from: lb(weight), to: lb(to), note: 'Every rep made this month' },
        effect: effectFor(slot, to),
      })
    }
    if (held.length) {
      notes.push(
        `Staying at the same weight next month: ${held.join(', ')}. A top set goes up when Week 4's is made, and working sets when every rep of the month is.`,
      )
    }
  }

  if (next.blockSwitched) {
    const lifts = s1LiftsOf(next.block)
    const blank = lifts.filter((lift) => !state.barbell[lift]?.s1Base)
    for (const lift of lifts) {
      const base = state.barbell[lift]?.s1Base
      if (base) sizeJump(lift, base)
    }
    if (blank.length) {
      notes.push(`Block ${next.block} has no top-set weight yet for ${blank.join(', ')}. Add them in Settings before you start it.`)
    }
  }

  return { proposals, notes }
}
