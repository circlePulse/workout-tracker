import { useState } from 'react'
import { fppCountForDate } from '../engine/engine'
import { FPP_MAX_SUPPORTED, FPP_MIN_MAX, cyclesDone, isRunComplete, todaysLadder } from '../engine/fpp'
import type { ProgramState } from '../engine/types'

export default function FppCard({
  state,
  onLogSingle,
  onUndoSingle,
  onLogLadder,
  onBackOff,
  onGraduate,
  onRetest,
}: {
  state: ProgramState
  onLogSingle: () => void
  onUndoSingle: () => void
  onLogLadder: (reps: number[]) => void
  onBackOff: () => void
  onGraduate: () => void
  onRetest: (max: number) => void
}) {
  const fpp = state.fpp
  const [rungs, setRungs] = useState<Record<number, boolean>>({})
  const [shownDay, setShownDay] = useState(fpp.day)
  const [retestValue, setRetestValue] = useState('')
  if (shownDay !== fpp.day) {
    setShownDay(fpp.day)
    setRungs({})
  }

  if (fpp.mode === 'singles') {
    const today = fppCountForDate(state)
    // Hitting the goal finishes the day's pull-ups, the same as ticking every
    // set of an exercise. Going past it still counts as done.
    const goalMet = fpp.goal > 0 && today >= fpp.goal
    return (
      <div className={`card fppcard${goalMet ? ' done' : ''}`}>
        <div className="count">
          {today}
          <small> / {fpp.goal}</small>
        </div>
        <div className="grow">
          <h3>Pull-ups (FPP)</h3>
          <div className="note">Greased singles spread through the day. Never to failure.</div>
        </div>
        <button className="subtle" onClick={onUndoSingle} disabled={today === 0}>
          −
        </button>
        <button className="primary" onClick={onLogSingle}>
          +1
        </button>
      </div>
    )
  }

  const ladder = todaysLadder(fpp)
  const runDone = isRunComplete(fpp)
  const rungsDone =
    Array.isArray(ladder) && ladder.length > 0 && ladder.every((_, i) => rungs[i])

  return (
    <div className={`card${rungsDone && !runDone ? ' done' : ''}`}>
      <div className="titlerow">
        <h3>Pull-ups (FPP)</h3>
        <span className="badge s1">
          {fpp.table} · Day {fpp.day}
        </span>
      </div>

      {runDone ? (
        <>
          <div className="flag">
            {fpp.table === '3RM'
              ? 'Ladder complete — ready to move up to the 5RM program.'
              : `${cyclesDone(fpp)} cycles done — take 2–3 days off, then retest your max.`}
          </div>
          <div className="note">
            The document expects your max to climb 2.5–3× over a run, so retest before reprogramming.
          </div>
          <div className="fpprungs">
            <input
              type="number"
              inputMode="numeric"
              placeholder="max"
              value={retestValue}
              onChange={(e) => setRetestValue(e.target.value)}
            />
            <button
              className="primary"
              onClick={() => {
                const n = Number(retestValue)
                if (n >= FPP_MIN_MAX) onRetest(n)
              }}
              disabled={Number(retestValue) < FPP_MIN_MAX}
            >
              Reprogram from new max
            </button>
            {fpp.table === '3RM' && (
              <button onClick={onGraduate}>Move up to 5RM</button>
            )}
          </div>
          <div className="note">
            Enter {FPP_MIN_MAX}–{FPP_MAX_SUPPORTED} strict reps in a row. Above {FPP_MAX_SUPPORTED} the
            document switches to its 15RM/25RM patterns, which drop reps faster and aren't specced here.
          </div>
        </>
      ) : ladder === 'off' ? (
        <>
          <div className="flag">Rest day — no pull-ups today.</div>
          <div className="cardactions">
            <button className="primary" onClick={() => onLogLadder([])}>
              Mark rest day done
            </button>
          </div>
        </>
      ) : (
        <>
          <div className="suggested">
            <span className="sugglabel">Ladder</span> {ladder?.join(' · ')} — first set all-out, rest
            fully between rungs
          </div>
          <div className="fpprungs">
            {ladder?.map((r, i) => (
              <button
                key={i}
                className={`rung${rungs[i] ? ' on' : ''}`}
                onClick={() => setRungs((x) => ({ ...x, [i]: !x[i] }))}
              >
                {r}
              </button>
            ))}
          </div>
          <div className="cardactions">
            <button className="primary" onClick={() => onLogLadder(ladder ?? [])}>
              Log day &amp; advance
            </button>
            <button className="subtle" onClick={onBackOff}>
              Snag — back off a week
            </button>
          </div>
        </>
      )}
    </div>
  )
}
