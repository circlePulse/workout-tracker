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

/* The plate drawings carry their own colours, several of them light, so they
   keep the dark ground they were chosen for even here. */
.loadpanel {
  background: #111;
  color: #fff;
  padding: 0.7em;
  margin: 0.7em 0;
}

.loadhead,
.loadrow,
.loadoptions,
.dumbbellrack,
.dumbbellchips,
.platelegend,
.weightsbar,
.weightsother,
.askactions,
.superhead,
.pairlist,
.platerow {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.6em;
}

.loadhead, .loadrow { justify-content: space-between; }
.barpicture { display: block; max-width: 100%; }
.loadopt { background: #111; color: #fff; border: 1px solid #999; text-align: left; }
.loadopt > * { display: block; }
.dumbbellrack .on { outline: 2px solid #fff; padding: 0 0.3em; }
.platesize { width: 4em; }
.superhead h4 { margin: 0.6em 0; }
.superlift + .superlift { border-top: 1px solid #999; }
.superorder { margin-top: 1em; font-weight: bold; }
.superwho { flex-basis: 100%; font-weight: bold; }
.superwho small { margin-left: 0.5em; font-weight: normal; }
.superrow { margin-bottom: 0.4em; }
.superrow.next { border-left: 4px solid #1a73e8; padding-left: 0.4em; }
.platerow svg { background: #111; }
.weightslabel { margin-top: 1em; font-weight: bold; }
.weightscard input[type='number'] { width: 5em; margin-left: 0.4em; }

/* What's picked is a filled chip in the app. Here it is a heavier outline. */
.chip[aria-pressed='true'],
.loadopt[aria-pressed='true'] { outline: 3px solid #1a73e8; font-weight: bold; }

.platelegend i { display: inline-block; width: 0.6em; height: 1em; background: #777; margin-right: 0.4em; }
.platelegend .added { outline: 2px solid #000; outline-offset: 1px; }
.platelegend .off { background: none; border: 2px dashed #777; }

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

// ---------- Windows 98 ----------

const WIN98_ID = 'win98-mode'

/**
 * A skin rather than a replacement. The app's stylesheet stays on and this
 * layers over it, because almost everything Windows 98 needs is already a
 * token here — the palette, the three faces, the two chart series. What's left
 * is the part tokens can't express: the 3D bevels, which are four inset
 * shadows deep, and title bars made out of headings the cards already have.
 *
 * Every rule is scoped to [data-win98], so turning it off is one attribute and
 * nothing has to be undone.
 */
const WIN98_CSS = `
/* Raised: light from the top left, shadow to the bottom right. Two rings of
   each, which is what gives the era its particular chunkiness. */
[data-win98] {
  --w98-face: #c0c0c0;
  --w98-raise: inset -1px -1px #0a0a0a, inset 1px 1px #ffffff,
    inset -2px -2px #808080, inset 2px 2px #dfdfdf;
  --w98-sink: inset -1px -1px #ffffff, inset 1px 1px #0a0a0a,
    inset -2px -2px #dfdfdf, inset 2px 2px #808080;
  --w98-title: linear-gradient(90deg, #000080, #1084d0);

  --bg: #008080;
  --text: #000000;
  --muted: #3f3f3f;
  --line: #808080;
  --line-dim: #a8a8a8;
  --series-2: #000080;
  --series-3: #6a6a6a;
  --head: Tahoma, 'MS Sans Serif', Verdana, Geneva, sans-serif;
  --cond: Tahoma, 'MS Sans Serif', Verdana, Geneva, sans-serif;
  --body: Tahoma, 'MS Sans Serif', Verdana, Geneva, sans-serif;
  color-scheme: light;

  /* applyAccent writes these three straight onto the element, which beats any
     stylesheet — so they have to be taken by force. Navy is the whole point. */
  --red: #000080 !important;
  --on-accent: #ffffff !important;
}

[data-win98] body {
  background: #008080;
  font-size: 12px;
}

/* The app sets these uppercase with wide tracking. Nothing in 1998 did that. */
[data-win98] h1,
[data-win98] h2,
[data-win98] h3,
[data-win98] button,
[data-win98] .badge,
[data-win98] .sugglabel,
[data-win98] .whenlabel,
[data-win98] .accentname,
[data-win98] .sheetsection,
[data-win98] .plainrow,
[data-win98] .tabs button,
[data-win98] .pendingchip b,
[data-win98] .pos,
[data-win98] .syncbar,
[data-win98] .unit,
[data-win98] .setlabel,
[data-win98] .rpe,
[data-win98] .whendue,
[data-win98] .setturn,
[data-win98] .flag {
  text-transform: none;
  letter-spacing: 0;
}

/* These sit on the desktop rather than inside a window, and the palette that
   makes silver readable makes teal unreadable. White, the way icon labels
   always were. */
[data-win98] .header h2,
[data-win98] .header .pos,
[data-win98] .syncbar,
[data-win98] .syncbar span,
[data-win98] .statline {
  color: #ffffff;
}

[data-win98] .header {
  border-bottom: 2px solid #ffffff;
}

/* ---- windows ---- */

[data-win98] .card {
  background: var(--w98-face);
  border: none;
  padding: 3px;
  box-shadow: var(--w98-raise);
}

/* The heading each card already carries becomes its title bar. */
/* Only headings that are the card's own first child. The pull-up card's
   heading is nested beside its counter, so a title bar there would start
   halfway across the window. It stays a plain group box. */
[data-win98] .card > h3,
[data-win98] .card > .titlerow {
  display: flex;
  align-items: center;
  gap: 5px;
  background: var(--w98-title);
  color: #fff;
  padding: 3px 4px;
  margin: -3px -3px 5px;
  font-size: 12px;
  font-weight: 700;
}

[data-win98] .card .titlerow h3,
[data-win98] .card > h3 {
  color: #fff;
  font-size: 12px;
  font-weight: 700;
}

/* RPE is bare text on the caption, and the muted grey it uses is fine on
   silver but invisible on navy. The pencil beside it is not bare text — it is
   a button with its own silver face, so it keeps the black every other button
   label has. */
[data-win98] .card > .titlerow .rpe {
  color: #fff;
}

/*
 * A finished card is an inactive window, and Windows 98 had a colour for
 * exactly that: the caption gradient goes grey. It reads as dimmed the way the
 * rest of a done card already does — everything else in one drops to 45%
 * opacity — and it is the authentic pair to the navy, not an approximation.
 */
[data-win98] .card.done > .titlerow,
[data-win98] .card.done > h3 {
  background: linear-gradient(90deg, #808080, #b5b5b5);
}

/* Inside a card the body sits on the face, so it needs its own padding back. */
[data-win98] .card > *:not(h3):not(.titlerow) {
  padding-left: 3px;
  padding-right: 3px;
}

/* ---- controls ---- */

[data-win98] button {
  background: var(--w98-face);
  color: #000;
  border: none;
  padding: 4px 11px;
  font-family: var(--body);
  font-size: 12px;
  font-weight: 400;
  box-shadow: var(--w98-raise);
  /*
   * Zero duration, so nothing animates — this is a delay, not a movement.
   *
   * A button that ends up sunken because of the click — a tab becoming
   * current, a ladder rung switching on — loses :active the instant the mouse
   * comes up but doesn't gain its new class until React re-renders a frame
   * later. For that one frame it pops back out, which is the flicker. Holding
   * the old shadow for 90ms bridges the gap: the class lands well inside it and
   * the swap never becomes visible.
   */
  transition: box-shadow 0s linear 90ms;
}

/*
 * The bevel inverts and nothing else moves.
 *
 * A real 98 button also nudges its label a pixel down and right, which in CSS
 * means adjusting padding — but padding here has to be written absolutely, and
 * that replaces whatever each button already had. Buttons carry very different
 * padding (a phone tab has 13px, a rung 9px, the sync button 5px), so a single
 * absolute value shrank most of them on press, the phone tabs by 18px. There
 * is no way to say "one pixel more than whatever you have", so the nudge goes
 * and the size stays put.
 */
[data-win98] button:active:not(:disabled) {
  box-shadow: var(--w98-sink);
  /* Pressing has to read as instant; only the release is held. */
  transition-delay: 0s;
}

[data-win98] button:disabled {
  color: #808080;
  text-shadow: 1px 1px #ffffff;
}

/* The default button wears a heavy outer ring, as it always did. */
[data-win98] button.primary,
[data-win98] .updatebtn {
  background: var(--w98-face);
  color: #000;
  box-shadow: 0 0 0 1px #0a0a0a, var(--w98-raise);
}

[data-win98] button.primary:active,
[data-win98] button.updatebtn:active {
  box-shadow: 0 0 0 1px #0a0a0a, var(--w98-sink);
}

[data-win98] .updatebtn.saved {
  animation: none;
  background: var(--w98-face);
  color: #000;
}

[data-win98] input[type='number'],
[data-win98] input[type='text'],
[data-win98] input[type='password'],
[data-win98] select {
  background: #fff;
  color: #000;
  border: none;
  padding: 3px 4px;
  font-family: var(--body);
  font-size: 12px;
  box-shadow: var(--w98-sink);
}

/* White box, black tick — never a filled one. */
[data-win98] input[type='checkbox'] {
  width: 13px;
  height: 13px;
  background: #fff;
  border: none;
  box-shadow: var(--w98-sink);
}

[data-win98] input[type='checkbox']:checked {
  background: #fff
    url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23000000' stroke-width='4'%3E%3Cpath d='M4 12.5 L9.5 18 L20 6'/%3E%3C/svg%3E")
    center / 9px 9px no-repeat;
  box-shadow: var(--w98-sink);
}

/* ---- tab strip ---- */

[data-win98] .tabs {
  background: var(--w98-face);
  border: none;
  gap: 2px;
  padding: 3px;
  /* The app stretches these to the full height of the bar, which fights a
     button that wants its own padding and left the active one hanging below. */
  align-items: center;
  box-shadow: var(--w98-raise);
}

/* The wordmark is set in the display face at 2px tracking. Nothing in 1998
   was, least of all a title bar. */
[data-win98] .tabs .brand {
  font-family: var(--body);
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0;
  text-transform: none;
  color: #000;
  gap: 6px;
  padding: 0 4px;
}

[data-win98] .tabs .brand img {
  width: 16px;
  height: 16px;
}

/*
 * Toolbar buttons rather than true tabs. A real tab control merges its active
 * tab into the panel beneath it, and there is no panel here — the content sits
 * straight on the desktop. Pressed-in says the same thing, and unlike a taller
 * tab it cannot hang off the bottom of the bar.
 *
 * flex is deliberately left alone: the app gives these flex:1 on a phone and
 * flex:0 0 auto on a desktop, and both are right.
 */
[data-win98] .tabs button {
  border: none;
  margin: 0;
  padding: 7px 14px;
  font-size: 12px;
  color: #000;
  box-shadow: var(--w98-raise);
}

[data-win98] .tabs button.active {
  font-weight: 700;
  box-shadow: var(--w98-sink);
}

/* Thumbs need more than a mouse does, and the phone bar is the one you tap.
   This lands the bar at the same height the app's own phone tabs are. */
@media (pointer: coarse) {
  [data-win98] .tabs button {
    padding: 13px 14px;
  }
}

/* ---- dialogs ---- */

[data-win98] .overlay {
  background: rgba(0, 0, 0, 0.3);
}

[data-win98] .sheet {
  background: var(--w98-face);
  border: none;
  border-top: none;
  padding: 3px;
  box-shadow: var(--w98-raise);
}

[data-win98] .sheet > h3 {
  background: var(--w98-title);
  color: #fff;
  margin: 0 0 8px;
  padding: 3px 4px;
  font-size: 12px;
  font-weight: 700;
}

[data-win98] .sheet > *:not(h3) {
  padding-left: 3px;
  padding-right: 3px;
}

/* ---- odds and ends ---- */

[data-win98] .header {
  border-bottom: 2px solid #808080;
}

[data-win98] .badge,
[data-win98] .flag,
[data-win98] .pendingchip {
  background: var(--w98-face);
  border: none;
  color: #000;
  box-shadow: var(--w98-raise);
  padding: 2px 6px;
}

[data-win98] .completebar {
  background: none;
}

[data-win98] .fpprungs .rung {
  background: var(--w98-face);
  border: none;
  color: #000;
  box-shadow: var(--w98-raise);
}

[data-win98] .fpprungs .rung.on {
  color: #000;
  box-shadow: var(--w98-sink);
}

[data-win98] .chartgrid { stroke: #808080; }
[data-win98] .charttick { fill: #000; }

[data-win98] .testbanner {
  background: #ffffe1;
  color: #000;
  box-shadow: 0 0 0 1px #0a0a0a;
}

[data-win98] .testbanner button {
  border: none;
  color: #000;
}

/* ---- what to load ---- */

/* A sunken black well, like the era's own paint and media windows. Navy text
   can't be read on it, so the accent goes to the title bar's lighter end. */
[data-win98] .loadpanel {
  --red: #4db2ff;
  --on-accent: #000000;
  box-shadow: var(--w98-sink);
}

/* The class twice, to outrank the rule that pads everything in a card by 3px. */
[data-win98] .card > .loadpanel.loadpanel {
  padding: 8px 10px 10px;
}

/* A white 10 on silver is barely there. */
[data-win98] .platerow svg {
  background: #111111;
}

[data-win98] .loadhead,
[data-win98] .superhead h4,
[data-win98] .superthen,
[data-win98] .superorder,
[data-win98] .superwho,
[data-win98] .weightslabel {
  text-transform: none;
  letter-spacing: 0;
}

/* Links and pictures, not buttons with a face of their own. */
[data-win98] .weightslink,
[data-win98] .weightslink:active:not(:disabled),
[data-win98] .loadopt,
[data-win98] .loadopt:active:not(:disabled) {
  background: transparent;
  color: var(--text);
  box-shadow: none;
}

[data-win98] .weightslink {
  padding: 8px 0;
}

[data-win98] .weightslink.inline {
  padding: 0;
  font: inherit;
}

[data-win98] .loadopt {
  border: 1px solid var(--line);
  padding: 8px;
}

[data-win98] .loadopt[aria-pressed='true'] {
  border-color: var(--red);
  box-shadow: inset 0 0 0 1px var(--red);
}

[data-win98] .chip[aria-pressed='true'] {
  background: var(--red);
  color: var(--on-accent);
  box-shadow: var(--w98-sink);
}

[data-win98] .backlink .icon {
  color: #000;
}

[data-win98] .platelegend {
  color: #fff;
}

[data-win98] .platelegend i { background: #d0d0d0; }
[data-win98] .platelegend .added { outline-color: #fff; }
[data-win98] .platelegend .off { background: transparent; border-color: #d0d0d0; }
`

/**
 * Puts the app in Windows 98 dress. The stylesheet is injected once and then
 * only the attribute moves, so there is nothing to tear down.
 */
export function applyWin98(on: boolean): void {
  let sheet = document.getElementById(WIN98_ID) as HTMLStyleElement | null
  if (!sheet) {
    sheet = document.createElement('style')
    sheet.id = WIN98_ID
    sheet.textContent = WIN98_CSS
    document.head.append(sheet)
  }
  document.documentElement.toggleAttribute('data-win98', on)

  // Three modes share this one meta, so switching off has to hand it back
  // rather than assume the dark default. Plain mode's attribute is already set
  // by the time this runs — its effect is declared first in App.
  const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')
  if (meta) {
    meta.content = on
      ? '#008080'
      : document.documentElement.hasAttribute('data-plain')
        ? '#ffffff'
        : '#030303'
  }
}
