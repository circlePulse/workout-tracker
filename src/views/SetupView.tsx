import { useState } from 'react'
import { defaultState, readWeight, weightFieldsFor, writeWeight } from '../engine/engine'
import { FPP_MAX_SUPPORTED, FPP_MIN_MAX, ladderFor, setFppMode, startLadder } from '../engine/fpp'
import NumField from '../components/NumField'
import { useFormFields } from '../components/useFormFields'
import { ACCESSORIES, DAY_SEQUENCE, HOLDS, holdDays, holdKey } from '../engine/program'
import type { DayLabel, ProgramState } from '../engine/types'

const STEP_TITLES = ['Choose block', 'Program position', 'Barbell weights', 'Accessories', 'Holds & pull-ups']


export default function SetupView({ onDone }: { onDone: (state: ProgramState) => void }) {
  const [step, setStep] = useState(1)
  const [draft, setDraft] = useState<ProgramState | null>(null)
  const fields = useFormFields()
  const [message, setMessage] = useState<string | null>(null)

  // A field the user emptied reads as empty; the stored value is only touched
  // when a real number is typed.
  const num = (id: string, stored: number | undefined) => (fields.isBlank(id) ? undefined : stored)
  const onNum =
    (id: string, apply: (s: ProgramState, v: number) => void) => (v: number | undefined) => {
      fields.markBlank(id, v === undefined)
      if (v !== undefined) patch((s) => apply(s, v))
    }

  const patch = (fn: (s: ProgramState) => void) => {
    if (!draft) return
    const next = structuredClone(draft)
    fn(next)
    setDraft(next)
  }

  if (step === 1 || !draft) {
    return (
      <div className="setupwrap">
        <h1>Workout Tracker</h1>
        <p>Pick your starting block. The next steps set up your weights and where you are in the program — everything stays editable in Settings.</p>
        <div className="blockpick">
          <button
            onClick={() => {
              setDraft(defaultState('A'))
              setStep(2)
            }}
          >
            <div className="bname">Block A</div>
            <div className="bdesc">OHP / Rows / Deadlift focus. Bench &amp; Squat on maintenance. Designated first block.</div>
          </button>
          <button
            onClick={() => {
              setDraft(defaultState('B'))
              setStep(2)
            }}
          >
            <div className="bname">Block B</div>
            <div className="bdesc">Bench / Squat focus. OHP, Rows, Deadlift on maintenance.</div>
          </button>
        </div>
      </div>
    )
  }

  // Blanks are fine while typing; this is where they're judged. Barbell weights
  // are deliberately absent — leaving those empty is a supported choice, since
  // the app learns them from what you log.
  const problems = (): string[] => {
    if (step === 4) return ACCESSORIES.map((a) => `acc-r-${a.id}`).filter(fields.isBlank)
    if (step === 5) {
      const blanks = HOLDS.map((h) => `hold-${h.id}`).filter(fields.isBlank)
      if (draft.fpp.mode === 'singles' && fields.isBlank('fpp-goal')) blanks.push('fpp-goal')
      return blanks
    }
    return []
  }

  const next = () => {
    const offenders = problems()
    if (!fields.validate(offenders)) {
      setMessage(
        offenders.length === 1
          ? 'One field needs a number before you can continue.'
          : `${offenders.length} fields need a number before you can continue.`,
      )
      return
    }
    setMessage(null)
    if (step === 5) onDone(draft)
    else setStep(step + 1)
    window.scrollTo(0, 0)
  }
  const back = () => {
    setMessage(null)
    fields.validate([])
    if (step === 2) {
      setDraft(null)
      setStep(1)
    } else setStep(step - 1)
    window.scrollTo(0, 0)
  }

  return (
    <div className="wizwrap">
      <div className="header">
        <h2>{STEP_TITLES[step - 1]}</h2>
        <div className="pos">
          Setup · {step}/5 · Block {draft.block}
        </div>
      </div>

      {step === 2 && (
        <div className="card">
          <h3>Where are you in Block {draft.block}?</h3>
          <div className="note">
            Already running this block on paper? Set the month, week, and next session — the
            program continues from there. Starting fresh, leave it at Month 1 · Week 1 · Tuesday.
            The day you pick is the next session the app will show; nothing advances until you
            complete it.
          </div>
          <div className="settingsrow">
            <span>Month / Week / Next session</span>
            <div className="fields">
              <select value={draft.month} onChange={(e) => patch((s) => (s.month = Number(e.target.value)))}>
                {[1, 2, 3, 4].map((m) => (
                  <option key={m} value={m}>
                    M{m}
                  </option>
                ))}
              </select>
              <select value={draft.week} onChange={(e) => patch((s) => (s.week = Number(e.target.value)))}>
                {[1, 2, 3, 4].map((w) => (
                  <option key={w} value={w}>
                    W{w}
                  </option>
                ))}
              </select>
              <select value={draft.dayIx} onChange={(e) => patch((s) => (s.dayIx = Number(e.target.value)))}>
                {DAY_SEQUENCE.map((d: DayLabel, i: number) => (
                  <option key={d} value={i}>
                    {d}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>
      )}

      {step === 3 && (
        <div className="card">
          <h3>Block {draft.block} weights</h3>
          <div className="note">
            Only the fields this block uses. S1 base = the <b>Week-1</b> top-set weight of your{' '}
            <b>current month's</b> wave — the app adds +5/week and +5/month from there.
          </div>
          <div className="note">
            <b>Leave any lift blank if you don't know its weight yet.</b> For a lift you're new to,
            don't estimate it from related lifts — find it in your first session: empty bar × 6,
            adding ~20 lbs per set until a set of 6 sits around RPE 6. The app suggests whatever you
            log, so a blank here costs nothing.
          </div>
          {weightFieldsFor(draft.block).map(({ exercise, fields: weightFields }) => (
            <div className="settingsrow" key={exercise}>
              <span>{exercise}</span>
              <div className="fields">
                {weightFields.map((field) => (
                  <NumField
                    key={field.label}
                    label={field.label}
                    value={readWeight(draft, exercise, field)}
                    onChange={(v) => patch((s) => writeWeight(s, exercise, field, v))}
                  />
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {step === 4 && (
        <div className="card">
          <h3>Accessory weights &amp; reps</h3>
          <div className="note">
            Top reps = your current top-set target (mid-cycle values welcome). A fresh cycle at
            reset reps should feel like ~RPE 7 — err light on anything you're new to, since starting
            too heavy leaves the progression no runway.
          </div>
          {ACCESSORIES.map((a) => (
            <div className="settingsrow" key={a.id}>
              <span>{a.name}</span>
              <div className="fields">
                <NumField
                  label="Weight"
                  value={num(`acc-w-${a.id}`, draft.accessories[a.id].weight > 0 ? draft.accessories[a.id].weight : undefined)}
                  invalid={fields.isInvalid(`acc-w-${a.id}`)}
                  onChange={onNum(`acc-w-${a.id}`, (s, v) => (s.accessories[a.id].weight = v))}
                />
                <NumField
                  label={`Top reps (→${a.threshold})`}
                  value={num(`acc-r-${a.id}`, draft.accessories[a.id].topReps)}
                  invalid={fields.isInvalid(`acc-r-${a.id}`)}
                  onChange={onNum(`acc-r-${a.id}`, (s, v) => (s.accessories[a.id].topReps = v))}
                />
              </div>
            </div>
          ))}
        </div>
      )}

      {step === 5 && (
        <>
          <div className="card">
            <h3>Timed holds</h3>
            <div className="note">
              Top-set seconds; sets 2–4 drop 5s each. If you're mid-progression, enter your current
              top-set time. Two clean sessions add +5s automatically.
            </div>
            {HOLDS.map((h) => (
              <div className="settingsrow" key={h.id}>
                <span>{h.name}</span>
                <div className="fields">
                  {/* One number seeds every day this hold runs. They start level
                      and drift apart on their own as each day is logged. */}
                  <NumField
                    label="Top set (s)"
                    value={num(`hold-${h.id}`, draft.holds[holdKey(h.id, holdDays(h.id)[0])]?.topSeconds)}
                    invalid={fields.isInvalid(`hold-${h.id}`)}
                    onChange={onNum(`hold-${h.id}`, (s, v) => {
                      for (const d of holdDays(h.id)) s.holds[holdKey(h.id, d)].topSeconds = v
                    })}
                  />
                </div>
              </div>
            ))}
          </div>
          <div className="card">
            <h3>Pull-ups (FPP)</h3>
            <div className="note">
              Greased singles spread through the day, never to failure. The ladder is harder — its
              first rung is an all-out set — and needs {FPP_MIN_MAX}+ strict reps in a row.
            </div>
            <div className="note">
              Recommended for Block {draft.block}:{' '}
              {draft.block === 'A' ? 'greased singles' : 'the ladder'}. Switch any time in Settings.
            </div>
            <div className="settingsrow">
              <span>Mode</span>
              <div className="fields">
                <select
                  value={draft.fpp.mode}
                  onChange={(e) =>
                    setDraft(
                      e.target.value === 'ladder'
                        ? startLadder(draft, draft.fpp.max ?? FPP_MIN_MAX)
                        : setFppMode(draft, 'singles'),
                    )
                  }
                >
                  <option value="singles">Greased singles</option>
                  <option value="ladder">Fighter Pull-up ladder</option>
                </select>
              </div>
            </div>
            {draft.fpp.mode === 'singles' ? (
              <div className="settingsrow">
                <span>Daily singles goal</span>
                <div className="fields">
                  <NumField
                    label="Goal"
                    value={num('fpp-goal', draft.fpp.goal)}
                    invalid={fields.isInvalid('fpp-goal')}
                    onChange={onNum('fpp-goal', (s, v) => (s.fpp.goal = v))}
                  />
                </div>
              </div>
            ) : (
              <>
                <div className="settingsrow">
                  <span>How many pull-ups can you do in a row?</span>
                  <div className="fields">
                    <NumField
                      label={`Max ${FPP_MIN_MAX}–${FPP_MAX_SUPPORTED}`}
                      value={draft.fpp.max}
                      onChange={(v) => {
                        if (v !== undefined && v >= FPP_MIN_MAX) setDraft(startLadder(draft, v))
                      }}
                    />
                  </div>
                </div>
                {draft.fpp.table && (
                  <div className="note">
                    Starting the {draft.fpp.table} program at Day {draft.fpp.day} — the first day a
                    ladder tops out at your max. Today's ladder:{' '}
                    {(ladderFor(draft.fpp.table, draft.fpp.day) as number[]).join(' · ')}
                  </div>
                )}
              </>
            )}
          </div>
        </>
      )}

      {message && <div className="formerror">{message}</div>}

      <div className="wiznav">
        <button className="subtle" onClick={back}>
          ← Back
        </button>
        <button className="primary" onClick={next}>
          {step === 5 ? 'Start program' : 'Next →'}
        </button>
      </div>
    </div>
  )
}
