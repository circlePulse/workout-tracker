import { useState } from 'react'
import { defaultState, rolesFor } from '../engine/engine'
import { FPP_MAX_SUPPORTED, FPP_MIN_MAX, ladderFor, setFppMode, startLadder } from '../engine/fpp'
import NumField from '../components/NumField'
import { ACCESSORIES, DAY_SEQUENCE, HOLDS } from '../engine/program'
import type { DayLabel, ProgramState, SetType } from '../engine/types'

const ROLE_LABEL: Record<SetType, string> = { S1: 'S1 base', S2: 'S2', MAINT: 'Maint' }
const STEP_TITLES = ['Choose block', 'Program position', 'Barbell weights', 'Accessories', 'Holds & pull-ups']


export default function SetupView({ onDone }: { onDone: (state: ProgramState) => void }) {
  const [step, setStep] = useState(1)
  const [draft, setDraft] = useState<ProgramState | null>(null)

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

  const next = () => {
    if (step === 5) onDone(draft)
    else setStep(step + 1)
    window.scrollTo(0, 0)
  }
  const back = () => {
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
          {rolesFor(draft.block).map(({ exercise, roles }) => (
            <div key={exercise}>
              <div className="settingsrow">
                <span>{exercise}</span>
                <div className="fields">
                  {roles.includes('S1') && (
                    <NumField
                      label={ROLE_LABEL.S1}
                      value={draft.barbell[exercise]?.s1Base}
                      onChange={(v) => patch((s) => (s.barbell[exercise] = { ...s.barbell[exercise], s1Base: v }))}
                    />
                  )}
                  {roles.includes('S2') && (
                    <NumField
                      label={ROLE_LABEL.S2}
                      value={draft.barbell[exercise]?.s2}
                      onChange={(v) => patch((s) => (s.barbell[exercise] = { ...s.barbell[exercise], s2: v }))}
                    />
                  )}
                  {roles.includes('MAINT') && (
                    <NumField
                      label={ROLE_LABEL.MAINT}
                      value={draft.barbell[exercise]?.maint}
                      onChange={(v) => patch((s) => (s.barbell[exercise] = { ...s.barbell[exercise], maint: v }))}
                    />
                  )}
                </div>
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
                  value={draft.accessories[a.id].weight > 0 ? draft.accessories[a.id].weight : undefined}
                  onChange={(v) => patch((s) => (s.accessories[a.id].weight = v ?? 0))}
                />
                <NumField
                  label={`Top reps (→${a.threshold})`}
                  value={draft.accessories[a.id].topReps}
                  onChange={(v) => patch((s) => (s.accessories[a.id].topReps = v ?? a.resetTopReps))}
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
                  <NumField
                    label="Top set (s)"
                    value={draft.holds[h.id].topSeconds}
                    onChange={(v) => patch((s) => (s.holds[h.id].topSeconds = v ?? 30))}
                  />
                </div>
              </div>
            ))}
          </div>
          <div className="card">
            <h3>Pull-ups (FPP)</h3>
            <div className="note">
              Two modes. <b>Greased singles</b> spread through the day, never to failure — low
              fatigue, easy to run alongside anything. The <b>Fighter Pull-up ladder</b> is a real
              training block whose first rung is an all-out set, and it needs {FPP_MIN_MAX}+ strict
              reps in a row to start.
            </div>
            <div className="flag">
              {draft.block === 'A'
                ? 'Suggested for Block A: greased singles — this block already drives OHP, rows and deadlifts, so keep pulling volume cheap.'
                : 'Suggested for Block B: the ladder — pull-ups carry more of the focus in this block, so they can take the harder work.'}
            </div>
            <div className="note">Only a suggestion — either mode runs in either block, and you can switch any time in Settings.</div>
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
                  <NumField label="Goal" value={draft.fpp.goal} onChange={(v) => patch((s) => (s.fpp.goal = v ?? 5))} />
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
