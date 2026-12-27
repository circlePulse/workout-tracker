import { useState } from 'react'
import {
  FUTURE_SCHEDULE_OPTIONS,
  describeDue,
  jumpFrom,
  readWeight,
  resolveSchedule,
  scheduleChange,
  weightFieldForSlot,
} from '../engine/engine'
import { accessoryDef, holdDef } from '../engine/program'
import NumField from '../components/NumField'
import { useDialog } from '../components/useDialog'
import { s1StepOf } from '../engine/progression'
import type {
  ChangeEffect,
  ChangeSchedule,
  PrescribedExercise,
  ProgramState,
} from '../engine/types'

/** One editable number, and the change it queues once a new value is typed. */
interface Field {
  key: string
  label: string
  hint?: string
  current: number | undefined
  /** Proposal id, so a suggestion for the same field supersedes this edit. */
  id: string
  effect: (value: number) => ChangeEffect
  describe: (value: number) => string
}

/**
 * What the pencil on a card can change: the numbers the program stores for
 * that movement, not the sets in front of you. Reps are the program's own for
 * barbell work, so only the weight is offered there.
 */
export function fieldsFor(state: ProgramState, ex: PrescribedExercise): Field[] {
  if (ex.kind === 'accessory') {
    const def = accessoryDef(ex.id)
    const st = state.accessories[ex.id]
    if (!def || !st) return []
    return [
      {
        key: 'weight',
        label: 'Working weight',
        current: st.weight > 0 ? st.weight : undefined,
        id: `w:${ex.id}`,
        effect: (weight) => ({ target: 'accessory', id: ex.id, weight }),
        describe: (v) => `${def.name}: working weight ${st.weight > 0 ? st.weight : '—'} → ${v}`,
      },
      {
        key: 'reps',
        label: 'Top-set reps',
        hint: jumpFrom(state, ex.id, st.weight) === null
          ? `Weight ${st.holdWeight ? 'is held' : 'has nowhere to go'}, so reps climb past ${def.threshold}. The other sets follow this one.`
          : `Weight goes up at ${def.threshold}. The other sets follow this one.`,
        current: st.topReps,
        id: `push:${ex.id}`,
        effect: (topReps) => ({ target: 'accessory', id: ex.id, topReps }),
        describe: (v) => `${def.name}: top-set reps ${st.topReps} → ${v}`,
      },
    ]
  }

  if (ex.kind === 'hold') {
    const def = holdDef(ex.id)
    const st = state.holds[ex.id]
    if (!def || !st) return []
    return [
      {
        key: 'seconds',
        label: 'Top-set seconds',
        hint: 'Later sets drop 5s each, as always.',
        current: st.topSeconds,
        id: `hold:${ex.id}`,
        effect: (topSeconds) => ({ target: 'hold', id: ex.id, topSeconds }),
        describe: (v) => `${def.name}: top set ${st.topSeconds}s → ${v}s`,
      },
    ]
  }

  if (!ex.type) return []
  const field = weightFieldForSlot(state.block, ex.id, ex.type, ex.sets[0]?.reps)
  const current = readWeight(state, ex.id, field)
  const isS1 = ex.type === 'S1'
  return [
    {
      key: 'weight',
      label: isS1 ? 'S1 base' : `${field.label} weight`,
      hint: isS1
        ? `The wave’s Week-1 weight. Each week adds ${s1StepOf(state.barbell[ex.id] ?? {})} to it.`
        : field.slotKey
          ? 'This rep scheme only — the same lift at other reps keeps its own weight.'
          : undefined,
      current,
      // The ids completeDay writes these fields under, so an accepted
      // suggestion for the same slot replaces this edit rather than racing it.
      id: field.slotKey ? `w:slot:${ex.id}:${field.slotKey}` : `w:${ex.type}:${ex.id}`,
      effect: (value) =>
        field.slotKey
          ? { target: 'barbell', id: ex.id, field: 'slot', slotKey: field.slotKey, value }
          : { target: 'barbell', id: ex.id, field: ex.type as 'S1' | 'S2' | 'MAINT', value },
      describe: (v) => `${ex.id}: ${isS1 ? 'S1 base' : `${field.label} weight`} ${current ?? '—'} → ${v}`,
    },
  ]
}

export default function EditExerciseDialog({
  state,
  ex,
  onChange,
  onClose,
}: {
  state: ProgramState
  ex: PrescribedExercise
  onChange: (s: ProgramState) => void
  onClose: () => void
}) {
  const dialog = useDialog(onClose)
  const fields = fieldsFor(state, ex)
  const [values, setValues] = useState<Record<string, number | undefined>>({})
  const [schedule, setSchedule] = useState<ChangeSchedule>('next-session')

  // Only fields actually given a new number are queued.
  const changed = fields.filter((f) => {
    const v = values[f.key]
    return v !== undefined && v !== f.current
  })

  const save = () => {
    let next = state
    for (const f of changed) {
      const v = values[f.key]!
      next = scheduleChange(next, {
        id: f.id,
        label: f.describe(v),
        effect: f.effect(v),
        schedule,
      })
    }
    onChange(next)
    onClose()
  }

  const due = describeDue(resolveSchedule(state, schedule).due)

  return (
    <div className="overlay" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={`Change ${ex.name}`} ref={dialog} tabIndex={-1} onClick={(e) => e.stopPropagation()}>
        <h3>Change {ex.name}</h3>
        <div className="note">
          Sets what the program suggests from a later session on. Today's workout is left exactly
          as it is — type over its numbers for a one-off.
        </div>

        {fields.length === 0 && <div className="note">Nothing stored to change for this one.</div>}

        {fields.map((f) => (
          <div className="editfield" key={f.key}>
            <div className="editlabel">
              <span>{f.label}</span>
              {f.hint && <div className="note">{f.hint}</div>}
            </div>
            <NumField
              value={values[f.key] ?? f.current}
              placeholder={f.current?.toString()}
              onChange={(v) => setValues((x) => ({ ...x, [f.key]: v }))}
            />
          </div>
        ))}

        {fields.length > 0 && (
          <>
            <div className="proposalwhen">
              <span className="whenlabel">Apply</span>
              <select value={schedule} onChange={(e) => setSchedule(e.target.value as ChangeSchedule)}>
                {FUTURE_SCHEDULE_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
              <span className="whendue">→ {due}</span>
            </div>
            {changed.length > 0 && (
              <div className="sheetpreview">
                {changed.map((f) => (
                  <div key={f.key}>{f.describe(values[f.key]!)}</div>
                ))}
              </div>
            )}
          </>
        )}

        <div className="sheetnav">
          <button className="subtle" onClick={onClose}>
            Cancel
          </button>
          <button className="primary" disabled={changed.length === 0} onClick={save}>
            Schedule {changed.length > 1 ? `${changed.length} changes` : 'change'}
          </button>
        </div>
      </div>
    </div>
  )
}
