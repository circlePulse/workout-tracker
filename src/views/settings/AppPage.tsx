import { useRef, useState } from 'react'
import ConfirmDialog from '../../components/ConfirmDialog'
import type { ProgramState } from '../../engine/types'
import { describeCopy } from '../../state/importCheck'
import { exportJson, importJson } from '../../state/storage'
import { ACCENTS } from '../../theme'
import { Choices, Row, Section } from './controls'
import type { AppProps, PageProps } from './SettingsView'

type Look = 'new' | 'classic' | 'win98' | 'plain'
type Asking = { ask: 'import'; program: ProgramState } | { ask: 'sign-out' | 'erase' } | { ask: 'notice'; text: string }

export function AppPage({
  state,
  save,
  patch,
  wide,
  classic,
  onClassic,
  win98,
  onWin98,
  testing,
  onEnableTestData,
  onRevertTestData,
  hasUnsent,
  onLogout,
  onReset,
}: PageProps & AppProps) {
  const file = useRef<HTMLInputElement>(null)
  const [asking, setAsking] = useState<Asking | null>(null)
  const [erasing, setErasing] = useState(false)
  const close = () => setAsking(null)
  const notice = (text: string) => setAsking({ ask: 'notice', text })

  // One question, though it is kept in three places: plain mode travels with the
  // program, and the other two belong to this device.
  const look: Look = state.plain ? 'plain' : win98 ? 'win98' : classic ? 'classic' : 'new'
  const setLook = (next: Look) => {
    onWin98(next === 'win98')
    onClassic(next === 'classic')
    if ((state.plain ?? false) !== (next === 'plain')) patch((s) => (s.plain = next === 'plain'))
  }

  return (
    <>
      <div>
        <Section title="Colour">
          <Choices
            label="Colour"
            value={state.accent ?? 'signal'}
            options={ACCENTS.map((a) => ({ value: a.id, label: { signal: 'Red', safety: 'Orange', amber: 'Yellow' }[a.id], color: a.hex }))}
            onChange={(id) => patch((s) => (s.accent = id))}
          />
        </Section>
        <Section title="Look">
          <Choices
            label="Look"
            value={look}
            options={[
              { value: 'new', label: 'Standard' },
              { value: 'classic', label: 'Classic workout screen', note: 'The cards from before, without supersets' },
              { value: 'win98', label: 'Windows 98', note: 'Uses the classic workout screen' },
              { value: 'plain', label: 'Plain', note: 'No styling at all, on every device' },
            ]}
            onChange={setLook}
          />
        </Section>
      </div>
      <div>
        <Section title="Your data">
          <div className="wk-card">
            <Row name="Back up" note="Saves everything to a file">
              <button onClick={() => exportJson(state)}>Save a copy</button>
            </Row>
            <Row name="Restore" note="Replaces everything with a backup">
              <button
                onClick={() =>
                  testing
                    ? notice('Go back to your own data before restoring, or the backup would only replace the sample data.')
                    : file.current?.click()
                }
              >
                Choose a file
              </button>
            </Row>
            <Row name="Sample data" note={testing ? 'Your own program is safe and unchanged' : 'Six weeks of made-up workouts to look around in. Yours is kept'}>
              <button onClick={testing ? onRevertTestData : onEnableTestData}>{testing ? 'Back to mine' : 'Try it'}</button>
            </Row>
            <Row name="Sign out" note="On this device">
              <button onClick={() => (hasUnsent() ? setAsking({ ask: 'sign-out' }) : onLogout())}>Sign out</button>
            </Row>
            <Row name="Erase everything" note="On every device">
              <button
                onClick={() =>
                  testing ? notice('Go back to your own data first. Sample data can’t erase your program.') : setAsking({ ask: 'erase' })
                }
              >
                Erase
              </button>
            </Row>
          </div>
        </Section>
      </div>
      <input
        ref={file}
        type="file"
        accept="application/json"
        style={{ display: 'none' }}
        onChange={async (e) => {
          const picked = e.target.files?.[0]
          if (!picked) return
          try {
            setAsking({ ask: 'import', program: await importJson(picked) })
          } catch (err) {
            notice(`Nothing was restored. ${err instanceof Error ? err.message : String(err)}`)
          } finally {
            e.target.value = ''
          }
        }}
      />

      {asking && (
        <div className={`wk wk-over${wide ? ' wide' : ''}`}>
          {asking.ask === 'import' && (
            <ConfirmDialog
              title="Replace your program?"
              destructive
              confirmLabel="Replace it"
              body={
                <>
                  <p>
                    <b>The backup:</b> {describeCopy(asking.program)}
                  </p>
                  <p>
                    <b>What you have now:</b> {describeCopy(state)}
                  </p>
                  <p>
                    The backup replaces your program and history on every device. Save a copy of what you have now first if
                    there’s any doubt.
                  </p>
                </>
              }
              onCancel={close}
              onConfirm={() => {
                save(asking.program)
                close()
              }}
            />
          )}
          {asking.ask === 'sign-out' && (
            <ConfirmDialog
              title="Sign out and lose changes?"
              destructive
              confirmLabel="Sign out anyway"
              body="Some changes on this device haven’t reached the server yet. Signing out deletes them. To keep them, wait until it says Synced."
              onCancel={close}
              onConfirm={onLogout}
            />
          )}
          {asking.ask === 'erase' && (
            <ConfirmDialog
              title="Erase everything?"
              destructive
              busy={erasing}
              confirmLabel="Erase everything"
              body={
                <>
                  This deletes your program and every workout <b>on every device</b>. It can’t be undone. Save a copy first if
                  there’s any doubt.
                </>
              }
              onCancel={close}
              onConfirm={async () => {
                setErasing(true)
                const ok = await onReset()
                setErasing(false)
                if (ok) close()
                else notice('Couldn’t reach the server, so nothing was erased. Try again when you’re back online.')
              }}
            />
          )}
          {asking.ask === 'notice' && (
            <ConfirmDialog title="Your data" body={asking.text} confirmLabel="OK" cancelLabel="Close" onConfirm={close} onCancel={close} />
          )}
        </div>
      )}
    </>
  )
}
