-- Immutable rating adjustments (ARCHITECTURE.md §3): one row per player
-- per applied match. UNIQUE(match_key, user_id) is the idempotency
-- backstop — a submitted result can be applied exactly once, even under
-- concurrent duplicate submissions (the loser batch fails atomically).
-- match_key is caller-owned (the future everyday Match id as text); the
-- matches table itself lands in Epic 3 (T-304). No FKs, consistent with
-- the rest of this schema — snapshots survive user/season rollover.
CREATE TABLE rating_adjustments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  match_key TEXT NOT NULL,
  season_id INTEGER NOT NULL,
  category TEXT NOT NULL CHECK (category IN (
    'mens_singles', 'womens_singles', 'mens_doubles',
    'womens_doubles', 'mixed_doubles'
  )),
  user_id INTEGER NOT NULL,
  team INTEGER NOT NULL CHECK (team IN (1, 2)),
  rating_before REAL NOT NULL,
  rating_after REAL NOT NULL,
  delta REAL NOT NULL,
  expected_score REAL NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (match_key, user_id)
);

CREATE INDEX idx_rating_adjustments_user
  ON rating_adjustments (user_id, season_id, category);
