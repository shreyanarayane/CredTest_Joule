-- Purpose: DDL for the cards_master table.
-- Stores the full reward profile of every credit card in the catalogue.
-- JSON columns (category_rates, category_caps, exclusions, goal_tags) are stored as TEXT
-- and parsed in the application layer.
-- last_verified_at tracks when the card's T&C data was last confirmed by an admin;
-- NULL means it has never been re-verified since the seed run. Cards older than 90 days
-- are surfaced by GET /api/admin/cards/stale.

CREATE TABLE IF NOT EXISTS cards_master (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  bank            TEXT    NOT NULL,
  name            TEXT    NOT NULL UNIQUE,
  network         TEXT    NOT NULL,                        -- 'Visa' | 'Mastercard' | 'RuPay' | 'Amex'
  reward_type     TEXT    NOT NULL,                        -- 'cashback' | 'points' | 'miles'
  base_rate       REAL    NOT NULL,                        -- e.g. 0.01 = 1%
  category_rates  TEXT    NOT NULL DEFAULT '{}',           -- JSON: { "food_delivery": 0.05 }
  category_caps   TEXT    NOT NULL DEFAULT '{}',           -- JSON: { "food_delivery": 1000 } monthly ₹ cap
  exclusions      TEXT    NOT NULL DEFAULT '[]',           -- JSON array of excluded categories
  goal_tags       TEXT    NOT NULL DEFAULT '[]',           -- JSON array e.g. ["travel"]
  last_verified_at INTEGER                                 -- Unix timestamp; NULL = never verified post-seed
);
