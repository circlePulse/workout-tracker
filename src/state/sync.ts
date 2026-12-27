import { useCallback, useEffect, useState, useSyncExternalStore } from 'react'
import type { ProgramState } from '../engine/types'
import { clearTestState, loadTestState, requestPersistentStorage, saveTestState } from './storage'
import { createSyncStore } from './syncStore'
import { generateTestState } from '../engine/testData'

export type { Conflict, SyncStatus } from './syncStore'

/** The program and its syncing, with test data laid over the top while it's on. */
export function useSyncedState() {
  const [store] = useState(() => createSyncStore())
  const { state, status, authed, conflict, lastSyncedAt, notKept } = useSyncExternalStore(
    store.subscribe,
    store.getSnapshot,
  )
  // While this holds a program, the app shows it instead of the real one and
  // nothing done to it syncs. The real state stays in the store untouched, so
  // reverting is just dropping this.
  const [testState, setTestState] = useState<ProgramState | null>(() => loadTestState())

  useEffect(() => {
    void requestPersistentStorage()
    void store.open()
    const moved = () => (document.visibilityState === 'hidden' ? store.hidden() : store.shown())
    window.addEventListener('online', store.online)
    document.addEventListener('visibilitychange', moved)
    return () => {
      document.removeEventListener('visibilitychange', moved)
      window.removeEventListener('online', store.online)
      store.close()
    }
  }, [store])

  const setState = useCallback(
    (next: ProgramState) => {
      if (testState) {
        // Edits while testing stay in the sandbox — never cached as real data,
        // never pushed.
        setTestState(next)
        saveTestState(next)
        return
      }
      store.setState(next)
    },
    [store, testState],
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

  // Refuses in test mode: erasing the server from a sandbox is never intended.
  const resetAll = useCallback(async () => (testState ? false : store.resetAll()), [store, testState])

  return {
    state: testState ?? state,
    /** The program that syncs, whatever is on screen. */
    realState: state,
    testing: testState !== null,
    enableTestData,
    revertTestData,
    status,
    authed,
    conflict,
    lastSyncedAt,
    notKept,
    hasUnsent: store.hasUnsent,
    setState,
    login: store.login,
    logout: store.logout,
    resolveConflict: store.resolveConflict,
    syncNow: store.syncNow,
    retry: store.open,
    resetAll,
  }
}
