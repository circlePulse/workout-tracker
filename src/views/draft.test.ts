import { describe, expect, it } from 'vitest'
import { mergeDraft } from './TodayView'
import type { LoggedExercise, PrescribedExercise } from '../engine/types'

const prescribed: PrescribedExercise[] = [
  {
    kind: 'accessory',
    id: 'lateral-raises',
    name: 'Lateral Raises',
    sets: [
      { weight: 15, reps: 12 },
      { weight: 15, reps: 11 },
    ],
    flags: [],
  },
]

const draftOf = (sets: LoggedExercise['sets']): LoggedExercise[] => [
  { kind: 'accessory', id: 'lateral-raises', sets },
]

describe('the in-progress draft', () => {
  // The regression: falling back to the suggestion per field meant clearing a
  // box put the suggested number straight back in, so the inputs behaved as
  // though they enforced a minimum.
  it('lets a cleared box stay cleared', () => {
    const merged = mergeDraft(
      draftOf([
        { weight: undefined, reps: undefined, done: false },
        { weight: 15, reps: 11, done: false },
      ]),
      prescribed,
    )
    expect(merged[0].sets[0].weight).toBeUndefined()
    expect(merged[0].sets[0].reps).toBeUndefined()
  })

  it('keeps a number typed below the suggestion', () => {
    const merged = mergeDraft(draftOf([{ weight: 10, reps: 9, done: false }, { done: false }]), prescribed)
    expect(merged[0].sets[0]).toMatchObject({ weight: 10, reps: 9 })
  })

  it('starts over when the prescription no longer matches', () => {
    const merged = mergeDraft(draftOf([{ weight: 10, reps: 9, done: true }]), prescribed)
    expect(merged[0].sets).toHaveLength(2)
    expect(merged[0].sets[0]).toMatchObject({ weight: 15, reps: 12, done: false })
  })

  it('keeps what was ticked when an exercise is added to or taken out of the day', () => {
    const curls: PrescribedExercise = {
      kind: 'accessory',
      id: 'curls',
      name: 'Regular Curls',
      sets: [{ weight: 25, reps: 8 }],
      flags: [],
    }
    const raises = draftOf([{ weight: 15, reps: 12, done: true }, { weight: 15, reps: 11, done: false }])[0]
    const wrist: LoggedExercise = { kind: 'accessory', id: 'wrist-curls', sets: [{ weight: 10, reps: 8, done: true }] }
    // One taken out from ahead of it, one added ahead of it.
    const merged = mergeDraft([wrist, raises], [curls, ...prescribed])
    expect(merged.map((e) => e.id)).toEqual(['curls', 'lateral-raises'])
    expect(merged[0].sets).toEqual([{ weight: 25, reps: 8, done: false }])
    expect(merged[1].sets).toEqual(raises.sets)
  })

  it('seeds an untouched exercise from the prescription', () => {
    const merged = mergeDraft([], prescribed)
    expect(merged[0].sets.map((s) => s.reps)).toEqual([12, 11])
  })
})
