// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { defaultState } from '../../engine/engine'
import { DAY_SEQUENCE } from '../../engine/program'
import type { Acceptance, LoggedExercise, ProgramState } from '../../engine/types'
import FinishDay from './FinishDay'
import { useSession, type Place, type Session } from './useSession'

/** Block B's second session, on a ladder day. Made-up weights. */
function thursday(): ProgramState {
  const s = defaultState('B')
  s.dayIx = DAY_SEQUENCE.indexOf('THU')
  s.barbell.RDL = { slots: { 'MAINT:3': 190, 'MAINT:8': 150 } }
  s.barbell['Bench Press'] = { s2: 120 }
  s.barbell.Squat = { s2: 160 }
  s.barbell.OHP = { slots: { 'MAINT:4': 80 } }
  s.fpp = { mode: 'ladder', goal: 5, day: 8, startDay: 1, max: 5, table: '5RM' }
  return s
}

const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }))

/** Each step sees the session as the one before it left it. */
function open(...before: ((s: Session) => void)[]) {
  const onComplete = vi.fn<(logged: LoggedExercise[], accepted: Acceptance) => void>()
  const onPullUpsOnly = vi.fn<(logged: LoggedExercise[], accepted: Acceptance) => void>()
  function Screen() {
    const [state, setState] = useState(thursday)
    const [place, onPlace] = useState<Place | null>(null)
    const [shown, setShown] = useState(false)
    const s = useSession({
      state,
      place,
      onPlace,
      onDraftChange: (draft) => setState({ ...state, draft }),
      onStateChange: setState,
    })
    return shown ? (
      <FinishDay s={s} onComplete={onComplete} onPullUpsOnly={onPullUpsOnly} onClose={() => {}} />
    ) : (
      <>
        {before.map((step, i) => (
          <button key={i} onClick={() => step(s)}>{`step ${i}`}</button>
        ))}
        <button onClick={() => setShown(true)}>finish</button>
      </>
    )
  }
  render(<Screen />)
  before.forEach((_, i) => press(`step ${i}`))
  fireEvent.click(screen.getByText('finish'))
  return { onComplete, onPullUpsOnly }
}

const lift = (s: Session, id: string) => s.lifts.find((l) => l.id === id)!
const rowOf = (name: string) => within(screen.getByText(name).closest('.wk-row') as HTMLElement)

afterEach(cleanup)

describe('finishing a day', () => {
  it('repeats an unfinished ladder day unless told to go back', () => {
    const { onComplete } = open((s) => s.toggleRung(0))
    press('The whole day')
    press('Finish day')
    expect(onComplete.mock.calls[0][1]).not.toHaveProperty('fpp:backoff')
    press('Go back to Day 2')
    press('Finish day')
    expect(onComplete.mock.calls[1][1]).toHaveProperty('fpp:backoff', 'now')
  })

  it('names what was missed, ticks it, and takes that back', () => {
    const { onComplete } = open((s) => s.mark(lift(s, 'Squat').steps[0]))
    const ticks = () => {
      press('Finish day')
      const logged = onComplete.mock.calls.at(-1)![0]
      return logged.find((e) => e.id === 'Squat')!.sets.map((x) => x.done)
    }
    expect(rowOf('Squat').getByText('1 of 2 sets not ticked')).toBeTruthy()
    fireEvent.click(rowOf('Squat').getByRole('button', { name: 'I did it' }))
    expect(ticks()).toEqual([true, true])
    fireEvent.click(rowOf('Squat').getByRole('button', { name: 'Undo' }))
    expect(ticks()).toEqual([true, false])
  })

  it('logs only the pull-ups when nothing else was ticked', () => {
    const { onComplete, onPullUpsOnly } = open((s) => s.toggleRung(0))
    press('Log pull-ups')
    expect(onComplete).not.toHaveBeenCalled()
    expect(onPullUpsOnly.mock.calls[0][0].map((e) => e.id)).toEqual(['pull-ups'])
  })

  it('leaves out a change set to not now', () => {
    const { onComplete } = open(
      (s) => s.setWeight(lift(s, 'Squat').steps[0], 170),
      (s) => s.mark(lift(s, 'Squat').steps[0]),
    )
    fireEvent.click(rowOf('Squat').getByRole('button', { name: 'I did it' }))
    const when = screen.getByRole('combobox', { name: 'When Squat working sets changes' })
    expect(when.closest('.wk-row')!.textContent).toContain('160 lb → 170 lb')
    fireEvent.change(when, { target: { value: 'no' } })
    press('Finish day')
    expect(onComplete.mock.calls[0][1]).not.toHaveProperty('w:S2:Squat')
  })
})
