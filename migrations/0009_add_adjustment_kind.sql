-- Distinguish original applications from compensating reversals
-- (score corrections T-304, supervisor voids T-306). Existing rows are
-- all original applications.
ALTER TABLE rating_adjustments
  ADD COLUMN kind TEXT NOT NULL DEFAULT 'apply' CHECK (kind IN ('apply', 'reversal'));
