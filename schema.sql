-- D1 schema for the workout tracker.
--
-- The whole ProgramState is stored as one JSON document. That suits how the app
-- reads it (the engine always operates on the complete state) and keeps writes
-- to a single row. `version` drives optimistic concurrency so a device holding
-- stale data can't silently overwrite a newer write.
--
-- Rows are keyed by id rather than assuming a single row, so introducing
-- accounts later means adding a users table, not reshaping this one.

CREATE TABLE IF NOT EXISTS app_state (
  id         TEXT    PRIMARY KEY,
  state      TEXT    NOT NULL,
  version    INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL
);
