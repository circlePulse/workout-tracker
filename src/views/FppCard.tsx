import { useState } from 'react'
import { FPP_MAX_SUPPORTED, FPP_MIN_MAX, cyclesDone, isRunComplete, todaysLadder } from '../engine/fpp'
import type { ProgramState } from '../engine/types'

export default function FppCard({
  state,
  rungs,
  singles,
  onToggleRung,
  onLogSingle,
  onUndoSingle,
  onGraduate,
  onRetest,
}: {
  state: ProgramState
  /** Owned by the day's draft — the ladder is submitted with the session. */
  rungs: Record<number, boolean>
  /** Singles done this session, also from the draft. */
  singles: number
  onToggleRung: (index: number) => void
  onLogSingle: () => void
  onUndoSingle: () => void
  onGraduate: () => void
  onRetest: (max: number) => void
}) {
  const fpp = state.fpp
  const [retestValue, setRetestValue] = useState('')

  if (fpp.mode === 'singles') {
    // Counted against this session rather than the wall-clock date, so finishing
    // one day and starting the next on the same evening doesn't arrive with the
    // pull-ups already done.
    const today = singles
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
    <div className={`card fppladder${rungsDone && !runDone ? ' done' : ''}`}>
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
            document switches to its 15RM/25RM patterns, which drop reps faster and aren't in the app.
          </div>
        </>
      ) : ladder === 'off' ? (
        <div className="note">
          Rest day — no pull-ups. Completing the session moves the ladder on.
        </div>
      ) : (
        <>
          <div className="suggested">
            <span className="sugglabel">Ladder</span> {ladder?.join(' · ')} — first set all-out, rest
            fully between rungs
          </div>
          <div className="fpprungs">
            {ladder?.map((r, i) => (
              <button key={i} className={`rung${rungs[i] ? ' on' : ''}`} onClick={() => onToggleRung(i)}>
                {r}
              </button>
            ))}
          </div>
          {fpp.paused ? (
            <div className="note">
              <span className="pausenote inline">Ladder paused</span> Tick each rung as you do it.
              Day {fpp.day} repeats until you resume the ladder in Settings.
            </div>
          ) : (
            <div className="note">
              Tick each rung as you do it. Finish them all and the ladder moves on. Finish some and
              it offers to back off a week. Do none and it stays where it is.
            </div>
          )}
        </>
      )}
    </div>
  )
}
