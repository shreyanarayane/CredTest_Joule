-- Purpose: DDL for the preferences table.
-- Stores each user's explicitly stated reward earning preference and goal.
-- Enforced one-row-per-user via UNIQUE(user_id); upsert (INSERT OR REPLACE) on update.
-- This is NOT inferred — the user is asked directly during onboarding.

CREATE TABLE IF NOT EXISTS preferences (
  id                  INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id             INTEGER NOT NULL UNIQUE REFERENCES users(id),
  earning_preference  TEXT    NOT NULL,   -- 'cashback' | 'points' | 'miles'
  goal_type           TEXT    NOT NULL,   -- 'travel' | 'cashback' | 'none'
  target_label        TEXT,               -- e.g. "Goa trip", optional
  target_value        REAL,              -- e.g. 5000.00 (₹), optional
  updated_at          INTEGER NOT NULL DEFAULT (strftime('%s','now'))
);
