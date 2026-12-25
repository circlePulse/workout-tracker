import { fitDumbbell, plateChange, type Loader, type PlateChange } from '../engine/plates'
import type { Equipment } from '../engine/types'

/**
 * How each plate is drawn. Competition colours, 45 down to 2.5, and heights in
 * rough proportion to the real thing. Presentation attributes rather than CSS,
 * so the picture survives plain mode, where the stylesheet is switched off.
 */
export const PLATE_LOOK: Record<string, { color: string; width: number; height: number }> = {
  '45': { color: '#3d83f5', width: 18, height: 96 },
  '35': { color: '#f5c518', width: 16, height: 90 },
  '25': { color: '#35b558', width: 15, height: 84 },
  '10': { color: '#f2f2f2', width: 11, height: 58 },
  '5': { color: '#f0443a', width: 8, height: 42 },
  '2.5': { color: '#a9b0b8', width: 7, height: 32 },
}

const GAP = 3
const SLEEVE = 58 // where the plates start, just past the collar

type Drawn = { size: number; state: 'on' | 'added' | 'off' }

/** Marks which of the plates on the bar are new since the last lift, and which just came off. */
function drawn(plates: number[], change: PlateChange | null): Drawn[] {
  const added = [...(change?.on ?? [])]
  // Taken from the outside in: with a second 10 going on beside one already
  // there, the outer one is the one being added.
  const shown: Drawn[] = [...plates].reverse().map((size) => {
    const at = added.indexOf(size)
    if (at < 0) return { size, state: 'on' as const }
    added.splice(at, 1)
    return { size, state: 'added' as const }
  })
  shown.reverse()
  // What came off is drawn only when nothing replaces it. On a swap the plates
  // going on are the picture, and the words underneath say what they replace.
  if (change?.kind === 'off') for (const size of change.off) shown.push({ size, state: 'off' })
  return shown
}

function BarPicture({ plates, half, label }: { plates: Drawn[]; half: boolean; label: string }) {
  let x = SLEEVE
  const placed = plates.map((p) => {
    const at = x
    x += PLATE_LOOK[String(p.size)].width + GAP
    return { ...p, x: at }
  })
  // Long enough for the sleeve to show past the plates, whatever is on it.
  const width = Math.max(half ? 150 : 300, x + 24)
  return (
    <svg
      className="barpicture"
      viewBox={`0 0 ${width} 104`}
      height={half ? 76 : 104}
      preserveAspectRatio="xMinYMid meet"
      role="img"
      aria-label={label}
    >
      <rect x={0} y={49} width={48} height={6} fill="#6d6d6d" />
      <rect x={SLEEVE - 6} y={48} width={width - SLEEVE + 6} height={8} fill="#4a4a4a" />
      <rect x={46} y={37} width={8} height={30} fill="#9a9a9a" />
      {placed.map((p, i) => {
        const look = PLATE_LOOK[String(p.size)]
        const y = 52 - look.height / 2
        if (p.state === 'off') {
          return (
            <rect
              key={i}
              x={p.x + 1}
              y={y + 1}
              width={look.width - 2}
              height={look.height - 2}
              fill="#111111"
              stroke={look.color}
              strokeWidth={2}
              strokeDasharray="5 4"
            />
          )
        }
        return (
          <g key={i}>
            <rect x={p.x} y={y} width={look.width} height={look.height} fill={look.color} />
            {p.state === 'added' && (
              <rect
                x={p.x - 2}
                y={y - 2}
                width={look.width + 4}
                height={look.height + 4}
                fill="none"
                stroke="#ffffff"
                strokeWidth={2}
              />
            )}
          </g>
        )
      })}
    </svg>
  )
}

/** "25 + 10", each number in its plate's colour. */
function PlateNumbers({ plates }: { plates: number[] }) {
  if (plates.length === 0) return <>Just the bar</>
  return (
    <>
      {plates.map((p, i) => (
        <span key={i}>
          {i > 0 && <span className="plus"> + </span>}
          <span style={{ color: PLATE_LOOK[String(p)].color }}>{p}</span>
        </span>
      ))}
    </>
  )
}

const spoken = (plates: number[]) =>
  plates.length === 0 ? 'Nothing on the bar' : `Each side, inside to outside: ${plates.join(', ')}`

/** The nearest weights that will do, as buttons that fill in the sets. */
function Picks({ options, weight, onPick }: { options: number[]; weight: number; onPick: (w: number) => void }) {
  return (
    <span className="loadpicks">
      {options.map((w) => (
        <button key={w} aria-pressed={w === weight} onClick={() => onPick(w)}>
          {w}
        </button>
      ))}
    </span>
  )
}

const capital = (text: string) => text[0].toUpperCase() + text.slice(1)

/**
 * What to put on the bar: the drawing, the same thing in numbers, and what to
 * change to get there. The weight itself is in the boxes right below, so it
 * isn't said again here. Only when it can't be loaded is there anything to add.
 */
export function BarbellLoad({
  loader,
  weight,
  ideal,
  before,
  barName,
  hint,
  half = false,
  onPick,
}: {
  loader: Loader
  weight: number
  /** The program's own number, when it had to be changed to fit. */
  ideal?: number
  /** What is on the bar already, and which lift left it there if not this one. */
  before: { plates: number[]; from?: string } | null
  /** Which bar to use, when there are two different ones. */
  barName?: string
  /** Anything else to know before loading it. */
  hint?: string
  /** Drawn for half a card, as one of a pair. */
  half?: boolean
  onPick: (weight: number) => void
}) {
  const plates = loader.plates(weight)
  const change = plates && before ? plateChange(before.plates, plates) : null
  const instead = ideal !== undefined && plates && loader.options(ideal).includes(weight) ? ideal : undefined

  let changeText: string | null = null
  if (change?.kind === 'same') changeText = before?.from ? `Same plates as ${before.from}` : null
  else if (change) changeText = before?.from ? `From ${before.from}: ${change.text}` : capital(change.text)

  return (
    <div className={`loadpanel${half ? ' half' : ''}`}>
      <BarPicture
        plates={plates ? drawn(plates, change) : []}
        half={half}
        label={plates ? spoken(plates) : 'Nothing to load for this weight'}
      />
      <div className="loadrow">
        {plates ? (
          <>
            <span className="loadnumbers">
              <PlateNumbers plates={plates} />
            </span>
            {plates.length > 0 && <span className="loadside">each side</span>}
          </>
        ) : (
          <>
            <span className="loadmiss">Can't load {weight}. Use</span>
            <Picks options={loader.options(weight)} weight={weight} onPick={onPick} />
          </>
        )}
      </div>
      {barName && <div className="loadside">{barName}</div>}
      {changeText && <div className="platechange">{changeText}</div>}
      {hint && <div className="loadwhy">{hint}</div>}
      {instead !== undefined && (
        <div className="loadwhy">
          {loader.why(instead).text} Use{' '}
          <Picks options={loader.options(instead)} weight={weight} onPick={onPick} />
        </div>
      )}
    </div>
  )
}

/**
 * Says something only when the dumbbell asked for isn't one you own. When it is,
 * the number in the boxes is the one to pick up, and there is nothing to add.
 */
export function DumbbellLoad({
  eq,
  count,
  weight,
  ideal,
  onPick,
}: {
  eq: Equipment
  count: 1 | 2
  weight: number
  ideal?: number
  onPick: (weight: number) => void
}) {
  const owned = eq.dumbbells.includes(weight)
  const wanted = !owned ? weight : ideal !== undefined && fitDumbbell(eq, ideal).options.includes(weight) ? ideal : null
  if (wanted === null) return null
  return (
    <div className="loadpanel">
      <div className="loadwhy">
        You don't have {count === 1 ? `a ${wanted}` : `${wanted}s`}. Use{' '}
        <Picks options={fitDumbbell(eq, wanted).options} weight={weight} onPick={onPick} />
      </div>
    </div>
  )
}
