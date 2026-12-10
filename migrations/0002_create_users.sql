-- Users table (ARCHITECTURE.md §3). Landed early in T-004 so the first
-- Supervisor can be seeded; the registration endpoint itself is T-101.
-- student_id: exactly 12 digits, first 4 a year 1900-2099 (PRD §3/§11).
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
