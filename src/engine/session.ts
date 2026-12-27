import {
  fitDumbbell,
  hasDumbbells,
  hasPlates,
  loaderFor,
  plateChange,
  platesFor,
  shareable,
  type Loader,
} from './plates'
import { activePairs, barOf, equipmentOn, isBarbellPair, isTopSet, supersetColumns, type Step } from './superset'
import type { LoggedExercise, PrescribedExercise, ProgramState } from './types'

/**
 * A session as it is worked through rather than as it is written down: lifts
 * instead of slots, the order their sets come in, and what is on each bar when
 * they do. Worked out from the prescription and the boxes; none of it is stored.
 */

/**
 * One lift with all its sets in order. The program lists a top set and its
 * working sets as two exercises, which is right for progression and beside the
 * point when you're standing at the bar.
 */
export interface Lift {
  id: string
  name: string
  kind: PrescribedExercise['kind']
  steps: Step[]
}

/** One lift, or two that alternate, with the one that starts first. */
export type Block = Lift[]

export const stepKey = (s: Step): string => `${s.exIx}.${s.setIx}`

export function blocksFor(state: ProgramState, exercises: PrescribedExercise[]): Block[] {
  const pairs = activePairs(state, exercises)
  const lift = (id: string, steps?: Step[]): Lift => {
    const { name, kind } = exercises.find((ex) => ex.id === id)!
    return {
      id,
      name,
      kind,
      steps:
        steps ??
        exercises.flatMap((ex, exIx) =>
          ex.id === id ? ex.sets.map((_, setIx) => ({ exIx, setIx, top: isTopSet(exercises, exIx) })) : [],
        ),
    }
  }
  const placed = new Set<string>()
  const blocks: Block[] = []
  for (const { id } of exercises) {
    if (placed.has(id)) continue
    const pair = pairs.find((p) => p.a === id || p.b === id)
    const block = pair ? supersetColumns(exercises, pair).map((c) => lift(c.id, c.steps)) : [lift(id)]
    for (const l of block) placed.add(l.id)
    blocks.push(block)
  }
  return blocks
}

/** Every set of the day in the order it's done. A pair takes turns until one runs out. */
export function orderOf(blocks: Block[]): Step[] {
  return blocks.flatMap((block) => {
    const most = Math.max(...block.map((l) => l.steps.length))
    return Array.from({ length: most }, (_, i) => block.map((l) => l.steps[i]))
      .flat()
      .filter((s): s is Step => s !== undefined)
  })
}

/** What a set is at right now: the number in its box, or the suggestion if the box is empty. */
export function numbersAt(
  exercises: PrescribedExercise[],
  draft: LoggedExercise[],
  step: Step,
): { weight: number | null; reps?: number; seconds?: number; done: boolean } {
  const set = draft[step.exIx]?.sets[step.setIx]
  const asked = exercises[step.exIx].sets[step.setIx]
  return {
    weight: set?.weight ?? asked.weight,
    reps: set?.reps ?? asked.reps,
    seconds: set?.seconds ?? asked.seconds,
    done: !!set?.done,
  }
}

/** The set a lift is on, or null when they're all done. */
export function currentStep(lift: Lift, draft: LoggedExercise[]): Step | null {
  return lift.steps.find((s) => !draft[s.exIx]?.sets[s.setIx]?.done) ?? null
}

export interface LoadNote {
  /** Something to change on the bar, something to wait for, or a weight that can't be made. */
  kind: 'change' | 'wait' | 'cannot'
  text: string
}

export interface Loads {
  /** Each side's plates, inside out. Null for a dumbbell, a hold, or a weight that can't be made. */
  plates: (step: Step) => number[] | null
  /** The one thing worth saying before this set, if there is one. */
  note: (step: Step) => LoadNote | null
  /** The next weight up or down from here that can be made. Null at either end. */
  next: (step: Step, dir: 1 | -1) => number | null
  /** Why a weight the program asked for can't be made. Null when it can. */
  why: (step: Step) => string | null
  /** The bar a lift is on, or null when that isn't known. */
  bar: (lift: Lift) => { weight: number; swappable: boolean } | null
}

const sentence = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)
const either = (weights: number[]) => weights.join(' or ')

export function loadsFor(
  state: ProgramState,
  exercises: PrescribedExercise[],
  blocks: Block[],
  draft: LoggedExercise[],
): Loads {
  const eq = state.equipment
  const at = (s: Step) => numbersAt(exercises, draft, s)
  const blockOf = (s: Step) => blocks.find((b) => b.some((l) => l.id === exercises[s.exIx].id))!
  const place = (s: Step) => {
    const block = blockOf(s)
    const lift = block.find((l) => l.id === exercises[s.exIx].id)!
    return { block, lift, other: block.find((l) => l !== lift), second: block.indexOf(lift) === 1 }
  }
  const barbellPair = (block: Block) =>
    block.length === 2 && isBarbellPair(exercises, { a: block[0].id, b: block[1].id })
  const twoBars = (block: Block) => !!eq?.bar2 && barbellPair(block)

  /** What a lift's bar has on it through its working sets: the next of them, or the last once done. */
  const workWeight = (lift: Lift) => {
    const work = lift.steps.filter((s) => !s.top)
    return at(work.find((s) => !at(s).done) ?? work[work.length - 1]).weight
  }

  /**
   * What a set can be loaded from. Beside another bar that is only the plates
   * the other one leaves, except for a top set: the other lift hasn't started,
   * so it gets every plate there is.
   */
  const loaderAt = (s: Step): Loader | null => {
    if (!hasPlates(eq) || exercises[s.exIx].kind !== 'barbell') return null
    const { block, lift, other, second } = place(s)
    const mine = equipmentOn(eq, barOf(state, exercises, lift.id))
    if (s.top || !other || !twoBars(block)) return loaderFor(mine)
    const weight = workWeight(other)
    if (weight === null) return loaderFor(mine)
    return loaderFor(mine, { eq: equipmentOn(eq, barOf(state, exercises, other.id)), weight }, second)
  }

  const plates = (s: Step): number[] | null => {
    const loader = loaderAt(s)
    const { weight } = at(s)
    if (!loader || !hasPlates(eq) || weight === null) return null
    // Typed over so that both bars can't be loaded at once: still draw this one.
    return loader.plates(weight) ?? platesFor({ ...eq, bar: loader.bar }, weight)
  }

  /** What the lifts before this one left on its bar, if any of them have been done. */
  const leftOn = (s: Step): { plates: number[]; from: string } | null => {
    const { block, lift } = place(s)
    const bar = barOf(state, exercises, lift.id)
    for (const before of blocks.slice(0, blocks.indexOf(block)).reverse()) {
      const lifted = before.filter((l) => l.kind === 'barbell' && l.steps.some((x) => at(x).done))
      if (lifted.length === 0) continue
      // One bar between two lifts: no telling which of them was on it last.
      if (barbellPair(before) && !twoBars(before)) return null
      const was = lifted.find((l) => barOf(state, exercises, l.id) === bar)
      if (!was) continue
      const on = plates(was.steps.filter((x) => at(x).done).pop()!)
      return on && { plates: on, from: was.name }
    }
    return null
  }

  const note = (s: Step): LoadNote | null => {
    const ex = exercises[s.exIx]
    const { weight } = at(s)
    if (weight === null) return null
    if (ex.kind === 'accessory') {
      if (!hasDumbbells(eq) || eq.dumbbells.includes(weight)) return null
      return { kind: 'cannot', text: `You don't have ${weight}s. Closest: ${either(fitDumbbell(eq, weight).options)}.` }
    }
    const loader = loaderAt(s)
    if (!loader) return null
    const mine = plates(s)
    if (!mine) return { kind: 'cannot', text: `Your plates can't make ${weight}. Closest: ${either(loader.options(weight))}.` }

    const { block, lift, other, second } = place(s)
    const theirs = other && twoBars(block) ? currentStep(other, draft) : null
    const theirPlates = theirs && plates(theirs)
    if (theirs && theirPlates && hasPlates(eq) && !shareable(eq, mine, theirPlates)) {
      // Whichever top set comes first has the plates; the other bar waits for them.
      if (theirs.top && (!s.top || second)) {
        return { kind: 'wait', text: `Uses the same plates as ${other!.name}. Load it after that set.` }
      }
      if (!s.top) return { kind: 'wait', text: 'Not enough plates for both bars.' }
    }

    // One bar between two lifts gets changed over every set, so there's no "from".
    if (barbellPair(block) && !twoBars(block)) return null
    const earlier = lift.steps[lift.steps.findIndex((x) => x.exIx === s.exIx && x.setIx === s.setIx) - 1]
    const before = earlier ? plates(earlier) : null
    const from = earlier ? before && { plates: before, from: '' } : leftOn(s)
    if (!from) return null
    const change = plateChange(from.plates, mine)
    if (change.kind === 'same') return null
    return { kind: 'change', text: from.from ? `From ${from.from}: ${change.text}` : sentence(change.text) }
  }

  const next: Loads['next'] = (s, dir) => {
    const ex = exercises[s.exIx]
    const { weight } = at(s)
    const loader = loaderAt(s)
    if (loader) return weight === null ? loader.bar : loader.next(weight, dir)
    if (ex.kind === 'accessory' && hasDumbbells(eq)) {
      const up = [...eq.dumbbells].sort((a, b) => (a - b) * dir)
      return weight === null ? Math.min(...up) : (up.find((d) => (d - weight) * dir > 0) ?? null)
    }
    const step = (ex.kind === 'accessory' && state.accessories[ex.id]?.increment) || 5
    if (weight === null) return ex.kind === 'barbell' ? 45 : step
    return weight + dir * step > 0 ? weight + dir * step : null
  }

  const bar: Loads['bar'] = (lift) => {
    if (!hasPlates(eq) || lift.kind !== 'barbell') return null
    const block = blocks.find((b) => b.includes(lift))!
    const on = equipmentOn(eq, barOf(state, exercises, lift.id))
    return { weight: on.bar, swappable: twoBars(block) && eq.bar !== eq.bar2 }
  }

  const why: Loads['why'] = (s) => {
    const { idealWeight: ideal, kind } = exercises[s.exIx]
    if (ideal === undefined) return null
    if (kind === 'accessory') return `The program asks for ${ideal}s, and you don't have any.`
    return loaderAt(s)?.why(ideal).text ?? null
  }

  return { plates, note, next, why, bar }
}
