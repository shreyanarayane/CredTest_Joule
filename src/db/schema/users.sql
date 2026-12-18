-- Purpose: DDL for the users table.
-- Stores credentials, role, trial period, and subscription status for every registered user.

CREATE TABLE IF NOT EXISTS users (
  id                  INTEGER PRIMARY KEY AUTOINCREMENT,
  email               TEXT    UNIQUE NOT NULL,
  password_hash       TEXT    NOT NULL,
  name                TEXT    NOT NULL,
  role                TEXT    NOT NULL DEFAULT 'user',          -- 'user' | 'admin'
  trial_start         INTEGER NOT NULL,                         -- Unix timestamp (seconds)
  trial_length_days   INTEGER NOT NULL DEFAULT 30,
  subscription_status TEXT    NOT NULL DEFAULT 'trial',         -- 'trial' | 'active' | 'expired'
  subscription_id     TEXT,                                     -- Razorpay subscription ID once active
  created_at          INTEGER NOT NULL DEFAULT (strftime('%s','now'))
);
