/**
 * The engine's front door: everything the screens and storage may use. The rules
 * live in the files below, which import each other directly and never this one.
 * It was one 1,700-line file until every rule change meant reading all of it.
 */

export { hasMultipleSchemes, s1LiftsOf, slotKeyFor } from './program'
export {
  draftKey,
  currentDayLabel,
  advancePosition,
  stepPosition,
  SCHEDULE_OPTIONS,
  FUTURE_SCHEDULE_OPTIONS,
  resolveSchedule,
  sessionTitle,
  describeDue,
  samePosition,
} from './position'
export type { Position } from './position'
export { defaultState, SCHEDULE_VERSION, normalizeState } from './state'
export {
  s1Weight,
  s1TargetRpe,
  weightFieldsFor,
  readWeight,
  writeWeight,
  allWeightFields,
  weightFieldForSlot,
} from './weights'
export type { WeightField } from './weights'
export {
  accessorySetReps,
  holdSetSeconds,
  turnFor,
  lastLoggedWeight,
  loadableDumbbell,
  jumpFrom,
  getPrescription,
  setEquipment,
  setPairs,
} from './prescription'
export { finishNotes, earnedTopReps, proposeChanges } from './proposals'
export type { ProposalKind, Proposal } from './proposals'
export {
  scheduleChange,
  pendingNotesFor,
  pendingValueOf,
  withPendingValue,
  describeChange,
  updatePending,
  cancelPending,
  applyPendingNow,
} from './pending'
export type { PendingNote } from './pending'
export {
  peekNext,
  completeDay,
  offersPullUpsOnly,
  proposePullUpsOnly,
  completePullUpsOnly,
  logFppSingle,
} from './complete'
