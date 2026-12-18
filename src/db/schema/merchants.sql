-- Purpose: DDL for the merchants table.
-- Maps lowercase substring patterns (e.g. 'swiggy') to spend categories (e.g. 'food_delivery').
-- Used by detectMerchant() in merchantService.js for real-time category inference.

CREATE TABLE IF NOT EXISTS merchants (
  id       INTEGER PRIMARY KEY AUTOINCREMENT,
  pattern  TEXT    NOT NULL UNIQUE,   -- substring to search for in lowercased merchant name
  category TEXT    NOT NULL           -- e.g. 'food_delivery', 'travel', 'fuel', 'grocery'
);
