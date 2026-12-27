import { useState } from 'react'
import { useDialog } from '../../components/useDialog'
import {
  finishNotes,
  offersPullUpsOnly,
  peekNext,
  proposeChanges,
  proposePullUpsOnly,
  type Proposal,
} from '../../engine/engine'
import type { Acceptance, ChangeSchedule, LoggedExercise } from '../../engine/types'
import { ladderEntry } from '../draft'
import { Icon } from './pictures'
import type { Session } from './useSession'

/** The whole screen on a phone, a dialog on a computer. */
export function FinishDialog({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  const dialog = useDialog(onClose)
  return (
    <div className="overlay" onClick={onClose}>
      <div
        className="sheet wk-finishing"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        ref={dialog}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
      >
        {children}
      </div>
    </div>
  )
}

type When = ChangeSchedule | 'no'

const WHEN: { value: When; label: string }[] = [
  { value: 'now', label: 'Next time' },
  { value: 'next-week', label: 'Next week' },
  { value: 'next-month', label: 'Next month' },
  { value: 'no', label: 'Not now' },
]

/** Something left unticked: said by name, because "4 sets not done" sent you looking for which. */
interface Missed {
  id: string
  name: string
  text: string
  tick: () => void
  untick: () => void
}

/**
 * Finishing a day, on one page: what wasn't ticked, then what changes. It stands
 * in for the Done screen once every set is ticked, so an ordinary finish is one
 * tap, and opens over the workout when finishing early.
 */
export default function FinishDay({
  s,
  onComplete,
  onPullUpsOnly,
  onClose,
}: {
  s: Session
  onComplete: (logged: LoggedExercise[], accepted: Acceptance) => void
  onPullUpsOnly: (logged: LoggedExercise[], accepted: Acceptance) => void
  /** Absent when there is no workout left to go back to. */
  onClose?: () => void
}) {
  const { state, rx, draft, counts } = s
  const { pulls } = counts
  // Decided once, on opening: ticking a missed set here shouldn't take the
  // question away, and pull-ups alone are most likely a pull-ups day.
  const [asksPullUps] = useState(() => offersPullUpsOnly(draft, pulls.done))
  const [pullsOnly, setPullsOnly] = useState(asksPullUps)
  // Only explicit choices, so none can go stale against a recomputed list.
  const [when, setWhen] = useState<Record<string, When>>({})
  const [open, setOpen] = useState(false)
  // Kept after ticking, with the way back, so a wrong tap isn't a lost row.
  const [ticked, setTicked] = useState<Record<string, Missed>>({})

  const ladder = ladderEntry(state, s.rungs)
  const proposals = pullsOnly ? proposePullUpsOnly(state, ladder) : proposeChanges(state, [...draft, ...ladder])
  const notes = pullsOnly ? [] : finishNotes(state, draft)
  // An unfinished ladder stays on its day unless you say otherwise.
  const whenOf = (p: Proposal): When => when[p.id] ?? (p.kind === 'fpp-backoff' ? 'no' : 'now')
  const choose = (p: Proposal, value: When) => setWhen((w) => ({ ...w, [p.id]: value }))

  const isLadder = (p: Proposal) => p.kind === 'fpp-advance' || p.kind === 'fpp-backoff'
  const backOff = proposals.find((p) => p.kind === 'fpp-backoff')
  const advance = proposals.find((p) => p.kind === 'fpp-advance')
  // What you did differently or missed is shown outright. Increases are the
  // program doing what it always does, so they fold up into one line.
  const downs = proposals.filter((p) => p.kind === 'barbell-miss')
  const saves = proposals.filter((p) => p.kind === 'weight-update')
  const ups = proposals.filter((p) => !isLadder(p) && !downs.includes(p) && !saves.includes(p))
  const taken = ups.filter((p) => whenOf(p) !== 'no')
  // A weekly jump can be resized downwards, and that isn't an increase.
  const word = ups.some((p) => p.kind === 's1-step') ? 'change' : 'increase'

  const missed: Missed[] = []
  if (pulls.done < pulls.total) {
    const single = state.fpp.mode === 'singles'
    const { rungs, singles } = s
    missed.push({
      id: 'pull-ups',
      name: 'Pull-ups',
      text: pulls.done === 0 ? 'Not done' : `${pulls.total - pulls.done} of ${pulls.total} ${single ? 'singles' : 'rungs'} not ticked`,
      tick: () =>
        single ? s.setSingles(pulls.total) : s.setRungs(Object.fromEntries(Array.from({ length: pulls.total }, (_, i) => [i, true]))),
      untick: () => (single ? s.setSingles(singles) : s.setRungs(rungs)),
    })
  }
  for (const lift of pullsOnly ? [] : s.lifts) {
    const left = lift.steps.filter((x) => !s.at(x).done)
    if (!left.length) continue
    missed.push({
      id: lift.id,
      name: lift.name,
      text: left.length === lift.steps.length ? 'Not done' : `${left.length} of ${lift.steps.length} sets not ticked`,
      tick: () => s.setDone(left, true),
      untick: () => s.setDone(left, false),
    })
  }
  const rows = [...Object.values(ticked), ...missed.filter((m) => !ticked[m.id])]
  const nothing = counts.done === 0

  const finish = () => {
    onClose?.()
    const accepted: Record<string, ChangeSchedule> = {}
    for (const p of proposals) {
      const at = whenOf(p)
      if (at !== 'no') accepted[p.id] = at
    }
    if (pullsOnly) onPullUpsOnly(ladder, accepted)
    else onComplete([...draft, ...ladder], accepted)
  }

  const next = peekNext(state)
  const starts = next.blockSwitched ? `, starting Block ${next.block}` : next.monthRolled ? `, starting Month ${next.month}` : ''
  const sets = draft.flatMap((ex) => ex.sets)
  const pulled = state.fpp.mode === 'singles' ? `${s.singles} pull-ups` : `${pulls.done} of ${pulls.total} pull-up rungs`

  const row = (p: Proposal) => (
    <div className="wk-row" key={p.id}>
      <span>
        <b>{p.change.name}</b>
        <small>
          {p.change.from} → {p.change.to}
          {p.change.note && <i>{p.change.note}</i>}
        </small>
      </span>
      <select value={whenOf(p)} aria-label={`When ${p.change.name} changes`} onChange={(e) => choose(p, e.target.value as When)}>
        {WHEN.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  )

  return (
    <div className="wk-finish">
      <div className="wk-finishin">
        <h3>{onClose ? rx.title : 'All done'}</h3>
        <p>
          {sets.filter((x) => x.done).length} of {sets.length} sets
          {pulls.total > 0 && ` · ${pulled}`}
        </p>
        <p>
          Next: {pullsOnly ? rx.title : next.title}
          {!pullsOnly && starts}
        </p>

        {asksPullUps && (
          <div className="wk-pick" role="group" aria-label="What to log">
            <button aria-pressed={pullsOnly} onClick={() => setPullsOnly(true)}>
              Only pull-ups
            </button>
            <button aria-pressed={!pullsOnly} onClick={() => setPullsOnly(false)}>
              The whole day
            </button>
          </div>
        )}

        <div className="wk-finishcols">
          {nothing && Object.keys(ticked).length === 0 ? (
            <section className="wk-card lit">
              <div className="wk-row">
                <span>
                  <b>Nothing is ticked</b>
                  <small>Finishing skips this day</small>
                </span>
              </div>
            </section>
          ) : (
            (rows.length > 0 || backOff) && (
              <section className="wk-card lit" aria-label="Not ticked">
                {rows.map((m) => (
                  <div className="wk-row" key={m.id}>
                    <span>
                      <b>{m.name}</b>
                      <small>{ticked[m.id] ? 'Ticked' : m.text}</small>
                    </span>
                    {ticked[m.id] ? (
                      <button
                        onClick={() => {
                          m.untick()
                          setTicked(({ [m.id]: _, ...rest }) => rest)
                        }}
                      >
                        Undo
                      </button>
                    ) : (
                      <button
                        onClick={() => {
                          m.tick()
                          setTicked((t) => ({ ...t, [m.id]: m }))
                        }}
                      >
                        I did {m.id === 'pull-ups' ? 'them' : 'it'}
                      </button>
                    )}
                  </div>
                ))}
                {backOff && (
                  <div className="wk-pick" role="group" aria-label="Where the ladder goes next">
                    <button aria-pressed={whenOf(backOff) === 'no'} onClick={() => choose(backOff, 'no')}>
                      Repeat {backOff.change.from}
                    </button>
                    <button aria-pressed={whenOf(backOff) !== 'no'} onClick={() => choose(backOff, 'now')}>
                      Go back to {backOff.change.to}
                    </button>
                  </div>
                )}
              </section>
            )
          )}

          <div>
            {downs.length > 0 && (
              <section className="wk-card">
                <h4>Goes down</h4>
                {downs.map(row)}
              </section>
            )}
            {saves.length > 0 && (
              <section className="wk-card">
                <h4>You used different weights. Keep them?</h4>
                {saves.map(row)}
              </section>
            )}
            {!nothing && !pullsOnly && (
              <section className="wk-card">
                {ups.length > 0 ? (
                  <button className="wk-row" aria-expanded={open} onClick={() => setOpen(!open)}>
                    <span>
                      <b>
                        {taken.length || 'No'} {word}
                        {taken.length === 1 ? '' : 's'}
                      </b>
                      {!open && <small>{taken.map((p) => p.change.name).join(', ')}</small>}
                    </span>
                    <Icon name={open ? 'up' : 'down'} />
                  </button>
                ) : (
                  <div className="wk-row">
                    <b>No increases today</b>
                  </div>
                )}
                {open && ups.map(row)}
              </section>
            )}
            {advance && (
              <section className="wk-card">
                <div className="wk-row">
                  <b>Pull-up ladder</b>
                  <span className="wk-value">{advance.change.to} next</span>
                </div>
              </section>
            )}
            {notes.map((n) => (
              <p className="wk-aside" key={n}>
                {n}
              </p>
            ))}
          </div>
        </div>
      </div>
      <div className="wk-finishfoot">
        <button className="wk-main" onClick={finish}>
          {pullsOnly ? 'Log pull-ups' : 'Finish day'}
        </button>
        {onClose && <button onClick={onClose}>Keep training</button>}
      </div>
    </div>
  )
}
