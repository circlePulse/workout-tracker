import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { completeDay, completePullUpsOnly, getPrescription } from './engine/engine'
import { graduateTo5RM, startLadder } from './engine/fpp'
import type { Acceptance, LoggedExercise, ProgramState } from './engine/types'
import { useSyncedState } from './state/sync'
import { accentById, applyAccent, applyPlain, applyWin98 } from './theme'
import { loadClassic, loadWin98, saveClassic, saveWin98 } from './state/storage'
import SetupView from './views/SetupView'
import TodayView from './views/TodayView'
import SettingsView from './views/settings/SettingsView'
import ProgressView from './views/progress/ProgressView'
import LoginView from './views/LoginView'
import ConflictDialog from './components/ConflictDialog'
import SyncBar from './components/SyncBar'
import TestDataBanner from './components/TestDataBanner'
import { useWide } from './components/useWide'
import type { Place } from './views/workout/useSession'

type Tab = 'today' | 'progress' | 'settings'

export default function App() {
  const {
    state,
    realState,
    status,
    authed,
    conflict,
    lastSyncedAt,
    notKept,
    hasUnsent,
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
  // The program either side of finishing a day, so a finish can be taken back.
  const [finished, setFinished] = useState<{ title: string; before: ProgramState; after: ProgramState } | null>(null)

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

  const finishWith = (after: ProgramState) => {
    setFinished({ title: getPrescription(state).title, before: state, after })
    setState(after)
  }
  // Offered only while nothing has changed since, so taking it back can't also
  // take back a tick, an edit, or something that came in from another device.
  const reopen =
    finished?.after === state
      ? {
          title: finished.title,
          undo: () => {
            setState(finished.before)
            setFinished(null)
          },
        }
      : null

  const handleComplete = (logged: LoggedExercise[], accepted: Acceptance) => {
    // completeDay clears the draft as part of logging the session.
    finishWith(completeDay(state, logged, accepted))
    window.scrollTo(0, 0)
  }

  const handlePullUpsOnly = (logged: LoggedExercise[], accepted: Acceptance) => {
    // Lifting stays where it is, so the same session is still on screen after.
    finishWith(completePullUpsOnly(state, logged, accepted))
    window.scrollTo(0, 0)
  }

  // On a phone the workout takes the whole screen and the sync line moves into
  // its menu, unless something is wrong with it.
  const fullScreen = tab === 'today' && !cards && !wide
  const syncBar = !testing && <SyncBar status={status} lastSyncedAt={lastSyncedAt} notKept={notKept} onSync={() => void syncNow()} />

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
        <button className={tab === 'progress' ? 'active' : ''} onClick={() => go('progress')}>
          Progress
        </button>
        <button className={tab === 'settings' ? 'active' : ''} onClick={() => go('settings')}>
          Settings
        </button>
      </nav>

      {/* Phones get the mark alone, sharing this line with the sync status so it
          costs no height. Desktop carries the full lockup in the nav instead. */}
      {(!fullScreen || status === 'offline' || status === 'error' || notKept) && (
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
          reopen={reopen}
          onDraftChange={(draft) => setState({ ...state, draft })}
          onStateChange={setState}
          onEditWeights={openWeights}
          fpp={{
            onGraduate: () => setState(graduateTo5RM(state)),
            onRetest: (max) => setState(startLadder(state, max)),
          }}
        />
      )}
      {tab === 'progress' && <ProgressView key={testing ? 'test' : 'mine'} state={state} wide={wide} />}
      {tab === 'settings' && (
        <SettingsView
          // Test data is another program, so what was open in one means nothing in the other.
          key={testing ? 'test' : 'mine'}
          state={state}
          onChange={setState}
          wide={wide}
          onBackToWorkout={detourFrom !== null ? backToWorkout : undefined}
          onReset={resetAll}
          onLogout={logout}
          hasUnsent={hasUnsent}
          testing={testing}
          onEnableTestData={enableTestData}
          onRevertTestData={revertTestData}
          win98={win98}
          onWin98={setWin98}
          classic={classic}
          onClassic={setClassic}
        />
      )}

      {conflict && realState && (
        <ConflictDialog mine={realState} server={conflict.serverState} onChoose={resolveConflict} />
      )}
    </>
  )
}
