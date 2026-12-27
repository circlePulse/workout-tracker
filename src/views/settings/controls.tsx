import { useEffect, useRef, useState } from 'react'

/**
 * A number with a − and a +, or typed. What's typed is saved on leaving the box
 * or pressing Enter, never digit by digit: 185 would otherwise be saved as 1 and
 * 18 on the way, and Today would already be planning around them.
 */
export function Stepper({
  label,
  value,
  by = 1,
  min,
  max = 999,
  empty = false,
  onChange,
}: {
  label: string
  value: number | undefined
  by?: number
  min: number
  max?: number
  /** Whether leaving it blank is an answer. */
  empty?: boolean
  onChange: (v: number | undefined) => void
}) {
  // Null while nothing is being typed, so the box follows the program.
  const [typed, setTyped] = useState<string | null>(null)
  const leave = useRef(() => {})
  leave.current = () => {
    if (typed === null) return
    setTyped(null)
    const n = Number(typed)
    if (typed.trim() === '') {
      if (empty && value !== undefined) onChange(undefined)
    } else if (Number.isFinite(n)) {
      const kept = Math.min(max, Math.max(min, n))
      if (kept !== value) onChange(kept)
    }
  }
  // Going back a page takes the box away without it ever losing focus.
  useEffect(() => () => leave.current(), [])

  const step = (dir: 1 | -1) => {
    const from = value ?? min - by
    // On to the next round number, so 187 goes to 190 rather than 192.
    const next = dir > 0 ? Math.floor(from / by + 1) * by : Math.ceil(from / by - 1) * by
    onChange(Math.min(max, Math.max(min, next)))
  }
  return (
    <span className="wk-stepper">
      <button className="wk-nudge" aria-label={`${label}, less`} disabled={value === undefined || value <= min} onClick={() => step(-1)}>
        −
      </button>
      <input
        type="number"
        inputMode="decimal"
        aria-label={label}
        value={typed ?? value ?? ''}
        placeholder="–"
        onChange={(e) => setTyped(e.target.value)}
        onFocus={(e) => e.currentTarget.select()}
        onBlur={() => leave.current()}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur()
          // Escape forgets what was typed rather than closing the page around it.
          else if (e.key === 'Escape' && typed !== null) {
            e.stopPropagation()
            setTyped(null)
          }
        }}
      />
      <button className="wk-nudge" aria-label={`${label}, more`} disabled={value !== undefined && value >= max} onClick={() => step(1)}>
        +
      </button>
    </span>
  )
}

export function Row({ name, note, children }: { name: string; note?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <div className="wk-row">
      <span>
        <b>{name}</b>
        {note && <small>{note}</small>}
      </span>
      {children}
    </div>
  )
}

export function Switch({ name, note, on, onChange }: { name: string; note?: string; on: boolean; onChange: (on: boolean) => void }) {
  return (
    <button className="wk-row" role="switch" aria-checked={on} onClick={() => onChange(!on)}>
      <span>
        <b>{name}</b>
        {note && <small>{note}</small>}
      </span>
      <i className="wk-switch" />
    </button>
  )
}

/** A few short answers, side by side. */
export function Pick<T extends string | number>({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: T
  options: { value: T; label: string }[]
  onChange: (v: T) => void
}) {
  return (
    <div className="wk-pick" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} aria-pressed={o.value === value} onClick={() => o.value !== value && onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  )
}

/** One of several, each with a line of its own. */
export function Choices<T extends string | number>({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: T
  options: { value: T; label: string; note?: string; color?: string }[]
  onChange: (v: T) => void
}) {
  return (
    <div className="wk-card" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button
          className="wk-row"
          key={o.value}
          role="radio"
          aria-checked={o.value === value}
          onClick={() => o.value !== value && onChange(o.value)}
        >
          <span>
            <b>{o.label}</b>
            {o.note && <small>{o.note}</small>}
          </span>
          {o.color && <i className="wk-swatch" style={{ background: o.color }} />}
          <i className="wk-radio" />
        </button>
      ))}
    </div>
  )
}

export function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h3 className="wk-label">{title}</h3>
      {children}
    </section>
  )
}
