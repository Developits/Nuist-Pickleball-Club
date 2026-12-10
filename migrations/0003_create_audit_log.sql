-- Audit log (ARCHITECTURE.md §3, AGENT.md §4). Landed early in T-104 for
-- supervisor user-management actions; T-801 expands coverage to voids,
-- draw events, referee overrides, walkovers, etc.
-- Actor/target identifiers are snapshots (TEXT student_id, nullable ids)
-- with NO foreign keys, so entries survive user removal.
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

CREATE INDEX idx_audit_log_target ON audit_log (target_student_id);
CREATE INDEX idx_audit_log_created ON audit_log (created_at);
