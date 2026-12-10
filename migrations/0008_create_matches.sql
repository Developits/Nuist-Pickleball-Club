-- Everyday matches (Use Case A only; tournament fixtures are Epic 7).
-- One match per challenge, created when the referee starts an accepted
-- challenge (T-304). Everyday scoring is a single game to 11, win by 2 —
-- enforced in application code; final score lives in game_records.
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
);

CREATE INDEX idx_matches_referee_status ON matches (referee_id, status);

CREATE TABLE match_participants (
  match_id INTEGER NOT NULL,
  user_id INTEGER NOT NULL,
  team INTEGER NOT NULL CHECK (team IN (1, 2)),
  UNIQUE (match_id, user_id)
);

CREATE INDEX idx_match_participants_user ON match_participants (user_id, match_id);

CREATE TABLE game_records (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  match_id INTEGER NOT NULL,
  game_no INTEGER NOT NULL CHECK (game_no = 1),
  team1_score INTEGER NOT NULL CHECK (team1_score >= 0),
  team2_score INTEGER NOT NULL CHECK (team2_score >= 0),
  winner_team INTEGER NOT NULL CHECK (winner_team IN (1, 2)),
  correction_count INTEGER NOT NULL DEFAULT 0 CHECK (correction_count >= 0),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (match_id, game_no)
);
