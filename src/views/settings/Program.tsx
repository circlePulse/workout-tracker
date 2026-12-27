import { applyPendingNow, cancelPending, describeDue } from '../../engine/engine'
import { FPP_MAX_SUPPORTED, FPP_MIN_MAX, isRunComplete, setFppMode, startLadder, todaysLadder } from '../../engine/fpp'
import { DAY_SEQUENCE, dayTitle } from '../../engine/program'
import type { BlockId } from '../../engine/types'
import { Choices, Pick, Row, Section, Stepper, Switch } from './controls'
import type { PageProps } from './SettingsView'

const ONE_TO_FOUR = [1, 2, 3, 4]

export function Program({ state, save, patch }: PageProps) {
  const { fpp, pending = [] } = state
  const ladder = todaysLadder(fpp)
  return (
    <>
      <div>
        {pending.length > 0 && (
          <Section title="Scheduled changes">
            <div className="wk-card">
              {pending.map((c) => (
                <Row key={c.id} name={c.label} note={describeDue(c.due)}>
                  <button onClick={() => save(applyPendingNow(state, c.id))}>Now</button>
                  <button onClick={() => save(cancelPending(state, c.id))}>Drop</button>
                </Row>
              ))}
            </div>
          </Section>
        )}
        <Section title="Next workout">
          <Choices
            label="Next workout"
            value={state.dayIx}
            options={DAY_SEQUENCE.map((d, i) => ({ value: i, label: dayTitle(state.block, d) }))}
            onChange={(i) => patch((s) => (s.dayIx = i))}
          />
        </Section>
        <Section title="Where you are">
          <div className="wk-card">
            <Pick
              label="Block"
              value={state.block}
              options={(['A', 'B'] as BlockId[]).map((b) => ({ value: b, label: `Block ${b}` }))}
              onChange={(b) => patch((s) => (s.block = b))}
            />
            <Row name="Month" />
            <Pick label="Month" value={state.month} options={ONE_TO_FOUR.map((n) => ({ value: n, label: `${n}` }))} onChange={(n) => patch((s) => (s.month = n))} />
            <Row name="Week" />
            <Pick label="Week" value={state.week} options={ONE_TO_FOUR.map((n) => ({ value: n, label: `${n}` }))} onChange={(n) => patch((s) => (s.week = n))} />
          </div>
        </Section>
      </div>
      <div>
        <Section title="Pause">
          <div className="wk-card">
            <Switch
              name="Pause lifting"
              note={`You keep training, but stay on Week ${state.week} and nothing goes up`}
              on={state.mainPaused ?? false}
              onChange={(on) => patch((s) => (s.mainPaused = on))}
            />
            <Switch
              name="Pause the pull-up ladder"
              note="It stays on the same day"
              on={fpp.paused ?? false}
              onChange={(on) => patch((s) => (s.fpp.paused = on))}
            />
          </div>
        </Section>
        <Section title="Pull-ups">
          <Choices
            label="How you do pull-ups"
            value={fpp.mode}
            options={[
              { value: 'singles', label: 'Singles', note: 'One at a time, spread through the day' },
              { value: 'ladder', label: 'Ladder', note: 'Sets that get shorter, starting with all you have' },
            ]}
            onChange={(mode) => save(setFppMode(state, mode))}
          />
          <div className="wk-card">
            {fpp.mode === 'singles' ? (
              <Row name="Goal" note="Singles in a workout">
                <Stepper label="Goal" value={fpp.goal} min={1} max={50} onChange={(v) => v && patch((s) => (s.fpp.goal = v))} />
              </Row>
            ) : (
              <>
                <Row name="Most in a row" note="Changing it starts the ladder over">
                  <Stepper
                    label="Most pull-ups in a row"
                    value={fpp.max}
                    min={FPP_MIN_MAX}
                    max={FPP_MAX_SUPPORTED}
                    onChange={(v) => v && save(startLadder(state, Math.round(v)))}
                  />
                </Row>
                <Row
                  name="Day of the ladder"
                  note={isRunComplete(fpp) ? 'Finished. Test your max' : ladder === 'off' ? 'Rest day' : ladder?.join(', ')}
                >
                  <Stepper
                    label="Day of the ladder"
                    value={fpp.day}
                    min={1}
                    onChange={(v) =>
                      v &&
                      patch((s) => {
                        s.fpp.day = Math.round(v)
                        // A run can't have begun after the day it is on.
                        s.fpp.startDay = Math.min(s.fpp.startDay, s.fpp.day)
                      })
                    }
                  />
                </Row>
              </>
            )}
          </div>
        </Section>
      </div>
    </>
  )
}
