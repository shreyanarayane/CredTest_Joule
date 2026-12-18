-- Purpose: one goals row per (user, goal_type).
-- Lives in its own file that sorts AFTER users.sql: the DELETE below is DML, and with
-- foreign_keys=ON SQLite needs the parent table `users` to exist before touching `goals`.
-- Older builds inserted a new goals row on every matching transaction; collapse such duplicates
-- (keep the highest-progress row) so the unique index can be created. Safe to re-run.

DELETE FROM goals
WHERE id NOT IN (SELECT id FROM (
  SELECT id, ROW_NUMBER() OVER (PARTITION BY user_id, goal_type ORDER BY current_value DESC, id DESC) AS rn
  FROM goals) WHERE rn = 1);

CREATE UNIQUE INDEX IF NOT EXISTS idx_goals_user_type ON goals(user_id, goal_type);
