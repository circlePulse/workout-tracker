import { describe, expect, it } from 'vitest'
import { defaultState, getPrescription } from './engine'
import {
  ACCESSORIES,
  ACTIVE_ACCESSORIES,
  DAY_SEQUENCE,
  DEFAULT_SUPERSETS,
  HOLDS,
  HOLD_CLEAN_SESSIONS_REQUIRED,
  HOLD_PROGRESS_INCREMENT,
  HOLD_SET_DROP,
  MONTHLY_RAISE_MAX,
  RACK_SETTINGS,
  S1_WEEKLY_JUMP,
} from './program'
import { stepFor } from './progression'
import type { BlockId } from './types'

/**
 * The program written out a second time, from docs/program.md. Repeating it is
 * the point: the other tests check what the rules do with these numbers, and a
 * slip in most of the numbers themselves used to pass every one of them. A
 * change made on purpose changes this file and that document with it.
 */

/** One session as the app prescribes it: the barbell slots, then the rest in order. */
function session(block: BlockId, dayIx: number) {
  const { title, exercises } = getPrescription({ ...defaultState(block), dayIx })
  const bar = exercises.filter((e) => e.kind === 'barbell')
  return {
    title,
    barbell: bar.map((e) => `${e.id} ${e.sets.length}×${e.sets[0].reps} ${e.type}`),
    then: exercises.filter((e) => e.kind !== 'barbell').map((e) => e.id),
  }
}

const THEN = [
  ['lateral-raises', 'curls', 'flyes', 'calf-raises', 'wrist-ext', 'tricep-ext'],
  ['lateral-raises', 'tricep-ext', 'deadhangs', 'plank', 'carries'],
  ['curls', 'flyes', 'calf-raises', 'tricep-ext', 'carries'],
  ['lateral-raises', 'tricep-ext', 'plank', 'deadhangs', 'curls', 'wrist-ext'],
]

const BARBELL: Record<BlockId, [title: string, slots: string[]][]> = {
  A: [
    ['OHP Focus', ['OHP 1×2 S1', 'OHP 3×4 S2', 'Barbell Row 3×6 S2', 'Bench Press 2×4 MAINT', 'Zercher Squat 3×6 S2']],
    ['Deadlift Focus', ['Deadlift 1×2 S1', 'Deadlift 3×4 S2', 'OHP 3×4 S2', 'Barbell Row 2×6 S2', 'Squat 2×4 MAINT']],
    ['Row Focus', ['Barbell Row 1×3 S1', 'Barbell Row 3×6 S2', 'RDL 1×3 S2', 'RDL 2×8 S2', 'Bench Press 2×2 MAINT']],
    ['Working Sets', ['OHP 3×4 S2', 'Barbell Row 3×6 S2', 'Zercher Squat 3×6 S2', 'Bench Press 2×2 MAINT']],
  ],
  B: [
    ['Bench Focus', ['Bench Press 1×2 S1', 'Bench Press 3×4 S2', 'Zercher Squat 3×6 S2', 'Barbell Row 1×3 MAINT', 'Barbell Row 2×6 MAINT']],
    ['Squat & Bench', ['RDL 1×3 MAINT', 'RDL 2×8 MAINT', 'Squat 2×4 S2', 'Bench Press 4×4 S2', 'OHP 3×4 MAINT']],
    ['Squat Focus', ['Squat 1×2 S1', 'Squat 2×4 S2', 'Barbell Row 3×6 MAINT', 'OHP 1×2 MAINT', 'OHP 2×3 MAINT']],
    ['Working Sets', ['Bench Press 3×4 S2', 'Deadlift 1×2 MAINT', 'Deadlift 2×4 S2']],
  ],
}

describe('the program is the one written down', () => {
  it('runs four sessions, in order', () => {
    expect(DAY_SEQUENCE).toEqual(['TUE', 'THU', 'SAT', 'SUN'])
  })

  for (const block of ['A', 'B'] as BlockId[]) {
    BARBELL[block].forEach(([title, barbell], dayIx) => {
      it(`Block ${block} session ${dayIx + 1}, ${title}`, () => {
        expect(session(block, dayIx)).toEqual({ title, barbell, then: THEN[dayIx] })
      })
    })
  }

  it('starts out with the pairs Block B is trained in, and none in Block A', () => {
    expect(DEFAULT_SUPERSETS).toEqual({
      'B:TUE': [{ a: 'Zercher Squat', b: 'Barbell Row' }],
      'B:THU': [{ a: 'RDL', b: 'Bench Press' }, { a: 'Squat', b: 'OHP' }],
      'B:SAT': [{ a: 'Barbell Row', b: 'OHP' }],
      'B:SUN': [{ a: 'Bench Press', b: 'Deadlift' }],
    })
  })

  it('progresses each accessory at its own reps, on its own day', () => {
    const rows = ACTIVE_ACCESSORIES.map((a) => [a.id, a.sets, a.scheme, a.resetTopReps, a.threshold, a.pushDay, a.dumbbells])
    expect(rows).toEqual([
      ['lateral-raises', 4, 'flat', 12, 25, 'TUE', 2],
      ['curls', 4, 'descending', 8, 15, 'TUE', 2],
      ['flyes', 4, 'flat', 10, 30, 'TUE', 2],
      ['calf-raises', 4, 'flat', 10, 15, 'TUE', 2],
      ['tricep-ext', 4, 'flat', 10, 20, 'THU', 1],
      ['wrist-ext', 4, 'descending', 8, 30, 'TUE', 2],
    ])
  })

  it('keeps wrist curls for the history without prescribing them', () => {
    expect(ACCESSORIES.map((a) => a.id)).toContain('wrist-curls')
    expect(THEN.flat()).not.toContain('wrist-curls')
  })

  it('holds for four sets, with only carries turning', () => {
    expect(HOLDS.map((h) => [h.id, h.sets, !!h.alternatesTurn])).toEqual([
      ['deadhangs', 4, false],
      ['plank', 4, false],
      ['carries', 4, true],
    ])
  })

  it('sizes the weekly jump to the lift', () => {
    expect([145, 147.5, 150, 295, 297.5, 300].map(stepFor)).toEqual([2.5, 2.5, 5, 5, 5, 10])
  })

  it('judges only tricep extensions past a light first set', () => {
    expect(ACCESSORIES.filter((a) => a.feelerFirst).map((a) => a.id)).toEqual(['tricep-ext'])
  })

  it('jumps by the amounts written down', () => {
    expect({ S1_WEEKLY_JUMP, MONTHLY_RAISE_MAX, HOLD_SET_DROP, HOLD_PROGRESS_INCREMENT, HOLD_CLEAN_SESSIONS_REQUIRED }).toEqual({
      S1_WEEKLY_JUMP: 5,
      MONTHLY_RAISE_MAX: 5,
      HOLD_SET_DROP: 5,
      HOLD_PROGRESS_INCREMENT: 5,
      HOLD_CLEAN_SESSIONS_REQUIRED: 2,
    })
    expect(RACK_SETTINGS).toEqual({
      OHP: 'J-cup 21',
      'Bench Press': 'J-cup 13 · Safety 6',
      Squat: 'J-cup 23 · Safety 6',
    })
  })
})
