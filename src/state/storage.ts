import { normalizeState } from '../engine/engine'
import type { ProgramState } from '../engine/types'

const KEY = 'workout-tracker-state-v1'
const DRAFT_KEY = 'workout-tracker-draft-v1'

export function loadState(): ProgramState | null {
  try {
    const raw = localStorage.getItem(KEY)
    return raw ? normalizeState(JSON.parse(raw) as ProgramState) : null
  } catch {
    return null
  }
}

export function saveState(state: ProgramState) {
  localStorage.setItem(KEY, JSON.stringify(state))
}

export function clearState() {
  localStorage.removeItem(KEY)
  localStorage.removeItem(DRAFT_KEY)
}

// Mid-session draft (survives reloads mid-workout)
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
  localStorage.setItem(DRAFT_KEY, JSON.stringify({ dayKey, draft }))
}

export function clearDraft() {
  localStorage.removeItem(DRAFT_KEY)
}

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
