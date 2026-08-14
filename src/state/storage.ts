import { normalizeState } from '../engine/engine'
import type { ProgramState } from '../engine/types'

// The server is the system of record. This is a local cache so the app opens
// instantly and keeps working with no signal in a gym — losing it costs nothing
// beyond a re-fetch. The key is unchanged from the localStorage-only version on
// purpose: any data already on this device is picked up and pushed to the
// server on first sync rather than being stranded.
const CACHE_KEY = 'workout-tracker-state-v1'
const VERSION_KEY = 'workout-tracker-version-v1'
const DRAFT_KEY = 'workout-tracker-draft-v1'

export interface CachedState {
  state: ProgramState
  /** Server version this copy was based on; 0 means it has never been synced. */
  version: number
}

export function readCache(): CachedState | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY)
    if (!raw) return null
    const version = Number(localStorage.getItem(VERSION_KEY) ?? 0)
    return {
      state: normalizeState(JSON.parse(raw) as ProgramState),
      version: Number.isFinite(version) ? version : 0,
    }
  } catch {
    return null
  }
}

export function writeCache(state: ProgramState, version: number) {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(state))
    localStorage.setItem(VERSION_KEY, String(version))
  } catch {
    // Storage full or blocked — the server still has the data, so carry on.
  }
}

export function clearCache() {
  localStorage.removeItem(CACHE_KEY)
  localStorage.removeItem(VERSION_KEY)
  localStorage.removeItem(DRAFT_KEY)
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

// ---------- mid-session draft ----------
// Deliberately local-only and never synced: this is the half-filled set you are
// typing mid-workout, and round-tripping it to the network per keystroke would
// be both slow and pointless.

export function loadDraft<T>(dayKey: string): T | null {
  try {
    const raw = localStorage.getItem(DRAFT_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as { dayKey: string; draft: T }
    return parsed.dayKey === dayKey ? parsed.draft : null
  } catch {
    return null
  }
}

export function saveDraft<T>(dayKey: string, draft: T) {
  try {
    localStorage.setItem(DRAFT_KEY, JSON.stringify({ dayKey, draft }))
  } catch {
    // Non-fatal: the draft is a convenience, not the record.
  }
}

export function clearDraft() {
  localStorage.removeItem(DRAFT_KEY)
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
  return file.text().then((text) => {
    const parsed = JSON.parse(text) as ProgramState
    if (!parsed.block || !parsed.barbell || !parsed.accessories) {
      throw new Error('Not a valid workout-tracker export')
    }
    return normalizeState(parsed)
  })
}
