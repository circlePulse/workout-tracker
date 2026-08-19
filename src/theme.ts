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
   whatever the host paints — which on a dark phone is black text on black.
   Plain has to mean plain, not invisible. */
:root {
  color-scheme: light;
  /* The chart series after the accent were chosen against near-black; on this
     ground the lighter of the two is all but invisible. */
  --series-2: #2b2b2b;
  --series-3: #7a7a7a;
}
body { background: #fff; color: #000; }

#root {
  /* The app's box-sizing reset is in the stylesheet that just got switched
     off, so padding would otherwise add to this rather than sit inside it. */
  box-sizing: border-box;
  max-width: 1140px;
  margin: 0 auto;
  padding: 1em;
}

/* Enough of a box to tell one exercise from the next. */
.card {
  border: 1px solid #999;
  padding: 0.7em;
  margin-bottom: 0.7em;
}

/* The same grid the styled app uses, mirrored rather than approximated:
   one column until there is room for 350px of card, then as many as fit.
   align-items: start matters — without it every card in a row stretches to
   the tallest one. */
.cardgrid {
  display: grid;
  grid-template-columns: 1fr;
  gap: 0.7em;
  align-items: start;
}

.cardgrid .card { margin-bottom: 0; }

@media (min-width: 900px) {
  .cardgrid { grid-template-columns: repeat(auto-fill, minmax(22em, 1fr)); }

  /* Settings cards differ wildly in height, and a grid row inflates to its
     tallest card. Columns flow instead, so short cards don't strand space. */
  .cardgrid.wide {
    display: block;
    columns: 2;
    column-gap: 0.7em;
  }

  .cardgrid.wide .card {
    margin-bottom: 0.7em;
    break-inside: avoid;
  }
}

/* These are all rows of small parts — a label, a badge, an input, a unit. As
   plain inline content they run together: "S1RPE 7", "OHPDeadliftBarbell Row".
   One rule gives every one of them the space to be read. */
.titlerow,
.setrow,
.flags,
.cardactions,
.chartlegend,
.blocktoggle,
.settingsrow,
.fields,
.sheetnav,
.wiznav,
.fpprungs,
.proposalwhen,
.topbar,
.tabs {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.45em;
}

/* A default number input is around twenty characters wide, so two of them plus
   their units cannot share a card and every set row wraps down the middle.
   These are the widths the styled app uses. */
.setrow input[type='number'] { width: 4em; }
.settingsrow input { width: 4.5em; }
.editfield input[type='number'] { width: 5.5em; }

/* Dialogs render last in the document, so left in flow they land below a very
   long page and finishing a day looks like the button did nothing. They sit on
   top instead, as a card over a dimmed page. */
.overlay {
  position: fixed;
  inset: 0;
  overflow: auto;
  background: rgba(0, 0, 0, 0.45);
  padding: 1.5em 1em;
}

.sheet {
  max-width: 34em;
  margin: 0 auto;
  background: #fff;
  border: 1px solid #333;
  padding: 1em;
}

/* The nav carries the mark and the phone header carries it again — the app's
   stylesheet hides whichever one the screen doesn't want. */
.brandmobile { display: none; }

/* The mark is a 128px asset. At its natural size it pushes the day off the
   top of the screen. */
.brand img {
  height: 1.8em;
  width: auto;
}

/* The legend's colour keys are empty <i> elements that take their colour from
   an inline style and their size from CSS. Without a size they collapse and
   the legend becomes three names with nothing tying them to three lines. */
.chartlegend span {
  display: inline-flex;
  align-items: center;
  gap: 0.35em;
}

.chartlegend i {
  display: inline-block;
  width: 1.2em;
  height: 0.2em;
}

/* Chart gridlines and axis labels take their colour from CSS, so without this
   the gridlines vanish and the labels fall back to fill black. */
.chartgrid { stroke: #ccc; }
.charttick { fill: #555; font-size: 11px; }

/* Same problem, worse consequence: the accent swatches are empty elements
   coloured inline and sized in CSS, so the colour picker would offer three
   colours you cannot see. The small square inside each is the text colour
   that accent pairs with. */
.accentpicker {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5em;
}

.accentopt {
  width: 11em;
  text-align: left;
}

.accentswatch {
  display: flex;
  align-items: flex-end;
  justify-content: flex-end;
  width: 100%;
  height: 2em;
  padding: 0.25em;
  margin-bottom: 0.3em;
}

.accentswatch span {
  width: 0.6em;
  height: 0.6em;
}

.accentname { display: block; font-weight: bold; }

/* Which one is on: the app marks it with a coloured border and inset ring. */
.accentopt.on { outline: 2px solid #000; }

/* Notes are explanations, and several are spans that otherwise run straight
   into the label they explain — "Plain modeTurns the stylesheet off". */
.note { display: block; }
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
