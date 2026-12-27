import type { Equipment } from './types'

/**
 * What the weights you own can make, and what to put on the bar to make it.
 *
 * Everything here is worked out from the equipment list and a number; none of
 * it is stored. No equipment entered means none of it applies, and the program
 * behaves exactly as it did before this existed.
 */

/** The plates Settings asks about, heaviest first — the order they go on. */
export const PLATE_SIZES = [45, 35, 25, 10, 5, 2.5]

export const BAR_SIZES = [45, 35]

/** The dumbbells Settings offers. Any other size can be typed in beside them. */
export const DUMBBELL_SIZES = [5, 10, 15, 20, 25, 30, 35, 40, 45, 50]

export const MAX_PAIRS = 9

export function emptyEquipment(): Equipment {
  return { bar: 45, pairs: {}, dumbbells: [] }
}

const pairsOf = (eq: Equipment, size: number): number => eq.pairs[String(size)] ?? 0

/** One side's worth of every plate owned. */
const sideTotal = (eq: Equipment): number => PLATE_SIZES.reduce((t, s) => t + s * pairsOf(eq, s), 0)

/**
 * Whether barbell weights can be worked out at all. A list with no plates in it
 * is one that hasn't been filled in, not a gym with an empty bar: taking it
 * literally would round every lift in the program down to the bar.
 */
export function hasPlates(eq: Equipment | undefined): eq is Equipment {
  return !!eq && eq.bar > 0 && sideTotal(eq) > 0
}

export function hasDumbbells(eq: Equipment | undefined): eq is Equipment {
  return !!eq && eq.dumbbells.length > 0
}

export function maxBarbell(eq: Equipment): number {
  return eq.bar + 2 * sideTotal(eq)
}

/** The smallest gap between two weights this set of plates can make. */
export function barbellStep(eq: Equipment): number {
  const totals = [...sideLoads(eq).keys()].sort((a, b) => a - b)
  let gap = Infinity
  for (let i = 1; i < totals.length; i++) gap = Math.min(gap, totals[i] - totals[i - 1])
  return Number.isFinite(gap) ? gap * 2 : 0
}

/** True when `a` is the better way to make the same total: fewer plates, then bigger ones first. */
function neater(a: number[], b: number[]): boolean {
  if (a.length !== b.length) return a.length < b.length
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] > b[i]
  return false
}

const cache = new WeakMap<Equipment, Map<number, number[]>>()

/**
 * Every total one side of the bar can hold, with the plates that make it.
 *
 * Worked out in full rather than by taking the biggest plate that fits, because
 * the counts are limited: with one pair of 25s and three of 10s, 30 a side is
 * three 10s, and reaching for the 25 first finds nothing.
 */
function sideLoads(eq: Equipment): Map<number, number[]> {
  const known = cache.get(eq)
  if (known) return known
  let loads = new Map<number, number[]>([[0, []]])
  for (const size of PLATE_SIZES) {
    const next = new Map(loads)
    for (const [total, plates] of loads) {
      for (let n = 1; n <= pairsOf(eq, size); n++) {
        const sum = total + size * n
        const candidate = [...plates, ...Array<number>(n).fill(size)]
        const current = next.get(sum)
        if (!current || neater(candidate, current)) next.set(sum, candidate)
      }
    }
    loads = next
  }
  cache.set(eq, loads)
  return loads
}

/** The plates for one side, inside out, or null when the weight can't be made. */
export function platesFor(eq: Equipment, weight: number): number[] | null {
  return sideLoads(eq).get((weight - eq.bar) / 2) ?? null
}

export interface Fit {
  /** The weight to use: the one asked for, or the closest that can be made. */
  weight: number
  /** The nearest makeable weights either side, when the one asked for isn't one. */
  options: number[]
}

/** Closest of the available weights. A tie goes to the lighter one. */
function fitTo(available: number[], ideal: number): Fit {
  if (available.includes(ideal)) return { weight: ideal, options: [] }
  const below = available.filter((w) => w < ideal).reduce<number | undefined>((a, b) => (a === undefined || b > a ? b : a), undefined)
  const above = available.filter((w) => w > ideal).reduce<number | undefined>((a, b) => (a === undefined || b < a ? b : a), undefined)
  const options = [below, above].filter((w): w is number => w !== undefined)
  if (options.length < 2) return { weight: options[0] ?? ideal, options }
  return { weight: options[1] - ideal < ideal - options[0] ? options[1] : options[0], options }
}

export function fitBarbell(eq: Equipment, ideal: number): Fit {
  return fitTo([...sideLoads(eq).keys()].map((side) => eq.bar + 2 * side), ideal)
}

// ---------- two bars at once ----------

const secondBars = new WeakMap<Equipment, Equipment>()

/** The same plates on the second bar. Remembered, so its loads are only worked out once. */
export function onSecondBar(eq: Equipment): Equipment {
  let other = secondBars.get(eq)
  if (!other) {
    other = { ...eq, bar: eq.bar2 ?? eq.bar }
    secondBars.set(eq, other)
  }
  return other
}

/** A weight on a particular bar. */
export interface Load {
  eq: Equipment
  weight: number
}

/**
 * The plates for each side of two bars loaded at the same time from one set of
 * plates, or null when there aren't enough for both. Uses as few plates as it
 * can, then bigger ones first, like a single bar.
 */
export function platesForBoth(a: Load, b: Load): [number[], number[]] | null {
  type Split = { count: number; a: number[]; b: number[] }
  const seen = new Map<string, Split | null>()
  const split = (ix: number, restA: number, restB: number): Split | null => {
    if (restA < 0 || restB < 0) return null
    if (restA === 0 && restB === 0) return { count: 0, a: [], b: [] }
    if (ix === PLATE_SIZES.length) return null
    const key = `${ix}|${restA}|${restB}`
    const known = seen.get(key)
    if (known !== undefined) return known
    const size = PLATE_SIZES[ix]
    const have = pairsOf(a.eq, size)
    let best: Split | null = null
    for (let i = Math.min(have, Math.floor(restA / size)); i >= 0; i--) {
      for (let j = Math.min(have - i, Math.floor(restB / size)); j >= 0; j--) {
        const rest = split(ix + 1, restA - i * size, restB - j * size)
        if (!rest || (best && i + j + rest.count >= best.count)) continue
        best = {
          count: i + j + rest.count,
          a: [...Array<number>(i).fill(size), ...rest.a],
          b: [...Array<number>(j).fill(size), ...rest.b],
        }
      }
    }
    seen.set(key, best)
    return best
  }
  const found = split(0, (a.weight - a.eq.bar) / 2, (b.weight - b.eq.bar) / 2)
  return found && [found.a, found.b]
}

/** Whether two loads, exactly as drawn, can be on two bars together. */
export function shareable(eq: Equipment, a: number[], b: number[]): boolean {
  return PLATE_SIZES.every((s) => [...a, ...b].filter((p) => p === s).length <= pairsOf(eq, s))
}

const totalsOn = (eq: Equipment): number[] => [...sideLoads(eq).keys()].map((side) => eq.bar + 2 * side)

/**
 * The closest two weights that can be on two bars at the same time. Closest
 * overall: the least total distance from what was asked, then the lighter pair.
 */
export function fitBoth(a: Load, b: Load): [number, number] {
  const near = ({ eq, weight }: Load) =>
    totalsOn(eq)
      .map((w) => ({ w, off: Math.abs(w - weight) }))
      .sort((x, y) => x.off - y.off || x.w - y.w)
      .slice(0, 60)
  const most = sideTotal(a.eq)
  const [as, bs] = [near(a), near(b)]
  const tries = as
    .flatMap((x) => bs.map((y) => ({ a: x.w, b: y.w, off: x.off + y.off })))
    .filter((t) => (t.a - a.eq.bar + t.b - b.eq.bar) / 2 <= most)
    .sort((x, y) => x.off - y.off || x.a + x.b - y.a - y.b)
  const hit = tries.find((t) => platesForBoth({ eq: a.eq, weight: t.a }, { eq: b.eq, weight: t.b }))
  return hit ? [hit.a, hit.b] : [a.eq.bar, b.eq.bar]
}

/**
 * What one bar can hold: the plates for a weight, the nearest weights either
 * side of one it can't make, and why it can't. On its own, or beside another
 * bar that is loaded from the same plates at the time.
 *
 * Two bars can often be split up more than one way. `second` says this is the
 * later of the two, so that both sides ask the same question and get halves of
 * the same answer, rather than each claiming the 45s.
 */
export interface Loader {
  bar: number
  plates: (weight: number) => number[] | null
  options: (weight: number) => number[]
  /** The next weight up or down that can be made, or null at either end. */
  next: (weight: number, dir: 1 | -1) => number | null
  why: (weight: number) => WhyNot
}

export function loaderFor(eq: Equipment, beside?: Load, second = false): Loader {
  const nextOf = (plates: Loader['plates']): Loader['next'] => (w, dir) => {
    const totals = totalsOn(eq).sort((x, y) => (x - y) * dir)
    return totals.find((t) => (t - w) * dir > 0 && plates(t)) ?? null
  }
  // An unloadable weight on the other bar says nothing about this one.
  if (!beside || platesFor(beside.eq, beside.weight) === null) {
    return {
      bar: eq.bar,
      plates: (w) => platesFor(eq, w),
      options: (w) => fitBarbell(eq, w).options,
      next: nextOf((w) => platesFor(eq, w)),
      why: (w) => whyNot(eq, w),
    }
  }
  const plates = (w: number) =>
    (second ? platesForBoth(beside, { eq, weight: w })?.[1] : platesForBoth({ eq, weight: w }, beside)?.[0]) ?? null
  const next = nextOf(plates)
  return {
    bar: eq.bar,
    plates,
    options: (w) => (plates(w) ? [] : [next(w, -1), next(w, 1)].filter((t): t is number => t !== null)),
    next,
    why: (w) => {
      if (platesFor(eq, w) === null) return whyNot(eq, w)
      for (const size of [...PLATE_SIZES].reverse()) {
        const more = (e: Equipment) => ({ ...e, pairs: { ...e.pairs, [String(size)]: pairsOf(e, size) + 1 } })
        if (!platesForBoth({ eq: more(eq), weight: w }, { eq: more(beside.eq), weight: beside.weight })) continue
        return {
          text: `With ${beside.weight} on the other bar, ${w} needs another pair of ${size}s.`,
          missing: size,
          have: true,
        }
      }
      return { text: `There aren't enough plates for ${w} with ${beside.weight} on the other bar.` }
    },
  }
}

// ---------- dumbbells ----------

export function fitDumbbell(eq: Equipment, ideal: number): Fit {
  return fitTo(eq.dumbbells, ideal)
}

export interface WhyNot {
  text: string
  /** The plate that would fix it, when one more pair would. */
  missing?: number
  /** Whether there are already some of that plate. */
  have?: boolean
}

/** Why a barbell weight can't be made, and the one pair that would fix it, if one would. */
export function whyNot(eq: Equipment, weight: number): WhyNot {
  if (weight < eq.bar) return { text: `${weight} is lighter than your ${eq.bar} lb bar.` }
  if (weight > maxBarbell(eq)) return { text: `${weight} is more than your plates add up to.` }
  for (const size of [...PLATE_SIZES].reverse()) {
    const have = pairsOf(eq, size)
    const withOne = { ...eq, pairs: { ...eq.pairs, [String(size)]: have + 1 } }
    if (platesFor(withOne, weight) === null) continue
    return have === 0
      ? { text: `${weight} needs a ${size} on each side, and you don't have any.`, missing: size, have: false }
      : { text: `${weight} needs one more pair of ${size}s than you have.`, missing: size, have: true }
  }
  return { text: `Your plates can't make ${weight} exactly.` }
}

/**
 * "the 25s", "2 pairs of 10s and the 5s" — each side matches, so a plate a side
 * is a pair. When more of the same plate stays on the bar, "the 45s" would sound
 * like all of them, so it is "one pair of 45s" coming off or "another" going on.
 */
function nameThem(plates: number[], staying: number[], single: 'one' | 'another'): string {
  const parts: string[] = []
  for (const size of PLATE_SIZES) {
    const n = plates.filter((p) => p === size).length
    if (n === 1) parts.push(staying.includes(size) ? `${single} pair of ${size}s` : `the ${size}s`)
    else if (n > 1) parts.push(`${n} ${staying.includes(size) && single === 'another' ? 'more ' : ''}pairs of ${size}s`)
  }
  return parts.length < 2 ? (parts[0] ?? '') : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`
}

export interface PlateChange {
  on: number[]
  off: number[]
  kind: 'same' | 'on' | 'off' | 'swap'
  text: string
}

/** What to do to a loaded bar to get it to the next weight. */
export function plateChange(from: number[], to: number[]): PlateChange {
  const off = [...from]
  const on: number[] = []
  const staying: number[] = []
  for (const p of to) {
    const at = off.indexOf(p)
    if (at >= 0) staying.push(...off.splice(at, 1))
    else on.push(p)
  }
  const [putOn, takeOff] = [nameThem(on, staying, 'another'), nameThem(off, staying, 'one')]
  if (on.length === 0 && off.length === 0) return { on, off, kind: 'same', text: 'leave the bar as it is' }
  if (off.length === 0) return { on, off, kind: 'on', text: `put on ${putOn}` }
  if (on.length === 0) return { on, off, kind: 'off', text: `take off ${takeOff}` }
  return { on, off, kind: 'swap', text: `swap ${takeOff} for ${putOn}` }
}

/**
 * The dumbbell a weight jump would go to: the next one owned at or past the
 * usual step, or failing that the heaviest there is. Null when there is nothing
 * heavier, which is when reps have to do the climbing instead.
 */
export function nextDumbbell(eq: Equipment, weight: number, increment: number): number | null {
  const heavier = eq.dumbbells.filter((d) => d > weight).sort((a, b) => a - b)
  if (heavier.length === 0) return null
  return heavier.find((d) => d >= weight + increment) ?? heavier[heavier.length - 1]
}
