import { useEffect, useState } from 'react'
import type { SyncStatus } from '../state/sync'

const LABEL: Record<SyncStatus, string> = {
  loading: 'Loading',
  synced: 'Synced',
  saving: 'Saving',
  offline: 'Offline — saved on this device',
  conflict: 'Changed elsewhere',
  error: 'Sync error',
}

function relativeTime(ts: number): string {
  const seconds = Math.max(0, Math.round((Date.now() - ts) / 1000))
  if (seconds < 10) return 'just now'
  if (seconds < 60) return `${seconds}s ago`
  const minutes = Math.round(seconds / 60)
  if (minutes < 60) return `${minutes}m ago`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours}h ago`
  return `${Math.round(hours / 24)}d ago`
}

export default function SyncBar({
  status,
  lastSyncedAt,
  notKept,
  onSync,
}: {
  status: SyncStatus
  lastSyncedAt: number | null
  /** This device's storage is full, so unsent changes last only while the app is open. */
  notKept: boolean
  onSync: () => void
}) {
  // The relative time goes stale on its own, so re-render it periodically.
  const [, tick] = useState(0)
  useEffect(() => {
    const interval = setInterval(() => tick((n) => n + 1), 30_000)
    return () => clearInterval(interval)
  }, [])

  const busy = status === 'loading' || status === 'saving'

  return (
    <div className={`syncbar ${status}`}>
      <span>
        {notKept && status !== 'synced' ? 'Not saved. This device’s storage is full, so keep the app open' : LABEL[status]}
        {status === 'synced' && lastSyncedAt ? ` · ${relativeTime(lastSyncedAt)}` : ''}
      </span>
      <button onClick={onSync} disabled={busy}>
        {busy ? 'Syncing…' : 'Sync now'}
      </button>
    </div>
  )
}
