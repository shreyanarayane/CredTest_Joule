/**
 * src/services/recommendService.js
 * Purpose: Per-transaction recommendation service.
 * For a given merchant and amount, scores every card the user holds (including live offers and
 * monthly caps) and returns them ranked by finalScore, plus the pieces the app screen needs:
 *   best card, expected ₹ benefit, effect on the user's goal, and a better card they don't hold.
 *
 * Calls scoreCard() from scoringEngine.js — does NOT reimplement the formula.
 * The app only RECOMMENDS. It never moves money; the user pays in their bank/UPI app and then
 * confirms via POST /api/transactions.
 */

'use strict';

const { detectMerchant } = require('./merchantService');
const { scoreCard } = require('./scoringEngine');
const { getApplicableOffers } = require('./offerService');
const { getGoalImpact } = require('./goalService');

/**
 * @param {object} params
 * @param {number} params.userId
 * @param {string} params.merchantRaw
 * @param {number} params.amount           - ₹
 * @param {string} [params.categoryHint]   - e.g. from a QR's MCC; used only when the name is unrecognised
 * @param {import('better-sqlite3').Database} params.db
 */
function getRecommendations({ userId, merchantRaw, amount, categoryHint, db }) {
  // 1. Category: merchant-name match wins; otherwise the QR's MCC hint; otherwise 'general'
  let category = detectMerchant(merchantRaw, db);
  if (category === 'general' && categoryHint) category = categoryHint;

  // 2. Cards the user holds
  const heldCards = db.prepare(`
    SELECT cm.* FROM user_cards uc JOIN cards_master cm ON uc.card_id = cm.id WHERE uc.user_id = ?
  `).all(userId);

  // 3. Preference (neutral defaults if onboarding not done)
  const pref = db.prepare('SELECT * FROM preferences WHERE user_id = ?').get(userId)
    || { earning_preference: 'cashback', goal_type: 'none' };

  // 4. Month start for cap tracking
  const now = new Date();
  const monthStart = Math.floor(new Date(now.getFullYear(), now.getMonth(), 1).getTime() / 1000);
  const spentStmt = db.prepare(`
    SELECT COALESCE(SUM(amount), 0) AS total FROM transactions
    WHERE user_id = ? AND card_id = ? AND category = ? AND created_at >= ?
  `);

  const scoreOne = (card, withCaps) => {
    const offers = getApplicableOffers({ db, cardId: card.id, category, merchantRaw, amount });
    const monthlySpentInCategory = withCaps ? spentStmt.get(userId, card.id, category, monthStart).total : 0;
    return scoreCard({ card, category, amount, monthlySpentInCategory, userPreference: pref, offers });
  };

  if (heldCards.length === 0) {
    return { category, amount, recommendations: [], best: null, goalImpact: null, betterCardNotHeld: null };
  }

  // 5. Score held cards
  const recommendations = heldCards.map(card => {
    const r = scoreOne(card, true);
    return {
      card: { id: card.id, bank: card.bank, name: card.name, network: card.network, reward_type: card.reward_type },
      category,
      rawBenefit: r.rawBenefit,
      offerBenefit: r.offerBenefit,
      offerTitle: r.offerTitle,
      rewardTypeMatch: r.rewardTypeMatch,
      goalMatch: r.goalMatch,
      finalScore: r.finalScore,
      _cardRow: card,
    };
  }).sort((a, b) => b.finalScore - a.finalScore);

  // 6. Best card + what it does for the user's goal
  const top = recommendations[0];
  const goalImpact = getGoalImpact({ db, userId, card: top._cardRow, benefit: top.rawBenefit, pref });

  // 7. Best card the user does NOT hold, if it would beat their best held card on this purchase
  const heldIds = new Set(heldCards.map(c => c.id));
  let betterCardNotHeld = null;
  for (const card of db.prepare('SELECT * FROM cards_master').all()) {
    if (heldIds.has(card.id)) continue;
    const r = scoreOne(card, false);
    if (r.finalScore > top.finalScore && (!betterCardNotHeld || r.finalScore > betterCardNotHeld.finalScore)) {
      betterCardNotHeld = {
        card: { id: card.id, bank: card.bank, name: card.name, network: card.network, reward_type: card.reward_type },
        rawBenefit: r.rawBenefit,
        finalScore: r.finalScore,
        extraBenefit: r.rawBenefit - top.rawBenefit,
      };
    }
  }

  for (const r of recommendations) delete r._cardRow;

  return {
    category,
    amount,
    recommendations,
    best: { card: top.card, expectedBenefit: top.rawBenefit, offerTitle: top.offerTitle },
    goalImpact,
    betterCardNotHeld,
  };
}

module.exports = { getRecommendations };
