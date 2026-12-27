import { useEffect, useRef, useState } from 'react'
import NumField from '../components/NumField'
import { CheckIcon } from '../components/Icons'
import {
  BAR_SIZES,
  DUMBBELL_SIZES,
  MAX_PAIRS,
  PLATE_SIZES,
  barbellStep,
  emptyEquipment,
  hasPlates,
  maxBarbell,
} from '../engine/plates'
import type { Equipment } from '../engine/types'
import { PLATE_LOOK } from '../components/plateLook'

const same = (a: Equipment, b: Equipment) =>
  a.bar === b.bar &&
  a.bar2 === b.bar2 &&
  PLATE_SIZES.every((s) => (a.pairs[s] ?? 0) === (b.pairs[s] ?? 0)) &&
  a.dumbbells.length === b.dumbbells.length &&
  a.dumbbells.every((d) => b.dumbbells.includes(d))

/** The usual bars, or any other weight typed in. */
function BarPicker({
  label,
  value,
  optional = false,
  onChange,
}: {
  label: string
  value: number | undefined
  /** Whether having none is an answer. */
  optional?: boolean
  onChange: (bar: number | undefined) => void
}) {
  const [other, setOther] = useState(value !== undefined && !BAR_SIZES.includes(value))
  const pick = (bar: number | undefined) => {
    setOther(false)
    onChange(bar)
  }
  return (
    <>
      <div className="weightslabel">{label}</div>
      <div className="weightsbar" role="group" aria-label={label}>
        {optional && (
          <button className="chip" aria-pressed={!other && value === undefined} onClick={() => pick(undefined)}>
            None
          </button>
        )}
        {BAR_SIZES.map((b) => (
          <button key={b} className="chip" aria-pressed={!other && value === b} onClick={() => pick(b)}>
            {b} lb
          </button>
        ))}
        <button className="chip" aria-pressed={other} onClick={() => setOther(true)}>
          Other
        </button>
      </div>
      {other && (
        <div className="weightsother">
          <NumField
            label="Bar weight"
            value={value}
            onChange={(v) => {
              if (v !== undefined && v > 0) onChange(v)
            }}
          />
        </div>
      )}
    </>
  )
}

/**
 * The weights you own. Edits are staged and saved together, like the other
 * number-heavy cards here: halfway through counting plates, Today shouldn't
 * already be planning around the half you've entered.
 */
export default function WeightsCard({
  equipment,
  onSave,
  onDirty,
}: {
  equipment: Equipment | undefined
  onSave: (equipment: Equipment) => void
  onDirty: (dirty: boolean) => void
}) {
  const stored = equipment ?? emptyEquipment()
  const [draft, setDraft] = useState<Equipment>(stored)
  // Bumped to start the pickers over when the list is replaced from elsewhere.
  const [adopted, setAdopted] = useState(0)
  const [extra, setExtra] = useState<number | undefined>(undefined)
  const [saved, setSaved] = useState(false)
  const timer = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(timer.current), [])

  // Adopt a list that arrived from another device rather than saving over it.
  const [syncedFrom, setSyncedFrom] = useState(equipment)
  if (syncedFrom !== equipment) {
    setSyncedFrom(equipment)
    // Every change to the program hands over a fresh copy, so go by what it
    // says: an identical list is not a reason to drop what's being typed.
    if (!same(stored, syncedFrom ?? emptyEquipment())) {
      setDraft(stored)
      setAdopted((n) => n + 1)
    }
  }

  const dirty = !same(draft, stored)
  useEffect(() => onDirty(dirty), [dirty, onDirty])

  const setPairs = (size: number, n: number) =>
    setDraft((d) => ({ ...d, pairs: { ...d.pairs, [size]: Math.max(0, Math.min(MAX_PAIRS, n)) } }))
  const toggleDumbbell = (w: number) =>
    setDraft((d) => ({
      ...d,
      dumbbells: (d.dumbbells.includes(w) ? d.dumbbells.filter((x) => x !== w) : [...d.dumbbells, w]).sort(
        (a, b) => a - b,
      ),
    }))
  // A size typed in by hand gets a chip like the rest, and keeps it while it's
  // either picked or saved, so tapping it off isn't the same as losing it.
  const chips = [...new Set([...DUMBBELL_SIZES, ...stored.dumbbells, ...draft.dumbbells])].sort((a, b) => a - b)
  const addExtra = () => {
    if (extra === undefined || extra <= 0) return
    if (!draft.dumbbells.includes(extra)) toggleDumbbell(extra)
    setExtra(undefined)
  }

  const step = barbellStep(draft)

  const save = () => {
    onSave(draft)
    setSaved(true)
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setSaved(false), 1600)
  }

  return (
    <div className="card weightscard">
      <h3>My weights</h3>
      <div className="note">
        Today uses these to show what to put on the bar and which dumbbells to grab, and only
        suggests weights you can make.
      </div>

      <BarPicker
        key={`bar-${adopted}`}
        label="Bar"
        value={draft.bar}
        onChange={(bar) => bar !== undefined && setDraft((d) => ({ ...d, bar }))}
      />
      <BarPicker
        key={`bar2-${adopted}`}
        label="Second bar, for supersets"
        value={draft.bar2}
        optional
        onChange={(bar2) => setDraft((d) => ({ ...d, bar2 }))}
      />

      <div className="weightslabel">Plates · pairs</div>
      <div className="note">One pair is one plate for each side.</div>
      {PLATE_SIZES.map((size) => {
        const n = draft.pairs[size] ?? 0
        const look = PLATE_LOOK[String(size)]
        const [w, h] = [look.width, Math.round(look.height * 0.36)]
        return (
          <div className="platerow" key={size}>
            <svg width={22} height={36} viewBox="0 0 22 36" aria-hidden="true">
              <rect
                x={(22 - w) / 2 + 1}
                y={(36 - h) / 2 + 1}
                width={w - 2}
                height={h - 2}
                fill={n > 0 ? look.color : 'none'}
                stroke={look.color}
                strokeWidth={2}
              />
            </svg>
            <span className="platesize">
              {size} <small>lb</small>
            </span>
            <button
              className="stepbtn"
              aria-label={`One fewer pair of ${size}s`}
              disabled={n === 0}
              onClick={() => setPairs(size, n - 1)}
            >
              −
            </button>
            <span className="platecount" aria-live="polite">
              {n}
            </span>
            <button
              className="stepbtn"
              aria-label={`One more pair of ${size}s`}
              disabled={n === MAX_PAIRS}
              onClick={() => setPairs(size, n + 1)}
            >
              +
            </button>
          </div>
        )
      })}
      <div className="weightssum">
        {hasPlates(draft) ? (
          <>
            Up to <b>{maxBarbell(draft)} lb</b> on {draft.bar2 ? 'one' : 'the'} bar, in steps of {step} lb.{' '}
            {draft.bar2 && 'With both loaded, they share these plates. '}
            {step > 5 && <span className="weightshint">A pair of 2.5s would make that 5 lb.</span>}
          </>
        ) : (
          'No plates yet, so barbell lifts stay as they are.'
        )}
      </div>

      <div className="weightslabel">Dumbbells · pairs</div>
      <div className="dumbbellchips">
        {chips.map((d) => (
          <button
            key={d}
            className="chip"
            aria-pressed={draft.dumbbells.includes(d)}
            aria-label={`${d} lb dumbbells`}
            onClick={() => toggleDumbbell(d)}
          >
            {d}
          </button>
        ))}
      </div>
      <div className="weightsother">
        <NumField label="Another size" value={extra} onChange={setExtra} />
        <button onClick={addExtra} disabled={extra === undefined || extra <= 0}>
          Add
        </button>
      </div>

      <button className={`updatebtn${saved ? ' saved' : ''}`} onClick={save}>
        {saved ? (
          <>
            Saved <CheckIcon size={12} />
          </>
        ) : (
          'Save weights'
        )}
      </button>
    </div>
  )
}
