import { useState } from 'react'
import { PLATE_LOOK } from '../../components/plateLook'
import { setEquipment } from '../../engine/engine'
import {
  BAR_SIZES,
  DUMBBELL_SIZES,
  MAX_PAIRS,
  PLATE_SIZES,
  barbellStep,
  emptyEquipment,
  hasPlates,
  maxBarbell,
} from '../../engine/plates'
import type { Equipment } from '../../engine/types'
import { Pick, Row, Section, Stepper } from './controls'
import type { PageProps } from './SettingsView'

const NONE = 0
const OTHER = -1

/** The usual bars, or any other weight typed in. */
function Bar({ label, value, optional = false, onChange }: { label: string; value?: number; optional?: boolean; onChange: (bar?: number) => void }) {
  const usual = value === undefined || BAR_SIZES.includes(value)
  const [other, setOther] = useState(!usual)
  const shown = other || !usual
  return (
    <div>
      <Row name={label} />
      <Pick
        label={label}
        value={shown ? OTHER : (value ?? NONE)}
        options={[
          ...(optional ? [{ value: NONE, label: 'None' }] : []),
          ...BAR_SIZES.map((b) => ({ value: b, label: `${b} lb` })),
          { value: OTHER, label: 'Other' },
        ]}
        onChange={(v) => {
          setOther(v === OTHER)
          if (v !== OTHER) onChange(v || undefined)
        }}
      />
      {shown && (
        <Row name="Its weight" note="In lb">
          <Stepper label={`${label} weight`} value={value} by={5} min={5} max={100} onChange={onChange} />
        </Row>
      )}
    </div>
  )
}

export function Gear({ state, save }: PageProps) {
  const eq = state.equipment ?? emptyEquipment()
  const set = (patch: Partial<Equipment>) => save(setEquipment(state, { ...eq, ...patch }))
  const [extra, setExtra] = useState('')
  const toggle = (w: number) =>
    set({ dumbbells: eq.dumbbells.includes(w) ? eq.dumbbells.filter((x) => x !== w) : [...eq.dumbbells, w] })
  const sizes = [...new Set([...DUMBBELL_SIZES, ...eq.dumbbells])].sort((a, b) => a - b)
  const step = barbellStep(eq)
  const add = () => {
    const w = Number(extra)
    if (w > 0 && !eq.dumbbells.includes(w)) toggle(w)
    setExtra('')
  }

  return (
    <>
      <div>
        <Section title="Bars">
          <div className="wk-card">
            <Bar label="Main bar" value={eq.bar} onChange={(bar) => bar && set({ bar })} />
            <Bar label="Second bar, for supersets" value={eq.bar2} optional onChange={(bar2) => set({ bar2 })} />
          </div>
        </Section>
        <Section title="Dumbbells, in pairs">
          <div className="wk-card">
            <div className="wk-chips">
              {sizes.map((w) => (
                <button key={w} aria-pressed={eq.dumbbells.includes(w)} aria-label={`${w} lb dumbbells`} onClick={() => toggle(w)}>
                  {w}
                </button>
              ))}
            </div>
            <form
              className="wk-row"
              onSubmit={(e) => {
                e.preventDefault()
                add()
              }}
            >
              <b>Another size</b>
              <input
                className="wk-extra"
                type="number"
                inputMode="decimal"
                aria-label="Another dumbbell size, in lb"
                value={extra}
                placeholder="lb"
                onChange={(e) => setExtra(e.target.value)}
              />
              <button type="submit" disabled={!(Number(extra) > 0)}>
                Add
              </button>
            </form>
          </div>
        </Section>
      </div>
      <Section title="Plates, in pairs">
        <div className="wk-card">
          {PLATE_SIZES.map((p) => (
            <div className="wk-row" key={p}>
              <b className="wk-plate">
                <i>
                  <svg width={18} height={42} viewBox="0 0 18 96" aria-hidden="true">
                    <rect
                      x={(18 - PLATE_LOOK[p].width) / 2}
                      y={48 - PLATE_LOOK[p].height / 2}
                      width={PLATE_LOOK[p].width}
                      height={PLATE_LOOK[p].height}
                      rx={3}
                      fill={PLATE_LOOK[p].color}
                    />
                  </svg>
                </i>
                {p} lb
              </b>
              <Stepper
                label={`Pairs of ${p} lb plates`}
                value={eq.pairs[p] ?? 0}
                min={0}
                max={MAX_PAIRS}
                onChange={(n) => set({ pairs: { ...eq.pairs, [p]: Math.round(n ?? 0) } })}
              />
            </div>
          ))}
          <p className="wk-sum">
            {hasPlates(eq)
              ? `You can load up to ${maxBarbell(eq)} lb, in steps of ${step} lb.${step > 5 ? ' A pair of 2.5s would make that 5 lb.' : ''}`
              : 'With no plates added, barbell weights are shown without what to load.'}
          </p>
        </div>
      </Section>
    </>
  )
}
