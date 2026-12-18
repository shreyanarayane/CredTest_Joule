/**
 * src/routes/transactions.js
 * Purpose: Transaction confirmation and history.
 * Records the card the user actually used, computes reward earned, and calculates
 * savings vs. the user's most-used other card (baseline-card approach).
 *
 * Zero-baseline edge case: if the user has no other cards with transactions yet,
 * baselineBenefit = 0 and savings = 0. This is intentional — never null, never crash.
 */

'use strict';

const express = require('express');
const requireAuth = require('../middleware/requireAuth');
const { detectMerchant } = require('../services/merchantService');
const { scoreCard } = require('../services/scoringEngine');
const { getApplicableOffers } = require('../services/offerService');
const { addGoalProgress } = require('../services/goalService');

const router = express.Router();

// ---------------------------------------------------------------------------
// POST /api/transactions — confirm a purchase
// ---------------------------------------------------------------------------
router.post('/', requireAuth, (req, res, next) => {
  try {
    const db = req.app.locals.db;
    const { merchantRaw, amount, cardId, category: providedCategory } = req.body;

    if (!merchantRaw || !amount || !cardId) {
      return res.status(400).json({ error: 'merchantRaw, amount, and cardId are required' });
    }
    if (typeof amount !== 'number' || amount <= 0) {
      return res.status(400).json({ error: 'amount must be a positive number' });
    }

    const userId = req.user.userId;

    // Verify user holds this card
    const userCard = db.prepare(
      'SELECT * FROM user_cards WHERE user_id = ? AND card_id = ?'
    ).get(userId, cardId);
    if (!userCard) {
      return res.status(400).json({ error: 'You do not hold this card in your wallet' });
    }

    // Detect category
    const category = providedCategory || detectMerchant(merchantRaw, db);

    // Load the used card
    const card = db.prepare('SELECT * FROM cards_master WHERE id = ?').get(cardId);

    // Load user preferences
    const pref = db.prepare('SELECT * FROM preferences WHERE user_id = ?').get(userId)
      || { earning_preference: 'cashback', goal_type: 'none' };

    // Monthly spend in category on this card (for cap calculation)
    const now = new Date();
    const monthStart = Math.floor(new Date(now.getFullYear(), now.getMonth(), 1).getTime() / 1000);
    const monthlySpent = db.prepare(`
      SELECT COALESCE(SUM(amount), 0) AS total
      FROM transactions
      WHERE user_id = ? AND card_id = ? AND category = ? AND created_at >= ?
    `).get(userId, cardId, category, monthStart);

    // Compute rawBenefit for the used card
    const { rawBenefit } = scoreCard({
      card,
      category,
      amount,
      monthlySpentInCategory: monthlySpent.total,
      userPreference: pref,
      offers: getApplicableOffers({ db, cardId, category, merchantRaw, amount }),
    });

    // ---------------------------------------------------------------------------
    // Determine baseline card: the card in user_cards (excluding used card)
    // with the highest transaction count in the last 30 days.
    // Zero-baseline edge case: if no other card has transactions, return 0s.
    // ---------------------------------------------------------------------------
    const thirtyDaysAgo = Math.floor(Date.now() / 1000) - 30 * 86400;
    const baselineRow = db.prepare(`
      SELECT t.card_id, COUNT(*) AS txn_count
      FROM transactions t
      JOIN user_cards uc ON uc.card_id = t.card_id AND uc.user_id = t.user_id
      WHERE t.user_id = ? AND t.card_id != ? AND t.created_at >= ?
      GROUP BY t.card_id
      ORDER BY txn_count DESC
      LIMIT 1
    `).get(userId, cardId, thirtyDaysAgo);

    let baselineBenefit = 0;
    let savings = 0;

    if (baselineRow) {
      const baselineCard = db.prepare('SELECT * FROM cards_master WHERE id = ?').get(baselineRow.card_id);
      const baselineMonthlySpent = db.prepare(`
        SELECT COALESCE(SUM(amount), 0) AS total
        FROM transactions
        WHERE user_id = ? AND card_id = ? AND category = ? AND created_at >= ?
      `).get(userId, baselineRow.card_id, category, monthStart);

      const baselineResult = scoreCard({
        card: baselineCard,
        category,
        amount,
        monthlySpentInCategory: baselineMonthlySpent.total,
        userPreference: pref,
        offers: getApplicableOffers({ db, cardId: baselineRow.card_id, category, merchantRaw, amount }),
      });

      baselineBenefit = baselineResult.rawBenefit;
      savings = rawBenefit - baselineBenefit;
    }
    // If baselineRow is null (new user, single-card wallet), baselineBenefit and savings stay 0

    // Insert transaction record
    const insertResult = db.prepare(`
      INSERT INTO transactions (user_id, card_id, merchant_raw, category, amount, raw_benefit, baseline_benefit, savings)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(userId, cardId, merchantRaw, category, amount, rawBenefit, baselineBenefit, savings);

    // Goal progress grows by the ₹ reward earned, once per (user, goal) row
    const goalProgress = addGoalProgress({ db, userId, card, benefit: rawBenefit, pref });

    return res.status(201).json({
      transaction: {
        id: insertResult.lastInsertRowid,
        category,
        rawBenefit,
        baselineBenefit,
        savings,
      },
      goalProgress,
    });
  } catch (err) {
    next(err);
  }
});

// ---------------------------------------------------------------------------
// GET /api/transactions — paginated transaction history
// ---------------------------------------------------------------------------
router.get('/', requireAuth, (req, res, next) => {
  try {
    const db = req.app.locals.db;
    const limit  = Math.min(parseInt(req.query.limit)  || 30, 100);
    const offset = parseInt(req.query.offset) || 0;

    const rows = db.prepare(`
      SELECT t.*, cm.name AS card_name, cm.bank
      FROM transactions t
      JOIN cards_master cm ON t.card_id = cm.id
      WHERE t.user_id = ?
      ORDER BY t.created_at DESC
      LIMIT ? OFFSET ?
    `).all(req.user.userId, limit, offset);

    const total = db.prepare(
      'SELECT COUNT(*) AS count FROM transactions WHERE user_id = ?'
    ).get(req.user.userId).count;

    return res.json({ transactions: rows, total, limit, offset });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
