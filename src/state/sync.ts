import { useCallback, useEffect, useRef, useState } from 'react'
import { normalizeState } from '../engine/engine'
import type { ProgramState } from '../engine/types'
import * as api from './api'
import {
  clearCache,
  clearTestState,
  loadTestState,
  readCache,
  requestPersistentStorage,
  saveTestState,
  writeCache,
} from './storage'
import { generateTestState } from '../engine/testData'

export type SyncStatus =
  | 'loading' // first fetch in flight
  | 'synced' // local matches server
  | 'saving' // push in flight or queued
  | 'offline' // unreachable; changes are held locally
  | 'conflict' // server moved on under us
  | 'error'

const PUSH_DEBOUNCE_MS = 1200
const RETRY_INTERVAL_MS = 30_000

export interface Conflict {
  serverState: ProgramState
  serverVersion: number
}

export function useSyncedState() {
  const [authed, setAuthed] = useState(() => api.getToken() !== null)
  const [state, setLocalState] = useState<ProgramState | null>(null)
  const [status, setStatus] = useState<SyncStatus>('loading')
  const [conflict, setConflict] = useState<Conflict | null>(null)
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null)
  // While this holds a program, the app shows it instead of the real one and
  // nothing syncs. The real state stays in `state` untouched, so reverting is
  // just dropping this.
  const [testState, setTestState] = useState<ProgramState | null>(() => loadTestState())

  // Kept in refs because the push path reads them outside React's render cycle.
  const versionRef = useRef(0)
  const dirtyRef = useRef<ProgramState | null>(null)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const inFlightRef = useRef(false)

  const push = useCallback(async () => {
    const pending = dirtyRef.current
    if (!pending || inFlightRef.current) return
    inFlightRef.current = true
    setStatus('saving')
    try {
      const result = await api.pushState(pending, versionRef.current)
      if (result.ok) {
        versionRef.current = result.version
        writeCache(pending, result.version)
        // Only clear the dirty marker if nothing newer arrived mid-flight.
        if (dirtyRef.current === pending) dirtyRef.current = null
        setLastSyncedAt(Date.now())
        setStatus(dirtyRef.current ? 'saving' : 'synced')
      } else {
        setConflict({
          serverState: normalizeState(result.conflict.state as ProgramState),
          serverVersion: result.conflict.version,
        })
        setStatus('conflict')
      }
    } catch (error) {
      if (error instanceof api.AuthError) {
        setAuthed(false)
        setStatus('error')
      } else if (error instanceof api.OfflineError) {
        setStatus('offline') // stays dirty; retried on reconnect
      } else {
        setStatus('error')
      }
    } finally {
      inFlightRef.current = false
      if (dirtyRef.current && status !== 'conflict') scheduleFlush()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status])

  const scheduleFlush = useCallback(() => {
    if (timerRef.current) clearTimeout(timerRef.current)
    timerRef.current = setTimeout(() => void push(), PUSH_DEBOUNCE_MS)
  }, [push])

  // Initial load: show the cache immediately, then reconcile with the server.
  useEffect(() => {
    if (!authed) {
      setStatus('synced')
      return
    }
    let cancelled = false
    void requestPersistentStorage()
    ;(async () => {
      setStatus('loading')
      const cached = readCache()
      if (cached) {
        setLocalState(cached.state)
        versionRef.current = cached.version
      }
      try {
        const remote = await api.fetchState()
        if (cancelled) return
        if (remote.state) {
          const incoming = normalizeState(remote.state)
          versionRef.current = remote.version
          setLocalState(incoming)
          writeCache(incoming, remote.version)
          setLastSyncedAt(Date.now())
          setStatus('synced')
        } else if (cached) {
          // Server is empty but this device has data — the migration path from
          // the localStorage-only build. Send it up rather than discarding it.
          versionRef.current = 0
          dirtyRef.current = cached.state
          void push()
        } else {
          versionRef.current = remote.version
          setStatus('synced')
        }
      } catch (error) {
        if (cancelled) return
        if (error instanceof api.AuthError) setAuthed(false)
        else if (error instanceof api.OfflineError) setStatus(cached ? 'offline' : 'error')
        else setStatus('error')
      }
    })()
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authed])

  // Drain held changes when connectivity returns, and poll as a backstop for
  // the cases where the browser never fires an 'online' event.
  useEffect(() => {
    const retry = () => {
      if (dirtyRef.current && !inFlightRef.current) void push()
    }
    window.addEventListener('online', retry)
    const interval = setInterval(retry, RETRY_INTERVAL_MS)
    return () => {
      window.removeEventListener('online', retry)
      clearInterval(interval)
    }
  }, [push])

  const setState = useCallback(
    (next: ProgramState | null) => {
      if (testState) {
        // Edits while testing stay in the sandbox — never cached as real data,
        // never pushed.
        if (next) {
          setTestState(next)
          saveTestState(next)
        }
        return
      }
      setLocalState(next)
      if (!next) return
      writeCache(next, versionRef.current)
      dirtyRef.current = next
      scheduleFlush()
    },
    [scheduleFlush, testState],
  )

  const enableTestData = useCallback(() => {
    // Sample data, not a sample skin: the accent and plain mode are preferences
    // about the app rather than facts about the program, so they carry over.
    // Without this, switching to test data silently repaints everything. The
    // weights you own are a fact about your gym, so they come along too.
    const generated = {
      ...generateTestState(),
      accent: state?.accent,
      plain: state?.plain,
      equipment: state?.equipment,
      equipmentDismissed: state?.equipmentDismissed,
      supersets: state?.supersets,
    }
    setTestState(generated)
    saveTestState(generated)
  }, [state?.accent, state?.plain, state?.equipment, state?.equipmentDismissed, state?.supersets])

  const revertTestData = useCallback(() => {
    setTestState(null)
    clearTestState()
  }, [])

  // Manual "sync now". Automatic syncing already covers the normal path, but
  // this does something automation can't: it pulls. A device only fetches on
  // load, so a laptop left open won't see a session logged on the phone until
  // it reloads — or until this runs.
  const syncNow = useCallback(async () => {
    if (timerRef.current) clearTimeout(timerRef.current)
    setStatus('saving')
    if (dirtyRef.current) await push()
    // A conflict raised by that push is the user's to resolve; don't paper over it.
    if (dirtyRef.current) return
    try {
      const remote = await api.fetchState()
      if (remote.state && remote.version !== versionRef.current) {
        const incoming = normalizeState(remote.state)
        versionRef.current = remote.version
        setLocalState(incoming)
        writeCache(incoming, remote.version)
      }
      setLastSyncedAt(Date.now())
      setStatus('synced')
    } catch (error) {
      if (error instanceof api.AuthError) setAuthed(false)
      else if (error instanceof api.OfflineError) setStatus('offline')
      else setStatus('error')
    }
  }, [push])

  const login = useCallback(async (passphrase: string) => {
    await api.login(passphrase)
    setAuthed(true)
  }, [])

  /**
   * Erases the program everywhere. The server row goes first: clearing only the
   * cache would leave the old program on the server, and the next sync — or the
   * next device — would pull it back over whatever you set up afterwards. Also
   * drops the version to 0 so the fresh program writes cleanly rather than
   * conflicting with the row it replaced.
   */
  const resetAll = useCallback(async () => {
    // Refuses in test mode: erasing the server from a sandbox is never intended.
    if (testState) return false
    if (timerRef.current) clearTimeout(timerRef.current)
    dirtyRef.current = null
    setStatus('saving')
    try {
      await api.resetState()
      clearCache()
      versionRef.current = 0
      setLocalState(null)
      setConflict(null)
      setLastSyncedAt(Date.now())
      setStatus('synced')
      return true
    } catch (error) {
      if (error instanceof api.AuthError) setAuthed(false)
      else if (error instanceof api.OfflineError) setStatus('offline')
      else setStatus('error')
      return false
    }
  }, [testState])

  const logout = useCallback(() => {
    api.setToken(null)
    clearCache()
    setLocalState(null)
    versionRef.current = 0
    dirtyRef.current = null
    setAuthed(false)
  }, [])

  // Single-user conflicts are rare (two devices, one stale), so the resolution
  // is a deliberate choice rather than an automatic merge.
  const resolveConflict = useCallback(
    (choice: 'server' | 'mine') => {
      if (!conflict) return
      if (choice === 'server') {
        versionRef.current = conflict.serverVersion
        setLocalState(conflict.serverState)
        writeCache(conflict.serverState, conflict.serverVersion)
        dirtyRef.current = null
        setConflict(null)
        setStatus('synced')
      } else {
        versionRef.current = conflict.serverVersion
        setConflict(null)
        void push()
      }
    },
    [conflict, push],
  )

  return {
    state: testState ?? state,
    testing: testState !== null,
    enableTestData,
    revertTestData,
    status,
    authed,
    conflict,
    lastSyncedAt,
    setState,
    login,
    logout,
    resolveConflict,
    syncNow,
    resetAll,
  }
}
