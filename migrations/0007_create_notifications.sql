-- In-app notifications (PRD §7, ARCHITECTURE.md §3). In-app only in V1;
-- rows are created by challenge/match flows (T-302) and read via polling
-- endpoints until the SSE transport in T-803. `data` is a small JSON
-- object with routing refs (challengeId / matchId / category).
CREATE TABLE notifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  type TEXT NOT NULL,
  data TEXT NOT NULL DEFAULT '{}',
  read_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX idx_notifications_user_unread
  ON notifications (user_id, read_at, created_at DESC);
