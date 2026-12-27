import { useState } from 'react'

/**
 * A number input you can actually edit.
 *
 * Keeping the text in local state matters: callers routinely substitute a
 * default for an empty field (`v ?? 30`), and a fully state-controlled input
 * would slam that default back into the box the instant you deleted the last
 * digit — leaving you unable to clear it, and forcing the "type the new digit,
 * then delete the old one" dance. Here the box holds whatever you typed,
 * including nothing, while only valid numbers are committed upward.
 *
 * The buffer also covers callers that reject out-of-range values (the FPP max
 * needs 3+): typing "1" on the way to "12" shows "1" even though nothing is
 * committed yet. Committing on change rather than on blur is deliberate —
 * blur and a subsequent button click are separate events, so a commit deferred
 * to blur can lose to a handler that reads state first.
 */
export default function NumField({
  label,
  ariaLabel,
  value,
  onChange,
  placeholder,
  inputMode = 'decimal',
  invalid = false,
}: {
  label?: string
  /** Said but not shown, where the layout already makes it plain on screen. */
  ariaLabel?: string
  value: number | undefined
  onChange: (v: number | undefined) => void
  placeholder?: string
  inputMode?: 'decimal' | 'numeric'
  /** Flagged by a submit check — the box turns red until it's edited. */
  invalid?: boolean
}) {
  const [text, setText] = useState(value?.toString() ?? '')
  const [lastValue, setLastValue] = useState(value)

  // Adopt changes that came from elsewhere (a reset, an import, a sync) without
  // clobbering what is being typed right now.
  const parsed = text.trim() === '' ? undefined : Number(text)
  if (value !== lastValue) {
    setLastValue(value)
    if (value !== parsed) setText(value?.toString() ?? '')
  }

  const commit = (raw: string) => {
    const trimmed = raw.trim()
    if (trimmed === '') return onChange(undefined)
    const next = Number(trimmed)
    if (Number.isFinite(next)) onChange(next)
  }

  const input = (
    <input
      type="number"
      aria-label={ariaLabel}
      inputMode={inputMode}
      className={invalid ? 'invalid' : undefined}
      value={text}
      placeholder={placeholder}
      onChange={(e) => {
        setText(e.target.value)
        commit(e.target.value)
      }}
      onFocus={(e) => e.currentTarget.select()}
      // Note: no onBlur restore. An empty box is allowed to stay empty so a
      // submit check can complain about it, rather than silently refilling.
    />
  )

  return label ? (
    <label>
      {label}
      {input}
    </label>
  ) : (
    input
  )
}
