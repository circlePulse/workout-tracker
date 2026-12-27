import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { DAY_SEQUENCE, dayTitle } from '../../engine/program'
import type { ProgramState } from '../../engine/types'
import PendingChangeDialog from '../PendingChangeDialog'
import { Icon } from '../workout/pictures'
import { AppPage } from './AppPage'
import { Gear } from './Gear'
import { Lifts } from './Lifts'
import { Program } from './Program'
import '../workout/workout.css'
import '../pages.css'

export interface PageProps {
  state: ProgramState
  /** Saves a program, and offers to take it back. */
  save: (next: ProgramState) => void
  /** The same, from a change made to a copy. */
  patch: (fn: (s: ProgramState) => void) => void
  wide: boolean
  onPending: (id: string) => void
}

/** What only the App page needs. */
export interface AppProps {
  classic: boolean
  onClassic: (on: boolean) => void
  win98: boolean
  onWin98: (on: boolean) => void
  testing: boolean
  onEnableTestData: () => void
  onRevertTestData: () => void
  /** Whether this device holds changes the server hasn't got. */
  hasUnsent: () => boolean
  onLogout: () => void
  onReset: () => Promise<boolean>
}

type Page = 'gear' | 'program' | 'lifts' | 'app'
const PAGES: { id: Page; name: string }[] = [
  { id: 'gear', name: 'My weights' },
  { id: 'program', name: 'Program' },
  { id: 'lifts', name: 'Lift numbers' },
  { id: 'app', name: 'App' },
]

/** What each page would tell you, so that checking doesn't take opening it. */
function summary(page: Page, state: ProgramState): string {
  const { equipment: eq } = state
  if (page === 'program') {
    const paused = state.mainPaused ? ', paused' : ''
    return `${dayTitle(state.block, DAY_SEQUENCE[state.dayIx])} next, Month ${state.month} Week ${state.week}${paused}`
  }
  if (page === 'lifts') return 'Weights, reps and times'
  if (page === 'app') return 'Colour, backup, sign out'
  if (!eq) return 'Bars, plates and dumbbells'
  const pairs = Object.values(eq.pairs).reduce((a, b) => a + b, 0)
  const bars = !eq.bar2 ? `${eq.bar} lb bar` : eq.bar2 === eq.bar ? `Two ${eq.bar} lb bars` : `${eq.bar} and ${eq.bar2} lb bars`
  return `${bars}, ${pairs} ${pairs === 1 ? 'pair' : 'pairs'} of plates`
}

const UNDO_MS = 6000

/**
 * Settings, as four short pages. Everything saves as it is changed and can be
 * undone: Update buttons on some cards and not others left it unclear what had
 * been saved, and one page of everything took nine phone screens to scroll.
 */
export default function SettingsView({
  state,
  onChange,
  onBackToWorkout,
  wide,
  sync,
  ...app
}: AppProps & {
  state: ProgramState
  onChange: (s: ProgramState) => void
  /** Present only when the workout sent you here for My weights. */
  onBackToWorkout?: () => void
  wide: boolean
  /** How syncing is going, for a phone, where the bars only say when it isn't. */
  sync: React.ReactNode
}) {
  const [page, setPage] = useState<Page | null>(onBackToWorkout ? 'gear' : null)
  const [pendingId, setPendingId] = useState<string | null>(null)
  const [undo, setUndo] = useState<{ before: ProgramState; after: ProgramState } | null>(null)
  const timer = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(timer.current), [])

  // The latest program, because a box being typed in saves as it goes away,
  // which can be after another change has already gone through.
  const latest = useRef(state)
  latest.current = state

  const save = useCallback(
    (after: ProgramState) => {
      const before = latest.current
      latest.current = after
      onChange(after)
      setUndo({ before, after })
      window.clearTimeout(timer.current)
      timer.current = window.setTimeout(() => setUndo(null), UNDO_MS)
    },
    [onChange],
  )
  const patch = useCallback(
    (fn: (s: ProgramState) => void) => {
      const next = structuredClone(latest.current)
      fn(next)
      save(next)
    },
    [save],
  )

  useLayoutEffect(() => {
    if (!wide) window.scrollTo(0, 0)
  }, [page, wide])

  const shown = page ?? (wide ? 'gear' : null)
  const props: PageProps = { state, save, patch, wide, onPending: setPendingId }
  const body =
    shown === 'gear' ? <Gear {...props} /> : shown === 'program' ? <Program {...props} /> : shown === 'lifts' ? <Lifts {...props} /> : <AppPage {...props} {...app} />
  const pending = state.pending?.find((c) => c.id === pendingId)
  const list = PAGES.map((p) => (
    <button key={p.id} className={`wk-row${wide && p.id === shown ? ' on' : ''}`} aria-current={(wide && p.id === shown) || undefined} onClick={() => setPage(p.id)}>
      <span>
        <b>{p.name}</b>
        <small>{summary(p.id, state)}</small>
      </span>
      {!wide && <Icon name="next" />}
    </button>
  ))

  return (
    <div className={`wk wk-page${wide ? ' wide' : ''}`}>
      {onBackToWorkout && (
        <button className="wk-main wk-toworkout" onClick={onBackToWorkout}>
          Back to workout
        </button>
      )}
      {wide ? (
        <>
          <h2>Settings</h2>
          <div className="wk-split narrow">
            <div>
              <div className="wk-card">{list}</div>
            </div>
            <div key={shown} className="wk-pagecols">
              {body}
            </div>
          </div>
        </>
      ) : shown ? (
        <>
          <div className="wk-back">
            <button className="wk-round" aria-label="Back to Settings" onClick={() => setPage(null)}>
              <Icon name="back" />
            </button>
            <h2>{PAGES.find((p) => p.id === shown)!.name}</h2>
          </div>
          {body}
        </>
      ) : (
        <>
          <div className="wk-titlerow">
            <h2>Settings</h2>
            {sync}
          </div>
          <div className="wk-card">{list}</div>
        </>
      )}

      {pending && (
        <div className={`wk wk-over${wide ? ' wide' : ''}`}>
          <PendingChangeDialog state={state} change={pending} onChange={save} onClose={() => setPendingId(null)} />
        </div>
      )}

      {/* Gone once anything else has changed the program, or undoing one thing would undo both. */}
      {undo?.after === state && (
        <div className="wk-toast" role="status">
          Saved
          <button
            onClick={() => {
              onChange(undo.before)
              setUndo(null)
            }}
          >
            Undo
          </button>
        </div>
      )}
    </div>
  )
}
