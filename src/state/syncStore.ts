import { normalizeState } from '../engine/engine'
import type { ProgramState } from '../engine/types'
import * as realApi from './api'
import { clearCache, fingerprint, forgetSent, readCache, readSent, rememberSent, writeCache } from './storage'

export type SyncStatus =
  | 'loading' // first fetch in flight
  | 'synced' // local matches server
  | 'saving' // push in flight or queued
  | 'offline' // unreachable; changes are held locally
  | 'conflict' // server moved on under us
  | 'error'

export const PUSH_DEBOUNCE_MS = 1200
export const RETRY_MS = 5_000

export interface Conflict {
  /** Null when the program was erased from another device. */
  serverState: ProgramState | null
  serverVersion: number
}

export interface SyncSnapshot {
  authed: boolean
  state: ProgramState | null
  status: SyncStatus
  conflict: Conflict | null
  lastSyncedAt: number | null
  /** Unsent changes this device couldn't store, so they exist only while the app is open. */
  notKept: boolean
}

export type SyncApi = Pick<
  typeof realApi,
  'getToken' | 'setToken' | 'login' | 'fetchState' | 'pushState' | 'resetState'
>

/**
 * Keeps this device and the server in step. It is kept out of React so that
 * tests can drive it with a network that fails.
 *
 * One rule matters more than the rest: a change that hasn't reached the server
 * is never replaced by a download. It used to live only in memory, so
 * reopening the app forgot there was anything to send and wrote the server's
 * older copy over a workout done without signal.
 */
export function createSyncStore(api: SyncApi = realApi) {
  let snapshot: SyncSnapshot = {
    authed: api.getToken() !== null,
    state: null,
    status: 'loading',
    conflict: null,
    lastSyncedAt: null,
    notKept: false,
  }
  const listeners = new Set<() => void>()
  const set = (patch: Partial<SyncSnapshot>) => {
    snapshot = { ...snapshot, ...patch }
    listeners.forEach((l) => l())
  }

  /** The server version `state` was based on. */
  let version = 0
  /** The newest state the server hasn't confirmed, or null when there is none. */
  let unsent: ProgramState | null = null
  let inFlight = false
  let timer: ReturnType<typeof setTimeout> | null = null
  // Moves on whenever the app reopens, signs out or resets, so an answer to a
  // request made before that is dropped rather than applied.
  let run = 0

  const stopTimer = () => {
    if (timer) clearTimeout(timer)
    timer = null
  }
  const pushIn = (ms: number) => {
    stopTimer()
    timer = setTimeout(() => void push(), ms)
  }
  const restart = () => {
    stopTimer()
    inFlight = false
    return ++run
  }

  const failed = (error: unknown) => {
    if (error instanceof realApi.AuthError) set({ authed: false, status: 'error' })
    else if (error instanceof realApi.OfflineError) set({ status: snapshot.state ? 'offline' : 'error' })
    else set({ status: 'error' })
  }

  const keep = (state: ProgramState, holdsUnsent: boolean) => {
    const kept = writeCache(state, version, holdsUnsent)
    if (snapshot.notKept !== (holdsUnsent && !kept)) set({ notKept: holdsUnsent && !kept })
  }

  /** The server has `sent`. Anything changed since then is still to go. */
  const confirmed = (sent: ProgramState, at: number) => {
    version = at
    if (unsent === sent) unsent = null
    // The newest state, not the one just sent: writing that put an older copy
    // over sets ticked while the save was on its way.
    if (snapshot.state) keep(snapshot.state, unsent !== null)
    forgetSent()
    set({ lastSyncedAt: Date.now(), status: unsent ? 'saving' : 'synced' })
  }

  const forgetAll = () => {
    clearCache()
    version = 0
    unsent = null
  }

  const adopt = (state: ProgramState, at: number) => {
    version = at
    unsent = null
    keep(state, false)
    forgetSent()
    set({ state, lastSyncedAt: Date.now(), status: 'synced' })
  }

  async function push(): Promise<void> {
    const sending = unsent
    if (!sending || inFlight || snapshot.conflict || !snapshot.authed) return
    stopTimer()
    const mine = run
    let next = PUSH_DEBOUNCE_MS
    inFlight = true
    set({ status: 'saving' })
    // Noted before it goes, because a save can land and its answer be lost.
    rememberSent(sending)
    try {
      const result = await api.pushState(sending, version)
      if (mine !== run) return
      if (result.ok) {
        confirmed(sending, result.version)
      } else if (!result.conflict.state) {
        // Erased from another device. Sending ours would quietly undo that.
        set({ status: 'conflict', conflict: { serverState: null, serverVersion: 0 } })
      } else if (readSent().includes(fingerprint(result.conflict.state))) {
        // The "other device" is this one: an earlier save landed and we never
        // heard. Asking which copy to keep would be asking about our own.
        const landed = fingerprint(result.conflict.state) === fingerprint(sending)
        version = result.conflict.version
        if (landed) confirmed(sending, version)
        else if (snapshot.state) keep(snapshot.state, true)
      } else {
        set({
          status: 'conflict',
          conflict: {
            serverState: normalizeState(result.conflict.state),
            serverVersion: result.conflict.version,
          },
        })
      }
    } catch (error) {
      if (mine !== run) return
      next = RETRY_MS
      failed(error)
    } finally {
      if (mine === run) {
        inFlight = false
        if (unsent && !snapshot.conflict && snapshot.authed) pushIn(next)
      }
    }
  }

  const hold = (state: ProgramState) => {
    unsent = state
    keep(state, true)
  }

  /**
   * Fetches the server's copy and shows it, unless something changed here while
   * it was on its way. In that case the change is sent against the version it
   * was really made on, and the server says if that is out of date.
   */
  async function pull(opening: { olderBuild: boolean } | null): Promise<void> {
    const mine = run
    const from = version
    try {
      const remote = await api.fetchState()
      if (mine !== run || unsent || inFlight || version !== from) return
      if (remote.state) {
        const incoming = normalizeState(remote.state)
        // Builds before this one didn't record whether a change had been sent.
        // Their copy has the server's version but different contents only when
        // it holds something that never went.
        if (
          opening?.olderBuild &&
          snapshot.state &&
          remote.version === version &&
          JSON.stringify(incoming) !== JSON.stringify(snapshot.state)
        ) {
          hold(snapshot.state)
          await push()
          return
        }
        adopt(incoming, remote.version)
      } else if (snapshot.state && version > 0) {
        // This device has synced before, so the program was erased since. It
        // could also be the server's mistake and this the last copy, so ask.
        set({ status: 'conflict', conflict: { serverState: null, serverVersion: 0 } })
      } else if (opening && snapshot.state) {
        // Server is empty but this device has data: the migration path from the
        // localStorage-only build. Send it up rather than discarding it.
        version = 0
        hold(snapshot.state)
        await push()
      } else {
        version = remote.version
        set({ lastSyncedAt: Date.now(), status: 'synced' })
      }
    } catch (error) {
      if (mine === run && !inFlight) failed(error)
    }
  }

  /** Shows this device's copy at once, then sends what it holds or fetches. */
  async function open(): Promise<void> {
    restart()
    if (!snapshot.authed) {
      set({ status: 'synced' })
      return
    }
    set({ status: 'loading', conflict: null })
    let olderBuild = false
    if (!unsent) {
      const cached = readCache()
      if (cached) {
        version = cached.version
        olderBuild = cached.unsent === null
        if (cached.unsent) unsent = cached.state
        set({ state: cached.state })
      }
    }
    if (unsent) await push()
    else await pull({ olderBuild })
  }

  return {
    getSnapshot: () => snapshot,
    hasUnsent: () => unsent !== null,
    subscribe: (listener: () => void) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    open,
    /** Drops the timers and any answer still to come. */
    close: () => {
      restart()
    },
    /** The connection is back. */
    online: () => {
      if (unsent) void push()
      else if (snapshot.authed && !snapshot.state && snapshot.status === 'error') void open()
    },
    /** Put away: send now, because iOS may close the app before the usual second is up. */
    hidden: () => void push(),
    /**
     * Back on screen. A computer left open for days used to go on showing an old
     * program until a tick on it clashed with the phone's.
     */
    shown: () => {
      if (unsent) void push()
      else if (snapshot.authed && snapshot.state && !snapshot.conflict && snapshot.status !== 'loading') void pull(null)
    },
    setState: (next: ProgramState) => {
      hold(next)
      // Said straight away, because "Synced" is what tells you it's safe to close.
      set({ state: next, status: snapshot.status === 'synced' ? 'saving' : snapshot.status })
      pushIn(PUSH_DEBOUNCE_MS)
    },
    // Manual "sync now". Automatic syncing covers the normal path, but this does
    // something it can't: it pulls. A device only fetches when it opens, so a
    // laptop left open won't see a session logged on the phone until then.
    syncNow: async () => {
      if (snapshot.conflict) return
      if (unsent) await push()
      if (unsent) return
      set({ status: 'saving' })
      await pull(null)
    },
    login: async (passphrase: string) => {
      await api.login(passphrase)
      set({ authed: true })
      void open()
    },
    logout: () => {
      restart()
      api.setToken(null)
      forgetAll()
      set({ authed: false, state: null, conflict: null, status: 'synced', notKept: false })
    },
    /**
     * Erases the program everywhere. The server row goes first: clearing only the
     * cache would leave the old program on the server, and the next sync, or the
     * next device, would pull it back over whatever you set up afterwards.
     */
    resetAll: async (): Promise<boolean> => {
      const mine = restart()
      set({ status: 'saving' })
      try {
        await api.resetState()
        if (mine !== run) return false
        forgetAll()
        set({ state: null, conflict: null, lastSyncedAt: Date.now(), status: 'synced', notKept: false })
        return true
      } catch (error) {
        if (mine === run) {
          failed(error)
          // Nothing was erased, so what was waiting to go still is.
          if (unsent && snapshot.authed) pushIn(RETRY_MS)
        }
        return false
      }
    },
    // Clashes are rare for one person (two devices, one stale), so this is a
    // deliberate choice rather than an automatic merge.
    resolveConflict: (choice: 'server' | 'mine') => {
      const { conflict, state } = snapshot
      if (!conflict) return
      set({ conflict: null })
      if (choice === 'server' && !conflict.serverState) {
        restart()
        forgetAll()
        set({ state: null, status: 'synced', notKept: false })
      } else if (choice === 'server' && conflict.serverState) {
        adopt(conflict.serverState, conflict.serverVersion)
      } else if (state) {
        version = conflict.serverVersion
        hold(state)
        void push()
      }
    },
  }
}

export type SyncStore = ReturnType<typeof createSyncStore>
