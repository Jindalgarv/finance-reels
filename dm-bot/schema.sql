CREATE TABLE IF NOT EXISTS comments (
  id TEXT PRIMARY KEY,               -- Instagram comment id
  rule TEXT NOT NULL,
  person TEXT NOT NULL,              -- commenter's id, so one person gets one DM per rule
  created INTEGER NOT NULL,          -- ms
  status TEXT NOT NULL DEFAULT 'new',-- new, dm_ok, dm_failed, done, expired,
                                     -- gone, gone_dm_ok (comment deleted before/after the DM),
                                     -- skipped (left to another tool),
                                     -- no_dm (DM refused, nothing posted)
  attempts INTEGER NOT NULL DEFAULT 0,
  next_try INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  UNIQUE (rule, person)
);
CREATE INDEX IF NOT EXISTS comments_due ON comments (status, next_try);
CREATE TABLE IF NOT EXISTS scans (
  media_id TEXT PRIMARY KEY,
  newest INTEGER NOT NULL            -- ms, newest comment covered by the last complete scan
);
CREATE TABLE IF NOT EXISTS state (
  key TEXT PRIMARY KEY,              -- paused_until: ms, no requests before then;
                                     -- usage: percent of the request limit, last run
  value INTEGER NOT NULL
);
