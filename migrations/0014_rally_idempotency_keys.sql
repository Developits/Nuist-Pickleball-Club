-- Client-generated idempotency keys for rally/undo taps (offline-tolerant
-- referee scoring): a retry after a lost response replays the recorded
-- event instead of counting the rally twice. NULL for legacy rows and
-- for clients that do not send a key.
ALTER TABLE rally_events ADD COLUMN client_key TEXT;
CREATE UNIQUE INDEX idx_rally_events_client_key
  ON rally_events (fixture_id, client_key) WHERE client_key IS NOT NULL;

ALTER TABLE match_rally_events ADD COLUMN client_key TEXT;
CREATE UNIQUE INDEX idx_match_rally_events_client_key
  ON match_rally_events (match_id, client_key) WHERE client_key IS NOT NULL;
