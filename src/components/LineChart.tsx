import type { ChartPlot } from '../engine/trends'

// Deliberately dumb: all arithmetic happens in the engine, so this only turns
// coordinates into SVG. A React Native version would swap these tags for
// react-native-svg and keep the same path strings.

// Through variables so a theme can restate them. The second series was a
// near-white picked for the dark ground; on a light one it disappears.
const SERIES_COLORS = ['var(--red)', 'var(--series-2)', 'var(--series-3)']

export default function LineChart({
  plot,
  mode = 'line',
  showLegend = false,
  emptyMessage = 'No data yet — log a few sessions.',
}: {
  plot: ChartPlot
  /**
   * 'dots' is for discrete events where connecting them would imply a trend
   * that isn't there. 'both' suits a line whose individual points matter — and
   * makes a series with a single point visible, which a path alone would not.
   */
  mode?: 'line' | 'dots' | 'both'
  showLegend?: boolean
  emptyMessage?: string
}) {
  const showDots = mode === 'dots' || mode === 'both'
  if (plot.empty) return <div className="chartempty">{emptyMessage}</div>

  return (
    <>
      <svg
        className="chart"
        viewBox={`0 0 ${plot.width} ${plot.height}`}
        preserveAspectRatio="none"
        role="img"
      >
        {plot.yTicks.map((tick, i) => (
          <g key={`y${i}`}>
            <line
              x1={40}
              x2={plot.width - 12}
              y1={tick.pos}
              y2={tick.pos}
              className="chartgrid"
              vectorEffect="non-scaling-stroke"
            />
            <text x={34} y={tick.pos + 4} className="charttick" textAnchor="end">
              {tick.label}
            </text>
          </g>
        ))}

        {plot.xTicks.map((tick, i) => (
          <text
            key={`x${i}`}
            x={tick.pos}
            y={plot.height - 8}
            className="charttick"
            textAnchor={i === 0 ? 'start' : 'end'}
          >
            {tick.label}
          </text>
        ))}

        {plot.series.map((series, i) => (
          <g key={series.id}>
            {mode !== 'dots' && (
              <path
                d={series.path}
                fill="none"
                stroke={SERIES_COLORS[i % SERIES_COLORS.length]}
                strokeWidth={1.75}
                vectorEffect="non-scaling-stroke"
              />
            )}
            {showDots &&
              series.dots.map((dot, j) => (
                <circle
                  key={j}
                  cx={dot.x}
                  cy={dot.y}
                  r={3}
                  fill={SERIES_COLORS[i % SERIES_COLORS.length]}
                >
                  <title>
                    {dot.label ? `${dot.label}: ` : ''}
                    {dot.v} — {new Date(dot.t).toLocaleDateString()}
                  </title>
                </circle>
              ))}
          </g>
        ))}
      </svg>

      {showLegend && plot.series.length > 1 && (
        <div className="chartlegend">
          {plot.series.map((series, i) => (
            <span key={series.id}>
              <i style={{ background: SERIES_COLORS[i % SERIES_COLORS.length] }} />
              {series.label}
            </span>
          ))}
        </div>
      )}
    </>
  )
}
