-- Purpose: DDL for the subscriptions table.
-- Tracks each Razorpay subscription/order created by a user.
-- verified_at is set only by the server-to-server webhook — never by the client-side verify call.

CREATE TABLE IF NOT EXISTS subscriptions (
  id                        INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id                   INTEGER NOT NULL REFERENCES users(id),
  razorpay_subscription_id  TEXT,
  razorpay_order_id         TEXT,
  plan                      TEXT    NOT NULL,                   -- 'monthly' | 'annual'
  status                    TEXT    NOT NULL DEFAULT 'created', -- 'created' | 'verified' | 'active'
  verified_at               INTEGER,                            -- set when webhook confirms activation
  created_at                INTEGER NOT NULL DEFAULT (strftime('%s','now'))
);
