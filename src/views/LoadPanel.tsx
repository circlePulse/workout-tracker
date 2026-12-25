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

function BarPicture({ plates, height, label }: { plates: Drawn[]; height: number; label?: string }) {
  let x = SLEEVE
  const placed = plates.map((p) => {
    const at = x
    x += PLATE_LOOK[String(p.size)].width + GAP
    return { ...p, x: at }
  })
  // Long enough for the sleeve to show past the plates, whatever is on it.
  const width = Math.max(label ? 300 : 150, x + 24)
  return (
    <svg
      className="barpicture"
      viewBox={`0 0 ${width} 104`}
      height={height}
      preserveAspectRatio="xMinYMid meet"
      {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })}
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

const orList = (weights: number[]) => weights.join(' or ')

function EditLink({ onClick }: { onClick: () => void }) {
  return (
    <button className="weightslink" onClick={onClick}>
      Edit my weights
    </button>
  )
}

/**
 * What to put on the bar. Normally one picture, with what to change from the
 * last lift. When the program's number can't be made, the weights either side of
 * it as buttons instead, with the closest already in the boxes.
 */
export function BarbellLoad({
  loader,
  bar,
  weight,
  ideal,
  before,
  then,
  hint,
  onPick,
  onEditWeights,
}: {
  loader: Loader
  /** Which bar this is, when there are two in use. */
  bar?: 1 | 2
  weight: number
  /** The program's own number, when it had to be changed to fit. */
  ideal?: number
  /** What the last barbell lift left on the bar. */
  before: { plates: number[]; from: string } | null
  /** The weight this bar goes to next, when it changes partway through. */
  then?: { weight: number; plates: number[] }
  /** Anything else to know before loading it. */
  hint?: string
  onPick: (weight: number) => void
  onEditWeights: () => void
}) {
  const plates = loader.plates(weight)
  const change = plates && before ? plateChange(before.plates, plates) : null
  const next = plates && then ? plateChange(plates, then.plates) : null
  const changeLine = (
    <>
      {change && (
        <div className="platechange">
          From {before!.from}: {change.text}
        </div>
      )}
      {hint && <div className="note">{hint}</div>}
      {next && next.kind !== 'same' && (
        <div className="note">
          Then {then!.weight}: {next.text}
        </div>
      )}
    </>
  )
  const title = bar ? `Bar ${bar} · each side` : 'Load each side'
  const options = ideal === undefined ? [] : loader.options(ideal)

  // A weight typed over the suggestion that isn't one of the two on offer gets
  // the ordinary picture: the choice below is about the program's number.
  if (ideal !== undefined && options.length > 0 && (options.includes(weight) || !plates)) {
    const why = loader.why(ideal)
    return (
      <div className="loadpanel">
        <div className="loadhead">
          <span>{title}</span>
          <EditLink onClick={onEditWeights} />
        </div>
        <div className="loadwhy">
          {why.text} {options.length > 1 ? 'Pick the closest:' : 'The closest you have:'}
        </div>
        <div className="loadoptions">
          {options.map((w) => (
            <button key={w} className="loadopt" aria-pressed={w === weight} onClick={() => onPick(w)}>
              <span className="loadoptweight">{w}</span>
              <BarPicture plates={drawn(loader.plates(w) ?? [], null)} height={64} />
              <span className="loadoptplates">
                <PlateNumbers plates={loader.plates(w) ?? []} />
              </span>
            </button>
          ))}
        </div>
        {changeLine}
        {why.missing !== undefined && (
          <div className="note">
            Got {why.have ? 'another' : 'a'} pair of {why.missing}s?{' '}
            <button className="weightslink inline" onClick={onEditWeights}>
              Add them to my weights
            </button>{' '}
            and {ideal} works.
          </div>
        )}
      </div>
    )
  }

  return (
    <div className="loadpanel">
      <div className="loadhead">
        <span>{title}</span>
        <EditLink onClick={onEditWeights} />
      </div>
      {plates ? (
        <>
          <BarPicture plates={drawn(plates, change)} height={104} label={spoken(plates)} />
          <div className="loadrow">
            <span className="loadnumbers">
              <PlateNumbers plates={plates} />
            </span>
            {plates.length > 0 && (
              <span className="loadmath">
                {loader.bar} bar + 2 × {plates.reduce((a, b) => a + b, 0)}
              </span>
            )}
          </div>
          {changeLine}
        </>
      ) : (
        <>
          {/* Same height as the picture and its numbers, so the box being typed
              into doesn't jump about under your thumb. */}
          <BarPicture plates={[]} height={104} label="Nothing to load for this weight" />
          <div className="loadrow">
            <span className="loadmiss">
              {loader.why(weight).text} Closest: {orList(loader.options(weight))}.
            </span>
          </div>
        </>
      )}
    </div>
  )
}

function DumbbellPicture() {
  return (
    <svg className="dumbbellpicture" width={56} height={32} viewBox="0 0 56 32" aria-hidden="true">
      <rect x={18} y={14} width={20} height={4} fill="#9a9a9a" />
      <rect x={2} y={6} width={8} height={20} fill="#e8e8e8" />
      <rect x={10} y={2} width={8} height={28} fill="#e8e8e8" />
      <rect x={38} y={2} width={8} height={28} fill="#e8e8e8" />
      <rect x={46} y={6} width={8} height={20} fill="#e8e8e8" />
    </svg>
  )
}

/** Which dumbbells to pick up, and where the next jump goes. */
export function DumbbellLoad({
  eq,
  count,
  weight,
  ideal,
  jump,
  held,
  increment,
  threshold,
  onPick,
  onEditWeights,
}: {
  eq: Equipment
  count: 1 | 2
  weight: number
  ideal?: number
  /** The dumbbell a threshold would move to, or null when there isn't one. */
  jump: number | null
  held: boolean
  increment: number
  threshold: number
  onPick: (weight: number) => void
  onEditWeights: () => void
}) {
  const owned = eq.dumbbells.includes(weight)
  const name = (w: number) => (count === 1 ? `one ${w}` : `the ${w}s`)
  const options = ideal === undefined ? [] : fitDumbbell(eq, ideal).options
  const heaviest = Math.max(...eq.dumbbells)
  const choosing = ideal !== undefined && (options.includes(weight) || !owned)

  return (
    <div className="loadpanel">
      <div className="loadhead">
        <span>{count === 1 ? 'Dumbbell' : 'Dumbbells'}</span>
        <EditLink onClick={onEditWeights} />
      </div>
      {choosing ? (
        <>
          <div className="loadwhy">
            You don't have {count === 1 ? `a ${ideal}` : `${ideal}s`}.{' '}
            {options.length > 1 ? 'Pick the closest:' : 'The closest you have:'}
          </div>
          <div className="loadoptions">
            {options.map((w) => (
              <button key={w} className="loadopt" aria-pressed={w === weight} onClick={() => onPick(w)}>
                <span className="loadoptweight">Use {name(w)}</span>
              </button>
            ))}
          </div>
        </>
      ) : (
        <>
          <div className="loadrow">
            <DumbbellPicture />
            {owned ? (
              <span className="loadnumbers">Use {name(weight)}</span>
            ) : (
              <span className="loadmiss">
                You don't have {count === 1 ? `a ${weight}` : `${weight}s`}. Closest:{' '}
                {orList(fitDumbbell(eq, weight).options)}.
              </span>
            )}
          </div>
          <div className="dumbbellrack" aria-hidden="true">
            {eq.dumbbells.map((d) => (
              <span key={d} className={d === weight ? 'on' : undefined}>
                {d}
              </span>
            ))}
          </div>
          {owned && !held && weight === heaviest && (
            <div className="note">
              That's your heaviest, so there's no weight jump to make. Reps keep climbing past{' '}
              {threshold} instead, until you{' '}
              <button className="weightslink inline" onClick={onEditWeights}>
                add a heavier one
              </button>
              .
            </div>
          )}
          {owned && jump !== null && (
            <div className="note">
              {jump === weight + increment
                ? `Next jump is ${name(jump)}, and you have ${count === 1 ? 'it' : 'them'}.`
                : `Next jump is ${name(jump)}, the closest you have to ${weight + increment}.`}
            </div>
          )}
        </>
      )}
    </div>
  )
}

/** What the outlines mean. Shown once, under the cards, when any card uses them. */
export function PlateLegend() {
  return (
    <div className="platelegend" aria-hidden="true">
      <span>
        <i className="on" />
        Already on
      </span>
      <span>
        <i className="added" />
        Put on
      </span>
      <span>
        <i className="off" />
        Take off
      </span>
    </div>
  )
}
