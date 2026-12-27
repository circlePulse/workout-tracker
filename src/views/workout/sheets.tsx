import { useEffect } from 'react'
import NumField from '../../components/NumField'
import { accessoryDef } from '../../engine/program'
import { hasDumbbells } from '../../engine/plates'
import { stepKey, type Lift } from '../../engine/session'
import type { Step } from '../../engine/superset'
import { TURN_NAMES, Pips, weightsText } from './parts'
import { Icon } from './pictures'
import type { Session } from './useSession'

/** Slides up on a phone, sits in the middle on a computer. */
export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])
  return (
    <div className="overlay" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div className="wk-sheethead">
          <h3>{title}</h3>
          <button className="wk-round" aria-label="Close" onClick={onClose}>
            <Icon name="close" />
          </button>
        </div>
        {children}
      </div>
    </div>
  )
}

/** Everything about one lift: its numbers, its partner, and what is planned for later. */
export function LiftSheet({
  s,
  lift,
  onPlan,
  onEditWeights,
  onClose,
}: {
  s: Session
  lift: Lift
  /** Opens what the program suggests from a later session on. */
  onPlan: (exIx: number) => void
  onEditWeights: () => void
  onClose: () => void
}) {
  const exIxs = [...new Set(lift.steps.map((x) => x.exIx))]
  const slots = exIxs.map((ix) => s.rx.exercises[ix])
  const nameOf = (ix: number) =>
    slots.length === 1 ? '' : lift.steps.some((x) => x.exIx === ix && x.top) ? 'top set' : 'working sets'
  const flags = slots.flatMap((ex) => ex.flags).filter((f) => f !== 'Push reps today' && f !== 'Maintenance' && !f.startsWith('S1:'))
  const rpe = slots
    .map((ex, i) => ex.rpe && [nameOf(exIxs[i]), `RPE ${ex.rpe}`].filter(Boolean).join(' '))
    .filter(Boolean)
    .join(', ')
  const partner = s.partnerOf(lift)
  const bar = s.loads.bar(lift)
  const step = s.current(lift) ?? lift.steps[lift.steps.length - 1]
  const missing = s.loads.note(step)

  // On the heaviest dumbbell there's no jump left to make, so reps do the climbing.
  const def = accessoryDef(lift.id)
  const eq = s.state.equipment
  const { weight } = s.at(step)
  const heaviest =
    def && hasDumbbells(eq) && !s.state.accessories[lift.id]?.holdWeight && weight === Math.max(...eq.dumbbells)

  return (
    <Sheet title={lift.name} onClose={onClose}>
      {slots[0].note && <p>{slots[0].note}</p>}
      {(rpe || flags.length > 0) && <p>{[rpe && rpe.charAt(0).toUpperCase() + rpe.slice(1), ...flags].filter(Boolean).join('. ')}</p>}

      {exIxs.map((ix) => {
        const ex = s.rx.exercises[ix]
        const first = lift.steps.find((x) => x.exIx === ix)!
        const why = s.loads.why(first)
        if (!why || !ex.fitOptions?.length || lift.steps.every((x) => x.exIx !== ix || s.at(x).done)) return null
        return (
          <div className="wk-picks" key={ix}>
            <span>{why} Closest:</span>
            {ex.fitOptions.map((w) => (
              <button key={w} aria-pressed={s.at(first).weight === w} onClick={() => s.pickWeight(ix, w)}>
                {w}
              </button>
            ))}
          </div>
        )
      })}

      <div className="wk-sets">
        {lift.steps.map((x, i) => (
          <SetRow key={stepKey(x)} s={s} step={x} label={`Set ${i + 1}`} />
        ))}
      </div>
      {missing?.kind === 'cannot' && <p className="wk-note">{missing.text}</p>}
      {slots[0].weightSource === 'history' && <p>The weight is from last session.</p>}
      {heaviest && <p>That's your heaviest, so reps keep climbing past {def.threshold} instead of the weight.</p>}

      <div className="wk-pairrow">
        <button onClick={() => s.toggleAll(lift)}>{s.allDone(lift) ? 'Unmark all' : 'Mark all done'}</button>
        {s.altered(lift) && <button onClick={() => s.restore(lift)}>Back to suggested</button>}
      </div>

      <label className="wk-field">
        Superset with
        <select value={partner?.id ?? ''} onChange={(e) => s.pairUp(lift, e.target.value || null)}>
          <option value="">Nothing</option>
          {s.lifts
            .filter((l) => l !== lift)
            .map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
        </select>
      </label>
      {bar?.swappable && (
        <div className="wk-field">
          On your {bar.weight} lb bar
          <button onClick={() => s.swapBars(lift)}>Swap bars</button>
        </div>
      )}

      <div className="wk-links">
        {exIxs.map((ix) => (
          <button key={ix} onClick={() => onPlan(ix)}>
            Change the {nameOf(ix) || 'plan'} for later sessions
          </button>
        ))}
        {lift.kind !== 'hold' && <button onClick={onEditWeights}>My weights</button>}
      </div>
    </Sheet>
  )
}

function SetRow({ s, step, label }: { s: Session; step: Step; label: string }) {
  const { weight, reps, seconds, done } = s.at(step)
  const set = s.draft[step.exIx].sets[step.setIx]
  const asked = s.asked(step)
  const timed = asked.seconds !== undefined
  const count = (timed ? seconds : reps) ?? 0
  const by = timed ? 5 : 1
  const [down, up] = [s.loads.next(step, -1), s.loads.next(step, 1)]
  const unit = timed ? 'seconds' : 'reps'
  return (
    <div className={`wk-set${done ? ' done' : ''}`}>
      {!timed && (
        <>
          <Nudge label={`${label}, less weight`} to={weight === null ? null : down} onPick={(w) => s.setWeight(step, w)} sign="−" />
          <NumField
            ariaLabel={`${label} weight`}
            value={set.weight}
            placeholder={weight?.toString() ?? 'lb'}
            onChange={(v) => s.setWeight(step, v)}
          />
          <Nudge label={`${label}, more weight`} to={up} onPick={(w) => s.setWeight(step, w)} sign="+" />
          <span>×</span>
        </>
      )}
      <Nudge label={`${label}, fewer ${unit}`} to={count > by ? count - by : null} onPick={(n) => s.setCount(step, n)} sign="−" />
      <NumField
        ariaLabel={`${label} ${unit}`}
        inputMode="numeric"
        value={timed ? set.seconds : set.reps}
        placeholder={count.toString()}
        onChange={(v) => s.setCount(step, v)}
      />
      <Nudge label={`${label}, more ${unit}`} to={count + by} onPick={(n) => s.setCount(step, n)} sign="+" />
      {timed && <span className="wk-turn">sec{asked.turn && ` ${TURN_NAMES[asked.turn].toLowerCase()}`}</span>}
      <button
        className="wk-tick"
        aria-pressed={done}
        aria-label={`${label} done`}
        onClick={() => (done ? s.unmark(step) : s.mark(step))}
      >
        {done && <Icon name="tick" />}
      </button>
    </div>
  )
}

function Nudge({ label, to, sign, onPick }: { label: string; to: number | null; sign: string; onPick: (n: number) => void }) {
  return (
    <button className="wk-nudge" aria-label={label} disabled={to === null} onClick={() => to !== null && onPick(to)}>
      {sign}
    </button>
  )
}

/** The whole day as a list, to jump to any lift, and the way out of the workout. */
export function DaySheet({
  s,
  onLift,
  onPullUps,
  onEditWeights,
  onFinish,
  onClose,
  foot,
}: {
  s: Session
  onLift: (lift: Lift) => void
  onPullUps: () => void
  onEditWeights: () => void
  onFinish: () => void
  onClose: () => void
  foot?: React.ReactNode
}) {
  const { rx, counts } = s
  const item = (lift: Lift) => {
    const left = s.current(lift) !== null
    return (
      <button
        key={lift.id}
        className={`wk-item${lift === s.onLift ? ' on' : left ? '' : ' done'}`}
        onClick={() => {
          if (!left) return onLift(lift)
          s.jump(lift)
          onClose()
        }}
      >
        <b>{lift.name}</b>
        <small>{weightsText(s, lift)}</small>
        <Pips s={s} lift={lift} />
      </button>
    )
  }
  return (
    <Sheet title={rx.title} onClose={onClose}>
      <p>
        Day {rx.dayNumber} of {rx.cycleLength} · Block {rx.block} · Month {rx.month} · Week {rx.week} · {counts.done} of{' '}
        {counts.total} sets
      </p>
      <button className="wk-item" onClick={onPullUps}>
        <b>Pull-ups</b>
        <small>{s.state.fpp.mode === 'singles' ? 'Singles through the day' : 'Ladder'}</small>
        {counts.pulls.total > 0 && (
          <span>
            {s.state.fpp.mode === 'singles' ? s.singles : counts.pulls.done} of {counts.pulls.total}
          </span>
        )}
      </button>
      {s.blocks.map((block) =>
        block.length === 1 ? (
          item(block[0])
        ) : (
          <div className="wk-duo" key={block[0].id}>
            {block.map(item)}
          </div>
        ),
      )}
      {foot}
      <div className="wk-pairrow wk-foot">
        <button onClick={onEditWeights}>My weights</button>
        <button className="wk-main" onClick={onFinish}>
          Finish day
        </button>
      </div>
    </Sheet>
  )
}
