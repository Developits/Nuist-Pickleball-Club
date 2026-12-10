-- Everyday challenges (ARCHITECTURE.md §3, PRD §4.2). Category is derived
-- server-side from format + DB genders at creation (T-202) and stored.
-- Lifecycle: pending -> accepted (everyone accepted) -> started (match
-- created, T-304) -> completed / voided; pending|accepted -> declined |
-- expired (3 days after creation, enforced lazily + by T-804 job later).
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

CREATE INDEX idx_challenges_status_expires ON challenges (status, expires_at);
CREATE INDEX idx_challenges_creator ON challenges (created_by, status);
CREATE INDEX idx_challenges_referee ON challenges (referee_id, status);

CREATE TABLE challenge_participants (
  challenge_id INTEGER NOT NULL,
  user_id INTEGER NOT NULL,
  team INTEGER NOT NULL CHECK (team IN (1, 2)),
  accepted_at TEXT,
  UNIQUE (challenge_id, user_id)
);

CREATE INDEX idx_challenge_participants_user
  ON challenge_participants (user_id, challenge_id);
