import { useMemo, useState } from 'react'
import LineChart from '../components/LineChart'
import { s1LiftsOf } from '../engine/engine'
import {
  durationAxisFormatter,
  formatDuration,
  plot,
  prSeries,
  s1GapSeries,
  timeUnderTensionSeries,
  tonnageComparison,
  tonnageSeries,
} from '../engine/trends'
import type { BlockId, ProgramState } from '../engine/types'

function last<T>(items: T[]): T | undefined {
  return items.length ? items[items.length - 1] : undefined
}

export default function TrendsView({ state }: { state: ProgramState }) {
  // Each block-scoped chart carries its own selection, so one can be left on a
  // finished block for comparison while the other tracks the block in progress.
  const [gapBlock, setGapBlock] = useState<BlockId>(state.block)
  const [prBlock, setPrBlock] = useState<BlockId>(state.block)

  const charts = useMemo(() => {
    const focusLifts = new Set(s1LiftsOf(prBlock))
    const gaps = s1GapSeries(state, gapBlock)
    // A lift's own records only ever climb, so a line is honest here — as long
    // as each lift keeps its own.
    const prs = prSeries(state).filter((s) => focusLifts.has(s.label))
    const tonnage = tonnageSeries(state)
    const tut = timeUnderTensionSeries(state)
    const allPrs = prs.flatMap((s) => s.points).sort((a, b) => a.t - b.t)
    return {
      gaps: plot(gaps, { formatValue: (v) => `${Math.round(v)}` }),
      prs: plot(prs, { formatValue: (v) => `${Math.round(v)}` }),
      prCount: allPrs.length,
      latestPr: last(allPrs),
      tonnage: plot([tonnage], {
        includeZero: true,
        formatValue: (v) => (v >= 1000 ? `${Math.round(v / 1000)}k` : String(Math.round(v))),
      }),
      tonnageTotal: last(tonnage.points)?.v ?? 0,
      tut: plot([tut], {
        includeZero: true,
        formatValue: durationAxisFormatter(last(tut.points)?.v ?? 0),
      }),
      tutTotal: last(tut.points)?.v ?? 0,
    }
  }, [state, gapBlock, prBlock])

  const comparison = tonnageComparison(charts.tonnageTotal)

  const blockToggle = (selected: BlockId, onSelect: (b: BlockId) => void) => (
    <div className="blocktoggle">
      {(['A', 'B'] as BlockId[]).map((b) => (
        <button key={b} className={selected === b ? 'on' : ''} onClick={() => onSelect(b)}>
          Block {b}
        </button>
      ))}
    </div>
  )

  return (
    <>
      <div className="header">
        <h2>Trends</h2>
        <div className="pos">
          {state.history.length} session{state.history.length === 1 ? '' : 's'} logged
        </div>
      </div>

      <div className="cardgrid">
        <div className="card">
          <div className="titlerow">
            <h3>S1 → S2 gap</h3>
            {blockToggle(gapBlock, setGapBlock)}
          </div>
          <div className="note">
            How far the top set has climbed above its working weight. The gap widens by design as the
            wave runs; an unusually wide one is the shape that precedes a stall (§3.1).
          </div>
          <LineChart
            plot={charts.gaps}
            showLegend
            emptyMessage={`No Block ${gapBlock} sessions logged yet.`}
          />
        </div>

        <div className="card">
          <div className="titlerow">
            <h3>Personal records</h3>
            {blockToggle(prBlock, setPrBlock)}
          </div>
          <div className="note">
            Best weight over time for each of Block {prBlock}'s focus lifts. A lift's own line only
            climbs — the interesting part is how steeply, and when it flattens.
          </div>
          <LineChart
            plot={charts.prs}
            mode="both"
            showLegend
            emptyMessage={`No records yet for Block ${prBlock}'s lifts — the first session of each sets a baseline.`}
          />
          {charts.latestPr && (
            <div className="note">
              Most recent: {charts.latestPr.label} at {charts.latestPr.v} lb.
            </div>
          )}
        </div>

        <div className="card">
          <h3>Cumulative tonnage</h3>
          <div className="statline">
            {Math.round(charts.tonnageTotal).toLocaleString()} <small>lb moved</small>
          </div>
          {comparison && <div className="flag">{comparison}</div>}
          <LineChart plot={charts.tonnage} emptyMessage="No weighted sets logged yet." />
          <div className="note">Every completed set, weight × reps. Holds and pull-ups don't count toward it.</div>
        </div>

        <div className="card">
          <h3>Time under tension</h3>
          <div className="statline">
            {formatDuration(charts.tutTotal)} <small>hanging, planking, carrying</small>
          </div>
          <LineChart plot={charts.tut} emptyMessage="No holds logged yet." />
          <div className="note">
            Completed hold sets only. A set dropped early counts as nothing rather than as a guess,
            since the app never learns when you actually let go.
          </div>
        </div>
      </div>
    </>
  )
}
