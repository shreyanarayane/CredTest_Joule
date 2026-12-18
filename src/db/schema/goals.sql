-- Purpose: DDL for the goals table.
-- Tracks progress toward a user's stated reward goal (e.g. earning ₹5,000 of rewards for a Goa trip).
-- current_value is incremented by POST /api/transactions with the ₹ reward earned (rawBenefit)
-- whenever the used card's goal_tags includes the user's active goal_type.
-- One row per (user, goal_type), enforced by z_goals_unique.sql.

CREATE TABLE IF NOT EXISTS goals (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id       INTEGER NOT NULL REFERENCES users(id),
  goal_type     TEXT    NOT NULL,
  target_value  REAL    NOT NULL,
  current_value REAL    NOT NULL DEFAULT 0,
  updated_at    INTEGER NOT NULL DEFAULT (strftime('%s','now'))
);
