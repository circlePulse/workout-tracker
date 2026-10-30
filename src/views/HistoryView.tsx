import { accessoryDef, holdDef } from '../engine/program'
import { sessionTitle } from '../engine/engine'
import type { LoggedExercise, ProgramState } from '../engine/types'

function exerciseName(ex: LoggedExercise): string {
  if (ex.kind === 'barbell') return ex.id
  if (ex.kind === 'fpp') return 'Pull-ups'
  return accessoryDef(ex.id)?.name ?? holdDef(ex.id)?.name ?? ex.id
}

function summarize(ex: LoggedExercise): string {
  const done = ex.sets.filter((s) => s.done)
  if (done.length === 0) return `${exerciseName(ex)}: skipped`
  const first = done[0]
  if (first.seconds !== undefined) {
    return `${exerciseName(ex)}: ${done.map((s) => `${s.seconds}s`).join(', ')}`
  }
  return `${exerciseName(ex)}: ${done.map((s) => `${s.weight ? `${s.weight}×` : ''}${s.reps}`).join(', ')}`
}

export default function HistoryView({ state }: { state: ProgramState }) {
  const sessions = [...state.history].reverse()
  // Singles are written to their own log, stamped with the time of the session
  // they were done in, so that is how a session finds its own. Without this a
  // pull-ups-only day in singles mode showed as an empty card.
  const singlesAt = new Map<number, number>()
  for (const single of state.fppLog) singlesAt.set(single.ts, (singlesAt.get(single.ts) ?? 0) + 1)
  return (
    <>
      <div className="header">
        <h2>History</h2>
        <div className="pos">
          {state.history.length} session{state.history.length === 1 ? '' : 's'} · {state.fppLog.length} FPP singles
        </div>
      </div>
      {sessions.length === 0 && <div className="card note">No sessions logged yet.</div>}
      <div className="cardgrid">
      {sessions.map((s, i) => (
        <div className="card" key={sessions.length - i}>
          <div className="titlerow">
            <h3>
              {sessionTitle(s)} — Block {s.block} · M{s.month} · W{s.week}
            </h3>
            <span className="when">{new Date(s.ts).toLocaleDateString()}</span>
          </div>
          {(singlesAt.get(s.ts) ?? 0) > 0 && (
            <div className="histrow">
              Pull-ups: {singlesAt.get(s.ts)} greased single{singlesAt.get(s.ts) === 1 ? '' : 's'}
            </div>
          )}
          {s.exercises.map((ex, j) => (
            <div className="histrow" key={j}>
              {summarize(ex)}
            </div>
          ))}
        </div>
      ))}
      </div>
    </>
  )
}
