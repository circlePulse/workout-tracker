import { useEffect, useState } from 'react'
import { logFppSingle, undoFppSingle, completeDay } from './engine/engine'
import { backOffWeek, completeFppDay, graduateTo5RM, startLadder } from './engine/fpp'
import type { LoggedExercise, ProgramState } from './engine/types'
import { clearDraft, loadState, saveState } from './state/storage'
import SetupView from './views/SetupView'
import TodayView from './views/TodayView'
import SettingsView from './views/SettingsView'
import HistoryView from './views/HistoryView'

type Tab = 'today' | 'history' | 'settings'

export default function App() {
  const [state, setState] = useState<ProgramState | null>(() => loadState())
  const [tab, setTab] = useState<Tab>('today')

  useEffect(() => {
    if (state) saveState(state)
  }, [state])

  if (!state) {
    return <SetupView onDone={setState} />
  }

  const handleComplete = (logged: LoggedExercise[], acceptedIds: string[]) => {
    setState(completeDay(state, logged, acceptedIds))
    clearDraft()
    window.scrollTo(0, 0)
  }

  return (
    <>
      <nav className="tabs">
        <span className="brand">Workout Tracker</span>
        <button className={tab === 'today' ? 'active' : ''} onClick={() => setTab('today')}>
          Today
        </button>
        <button className={tab === 'history' ? 'active' : ''} onClick={() => setTab('history')}>
          History
        </button>
        <button className={tab === 'settings' ? 'active' : ''} onClick={() => setTab('settings')}>
          Settings
        </button>
      </nav>
      {tab === 'today' && (
        <TodayView
          state={state}
          onComplete={handleComplete}
          onFppLog={() => setState(logFppSingle(state))}
          onFppUndo={() => setState(undoFppSingle(state))}
          fpp={{
            onLogLadder: (reps) => setState(completeFppDay(state, reps)),
            onBackOff: () => setState(backOffWeek(state)),
            onGraduate: () => setState(graduateTo5RM(state)),
            onRetest: (max) => setState(startLadder(state, max)),
          }}
        />
      )}
      {tab === 'history' && <HistoryView state={state} />}
      {tab === 'settings' && <SettingsView state={state} onChange={setState} onReset={() => setState(null)} />}
    </>
  )
}
