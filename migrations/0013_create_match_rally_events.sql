-- Everyday-match live scoring (Epic 11): toss/choice/first-server setup
-- plus append-only rally events replayed through the shared scoring engine.
ALTER TABLE matches ADD COLUMN setup_json TEXT;

CREATE TABLE match_rally_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  match_id INTEGER NOT NULL REFERENCES matches (id),
  seq INTEGER NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('rally', 'undo')),
  winner_team INTEGER CHECK (winner_team IN (1, 2)),
  created_at TEXT NOT NULL,
  UNIQUE (match_id, seq)
);

CREATE INDEX idx_match_rally_events_match_seq
  ON match_rally_events (match_id, seq);
