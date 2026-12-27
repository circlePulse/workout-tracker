import { useSyncExternalStore } from 'react'

const query = () => window.matchMedia('(min-width: 900px)')

const subscribe = (onChange: () => void) => {
  const wide = query()
  wide.addEventListener('change', onChange)
  return () => wide.removeEventListener('change', onChange)
}

/** Whether there's room for the desktop layout. The same width the stylesheet changes at. */
export function useWide(): boolean {
  return useSyncExternalStore(subscribe, () => query().matches)
}
