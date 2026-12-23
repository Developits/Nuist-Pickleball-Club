-- NUIST Pickleball Club consolidated schema (fresh-install dump).

-- Generated from migrations/0001-0015. Do not edit by hand; regenerate

-- after schema changes and ship migrations/ for upgrades of existing DBs.



CREATE TABLE audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  actor_id INTEGER,
  actor_student_id TEXT NOT NULL,
  -- No CHECK on action: T-801 will add void/draw/override actions without
  -- rebuilding this table. Writers only ever store known action strings.
  action TEXT NOT NULL,
  target_id INTEGER,
  target_student_id TEXT NOT NULL,
  reason TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE "challenge_participants" (
  challenge_id INTEGER NOT NULL REFERENCES challenges (id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  team INTEGER NOT NULL CHECK (team IN (1, 2)),
  accepted_at TEXT,
  UNIQUE (challenge_id, user_id)
);

CREATE TABLE challenges (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  format TEXT NOT NULL CHECK (format IN ('singles', 'doubles')),
  category TEXT NOT NULL CHECK (category IN (
    'mens_singles', 'womens_singles', 'mens_doubles',
    'womens_doubles', 'mixed_doubles'
  )),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN (
    'pending', 'accepted', 'declined', 'expired',
    'started', 'completed', 'voided'
  )),
  created_by INTEGER NOT NULL,
  referee_id INTEGER NOT NULL,
  referee_accepted_at TEXT,
  declined_by INTEGER,
  expires_at TEXT NOT NULL,
  match_id INTEGER,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE "fixture_participants" (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  fixture_id INTEGER NOT NULL REFERENCES fixtures (id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  team INTEGER NOT NULL CHECK (team IN (1, 2)),
  created_at TEXT NOT NULL,
  UNIQUE (fixture_id, user_id)
);

CREATE TABLE fixtures (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tournament_id INTEGER NOT NULL,
  category TEXT NOT NULL CHECK (category IN (
    'mens_singles', 'womens_singles', 'mens_doubles',
    'womens_doubles', 'mixed_doubles'
  )),
  round_no INTEGER NOT NULL,
  round_label TEXT NOT NULL,
  position INTEGER NOT NULL,
  is_third_place INTEGER NOT NULL DEFAULT 0 CHECK (is_third_place IN (0, 1)),
  format TEXT NOT NULL CHECK (format IN ('one_game', 'best_of_3')),
  team1_source_fixture_id INTEGER,
  team1_source_outcome TEXT CHECK (team1_source_outcome IN ('winner', 'loser')),
  team2_source_fixture_id INTEGER,
  team2_source_outcome TEXT CHECK (team2_source_outcome IN ('winner', 'loser')),
  court INTEGER,
  estimated_start TEXT,
  slot_minutes INTEGER,
  status TEXT NOT NULL DEFAULT 'scheduled' CHECK (status IN (
    'scheduled', 'live', 'completed', 'walkover', 'double_walkover'
  )),
  referee_id INTEGER,
  first_serving_team INTEGER CHECK (first_serving_team IN (1, 2)),
  winner_team INTEGER CHECK (winner_team IN (1, 2)),
  started_at TEXT,
  completed_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (tournament_id, category, round_no, position, is_third_place)
);

CREATE TABLE "game_records" (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  match_id INTEGER NOT NULL REFERENCES matches (id) ON DELETE CASCADE,
  game_no INTEGER NOT NULL CHECK (game_no = 1),
  team1_score INTEGER NOT NULL CHECK (team1_score >= 0),
  team2_score INTEGER NOT NULL CHECK (team2_score >= 0),
  winner_team INTEGER NOT NULL CHECK (winner_team IN (1, 2)),
  correction_count INTEGER NOT NULL DEFAULT 0 CHECK (correction_count >= 0),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (match_id, game_no)
);

CREATE TABLE "match_participants" (
  match_id INTEGER NOT NULL REFERENCES matches (id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  team INTEGER NOT NULL CHECK (team IN (1, 2)),
  UNIQUE (match_id, user_id)
);

CREATE TABLE match_rally_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  match_id INTEGER NOT NULL REFERENCES matches (id),
  seq INTEGER NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('rally', 'undo')),
  winner_team INTEGER CHECK (winner_team IN (1, 2)),
  created_at TEXT NOT NULL, client_key TEXT,
  UNIQUE (match_id, seq)
);

CREATE TABLE matches (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  challenge_id INTEGER NOT NULL UNIQUE,
  category TEXT NOT NULL CHECK (category IN (
    'mens_singles', 'womens_singles', 'mens_doubles',
    'womens_doubles', 'mixed_doubles'
  )),
  status TEXT NOT NULL CHECK (status IN ('started', 'completed', 'voided')),
  referee_id INTEGER NOT NULL,
  correction_deadline TEXT,
  submitted_at TEXT,
  voided_at TEXT,
  voided_by INTEGER,
  void_reason TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
, setup_json TEXT);

CREATE TABLE "notices" (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  pinned INTEGER NOT NULL DEFAULT 0 CHECK (pinned IN (0, 1)),
  created_by INTEGER NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE "notifications" (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  data TEXT NOT NULL DEFAULT '{}',
  read_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE rally_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  fixture_id INTEGER NOT NULL,
  game_no INTEGER NOT NULL,
  seq INTEGER NOT NULL,
  kind TEXT NOT NULL DEFAULT 'rally' CHECK (kind IN ('rally', 'undo')),
  rally_winner_team INTEGER,
  snapshot TEXT NOT NULL,
  created_at TEXT NOT NULL, client_key TEXT,
  UNIQUE (fixture_id, seq),
  CHECK (
    (kind = 'rally' AND rally_winner_team IN (1, 2))
    OR (kind = 'undo' AND rally_winner_team IS NULL)
  )
);

CREATE TABLE rate_limits (
  bucket TEXT NOT NULL,
  key TEXT NOT NULL,
  window_start INTEGER NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (bucket, key, window_start)
);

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
  created_at TEXT NOT NULL DEFAULT (datetime('now')), kind TEXT NOT NULL DEFAULT 'apply' CHECK (kind IN ('apply', 'reversal')),
  UNIQUE (match_key, user_id)
);

CREATE TABLE "ratings" (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  season_id INTEGER NOT NULL REFERENCES seasons (id) ON DELETE CASCADE,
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

CREATE TABLE referee_assignments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  fixture_id INTEGER NOT NULL,
  referee_id INTEGER NOT NULL,
  source TEXT NOT NULL CHECK (source IN ('system', 'override')),
  assigned_by INTEGER,
  created_at TEXT NOT NULL
);

CREATE TABLE "referee_roster" (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tournament_id INTEGER NOT NULL REFERENCES tournaments (id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  UNIQUE (tournament_id, user_id)
);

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

CREATE TABLE seasons (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  label TEXT NOT NULL UNIQUE,
  starts_on TEXT NOT NULL UNIQUE,
  ends_on TEXT NOT NULL,
  is_current INTEGER NOT NULL DEFAULT 0 CHECK (is_current IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE "tournament_categories" (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tournament_id INTEGER NOT NULL REFERENCES tournaments (id) ON DELETE CASCADE,
  category TEXT NOT NULL CHECK (category IN (
    'mens_singles', 'womens_singles', 'mens_doubles',
    'womens_doubles', 'mixed_doubles'
  )),
  enabled INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1)),
  entry_cap INTEGER,
  registration_deadline TEXT,
  created_at TEXT NOT NULL,
  UNIQUE (tournament_id, category)
);

CREATE TABLE "tournament_entries" (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tournament_id INTEGER NOT NULL REFERENCES tournaments (id) ON DELETE CASCADE,
  category TEXT NOT NULL CHECK (category IN (
    'mens_singles', 'womens_singles', 'mens_doubles',
    'womens_doubles', 'mixed_doubles'
  )),
  registrant_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  partner_id INTEGER REFERENCES users (id) ON DELETE CASCADE,
  registrant_student_id TEXT NOT NULL,
  partner_student_id TEXT,
  created_at TEXT NOT NULL,
  UNIQUE (tournament_id, category, registrant_id)
);

CREATE TABLE tournaments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  starts_on TEXT NOT NULL,
  ends_on TEXT NOT NULL,
  announcement TEXT NOT NULL DEFAULT '',
  venue TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN (
    'draft', 'registration_open', 'closed', 'drawn',
    'published', 'live', 'completed', 'cancelled'
  )),
  courts_count INTEGER NOT NULL DEFAULT 3 CHECK (courts_count >= 1),
  one_game_minutes INTEGER NOT NULL DEFAULT 20 CHECK (one_game_minutes > 0),
  best_of_3_minutes INTEGER NOT NULL DEFAULT 60 CHECK (best_of_3_minutes > 0),
  changeover_minutes INTEGER NOT NULL DEFAULT 5 CHECK (changeover_minutes >= 0),
  max_entries_per_student INTEGER,
  draw_seed INTEGER,
  created_by INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  student_id TEXT NOT NULL UNIQUE CHECK (
    length(student_id) = 12
    AND student_id NOT GLOB '*[^0-9]*'
    AND substr(student_id, 1, 2) IN ('19', '20')
    AND CAST(substr(student_id, 1, 4) AS INTEGER) BETWEEN 1900 AND 2099
  ),
  name TEXT NOT NULL CHECK (length(trim(name)) > 0),
  gender TEXT NOT NULL CHECK (gender IN ('male', 'female')),
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'player' CHECK (role IN ('player', 'supervisor')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'banned')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX idx_audit_log_created ON audit_log (created_at);

CREATE INDEX idx_audit_log_target ON audit_log (target_student_id);

CREATE INDEX idx_challenge_participants_user
  ON challenge_participants (user_id, challenge_id);

CREATE INDEX idx_challenges_creator ON challenges (created_by, status);

CREATE INDEX idx_challenges_referee ON challenges (referee_id, status);

CREATE INDEX idx_challenges_status_expires ON challenges (status, expires_at);

CREATE INDEX idx_fixture_participants_user ON fixture_participants (user_id, fixture_id);

CREATE INDEX idx_fixtures_referee_status ON fixtures (referee_id, status);

CREATE INDEX idx_fixtures_tournament_category
  ON fixtures (tournament_id, category, round_no, position);

CREATE INDEX idx_match_participants_user ON match_participants (user_id, match_id);

CREATE UNIQUE INDEX idx_match_rally_events_client_key
  ON match_rally_events (match_id, client_key) WHERE client_key IS NOT NULL;

CREATE INDEX idx_match_rally_events_match_seq
  ON match_rally_events (match_id, seq);

CREATE INDEX idx_matches_referee_status ON matches (referee_id, status);

CREATE INDEX idx_notices_pinned_created ON notices (pinned DESC, created_at DESC);

CREATE INDEX idx_notifications_user_unread
  ON notifications (user_id, read_at, created_at DESC);

CREATE UNIQUE INDEX idx_rally_events_client_key
  ON rally_events (fixture_id, client_key) WHERE client_key IS NOT NULL;

CREATE INDEX idx_rally_events_fixture ON rally_events (fixture_id, seq);

CREATE INDEX idx_rating_adjustments_user
  ON rating_adjustments (user_id, season_id, category);

CREATE INDEX idx_ratings_leaderboard ON ratings (season_id, category, rating DESC);

CREATE INDEX idx_referee_assignments_fixture ON referee_assignments (fixture_id, id);

CREATE INDEX idx_season_archive_season ON season_archive (season_id, category);

CREATE UNIQUE INDEX idx_seasons_one_current
  ON seasons (is_current) WHERE is_current = 1;

CREATE UNIQUE INDEX idx_tournament_entries_partner
  ON tournament_entries (tournament_id, category, partner_id)
  WHERE partner_id IS NOT NULL;

CREATE INDEX idx_tournament_entries_partner_student
  ON tournament_entries (partner_student_id);

CREATE INDEX idx_tournament_entries_student
  ON tournament_entries (registrant_student_id);
