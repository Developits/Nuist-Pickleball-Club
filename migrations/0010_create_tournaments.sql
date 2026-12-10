-- Supervisor tournaments (PRD §6, ARCHITECTURE.md §3): tournament +
-- categories, entries, referee roster, bracket fixtures (created by the
-- draw in T-601/602), referee assignment history, and the append-only
-- rally-event log for point-by-point live scoring (T-701+). Tournament
-- results NEVER touch season ratings (separate tables, no rating writes).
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

CREATE TABLE tournament_categories (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tournament_id INTEGER NOT NULL,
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

CREATE TABLE tournament_entries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tournament_id INTEGER NOT NULL,
  category TEXT NOT NULL CHECK (category IN (
    'mens_singles', 'womens_singles', 'mens_doubles',
    'womens_doubles', 'mixed_doubles'
  )),
  registrant_id INTEGER NOT NULL,
  partner_id INTEGER,
  registrant_student_id TEXT NOT NULL,
  partner_student_id TEXT,
  created_at TEXT NOT NULL,
  UNIQUE (tournament_id, category, registrant_id)
);

-- One partner slot per student per category (registrant uniqueness is the
-- table constraint above; cross-slot conflicts are checked in app code).
CREATE UNIQUE INDEX idx_tournament_entries_partner
  ON tournament_entries (tournament_id, category, partner_id)
  WHERE partner_id IS NOT NULL;

CREATE INDEX idx_tournament_entries_student
  ON tournament_entries (registrant_student_id);
CREATE INDEX idx_tournament_entries_partner_student
  ON tournament_entries (partner_student_id);

CREATE TABLE referee_roster (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tournament_id INTEGER NOT NULL,
  user_id INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE (tournament_id, user_id)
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

CREATE INDEX idx_fixtures_tournament_category
  ON fixtures (tournament_id, category, round_no, position);
CREATE INDEX idx_fixtures_referee_status ON fixtures (referee_id, status);

CREATE TABLE fixture_participants (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  fixture_id INTEGER NOT NULL,
  user_id INTEGER NOT NULL,
  team INTEGER NOT NULL CHECK (team IN (1, 2)),
  created_at TEXT NOT NULL,
  UNIQUE (fixture_id, user_id)
);

CREATE INDEX idx_fixture_participants_user ON fixture_participants (user_id, fixture_id);

CREATE TABLE referee_assignments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  fixture_id INTEGER NOT NULL,
  referee_id INTEGER NOT NULL,
  source TEXT NOT NULL CHECK (source IN ('system', 'override')),
  assigned_by INTEGER,
  created_at TEXT NOT NULL
);

CREATE INDEX idx_referee_assignments_fixture ON referee_assignments (fixture_id, id);

-- Append-only point-by-point log (tournaments only). Undo is a
-- compensating 'undo' event, never a delete (ARCHITECTURE.md §4.2).
CREATE TABLE rally_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  fixture_id INTEGER NOT NULL,
  game_no INTEGER NOT NULL,
  seq INTEGER NOT NULL,
  kind TEXT NOT NULL DEFAULT 'rally' CHECK (kind IN ('rally', 'undo')),
  rally_winner_team INTEGER,
  snapshot TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE (fixture_id, seq),
  CHECK (
    (kind = 'rally' AND rally_winner_team IN (1, 2))
    OR (kind = 'undo' AND rally_winner_team IS NULL)
  )
);

CREATE INDEX idx_rally_events_fixture ON rally_events (fixture_id, seq);
