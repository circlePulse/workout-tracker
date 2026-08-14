import { useEffect, useMemo, useState } from 'react'
import { getPrescription, peekNext, proposeChanges } from '../engine/engine'
import { todaysLadder } from '../engine/fpp'
import FppCard from './FppCard'
import type { LoggedExercise, PrescribedExercise, PrescribedSet, ProgramState } from '../engine/types'
import { loadDraft, saveDraft } from '../state/storage'

const DAY_NAMES: Record<string, string> = {
  TUE: 'Tuesday',
  THU: 'Thursday',
  FRI: 'Friday',
  SAT: 'Saturday',
  SUN: 'Sunday',
}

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

function sameAsSuggested(logged: LoggedExercise['sets'][number], suggested: PrescribedSet): boolean {
  return (
    (logged.weight ?? null) === suggested.weight &&
    logged.reps === suggested.reps &&
    logged.seconds === suggested.seconds
  )
}

// Backfill fields the saved draft is missing from the current prescription,
// so weights entered in Settings mid-day show up without clobbering edits.
function mergeDraft(saved: LoggedExercise[], exercises: PrescribedExercise[]): LoggedExercise[] {
  const fresh = draftFrom(exercises)
  if (saved.length !== fresh.length) return fresh
  return fresh.map((ex, i) => {
    const savedEx = saved[i]
    if (savedEx.id !== ex.id || savedEx.sets.length !== ex.sets.length) return ex
    return {
      ...ex,
      sets: ex.sets.map((s, j) => {
        const sv = savedEx.sets[j]
        return {
          ...s,
          weight: sv.weight ?? s.weight,
          reps: sv.reps ?? s.reps,
          seconds: sv.seconds ?? s.seconds,
          done: sv.done,
          rpe: sv.rpe,
          gripFatigue: sv.gripFatigue,
        }
      }),
    }
  })
}

export default function TodayView({
  state,
  onComplete,
  onFppLog,
  onFppUndo,
  fpp,
}: {
  state: ProgramState
  onComplete: (logged: LoggedExercise[], acceptedIds: string[]) => void
  onFppLog: () => void
  onFppUndo: () => void
  fpp: {
    onGraduate: () => void
    onRetest: (max: number) => void
  }
}) {
  const rx = useMemo(() => getPrescription(state), [state])
  const dayKey = `${rx.block}-${rx.month}-${rx.week}-${rx.dayLabel}`

  const initDraft = (key: string, exercises: PrescribedExercise[]) => {
    const saved = loadDraft<LoggedExercise[]>(key)
    return saved ? mergeDraft(saved, exercises) : draftFrom(exercises)
  }

  // The draft is keyed to the day and re-derived *during* render when the day
  // changes. Doing this in an effect would leave one render where the previous
  // day's draft is paired with the new day's prescription.
  const [tracked, setTracked] = useState(() => ({ key: dayKey, sets: initDraft(dayKey, rx.exercises) }))
  let draft = tracked.sets
  if (tracked.key !== dayKey) {
    draft = initDraft(dayKey, rx.exercises)
    setTracked({ key: dayKey, sets: draft })
  }
  const setDraft = (fn: (d: LoggedExercise[]) => LoggedExercise[]) =>
    setTracked((t) => ({ key: t.key, sets: fn(t.sets) }))

  // The pull-up ladder is part of the session now, so its rungs live alongside
  // the draft and clear when the day does.
  const [rungs, setRungs] = useState<Record<number, boolean>>({})
  const [rungDay, setRungDay] = useState(state.fpp.day)
  if (rungDay !== state.fpp.day) {
    setRungDay(state.fpp.day)
    setRungs({})
  }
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

  useEffect(() => {
    saveDraft(dayKey, draft)
  }, [dayKey, draft])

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
  const toggleAll = (exIx: number, allDone: boolean) => {
    setDraft((d) =>
      d.map((ex, i) =>
        i === exIx
          ? {
              ...ex,
              sets: ex.sets.map((s, j) =>
                allDone
                  ? { ...s, done: false } // keeps the numbers, just unticks
                  : { ...fillBlanks(s, rx.exercises[exIx]?.sets[j]), done: true },
              ),
            }
          : ex,
      ),
    )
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

  const doneCount = draft.reduce((n, ex) => n + ex.sets.filter((s) => s.done).length, 0)
  const totalSets = draft.reduce((n, ex) => n + ex.sets.length, 0)

  const [confirming, setConfirming] = useState(false)
  const [accepted, setAccepted] = useState<Record<string, boolean>>({})
  const proposals = useMemo(() => proposeChanges(state, [...draft, ...fppEntry()]), [state, draft, rungs])
  const nxt = useMemo(() => peekNext(state), [state])

  // Proposals default to accepted; `accepted` only records explicit unchecks,
  // so it can never go stale against a recomputed proposal list.
  const openConfirm = () => {
    setAccepted({})
    setConfirming(true)
  }

  const confirm = () => {
    setConfirming(false)
    onComplete(
      [...draft, ...fppEntry()],
      proposals.filter((p) => accepted[p.id] ?? true).map((p) => p.id),
    )
  }

  return (
    <>
      <div className="header">
        <h2>{DAY_NAMES[rx.dayLabel]}</h2>
        <div className="pos">
          Block {rx.block} · Month {rx.month} · Week {rx.week}
        </div>
      </div>

      <FppCard
        state={state}
        rungs={rungs}
        onToggleRung={(i) => setRungs((x) => ({ ...x, [i]: !x[i] }))}
        onLogSingle={onFppLog}
        onUndoSingle={onFppUndo}
        onGraduate={fpp.onGraduate}
        onRetest={fpp.onRetest}
      />

      <div className="cardgrid">
      {rx.exercises.map((ex, exIx) => {
        const sets = draft[exIx]?.sets ?? []
        const allDone = sets.length > 0 && sets.every((s) => s.done)
        return (
        <div className={`card${allDone ? ' done' : ''}`} key={`${ex.id}-${exIx}`}>
          <div className="titlerow">
            <h3>{ex.name}</h3>
            {ex.type && (
              <span className={`badge ${ex.type === 'S1' ? 's1' : ex.type === 'S2' ? 's2' : 'maint'}`}>
                {ex.type === 'MAINT' ? 'Maintenance' : ex.type}
              </span>
            )}
            {ex.kind === 'accessory' && ex.flags.includes('Push reps today') && (
              <span className="badge push">Push reps</span>
            )}
            {ex.rpe && <span className="rpe">RPE {ex.rpe}</span>}
          </div>
          {ex.flags.filter((f) => f !== 'Push reps today' && f !== 'Maintenance').length > 0 && (
            <div className="flags">
              {ex.flags
                .filter((f) => f !== 'Push reps today' && f !== 'Maintenance')
                .map((f) => (
                  <span className="flag" key={f}>
                    {f}
                  </span>
                ))}
            </div>
          )}
          <div className="suggested">
            <span className="sugglabel">Suggested</span> {suggestionText(ex)}
          </div>
          {draft[exIx]?.sets.map((set, setIx) => (
            <div className={`setrow${set.done ? ' done' : ''}`} key={setIx}>
              <span className="setlabel">S{setIx + 1}</span>
              {set.seconds === undefined ? (
                <>
                  <input
                    type="number"
                    inputMode="decimal"
                    value={set.weight ?? ''}
                    placeholder="wt"
                    onChange={(e) =>
                      updateSet(exIx, setIx, { weight: e.target.value === '' ? undefined : Number(e.target.value) })
                    }
                  />
                  <span className="unit">lb ×</span>
                  <input
                    type="number"
                    inputMode="numeric"
                    value={set.reps ?? ''}
                    onChange={(e) =>
                      updateSet(exIx, setIx, { reps: e.target.value === '' ? undefined : Number(e.target.value) })
                    }
                  />
                  <span className="unit">reps</span>
                </>
              ) : (
                <>
                  <input
                    type="number"
                    inputMode="numeric"
                    value={set.seconds ?? ''}
                    onChange={(e) =>
                      updateSet(exIx, setIx, { seconds: e.target.value === '' ? undefined : Number(e.target.value) })
                    }
                  />
                  <span className="unit">sec</span>
                  {ex.gripFatigueTaggable && !set.done && (
                    <label className="gf">
                      <input
                        type="checkbox"
                        checked={set.gripFatigue ?? false}
                        onChange={(e) => updateSet(exIx, setIx, { gripFatigue: e.target.checked })}
                      />
                      grip fatigue
                    </label>
                  )}
                </>
              )}
              {rx.exercises[exIx]?.sets[setIx] && !sameAsSuggested(set, rx.exercises[exIx].sets[setIx]) && (
                <button
                  className="resetset"
                  title="Restore the suggested numbers"
                  onClick={() => resetSet(exIx, setIx)}
                >
                  ↺
                </button>
              )}
              <input
                type="checkbox"
                checked={set.done}
                onChange={(e) => markDone(exIx, setIx, e.target.checked)}
              />
            </div>
          ))}
          <div className="cardactions">
            <button onClick={() => toggleAll(exIx, allDone)}>
              {allDone ? 'Unmark all' : 'Mark all done ✓'}
            </button>
          </div>
          {ex.note && <div className="note">{ex.note}</div>}
        </div>
        )
      })}
      </div>

      <div className="completebar">
        <button className="primary" onClick={openConfirm}>
          Complete {DAY_NAMES[rx.dayLabel]} ({doneCount}/{totalSets} sets)
        </button>
      </div>

      {confirming && (
        <div className="overlay" onClick={() => setConfirming(false)}>
          <div className="sheet" onClick={(e) => e.stopPropagation()}>
            <h3>Finish {DAY_NAMES[rx.dayLabel]}?</h3>
            <div className="note">
              Next up: {DAY_NAMES[nxt.dayLabel]} — Block {nxt.block} · Month {nxt.month} · Week {nxt.week}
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
            {proposals.map((p) => (
              <label className="proposalrow" key={p.id}>
                <input
                  type="checkbox"
                  checked={accepted[p.id] ?? true}
                  onChange={(e) => setAccepted((a) => ({ ...a, [p.id]: e.target.checked }))}
                />
                <span>{p.label}</span>
              </label>
            ))}
            {proposals.length > 0 && (
              <div className="note">Uncheck anything you don't want — you decide what sticks. Declined suggestions come back the next time they're earned.</div>
            )}
            <div className="sheetnav">
              <button className="subtle" onClick={() => setConfirming(false)}>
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
