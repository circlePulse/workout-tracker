import { useCallback, useState } from 'react'
import EditExerciseDialog from '../EditExerciseDialog'
import FinishSheets from '../FinishSheets'
import FppCard from '../FppCard'
import type { TodayProps } from '../TodayView'
import { Ask } from './parts'
import { DaySheet, LiftSheet, Sheet } from './sheets'
import TwoBars, { type Opens } from './TwoBars'
import { useSession, type Place } from './useSession'
import WholeDay from './WholeDay'
import './workout.css'

type Open = { sheet: 'lift'; id: string } | { sheet: 'plan'; exIx: number } | { sheet: 'day' | 'pull-ups' | 'finish' }

/**
 * The workout screen: Two bars on a phone, Whole day where there's room for it.
 * Both are drawings of the same session, so turning a tablet round, or carrying
 * on at a computer, picks up at the same set.
 */
export default function Workout({
  wide,
  place,
  onPlace,
  syncBar,
  state,
  onComplete,
  onPullUpsOnly,
  onDraftChange,
  onStateChange,
  onEditWeights,
  fpp,
}: TodayProps & {
  wide: boolean
  place: Place | null
  onPlace: (p: Place) => void
  /** Shown in the phone's menu, where the page has no room for it. */
  syncBar: React.ReactNode
}) {
  const s = useSession({ state, place, onPlace, onDraftChange, onStateChange })
  const [open, setOpen] = useState<Open | null>(null)
  const close = useCallback(() => setOpen(null), [])
  const opens: Opens = {
    lift: (lift) => setOpen({ sheet: 'lift', id: lift.id }),
    pullUps: () => setOpen({ sheet: 'pull-ups' }),
    menu: () => setOpen({ sheet: 'day' }),
    finish: () => setOpen({ sheet: 'finish' }),
  }
  const ask = (
    <Ask s={s} onEditWeights={onEditWeights} onDismiss={() => onStateChange({ ...state, equipmentDismissed: true })} />
  )
  const lift = open?.sheet === 'lift' && s.lifts.find((l) => l.id === open.id)

  return (
    <>
      {wide ? <WholeDay s={s} open={opens} ask={ask} onEditWeights={onEditWeights} /> : <TwoBars s={s} open={opens} ask={ask} />}

      <div className={`wk wk-over${wide ? ' wide' : ''}`}>
        {lift && (
          <LiftSheet
            s={s}
            lift={lift}
            onPlan={(exIx) => setOpen({ sheet: 'plan', exIx })}
            onEditWeights={onEditWeights}
            onClose={close}
          />
        )}
        {open?.sheet === 'plan' && s.rx.exercises[open.exIx] && (
          <EditExerciseDialog state={state} ex={s.rx.exercises[open.exIx]} onChange={onStateChange} onClose={close} />
        )}
        {open?.sheet === 'day' && (
          <DaySheet
            s={s}
            onLift={opens.lift}
            onPullUps={opens.pullUps}
            onEditWeights={onEditWeights}
            onFinish={opens.finish}
            onClose={close}
            foot={syncBar}
          />
        )}
        {open?.sheet === 'pull-ups' && (
          <Sheet title="Pull-ups" onClose={close}>
            <FppCard
              state={state}
              rungs={s.rungs}
              singles={s.singles}
              onToggleRung={s.toggleRung}
              onLogSingle={s.addSingle}
              onUndoSingle={() => s.setSingles(s.singles - 1)}
              onGraduate={fpp.onGraduate}
              onRetest={fpp.onRetest}
            />
          </Sheet>
        )}
        {open?.sheet === 'finish' && (
          <FinishSheets
            state={state}
            title={s.rx.title}
            draft={s.draft}
            rungs={s.rungs}
            singles={s.singles}
            onComplete={onComplete}
            onPullUpsOnly={onPullUpsOnly}
            onClose={close}
          />
        )}
      </div>
    </>
  )
}
