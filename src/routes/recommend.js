/**
 * src/routes/recommend.js
 * Purpose: Per-transaction card recommendation endpoint.
 * Protected by requireActiveAccess — returns 402 after trial expiry with no active sub.
 * Always returns both rawBenefit (actual ₹) and finalScore (weighted) per card so the
 * user can see the real reward alongside the ranking signal.
 */

'use strict';

const express = require('express');
const requireAuth = require('../middleware/requireAuth');
const requireActiveAccess = require('../middleware/requireActiveAccess');
const { getRecommendations } = require('../services/recommendService');
const { parseUpiQr } = require('../services/qrService');

const router = express.Router();

// ---------------------------------------------------------------------------
// POST /api/recommend
// ---------------------------------------------------------------------------
router.post('/', requireAuth, (req, res, next) => {
  const db = req.app.locals.db;

  // Apply trial/subscription gate with db injected
  requireActiveAccess(db)(req, res, () => {
    try {
      // Two ways in: scanned QR text (+ optional amount), or a typed merchant + amount.
      let { merchant, amount, qr } = req.body;
      let categoryHint;
      let scanned = null;

      if (qr) {
        scanned = parseUpiQr(qr);                 // throws 400 on a non-UPI / malformed QR
        merchant = merchant || scanned.merchantText;
        categoryHint = scanned.mccCategory || undefined;
        if (amount === undefined || amount === null) amount = scanned.amount;  // static QRs carry no amount
        if (amount === undefined || amount === null) {
          return res.status(400).json({ error: 'amount is required — this QR does not include one', merchant: scanned.merchantName });
        }
      }

      if (!merchant || amount === undefined || amount === null) {
        return res.status(400).json({ error: 'merchant (or qr) and amount are required' });
      }
      if (typeof amount !== 'number' || !Number.isFinite(amount) || amount <= 0) {
        return res.status(400).json({ error: 'amount must be a positive number' });
      }

      const result = getRecommendations({
        userId: req.user.userId,
        merchantRaw: merchant,
        amount,
        categoryHint,
        db,
      });

      // rawBenefit and finalScore are ALWAYS present in every recommendation item
      return res.json({
        merchant: scanned ? scanned.merchantName : merchant,
        ...result,
      });
    } catch (err) {
      next(err);
    }
  });
});

module.exports = router;
