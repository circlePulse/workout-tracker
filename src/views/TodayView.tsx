import { useMemo, useState } from 'react'
import {
  SCHEDULE_OPTIONS,
  describeDue,
  draftKey,
  getPrescription,
  jumpFrom,
  offersPullUpsOnly,
  peekNext,
  proposeChanges,
  proposePullUpsOnly,
  resolveSchedule,
} from '../engine/engine'
import { pullUpSets, todaysLadder } from '../engine/fpp'
import FppCard from './FppCard'
import { BarbellLoad, DumbbellLoad, PlateLegend } from './LoadPanel'
import { hasDumbbells, hasPlates, platesFor } from '../engine/plates'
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
            {ex.kind === 'accessory' && ex.flags.includes('Push reps today') && (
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
