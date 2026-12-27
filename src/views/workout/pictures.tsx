import { PLATE_LOOK } from '../../components/plateLook'
import type { Turn } from '../../engine/types'

/**
 * The bar and dumbbells as they should look when you've loaded them, with each
 * weight printed on it. The numbers are on the drawing so that nothing beside it
 * has to say them again.
 */

/** Wide enough for the number, unlike the thin plates in My weights. */
const FACE: Record<string, { ink: string; width: number; height: number }> = {
  '45': { ink: '#fff', width: 28, height: 96 },
  '35': { ink: '#000', width: 28, height: 90 },
  '25': { ink: '#000', width: 28, height: 82 },
  '10': { ink: '#000', width: 27, height: 62 },
  '5': { ink: '#000', width: 23, height: 48 },
  '2.5': { ink: '#000', width: 28, height: 40 },
}

const PRINT = { textAnchor: 'middle', fontWeight: 700, fontFamily: "'Barlow Condensed', 'Arial Narrow', sans-serif" } as const

function Side({ plates, start, dir, squat }: { plates: number[]; start: number; dir: 1 | -1; squat: number }) {
  // `start` is where the shaft meets the collar; everything is laid outward from it.
  const x = (from: number, width: number) => (dir > 0 ? start + from : start - from - width)
  const length = 10 + plates.reduce((n, p) => n + FACE[p].width + 2, 0) + 18
  let at = 10
  return (
    <g>
      <rect x={x(0, length)} y={44} width={length} height={12} rx={2} fill="#8d8d8d" />
      <rect x={x(0, 8)} y={34} width={8} height={32} rx={2} fill="#a8a8a8" />
      {plates.map((p, i) => {
        const { ink, width, height } = FACE[p]
        const h = Math.max(height * squat, 26)
        const left = x(at, width)
        at += width + 2
        return (
          <g key={i}>
            <rect x={left} y={50 - h / 2} width={width} height={h} rx={4} fill={PLATE_LOOK[p].color} stroke="#111" strokeWidth={1.5} />
            <text {...PRINT} x={left + width / 2} y={56} fontSize={p === 2.5 ? 14 : 18} fill={ink}>
              {p}
            </text>
          </g>
        )
      })}
    </g>
  )
}

/** The whole bar, or one end of it where there's only room to say what goes on. */
export function BarPicture({ plates, whole = false }: { plates: number[]; whole?: boolean }) {
  const side = 28 + plates.reduce((n, p) => n + FACE[p].width + 2, 0)
  const shaft = whole ? 58 : 34
  const width = whole ? Math.max(2 * (side + shaft), 400) : Math.max(shaft + side, 170)
  const mid = whole ? width / 2 : 0
  const squat = whole ? 1 : 0.6
  return (
    <svg
      viewBox={whole ? `0 0 ${width} 100` : `0 20 ${width} 60`}
      preserveAspectRatio={whole ? 'xMidYMid meet' : 'xMinYMid meet'}
      role="img"
      aria-label={plates.length ? `${plates.join(' + ')} on each side` : 'Just the bar'}
    >
      <rect x={whole ? mid - shaft : 0} y={47} width={whole ? 2 * shaft : shaft} height={6} fill="#777" />
      {whole && <Side plates={plates} start={mid - shaft} dir={-1} squat={squat} />}
      <Side plates={plates} start={mid + shaft} dir={1} squat={squat} />
    </svg>
  )
}

export function DumbbellPicture({ weight, count }: { weight: number; count: 1 | 2 }) {
  const height = Math.min(44 + weight, 98)
  return (
    <svg
      viewBox={`0 0 ${count === 1 ? 130 : 300} 100`}
      role="img"
      aria-label={count === 1 ? `One ${weight} lb dumbbell` : `Two ${weight} lb dumbbells`}
    >
      {[0, 170].slice(0, count).map((x) => (
        <g key={x}>
          <rect x={x + 34} y={44} width={62} height={12} fill="#8d8d8d" />
          {[x, x + 88].map((end) => (
            <g key={end}>
              <rect x={end} y={50 - height / 2} width={42} height={height} rx={8} fill="#6f747a" stroke="#000" />
              <text {...PRINT} x={end + 21} y={58} fontSize={24} fill="#fff">
                {weight}
              </text>
            </g>
          ))}
        </g>
      ))}
    </svg>
  )
}

export function TurnPicture({ turn }: { turn: Turn }) {
  return (
    <svg viewBox="0 0 100 100" aria-hidden="true">
      <g
        fill="none"
        stroke="currentColor"
        strokeWidth={9}
        strokeLinecap="round"
        strokeLinejoin="round"
        transform={turn === 'ccw' ? 'translate(100 0) scale(-1 1)' : undefined}
      >
        <path d="M76 28A34 34 0 1 0 84 52" />
        <path d="M80 8V30H58" />
      </g>
    </svg>
  )
}

const CLOUD = 'M7 18.5a4.5 4.5 0 0 1-.6-8.95A6 6 0 0 1 18 10.6a4 4 0 0 1-.5 7.9z'

const ICONS = {
  undo: ['M9 14 4 9l5-5', 'M4 9h10a6 6 0 0 1 0 12h-3'],
  menu: ['M4 6h16M4 12h16M4 18h16'],
  pencil: ['M4 20l1-4L16 5l3 3L8 19z'],
  close: ['M6 6l12 12M18 6L6 18'],
  plus: ['M12 5v14M5 12h14'],
  down: ['M5 9l7 7 7-7'],
  up: ['M5 15l7-7 7 7'],
  next: ['M9 5l7 7-7 7'],
  back: ['M15 5l-7 7 7 7'],
  tick: ['M4 12.5l5.5 5.5L20 6'],
  today: ['M7 12h10M7 5.5v13M17 5.5v13M3 9v6M21 9v6'],
  progress: ['M3 17.5 9 11.5l4 4 8-9M15.5 6.5H21V12'],
  settings: ['M3 7h9.5M17.5 7H21M3 17h3.5M11.5 17H21', 'M15 4.5a2.5 2.5 0 1 0 0 5a2.5 2.5 0 1 0 0-5z', 'M9 14.5a2.5 2.5 0 1 0 0 5a2.5 2.5 0 1 0 0-5z'],
  synced: [CLOUD, 'M9 14l2.2 2.2L15 12.2'],
  saving: [CLOUD, 'M8.8 14.2h.01M12 14.2h.01M15.2 14.2h.01'],
  unsynced: [CLOUD, 'M12 11.5v2.4M12 16.2h.01'],
}

export function Icon({ name }: { name: keyof typeof ICONS }) {
  return (
    <svg className="wk-icon" viewBox="0 0 24 24" aria-hidden="true">
      {ICONS[name].map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  )
}
