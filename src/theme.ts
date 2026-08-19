import type { AccentId } from './engine/types'

/**
 * The accent is a fill as often as it is a mark — the finish button, a ticked
 * box, a lit ladder rung — so each one carries the colour that has to sit on
 * top of it. White stops holding somewhere below 3:1, which is why the two
 * bright accents pair with near-black instead.
 */
export interface Accent {
  id: AccentId
  name: string
  hex: string
  /** Text and ticks drawn on the accent. */
  onAccent: string
  /** Contrast of `onAccent` against `hex`, for the picker to show its working. */
  contrast: string
  note: string
  /** The app mark, with the bar under the W in this accent. */
  mark: string
}

export const ACCENTS: Accent[] = [
  {
    id: 'signal',
    name: 'Signal',
    hex: '#ff1a1a',
    onAccent: '#ffffff',
    contrast: '3.9:1',
    note: 'Pure red, nothing earthy in it.',
    mark: '/mark-signal.png',
  },
  {
    id: 'safety',
    name: 'Safety',
    hex: '#ff6b00',
    onAccent: '#0a0a0a',
    contrast: '7.4:1',
    note: 'Full orange — industrial signage rather than danger.',
    mark: '/mark-safety.png',
  },
  {
    id: 'amber',
    name: 'Amber',
    hex: '#ffb020',
    onAccent: '#0a0a0a',
    contrast: '11.5:1',
    note: 'Warm and bright. Yellow, whatever the name says.',
    mark: '/mark-amber.png',
  },
]

export const DEFAULT_ACCENT: AccentId = 'signal'

export function accentById(id: AccentId | undefined): Accent {
  return ACCENTS.find((a) => a.id === id) ?? ACCENTS[0]
}

/** The checkbox tick, which is painted rather than typed — see Icons.tsx. */
const tick = (stroke: string) =>
  `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='${encodeURIComponent(
    stroke,
  )}' stroke-width='3'%3E%3Cpath d='M4 12.5 L9.5 18 L20 6'/%3E%3C/svg%3E")`

/**
 * Writes the accent onto the document. Set on the root element rather than
 * swapped as a stylesheet so it lands in one paint and every `var(--red)` in
 * the app follows without knowing the theme exists.
 */
export function applyAccent(id: AccentId | undefined): void {
  const a = accentById(id)
  const root = document.documentElement.style
  root.setProperty('--red', a.hex)
  root.setProperty('--on-accent', a.onAccent)
  root.setProperty('--tick', tick(a.onAccent))
}
