/**
 * src/middleware/requireActiveAccess.js
 * Purpose: Trial and subscription gate.
 * Returns HTTP 402 if the user's 30-day trial has expired AND they do not have an
 * active subscription. Active subscribers are ALWAYS allowed through.
 *
 * CRITICAL: A bug that blocks EVERYONE past day 30 regardless of subscription status
 * is a P0 failure — it would lock paying customers out. The active-subscriber pass-through
 * is tested explicitly in milestone M5's achieved-when condition (inverse case).
 *
 * This middleware reads subscription_status from the users table on every call
 * (not from the JWT) so that webhook-activated subscriptions take effect immediately
 * without requiring the user to re-login and get a new token.
 *
 * Must be used AFTER requireAuth. Requires the db instance to be injected via
 * the factory function pattern: requireActiveAccess(db).
 *
 * Usage: router.post('/recommend', requireAuth, requireActiveAccess(db), handler)
 */

'use strict';

/**
 * Factory — returns the middleware with the db instance closed over.
 * @param {import('better-sqlite3').Database} db
 */
function requireActiveAccess(db) {
  return function activeAccessMiddleware(req, res, next) {
    const nowSeconds = Math.floor(Date.now() / 1000);

    // Always read trial_start, trial_length_days, and subscription_status from the DB
    // (not from the JWT, which may be stale if trial_start or subscription_status changed
    // after the token was issued — e.g. after a webhook activation or an admin adjustment).
    const dbUser = db.prepare(
      'SELECT trial_start, trial_length_days, subscription_status FROM users WHERE id = ?'
    ).get(req.user.userId);

    if (!dbUser) {
      return res.status(401).json({ error: 'User not found' });
    }

    const trialEnd = dbUser.trial_start + dbUser.trial_length_days * 86400;

    // Trial still active — allow through
    if (nowSeconds <= trialEnd) {
      return next();
    }

    // Trial has expired — check live subscription status
    if (dbUser.subscription_status === 'active') {
      return next();
    }

    // Trial expired, no active subscription — gate with 402 Payment Required
    return res.status(402).json({
      error: 'Your free trial has ended. Please subscribe to continue.',
      subscribeUrl: '/api/subscription/create-order',
    });
  };
}

module.exports = requireActiveAccess;
