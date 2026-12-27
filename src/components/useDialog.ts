import { useEffect, useRef } from 'react'

/**
 * What every dialog owes a keyboard: Escape closes it, Tab stays inside it, and
 * closing gives focus back to whatever opened it. Without this, Tab carried on
 * through the workout behind an open sheet, where Enter could tick a set you
 * couldn't see.
 *
 * Focus goes to the dialog itself rather than its first box, because focusing a
 * box brings up the phone's keyboard.
 */
export function useDialog<T extends HTMLElement = HTMLDivElement>(onClose?: () => void) {
  const ref = useRef<T>(null)
  const close = useRef(onClose)
  close.current = onClose

  useEffect(() => {
    const opener = document.activeElement
    if (!ref.current?.contains(opener)) ref.current?.focus({ preventScroll: true })

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') return close.current?.()
      const dialog = ref.current
      if (e.key !== 'Tab' || !dialog) return
      const stops = [...dialog.querySelectorAll<HTMLElement>('button, input, select, a[href]')].filter(
        (el) => !el.matches(':disabled') && el.getClientRects().length > 0,
      )
      if (stops.length === 0) return e.preventDefault()
      const [first, last] = [stops[0], stops[stops.length - 1]]
      const at = document.activeElement
      const outside = !dialog.contains(at) || at === dialog
      if (e.shiftKey ? outside || at === first : outside || at === last) {
        e.preventDefault()
        ;(e.shiftKey ? last : first).focus()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true })
    }
  }, [])

  return ref
}
