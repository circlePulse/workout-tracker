import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { sessionTitle } from '../../engine/engine'
import {
  bestOf,
  latestText,
  liftHistories,
  liftSeries,
  sessionsByWeek,
  setsText,
  type LiftDay,
  type LiftHistory,
  type LiftKind,
} from '../../engine/lifts'
import { formatDuration, timeUnderTensionSeries, tonnageComparison, tonnageSeries } from '../../engine/trends'
import type { ProgramState, SessionLog } from '../../engine/types'
import { Icon } from '../workout/pictures'
import LiftChart, { Spark } from './LiftChart'
import '../workout/workout.css'
import '../pages.css'

const GROUPS: { kind: LiftKind; label: string }[] = [
  { kind: 'barbell', label: 'Barbell' },
  { kind: 'accessory', label: 'Dumbbells' },
  { kind: 'hold', label: 'Holds' },
  { kind: 'pull-ups', label: 'Pull-ups' },
]

/** Enough to see a block through without drawing a year of rows. */
const DAYS_SHOWN = 8
const WEEKS_SHOWN = 6

export const shortDate = (ts: number) =>
  new Date(ts).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    ...(new Date(ts).getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }),
  })

/**
 * How it's going, by lift. It replaces Trends and History: one drew charts that
 * couldn't be asked about a lift, and the other was a wall of every session. The
 * sessions are still here, one tap away, because a log is worth being able to read.
 */
export default function ProgressView({ state, wide }: { state: ProgramState; wide: boolean }) {
  const [show, setShow] = useState<'lifts' | 'sessions'>('lifts')
  const [picked, setPicked] = useState<string | null>(null)
  const lifts = useMemo(() => liftHistories(state), [state])

  // The list keeps its place, so going through a few lifts isn't scrolling back each time.
  const listAt = useRef(0)
  const pick = (id: string | null) => {
    if (id && !wide) listAt.current = window.scrollY
    setPicked(id)
  }
  useLayoutEffect(() => {
    if (!wide) window.scrollTo(0, picked ? 0 : listAt.current)
  }, [picked, wide])

  if (state.history.length === 0 && lifts.length === 0) {
    return (
      <div className="wk wk-page">
        <h2>Progress</h2>
        <p>Finish a workout and it shows up here.</p>
      </div>
    )
  }

  const lift = lifts.find((l) => l.id === picked) ?? (wide ? lifts[0] : undefined)
  const toggle = (
    <div className="wk-pick" role="group" aria-label="Show">
      {(['lifts', 'sessions'] as const).map((v) => (
        <button key={v} aria-pressed={show === v} onClick={() => setShow(v)}>
          {v === 'lifts' ? 'Lifts' : 'Sessions'}
        </button>
      ))}
    </div>
  )

  if (show === 'lifts' && lift && !wide) {
    return (
      <div className="wk wk-page">
        <div className="wk-back">
          <button className="wk-round" aria-label="Back to all lifts" onClick={() => pick(null)}>
            <Icon name="back" />
          </button>
          <h2>{lift.name}</h2>
        </div>
        <Lift key={lift.id} lift={lift} wide={false} />
      </div>
    )
  }

  return (
    <div className={`wk wk-page${wide ? ' wide' : ''}`}>
      <div className="wk-pagehead">
        <h2>Progress</h2>
        {toggle}
      </div>
      {show === 'sessions' ? (
        <Sessions state={state} />
      ) : (
        <div className={wide ? 'wk-split' : undefined}>
          <div>
            {GROUPS.map(({ kind, label }) => {
              const of = lifts.filter((l) => l.kind === kind)
              return (
                of.length > 0 && (
                  <section key={kind}>
                    <h3 className="wk-label">{label}</h3>
                    <div className="wk-card">
                      {of.map((l) => (
                        <button
                          key={l.id}
                          className={`wk-row wk-liftrow${wide && l === lift ? ' on' : ''}`}
                          aria-current={(wide && l === lift) || undefined}
                          onClick={() => pick(l.id)}
                        >
                          <b>{l.name}</b>
                          <Spark series={liftSeries(l)} />
                          <span className="wk-value">{latestText(l)}</span>
                        </button>
                      ))}
                    </div>
                  </section>
                )
              )
            })}
          </div>
          {wide && lift && (
            <div>
              <h2>{lift.name}</h2>
              <Lift key={lift.id} lift={lift} wide />
            </div>
          )}
        </div>
      )}
    </div>
  )
}

function Lift({ lift, wide }: { lift: LiftHistory; wide: boolean }) {
  const best = bestOf(lift)
  const [all, setAll] = useState(false)
  const newest = [...lift.days].reverse()
  const [at, setAt] = useState<LiftDay>(newest[0])
  const shown = all ? newest : newest.slice(0, DAYS_SHOWN)
  return (
    <>
      <div className="wk-stats">
        <div>
          <b>{best.text}</b>
          <span>Best, {shortDate(best.ts)}</span>
        </div>
        {best.gain && (
          <div>
            <b>{best.gain}</b>
            <span>since {shortDate(lift.days[0].ts)}</span>
          </div>
        )}
      </div>
      {lift.days.length > 1 && (
        <>
          <p className="wk-read" aria-live="polite">
            {shortDate(at.ts)}: {setsText(at.sets)}
          </p>
          <LiftChart
            series={liftSeries(lift)}
            days={lift.days}
            at={at}
            onPick={setAt}
            wide={wide}
            label={`${lift.name} from ${shortDate(lift.days[0].ts)} to ${shortDate(newest[0].ts)}`}
          />
        </>
      )}
      <div className="wk-card">
        {shown.map((d) => (
          <div className="wk-row" key={d.ts}>
            <span>
              <b>{shortDate(d.ts)}</b>
              <small>{d.title}</small>
            </span>
            <span className="wk-did">{setsText(d.sets)}</span>
          </div>
        ))}
        {!all && newest.length > DAYS_SHOWN && (
          <button className="wk-row wk-more" onClick={() => setAll(true)}>
            Show all {newest.length}
          </button>
        )}
      </div>
    </>
  )
}

/** The session's heaviest top set, which is what the day is remembered by. */
function headline(session: SessionLog, day: Map<string, LiftDay>): string {
  const tops = [...day].filter(([, d]) => d.top !== undefined)
  const [name, d] = tops.sort((a, b) => b[1].top! - a[1].top!)[0] ?? [...day][0] ?? []
  if (!name || !d) return session.pullUpsOnly ? 'No pull-ups logged' : 'Nothing logged'
  return `${name} ${setsText(d.sets.slice(0, 1))}`
}

function Sessions({ state }: { state: ProgramState }) {
  const weeks = useMemo(() => sessionsByWeek(state.history), [state.history])
  // What was done in each session, by lift. Read off the lifts so that both
  // halves of this page say the same thing about a day.
  const done = useMemo(() => {
    const by = new Map<number, Map<string, LiftDay>>()
    for (const l of liftHistories(state)) {
      for (const d of l.days) by.set(d.ts, (by.get(d.ts) ?? new Map<string, LiftDay>()).set(l.name, d))
    }
    return by
  }, [state])
  const [open, setOpen] = useState<number | null>(null)
  const [all, setAll] = useState(false)

  const tonnage = tonnageSeries(state).points.at(-1)?.v ?? 0
  const held = timeUnderTensionSeries(state).points.at(-1)?.v ?? 0
  const like = tonnageComparison(tonnage)
  const count = state.history.length

  return (
    <>
      <p>
        {count} session{count === 1 ? '' : 's'}
        {tonnage > 0 && `, ${Math.round(tonnage).toLocaleString('en-US')} lb lifted`}
        {like && ` (${like})`}
        {held > 0 && `, ${formatDuration(held)} of holds`}
      </p>
      <div className="wk-weeks">
        {(all ? weeks : weeks.slice(0, WEEKS_SHOWN)).map((w) => (
          <section key={w.key}>
            <h3 className="wk-label">
              Block {w.block}, Month {w.month}, Week {w.week}
            </h3>
            <div className="wk-card">
              {w.sessions.map((s) => {
                const day = done.get(s.ts) ?? new Map<string, LiftDay>()
                const on = open === s.ts
                return (
                  <div className="wk-session" key={s.ts}>
                    <button className="wk-row" aria-expanded={on} onClick={() => setOpen(on ? null : s.ts)}>
                      <span>
                        <b>{sessionTitle(s)}</b>
                        <small>{headline(s, day)}</small>
                      </span>
                      <small>{shortDate(s.ts)}</small>
                      <Icon name={on ? 'up' : 'down'} />
                    </button>
                    {on && (
                      <dl>
                        {[...day].map(([name, d]) => (
                          <div key={name}>
                            <dt>{name}</dt>
                            <dd>{setsText(d.sets)}</dd>
                          </div>
                        ))}
                      </dl>
                    )}
                  </div>
                )
              })}
            </div>
          </section>
        ))}
      </div>
      {!all && weeks.length > WEEKS_SHOWN && (
        <button className="wk-more" onClick={() => setAll(true)}>
          Show earlier weeks
        </button>
      )}
    </>
  )
}
