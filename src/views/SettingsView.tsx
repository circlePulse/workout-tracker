import { useEffect, useMemo, useRef, useState } from 'react'
import {
  allWeightFields,
  applyPendingNow,
  cancelPending,
  describeDue,
  pendingNotesFor,
  readWeight,
  s1LiftsOf,
  writeWeight,
} from '../engine/engine'
import { s1StepOf } from '../engine/progression'
import { FPP_MAX_SUPPORTED, FPP_MIN_MAX, cyclesDone, setFppMode, startLadder } from '../engine/fpp'
import NumField from '../components/NumField'
import { BackIcon, CheckIcon, PencilIcon } from '../components/Icons'
import PendingChangeDialog from './PendingChangeDialog'
import WeightsCard from './WeightsCard'
import ConfirmDialog from '../components/ConfirmDialog'
import { useFormFields } from '../components/useFormFields'
import { ACTIVE_ACCESSORIES, DAY_SEQUENCE, HOLDS } from '../engine/program'
import type { DayLabel, Equipment, ProgramState } from '../engine/types'
import { describeCopy } from '../state/importCheck'
import { exportJson, importJson } from '../state/storage'
import { ACCENTS } from '../theme'
import { stage, unstage, withEdits, type Edit, type StagedEdits } from './stagedEdits'

/** The cards that save on a button of their own. */
type Card = 'Barbell weights' | 'Accessories' | 'Timed holds'

export default function SettingsView({
  state,
  onChange,
  onEquipment,
  onBackToWorkout,
  onReset,
  onLogout,
  hasUnsent,
  testing,
  onEnableTestData,
  onRevertTestData,
  win98,
  onWin98,
  classic,
  onClassic,
}: {
  state: ProgramState
  onChange: (s: ProgramState) => void
  onEquipment: (equipment: Equipment) => void
  /** Present only when a card on Today sent you here for My weights. */
  onBackToWorkout?: () => void
  onReset: () => Promise<boolean>
  onLogout: () => void
  /** Whether this device holds changes the server hasn't got. */
  hasUnsent: () => boolean
  testing: boolean
  onEnableTestData: () => void
  onRevertTestData: () => void
  win98: boolean
  onWin98: (on: boolean) => void
  /** The workout screen from before Two bars and Whole day. */
  classic: boolean
  onClassic: (on: boolean) => void
}) {
  const fileRef = useRef<HTMLInputElement>(null)
  const [confirmingReset, setConfirmingReset] = useState(false)
  const [confirmingLogout, setConfirmingLogout] = useState(false)
  const [importing, setImporting] = useState<ProgramState | null>(null)
  const [editingPending, setEditingPending] = useState<string | null>(null)
  const [saved, setSaved] = useState<string | null>(null)
  const savedTimer = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(savedTimer.current), [])
  const [resetting, setResetting] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [weightsDirty, setWeightsDirty] = useState(false)
  const fields = useFormFields()
  const s1Lifts = new Set(s1LiftsOf(state.block))

  // Number-heavy cards stage their edits and commit on their own button, so a
  // half-typed weight is never saved and a cleared box can stay cleared.
  const [staged, setStaged] = useState<StagedEdits>({})
  const draft = useMemo(() => withEdits(state, staged), [state, staged])

  const edit = (card: Card, id: string, fn: Edit) => setStaged((e) => stage(e, card, id, fn))

  const num = (id: string, stored: number | undefined) => (fields.isBlank(id) ? undefined : stored)
  const onNum =
    (card: Card, id: string, apply: (s: ProgramState, v: number) => void) => (v: number | undefined) => {
      fields.markBlank(id, v === undefined)
      if (v !== undefined) edit(card, id, (s) => apply(s, v))
      else setStaged((e) => unstage(e, card, id))
    }

  /** Commits one card's edits, refusing when a required box was left empty. */
  const commit = (label: Card, boxes: string[], required: string[]) => {
    const offenders = required.filter(fields.isBlank)
    if (!fields.validate(offenders)) {
      setNotice(`${label} not saved — ${offenders.length === 1 ? 'a field is' : `${offenders.length} fields are`} empty.`)
      return
    }
    onChange(withEdits(state, staged, label))
    setStaged((e) => ({ ...e, [label]: {} }))
    // A box left empty where that's allowed goes back to what is stored.
    for (const id of boxes) fields.markBlank(id, false)
    // Saving leaves every box reading what it already read, so say so.
    setSaved(label)
    window.clearTimeout(savedTimer.current)
    savedTimer.current = window.setTimeout(() => setSaved(null), 1600)
  }

  /**
   * The button for a card that stages its edits. Confirms in place rather than
   * with a toast — the thing you pressed is the thing that answers.
   */
  const updateButton = (label: Card, boxes: string[], required: string[], text: string) => (
    <button
      className={`updatebtn${saved === label ? ' saved' : ''}`}
      onClick={() => commit(label, boxes, required)}
    >
      {saved === label ? (
        <>
          Saved <CheckIcon size={12} />
        </>
      ) : (
        text
      )}
    </button>
  )

  const patch = (fn: (s: ProgramState) => void) => {
    const next = structuredClone(state)
    fn(next)
    onChange(next)
  }

  // An empty box leaves the stored value where it is. Substituting a default
  // per keystroke is what made these fields snap back while you were typing.
  const keep = (v: number | undefined, fn: (s: ProgramState) => void) => {
    if (v !== undefined) patch(fn)
  }

  /**
   * Changes you queued by hand against this movement. The program's own
   * progressions are left out — they are the normal run of things, and marking
   * every one of them would bury the number you actually changed.
   */
  const pendingNote = (target: 'barbell' | 'accessory' | 'hold', id: string) => {
    const notes = pendingNotesFor(state, target, id)
    if (notes.length === 0) return null
    return (
      <div className="rowpending">
        {notes.map((n) => (
          <button
            className="pendingchip"
            key={n.change.id}
            title={`${n.change.label} — tap to change or discard`}
            onClick={() => setEditingPending(n.change.id)}
          >
            <PencilIcon size={11} />
            <b>{n.what}</b>
            <span className="pendingwhen">{n.when}</span>
          </button>
        ))}
      </div>
    )
  }

  return (
    <>
      {onBackToWorkout && (
        <button className="backlink" onClick={onBackToWorkout}>
          <BackIcon /> {weightsDirty ? 'Back without saving' : 'Back to workout'}
        </button>
      )}
      <div className="header">
        <h2>Settings</h2>
      </div>

      <div className="cardgrid wide">
      {/* First, because it is the one card here a workout sends you to. */}
      <WeightsCard equipment={state.equipment} onSave={onEquipment} onDirty={setWeightsDirty} />

      <div className="card">
        <h3>Program position</h3>
        <div className="note">
          The program only moves when you complete a day — edit here only to correct mistakes.
        </div>
        <div className="settingsrow">
          <span>Block</span>
          <div className="fields">
            <select value={state.block} onChange={(e) => patch((s) => (s.block = e.target.value as 'A' | 'B'))}>
              <option value="A">A — OHP/Rows/DL</option>
              <option value="B">B — Bench/Squat</option>
            </select>
          </div>
        </div>
        <div className="settingsrow">
          <span>Month / Week / Day</span>
          <div className="fields">
            <select value={state.month} onChange={(e) => patch((s) => (s.month = Number(e.target.value)))}>
              {[1, 2, 3, 4].map((m) => (
                <option key={m} value={m}>
                  M{m}
                </option>
              ))}
            </select>
            <select value={state.week} onChange={(e) => patch((s) => (s.week = Number(e.target.value)))}>
              {[1, 2, 3, 4].map((w) => (
                <option key={w} value={w}>
                  W{w}
                </option>
              ))}
            </select>
            <select value={state.dayIx} onChange={(e) => patch((s) => (s.dayIx = Number(e.target.value)))}>
              {DAY_SEQUENCE.map((d: DayLabel, i: number) => (
                <option key={d} value={i}>
                  Day {i + 1}
                </option>
              ))}
            </select>
          </div>
        </div>
        <label className="plainrow">
          <input
            type="checkbox"
            checked={state.mainPaused ?? false}
            onChange={(e) => patch((s) => (s.mainPaused = e.target.checked))}
          />
          <span>
            Pause progression
            <span className="note">
              Days still come round in order, but the week never turns over — the S1 wave stays on
              Week {state.week}, and no rep pushes, threshold bumps, hold increases or monthly bumps
              are offered. Hold streaks wait where they are. Saving a weight you actually lifted is
              still offered, and changes you have already scheduled still land.
            </span>
          </span>
        </label>
      </div>

      <div className="card">
        <h3>Barbell weights</h3>
        <div className="note">
          S1 base = Week 1 weight of the current month's wave, which climbs each week by the jump
          shown. A month with every rep made offers a raise for S1 and S2. Maintenance stays put.
        </div>
        {allWeightFields().map(({ exercise, fields: weightFields }) => (
          <div className="settingsrow" key={exercise}>
            <span>
              {exercise}
              {s1Lifts.has(exercise) ? ' ★' : ''}
              {!!draft.barbell[exercise]?.s1Base && (
                <div className="note">+{s1StepOf(draft.barbell[exercise])} lb a week</div>
              )}
            </span>
            <div className="fields">
              {weightFields.map((field) => (
                <NumField
                  key={field.label}
                  label={field.label}
                  value={readWeight(draft, exercise, field)}
                  onChange={(v) => edit('Barbell weights', `${exercise}:${field.label}`, (s) => writeWeight(s, exercise, field, v))}
                />
              ))}
            </div>
            {pendingNote('barbell', exercise)}
          </div>
        ))}
        {updateButton('Barbell weights', [], [], 'Update barbell weights')}
        <div className="note">
          ★ = S1 lift in the active block. A ×N field is a weight for that rep scheme specifically —
          the program runs some lifts at two schemes in the same role, and a heavy triple isn't the
          same load as a set of eights.
        </div>
      </div>

      <div className="card">
        <h3>Accessories</h3>
        <div className="note">
          Top reps = current top-set target. On hitting the threshold, weight increases by the
          increment and reps reset automatically. <b>Hold wt</b> stops that jump being offered when
          you have no heavier pair — reps keep climbing past the threshold instead, and the jump
          comes back the moment you clear it.
        </div>
        {ACTIVE_ACCESSORIES.map((a) => (
          <div className="settingsrow" key={a.id}>
            <span>{a.name}</span>
            <div className="fields">
              <NumField
                label="Weight"
                value={num(`acc-w-${a.id}`, draft.accessories[a.id]?.weight)}
                invalid={fields.isInvalid(`acc-w-${a.id}`)}
                onChange={onNum('Accessories', `acc-w-${a.id}`, (s, v) => (s.accessories[a.id].weight = v))}
              />
              <NumField
                label={`Top reps (→${a.threshold})`}
                value={num(`acc-r-${a.id}`, draft.accessories[a.id]?.topReps)}
                invalid={fields.isInvalid(`acc-r-${a.id}`)}
                onChange={onNum('Accessories', `acc-r-${a.id}`, (s, v) => (s.accessories[a.id].topReps = v))}
              />
              <NumField
                label="Incr"
                value={num(`acc-i-${a.id}`, draft.accessories[a.id]?.increment)}
                invalid={fields.isInvalid(`acc-i-${a.id}`)}
                onChange={onNum('Accessories', `acc-i-${a.id}`, (s, v) => (s.accessories[a.id].increment = v))}
              />
              <label className="holdfield" title="Keep adding reps, stop adding weight">
                Hold wt
                <input
                  type="checkbox"
                  checked={draft.accessories[a.id]?.holdWeight ?? false}
                  onChange={(e) => {
                    const on = e.target.checked
                    edit('Accessories', `acc-h-${a.id}`, (s) => (s.accessories[a.id].holdWeight = on))
                  }}
                />
              </label>
            </div>
            {pendingNote('accessory', a.id)}
          </div>
        ))}
        {updateButton(
          'Accessories',
          ACTIVE_ACCESSORIES.flatMap((a) => [`acc-w-${a.id}`, `acc-r-${a.id}`, `acc-i-${a.id}`]),
          ACTIVE_ACCESSORIES.map((a) => `acc-r-${a.id}`),
          'Update accessories',
        )}
      </div>

      <div className="card">
        <h3>Timed holds</h3>
        <div className="note">Top set seconds; sets 2–4 drop 5s each. 2 clean sessions → +5s automatically.</div>
        {HOLDS.map((h) => (
          <div className="settingsrow" key={h.id}>
            <span>{h.name}</span>
            <div className="fields">
              <NumField
                label="Top set (s)"
                value={num(`hold-t-${h.id}`, draft.holds[h.id]?.topSeconds)}
                invalid={fields.isInvalid(`hold-t-${h.id}`)}
                onChange={onNum('Timed holds', `hold-t-${h.id}`, (s, v) => (s.holds[h.id].topSeconds = v))}
              />
              <NumField
                label="Streak"
                value={num(`hold-s-${h.id}`, draft.holds[h.id]?.cleanStreak)}
                invalid={fields.isInvalid(`hold-s-${h.id}`)}
                onChange={onNum('Timed holds', `hold-s-${h.id}`, (s, v) => (s.holds[h.id].cleanStreak = v))}
              />
            </div>
            {pendingNote('hold', h.id)}
          </div>
        ))}
        {updateButton(
          'Timed holds',
          HOLDS.flatMap((h) => [`hold-t-${h.id}`, `hold-s-${h.id}`]),
          HOLDS.map((h) => `hold-t-${h.id}`),
          'Update timed holds',
        )}
      </div>

      <div className="card">
        <h3>Workout screen</h3>
        <div className="weightsbar" role="group" aria-label="Workout screen">
          <button className="chip" aria-pressed={!classic} onClick={() => onClassic(false)}>
            New
          </button>
          <button className="chip" aria-pressed={classic} onClick={() => onClassic(true)}>
            Classic
          </button>
        </div>
        <div className="note">
          New is Two bars on a phone and Whole day on a computer. Classic is the cards from before,
          without supersets. Switching keeps every set you've ticked, and it's for this device only.
          {(state.plain || win98) && ` ${win98 ? 'Windows 98' : 'Plain mode'} always uses Classic.`}
        </div>
      </div>

      <div className="card">
        <h3>Accent</h3>
        <div className="note">
          Applies everywhere the app uses colour, and follows you to your other devices.
        </div>
        <div className="accentpicker">
          {ACCENTS.map((a) => {
            const on = (state.accent ?? 'signal') === a.id
            return (
              <button
                key={a.id}
                className={`accentopt${on ? ' on' : ''}`}
                aria-pressed={on}
                onClick={() => patch((s) => (s.accent = a.id))}
              >
                <span className="accentswatch" style={{ background: a.hex }}>
                  <span style={{ background: a.onAccent }} />
                </span>
                <span className="accentname">{a.name}</span>
                <span className="note">{a.note}</span>
              </button>
            )
          })}
        </div>
        <label className="plainrow">
          <input
            type="checkbox"
            checked={state.plain ?? false}
            onChange={(e) => {
              if (e.target.checked) onWin98(false)
              patch((s) => (s.plain = e.target.checked))
            }}
          />
          <span>
            Plain mode
            <span className="note">
              Turns the stylesheet off and hands the page to the browser. Everything still
              works; nothing is arranged.
            </span>
          </span>
        </label>
        <label className="plainrow">
          <input
            type="checkbox"
            checked={win98}
            onChange={(e) => {
              // Plain mode switches the stylesheet off, which would take this
              // with it, so only one costume at a time.
              if (e.target.checked) patch((s) => (s.plain = false))
              onWin98(e.target.checked)
            }}
          />
          <span>
            Windows 98
            <span className="note">
              Silver, bevelled and on a teal desktop. Stays on this device — it isn't part of
              the program, so it doesn't follow you around.
            </span>
          </span>
        </label>
      </div>

      {(state.pending ?? []).length > 0 && (
        <div className="card">
          <h3>Scheduled changes</h3>
          <div className="note">
            Suggestions you accepted for later. Until one lands the program runs on its old
            numbers, exactly as it does now.
          </div>
          {(state.pending ?? []).map((c) => (
            <div className="pendingrow" key={c.id}>
              <span>{c.label}</span>
              <div className="cardactions">
                <span className="whendue">{describeDue(c.due)}</span>
                <button onClick={() => onChange(applyPendingNow(state, c.id))}>Apply now</button>
                <button onClick={() => onChange(cancelPending(state, c.id))}>Discard</button>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="card">
        <h3>Pull-ups (FPP)</h3>
        <div className="note">
          Two modes: greased singles (spread through the day, never to failure) or the
          Fighter Pull-up ladder, whose first rung is an all-out set. Switch whenever you want; each
          mode keeps its own place.
        </div>
        <div className="settingsrow">
          <span>Mode</span>
          <div className="fields">
            <select
              value={state.fpp.mode}
              onChange={(e) => onChange(setFppMode(state, e.target.value as 'singles' | 'ladder'))}
            >
              <option value="singles">Greased singles</option>
              <option value="ladder">Fighter Pull-up ladder</option>
            </select>
          </div>
        </div>
        <label className="plainrow">
          <input
            type="checkbox"
            checked={state.fpp.paused ?? false}
            onChange={(e) => patch((s) => (s.fpp.paused = e.target.checked))}
          />
          <span>
            Pause the ladder
            <span className="note">
              Holds the ladder on the day it is on — finishing a session neither moves it on nor
              backs it off. Ladder rest days still pass. Greased singles have no progression of
              their own, so this only matters on the ladder. Separate from the main program.
            </span>
          </span>
        </label>
        {state.fpp.mode === 'singles' ? (
          <div className="settingsrow">
            <span>Daily singles goal</span>
            <div className="fields">
              <NumField label="Goal" value={state.fpp.goal} onChange={(v) => keep(v, (s) => (s.fpp.goal = v!))} />
            </div>
          </div>
        ) : (
          <>
            <div className="settingsrow">
              <span>
                Tested max (reps in a row)
                {state.fpp.table && (
                  <div className="note">
                    Running {state.fpp.table} · Day {state.fpp.day} · {cyclesDone(state.fpp)} cycle
                    {cyclesDone(state.fpp) === 1 ? '' : 's'} done
                  </div>
                )}
              </span>
              <div className="fields">
                <NumField
                  label={`Max ${FPP_MIN_MAX}–${FPP_MAX_SUPPORTED}`}
                  value={state.fpp.max}
                  onChange={(v) => {
                    if (v !== undefined && v >= FPP_MIN_MAX) onChange(startLadder(state, v))
                  }}
                />
              </div>
            </div>
            <div className="note">
              Changing the max reprograms from the first day your max tops a ladder — max 6 starts at
              Day 7, max 8 at Day 19, exactly as the document specifies.
            </div>
            <div className="settingsrow">
              <span>Position in table</span>
              <div className="fields">
                <NumField label="Day" value={state.fpp.day} onChange={(v) => keep(v, (s) => (s.fpp.day = v!))} />
                <NumField
                  label="Run began"
                  value={state.fpp.startDay}
                  onChange={(v) => keep(v, (s) => (s.fpp.startDay = v!))}
                />
              </div>
            </div>
          </>
        )}
      </div>

      <div className="card">
        <h3>Data</h3>
        <div className="cardactions">
          <button onClick={() => exportJson(state)}>Export JSON</button>
          <button
            onClick={() =>
              testing
                ? setNotice('Revert to your own data before importing, or the backup would only replace the test data.')
                : fileRef.current?.click()
            }
          >
            Import JSON
          </button>
          <button
            className="subtle"
            onClick={() =>
              testing
                ? setNotice('Revert to your own data before resetting — a sandbox should not be able to erase your program.')
                : setConfirmingReset(true)
            }
          >
            Reset app
          </button>
          <button className="subtle" onClick={() => (hasUnsent() ? setConfirmingLogout(true) : onLogout())}>
            Sign out
          </button>
        </div>
        <div className="note">
          Your program lives on the server; this device keeps a copy so it works offline. Signing out
          clears the local copy only.
        </div>
        <input
          ref={fileRef}
          type="file"
          accept="application/json"
          style={{ display: 'none' }}
          onChange={async (e) => {
            const file = e.target.files?.[0]
            if (!file) return
            try {
              setImporting(await importJson(file))
            } catch (err) {
              setNotice(`Nothing was imported. ${err instanceof Error ? err.message : String(err)}`)
            } finally {
              e.target.value = ''
            }
          }}
        />
      </div>

      <div className="card">
        <h3>Test data</h3>
        <div className="note">
          Swaps the whole app over to a generated sample program — six weeks of logged sessions, so
          the charts and progressions have something to show. Your real program stays on the server
          untouched, and nothing you do while testing is saved or synced.
        </div>
        <div className="cardactions">
          {testing ? (
            <button className="updatebtn" onClick={onRevertTestData}>
              Revert to my data
            </button>
          ) : (
            <button onClick={onEnableTestData}>Temporarily override with test data</button>
          )}
        </div>
        {testing && (
          <div className="note">
            Currently showing test data. Reverting discards it and brings your own program back.
          </div>
        )}
      </div>
      </div>

      {editingPending &&
        (() => {
          const change = (state.pending ?? []).find((c) => c.id === editingPending)
          if (!change) return null
          return (
            <PendingChangeDialog
              state={state}
              change={change}
              onChange={onChange}
              onClose={() => setEditingPending(null)}
            />
          )
        })()}

      {confirmingReset && (
        <ConfirmDialog
          title="Erase everything?"
          destructive
          busy={resetting}
          confirmLabel="Erase everything"
          body={
            <>
              This deletes your program and all logged history <b>from the server as well as this
              device</b>, so it goes on every device you use. It cannot be undone. Export your data
              first if there's any doubt.
            </>
          }
          onCancel={() => setConfirmingReset(false)}
          onConfirm={async () => {
            setResetting(true)
            const ok = await onReset()
            setResetting(false)
            setConfirmingReset(false)
            if (!ok) setNotice("Couldn't reach the server, so nothing was erased. Try again when you're back online.")
          }}
        />
      )}

      {importing && (
        <ConfirmDialog
          title="Replace your program?"
          destructive
          confirmLabel="Replace it"
          body={
            <>
              <p>
                <b>The backup:</b> {describeCopy(importing)}
              </p>
              <p>
                <b>What you have now:</b> {describeCopy(state)}
              </p>
              <p>
                The backup replaces your program and history on every device. It cannot be undone, so
                export what you have now first if there’s any doubt.
              </p>
            </>
          }
          onCancel={() => setImporting(null)}
          onConfirm={() => {
            onChange(importing)
            // Typed against the program that was just replaced.
            setStaged({})
            fields.clearAll()
            setImporting(null)
            setNotice('Import complete. Your program has been replaced.')
          }}
        />
      )}

      {confirmingLogout && (
        <ConfirmDialog
          title="Sign out and lose changes?"
          destructive
          confirmLabel="Sign out anyway"
          body="Some changes on this device haven’t reached the server yet. Signing out deletes them. To keep them, wait until it says Synced."
          onCancel={() => setConfirmingLogout(false)}
          onConfirm={onLogout}
        />
      )}

      {notice && (
        <ConfirmDialog
          title="Data"
          body={notice}
          confirmLabel="OK"
          cancelLabel="Dismiss"
          onConfirm={() => setNotice(null)}
          onCancel={() => setNotice(null)}
        />
      )}
    </>
  )
}
