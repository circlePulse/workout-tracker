// Trends are pure functions over logged history: (state) => Series. Keeping them
// here rather than in components means a metric is a small testable function
// instead of chart plumbing — and, like the rest of the engine, none of it knows
// what a browser is.
//
// Chart geometry lives here too, for the same reason: turning points into
// coordinates is arithmetic, and arithmetic that decides what a graph claims is
// worth testing.

import type { ProgramState } from './types'

export interface SeriesPoint {
  t: number // timestamp — display only, as everywhere else
  v: number
}

export interface Series {
  id: string
  label: string
  unit: string
  points: SeriesPoint[]
}

// ---------- Cumulative tonnage ----------

/** Every completed weighted set, weight × reps, accumulated. Holds and bodyweight work contribute nothing. */
export function tonnageSeries(state: ProgramState): Series {
  let total = 0
  const points: SeriesPoint[] = []
  for (const session of state.history) {
    for (const entry of session.exercises) {
      for (const set of entry.sets) {
        if (!set.done || !set.weight || !set.reps) continue
        total += set.weight * set.reps
      }
    }
    points.push({ t: session.ts, v: total })
  }
  return { id: 'tonnage', label: 'Cumulative tonnage', unit: 'lb', points }
}

const TONNAGE_REFERENCES: { lbs: number; name: string }[] = [
  { lbs: 1_400, name: 'grand piano' },
  { lbs: 3_500, name: 'car' },
  { lbs: 13_000, name: 'African elephant' },
  { lbs: 25_000, name: 'school bus' },
  { lbs: 66_000, name: 'humpback whale' },
  { lbs: 90_000, name: 'Boeing 737' },
  { lbs: 450_000, name: 'Statue of Liberty' },
  { lbs: 4_400_000, name: 'Space Shuttle at launch' },
]

/** Total tonnage as a count of the largest absurd object it clears. */
export function tonnageComparison(totalLbs: number): string | null {
  const reference = [...TONNAGE_REFERENCES].reverse().find((r) => totalLbs >= r.lbs)
  if (!reference) return null
  const count = totalLbs / reference.lbs
  const rounded = count >= 10 ? Math.round(count) : Math.round(count * 10) / 10
  return `≈ ${rounded} × ${reference.name}`
}

// ---------- Time under tension ----------

/**
 * Accumulated seconds of deadhangs, planks and carries. Uses the prescribed
 * seconds of completed sets — a set dropped early is not counted at all rather
 * than counted short, since the app never learns when you actually let go.
 */
export function timeUnderTensionSeries(state: ProgramState): Series {
  let total = 0
  const points: SeriesPoint[] = []
  for (const session of state.history) {
    for (const entry of session.exercises) {
      if (entry.kind !== 'hold') continue
      for (const set of entry.sets) {
        if (!set.done || !set.seconds) continue
        total += set.seconds
      }
    }
    points.push({ t: session.ts, v: total })
  }
  return { id: 'tut', label: 'Time under tension', unit: 's', points }
}

export function formatDuration(seconds: number): string {
  if (seconds < 60) return `${Math.round(seconds)}s`
  const minutes = seconds / 60
  if (minutes < 60) return `${minutes.toFixed(minutes < 10 ? 1 : 0)} min`
  return `${(minutes / 60).toFixed(1)} hr`
}

// ---------- chart geometry ----------

export interface Tick {
  pos: number
  label: string
}

export interface PlottedSeries {
  id: string
  label: string
  path: string
  dots: { x: number; y: number; v: number; t: number }[]
}

export interface ChartPlot {
  width: number
  height: number
  series: PlottedSeries[]
  xTicks: Tick[]
  yTicks: Tick[]
  empty: boolean
}

/**
 * Round tick values a human would pick: 1, 2, 2.5, 5 and their powers of ten.
 * 2.5 earns its place because without it a 0–100 lb axis jumps to 50 lb
 * gridlines, which is coarser than anyone reads a weight chart at.
 */
export function niceTicks(min: number, max: number, count = 4): number[] {
  if (!Number.isFinite(min) || !Number.isFinite(max)) return []
  if (min === max) return [min]
  const rawStep = (max - min) / count
  const magnitude = Math.pow(10, Math.floor(Math.log10(rawStep)))
  const normalized = rawStep / magnitude
  const step =
    (normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 2.5 ? 2.5 : normalized <= 5 ? 5 : 10) *
    magnitude
  const ticks: number[] = []
  for (let v = Math.ceil(min / step) * step; v <= max + step * 1e-6; v += step) {
    ticks.push(Number(v.toPrecision(12)))
  }
  return ticks
}

export interface PlotOptions {
  width?: number
  height?: number
  padLeft?: number
  padRight?: number
  padTop?: number
  padBottom?: number
  includeZero?: boolean
  formatValue?: (v: number) => string
  formatTime?: (t: number) => string
}

/**
 * Points to coordinates. Returns plain data plus SVG path strings — the same
 * path syntax react-native-svg accepts, so this survives a move to native.
 */
export function plot(series: Series[], options: PlotOptions = {}): ChartPlot {
  const {
    width = 600,
    height = 220,
    padLeft = 46,
    padRight = 12,
    padTop = 12,
    padBottom = 26,
    includeZero = false,
    formatValue = (v) => String(Math.round(v)),
    formatTime = (t) => new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
  } = options

  const all = series.flatMap((s) => s.points)
  if (all.length === 0) {
    return { width, height, series: [], xTicks: [], yTicks: [], empty: true }
  }

  const times = all.map((p) => p.t)
  const values = all.map((p) => p.v)
  let minV = Math.min(...values)
  let maxV = Math.max(...values)
  if (includeZero) minV = Math.min(minV, 0)
  if (minV === maxV) {
    // A flat series still deserves a readable band rather than a divide by zero.
    minV -= 1
    maxV += 1
  }
  const minT = Math.min(...times)
  const maxT = Math.max(...times)

  const plotWidth = width - padLeft - padRight
  const plotHeight = height - padTop - padBottom
  const x = (t: number) => (maxT === minT ? padLeft + plotWidth / 2 : padLeft + ((t - minT) / (maxT - minT)) * plotWidth)
  const y = (v: number) => padTop + plotHeight - ((v - minV) / (maxV - minV)) * plotHeight

  const plotted: PlottedSeries[] = series.map((s) => {
    const sorted = [...s.points].sort((a, b) => a.t - b.t)
    const dots = sorted.map((p) => ({ x: x(p.t), y: y(p.v), v: p.v, t: p.t }))
    const path = dots.map((d, i) => `${i === 0 ? 'M' : 'L'}${d.x.toFixed(2)} ${d.y.toFixed(2)}`).join(' ')
    return { id: s.id, label: s.label, path, dots }
  })

  const yTicks = niceTicks(minV, maxV).map((v) => ({ pos: y(v), label: formatValue(v) }))
  const xTicks =
    maxT === minT
      ? [{ pos: x(minT), label: formatTime(minT) }]
      : [minT, maxT].map((t) => ({ pos: x(t), label: formatTime(t) }))

  return { width, height, series: plotted, xTicks, yTicks, empty: false }
}
