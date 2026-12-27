import { describeCopy, furtherAlong } from '../state/importCheck'
import type { ProgramState } from '../engine/types'
import { useDialog } from './useDialog'

/**
 * Two devices changed the program and one copy has to go. It says what is in
 * each, and only recommends the one with more sessions in it: it used to
 * highlight this device's copy every time, whatever that would erase.
 */
export default function ConflictDialog({
  mine,
  server,
  onChoose,
}: {
  mine: ProgramState
  server: ProgramState | null
  onChoose: (choice: 'server' | 'mine') => void
}) {
  const better = furtherAlong(mine, server)
  // No Escape: one of the two has to be chosen.
  const dialog = useDialog()
  const title = server ? 'Changed on another device' : 'Erased on another device'
  return (
    <div className="overlay">
      <div className="sheet" role="alertdialog" aria-modal="true" aria-label={title} ref={dialog} tabIndex={-1}>
        <h3>{title}</h3>
        <div className="note">
          <p>
            <b>This device:</b> {describeCopy(mine)}
          </p>
          <p>
            <b>{server ? 'The other device' : 'The server'}:</b> {describeCopy(server)}
          </p>
          <p>Keeping one copy discards the other.</p>
        </div>
        <div className="sheetnav">
          <button className={better === 'server' ? 'primary' : undefined} onClick={() => onChoose('server')}>
            {server ? "Use the other device's" : 'Erase it here too'}
          </button>
          <button className={better === 'mine' ? 'primary' : undefined} onClick={() => onChoose('mine')}>
            {"Keep this device's"}
          </button>
        </div>
      </div>
    </div>
  )
}
