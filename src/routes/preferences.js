/**
 * src/routes/preferences.js
 * Purpose: User reward preference onboarding.
 * Stores the user's explicitly stated earning preference and goal — this is NOT inferred,
 * the user is asked directly (earningPreference, goalType) during onboarding.
 * One active row per user; updates use INSERT OR REPLACE (upsert).
 */

'use strict';

const express = require('express');
const requireAuth = require('../middleware/requireAuth');

const router = express.Router();

const VALID_EARNING_PREFS = ['cashback', 'points', 'miles'];
const VALID_GOAL_TYPES    = ['travel', 'cashback', 'none'];

// ---------------------------------------------------------------------------
// POST /api/preferences
// ---------------------------------------------------------------------------
router.post('/', requireAuth, (req, res, next) => {
  try {
    const db = req.app.locals.db;
    const { earningPreference, goalType, targetLabel, targetValue } = req.body;

    if (!earningPreference || !goalType) {
      return res.status(400).json({ error: 'earningPreference and goalType are required' });
    }
    if (!VALID_EARNING_PREFS.includes(earningPreference)) {
      return res.status(400).json({ error: `earningPreference must be one of: ${VALID_EARNING_PREFS.join(', ')}` });
    }
    if (!VALID_GOAL_TYPES.includes(goalType)) {
      return res.status(400).json({ error: `goalType must be one of: ${VALID_GOAL_TYPES.join(', ')}` });
    }

    db.prepare(`
      INSERT OR REPLACE INTO preferences (user_id, earning_preference, goal_type, target_label, target_value, updated_at)
      VALUES (?, ?, ?, ?, ?, strftime('%s','now'))
    `).run(req.user.userId, earningPreference, goalType, targetLabel || null, targetValue || null);

    const pref = db.prepare('SELECT * FROM preferences WHERE user_id = ?').get(req.user.userId);
    return res.json({ preference: pref });
  } catch (err) {
    next(err);
  }
});

// ---------------------------------------------------------------------------
// GET /api/preferences
// ---------------------------------------------------------------------------
router.get('/', requireAuth, (req, res, next) => {
  try {
    const db = req.app.locals.db;
    const pref = db.prepare('SELECT * FROM preferences WHERE user_id = ?').get(req.user.userId);
    return res.json({ preference: pref || null });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
