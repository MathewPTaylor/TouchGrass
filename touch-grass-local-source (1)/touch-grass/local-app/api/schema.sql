CREATE TABLE IF NOT EXISTS user_study_state (
  auth0_sub TEXT PRIMARY KEY,
  payload JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS journal_entries (
  auth0_sub TEXT NOT NULL,
  entry_id TEXT NOT NULL,
  category TEXT NOT NULL,
  state TEXT NOT NULL,
  saved_at BIGINT NOT NULL,
  payload JSONB NOT NULL,
  photo BYTEA,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (auth0_sub, entry_id)
);

CREATE INDEX IF NOT EXISTS journal_entries_user_saved_idx
  ON journal_entries (auth0_sub, saved_at DESC);
