import { useWakeLock } from '../components/useWakeLock'
import type { Acceptance, LoggedExercise, ProgramState, SessionDraft } from '../engine/types'
import ClassicToday from './classic/ClassicToday'
import Workout from './workout/Workout'
import type { Place } from './workout/useSession'

/** Takes back finishing a day, with every tick and everything it changed. */
export interface Reopen {
  title: string
  undo: () => void
}

/** What either workout screen is given. */
export interface TodayProps {
  state: ProgramState
  onComplete: (logged: LoggedExercise[], accepted: Acceptance) => void
  /** Logs the pull-ups alone and leaves the lifting session where it is. */
  onPullUpsOnly: (logged: LoggedExercise[], accepted: Acceptance) => void
  /** The day that was just finished, until something is ticked in the next one. */
  reopen: Reopen | null
  onDraftChange: (draft: SessionDraft) => void
  onStateChange: (s: ProgramState) => void
  /** Leaves for My weights in Settings, to come back to where you were. */
  onEditWeights: () => void
  fpp: {
    onGraduate: () => void
    onRetest: (max: number) => void
  }
}

/** What the workout screen takes over from the app's own bars. */
export interface Bars {
  /** How syncing is going, for the phone's menu. */
  sync: React.ReactNode
  /** The phone's warning, which sits between the lifts and the bottom bar. */
  trouble: React.ReactNode
  /** Where the computer's bar keeps the day's title and buttons. */
  barSlot: HTMLElement | null
  /** The phone's menu holds the way to the other tabs during a workout. */
  onGo: (tab: 'progress' | 'settings') => void
}

/**
 * Today, on whichever screen was chosen. Both read and write the same draft, so
 * they can be swapped halfway through a workout.
 */
export default function TodayView({
  classic,
  wide,
  place,
  onPlace,
  sync,
  trouble,
  barSlot,
  onGo,
  ...props
}: TodayProps & {
  classic: boolean
  wide: boolean
  place: Place | null
  onPlace: (p: Place) => void
} & Bars) {
  // This view is mounted only while the Today tab is showing, so the screen
  // stays awake for exactly as long as the workout is in front of you.
  useWakeLock()
  if (classic) return <ClassicToday {...props} />
  return <Workout {...props} wide={wide} place={place} onPlace={onPlace} sync={sync} trouble={trouble} barSlot={barSlot} onGo={onGo} />
}
