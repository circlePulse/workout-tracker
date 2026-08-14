import { useState } from 'react'
import { logFppSingle, undoFppSingle, completeDay } from './engine/engine'
import { backOffWeek, completeFppDay, graduateTo5RM, startLadder } from './engine/fpp'
import type { LoggedExercise } from './engine/types'
import { clearDraft } from './state/storage'
import { useSyncedState } from './state/sync'
import SetupView from './views/SetupView'
import TodayView from './views/TodayView'
import SettingsView from './views/SettingsView'
import HistoryView from './views/HistoryView'
import TrendsView from './views/TrendsView'
import LoginView from './views/LoginView'
import SyncBar from './components/SyncBar'
import TestDataBanner from './components/TestDataBanner'

type Tab = 'today' | 'trends' | 'history' | 'settings'

export default function App() {
  const {
    state,
    status,
    authed,
    conflict,
    lastSyncedAt,
    setState,
    login,
    logout,
    resolveConflict,
    syncNow,
    resetAll,
    testing,
    enableTestData,
    revertTestData,
  } = useSyncedState()
  const [tab, setTab] = useState<Tab>('today')

  if (!authed) return <LoginView onLogin={login} />

  if (status === 'loading' && !state) {
    return (
      <div className="setupwrap">
        <h1>Workout Tracker</h1>
        <p className="note">Loading your program…</p>
      </div>
    )
  }

  if (!state) return <SetupView onDone={setState} />

  const handleComplete = (logged: LoggedExercise[], acceptedIds: string[]) => {
    setState(completeDay(state, logged, acceptedIds))
    clearDraft()
    window.scrollTo(0, 0)
  }

  return (
    <>
      {testing && <TestDataBanner onRevert={revertTestData} />}

      <nav className="tabs">
        <span className="brand">
          <img src="/icon-512.png" alt="" />
          Workout Tracker
        </span>
        <button className={tab === 'today' ? 'active' : ''} onClick={() => setTab('today')}>
          Today
        </button>
        <button className={tab === 'trends' ? 'active' : ''} onClick={() => setTab('trends')}>
          Trends
        </button>
        <button className={tab === 'history' ? 'active' : ''} onClick={() => setTab('history')}>
          History
        </button>
        <button className={tab === 'settings' ? 'active' : ''} onClick={() => setTab('settings')}>
          Settings
        </button>
      </nav>

      {/* Phones get the mark alone, sharing this line with the sync status so it
          costs no height. Desktop carries the full lockup in the nav instead. */}
      <div className="topbar">
        <div className="brandmobile">
          <img src="/icon-512.png" alt="Workout Tracker" />
        </div>
        {!testing && <SyncBar status={status} lastSyncedAt={lastSyncedAt} onSync={() => void syncNow()} />}
      </div>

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
      {tab === 'trends' && <TrendsView state={state} />}
      {tab === 'history' && <HistoryView state={state} />}
      {tab === 'settings' && (
        <SettingsView
          state={state}
          onChange={setState}
          onReset={resetAll}
          onLogout={logout}
          testing={testing}
          onEnableTestData={enableTestData}
          onRevertTestData={revertTestData}
        />
      )}

      {conflict && (
        <div className="overlay">
          <div className="sheet">
            <h3>Changed on another device</h3>
            <div className="note">
              This program was updated somewhere else since this device loaded it. Keeping one copy
              discards the other — pick whichever is further along.
            </div>
            <div className="sheetnav">
              <button onClick={() => resolveConflict('server')}>Use the other device's</button>
              <button className="primary" onClick={() => resolveConflict('mine')}>
                Keep this device's
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
