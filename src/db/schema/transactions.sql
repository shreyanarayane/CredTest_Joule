-- Purpose: DDL for the transactions table.
-- Records every confirmed purchase: which card was used, the detected category,
-- the actual reward earned (raw_benefit), and the savings vs. the baseline card.
--
-- IMPORTANT — zero-baseline edge case:
--   baseline_benefit and savings are DEFAULT 0 (not nullable) because a brand-new user
--   has no "most-used other card" yet. These fields must never be NULL.
--   Returning { baselineBenefit: 0, savings: 0 } for the first transaction is intentional
--   behaviour — the application layer must honour this and must not throw or return NaN.

CREATE TABLE IF NOT EXISTS transactions (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id          INTEGER NOT NULL REFERENCES users(id),
  card_id          INTEGER NOT NULL REFERENCES cards_master(id),
  merchant_raw     TEXT    NOT NULL,
  category         TEXT    NOT NULL,
  amount           REAL    NOT NULL,
  raw_benefit      REAL    NOT NULL,
  baseline_benefit REAL    NOT NULL DEFAULT 0,  -- 0 when no baseline card exists yet
  savings          REAL    NOT NULL DEFAULT 0,   -- 0 when no baseline card exists yet
  created_at       INTEGER NOT NULL DEFAULT (strftime('%s','now'))
);
