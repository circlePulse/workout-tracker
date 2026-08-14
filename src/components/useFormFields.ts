import { useCallback, useState } from 'react'

/**
 * Lets numeric fields sit empty while you're editing.
 *
 * Writing a default the moment a field is cleared is what made these feel like
 * they enforced a minimum: clear a field showing 14 and the handler stored 12,
 * which pushed 12 straight back into the box. Emptiness is tracked here
 * instead, so the stored value is left alone until a real number is typed, and
 * whether a blank is acceptable is decided on submit rather than per keystroke.
 */
export function useFormFields() {
  const [blanks, setBlanks] = useState<Set<string>>(new Set())
  const [invalid, setInvalid] = useState<Set<string>>(new Set())

  const isBlank = useCallback((id: string) => blanks.has(id), [blanks])
  const isInvalid = useCallback((id: string) => invalid.has(id), [invalid])

  const markBlank = useCallback((id: string, blank: boolean) => {
    setBlanks((prev) => {
      if (prev.has(id) === blank) return prev
      const next = new Set(prev)
      if (blank) next.add(id)
      else next.delete(id)
      return next
    })
    // Editing a field clears its complaint; nagging while someone fixes it is rude.
    if (!blank) setInvalid((prev) => (prev.has(id) ? new Set([...prev].filter((x) => x !== id)) : prev))
  }, [])

  /** Returns true when nothing is offending. Offenders are highlighted. */
  const validate = useCallback((offenders: string[]) => {
    setInvalid(new Set(offenders))
    return offenders.length === 0
  }, [])

  const clearAll = useCallback(() => {
    setBlanks(new Set())
    setInvalid(new Set())
  }, [])

  return { isBlank, isInvalid, markBlank, validate, clearAll, blanks }
}
