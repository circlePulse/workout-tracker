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


// ---------- plain mode ----------

const PLAIN_ID = 'plain-mode'

/**
 * Everything the app's stylesheet does is switched off rather than overridden,
 * so what you get is the browser's own rendering. These are the only rules
 * added back, and each one exists because without it something becomes
 * unreachable rather than merely unstyled.
 */
const PLAIN_CSS = `
/* An unstyled body has no background of its own, so it composites over
   whatever the host paints — which on a dark phone or a dark embed is black
   text on black. Plain has to mean plain, not invisible, so the page states
   its ground and asks the UA for light form controls to match. */
:root {
  color-scheme: light;
  /* The chart series after the accent were chosen against near-black; on this
     ground the lighter of the two is all but invisible. */
  --series-2: #2b2b2b;
  --series-3: #7a7a7a;
}
body { background: #fff; color: #000; }

/* The dialogs render last in the document. Left in flow they land below a very
   long page, so finishing a day would look like the button did nothing. */
.overlay {
  position: fixed;
  inset: 0;
  overflow: auto;
  background: #fff;
  padding: 1em;
}

/* The nav carries the mark and the phone header carries it again — the app's
   stylesheet hides whichever one the screen doesn't want. */
.brandmobile { display: none; }
`

/**
 * Switches the app's own styling off. The accent custom properties stay on the
 * root element, so the trends charts still draw in your colour.
 */
export function applyPlain(on: boolean): void {
  let sheet = document.getElementById(PLAIN_ID) as HTMLStyleElement | null
  if (!sheet) {
    sheet = document.createElement('style')
    sheet.id = PLAIN_ID
    sheet.textContent = PLAIN_CSS
    document.head.append(sheet)
  }
  sheet.disabled = !on

  const sheets = document.querySelectorAll<HTMLStyleElement | HTMLLinkElement>(
    'style, link[rel="stylesheet"]',
  )
  for (const el of sheets) if (el.id !== PLAIN_ID) el.disabled = on

  document.documentElement.toggleAttribute('data-plain', on)
  // The address bar picks this up on a phone, and a dark bar over a white page
  // is the one thing that would still look half-dressed.
  const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')
  if (meta) meta.content = on ? '#ffffff' : '#030303'
}
