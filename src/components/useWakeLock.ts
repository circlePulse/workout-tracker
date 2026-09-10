import { useEffect } from 'react'

/**
 * Holds the screen on for as long as the caller is mounted.
 *
 * A working set and the rest after it easily outlast a phone's screen timeout,
 * and unlocking a phone with chalky hands to tick a box is exactly the friction
 * this app exists to remove.
 *
 * The lock can't be taken once and forgotten: the browser drops it whenever the
 * page is hidden — locking the phone, taking a call, switching apps — and never
 * hands it back on its own, so it has to be re-taken on the way in. Where the
 * API is missing (older iOS, any origin that isn't HTTPS) or the browser
 * refuses it (low battery), nothing happens and the screen dims exactly as it
 * always did. There's no fallback worth faking and nothing worth reporting.
 */
export function useWakeLock() {
  useEffect(() => {
    if (!('wakeLock' in navigator)) return

    let sentinel: WakeLockSentinel | null = null
    let requesting = false
    let cancelled = false // the caller has unmounted

    const acquire = async () => {
      // A request from a hidden page is rejected by spec, so don't spend one —
      // the visibility listener takes the lock when the page comes back.
      if (cancelled || requesting || sentinel || document.visibilityState !== 'visible') return
      requesting = true
      try {
        const lock = await navigator.wakeLock.request('screen')
        if (cancelled) {
          void lock.release() // left Today while the request was in flight
        } else {
          sentinel = lock
          // The browser can drop the lock by itself. Forgetting the spent
          // sentinel is what lets the next return to visibility take a new one.
          lock.addEventListener('release', () => {
            if (sentinel === lock) sentinel = null
          })
        }
      } catch {
        // Refused — low battery, or a permissions policy. Not worth surfacing.
      } finally {
        requesting = false
      }
    }

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') void acquire()
    }

    void acquire()
    document.addEventListener('visibilitychange', onVisibilityChange)

    return () => {
      cancelled = true
      document.removeEventListener('visibilitychange', onVisibilityChange)
      void sentinel?.release()
      sentinel = null
    }
  }, [])
}
