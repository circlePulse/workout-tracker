import { useMemo, useState } from 'react'
import {
  SCHEDULE_OPTIONS,
  describeDue,
  draftKey,
  getPrescription,
  offersPullUpsOnly,
  peekNext,
  proposeChanges,
  proposePullUpsOnly,
  resolveSchedule,
  setPairs,
} from '../engine/engine'
import { pullUpSets, todaysLadder } from '../engine/fpp'
import FppCard from './FppCard'
import { BarbellLoad, DumbbellLoad } from './LoadPanel'
import { hasDumbbells, hasPlates, loaderFor, shareable, type Loader } from '../engine/plates'
import { activePairs, barOf, equipmentOn, isBarbellPair, isTopSet, supersetColumns, supersetSteps } from '../engine/superset'
import { accessoryDef } from '../engine/program'
import EditExerciseDialog from './EditExerciseDialog'
import NumField from '../components/NumField'
import { CheckIcon, PencilIcon, RestoreIcon, TurnIcon } from '../components/Icons'
import { useWakeLock } from '../components/useWakeLock'
import type {
  Acceptance,
  ChangeSchedule,
  LoggedExercise,
  PrescribedExercise,
  PrescribedSet,
  ProgramState,
  SessionDraft,
  SupersetPair,
  Turn,
} from '../engine/types'


function draftFrom(exercises: PrescribedExercise[]): LoggedExercise[] {
  return exercises.map((ex) => ({
    kind: ex.kind,
    id: ex.id,
    type: ex.type,
    sets: ex.sets.map((s) => ({
      weight: s.weight ?? undefined,
      reps: s.reps,
      seconds: s.seconds,
      done: false,
    })),
  }))
}

// One-line summary of what the program suggests, kept visible while you type
// over it. e.g. "145 lb · 1×2", "15 lb · 13·12·11·10", "30·25·20·15 sec"
function suggestionText(ex: PrescribedExercise): string {
  const sets = ex.sets
  if (sets[0]?.seconds !== undefined) return `${sets.map((s) => s.seconds).join('·')} sec`
  const reps = sets.map((s) => s.reps)
  const allSame = reps.every((r) => r === reps[0])
  const repsPart = allSame ? `${sets.length}×${reps[0]}` : reps.join('·')
  const w = sets[0]?.weight
  if (w === null || w === undefined) return `${repsPart} · no weight set yet — log what you lift`
  return `${w} lb · ${repsPart}${ex.weightSource === 'history' ? ' (from last session)' : ''}`
}

// Any field the user left blank falls back to what was suggested.
function fillBlanks(
  set: LoggedExercise['sets'][number],
  suggested: PrescribedSet | undefined,
): LoggedExercise['sets'][number] {
  if (!suggested) return set
  return {
    ...set,
    weight: set.weight ?? suggested.weight ?? undefined,
    reps: set.reps ?? suggested.reps,
    seconds: set.seconds ?? suggested.seconds,
  }
}

// Spelled out rather than abbreviated. CW/CCW is one more thing to decode, and
// the point of putting this on the row is that mid-set you shouldn't have to.
const TURN_NAMES: Record<Turn, string> = {
  cw: 'Clockwise',
  ccw: 'Counter-clockwise',
}

/** Renders nothing for the exercises that don't walk a lap, which is most of them. */
function TurnChip({ turn }: { turn: Turn | undefined }) {
  if (!turn) return null
  return (
    <span className="setturn">
      <TurnIcon turn={turn} />
      {TURN_NAMES[turn]}
    </span>
  )
}

function sameAsSuggested(logged: LoggedExercise['sets'][number], suggested: PrescribedSet): boolean {
  return (
    (logged.weight ?? null) === suggested.weight &&
    logged.reps === suggested.reps &&
    logged.seconds === suggested.seconds
  )
}

/**
 * Reconciles the saved draft with today's prescription.
 *
 * What you typed wins outright, blanks included. Falling back to the suggested
 * number per field is what made these boxes feel like they enforced a minimum:
 * clearing one put the suggestion straight back in, so deleting the last digit
 * of a 12 you wanted to make a 9 bounced the 12 back at you. A blank box is a
 * legitimate state while you type; it's resolved against the suggestion when
 * the set is checked off (fillBlanks), not on every keystroke.
 */
export function mergeDraft(saved: LoggedExercise[], exercises: PrescribedExercise[]): LoggedExercise[] {
  const fresh = draftFrom(exercises)
  // Matched by what an exercise is rather than where it sits. Matching by
  // position meant that taking one exercise out of a day, or adding one, threw
  // away every set already ticked in a session that was under way.
  const keyOf = (ex: LoggedExercise) => `${ex.kind}:${ex.id}:${ex.type ?? ''}`
  const waiting = new Map<string, LoggedExercise[]>()
  for (const ex of saved) waiting.set(keyOf(ex), [...(waiting.get(keyOf(ex)) ?? []), ex])
  return fresh.map((ex) => {
    const savedEx = waiting.get(keyOf(ex))?.shift()
    // A shape mismatch means the prescription moved on — start that one over.
    if (!savedEx || savedEx.sets.length !== ex.sets.length) return ex
    return { ...ex, sets: savedEx.sets }
  })
}

export default function TodayView({
  state,
  onComplete,
  onPullUpsOnly,
  onDraftChange,
  onStateChange,
  onEditWeights,
  fpp,
}: {
  state: ProgramState
  onComplete: (logged: LoggedExercise[], accepted: Acceptance) => void
  /** Logs the pull-ups alone and leaves the lifting session where it is. */
  onPullUpsOnly: (logged: LoggedExercise[], accepted: Acceptance) => void
  onDraftChange: (draft: SessionDraft) => void
  onStateChange: (s: ProgramState) => void
  /** Leaves for My weights in Settings, to come back to where you were. */
  onEditWeights: () => void
  fpp: {
    onGraduate: () => void
    onRetest: (max: number) => void
  }
}) {
  // This view is mounted only while the Today tab is showing, so the screen
  // stays awake for exactly as long as the workout is in front of you.
  useWakeLock()

  const rx = useMemo(() => getPrescription(state), [state])
  const dayKey = draftKey(rx, rx.dayLabel)

  // The in-progress session lives in the synced state, so a workout started on
  // one device shows up on another. A draft left over from a previous day is
  // ignored rather than pasted onto today's prescription.
  const stored = state.draft?.dayKey === dayKey ? state.draft : null
  const draft = stored ? mergeDraft(stored.exercises, rx.exercises) : draftFrom(rx.exercises)
  const rungs = stored?.rungs ?? {}
  const singles = stored?.singles ?? 0

  const commit = (
    exercises: LoggedExercise[],
    nextRungs: Record<number, boolean> = rungs,
    nextSingles: number = singles,
  ) => onDraftChange({ dayKey, exercises, rungs: nextRungs, singles: nextSingles })

  const setDraft = (fn: (d: LoggedExercise[]) => LoggedExercise[]) => commit(fn(draft))
  const setRungs = (fn: (r: Record<number, boolean>) => Record<number, boolean>) =>
    commit(draft, fn(rungs))
  const setSingles = (n: number) => commit(draft, rungs, Math.max(0, n))

  const ladder = todaysLadder(state.fpp)
  const ladderRungs = Array.isArray(ladder) ? ladder : []

  /** The ladder as a logged entry, so it rides along with everything else. */
  const fppEntry = (): LoggedExercise[] => {
    if (state.fpp.mode !== 'ladder' || !state.fpp.table) return []
    return [
      {
        kind: 'fpp',
        id: 'pull-ups',
        sets: ladderRungs.map((reps, i) => ({ reps, done: !!rungs[i] })),
      },
    ]
  }

  const updateSet = (exIx: number, setIx: number, patch: Partial<LoggedExercise['sets'][number]>) => {
    setDraft((d) =>
      d.map((ex, i) =>
        i === exIx
          ? { ...ex, sets: ex.sets.map((s, j) => (j === setIx ? { ...s, ...patch } : s)) }
          : ex,
      ),
    )
  }

  // Checking a set off means "I did this" — any field left blank takes the
  // suggested value rather than logging nothing.
  const markDone = (exIx: number, setIx: number, done: boolean) => {
    if (!done) return updateSet(exIx, setIx, { done: false })
    const sug = rx.exercises[exIx]?.sets[setIx]
    updateSet(exIx, setIx, { ...fillBlanks(draft[exIx].sets[setIx], sug), done: true })
  }

  /**
   * Marks every set in an exercise done — or clears them all, but only once
   * they are all done. Offering "unmark" mid-way would make it too easy to wipe
   * work you'd just logged; offering "mark all" when everything is already
   * marked leaves a button that does nothing.
   */
  const toggleAll = (exIxs: number[], allDone: boolean) => {
    setDraft((d) =>
      d.map((ex, i) =>
        exIxs.includes(i)
          ? {
              ...ex,
              sets: ex.sets.map((s, j) =>
                allDone
                  ? { ...s, done: false } // keeps the numbers, just unticks
                  : { ...fillBlanks(s, rx.exercises[i]?.sets[j]), done: true },
              ),
            }
          : ex,
      ),
    )
  }

  /** Puts a weight in every set of an exercise that isn't ticked yet. */
  const setWeight = (exIx: number, weight: number) => {
    setDraft((d) =>
      d.map((ex, i) =>
        i === exIx ? { ...ex, sets: ex.sets.map((s) => (s.done ? s : { ...s, weight })) } : ex,
      ),
    )
  }

  // The weight a card is on right now: the next set still to do, or the last
  // one once they're all done. Read from the boxes, so what is drawn is what
  // you are about to lift rather than what was suggested before you changed it.
  const weightNow = (exIx: number): number | null => {
    const sets = draft[exIx]?.sets ?? []
    const at = sets.findIndex((s) => !s.done)
    const ix = at >= 0 ? at : sets.length - 1
    return sets[ix]?.weight ?? rx.exercises[exIx]?.sets[ix]?.weight ?? null
  }

  // ---------- supersets ----------

  const pairs = activePairs(state, rx.exercises)
  const ixsOf = (id: string) => rx.exercises.flatMap((ex, i) => (ex.id === id ? [i] : []))
  const nameOf = (id: string) => rx.exercises.find((ex) => ex.id === id)?.name ?? id

  // The page in order: one card an exercise, except that a pair is one card,
  // where the first of the two would have been.
  type Block = { pair: SupersetPair } | { ix: number }
  const blocks: Block[] = []
  rx.exercises.forEach((ex, ix) => {
    const pair = pairs.find((p) => p.a === ex.id || p.b === ex.id)
    if (!pair) blocks.push({ ix })
    else if (!blocks.some((b) => 'pair' in b && b.pair === pair)) blocks.push({ pair })
  })

  /** Which exercise a superset is being picked for, if any. */
  const [pairing, setPairing] = useState<string | null>(null)
  const savePairs = (next: SupersetPair[]) => onStateChange(setPairs(state, next))

  // ---------- what's on the bars ----------

  const eq = state.equipment
  interface LiftLoad {
    loader: Loader
    /** Which exercise's weight is drawn, and set when an option is picked. */
    ix: number
    weight: number
    before: { plates: number[]; from?: string } | null
    hint?: string
  }
  const askWeights = !hasPlates(eq) && !hasDumbbells(eq) && !state.equipmentDismissed
  /** Keyed by exercise position for a card of its own, and by lift for half of a pair. */
  const loads = new Map<number | string, LiftLoad>()
  if (hasPlates(eq)) {
    // Each bar holds whatever the last card left on it. A weight that can't be
    // loaded leaves that unknown, so the card after it just says what to load
    // rather than what to change.
    type Left = { plates: number[]; ex: PrescribedExercise } | null
    const left: Record<1 | 2, Left> = { 1: null, 2: null }
    const leftOn = (bar: 1 | 2, id: string) => {
      const was = left[bar]
      return was && { plates: was.plates, from: was.ex.id !== id ? was.ex.name : undefined }
    }
    // Once a set has been lifted at a weight the bar is already changed over, so
    // there is nothing left to say about getting there.
    const lifted = (ix: number) => !!draft[ix]?.sets.some((x) => x.done)

    for (const block of blocks) {
      if ('ix' in block) {
        const ex = rx.exercises[block.ix]
        const weight = weightNow(block.ix)
        if (ex.kind !== 'barbell') continue
        const loader = loaderFor(eq)
        if (weight !== null) loads.set(block.ix, { loader, ix: block.ix, weight, before: lifted(block.ix) ? null : leftOn(1, ex.id) })
        const plates = weight === null ? null : loader.plates(weight)
        left[1] = plates && { plates, ex }
        continue
      }

      const { pair } = block
      const twoBars = !!eq.bar2 && isBarbellPair(rx.exercises, pair)
      const lifts = [pair.a, pair.b]
        .filter((id) => rx.exercises.some((ex) => ex.id === id && ex.kind === 'barbell'))
        .map((id) => {
          const ixs = ixsOf(id)
          const topIx = isTopSet(rx.exercises, ixs[0]) ? ixs[0] : undefined
          const workIx = ixs[ixs.length - 1]
          const bar = barOf(state, rx.exercises, id)
          return {
            id,
            topIx,
            workIx,
            bar,
            eq: equipmentOn(eq, bar),
            work: weightNow(workIx),
            top: topIx === undefined ? null : weightNow(topIx),
            onTop: topIx !== undefined && !draft[topIx].sets.every((x) => x.done),
          }
        })
      const planned = lifts.map((lift, i) => {
        const other = lifts[1 - i]
        const alone = loaderFor(lift.eq)
        const beside =
          twoBars && other.work !== null
            ? loaderFor(lift.eq, { eq: other.eq, weight: other.work }, i === 1)
            : alone
        return {
          ...lift,
          alone,
          beside,
          topPlates: lift.top === null ? null : alone.plates(lift.top),
          workPlates: lift.work === null ? null : beside.plates(lift.work),
        }
      })
      planned.forEach((lift, i) => {
        const other = planned[1 - i]
        const workEx = rx.exercises[lift.workIx]
        // With one bar for two lifts it changes hands every set, so there is no
        // telling what was on it last.
        const carried = twoBars || lifts.length === 1 ? leftOn(lift.bar, lift.id) : null
        const now = lift.onTop ? lift.topPlates : lift.workPlates
        const theirs = other?.onTop ? other.topPlates : null
        const hint =
          twoBars && now && theirs && !lift.onTop && !shareable(eq, now, theirs)
            ? `Load after the first ${nameOf(other.id)} set. It needs these plates.`
            : undefined
        if (lift.onTop && lift.top !== null) {
          loads.set(lift.id, {
            hint,
            loader: lift.alone,
            ix: lift.topIx!,
            weight: lift.top,
            before: lifted(lift.topIx!) ? null : carried,
          })
        } else if (lift.work !== null) {
          loads.set(lift.id, {
            hint,
            loader: lift.beside,
            ix: lift.workIx,
            weight: lift.work,
            before: lifted(lift.workIx) ? null : lift.topPlates ? { plates: lift.topPlates } : carried,
          })
        }
        if (twoBars || lifts.length === 1) left[lift.bar] = lift.workPlates && { plates: lift.workPlates, ex: workEx }
        else left[1] = null
      })
    }
  }

  // Restore one set to the suggested numbers (keeps its done state).
  const resetSet = (exIx: number, setIx: number) => {
    const s = rx.exercises[exIx]?.sets[setIx]
    if (!s) return
    updateSet(exIx, setIx, {
      weight: s.weight ?? undefined,
      reps: s.reps,
      seconds: s.seconds,
    })
  }

  const resetExercise = (exIx: number) => {
    setDraft((d) =>
      d.map((ex, i) =>
        i === exIx
          ? {
              ...ex,
              sets: ex.sets.map((set, j) => {
                const s = rx.exercises[exIx]?.sets[j]
                return s ? { ...set, weight: s.weight ?? undefined, reps: s.reps, seconds: s.seconds } : set
              }),
            }
          : ex,
      ),
    )
  }

  // Pull-ups count as sets alongside everything else, so the total says what was
  // done whether the day turns out to be lifting or pull-ups only.
  const pulls = pullUpSets(state.fpp, rungs, singles)
  const doneCount = draft.reduce((n, ex) => n + ex.sets.filter((s) => s.done).length, 0) + pulls.done
  const totalSets = draft.reduce((n, ex) => n + ex.sets.length, 0) + pulls.total

  // Which finish sheet is open, if any. Pull-ups done and not one other set
  // ticked opens the pull-ups-only one first; anything else ticked, or nothing
  // at all, opens the usual one, exactly as it always has.
  const [sheet, setSheet] = useState<'pullups' | 'finish' | null>(null)
  const [editing, setEditing] = useState<string | null>(null)
  const [accepted, setAccepted] = useState<Record<string, boolean>>({})
  const [when, setWhen] = useState<Record<string, ChangeSchedule>>({})
  const proposals = useMemo(() => proposeChanges(state, [...draft, ...fppEntry()]), [state, draft, rungs])
  const pullProposals = useMemo(() => proposePullUpsOnly(state, fppEntry()), [state, rungs])
  const nxt = useMemo(() => peekNext(state), [state])
  const pending = state.pending ?? []
  const pullUpsOnly = offersPullUpsOnly(draft, pulls.done)

  // Proposals default to accepted and to taking effect now; these records hold
  // only explicit choices, so neither can go stale against a recomputed list.
  const openConfirm = () => {
    setAccepted({})
    setWhen({})
    setSheet(pullUpsOnly ? 'pullups' : 'finish')
  }

  const confirm = () => {
    setSheet(null)
    const acceptance: Record<string, ChangeSchedule> = {}
    for (const p of proposals) {
      if (accepted[p.id] ?? true) acceptance[p.id] = when[p.id] ?? 'now'
    }
    onComplete([...draft, ...fppEntry()], acceptance)
  }

  const confirmPullUpsOnly = () => {
    setSheet(null)
    const acceptance: Record<string, ChangeSchedule> = {}
    for (const p of pullProposals) {
      if (accepted[p.id] ?? true) acceptance[p.id] = 'now'
    }
    onPullUpsOnly(fppEntry(), acceptance)
  }

  // What was done, in the terms the card used: rungs on the ladder, singles
  // otherwise. Part of a ladder is said as part of one.
  const pullsDone =
    state.fpp.mode === 'singles'
      ? `${singles} single${singles === 1 ? '' : 's'}`
      : pulls.done === pulls.total
        ? `all ${pulls.total} rungs`
        : `${pulls.done} of ${pulls.total} rungs`
  const pullsShort =
    state.fpp.mode === 'singles'
      ? singles < state.fpp.goal
        ? `${state.fpp.goal - singles} short of today's goal of ${state.fpp.goal}.`
        : null
      : pulls.done < pulls.total
        ? `${pulls.total - pulls.done} rung${pulls.total - pulls.done === 1 ? '' : 's'} not ticked, so they're logged as not done.`
        : null

  // ---------- cards ----------
  // Plain functions rather than components: these share every handler above, and
  // a component defined in here would be a new one each render, which throws
  // away whatever box you were typing in.

  const badges = (ex: PrescribedExercise) => (
    <>
      {ex.type && (
        <span className={`badge ${ex.type === 'S1' ? 's1' : ex.type === 'S2' ? 's2' : 'maint'}`}>
          {ex.type === 'MAINT' ? 'Maintenance' : ex.type}
        </span>
      )}
      {ex.kind === 'accessory' && ex.flags.includes('Push reps today') && (
        <span className="badge push">Push reps</span>
      )}
      {ex.rpe && <span className="rpe">RPE {ex.rpe}</span>}
    </>
  )

  const pencil = (exIx: number) => {
    const ex = rx.exercises[exIx]
    return (
      <button
        className="editbtn"
        title={`Change what ${ex.name} suggests later`}
        aria-label={`Change what ${ex.name} suggests later`}
        onClick={() => setEditing(`${ex.id}-${exIx}`)}
      >
        <PencilIcon />
      </button>
    )
  }

  // Flags that only repeat a badge, or the numbers already in the boxes.
  const repeats = (f: string) =>
    f === 'Push reps today' || f === 'Maintenance' || f === "Repeat this week's reps" || f.startsWith('S1:')

  /** The suggestion, once the boxes no longer say it: changed, unknown, or only remembered. */
  const suggestedLine = (exIx: number, resetAll = false) => {
    const ex = rx.exercises[exIx]
    const changed = (draft[exIx]?.sets ?? []).some((set, i) => ex.sets[i] && !sameAsSuggested(set, ex.sets[i]))
    const unknown = ex.kind !== 'hold' && (ex.sets[0]?.weight ?? null) === null
    if (!changed && !unknown && ex.weightSource !== 'history') return null
    return (
      <div className="suggested" key={`suggested-${exIx}`}>
        <span className="sugglabel">Suggested</span> {suggestionText(ex)}
        {resetAll && changed && (
          <button className="resetset" title="Restore the suggested numbers" onClick={() => resetExercise(exIx)}>
            <RestoreIcon />
          </button>
        )}
      </div>
    )
  }

  const flagsOf = (ex: PrescribedExercise) => {
    const shown = ex.flags.filter((f) => !repeats(f))
    return (
      shown.length > 0 && (
        <div className="flags">
          {shown.map((f) => (
            <span className="flag" key={f}>
              {f}
            </span>
          ))}
        </div>
      )
    )
  }

  // Which bar only matters when there are two different ones.
  const barsDiffer = !!eq?.bar2 && eq.bar2 !== eq.bar

  const barbellPanel = (key: number | string, half = false) => {
    const load = loads.get(key)
    if (!load) return null
    return (
      <BarbellLoad
        loader={load.loader}
        weight={load.weight}
        ideal={rx.exercises[load.ix].idealWeight}
        before={load.before}
        barName={barsDiffer ? `${load.loader.bar} lb bar` : undefined}
        hint={load.hint}
        half={half}
        onPick={(w) => setWeight(load.ix, w)}
      />
    )
  }

  const dumbbellPanel = (exIx: number) => {
    const ex = rx.exercises[exIx]
    const weight = weightNow(exIx)
    if (ex.kind !== 'accessory' || !hasDumbbells(eq) || weight === null) return null
    return (
      <DumbbellLoad
        eq={eq}
        count={accessoryDef(ex.id)?.dumbbells ?? 2}
        weight={weight}
        ideal={ex.idealWeight}
        onPick={(w) => setWeight(exIx, w)}
      />
    )
  }

  const setRow = (exIx: number, setIx: number) => {
    const ex = rx.exercises[exIx]
    const set = draft[exIx]?.sets[setIx]
    const suggested = ex.sets[setIx]
    if (!set) return null
    return (
      <div className={`setrow${set.done ? ' done' : ''}`} key={setIx}>
        <span className="setlabel">S{setIx + 1}</span>
        {/* The prescription decides which boxes a row has, not the draft:
            clearing a plank's seconds must not turn it into weight × reps. */}
        {ex.kind !== 'hold' ? (
          <>
            <NumField
              value={set.weight}
              placeholder="wt"
              onChange={(v) => updateSet(exIx, setIx, { weight: v })}
            />
            <span className="unit">lb ×</span>
            <NumField
              value={set.reps}
              inputMode="numeric"
              onChange={(v) => updateSet(exIx, setIx, { reps: v })}
            />
            <span className="unit">reps</span>
          </>
        ) : (
          <>
            <NumField
              value={set.seconds}
              inputMode="numeric"
              onChange={(v) => updateSet(exIx, setIx, { seconds: v })}
            />
            <span className="unit">sec</span>
          </>
        )}
        {/* Which way round this lap goes. Sits with the numbers rather
            than up in the card's flags, because it changes set to set. */}
        <TurnChip turn={suggested?.turn} />
        {suggested && !sameAsSuggested(set, suggested) && (
          <button
            className="resetset"
            title="Restore the suggested numbers"
            onClick={() => resetSet(exIx, setIx)}
          >
            <RestoreIcon />
          </button>
        )}
        <input
          type="checkbox"
          checked={set.done}
          onChange={(e) => markDone(exIx, setIx, e.target.checked)}
        />
      </div>
    )
  }

  const markAll = (exIxs: number[], allDone: boolean) => (
    <button onClick={() => toggleAll(exIxs, allDone)}>
      {allDone ? (
        'Unmark all'
      ) : (
        <>
          Mark all done <CheckIcon />
        </>
      )}
    </button>
  )

  const soloCard = (exIx: number) => {
    const ex = rx.exercises[exIx]
    const sets = draft[exIx]?.sets ?? []
    const allDone = sets.length > 0 && sets.every((s) => s.done)
    return (
      <div className={`card${allDone ? ' done' : ''}`} key={`${ex.id}-${exIx}`}>
        <div className="titlerow">
          <h3>{ex.name}</h3>
          {badges(ex)}
          {pencil(exIx)}
        </div>
        {flagsOf(ex)}
        {suggestedLine(exIx)}
        {barbellPanel(exIx)}
        {dumbbellPanel(exIx)}
        {sets.map((_, setIx) => setRow(exIx, setIx))}
        <div className="cardactions">
          {markAll([exIx], allDone)}
          <button onClick={() => setPairing(ex.id)}>Superset…</button>
        </div>
        {ex.note && <div className="note">{ex.note}</div>}
      </div>
    )
  }

  /** One set of a pair. Its column says whose it is, so it is only the numbers. */
  const setCell = (exIx: number, setIx: number, n: number, next: boolean) => {
    const ex = rx.exercises[exIx]
    const set = draft[exIx]?.sets[setIx]
    if (!set) return null
    const say = (what: string) => `${ex.name}, set ${n}, ${what}`
    return (
      <div
        className={`supercell${set.done ? ' done' : ''}${next ? ' next' : ''}`}
        key={`${exIx}-${setIx}`}
        aria-current={next ? 'step' : undefined}
      >
        {ex.kind !== 'hold' ? (
          <>
            <NumField
              ariaLabel={say('weight')}
              value={set.weight}
              placeholder="wt"
              onChange={(v) => updateSet(exIx, setIx, { weight: v })}
            />
            <span className="unit">×</span>
            <NumField
              ariaLabel={say('reps')}
              value={set.reps}
              inputMode="numeric"
              onChange={(v) => updateSet(exIx, setIx, { reps: v })}
            />
          </>
        ) : (
          <>
            <NumField
              ariaLabel={say('seconds')}
              value={set.seconds}
              inputMode="numeric"
              onChange={(v) => updateSet(exIx, setIx, { seconds: v })}
            />
            <span className="unit">sec</span>
          </>
        )}
        <input
          type="checkbox"
          aria-label={say('done')}
          checked={set.done}
          onChange={(e) => markDone(exIx, setIx, e.target.checked)}
        />
        <TurnChip turn={ex.sets[setIx]?.turn} />
      </div>
    )
  }

  const isDone = (st: { exIx: number; setIx: number }) => !!draft[st.exIx]?.sets[st.setIx]?.done

  const supersetCard = (pair: SupersetPair) => {
    const columns = supersetColumns(rx.exercises, pair)
    const steps = supersetSteps(rx.exercises, pair)
    const next = steps.find((st) => !isDone(st))
    const allDone = steps.length > 0 && !next
    // Only one card says "next": the first unfinished pair, or one already started.
    const current =
      steps.some(isDone) ||
      pairs.find((p) => supersetSteps(rx.exercises, p).some((st) => !isDone(st))) === pair
    const bothBarbell = isBarbellPair(rx.exercises, pair)
    const rounds = Math.max(...columns.map((c) => c.steps.length))
    const panels = columns.map(({ id, steps: own }) => barbellPanel(id, true) ?? dumbbellPanel(own[0].exIx))
    return (
      <div className={`card supercard${allDone ? ' done' : ''}`} key={`${pair.a}+${pair.b}`}>
        <div className="titlerow">
          <h3>Superset</h3>
          <span className="superhow">Across, then down</span>
        </div>
        {bothBarbell && hasPlates(eq) && !eq.bar2 && (
          <div className="note">
            <button className="weightslink inline" onClick={onEditWeights}>
              Add your second bar
            </button>{' '}
            to see how to load both at once.
          </div>
        )}
        <div className="supergrid">
          {columns.map(({ id, steps: own }) => {
            // The slot being worked on: the top set until it's done, then the rest.
            const now = own.find((st) => !isDone(st)) ?? own[own.length - 1]
            const ex = rx.exercises[now.exIx]
            return (
              <div className="superhead" key={id}>
                <h4>{ex.name}</h4>
                {pencil(now.exIx)}
                {ex.flags.includes('Push reps today') ? (
                  <span className="rpe">Push reps</span>
                ) : (
                  ex.rpe && <span className="rpe">RPE {ex.rpe}</span>
                )}
                {ixsOf(id).map((exIx) => suggestedLine(exIx, true))}
              </div>
            )
          })}
          {panels.some(Boolean) && panels.map((panel, i) => <div key={`load-${i}`}>{panel}</div>)}
          {Array.from({ length: rounds }, (_, i) =>
            columns.map(({ id, steps: own }) =>
              own[i] ? (
                setCell(
                  own[i].exIx,
                  own[i].setIx,
                  i + 1,
                  current && own[i].exIx === next?.exIx && own[i].setIx === next.setIx,
                )
              ) : (
                <div key={`${id}-none-${i}`} />
              ),
            ),
          )}
        </div>
        {columns.map(({ id }) => {
          const ex = rx.exercises[ixsOf(id)[0]]
          const extra = [...ex.flags.filter((f) => !repeats(f)), ex.note].filter(Boolean)
          return (
            extra.length > 0 && (
              <div className="note" key={`note-${id}`}>
                <b>{ex.name}:</b> {extra.join(' · ')}
              </div>
            )
          )
        })}
        <div className="cardactions">
          {markAll([...new Set(steps.map((st) => st.exIx))], allDone)}
          {barsDiffer && bothBarbell && (
            <button
              onClick={() => savePairs(pairs.map((p) => (p === pair ? { ...p, swapBars: !p.swapBars } : p)))}
            >
              Swap bars
            </button>
          )}
          <button onClick={() => savePairs(pairs.filter((p) => p !== pair))}>Split up</button>
        </div>
      </div>
    )
  }

  return (
    <>
      <div className="header">
        <h2>{rx.title}</h2>
        <div className="posrow">
          <div className="pos">
            Day {rx.dayNumber} of {rx.cycleLength} · Block {rx.block} · Month {rx.month} · Week {rx.week}
          </div>
          {/* Once, up here, rather than on every card. */}
          {!askWeights && (
            <button className="weightslink" onClick={onEditWeights}>
              My weights
            </button>
          )}
        </div>
      </div>

      {/* A pause is easy to forget once it is on, and it changes what every card
          asks of you, so it is stated up front rather than left in Settings. */}
      {state.mainPaused && (
        <div className="pausenote">Progression paused · Week {rx.week} repeats</div>
      )}

      <FppCard
        state={state}
        rungs={rungs}
        singles={singles}
        onToggleRung={(i) => setRungs((x) => ({ ...x, [i]: !x[i] }))}
        onLogSingle={() => setSingles(singles + 1)}
        onUndoSingle={() => setSingles(singles - 1)}
        onGraduate={fpp.onGraduate}
        onRetest={fpp.onRetest}
      />

      {/* Asked once, where the answer gets used. Turned down, it stays down, and
          My weights is still there in Settings. */}
      {askWeights && (
        <div className="card askweights">
          <h3>What weights do you have?</h3>
          <div className="note">
            Add your bar, plates and dumbbells once, and every lift here will show what to load.
          </div>
          <div className="askactions">
            <button className="primary" onClick={onEditWeights}>
              Add my weights
            </button>
            <button onClick={() => onStateChange({ ...state, equipmentDismissed: true })}>Not now</button>
          </div>
        </div>
      )}

      <div className="cardgrid">
        {blocks.map((block) => ('ix' in block ? soloCard(block.ix) : supersetCard(block.pair)))}
      </div>

      <div className="completebar">
        <button className="primary" onClick={openConfirm}>
          {/* The header names the session; repeating it here only made the
              bar wrap to two lines on a phone. */}
          Finish day ({doneCount}/{totalSets} sets)
        </button>
      </div>

      {editing &&
        (() => {
          const ix = rx.exercises.findIndex((e, i) => `${e.id}-${i}` === editing)
          if (ix < 0) return null
          return (
            <EditExerciseDialog
              state={state}
              ex={rx.exercises[ix]}
              onChange={onStateChange}
              onClose={() => setEditing(null)}
            />
          )
        })()}

      {pairing && (
        <div className="overlay" onClick={() => setPairing(null)}>
          <div className="sheet" onClick={(e) => e.stopPropagation()}>
            <h3>Superset {nameOf(pairing)} with</h3>
            <div className="note">
              Their sets alternate, with any top set first. It's remembered for {rx.title} in Block{' '}
              {rx.block} until you split them up.
            </div>
            <div className="pairlist">
              {[...new Set(rx.exercises.map((ex) => ex.id))]
                .filter((id) => id !== pairing && !pairs.some((p) => p.a === id || p.b === id))
                .map((id) => (
                  <button
                    key={id}
                    onClick={() => {
                      savePairs([...pairs, { a: pairing, b: id }])
                      setPairing(null)
                    }}
                  >
                    {nameOf(id)}
                  </button>
                ))}
            </div>
            {pairs.length > 0 && (
              <div className="note">To use an exercise that's already in a superset, split that one up first.</div>
            )}
            <div className="sheetnav">
              <button className="subtle" onClick={() => setPairing(null)}>
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {sheet === 'pullups' && (
        <div className="overlay" onClick={() => setSheet(null)}>
          <div className="sheet" onClick={(e) => e.stopPropagation()}>
            <h3>Only pull-ups today?</h3>
            <div className="note">
              You did {pullsDone} and nothing from {rx.title}.
            </div>
            {pullsShort && <div className="note">{pullsShort}</div>}
            <div className="note">
              Log it as a pull-ups day and nothing else moves — {rx.title} is still next. Finish
              anyway for the usual finish, which moves lifting on to {nxt.title}.
            </div>
            <div className="sheetsection">Suggested changes</div>
            {pullProposals.length === 0 && (
              <div className="note">Nothing changes. The pull-ups are logged, and that's all.</div>
            )}
            {pullProposals.map((p) => (
              <div className="proposalrow" key={p.id}>
                <label>
                  <input
                    type="checkbox"
                    checked={accepted[p.id] ?? true}
                    onChange={(e) => setAccepted((a) => ({ ...a, [p.id]: e.target.checked }))}
                  />
                  <span>{p.label}</span>
                </label>
              </div>
            ))}
            {/* Cancel sits where it does on every other sheet, so the third
                answer gets a row of its own rather than squeezing in beside it. */}
            <div className="cardactions dialogextra">
              <button onClick={() => setSheet('finish')}>Finish anyway</button>
            </div>
            <div className="sheetnav">
              <button className="subtle" onClick={() => setSheet(null)}>
                Cancel
              </button>
              <button className="primary" onClick={confirmPullUpsOnly}>
                Pull-ups only
              </button>
            </div>
          </div>
        </div>
      )}

      {sheet === 'finish' && (
        <div className="overlay" onClick={() => setSheet(null)}>
          <div className="sheet" onClick={(e) => e.stopPropagation()}>
            <h3>Finish {rx.title}?</h3>
            <div className="note">
              Next up: {nxt.title} — Block {nxt.block} · Month {nxt.month} · Week {nxt.week}
              {nxt.blockSwitched && ' (block transition!)'}
            </div>
            {doneCount < totalSets && (
              <div className="note">
                {totalSets - doneCount} set(s) not marked done — only logged work counts toward
                progression.
              </div>
            )}
            <div className="sheetsection">Suggested changes</div>
            {proposals.length === 0 && (
              <div className="note">No progression changes suggested today.</div>
            )}
            {proposals.map((p) => {
              const on = accepted[p.id] ?? true
              const sched = when[p.id] ?? 'now'
              // The ladder's position is part of the session it was earned in,
              // so it moves with the day rather than being scheduled.
              const schedulable = p.kind !== 'fpp-advance' && p.kind !== 'fpp-backoff'
              return (
                <div className="proposalrow" key={p.id}>
                  <label>
                    <input
                      type="checkbox"
                      checked={on}
                      onChange={(e) => setAccepted((a) => ({ ...a, [p.id]: e.target.checked }))}
                    />
                    <span>{p.label}</span>
                  </label>
                  {on && schedulable && (
                    <div className="proposalwhen">
                      <span className="whenlabel">Apply</span>
                      <select
                        value={sched}
                        onChange={(e) =>
                          setWhen((w) => ({ ...w, [p.id]: e.target.value as ChangeSchedule }))
                        }
                      >
                        {SCHEDULE_OPTIONS.map((o) => (
                          <option key={o.value} value={o.value}>
                            {o.label}
                          </option>
                        ))}
                      </select>
                      {sched !== 'now' && (
                        <span className="whendue">→ {describeDue(resolveSchedule(state, sched).due)}</span>
                      )}
                    </div>
                  )}
                </div>
              )
            })}
            {proposals.length > 0 && (
              <div className="note">
                Uncheck anything you don't want — you decide what sticks. Declined suggestions come
                back the next time they're earned. A change set to land later leaves the program
                exactly as it is until then.
              </div>
            )}
            {pending.length > 0 && (
              <>
                <div className="sheetsection">Already scheduled</div>
                {pending.map((c) => (
                  <div className="proposalrow queued" key={c.id}>
                    <span>{c.label}</span>
                    <span className="whendue">{describeDue(c.due)}</span>
                  </div>
                ))}
                <div className="note">Waiting for the position shown. Manage these in Settings.</div>
              </>
            )}
            <div className="sheetnav">
              <button className="subtle" onClick={() => setSheet(null)}>
                Cancel
              </button>
              <button className="primary" onClick={confirm}>
                Finish day
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
