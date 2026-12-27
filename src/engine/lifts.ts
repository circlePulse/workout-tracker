import { sessionTitle } from './position'
import { ACCESSORIES, BARBELL_EXERCISES, HOLDS } from './program'
import type { Series } from './trends'
import type { BlockId, LoggedSet, ProgramState, SessionLog } from './types'

/**
 * The history turned round: one lift at a time instead of one session at a time.
 * Progress asks "how is my bench going?", and the old Trends could only answer
 * for a block's focus lifts, while History meant reading every session for it.
 */

export type LiftKind = 'barbell' | 'accessory' | 'hold' | 'pull-ups'

/** One session's work on one lift. Only what was ticked. */
export interface LiftDay {
  ts: number
  title: string
  sets: LoggedSet[]
  /** Barbell only: the session's top set, where it had one, and its working weight. */
  top?: number
  working?: number
}

export interface LiftHistory {
  id: string
  name: string
  kind: LiftKind
  /** Oldest first, and never empty. */
  days: LiftDay[]
}

const PULL_UPS = 'pull-ups'
/** A weight that didn't move for one rep wasn't lifted, so it is never a best. */
const heaviest = (sets: LoggedSet[]) => Math.max(0, ...sets.map((s) => (s.reps === 0 ? 0 : s.weight ?? 0)))
const lastOf = <T>(items: T[]): T => items[items.length - 1]

function pullUpDays(state: ProgramState): LiftDay[] {
  const days: LiftDay[] = []
  // Singles have a log of their own, stamped with the session they were done in.
  const singles = new Map<number, number>()
  for (const { ts } of state.fppLog) singles.set(ts, (singles.get(ts) ?? 0) + 1)
  const ones = (n: number): LoggedSet[] => Array.from({ length: n }, () => ({ reps: 1, done: true }))
  for (const s of state.history) {
    const rungs = s.exercises.filter((e) => e.kind === 'fpp').flatMap((e) => e.sets.filter((x) => x.done))
    const sets = [...rungs, ...ones(singles.get(s.ts) ?? 0)]
    singles.delete(s.ts)
    if (sets.length) days.push({ ts: s.ts, title: sessionTitle(s), sets })
  }
  // Older singles were logged one at a time, outside any session.
  const loose = new Map<string, LiftDay>()
  for (const [ts, n] of singles) {
    const key = new Date(ts).toDateString()
    const day = loose.get(key) ?? { ts, title: 'Pull-ups', sets: [] }
    loose.set(key, { ...day, sets: [...day.sets, ...ones(n)] })
  }
  return [...days, ...loose.values()].sort((a, b) => a.ts - b.ts)
}

/** Every lift that has been done at least once, in the program's own order. */
export function liftHistories(state: ProgramState): LiftHistory[] {
  const found = new Map<string, LiftHistory>()
  const names = new Map<string, string>([...ACCESSORIES, ...HOLDS].map((d) => [d.id, d.name]))
  for (const session of state.history) {
    const today = new Map<string, { kind: LiftKind; entries: { type?: string; sets: LoggedSet[] }[] }>()
    for (const e of session.exercises) {
      const sets = e.sets.filter((s) => s.done)
      if (e.kind === 'fpp' || !sets.length) continue
      const at = today.get(e.id) ?? { kind: e.kind, entries: [] }
      at.entries.push({ type: e.type, sets })
      today.set(e.id, at)
    }
    for (const [id, { kind, entries }] of today) {
      const day: LiftDay = { ts: session.ts, title: sessionTitle(session), sets: entries.flatMap((e) => e.sets) }
      if (kind === 'barbell') {
        // A heavy triple before back-off eights is a top set too, whatever the program calls it.
        const lifted = entries.filter((e) => heaviest(e.sets) > 0)
        const loads = lifted.map((e) => heaviest(e.sets))
        const [high, low] = [Math.max(...loads), Math.min(...loads)]
        if (lifted.length) {
          if (high > low || lifted.every((e) => e.type === 'S1')) day.top = high
          if (high > low || day.top === undefined) day.working = low
        }
      }
      const lift = found.get(id) ?? { id, name: names.get(id) ?? id, kind, days: [] }
      lift.days.push(day)
      found.set(id, lift)
    }
  }
  const order = [...BARBELL_EXERCISES, ...ACCESSORIES.map((a) => a.id), ...HOLDS.map((h) => h.id)]
  const place = (id: string) => (order.includes(id) ? order.indexOf(id) : order.length)
  const lifts = [...found.values()].sort((a, b) => place(a.id) - place(b.id))
  const pulls = pullUpDays(state)
  return pulls.length ? [...lifts, { id: PULL_UPS, name: 'Pull-ups', kind: 'pull-ups', days: pulls }] : lifts
}

const total = (day: LiftDay) => day.sets.reduce((n, s) => n + (s.reps ?? 0), 0)

/** The number a lift is followed by, apart from the barbell, which has two. */
function valueOf(kind: LiftKind, day: LiftDay): number {
  if (kind === 'hold') return Math.max(...day.sets.map((s) => s.seconds ?? 0))
  if (kind === 'pull-ups') return total(day)
  // At the day's heaviest weight, because some lifts open with a light feeler.
  const weight = heaviest(day.sets)
  return day.sets.find((s) => (s.weight ?? 0) === weight)?.reps ?? 0
}

export function unitOf(kind: LiftKind): string {
  return kind === 'barbell' ? 'lb' : kind === 'hold' ? 'sec' : 'reps'
}

/**
 * The lines on a lift's chart. A dumbbell lift gets a new one at each weight:
 * its reps start again when the weight goes up, and one line through that drew
 * the best day of the month as a fall.
 */
export function liftSeries({ kind, days }: LiftHistory): Series[] {
  const unit = unitOf(kind)
  if (kind === 'barbell') {
    const line = (id: 'top' | 'working', label: string): Series => ({
      id,
      label,
      unit,
      points: days.flatMap((d) => (d[id] === undefined ? [] : [{ t: d.ts, v: d[id] }])),
    })
    return [line('top', 'Top set'), line('working', 'Working sets')].filter((s) => s.points.length)
  }
  if (kind !== 'accessory') {
    return [{ id: 'all', label: kind === 'hold' ? 'Longest set' : 'Total', unit, points: days.map((d) => ({ t: d.ts, v: valueOf(kind, d) })) }]
  }
  const runs: Series[] = []
  let at: number | undefined
  for (const d of days) {
    const weight = heaviest(d.sets)
    if (weight !== at) runs.push({ id: `${runs.length}`, label: weight ? `${weight} lb` : '', unit, points: [] })
    at = weight
    lastOf(runs).points.push({ t: d.ts, v: valueOf(kind, d) })
  }
  return runs
}

/** Sets as they'd be said: "225 × 2 · 205 × 4, 3 sets", or "25 × 14, 13, 12". */
export function setsText(sets: LoggedSet[]): string {
  if (sets.some((s) => s.seconds !== undefined)) return `${sets.map((s) => s.seconds ?? 0).join(', ')} sec`
  const groups: { weight: number; reps: number[] }[] = []
  for (const s of sets) {
    const at = groups[groups.length - 1]
    if (at && at.weight === (s.weight ?? 0)) at.reps.push(s.reps ?? 0)
    else groups.push({ weight: s.weight ?? 0, reps: [s.reps ?? 0] })
  }
  return groups
    .map(({ weight, reps }) => {
      const same = reps.length > 1 && reps.every((r) => r === reps[0])
      const said = same ? `${reps[0]}, ${reps.length} sets` : reps.join(', ')
      return weight ? `${weight} × ${said}` : said
    })
    .join(' · ')
}

/** The last time, in the few characters a list has room for. */
export function latestText({ kind, days }: LiftHistory): string {
  const day = lastOf(days)
  if (kind === 'hold' || kind === 'pull-ups') return `${valueOf(kind, day)} ${unitOf(kind)}`
  const weight = heaviest(day.sets)
  const reps = valueOf('accessory', day)
  return weight ? `${weight} × ${reps}` : `${reps} reps`
}

/** The best day so far, and how far that is from the first one. */
export function bestOf({ kind, days }: LiftHistory): { text: string; ts: number; gain: string | null } {
  // Heavier always beats more reps, and the earliest of equals is when it was reached.
  const rank = (d: LiftDay) => (kind === 'barbell' || kind === 'accessory' ? heaviest(d.sets) * 1000 : 0) + (kind === 'barbell' ? 0 : valueOf(kind, d))
  const best = days.reduce((a, b) => (rank(b) > rank(a) ? b : a))
  const unit = unitOf(kind)
  const [was, now] = [heaviest(days[0].sets), heaviest(best.sets)]
  if (kind === 'barbell') return { text: `${now} lb`, ts: best.ts, gain: now > was ? `+${now - was} lb` : null }
  const reps = valueOf(kind, best)
  const more = reps - valueOf(kind, days[0])
  if (kind === 'accessory' && now) {
    return { text: `${now} × ${reps}`, ts: best.ts, gain: now > was ? `+${now - was} lb` : more > 0 ? `+${more} reps` : null }
  }
  return { text: `${reps} ${unit}`, ts: best.ts, gain: more > 0 ? `+${more} ${unit}` : null }
}

/** Sessions by the program week they belonged to, newest week first, newest session first. */
export function sessionsByWeek(
  history: SessionLog[],
): { key: string; block: BlockId; month: number; week: number; sessions: SessionLog[] }[] {
  const weeks: { key: string; block: BlockId; month: number; week: number; sessions: SessionLog[] }[] = []
  for (const s of [...history].reverse()) {
    const at = weeks[weeks.length - 1]
    if (at && at.block === s.block && at.month === s.month && at.week === s.week) at.sessions.push(s)
    else weeks.push({ key: `${s.ts}`, block: s.block, month: s.month, week: s.week, sessions: [s] })
  }
  return weeks
}
