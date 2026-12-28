import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import NumField from '../../components/NumField'
import { stepKey, type Lift } from '../../engine/session'
import type { Step } from '../../engine/superset'
import { useMotion } from './motion'
import { Paused, PullUps, Under, Undo } from './parts'
import { BarPicture, Icon } from './pictures'
import type { Opens } from './TwoBars'
import type { Session } from './useSession'

/**
 * The desktop layout: the whole day as one table, with every number typed in
 * place. The next set is white. Enter ticks the set you're in and moves to the
 * one after it, so a session can be logged without leaving the keyboard.
 */
export default function WholeDay({
  s,
  open,
  ask,
  barSlot,
}: {
  s: Session
  open: Opens
  ask: React.ReactNode
  barSlot: HTMLElement | null
}) {
  const { rx, counts, now, onBlock } = s
  const columns = Math.max(...s.lifts.map((l) => l.steps.length))
  const root = useMotion('desk')
  const table = useRef<HTMLTableElement>(null)

  // After Enter, focus goes to the same box of the next set, once ticking this
  // one has made it the next.
  const follow = useRef<'weight' | 'count' | null>(null)
  const focusNext = () => {
    const box = follow.current
    follow.current = null
    if (!box || !now) return
    const boxes = table.current?.querySelectorAll<HTMLInputElement>(`[data-set="${stepKey(now)}"] input`)
    if (boxes?.length) boxes[box === 'weight' ? 0 : boxes.length - 1].focus()
  }
  useEffect(focusNext)
  const enter = (step: Step) => (e: React.KeyboardEvent) => {
    if (e.key !== 'Enter' || !(e.target instanceof HTMLInputElement)) return
    e.preventDefault()
    follow.current = e.target.closest('[data-kind]') ? 'weight' : 'count'
    if (s.at(step).done) focusNext()
    else s.mark(step)
  }

  const row = (lift: Lift, side: '' | 'first' | 'second') => {
    const step = s.current(lift)
    const shown = step ?? lift.steps[lift.steps.length - 1]
    const plates = s.loads.plates(shown)
    // Only for what's being worked on. On every row at once it's just noise.
    const note = step && onBlock?.includes(lift) ? s.loads.note(step) : null
    return (
      <tr key={lift.id} className={side || undefined}>
        <th scope="row">
          <button className="wk-name" onClick={() => open.lift(lift)}>
            <b>{lift.name}</b>
            <span>
              <Under s={s} lift={lift} step={shown} />
            </span>
          </button>
        </th>
        <td>
          <div className="wk-load">
            {plates && <BarPicture plates={plates} />}
            {note && <span className={`wk-note ${note.kind}`}>{note.text}</span>}
          </div>
        </td>
        {Array.from({ length: columns }, (_, i) => {
          const x = lift.steps[i]
          if (!x) return <td key={i} />
          const set = s.draft[x.exIx].sets[x.setIx]
          const asked = s.asked(x)
          const next = now && stepKey(now) === stepKey(x)
          const label = `${lift.name} set ${i + 1}`
          return (
            <td key={i}>
              <div
                className={`wk-cell${set.done ? ' done' : next ? ' next' : ''}`}
                data-set={stepKey(x)}
                onKeyDown={enter(x)}
              >
                {asked.seconds === undefined ? (
                  <>
                    <span data-kind="weight" className="wk-box">
                      <NumField
                        ariaLabel={`${label} weight`}
                        value={set.weight}
                        placeholder={asked.weight?.toString() ?? 'lb'}
                        onChange={(v) => s.setWeight(x, v)}
                      />
                    </span>
                    <span>×</span>
                    <span className="wk-box narrow">
                      <NumField
                        ariaLabel={`${label} reps`}
                        inputMode="numeric"
                        value={set.reps}
                        placeholder={asked.reps?.toString()}
                        onChange={(v) => s.setCount(x, v)}
                      />
                    </span>
                  </>
                ) : (
                  <>
                    <span className="wk-box narrow">
                      <NumField
                        ariaLabel={`${label} seconds`}
                        inputMode="numeric"
                        value={set.seconds}
                        placeholder={asked.seconds.toString()}
                        onChange={(v) => s.setCount(x, v)}
                      />
                    </span>
                    <span>sec</span>
                  </>
                )}
                <button
                  className="wk-tick"
                  aria-pressed={set.done}
                  aria-label={`${label} done`}
                  onClick={() => (set.done ? s.unmark(x) : s.mark(x))}
                >
                  {set.done && <Icon name="tick" />}
                </button>
              </div>
            </td>
          )
        })}
      </tr>
    )
  }

  return (
    <div className="wk wk-desk" ref={root}>
      {/* In the bar at the top, so the first lift starts right under it. */}
      {barSlot &&
        createPortal(
          <>
            <div className="nb-day">
              <h2>{rx.title}</h2>
              <p>
                Week {rx.week}, day {rx.dayNumber}
              </p>
            </div>
            <Undo s={s} />
            <PullUps s={s} onOpen={open.pullUps} />
            <button className="wk-main" onClick={open.finish}>
              Finish day{' '}
              <small>
                {counts.done}/{counts.total}
              </small>
            </button>
          </>,
          barSlot,
        )}
      <Paused s={s} />
      {ask}
      <table className="wk-table" ref={table}>
        <colgroup>
          <col className="wk-collift" />
          <col />
          {Array.from({ length: columns }, (_, i) => (
            <col className="wk-colset" key={i} />
          ))}
        </colgroup>
        <thead>
          <tr>
            <th scope="col">Lift</th>
            <th scope="col">Each side</th>
            {Array.from({ length: columns }, (_, i) => (
              <th scope="col" key={i}>
                Set {i + 1}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {s.blocks.map((block) =>
            block.map((lift, i) => row(lift, block.length === 1 ? '' : i === 0 ? 'first' : 'second')),
          )}
        </tbody>
      </table>
    </div>
  )
}
