/**
 * src/services/suggestionService.js
 * Purpose: Per-user new-card suggestion service (cross-sell ranking).
 * Runs every card in cards_master (excluding ones the user holds) through the SAME
 * scoreCard() function from scoringEngine.js against the user's real last-30-days
 * transaction history. Returns the top 3 cards by projected monthly benefit increase.
 *
 * IMPORTANT: This service calls scoreCard() from scoringEngine.js — it does NOT
 * reimplement the scoring formula. One engine, two callers.
 */

'use strict';

const { scoreCard } = require('./scoringEngine');

/**
 * Suggests the top 3 cards the user does not currently hold, ranked by
 * projected monthly benefit increase over their current best card.
 *
 * @param {object} params
 * @param {number} params.userId - Authenticated user's ID
 * @param {import('better-sqlite3').Database} params.db
 *
 * @returns {Array<{ card: object, projectedMonthlyScore: number, projectedIncrease: number }>}
 */
function getSuggestions({ userId, db }) {
  // 1. Load user's last 30 days of transactions
  const thirtyDaysAgo = Math.floor(Date.now() / 1000) - 30 * 86400;
  const recentTxns = db.prepare(`
    SELECT category, amount, card_id
    FROM transactions
    WHERE user_id = ? AND created_at >= ?
  `).all(userId, thirtyDaysAgo);

  if (recentTxns.length === 0) {
    // No transaction history — cannot project benefit; return empty suggestions
    return [];
  }

  // 2. Load user's reward preference
  const pref = db.prepare('SELECT * FROM preferences WHERE user_id = ?').get(userId)
    || { earning_preference: 'cashback', goal_type: 'none' };

  // 3. Load card IDs the user already holds (to exclude them from suggestions)
  const heldCardIds = new Set(
    db.prepare('SELECT card_id FROM user_cards WHERE user_id = ?').all(userId).map(r => r.card_id)
  );

  // 4. Load all cards NOT held by the user
  const candidateCards = db.prepare('SELECT * FROM cards_master').all()
    .filter(c => !heldCardIds.has(c.id));

  // 5. Load all cards the user holds (for computing their current best baseline)
  const heldCards = db.prepare(`
    SELECT cm.* FROM user_cards uc JOIN cards_master cm ON uc.card_id = cm.id WHERE uc.user_id = ?
  `).all(userId);

  // 6. Helper: sum scoreCard() across all recent transactions for a given card
  //    monthlySpentInCategory is set to 0 for projection (we're projecting, not capping past spend)
  function projectMonthlyScore(card) {
    let total = 0;
    for (const txn of recentTxns) {
      const result = scoreCard({
        card,
        category: txn.category,
        amount: txn.amount,
        monthlySpentInCategory: 0,  // projection: ignore past accumulation
        userPreference: pref,
      });
      total += result.finalScore;
    }
    return total;
  }

  // 7. Find the user's current best-card projected score
  let currentBestScore = 0;
  for (const card of heldCards) {
    const score = projectMonthlyScore(card);
    if (score > currentBestScore) currentBestScore = score;
  }

  // 8. Score every candidate card and compute projected increase
  const suggestions = candidateCards
    .map(card => ({
      card: {
        id: card.id,
        bank: card.bank,
        name: card.name,
        network: card.network,
        reward_type: card.reward_type,
        goal_tags: card.goal_tags,
      },
      projectedMonthlyScore: projectMonthlyScore(card),
    }))
    .map(s => ({
      ...s,
      projectedIncrease: s.projectedMonthlyScore - currentBestScore,
    }))
    .filter(s => s.projectedIncrease > 0)
    .sort((a, b) => b.projectedIncrease - a.projectedIncrease)
    .slice(0, 3);

  return suggestions;
}

module.exports = { getSuggestions };
