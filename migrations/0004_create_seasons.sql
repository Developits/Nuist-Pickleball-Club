-- Seasons, per-season ratings, and archived snapshots (ARCHITECTURE.md §3,
-- PRD §5). Landed in T-201; the rating engine (values/formula) is T-203, so
-- the rating default below is provisional schema only — the engine will
-- always supply its approved baseline explicitly.
-- Periods: Fall = Sep 1 .. Feb 28/29, Spring = Mar 1 .. Aug 31 (PRD §5).
CREATE TABLE seasons (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  label TEXT NOT NULL UNIQUE,
  starts_on TEXT NOT NULL UNIQUE,
  ends_on TEXT NOT NULL,
  is_current INTEGER NOT NULL DEFAULT 0 CHECK (is_current IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Exactly one current season at any time.
CREATE UNIQUE INDEX idx_seasons_one_current
  ON seasons (is_current) WHERE is_current = 1;

CREATE TABLE ratings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  season_id INTEGER NOT NULL,
  category TEXT NOT NULL CHECK (category IN (
    'mens_singles', 'womens_singles', 'mens_doubles',
    'womens_doubles', 'mixed_doubles'
  )),
  rating REAL NOT NULL DEFAULT 1500,
  matches INTEGER NOT NULL DEFAULT 0 CHECK (matches >= 0),
  wins INTEGER NOT NULL DEFAULT 0 CHECK (wins >= 0),
  losses INTEGER NOT NULL DEFAULT 0 CHECK (losses >= 0),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (user_id, season_id, category)
);

CREATE INDEX idx_ratings_leaderboard ON ratings (season_id, category, rating DESC);

-- Frozen per-season copies written at rollover (resolveCurrentSeason).
-- No FKs anywhere in this schema (consistent with users/audit_log):
-- application code owns referential integrity, snapshots survive removal.
CREATE TABLE season_archive (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  season_id INTEGER NOT NULL,
  category TEXT NOT NULL CHECK (category IN (
    'mens_singles', 'womens_singles', 'mens_doubles',
    'womens_doubles', 'mixed_doubles'
  )),
  rating REAL NOT NULL,
  matches INTEGER NOT NULL,
  wins INTEGER NOT NULL,
  losses INTEGER NOT NULL,
  archived_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (user_id, season_id, category)
);

CREATE INDEX idx_season_archive_season ON season_archive (season_id, category);
