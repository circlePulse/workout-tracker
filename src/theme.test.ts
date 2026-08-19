import { describe, expect, it } from 'vitest'
import { ACCENTS, DEFAULT_ACCENT, accentById } from './theme'
import { defaultState, normalizeState } from './engine/engine'
import type { ProgramState } from './engine/types'

/** WCAG relative luminance, so the contrast claims are checked not asserted. */
function contrast(a: string, b: string): number {
  const lum = (hx: string) => {
    const c = [1, 3, 5].map((i) => parseInt(hx.slice(i, i + 2), 16) / 255)
      .map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4))
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
  }
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

describe('accents', () => {
  it('keeps text legible on every accent', () => {
    // 3:1 is the floor for the large bold text that sits on the accent.
    for (const a of ACCENTS) {
      expect(contrast(a.hex, a.onAccent), `${a.name} pairing`).toBeGreaterThanOrEqual(3)
    }
  })

  it('pairs the two bright accents with dark text, not white', () => {
    // The whole reason the pairing is stored rather than assumed white.
    expect(accentById('safety').onAccent).not.toBe('#ffffff')
    expect(accentById('amber').onAccent).not.toBe('#ffffff')
    expect(accentById('signal').onAccent).toBe('#ffffff')
  })

  it('falls back to the default for an unknown or missing accent', () => {
    expect(accentById(undefined).id).toBe(DEFAULT_ACCENT)
    expect(accentById('nope' as never).id).toBe(DEFAULT_ACCENT)
  })

  it('gives every accent its own mark', () => {
    expect(new Set(ACCENTS.map((a) => a.mark)).size).toBe(ACCENTS.length)
  })
})

describe('accent in the program state', () => {
  it('is part of a new program, so it syncs like everything else', () => {
    expect(defaultState('A').accent).toBe('signal')
  })

  it('defaults on a program saved before accents existed', () => {
    const old = { ...defaultState('A') } as ProgramState
    delete old.accent
    expect(normalizeState(old).accent).toBe('signal')
  })

  it('survives normalising a program that has one', () => {
    const s = { ...defaultState('A'), accent: 'amber' as const }
    expect(normalizeState(s).accent).toBe('amber')
  })
})

describe('plain mode in the program state', () => {
  it('is off in a new program', () => {
    expect(defaultState('A').plain).toBe(false)
  })

  it('defaults off on a program saved before it existed', () => {
    const old = { ...defaultState('A') } as ProgramState
    delete old.plain
    expect(normalizeState(old).plain).toBe(false)
  })

  it('survives normalising a program that has it on', () => {
    expect(normalizeState({ ...defaultState('A'), plain: true }).plain).toBe(true)
  })
})
