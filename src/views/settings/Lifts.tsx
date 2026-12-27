import { useState } from 'react'
import {
  allWeightFields,
  pendingNotesFor,
  readWeight,
  s1LiftsOf,
  weightFieldsFor,
  writeWeight,
  type WeightField,
} from '../../engine/engine'
import { hasDumbbells } from '../../engine/plates'
import { ACTIVE_ACCESSORIES, HOLDS } from '../../engine/program'
import { s1StepOf, stepFor } from '../../engine/progression'
import type { ProgramState } from '../../engine/types'
import { Icon } from '../workout/pictures'
import { Sheet } from '../workout/sheets'
import { Row, Section, Stepper, Switch } from './controls'
import type { PageProps } from './SettingsView'

/** The week a lift's top set is shown for. In the other block there is no "this week". */
const weekOf = (state: ProgramState, lift: string) => (s1LiftsOf(state.block).includes(lift) ? state.week : 1)

/**
 * A top set is stored as its Week 1 weight, but shown and typed as this week's:
 * that is the number on the bar, and the sum in between was the user's to do.
 */
function read(state: ProgramState, lift: string, field: WeightField): number | undefined {
  const w = readWeight(state, lift, field)
  if (field.type !== 'S1' || !w) return w
  return w + s1StepOf(state.barbell[lift]) * (weekOf(state, lift) - 1)
}

function write(state: ProgramState, lift: string, field: WeightField, value: number | undefined) {
  if (field.type !== 'S1' || value === undefined) return writeWeight(state, lift, field, value)
  const w = (state.barbell[lift] ??= {})
  // Pinned, so that moving the weight doesn't quietly change how fast it climbs.
  w.s1Step = w.s1Step ?? (w.s1Base ? s1StepOf(w) : stepFor(value))
  w.s1Base = value - w.s1Step * (weekOf(state, lift) - 1)
}

function nameOf(field: WeightField): string {
  if (field.type === 'S1') return 'Top set'
  if (field.type === 'S2') return field.reps === undefined ? 'Working sets' : `Working sets of ${field.reps}`
  return field.reps === undefined ? 'Maintenance' : `Sets of ${field.reps}`
}

type Open = { kind: 'barbell' | 'accessory' | 'hold'; id: string; name: string }

export function Lifts({ state, patch, wide, onPending }: PageProps) {
  const [open, setOpen] = useState<Open | null>(null)
  const inBlock = weightFieldsFor(state.block)
  const others = allWeightFields().filter((l) => !inBlock.some((b) => b.exercise === l.exercise))

  const row = (lift: Open, value: React.ReactNode, note?: string) => {
    const changes = pendingNotesFor(state, lift.kind, lift.id)
    return (
      <button className="wk-row" key={lift.id} onClick={() => setOpen(lift)}>
        <span>
          <b>{lift.name}</b>
          {note && <small>{note}</small>}
          {changes.length > 0 && <small>Change scheduled</small>}
        </span>
        {value && <span className="wk-value">{value}</span>}
        <Icon name="next" />
      </button>
    )
  }
  const barbell = ({ exercise, fields }: { exercise: string; fields: WeightField[] }) =>
    row(
      { kind: 'barbell', id: exercise, name: exercise },
      null,
      fields.map((f) => `${nameOf(f)}${f.reps === undefined || f.type === 'S1' ? '' : ':'} ${read(state, exercise, f) ?? 'not set'}`).join(', '),
    )

  return (
    <>
      <div>
        <Section title={`Barbell, Block ${state.block}`}>
          <div className="wk-card">{inBlock.map(barbell)}</div>
        </Section>
        {others.length > 0 && (
          <Section title={`Barbell, Block ${state.block === 'A' ? 'B' : 'A'}`}>
            <div className="wk-card">{others.map(barbell)}</div>
          </Section>
        )}
      </div>
      <div>
        <Section title="Dumbbells, weight × first set">
          <div className="wk-card">
            {ACTIVE_ACCESSORIES.map((a) => {
              const st = state.accessories[a.id]
              return row({ kind: 'accessory', id: a.id, name: a.name }, st && `${st.weight || '–'} × ${st.topReps}`)
            })}
          </div>
        </Section>
        <Section title="Holds, first set">
          <div className="wk-card">
            {HOLDS.map((h) =>
              row({ kind: 'hold', id: h.id, name: h.name }, state.holds[h.id] && `${state.holds[h.id].topSeconds} sec`),
            )}
          </div>
        </Section>
      </div>
      {open && (
        <div className={`wk wk-over${wide ? ' wide' : ''}`}>
          <Sheet title={open.name} onClose={() => setOpen(null)}>
            <Numbers lift={open} state={state} patch={patch} />
            {pendingNotesFor(state, open.kind, open.id).map((n) => (
              <Row key={n.change.id} name="Scheduled" note={`${n.what}, on ${n.when}`}>
                <button
                  onClick={() => {
                    setOpen(null)
                    onPending(n.change.id)
                  }}
                >
                  Change
                </button>
              </Row>
            ))}
          </Sheet>
        </div>
      )}
    </>
  )
}

function Numbers({ lift: { kind, id }, state, patch }: { lift: Open; state: ProgramState; patch: PageProps['patch'] }) {
  if (kind === 'barbell') {
    const fields = allWeightFields().find((l) => l.exercise === id)?.fields ?? []
    const week = weekOf(state, id)
    const here = weightFieldsFor(state.block).find((l) => l.exercise === id)?.fields ?? []
    // Said only of the odd ones out: a lift can have numbers this block never uses.
    const where = (f: WeightField) =>
      here.some((h) => h.type === f.type && h.slotKey === f.slotKey) ? '' : `Block ${state.block === 'A' ? 'B' : 'A'}, `
    return (
      <>
        {fields.map((f) => (
          <Row
            key={f.label}
            name={nameOf(f)}
            note={
              f.type === 'S1'
                ? `${where(f)}Week ${week}, in lb${state.barbell[id]?.s1Base ? `. Goes up ${s1StepOf(state.barbell[id])} a week` : ''}`
                : where(f)
                  ? `${where(f)}in lb`
                  : 'In lb'
            }
          >
            <Stepper label={nameOf(f)} value={read(state, id, f)} by={5} min={5} empty onChange={(v) => patch((s) => write(s, id, f, v))} />
          </Row>
        ))}
      </>
    )
  }
  if (kind === 'hold') {
    return (
      <Row name="First set" note="In seconds. Each set after it is 5 shorter">
        <Stepper
          label="First set"
          value={state.holds[id]?.topSeconds}
          by={5}
          min={5}
          onChange={(v) => v && patch((s) => (s.holds[id].topSeconds = v))}
        />
      </Row>
    )
  }
  const st = state.accessories[id]
  const def = ACTIVE_ACCESSORIES.find((a) => a.id === id)
  if (!st || !def) return null
  return (
    <>
      <Row name="Dumbbell" note="In lb">
        <Stepper label="Dumbbell" value={st.weight || undefined} by={5} min={1} onChange={(v) => v && patch((s) => (s.accessories[id].weight = v))} />
      </Row>
      <Row name="Reps on the first set" note={`At ${def.threshold} the weight goes up`}>
        <Stepper label="Reps on the first set" value={st.topReps} min={1} onChange={(v) => v && patch((s) => (s.accessories[id].topReps = v))} />
      </Row>
      {/* With dumbbells entered, the next one up is whichever you own. */}
      {!hasDumbbells(state.equipment) && (
        <Row name="Weight goes up by" note="In lb">
          <Stepper label="Weight goes up by" value={st.increment} by={2.5} min={1} onChange={(v) => v && patch((s) => (s.accessories[id].increment = v))} />
        </Row>
      )}
      <Switch
        name="Stay at this weight"
        note="Reps keep going up instead"
        on={st.holdWeight ?? false}
        onChange={(on) => patch((s) => (s.accessories[id].holdWeight = on))}
      />
    </>
  )
}
