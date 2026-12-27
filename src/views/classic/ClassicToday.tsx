import { useMemo, useState } from 'react'
import { draftKey, getPrescription, jumpFrom } from '../../engine/engine'
import { hasDumbbells, hasPlates, platesFor } from '../../engine/plates'
import { accessoryDef } from '../../engine/program'
import { BarbellLoad, DumbbellLoad, PlateLegend } from './LoadPanel'
import FppCard from '../FppCard'
import EditExerciseDialog from '../EditExerciseDialog'
import FinishSheets from '../FinishSheets'
import { countSets, draftFrom, fillBlanks, mergeDraft, sameAsSuggested } from '../draft'
import NumField from '../../components/NumField'
import { CheckIcon, PencilIcon, RestoreIcon, TurnIcon } from '../../components/Icons'
import type { TodayProps } from '../TodayView'
import type { LoggedExercise, PrescribedExercise, Turn } from '../../engine/types'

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

/**
 * The workout screen as it was before Two bars and Whole day: a card an
 * exercise, done as straight sets. Kept so it can be gone back to, from
 * Settings, and still the one Plain mode and Windows 98 use.
 *
 * It is on its own in this folder, along with its load panel, so that dropping
 * it later is deleting the folder, the switch, and the styles only it uses.
 */
export default function ClassicToday({
  state,
  onComplete,
  onPullUpsOnly,
  reopen,
  onDraftChange,
  onStateChange,
  onEditWeights,
  fpp,
}: TodayProps) {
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

  // What's on the bar when each barbell card comes up: whatever the last one
  // left there. A weight that can't be loaded leaves it unknown, so the card
  // after it just says what to load rather than what to change.
  const eq = state.equipment
  const barBefore: ({ plates: number[]; from: string } | null)[] = []
  if (hasPlates(eq)) {
    let last: { plates: number[]; from: string; id: string; type?: string } | null = null
    rx.exercises.forEach((ex, i) => {
      if (ex.kind !== 'barbell') return
      barBefore[i] = last && {
        plates: last.plates,
        from: last.id !== ex.id ? last.from : last.type === 'S1' ? 'your top set' : 'your last sets',
      }
      const w = weightNow(i)
      const plates = w === null ? null : platesFor(eq, w)
      last = plates && { plates, from: ex.name, id: ex.id, type: ex.type }
    })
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

  const { done: doneCount, total: totalSets } = countSets(state, draft, rungs, singles)
  const [finishing, setFinishing] = useState(false)
  const [editing, setEditing] = useState<string | null>(null)

  return (
    <>
      <div className="header">
        <h2>{rx.title}</h2>
        <div className="pos">
          Day {rx.dayNumber} of {rx.cycleLength} · Block {rx.block} · Month {rx.month} · Week {rx.week}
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

      {reopen && (
        <div className="card">
          <div className="note">{reopen.title} is saved.</div>
          <div className="cardactions">
            <button onClick={reopen.undo}>Reopen it</button>
          </div>
        </div>
      )}

      {/* Asked once, where the answer gets used. Turned down, it stays down, and
          My weights is still there in Settings. */}
      {!hasPlates(eq) && !hasDumbbells(eq) && !state.equipmentDismissed && (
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
            {ex.pushReps && (
              <span className="badge push">Push reps</span>
            )}
            {ex.rpe && <span className="rpe">RPE {ex.rpe}</span>}
            <button
              className="editbtn"
              title={`Change what ${ex.name} suggests later`}
              aria-label={`Change what ${ex.name} suggests later`}
              onClick={() => setEditing(`${ex.id}-${exIx}`)}
            >
              <PencilIcon />
            </button>
          </div>
          {(ex.wave || ex.flags.length > 0) && (
            <div className="flags">
              {[ex.wave, ...ex.flags].filter(Boolean).map((f) => (
                <span className="flag" key={f}>
                  {f}
                </span>
              ))}
            </div>
          )}
          <div className="suggested">
            <span className="sugglabel">Suggested</span> {suggestionText(ex)}
          </div>
          {ex.kind === 'barbell' && hasPlates(eq) && weightNow(exIx) !== null && (
            <BarbellLoad
              eq={eq}
              weight={weightNow(exIx)!}
              ideal={ex.idealWeight}
              before={barBefore[exIx] ?? null}
              onPick={(w) => setWeight(exIx, w)}
              onEditWeights={onEditWeights}
            />
          )}
          {ex.kind === 'accessory' && hasDumbbells(eq) && weightNow(exIx) !== null && (
            <DumbbellLoad
              eq={eq}
              count={accessoryDef(ex.id)?.dumbbells ?? 2}
              weight={weightNow(exIx)!}
              ideal={ex.idealWeight}
              jump={jumpFrom(state, ex.id, weightNow(exIx)!)}
              held={!!state.accessories[ex.id]?.holdWeight}
              increment={state.accessories[ex.id]?.increment ?? 5}
              threshold={accessoryDef(ex.id)?.threshold ?? 0}
              onPick={(w) => setWeight(exIx, w)}
              onEditWeights={onEditWeights}
            />
          )}
          {draft[exIx]?.sets.map((set, setIx) => (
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
              <TurnChip turn={ex.sets[setIx]?.turn} />
              {rx.exercises[exIx]?.sets[setIx] && !sameAsSuggested(set, rx.exercises[exIx].sets[setIx]) && (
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
          ))}
          <div className="cardactions">
            <button onClick={() => toggleAll(exIx, allDone)}>
              {allDone ? (
                'Unmark all'
              ) : (
                <>
                  Mark all done <CheckIcon />
                </>
              )}
            </button>
          </div>
          {ex.note && <div className="note">{ex.note}</div>}
        </div>
        )
      })}
      </div>
      {barBefore.some(Boolean) && <PlateLegend />}

      <div className="completebar">
        <button className="primary" onClick={() => setFinishing(true)}>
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

      {finishing && (
        <FinishSheets
          state={state}
          title={rx.title}
          draft={draft}
          rungs={rungs}
          singles={singles}
          onComplete={onComplete}
          onPullUpsOnly={onPullUpsOnly}
          onClose={() => setFinishing(false)}
        />
      )}
    </>
  )
}
