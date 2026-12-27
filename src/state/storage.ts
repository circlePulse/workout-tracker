import { normalizeState } from '../engine/engine'
import type { ProgramState } from '../engine/types'
import { programFrom } from './importCheck'

// The server is the system of record. This is a local cache so the app opens
// instantly and keeps working with no signal in a gym. Losing it costs nothing
// beyond a re-fetch, except while it holds changes that haven't been sent: then
// it is the only copy, and UNSENT_KEY says so. The key is unchanged from the localStorage-only version on
// purpose: any data already on this device is picked up and pushed to the
// server on first sync rather than being stranded.
const CACHE_KEY = 'workout-tracker-state-v1'
const VERSION_KEY = 'workout-tracker-version-v1'
const UNSENT_KEY = 'workout-tracker-unsent-v1'
const SENT_KEY = 'workout-tracker-sent-v1'
// Legacy: the in-progress session used to live here, device-local. It now rides
// along with the synced state so a workout started on the phone shows up on the
// laptop. Kept only to clear it off devices that still have one.
const DRAFT_KEY = 'workout-tracker-draft-v1'

export interface CachedState {
  state: ProgramState
  /** Server version this copy was based on; 0 means it has never been synced. */
  version: number
  /** Holds changes the server hasn't confirmed. Null when a build that didn't record it wrote this. */
  unsent: boolean | null
}

export function readCache(): CachedState | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY)
    if (!raw) return null
    const version = Number(localStorage.getItem(VERSION_KEY) ?? 0)
    const unsent = localStorage.getItem(UNSENT_KEY)
    return {
      state: normalizeState(JSON.parse(raw) as ProgramState),
      version: Number.isFinite(version) ? version : 0,
      unsent: unsent === null ? null : unsent === '1',
    }
  } catch {
    return null
  }
}

/** Returns false when this device wouldn't keep it, so the app can say so. */
export function writeCache(state: ProgramState, version: number, unsent: boolean): boolean {
  let was: string | null = null
  try {
    was = localStorage.getItem(UNSENT_KEY)
    // Marked before the change goes in and cleared after, so being cut off
    // halfway can only cause a needless save, never a lost one.
    if (unsent) localStorage.setItem(UNSENT_KEY, '1')
    localStorage.setItem(CACHE_KEY, JSON.stringify(state))
    localStorage.setItem(VERSION_KEY, String(version))
    if (!unsent) localStorage.setItem(UNSENT_KEY, '0')
    return true
  } catch {
    // Storage full or blocked. The copy from before is still there, so the mark
    // has to go back to describing that one.
    try {
      if (!unsent) localStorage.setItem(UNSENT_KEY, '0')
      else if (was === null) localStorage.removeItem(UNSENT_KEY)
      else localStorage.setItem(UNSENT_KEY, was)
    } catch {
      // Blocked outright, so nothing was kept to describe.
    }
    return false
  }
}

export function clearCache() {
  localStorage.removeItem(CACHE_KEY)
  localStorage.removeItem(VERSION_KEY)
  localStorage.removeItem(UNSENT_KEY)
  localStorage.removeItem(SENT_KEY)
  localStorage.removeItem(DRAFT_KEY)
}

// ---------- saves with no answer yet ----------
// A save can reach the server and the answer be lost on the way back. The next
// one is then refused as out of date, and the copy it clashes with is our own.
// Remembering what was sent is how that is told apart from another device. It
// is stored because the app is often closed in between, and as a fingerprint
// because the state itself is large.

/** Short enough to keep, long enough that two different programs won't share one (cyrb53). */
export function fingerprint(state: ProgramState): string {
  const text = JSON.stringify(state)
  let a = 0xdeadbeef
  let b = 0x41c6ce57
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i)
    a = Math.imul(a ^ c, 2654435761)
    b = Math.imul(b ^ c, 1597334677)
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909)
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909)
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36)
}

export function readSent(): string[] {
  try {
    const sent: unknown = JSON.parse(localStorage.getItem(SENT_KEY) ?? '[]')
    return Array.isArray(sent) ? sent : []
  } catch {
    return []
  }
}

export function rememberSent(state: ProgramState) {
  const print = fingerprint(state)
  const sent = readSent()
  if (sent.includes(print)) return
  try {
    localStorage.setItem(SENT_KEY, JSON.stringify([...sent, print].slice(-50)))
  } catch {
    // Non-fatal: at worst a clash with ourselves is put to the user.
  }
}

export function forgetSent() {
  localStorage.removeItem(SENT_KEY)
}

// Asks the browser not to evict our storage under pressure. iOS in particular
// can clear script-writable storage for sites left unused; installing to the
// home screen plus this request makes the offline cache far more durable.
export async function requestPersistentStorage() {
  try {
    await navigator.storage?.persist?.()
  } catch {
    // Not supported — the server copy is still authoritative.
  }
}

// ---------- test data ----------
// Kept under its own key and never pushed. Your real program stays untouched on
// the server the whole time test mode is on, which is the point of it being
// "temporary" rather than a state you have to undo.

const TEST_KEY = 'workout-tracker-testdata-v1'

export function loadTestState(): ProgramState | null {
  try {
    const raw = localStorage.getItem(TEST_KEY)
    return raw ? normalizeState(JSON.parse(raw) as ProgramState) : null
  } catch {
    return null
  }
}

export function saveTestState(state: ProgramState) {
  try {
    localStorage.setItem(TEST_KEY, JSON.stringify(state))
  } catch {
    // Non-fatal — test data is disposable by definition.
  }
}

export function clearTestState() {
  localStorage.removeItem(TEST_KEY)
}

// ---------- Windows 98 mode ----------
// Device-local and never synced. It is a costume, not part of the program, so
// it has no business travelling to your other devices with your training data.

const WIN98_KEY = 'workout-tracker-win98-v1'

export function loadWin98(): boolean {
  try {
    return localStorage.getItem(WIN98_KEY) === '1'
  } catch {
    return false
  }
}

export function saveWin98(on: boolean) {
  try {
    if (on) localStorage.setItem(WIN98_KEY, '1')
    else localStorage.removeItem(WIN98_KEY)
  } catch {
    // Non-fatal; the theme just won't survive a reload.
  }
}

// ---------- workout screen ----------
// Which workout screen this device shows. Device-local like the theme above,
// so a phone and a computer can each keep the one that suits them.

const CLASSIC_KEY = 'workout-tracker-classic-v1'

export function loadClassic(): boolean {
  try {
    return localStorage.getItem(CLASSIC_KEY) === '1'
  } catch {
    return false
  }
}

export function saveClassic(on: boolean) {
  try {
    if (on) localStorage.setItem(CLASSIC_KEY, '1')
    else localStorage.removeItem(CLASSIC_KEY)
  } catch {
    // Non-fatal; the choice just won't survive a reload.
  }
}

// ---------- portable backup ----------

export function exportJson(state: ProgramState) {
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `workout-tracker-export-${new Date().toISOString().slice(0, 10)}.json`
  a.click()
  URL.revokeObjectURL(url)
}

export function importJson(file: File): Promise<ProgramState> {
  return file.text().then(programFrom)
}
