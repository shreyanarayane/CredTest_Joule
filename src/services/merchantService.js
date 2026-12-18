/**
 * src/services/merchantService.js
 * Purpose: Merchant detection service.
 * Maps raw payment merchant strings (as they appear in bank statements) to spend categories
 * using substring pattern matching against the merchants table.
 *
 * Accuracy note: substring matching achieves ~80% accuracy with the seed dataset.
 * Accuracy improves as more merchant patterns are added via the merchants table.
 * Unmatched merchants fall back to 'general' and are logged for future pattern addition.
 */

'use strict';

/**
 * Detects the spend category for a raw merchant string.
 *
 * @param {string} rawInput - Raw merchant name from bank statement or user input
 * @param {import('better-sqlite3').Database} db - better-sqlite3 database instance
 * @returns {string} Spend category (e.g. 'food_delivery', 'travel') or 'general' if unmatched
 */
function detectMerchant(rawInput, db) {
  if (!rawInput || typeof rawInput !== 'string') {
    console.warn('[merchantService] detectMerchant called with empty/invalid input');
    return 'general';
  }

  const lowered = rawInput.toLowerCase().trim();
  const rows = db.prepare('SELECT pattern, category FROM merchants').all();

  for (const row of rows) {
    if (lowered.includes(row.pattern)) {
      return row.category;
    }
  }

  // No pattern matched — log for ops review and return fallback category
  console.log(`[merchantService] unmatched merchant: ${rawInput} — returning 'general'`);
  return 'general';
}

/**
 * Returns all merchant patterns in the database.
 * Useful for admin/debug views.
 *
 * @param {import('better-sqlite3').Database} db
 * @returns {Array<{ id: number, pattern: string, category: string }>}
 */
function getAllMerchants(db) {
  return db.prepare('SELECT * FROM merchants ORDER BY category, pattern').all();
}

module.exports = { detectMerchant, getAllMerchants };
