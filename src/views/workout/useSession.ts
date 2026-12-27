import { useMemo } from 'react'
import { pullUpSets, todaysLadder } from '../../engine/fpp'
import { draftKey, getPrescription, setPairs } from '../../engine/engine'
import { blocksFor, currentStep, loadsFor, numbersAt, orderOf, stepKey, type Lift } from '../../engine/session'
import { pairsFor, type Step } from '../../engine/superset'
import type { LoggedExercise, LoggedSet, ProgramState, SessionDraft } from '../../engine/types'
import { countSets, draftFrom, fillBlanks, mergeDraft, sameAsSuggested } from '../draft'

/**
 * Where you are in a session: the lift you're on, and what you last did, for
 * undo. Not part of the program, so it isn't synced, but it is kept above the
 * workout screen so a trip to Settings and back doesn't lose your place.
 */
export interface Place {
  dayKey: string
  lift: string | null
  /** Sets by key, a pull-up single, or a ladder rung, newest last. */
  log: string[]
}

const PULL = 'pull-up'
const RUNG = 'rung:'

/** Everything both layouts need to show a session and change it. */
export function useSession({
  state,
  place,
  onPlace,
  onDraftChange,
  onStateChange,
}: {
  state: ProgramState
  place: Place | null
  onPlace: (p: Place) => void
  onDraftChange: (draft: SessionDraft) => void
  onStateChange: (s: ProgramState) => void
}) {
  const rx = useMemo(() => getPrescription(state), [state])
  const dayKey = draftKey(rx, rx.dayLabel)

  // The in-progress session lives in the synced state, so a workout started on
  // one device shows up on another. A draft left over from a previous day is
  // ignored rather than pasted onto today's prescription.
  const stored = state.draft?.dayKey === dayKey ? state.draft : null
  const draft = useMemo(
    () => (stored ? mergeDraft(stored.exercises, rx.exercises) : draftFrom(rx.exercises)),
    [stored, rx],
  )
  const rungs = stored?.rungs ?? {}
  const singles = stored?.singles ?? 0

  const blocks = useMemo(() => blocksFor(state, rx.exercises), [state, rx])
  const order = useMemo(() => orderOf(blocks), [blocks])
  const lifts = blocks.flat()
  const loads = useMemo(() => loadsFor(state, rx.exercises, blocks, draft), [state, rx, blocks, draft])

  const here = place?.dayKey === dayKey ? place : { dayKey, lift: null, log: [] }
  const go = (next: Partial<Place>) => onPlace({ ...here, ...next })

  const at = (s: Step) => numbersAt(rx.exercises, draft, s)
  const liftOf = (s: Step) => lifts.find((l) => l.id === rx.exercises[s.exIx].id)!
  const onLift = lifts.find((l) => l.id === here.lift)
  const now: Step | null = (onLift && currentStep(onLift, draft)) ?? order.find((s) => !at(s).done) ?? null

  const commit = (exercises: LoggedExercise[], nextRungs = rungs, nextSingles = singles) =>
    onDraftChange({ dayKey, exercises, rungs: nextRungs, singles: nextSingles })
  const change = (fn: (set: LoggedSet, s: Step) => LoggedSet) =>
    commit(draft.map((ex, exIx) => ({ ...ex, sets: ex.sets.map((set, setIx) => fn(set, { exIx, setIx, top: false })) })))
  const same = (a: Step, b: Step) => a.exIx === b.exIx && a.setIx === b.setIx
  const asked = (s: Step) => rx.exercises[s.exIx].sets[s.setIx]

  /** Ticking a set moves on to whichever lift comes next in the order. */
  const mark = (s: Step) => {
    if (at(s).done) return
    change((set, x) => (same(x, s) ? { ...fillBlanks(set, asked(s)), done: true } : set))
    const from = order.findIndex((x) => same(x, s))
    const after = [...order.slice(from + 1), ...order.slice(0, from)].find((x) => !at(x).done)
    go({ lift: after ? liftOf(after).id : null, log: [...here.log, stepKey(s)] })
  }

  const unmark = (s: Step) => {
    change((set, x) => (same(x, s) ? { ...set, done: false } : set))
    go({ lift: liftOf(s).id, log: here.log.filter((k) => k !== stepKey(s)) })
  }

  /** Ticks these sets as asked, or unticks them, without moving to another lift. */
  const setDone = (steps: Step[], done: boolean) =>
    change((set, x) => {
      if (!steps.some((s) => same(s, x))) return set
      return done ? { ...fillBlanks(set, asked(x)), done } : { ...set, done }
    })
  const setRungs = (next: Record<number, boolean>) => commit(draft, next)

  const setSingles = (n: number) => commit(draft, rungs, Math.max(0, n))
  const addSingle = () => {
    setSingles(singles + 1)
    go({ log: [...here.log, PULL] })
  }

  // The ladder is done top rung first, so the next one is the first not ticked.
  const ladder = state.fpp.mode === 'ladder' && pullUpSets(state.fpp, rungs, singles).total > 0 ? todaysLadder(state.fpp) : null
  const rungIx = Array.isArray(ladder) ? ladder.findIndex((_, i) => !rungs[i]) : -1
  const nextRung = Array.isArray(ladder) && rungIx >= 0 ? { index: rungIx, reps: ladder[rungIx] } : null
  const toggleRung = (i: number) => {
    commit(draft, { ...rungs, [i]: !rungs[i] })
    go({ log: rungs[i] ? here.log.filter((k) => k !== RUNG + i) : [...here.log, RUNG + i] })
  }

  // The newest thing that still stands. After a reload there is no record of
  // what order things were done in, so it falls back to the last set ticked in
  // the order of the day.
  const stands = (k: string) => {
    if (k === PULL) return singles > 0
    if (k.startsWith(RUNG)) return !!rungs[Number(k.slice(RUNG.length))]
    return order.some((s) => stepKey(s) === k && at(s).done)
  }
  const standing = here.log.filter(stands)
  const lastDone = [...order].reverse().find((s) => at(s).done)
  const newest = standing[standing.length - 1] ?? (lastDone && stepKey(lastDone))
  const undo = () => {
    if (!newest) return
    if (newest.startsWith(RUNG)) return toggleRung(Number(newest.slice(RUNG.length)))
    if (newest !== PULL) return unmark(order.find((s) => stepKey(s) === newest)!)
    setSingles(singles - 1)
    go({ log: standing.slice(0, -1) })
  }

  /**
   * Changing a weight carries on to the sets after it that were at the same one,
   * so a lighter day is one change rather than three. Ticked sets stay as lifted.
   */
  const setWeight = (s: Step, weight: number | undefined) => {
    const was = draft[s.exIx].sets[s.setIx].weight
    change((set, x) =>
      same(x, s) || (x.exIx === s.exIx && x.setIx > s.setIx && !set.done && set.weight === was)
        ? { ...set, weight }
        : set,
    )
  }

  const setCount = (s: Step, n: number | undefined) =>
    change((set, x) => (same(x, s) ? { ...set, ...(asked(s).seconds === undefined ? { reps: n } : { seconds: n }) } : set))

  /** Puts a weight in every set of an exercise that isn't ticked yet. */
  const pickWeight = (exIx: number, weight: number) =>
    change((set, x) => (x.exIx === exIx && !set.done ? { ...set, weight } : set))

  const inLift = (lift: Lift, x: Step) => lift.steps.some((s) => same(s, x))
  const altered = (lift: Lift) =>
    lift.steps.some((s) => !at(s).done && !sameAsSuggested(draft[s.exIx].sets[s.setIx], asked(s)))
  const restore = (lift: Lift) =>
    change((set, x) => {
      if (set.done || !inLift(lift, x)) return set
      const { weight, reps, seconds } = asked(x)
      return { ...set, weight: weight ?? undefined, reps, seconds }
    })

  const allDone = (lift: Lift) => currentStep(lift, draft) === null
  const toggleAll = (lift: Lift) => {
    const clear = allDone(lift)
    change((set, x) => {
      if (!inLift(lift, x)) return set
      return clear ? { ...set, done: false } : { ...fillBlanks(set, asked(x)), done: true }
    })
  }

  const partnerOf = (lift: Lift) => blocks.find((b) => b.includes(lift))?.find((l) => l !== lift) ?? null
  const pairUp = (lift: Lift, partner: string | null) => {
    const kept = pairsFor(state).filter((p) => ![p.a, p.b].some((id) => id === lift.id || id === partner))
    const firstUp = rx.exercises.find((ex) => ex.id === lift.id || ex.id === partner)!.id
    const pair = { a: firstUp, b: firstUp === lift.id ? partner! : lift.id }
    onStateChange(setPairs(state, partner ? [...kept, pair] : kept))
  }
  const swapBars = (lift: Lift) =>
    onStateChange(
      setPairs(
        state,
        pairsFor(state).map((p) => (p.a === lift.id || p.b === lift.id ? { ...p, swapBars: !p.swapBars } : p)),
      ),
    )

  return {
    state,
    dayKey,
    rx,
    draft,
    rungs,
    singles,
    blocks,
    lifts,
    loads,
    now,
    onLift: now && liftOf(now),
    onBlock: now ? blocks.find((b) => b.includes(liftOf(now)))! : null,
    at,
    asked,
    liftOf,
    current: (lift: Lift) => currentStep(lift, draft),
    counts: countSets(state, draft, rungs, singles),
    canUndo: newest !== undefined,
    mark,
    unmark,
    undo,
    jump: (lift: Lift) => go({ lift: lift.id }),
    setWeight,
    setCount,
    pickWeight,
    altered,
    restore,
    allDone,
    toggleAll,
    partnerOf,
    pairUp,
    swapBars,
    addSingle,
    setSingles,
    toggleRung,
    setDone,
    setRungs,
    nextRung,
  }
}

export type Session = ReturnType<typeof useSession>
