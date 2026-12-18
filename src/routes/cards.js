/**
 * src/routes/cards.js
 * Purpose: User card wallet management and new-card suggestions.
 * Covers: catalogue browse, adding/removing cards from wallet, and cross-sell suggestions.
 */

'use strict';

const express = require('express');
const requireAuth = require('../middleware/requireAuth');
const requireActiveAccess = require('../middleware/requireActiveAccess');
const { getSuggestions } = require('../services/suggestionService');

const router = express.Router();

// ---------------------------------------------------------------------------
// GET /api/cards — browse the full card catalogue
// ---------------------------------------------------------------------------
router.get('/', requireAuth, (req, res, next) => {
  try {
    const db = req.app.locals.db;
    const cards = db.prepare('SELECT * FROM cards_master ORDER BY bank, name').all();
    return res.json({ cards });
  } catch (err) {
    next(err);
  }
});

// ---------------------------------------------------------------------------
// GET /api/cards/wallet — user's held cards
// ---------------------------------------------------------------------------
router.get('/wallet', requireAuth, (req, res, next) => {
  try {
    const db = req.app.locals.db;
    const wallet = db.prepare(`
      SELECT uc.id AS wallet_id, uc.last4, uc.added_date, cm.*
      FROM user_cards uc
      JOIN cards_master cm ON uc.card_id = cm.id
      WHERE uc.user_id = ?
      ORDER BY uc.added_date DESC
    `).all(req.user.userId);
    return res.json({ wallet });
  } catch (err) {
    next(err);
  }
});

// ---------------------------------------------------------------------------
// POST /api/cards/wallet — add a card to wallet
// ---------------------------------------------------------------------------
router.post('/wallet', requireAuth, (req, res, next) => {
  try {
    const db = req.app.locals.db;
    const { cardId, last4 } = req.body;

    if (!cardId) {
      return res.status(400).json({ error: 'cardId is required' });
    }

    // Verify card exists
    const card = db.prepare('SELECT id FROM cards_master WHERE id = ?').get(cardId);
    if (!card) {
      return res.status(404).json({ error: 'Card not found in catalogue' });
    }

    try {
      db.prepare(`
        INSERT INTO user_cards (user_id, card_id, last4) VALUES (?, ?, ?)
      `).run(req.user.userId, cardId, last4 || null);
    } catch (err) {
      if (err.message.includes('UNIQUE constraint failed')) {
        return res.status(409).json({ error: 'You already have this card in your wallet' });
      }
      throw err;
    }

    const wallet = db.prepare(`
      SELECT uc.id AS wallet_id, uc.last4, uc.added_date, cm.*
      FROM user_cards uc
      JOIN cards_master cm ON uc.card_id = cm.id
      WHERE uc.user_id = ?
      ORDER BY uc.added_date DESC
    `).all(req.user.userId);

    return res.status(201).json({ message: 'Card added to wallet', wallet });
  } catch (err) {
    next(err);
  }
});

// ---------------------------------------------------------------------------
// DELETE /api/cards/wallet/:cardId — remove a card from wallet
// ---------------------------------------------------------------------------
router.delete('/wallet/:cardId', requireAuth, (req, res, next) => {
  try {
    const db = req.app.locals.db;
    const { cardId } = req.params;

    const result = db.prepare(
      'DELETE FROM user_cards WHERE user_id = ? AND card_id = ?'
    ).run(req.user.userId, cardId);

    if (result.changes === 0) {
      return res.status(404).json({ error: 'Card not found in your wallet' });
    }

    return res.json({ message: 'Card removed from wallet' });
  } catch (err) {
    next(err);
  }
});

// ---------------------------------------------------------------------------
// GET /api/cards/suggestions — top 3 new-card suggestions (gated)
// ---------------------------------------------------------------------------
router.get('/suggestions', requireAuth, (req, res, next) => {
  // requireActiveAccess is applied inline via factory so db is available
  const db = req.app.locals.db;
  requireActiveAccess(db)(req, res, () => {
    try {
      const suggestions = getSuggestions({ userId: req.user.userId, db });
      return res.json({ suggestions });
    } catch (err) {
      next(err);
    }
  });
});

module.exports = router;
