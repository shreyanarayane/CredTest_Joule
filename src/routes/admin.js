/**
 * src/routes/admin.js
 * Purpose: Admin-gated card ingestion endpoints.
 * All routes require requireAuth + requireAdmin (role='admin').
 * On every successful card upsert, an async re-scoring job is triggered via jobQueue.
 * last_verified_at is set to now() on every upsert — used by the stale-card report.
 */

'use strict';

const express = require('express');
const requireAuth  = require('../middleware/requireAuth');
const requireAdmin = require('../middleware/requireAdmin');
const { scheduleRescore } = require('../utils/jobQueue');

const router = express.Router();

// All admin routes require both auth AND admin role
router.use(requireAuth, requireAdmin);

// ---------------------------------------------------------------------------
// POST /api/admin/cards — upsert a single card
// ---------------------------------------------------------------------------
router.post('/cards', (req, res, next) => {
  try {
    const db = req.app.locals.db;
    const { bank, name, network, reward_type, base_rate, category_rates, category_caps, exclusions, goal_tags } = req.body;

    if (!bank || !name || !network || !reward_type || base_rate === undefined) {
      return res.status(400).json({ error: 'bank, name, network, reward_type, and base_rate are required' });
    }

    const now = Math.floor(Date.now() / 1000);

    db.prepare(`
      INSERT INTO cards_master (bank, name, network, reward_type, base_rate, category_rates, category_caps, exclusions, goal_tags, last_verified_at)
      VALUES (@bank, @name, @network, @reward_type, @base_rate, @category_rates, @category_caps, @exclusions, @goal_tags, @last_verified_at)
      ON CONFLICT(name) DO UPDATE SET
        bank             = excluded.bank,
        network          = excluded.network,
        reward_type      = excluded.reward_type,
        base_rate        = excluded.base_rate,
        category_rates   = excluded.category_rates,
        category_caps    = excluded.category_caps,
        exclusions       = excluded.exclusions,
        goal_tags        = excluded.goal_tags,
        last_verified_at = excluded.last_verified_at
    `).run({
      bank, name, network, reward_type,
      base_rate,
      category_rates:  JSON.stringify(category_rates  || {}),
      category_caps:   JSON.stringify(category_caps   || {}),
      exclusions:      JSON.stringify(exclusions       || []),
      goal_tags:       JSON.stringify(goal_tags        || []),
      last_verified_at: now,
    });

    const card = db.prepare('SELECT * FROM cards_master WHERE name = ?').get(name);

    // Trigger async re-scoring job for all users (non-blocking)
    scheduleRescore(db);

    return res.json({ card, message: 'Card upserted and re-scoring job scheduled' });
  } catch (err) {
    next(err);
  }
});

// ---------------------------------------------------------------------------
// POST /api/admin/cards/bulk — upsert multiple cards at once
// ---------------------------------------------------------------------------
router.post('/cards/bulk', (req, res, next) => {
  try {
    const db = req.app.locals.db;
    const { cards } = req.body;

    if (!Array.isArray(cards) || cards.length === 0) {
      return res.status(400).json({ error: 'cards must be a non-empty array' });
    }

    const now = Math.floor(Date.now() / 1000);
    let upserted = 0;
    const errors = [];

    const upsertStmt = db.prepare(`
      INSERT INTO cards_master (bank, name, network, reward_type, base_rate, category_rates, category_caps, exclusions, goal_tags, last_verified_at)
      VALUES (@bank, @name, @network, @reward_type, @base_rate, @category_rates, @category_caps, @exclusions, @goal_tags, @last_verified_at)
      ON CONFLICT(name) DO UPDATE SET
        bank             = excluded.bank,
        network          = excluded.network,
        reward_type      = excluded.reward_type,
        base_rate        = excluded.base_rate,
        category_rates   = excluded.category_rates,
        category_caps    = excluded.category_caps,
        exclusions       = excluded.exclusions,
        goal_tags        = excluded.goal_tags,
        last_verified_at = excluded.last_verified_at
    `);

    // Run all upserts in a single transaction for atomicity
    const bulkUpsert = db.transaction(() => {
      for (const [i, card] of cards.entries()) {
        try {
          if (!card.bank || !card.name || !card.network || !card.reward_type || card.base_rate === undefined) {
            errors.push({ index: i, name: card.name || '(unknown)', error: 'Missing required fields' });
            continue;
          }
          upsertStmt.run({
            bank:            card.bank,
            name:            card.name,
            network:         card.network,
            reward_type:     card.reward_type,
            base_rate:       card.base_rate,
            category_rates:  JSON.stringify(card.category_rates  || {}),
            category_caps:   JSON.stringify(card.category_caps   || {}),
            exclusions:      JSON.stringify(card.exclusions       || []),
            goal_tags:       JSON.stringify(card.goal_tags        || []),
            last_verified_at: now,
          });
          upserted++;
        } catch (err) {
          errors.push({ index: i, name: card.name || '(unknown)', error: err.message });
        }
      }
    });

    bulkUpsert();

    // Fire one re-scoring job after all upserts complete (non-blocking)
    scheduleRescore(db);

    return res.json({ upserted, errors });
  } catch (err) {
    next(err);
  }
});

// ---------------------------------------------------------------------------
// GET /api/admin/cards/stale — cards not re-verified in 90+ days
// ---------------------------------------------------------------------------
router.get('/cards/stale', (req, res, next) => {
  try {
    const db = req.app.locals.db;
    const ninetyDaysAgo = Math.floor(Date.now() / 1000) - 90 * 86400;

    const stale = db.prepare(`
      SELECT *,
        CASE
          WHEN last_verified_at IS NULL THEN NULL
          ELSE CAST((strftime('%s','now') - last_verified_at) / 86400 AS INTEGER)
        END AS daysSinceVerified
      FROM cards_master
      WHERE last_verified_at IS NULL OR last_verified_at < ?
      ORDER BY last_verified_at ASC NULLS FIRST
    `).all(ninetyDaysAgo);

    return res.json({ staleCards: stale, count: stale.length });
  } catch (err) {
    next(err);
  }
});

// ---------------------------------------------------------------------------
// POST /api/admin/offers — create an offer; GET lists all; DELETE /:id switches one off
// Offers feed scoreCard() immediately (no re-score job needed — they are looked up per request).
// ---------------------------------------------------------------------------
router.post('/offers', (req, res, next) => {
  try {
    const db = req.app.locals.db;
    const { cardId, category, merchantPattern, title, kind = 'percent', value, maxBenefit, minSpend = 0, validFrom, validUntil } = req.body;
    if (!title || typeof value !== 'number' || !(value > 0)) {
      return res.status(400).json({ error: 'title and a positive numeric value are required' });
    }
    if (!['percent', 'flat'].includes(kind)) return res.status(400).json({ error: "kind must be 'percent' or 'flat'" });
    if (kind === 'percent' && value > 1) return res.status(400).json({ error: 'percent offers use a fraction, e.g. 0.10 for 10%' });
    if (cardId && !db.prepare('SELECT 1 FROM cards_master WHERE id = ?').get(cardId)) {
      return res.status(400).json({ error: 'cardId not found' });
    }
    const r = db.prepare(`
      INSERT INTO offers (card_id, category, merchant_pattern, title, kind, value, max_benefit, min_spend, valid_from, valid_until)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(cardId || null, category || null, merchantPattern ? String(merchantPattern).toLowerCase() : null,
           title, kind, value, maxBenefit ?? null, minSpend, validFrom ?? null, validUntil ?? null);
    return res.status(201).json({ offer: db.prepare('SELECT * FROM offers WHERE id = ?').get(r.lastInsertRowid) });
  } catch (err) { next(err); }
});

router.get('/offers', (req, res, next) => {
  try {
    return res.json({ offers: req.app.locals.db.prepare('SELECT * FROM offers ORDER BY id DESC').all() });
  } catch (err) { next(err); }
});

router.delete('/offers/:id', (req, res, next) => {
  try {
    const r = req.app.locals.db.prepare('UPDATE offers SET active = 0 WHERE id = ?').run(req.params.id);
    if (!r.changes) return res.status(404).json({ error: 'offer not found' });
    return res.json({ ok: true });
  } catch (err) { next(err); }
});

module.exports = router;
