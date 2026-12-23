-- Course release (G14-02): database-enforced foreign keys on leaf tables.
-- SQLite cannot add FKs via ALTER, so each table is recreated with the
-- same columns/constraints plus REFERENCES, data copied by id.
-- Parent tables (users, seasons, challenges, matches, tournaments,
-- fixtures) are unchanged. Deleting a user hard-deletes only rows the
-- user owns (ratings, participants, notifications, entries); audit_log
-- and season_archive keep independent snapshots by design (see 0003/0004).
-- Pre-check on a copy: SELECT COUNT(*) FROM ratings r LEFT JOIN users u
-- ON u.id = r.user_id WHERE u.id IS NULL; (and analogues) must be 0.

CREATE TABLE ratings_new (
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
INSERT INTO ratings_new (id, user_id, season_id, category, rating, matches, wins, losses, created_at, updated_at)
  SELECT id, user_id, season_id, category, rating, matches, wins, losses, created_at, updated_at FROM ratings;
DROP TABLE ratings;
ALTER TABLE ratings_new RENAME TO ratings;
CREATE INDEX idx_ratings_leaderboard ON ratings (season_id, category, rating DESC);

CREATE TABLE challenge_participants_new (
  challenge_id INTEGER NOT NULL REFERENCES challenges (id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  team INTEGER NOT NULL CHECK (team IN (1, 2)),
  accepted_at TEXT,
  UNIQUE (challenge_id, user_id)
);
INSERT INTO challenge_participants_new (challenge_id, user_id, team, accepted_at)
  SELECT challenge_id, user_id, team, accepted_at FROM challenge_participants;
DROP TABLE challenge_participants;
ALTER TABLE challenge_participants_new RENAME TO challenge_participants;
CREATE INDEX idx_challenge_participants_user
  ON challenge_participants (user_id, challenge_id);

CREATE TABLE match_participants_new (
  match_id INTEGER NOT NULL REFERENCES matches (id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  team INTEGER NOT NULL CHECK (team IN (1, 2)),
  UNIQUE (match_id, user_id)
);
INSERT INTO match_participants_new (match_id, user_id, team)
  SELECT match_id, user_id, team FROM match_participants;
DROP TABLE match_participants;
ALTER TABLE match_participants_new RENAME TO match_participants;
CREATE INDEX idx_match_participants_user ON match_participants (user_id, match_id);

CREATE TABLE game_records_new (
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
INSERT INTO game_records_new (id, match_id, game_no, team1_score, team2_score, winner_team, correction_count, created_at, updated_at)
  SELECT id, match_id, game_no, team1_score, team2_score, winner_team, correction_count, created_at, updated_at FROM game_records;
DROP TABLE game_records;
ALTER TABLE game_records_new RENAME TO game_records;

CREATE TABLE tournament_categories_new (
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
INSERT INTO tournament_categories_new (id, tournament_id, category, enabled, entry_cap, registration_deadline, created_at)
  SELECT id, tournament_id, category, enabled, entry_cap, registration_deadline, created_at FROM tournament_categories;
DROP TABLE tournament_categories;
ALTER TABLE tournament_categories_new RENAME TO tournament_categories;

CREATE TABLE tournament_entries_new (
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
INSERT INTO tournament_entries_new (id, tournament_id, category, registrant_id, partner_id, registrant_student_id, partner_student_id, created_at)
  SELECT id, tournament_id, category, registrant_id, partner_id, registrant_student_id, partner_student_id, created_at FROM tournament_entries;
DROP TABLE tournament_entries;
ALTER TABLE tournament_entries_new RENAME TO tournament_entries;
CREATE UNIQUE INDEX idx_tournament_entries_partner
  ON tournament_entries (tournament_id, category, partner_id)
  WHERE partner_id IS NOT NULL;
CREATE INDEX idx_tournament_entries_student
  ON tournament_entries (registrant_student_id);
CREATE INDEX idx_tournament_entries_partner_student
  ON tournament_entries (partner_student_id);

CREATE TABLE fixture_participants_new (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  fixture_id INTEGER NOT NULL REFERENCES fixtures (id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  team INTEGER NOT NULL CHECK (team IN (1, 2)),
  created_at TEXT NOT NULL,
  UNIQUE (fixture_id, user_id)
);
INSERT INTO fixture_participants_new (id, fixture_id, user_id, team, created_at)
  SELECT id, fixture_id, user_id, team, created_at FROM fixture_participants;
DROP TABLE fixture_participants;
ALTER TABLE fixture_participants_new RENAME TO fixture_participants;
CREATE INDEX idx_fixture_participants_user ON fixture_participants (user_id, fixture_id);

CREATE TABLE referee_roster_new (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tournament_id INTEGER NOT NULL REFERENCES tournaments (id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  UNIQUE (tournament_id, user_id)
);
INSERT INTO referee_roster_new (id, tournament_id, user_id, created_at)
  SELECT id, tournament_id, user_id, created_at FROM referee_roster;
DROP TABLE referee_roster;
ALTER TABLE referee_roster_new RENAME TO referee_roster;

CREATE TABLE notifications_new (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  data TEXT NOT NULL DEFAULT '{}',
  read_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
INSERT INTO notifications_new (id, user_id, type, data, read_at, created_at)
  SELECT id, user_id, type, data, read_at, created_at FROM notifications;
DROP TABLE notifications;
ALTER TABLE notifications_new RENAME TO notifications;
CREATE INDEX idx_notifications_user_unread
  ON notifications (user_id, read_at, created_at DESC);

CREATE TABLE notices_new (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  pinned INTEGER NOT NULL DEFAULT 0 CHECK (pinned IN (0, 1)),
  created_by INTEGER NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
INSERT INTO notices_new (id, title, body, pinned, created_by, created_at, updated_at)
  SELECT id, title, body, pinned, created_by, created_at, updated_at FROM notices;
DROP TABLE notices;
ALTER TABLE notices_new RENAME TO notices;
CREATE INDEX idx_notices_pinned_created ON notices (pinned DESC, created_at DESC);
