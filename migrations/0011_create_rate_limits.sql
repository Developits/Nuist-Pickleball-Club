-- Fixed-window rate-limit counters (T-802), one row per bucket/key/minute.
-- Written by functions/_middleware.ts on mutating/auth traffic; old
-- windows are pruned opportunistically by key. Keys are "ip|user-part"
-- strings (never tokens or passwords).
CREATE TABLE rate_limits (
  bucket TEXT NOT NULL,
  key TEXT NOT NULL,
  window_start INTEGER NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (bucket, key, window_start)
);
