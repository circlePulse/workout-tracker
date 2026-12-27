import { useState } from 'react'
import {
  FUTURE_SCHEDULE_OPTIONS,
  applyPendingNow,
  cancelPending,
  describeChange,
  describeDue,
  pendingValueOf,
  resolveSchedule,
  updatePending,
  withPendingValue,
} from '../engine/engine'
import NumField from '../components/NumField'
import { useDialog } from '../components/useDialog'
import type { ChangeSchedule, PendingChange, ProgramState } from '../engine/types'

/**
 * Opened from the chip on a Settings row. A queued change is a decision you
 * already made, so this is about revisiting it: move the number, move the date,
 * apply it early, or drop it.
 */
export default function PendingChangeDialog({
  state,
  change,
  onChange,
  onClose,
}: {
  state: ProgramState
  change: PendingChange
  onChange: (s: ProgramState) => void
  onClose: () => void
}) {
  const dialog = useDialog(onClose)
  const original = pendingValueOf(change.effect)
  const [value, setValue] = useState<number | undefined>(original)
  const [schedule, setSchedule] = useState<ChangeSchedule>(change.schedule)

  const edited = (value !== undefined && value !== original) || schedule !== change.schedule
  const preview = describeChange(
    state,
    value === undefined ? change.effect : withPendingValue(change.effect, value),
  )

  const commit = (s: ProgramState) => {
    onChange(s)
    onClose()
  }

  return (
    <div className="overlay" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label="Scheduled change" ref={dialog} tabIndex={-1} onClick={(e) => e.stopPropagation()}>
        <h3>Scheduled change</h3>
        <div className="note">
          Queued by you rather than by the program. Nothing about it is fixed — the number, the
          date, or whether it happens at all.
        </div>

        <div className="editfield">
          <div className="editlabel">
            <span>New value</span>
            <div className="note">What the program will use once this lands.</div>
          </div>
          <NumField value={value} placeholder={original?.toString()} onChange={setValue} />
        </div>

        <div className="proposalwhen">
          <span className="whenlabel">Apply</span>
          <select value={schedule} onChange={(e) => setSchedule(e.target.value as ChangeSchedule)}>
            {FUTURE_SCHEDULE_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
          <span className="whendue">→ {describeDue(resolveSchedule(state, schedule).due)}</span>
        </div>

        <div className="sheetpreview">{preview}</div>

        <div className="cardactions dialogextra">
          <button onClick={() => commit(applyPendingNow(state, change.id))}>Apply now</button>
          <button onClick={() => commit(cancelPending(state, change.id))}>Discard</button>
        </div>

        <div className="sheetnav">
          <button className="subtle" onClick={onClose}>
            Close
          </button>
          <button
            className="primary"
            disabled={!edited}
            onClick={() => commit(updatePending(state, change.id, { value, schedule }))}
          >
            Save change
          </button>
        </div>
      </div>
    </div>
  )
}
