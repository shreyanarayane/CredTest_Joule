-- Purpose: DDL for the offers table.
-- Time-boxed bank/merchant offers (e.g. "10% off on Amazon with HDFC, max ₹500").
-- An offer can be pinned to a card, a category, a merchant substring, or any combination;
-- NULL means "any". Offer benefit is added to rawBenefit inside scoreCard().

CREATE TABLE IF NOT EXISTS offers (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  card_id          INTEGER REFERENCES cards_master(id),  -- NULL = any card
  category         TEXT,                                 -- NULL = any category
  merchant_pattern TEXT,                                 -- lowercase substring; NULL = any merchant
  title            TEXT    NOT NULL,
  kind             TEXT    NOT NULL DEFAULT 'percent',   -- 'percent' (value=0.10 for 10%) | 'flat' (value in ₹)
  value            REAL    NOT NULL,
  max_benefit      REAL,                                 -- ₹ cap on a single use; NULL = uncapped
  min_spend        REAL    NOT NULL DEFAULT 0,
  valid_from       INTEGER,                              -- Unix ts; NULL = already live
  valid_until      INTEGER,                              -- Unix ts; NULL = no expiry
  active           INTEGER NOT NULL DEFAULT 1,
  created_at       INTEGER NOT NULL DEFAULT (strftime('%s','now'))
);
