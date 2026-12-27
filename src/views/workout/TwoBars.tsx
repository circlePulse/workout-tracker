import { useLayoutEffect, useRef } from 'react'
import { stepKey, type Block, type Lift } from '../../engine/session'
import type { Step } from '../../engine/superset'
import { LoadPicture, Paused, Pips, PullUps, Under, Undo, numbersText } from './parts'
import { Icon } from './pictures'
import type { Session } from './useSession'

/** What the screen can open over itself. */
export interface Opens {
  lift: (lift: Lift) => void
  pullUps: () => void
  menu: () => void
  finish: () => void
}

/**
 * The phone layout. The screen is the two bars: the white half is the one to
 * lift, and tapping it logs the set and lights the other. A tap on a dark half
 * only lights it: the same grey card used to log a set in a superset and move to
 * the next lift otherwise, and nothing on it said which. A lift on its own
 * takes the bigger half and the smaller one says what to set up next.
 */
export default function TwoBars({ s, open, ask, done, trouble }: { s: Session; open: Opens; ask: React.ReactNode; done: React.ReactNode; trouble: React.ReactNode }) {
  const block = s.onBlock
  // What comes after this block, going round to anything skipped earlier.
  const at = block ? s.blocks.indexOf(block) : -1
  const next = [...s.blocks.slice(at + 1), ...s.blocks.slice(0, Math.max(at, 0))]
    .flat()
    .find((l) => s.current(l) !== null)

  return (
    <div className="wk wk-phone">
      <Paused s={s} />
      {ask}
      {!block ? (
        done
      ) : (
        <div className={`wk-halves${block.length === 1 ? ' solo' : ''}`}>
          {block.map((lift) => (
            <Half key={lift.id} s={s} lift={lift} role={lift === s.onLift ? 'lit' : 'waiting'} onEdit={() => open.lift(lift)} />
          ))}
          {block.length === 1 &&
            (next ? (
              <Half key="next" s={s} lift={next} role="next" onEdit={() => open.lift(next)} />
            ) : (
              <section className="wk-half">
                <div className="wk-halfin">
                  <header>
                    <div>
                      <h3>Last lift</h3>
                      <p>Nothing left after this one</p>
                    </div>
                  </header>
                </div>
              </section>
            ))}
        </div>
      )}
      <Strip s={s} on={block} open={open} />
      {trouble}
      {/* The workout's own buttons, where a thumb reaches. The tabs are in the day's menu. */}
      <footer className="nb-foot">
        <Undo s={s} cell />
        <button className="nb-cell" aria-label={`${s.rx.title}, the whole day`} onClick={open.menu}>
          <Icon name="menu" />
          <span>{s.rx.title}</span>
        </button>
        <PullUps s={s} onOpen={open.pullUps} cell />
      </footer>
    </div>
  )
}

function Half({ s, lift, role, onEdit }: { s: Session; lift: Lift; role: 'lit' | 'waiting' | 'next'; onEdit: () => void }) {
  const step = s.current(lift)
  // A finished lift keeps showing its last set, which is what's still on the bar.
  const shown: Step = step ?? lift.steps[lift.steps.length - 1]
  const { weight, reps, seconds } = s.at(shown)
  const note = step && role !== 'next' ? s.loads.note(step) : null
  const unknown = seconds === undefined && weight === null

  // A double tap is one set, not two. Nobody finishes a second one that fast.
  const lastTap = useRef(-Infinity)
  const tap = (e: React.MouseEvent) => {
    if (!step || e.timeStamp - lastTap.current < 400) return
    lastTap.current = e.timeStamp
    if (role !== 'lit') s.jump(lift)
    else if (unknown) onEdit()
    else s.mark(step)
  }

  return (
    <section className={`wk-half ${role}`}>
      {role === 'lit' && <i className="wk-flash" key={stepKey(shown)} />}
      {step && (
        <button
          className="wk-hit"
          onClick={tap}
          aria-label={
            role !== 'lit' ? `Go to ${lift.name}` : unknown ? `Set a weight for ${lift.name}` : `${lift.name}, ${numbersText(s, step)}, done`
          }
        />
      )}
      <div className="wk-halfin">
        <header>
          <div>
            <h3 style={{ '--len': lift.name.length } as React.CSSProperties}>{lift.name}</h3>
            <p>
              {!step ? (
                'All sets done'
              ) : (
                <Under s={s} lift={lift} step={step} first={role === 'next' ? 'Up next' : undefined} />
              )}
            </p>
          </div>
          <button className="wk-round" aria-label={`Change ${lift.name}`} onClick={onEdit}>
            <Icon name="pencil" />
          </button>
        </header>
        <div className="wk-mid">
          <span className={`wk-num${unknown ? ' unknown' : ''}`}>
            {seconds !== undefined ? (
              <>
                {seconds} <small>sec</small>
              </>
            ) : unknown ? (
              'Set a weight'
            ) : (
              <>
                {weight} <small>×</small> {reps}
              </>
            )}
          </span>
          <LoadPicture s={s} step={shown} />
        </div>
        <footer>
          <Pips s={s} lift={lift} />
          {note && <span className={`wk-note ${note.kind}`}>{note.text}</span>}
        </footer>
      </div>
    </section>
  )
}

/** The day's lifts along the bottom, for jumping about. */
function Strip({ s, on, open }: { s: Session; on: Block | null; open: Opens }) {
  const strip = useRef<HTMLDivElement>(null)
  const lit = useRef<HTMLButtonElement>(null)
  const which = on ? s.blocks.indexOf(on) : -1
  useLayoutEffect(() => {
    const line = () => {
      if (strip.current && lit.current) strip.current.scrollLeft = lit.current.offsetLeft - 8
    }
    line()
    // The names change width once their font is in, which left the first one cut off.
    void document.fonts?.ready.then(line)
  }, [which])
  return (
    <div className="wk-strip" ref={strip}>
      {s.blocks.map((block, i) => {
        const left = block.find((l) => s.current(l) !== null)
        return (
          <button
            key={block[0].id}
            ref={i === which ? lit : undefined}
            className={i === which ? 'on' : left ? undefined : 'done'}
            aria-current={i === which || undefined}
            onClick={() => (left ? s.jump(left) : open.lift(block[0]))}
          >
            {block.map((l) => l.name).join(' + ')}
          </button>
        )
      })}
    </div>
  )
}
