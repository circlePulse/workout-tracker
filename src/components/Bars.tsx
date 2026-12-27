import { useEffect, useState } from 'react'
import type { SyncStatus } from '../state/sync'
import { Icon } from '../views/workout/pictures'
import './bars.css'

export type Tab = 'today' | 'progress' | 'settings'

const TABS: { id: Tab; name: string }[] = [
  { id: 'today', name: 'Today' },
  { id: 'progress', name: 'Progress' },
  { id: 'settings', name: 'Settings' },
]

function Tabs({ tab, go }: { tab: Tab; go: (t: Tab) => void }) {
  return (
    <nav className="nb-tabs" aria-label="Main">
      {TABS.map(({ id, name }) => (
        <button key={id} aria-current={id === tab ? 'page' : undefined} onClick={() => go(id)}>
          <Icon name={id} />
          <span data-text={name}>{name}</span>
        </button>
      ))}
    </nav>
  )
}

/** The computer's bar. During a workout, the day's title and buttons go in its slot. */
export function TopBar({
  mark,
  tab,
  go,
  slot,
  children,
}: {
  mark: string
  tab: Tab
  go: (t: Tab) => void
  slot: (el: HTMLElement | null) => void
  children: React.ReactNode
}) {
  return (
    <header className="wk nb-top">
      <img src={mark} alt="Workout Tracker" />
      <Tabs tab={tab} go={go} />
      <div className="nb-slot" ref={slot} />
      {children}
    </header>
  )
}

/** The phone's tabs. A workout has its own buttons here instead, see TwoBars. */
export function BottomTabs({ tab, go }: { tab: Tab; go: (t: Tab) => void }) {
  return (
    <footer className="wk nb-foot">
      <Tabs tab={tab} go={go} />
    </footer>
  )
}

/** What the bars say about syncing. */
export interface SyncShown {
  status: SyncStatus
  /** This device's storage is full, so unsent changes last only while the app is open. */
  notKept: boolean
  onSync: () => void
}

/**
 * Trouble stays up until a sync gets through. Without signal the app tries
 * again every few seconds, and a warning that left for each try would resize
 * the workout under your thumb.
 */
export function useSteadyStatus(status: SyncStatus): SyncStatus {
  const [shown, setShown] = useState(status)
  const trying = status === 'saving' || status === 'loading'
  const next = trying && (shown === 'offline' || shown === 'error') ? shown : status
  if (next !== shown) setShown(next)
  return next
}

const unsafe = ({ status, notKept }: SyncShown) => notKept && status !== 'synced'
const wrong = (s: SyncShown) => unsafe(s) || s.status === 'offline' || s.status === 'error'

const WORD: Record<SyncStatus, string> = {
  loading: 'Loading',
  synced: 'Synced',
  saving: 'Saving',
  offline: 'Offline',
  conflict: 'Changed elsewhere',
  error: 'Not synced',
}

/** How syncing is going. Pressing it syncs now. */
export function SyncButton(s: SyncShown) {
  const busy = s.status === 'saving' || s.status === 'loading'
  const word = unsafe(s) ? 'Not saved' : WORD[s.status]
  return (
    <button
      className={`nb-sync${wrong(s) || s.status === 'conflict' ? ' wrong' : ''}`}
      disabled={busy}
      title={busy ? undefined : 'Sync now'}
      aria-label={busy ? word : `${word}. Sync now`}
      onClick={s.onSync}
    >
      <Icon name={busy ? 'saving' : wrong(s) || s.status === 'conflict' ? 'unsynced' : 'synced'} />
      <span>{word}</span>
    </button>
  )
}

/** A line of its own, only while something is wrong with syncing. */
export function SyncTrouble({ wide, ...s }: SyncShown & { wide: boolean }) {
  const [trying, setTrying] = useState(false)
  useEffect(() => {
    if (!trying) return
    const timer = window.setTimeout(() => setTrying(false), 1500)
    return () => window.clearTimeout(timer)
  }, [trying])
  // The computer's bar already says it's offline. A full device is worth more words than fit there.
  if (wide ? !unsafe(s) : !wrong(s)) return null
  return (
    <div className="wk nb-trouble" role="status">
      <span>
        {unsafe(s)
          ? 'Not saved. This device’s storage is full, so keep the app open'
          : s.status === 'offline'
            ? 'Offline. Saved on this device'
            : 'Couldn’t sync. Saved on this device'}
      </span>
      <button
        className="nb-do"
        disabled={trying}
        onClick={() => {
          setTrying(true)
          s.onSync()
        }}
      >
        {trying ? 'Trying…' : 'Try again'}
      </button>
    </div>
  )
}
