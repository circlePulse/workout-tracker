import { useDialog } from './useDialog'

/**
 * Blocking confirmation in the app's own theme. Beyond looking native to the
 * app, this lets a destructive action spell out its consequences properly —
 * window.confirm gives you one unstyled line and an OK button.
 */
export default function ConfirmDialog({
  title,
  body,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  destructive = false,
  busy = false,
  onConfirm,
  onCancel,
}: {
  title: string
  body?: React.ReactNode
  confirmLabel?: string
  cancelLabel?: string
  destructive?: boolean
  busy?: boolean
  onConfirm: () => void
  onCancel: () => void
}) {
  const dialog = useDialog(() => !busy && onCancel())

  return (
    <div className="overlay" onClick={() => !busy && onCancel()}>
      <div className="sheet" role="alertdialog" aria-modal="true" aria-label={title} ref={dialog} tabIndex={-1} onClick={(e) => e.stopPropagation()}>
        <h3>{title}</h3>
        {body && <div className="note">{body}</div>}
        <div className="sheetnav">
          <button className="subtle" onClick={onCancel} disabled={busy}>
            {cancelLabel}
          </button>
          <button
            className={destructive ? 'primary danger' : 'primary'}
            onClick={onConfirm}
            disabled={busy}
            autoFocus
          >
            {busy ? 'Working…' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  )
}
