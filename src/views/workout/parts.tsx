import { accessoryDef } from '../../engine/program'
import { stepKey, type Lift } from '../../engine/session'
import type { Step } from '../../engine/superset'
import type { Turn } from '../../engine/types'
import { BarPicture, DumbbellPicture, Icon, TurnPicture } from './pictures'
import type { Session } from './useSession'

/** Pieces both layouts use. */

export const TURN_NAMES: Record<Turn, string> = { cw: 'Clockwise', ccw: 'Counter-clockwise' }

export const pushesReps = (s: Session, lift: Lift) =>
  lift.steps.some((x) => s.rx.exercises[x.exIx].flags.includes('Push reps today'))

/**
 * The line under a lift's name: what you need to know that isn't a number on
 * screen already. RPE only on the top set of the main lift, the one that climbs
 * from week to week.
 */
export function Under({ s, lift, step, first }: { s: Session; lift: Lift; step: Step; first?: string }) {
  const ex = s.rx.exercises[step.exIx]
  const { weight } = s.at(step)
  const { turn } = s.asked(step)
  const said = [
    first,
    ex.type === 'S1' && `RPE ${ex.rpe}`,
    ex.idealWeight !== undefined && weight !== null && ex.fitOptions?.includes(weight) && `Closest to ${ex.idealWeight}`,
    ex.kind === 'barbell' && ex.note,
    turn && TURN_NAMES[turn],
  ].filter(Boolean)
  return (
    <>
      {said.join(' · ')}
      {pushesReps(s, lift) && (
        <>
          {said.length > 0 && ' · '}
          <span className="wk-push">Push reps</span>
        </>
      )}
    </>
  )
}

/** "185 × 3", "30 sec", or an invitation to fill in a weight nobody knows yet. */
export function numbersText(s: Session, step: Step): string {
  const { weight, reps, seconds } = s.at(step)
  if (seconds !== undefined) return `${seconds} sec`
  return weight === null ? `${reps} reps, no weight set yet` : `${weight} × ${reps}`
}

/** The weights a lift goes through, for a list of the day: "185, then 145 lb". */
export function weightsText(s: Session, lift: Lift): string {
  if (lift.kind === 'hold') return s.asked(lift.steps[0]).turn ? 'Seconds, swapping direction' : 'Seconds'
  const weights: number[] = []
  for (const step of lift.steps) {
    const { weight } = s.at(step)
    if (weight !== null && weights[weights.length - 1] !== weight) weights.push(weight)
  }
  return weights.length ? `${weights.join(weights.length > 3 ? ', ' : ', then ')} lb` : 'No weight set yet'
}

export function Pips({ s, lift }: { s: Session; lift: Lift }) {
  const done = lift.steps.filter((x) => s.at(x).done).length
  return (
    <span className="wk-pips" role="img" aria-label={`${done} of ${lift.steps.length} sets done`}>
      {lift.steps.map((x) => (
        <i key={stepKey(x)} className={s.at(x).done ? 'on' : undefined} />
      ))}
    </span>
  )
}

/** What the set is lifted with, or nothing when there is nothing to draw. */
export function LoadPicture({ s, step }: { s: Session; step: Step }) {
  const ex = s.rx.exercises[step.exIx]
  const { weight } = s.at(step)
  const { turn } = s.asked(step)
  const plates = s.loads.plates(step)
  if (plates) return <BarPicture plates={plates} whole />
  if (ex.kind === 'accessory' && weight) return <DumbbellPicture weight={weight} count={accessoryDef(ex.id)?.dumbbells ?? 2} />
  if (turn) return <TurnPicture turn={turn} />
  return null
}

export function PullUps({ s, onOpen }: { s: Session; onOpen: () => void }) {
  const { done, total } = s.counts.pulls
  const single = s.state.fpp.mode === 'singles'
  // Extra singles past the goal count too, but by then a stray tap is likelier
  // than a sixth pull-up, so it opens the counter instead of adding one.
  const adds = single && s.singles < total
  const shown = single ? s.singles : done
  if (total === 0) {
    return (
      <button className="wk-pull" onClick={onOpen}>
        Pull-ups
      </button>
    )
  }
  // The ladder's rungs are different sizes, so it says how many to do now. One
  // tap ticks the rung: opening the ladder, ticking and closing again was three,
  // for something done five times in a session.
  const rung = s.nextRung
  if (rung) {
    return (
      <button
        className="wk-pull"
        onClick={() => s.toggleRung(rung.index)}
        aria-label={`${rung.reps} pull-ups, rung ${rung.index + 1} of ${total}, done`}
      >
        <span className="wk-rung">
          {rung.reps} pull-up{rung.reps === 1 ? '' : 's'}
          <small>
            {done} of {total} done
          </small>
        </span>
        <Icon name="plus" />
      </button>
    )
  }
  return (
    <button
      className="wk-pull"
      onClick={adds ? s.addSingle : onOpen}
      aria-label={`Pull-ups, ${shown} of ${total}. ${adds ? 'Add one' : 'Open'}`}
    >
      Pull-ups {shown}/{total}
      {(adds || shown >= total) && <Icon name={adds ? 'plus' : 'tick'} />}
    </button>
  )
}

export function Undo({ s }: { s: Session }) {
  return (
    <button className="wk-round" aria-label="Undo" title="Undo" disabled={!s.canUndo} onClick={s.undo}>
      <Icon name="undo" />
    </button>
  )
}

/** The one thing worth asking for before starting, if there is one. */
export function Ask({ s, onEditWeights, onDismiss }: { s: Session; onEditWeights: () => void; onDismiss: () => void }) {
  const { equipment: eq, equipmentDismissed } = s.state
  const owns = !!eq && (eq.dumbbells.length > 0 || Object.values(eq.pairs).some((n) => n > 0))
  if (!owns) {
    if (equipmentDismissed) return null
    return (
      <div className="wk-ask">
        <span>Add your weights and every lift shows what to load.</span>
        <button className="wk-main" onClick={onEditWeights}>
          Add my weights
        </button>
        <button onClick={onDismiss}>Not now</button>
      </div>
    )
  }
  const bars = s.onBlock?.length === 2 && s.onBlock.every((l) => l.kind === 'barbell')
  if (!bars || eq.bar2) return null
  return (
    <div className="wk-ask">
      <span>Add your second bar to see what goes on each one.</span>
      <button className="wk-main" onClick={onEditWeights}>
        Add it
      </button>
    </div>
  )
}

export function AllDone({ s, onFinish }: { s: Session; onFinish: () => void }) {
  const { pulls } = s.counts
  const sets = s.lifts.reduce((n, l) => n + l.steps.length, 0)
  const pulled = s.state.fpp.mode === 'singles' ? `${s.singles} pull-ups` : `${pulls.done} of ${pulls.total} pull-up rungs`
  return (
    <div className="wk-alldone">
      <h3>
        {s.rx.title}
        <br />
        done
      </h3>
      <p>
        {sets} sets{pulls.total > 0 && `, ${pulled}`}
      </p>
      <button className="wk-main" onClick={onFinish}>
        Finish day
      </button>
    </div>
  )
}
