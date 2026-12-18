-- Purpose: DDL for the user_cards table.
-- Records which cards a specific user holds in their wallet.
-- A user can hold any card from cards_master; the UNIQUE constraint prevents duplicates.

CREATE TABLE IF NOT EXISTS user_cards (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER NOT NULL REFERENCES users(id),
  card_id    INTEGER NOT NULL REFERENCES cards_master(id),
  last4      TEXT,                                              -- last 4 digits of the physical card (optional)
  added_date INTEGER NOT NULL DEFAULT (strftime('%s','now')),
  UNIQUE(user_id, card_id)
);
