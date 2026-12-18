/**
 * src/routes/dashboard.js
 * Purpose: Monthly savings summary and weekly trend series.
 * Provides the data needed to render a user's reward dashboard:
 * total monthly savings, transaction count, and a 4-week rolling series.
 */

'use strict';

const express = require('express');
const requireAuth = require('../middleware/requireAuth');

const router = express.Router();

// ---------------------------------------------------------------------------
// GET /api/dashboard
// ---------------------------------------------------------------------------
router.get('/', requireAuth, (req, res, next) => {
  try {
    const db = req.app.locals.db;
    const userId = req.user.userId;

    const now = new Date();
    const monthStart = Math.floor(new Date(now.getFullYear(), now.getMonth(), 1).getTime() / 1000);
    const nowTs = Math.floor(now.getTime() / 1000);

    // Monthly totals
    const monthly = db.prepare(`
      SELECT
        COALESCE(SUM(savings), 0)  AS monthlySavings,
        COUNT(*)                   AS transactionCount,
        COALESCE(SUM(amount), 0)   AS weeklySpend
      FROM transactions
      WHERE user_id = ? AND created_at >= ?
    `).get(userId, monthStart);

    // Weekly series — last 4 complete weeks (Sunday → Saturday)
    const weeklySeries = [];
    for (let i = 3; i >= 0; i--) {
      // Calculate start of week i weeks ago (Mon-based)
      const weekEnd   = new Date(now);
      weekEnd.setDate(weekEnd.getDate() - (i * 7));
      weekEnd.setHours(23, 59, 59, 999);

      const weekStart = new Date(weekEnd);
      weekStart.setDate(weekStart.getDate() - 6);
      weekStart.setHours(0, 0, 0, 0);

      const wsTs = Math.floor(weekStart.getTime() / 1000);
      const weTs = Math.floor(weekEnd.getTime()   / 1000);

      const week = db.prepare(`
        SELECT
          COALESCE(SUM(savings), 0) AS totalSavings,
          COUNT(*)                  AS transactionCount
        FROM transactions
        WHERE user_id = ? AND created_at >= ? AND created_at <= ?
      `).get(userId, wsTs, weTs);

      weeklySeries.push({
        weekStart: weekStart.toISOString().split('T')[0],
        weekEnd:   weekEnd.toISOString().split('T')[0],
        totalSavings:     week.totalSavings,
        transactionCount: week.transactionCount,
      });
    }

    // Goal progress
    const goalProgress = db.prepare(
      'SELECT goal_type, target_value, current_value FROM goals WHERE user_id = ?'
    ).all(userId);

    return res.json({
      monthlySavings:   monthly.monthlySavings,
      transactionCount: monthly.transactionCount,
      weeklySpend:      monthly.weeklySpend,
      weeklySeries,
      goalProgress,
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
