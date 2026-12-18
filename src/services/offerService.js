/**
 * src/services/offerService.js
 * Purpose: Finds the offers that apply to one card for one purchase.
 * Does the DB lookup + filtering so scoreCard() can stay pure — it just receives the result.
 */

'use strict';

/**
 * @param {object} p
 * @param {import('better-sqlite3').Database} p.db
 * @param {number} p.cardId
 * @param {string} p.category
 * @param {string} p.merchantRaw
 * @param {number} p.amount
 * @param {number} [p.nowTs] - Unix seconds; injectable for tests
 * @returns {Array} offer rows that are live and match this card/category/merchant/amount
 */
function getApplicableOffers({ db, cardId, category, merchantRaw, amount, nowTs = Math.floor(Date.now() / 1000) }) {
  const merchant = String(merchantRaw || '').toLowerCase();
  return db.prepare(`
    SELECT * FROM offers
    WHERE active = 1
      AND (card_id IS NULL OR card_id = ?)
      AND (category IS NULL OR category = ?)
      AND (valid_from  IS NULL OR valid_from  <= ?)
      AND (valid_until IS NULL OR valid_until >= ?)
      AND min_spend <= ?
  `).all(cardId, category, nowTs, nowTs, amount)
    .filter(o => !o.merchant_pattern || merchant.includes(o.merchant_pattern.toLowerCase()));
}

module.exports = { getApplicableOffers };
