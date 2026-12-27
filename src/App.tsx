import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { completeDay, completePullUpsOnly, setEquipment } from './engine/engine'
import { graduateTo5RM, startLadder } from './engine/fpp'
import type { Acceptance, LoggedExercise } from './engine/types'
import { useSyncedState } from './state/sync'
import { accentById, applyAccent, applyPlain, applyWin98 } from './theme'
import { loadClassic, loadWin98, saveClassic, saveWin98 } from './state/storage'
import SetupView from './views/SetupView'
import TodayView from './views/TodayView'
import SettingsView from './views/SettingsView'
import HistoryView from './views/HistoryView'
import TrendsView from './views/TrendsView'
import LoginView from './views/LoginView'
import SyncBar from './components/SyncBar'
import TestDataBanner from './components/TestDataBanner'
import { useWide } from './components/useWide'
import type { Place } from './views/workout/useSession'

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
    retry,
    resetAll,
    testing,
    enableTestData,
    revertTestData,
  } = useSyncedState()
  const [tab, setTab] = useState<Tab>('today')

  // Set while Settings was opened from a card on Today, which is a detour in
  // the middle of a workout: it opens on My weights and offers the way back to
  // the same place on the page. The tab bar drops it, because that is just
  // going to Settings.
  const [detourFrom, setDetourFrom] = useState<number | null>(null)
  const returnTo = useRef<number | null>(null)
  const go = (next: Tab) => {
    setDetourFrom(null)
    setTab(next)
  }
  const openWeights = () => {
    setDetourFrom(window.scrollY)
    setTab('settings')
  }
  const backToWorkout = () => {
    returnTo.current = detourFrom
    go('today')
  }
  useLayoutEffect(() => {
    if (detourFrom !== null) window.scrollTo(0, 0)
    else if (returnTo.current !== null) {
      window.scrollTo(0, returnTo.current)
      returnTo.current = null
    }
  }, [detourFrom, tab])

  // The accent rides with the program, so it arrives with the first sync and
  // follows you between devices. Until then the stylesheet's own default holds.
  const accent = state?.accent
  useEffect(() => applyAccent(accent), [accent])
  const mark = accentById(accent).mark

  const plain = state?.plain ?? false
  useEffect(() => applyPlain(plain), [plain])

  // A costume, not part of the program: device-local, never synced, and kept
  // out of ProgramState entirely. Plain mode switches the stylesheet off, which
  // would take this with it, so the two are mutually exclusive in Settings.
  const [win98, setWin98] = useState(loadWin98)
  useEffect(() => {
    applyWin98(win98 && !plain)
    saveWin98(win98)
  }, [win98, plain])

  const [classic, setClassic] = useState(loadClassic)
  useEffect(() => saveClassic(classic), [classic])
  // Plain mode has no stylesheet to lay two bars out with, and Windows 98 is a
  // costume cut for cards, so both of them keep the cards.
  const cards = classic || plain || win98
  const wide = useWide()
  // Kept here so it outlives a trip to Settings in the middle of a workout.
  const [place, setPlace] = useState<Place | null>(null)

  if (!authed) return <LoginView onLogin={login} />

  if (status === 'loading' && !state) {
    return (
      <div className="setupwrap">
        <h1>Workout Tracker</h1>
        <p className="note">Loading your program…</p>
      </div>
    )
  }

  // Not Setup: a program that couldn't be fetched is not the same as not having
  // one, and setting up again here would end in replacing the real one.
  if (!state && status !== 'synced') {
    return (
      <div className="setupwrap">
        <h1>Workout Tracker</h1>
        <p className="note">Couldn’t reach the server, and there’s no copy of your program on this device.</p>
        <button className="primary" onClick={() => void retry()}>
          Try again
        </button>
      </div>
    )
  }

  if (!state) return <SetupView onDone={setState} />

  const handleComplete = (logged: LoggedExercise[], accepted: Acceptance) => {
    // completeDay clears the draft as part of logging the session.
    setState(completeDay(state, logged, accepted))
    window.scrollTo(0, 0)
  }

  const handlePullUpsOnly = (logged: LoggedExercise[], accepted: Acceptance) => {
    // Lifting stays where it is, so the same session is still on screen after.
    setState(completePullUpsOnly(state, logged, accepted))
    window.scrollTo(0, 0)
  }

  // On a phone the workout takes the whole screen and the sync line moves into
  // its menu, unless something is wrong with it.
  const fullScreen = tab === 'today' && !cards && !wide
  const syncBar = !testing && <SyncBar status={status} lastSyncedAt={lastSyncedAt} onSync={() => void syncNow()} />

  return (
    <>
      {testing && <TestDataBanner onRevert={revertTestData} />}

      <nav className="tabs">
        <span className="brand">
          <img src={mark} alt="" />
          Workout Tracker
        </span>
        <button className={tab === 'today' ? 'active' : ''} onClick={() => go('today')}>
          Today
        </button>
        <button className={tab === 'trends' ? 'active' : ''} onClick={() => go('trends')}>
          Trends
        </button>
        <button className={tab === 'history' ? 'active' : ''} onClick={() => go('history')}>
          History
        </button>
        <button className={tab === 'settings' ? 'active' : ''} onClick={() => go('settings')}>
          Settings
        </button>
      </nav>

      {/* Phones get the mark alone, sharing this line with the sync status so it
          costs no height. Desktop carries the full lockup in the nav instead. */}
      {(!fullScreen || status === 'offline' || status === 'error') && (
        <div className="topbar">
          <div className="brandmobile">
            <img src={mark} alt="Workout Tracker" />
          </div>
          {syncBar}
        </div>
      )}

      {tab === 'today' && (
        <TodayView
          classic={cards}
          wide={wide}
          place={place}
          onPlace={setPlace}
          syncBar={syncBar}
          state={state}
          onComplete={handleComplete}
          onPullUpsOnly={handlePullUpsOnly}
          onDraftChange={(draft) => setState({ ...state, draft })}
          onStateChange={setState}
          onEditWeights={openWeights}
          fpp={{
            onGraduate: () => setState(graduateTo5RM(state)),
            onRetest: (max) => setState(startLadder(state, max)),
          }}
        />
      )}
      {tab === 'trends' && <TrendsView state={state} />}
      {tab === 'history' && <HistoryView state={state} />}
      {tab === 'settings' && (
        <SettingsView
          // Test data is another program, so nothing half-typed carries over to it or back.
          key={testing ? 'test' : 'mine'}
          state={state}
          onChange={setState}
          onEquipment={(equipment) => {
            setState(setEquipment(state, equipment))
            if (detourFrom !== null) backToWorkout()
          }}
          onBackToWorkout={detourFrom !== null ? backToWorkout : undefined}
          onReset={resetAll}
          onLogout={logout}
          testing={testing}
          onEnableTestData={enableTestData}
          onRevertTestData={revertTestData}
          win98={win98}
          onWin98={setWin98}
          classic={classic}
          onClassic={setClassic}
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
