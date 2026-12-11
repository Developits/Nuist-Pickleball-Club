-- Public notices (DESIGN.md §4/§6): supervisor-published announcements
-- shown on the guest home page. Pinned notices sort first.
CREATE TABLE notices (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  pinned INTEGER NOT NULL DEFAULT 0 CHECK (pinned IN (0, 1)),
  created_by INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX idx_notices_pinned_created ON notices (pinned DESC, created_at DESC);
