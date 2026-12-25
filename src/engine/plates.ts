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

export function fitDumbbell(eq: Equipment, ideal: number): Fit {
  return fitTo(eq.dumbbells, ideal)
}

/** Why a barbell weight can't be made, and the one pair that would fix it, if one would. */
export function whyNot(eq: Equipment, weight: number): { text: string; missing?: number; have?: boolean } {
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

/** "25s", "2 pairs of 10s and 5s" — each side matches, so a plate a side is a pair. */
function nameThem(plates: number[]): string {
  const parts: string[] = []
  for (const size of PLATE_SIZES) {
    const n = plates.filter((p) => p === size).length
    if (n === 1) parts.push(`the ${size}s`)
    else if (n > 1) parts.push(`${n} pairs of ${size}s`)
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
  for (const p of to) {
    const at = off.indexOf(p)
    if (at >= 0) off.splice(at, 1)
    else on.push(p)
  }
  if (on.length === 0 && off.length === 0) return { on, off, kind: 'same', text: 'leave the bar as it is' }
  if (off.length === 0) return { on, off, kind: 'on', text: `put on ${nameThem(on)}` }
  if (on.length === 0) return { on, off, kind: 'off', text: `take off ${nameThem(off)}` }
  return { on, off, kind: 'swap', text: `swap ${nameThem(off)} for ${nameThem(on)}` }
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
