import { useMemo, useState } from 'react'
import {
  SCHEDULE_OPTIONS,
  describeDue,
  finishNotes,
  offersPullUpsOnly,
  peekNext,
  proposeChanges,
  proposePullUpsOnly,
  resolveSchedule,
} from '../engine/engine'
import { useDialog } from '../components/useDialog'
import { countSets, ladderEntry } from './draft'
import type { Acceptance, ChangeSchedule, LoggedExercise, ProgramState } from '../engine/types'

/**
 * Finishing a day: what the session changes, and whether it was a session at
 * all. Mounted when Finish day is pressed and gone when it's answered, so the
 * choices in it start fresh each time.
 */
export default function FinishSheets({
  state,
  title,
  draft,
  rungs,
  singles,
  onComplete,
  onPullUpsOnly,
  onClose,
}: {
  state: ProgramState
  title: string
  draft: LoggedExercise[]
  rungs: Record<number, boolean>
  singles: number
  onComplete: (logged: LoggedExercise[], accepted: Acceptance) => void
  onPullUpsOnly: (logged: LoggedExercise[], accepted: Acceptance) => void
  onClose: () => void
}) {
  const dialog = useDialog(onClose)
  const { done: doneCount, total: totalSets, pulls } = countSets(state, draft, rungs, singles)
  const fppEntry = ladderEntry(state, rungs)

  // Pull-ups done and not one other set ticked opens the pull-ups-only sheet
  // first; anything else ticked, or nothing at all, opens the usual one.
  const [sheet, setSheet] = useState<'pullups' | 'finish'>(() =>
    offersPullUpsOnly(draft, pulls.done) ? 'pullups' : 'finish',
  )
  // Proposals default to accepted and to taking effect now; these records hold
  // only explicit choices, so neither can go stale against a recomputed list.
  const [accepted, setAccepted] = useState<Record<string, boolean>>({})
  const [when, setWhen] = useState<Record<string, ChangeSchedule>>({})
  const proposals = useMemo(() => proposeChanges(state, [...draft, ...fppEntry]), [state, draft, rungs])
  const pullProposals = useMemo(() => proposePullUpsOnly(state, fppEntry), [state, rungs])
  const notes = useMemo(() => finishNotes(state, draft), [state, draft])
  const nxt = useMemo(() => peekNext(state), [state])
  const pending = state.pending ?? []

  const confirm = () => {
    onClose()
    const acceptance: Record<string, ChangeSchedule> = {}
    for (const p of proposals) {
      if (accepted[p.id] ?? true) acceptance[p.id] = when[p.id] ?? 'now'
    }
    onComplete([...draft, ...fppEntry], acceptance)
  }

  const confirmPullUpsOnly = () => {
    onClose()
    const acceptance: Record<string, ChangeSchedule> = {}
    for (const p of pullProposals) {
      if (accepted[p.id] ?? true) acceptance[p.id] = 'now'
    }
    onPullUpsOnly(fppEntry, acceptance)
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

  if (sheet === 'pullups') {
    return (
      <div className="overlay" onClick={onClose}>
        <div className="sheet" role="dialog" aria-modal="true" aria-label="Only pull-ups today?" ref={dialog} tabIndex={-1} onClick={(e) => e.stopPropagation()}>
          <h3>Only pull-ups today?</h3>
          <div className="note">
            You did {pullsDone} and nothing from {title}.
          </div>
          {pullsShort && <div className="note">{pullsShort}</div>}
          <div className="note">
            Log it as a pull-ups day and nothing else moves — {title} is still next. Finish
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
            <button className="subtle" onClick={onClose}>
              Cancel
            </button>
            <button className="primary" onClick={confirmPullUpsOnly}>
              Pull-ups only
            </button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="overlay" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={`Finish ${title}?`} ref={dialog} tabIndex={-1} onClick={(e) => e.stopPropagation()}>
        <h3>Finish {title}?</h3>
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
        {notes.map((n) => (
          <div className="note" key={n}>
            {n}
          </div>
        ))}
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
          <button className="subtle" onClick={onClose}>
            Cancel
          </button>
          <button className="primary" onClick={confirm}>
            Finish day
          </button>
        </div>
      </div>
    </div>
  )
}
