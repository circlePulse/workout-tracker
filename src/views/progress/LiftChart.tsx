import { plot, type Series } from '../../engine/trends'
import type { LiftDay } from '../../engine/lifts'

/** Two colours are enough: only the barbell has two lines, and dumbbell weights are one lift. */
const colorOf = (s: Series) => (s.id === 'working' ? 'var(--text)' : 'var(--red)')

/**
 * A lift over time. Moving over it, or tapping, reads out the nearest session:
 * the dots are too small to aim at with a thumb, so the whole height counts.
 */
export default function LiftChart({
  series,
  days,
  at,
  onPick,
  wide,
  label,
}: {
  series: Series[]
  days: LiftDay[]
  at: LiftDay
  onPick: (d: LiftDay) => void
  wide: boolean
  label: string
}) {
  const [width, height] = wide ? [720, 270] : [360, 220]
  const p = plot(series, {
    width,
    height,
    padLeft: 38,
    padRight: 14,
    padTop: 24,
    // Fractions of a rep or a pound are lines nobody loaded, so they go unlabelled and undrawn.
    formatValue: (v) => (Number.isInteger(v) ? String(v) : ''),
  })
  const [from, to] = [days[0].ts, days[days.length - 1].ts]
  const x = (t: number) => 38 + ((t - from) / (to - from || 1)) * (width - 38 - 14)
  const pickAt = (e: React.PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect()
    const px = ((e.clientX - box.left) / box.width) * width
    onPick(days.reduce((a, b) => (Math.abs(x(b.ts) - px) < Math.abs(x(a.ts) - px) ? b : a)))
  }

  return (
    <svg className="wk-chart" viewBox={`0 0 ${width} ${height}`} role="img" aria-label={label} onPointerMove={pickAt} onPointerDown={pickAt}>
      {p.yTicks
        .filter((t) => t.label)
        .map((t) => (
          <g key={t.label}>
            <line x1={38} x2={width - 8} y1={t.pos} y2={t.pos} stroke="var(--rule)" />
            <text x={30} y={t.pos + 4} textAnchor="end">
              {t.label}
            </text>
          </g>
        ))}
      {p.xTicks.map((t, i) => (
        <text key={i} x={t.pos} y={height - 6} textAnchor={i ? 'end' : 'start'}>
          {t.label}
        </text>
      ))}
      <line x1={x(at.ts)} x2={x(at.ts)} y1={14} y2={height - 26} stroke="var(--edge)" />
      {p.series.map((s, i) => {
        const color = colorOf(series[i])
        const run = series[i].id !== 'top' && series[i].id !== 'working'
        // Two lines are named at their ends; a dumbbell's weight, where it starts.
        const dot = run ? s.dots[0] : s.dots[s.dots.length - 1]
        return (
          <g key={s.id}>
            <path d={s.path} fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" />
            {s.dots.map((d) => (
              <circle key={d.t} cx={d.x} cy={d.y} r={d.t === at.ts ? 6 : 4} fill={color} stroke="var(--ground)" strokeWidth={2} />
            ))}
            {s.label && (p.series.length > 1 || run) && s.id !== 'all' && (
              <text className="name" x={dot.x} y={dot.y - 11} textAnchor={run ? 'start' : 'end'}>
                {s.label}
              </text>
            )}
          </g>
        )
      })}
    </svg>
  )
}

/** The shape of it, for a list. The number beside it is the part to read. */
export function Spark({ series }: { series: Series[] }) {
  // One line only: a second, crossing it at this size, is noise.
  const lines = series.some((s) => s.id === 'top') ? series.slice(0, 1) : series
  const p = plot(lines, { width: 76, height: 30, padLeft: 4, padRight: 5, padTop: 4, padBottom: 4 })
  const last = p.series.at(-1)?.dots.at(-1)
  return (
    <svg className="wk-spark" viewBox="0 0 76 30" aria-hidden="true">
      {p.series.map((s) => (
        <path key={s.id} d={s.path} fill="none" stroke="currentColor" strokeOpacity={0.75} strokeWidth={2} strokeLinejoin="round" />
      ))}
      {last && <circle cx={last.x} cy={last.y} r={3.5} fill="var(--red)" />}
    </svg>
  )
}
