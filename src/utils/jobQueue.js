/**
 * src/utils/jobQueue.js
 * Purpose: In-process async re-scoring job queue.
 * After a card is added or updated via the admin ingestion endpoints, this module
 * re-runs the suggestion calculation for ALL users asynchronously so that the next
 * GET /api/cards/suggestions returns fresh results.
 *
 * SCALE NOTE: This implementation uses setImmediate (non-blocking, runs after I/O events)
 * and is suitable for a pilot at <1,000 DAU. At higher scale, replace this with a proper
 * job queue such as BullMQ (backed by Redis) so that:
 *   - Jobs survive server restarts (not lost in memory on crash)
 *   - Jobs can be distributed across multiple worker processes
 *   - Job progress and failures are observable
 * The interface (scheduleRescore) stays the same — only the implementation changes.
 */

'use strict';

const { getSuggestions } = require('../services/suggestionService');

/**
 * Schedules a full re-scoring run for all users.
 * Runs asynchronously via setImmediate — does NOT block the HTTP response.
 *
 * @param {import('better-sqlite3').Database} db
 */
function scheduleRescore(db) {
  setImmediate(() => {
    console.log('[jobQueue] Starting re-scoring job for all users...');

    let userRows;
    try {
      userRows = db.prepare('SELECT id FROM users').all();
    } catch (err) {
      console.error('[jobQueue] Failed to fetch user list:', err.message);
      return;
    }

    let successCount = 0;
    let failCount = 0;

    for (const { id: userId } of userRows) {
      try {
        // getSuggestions re-runs the full scoring engine against 30-day history
        getSuggestions({ userId, db });
        successCount++;
      } catch (err) {
        failCount++;
        console.error(`[jobQueue] re-scoring failed for userId=${userId}: ${err.message}`);
        // Continue with the next user — one failure must not abort the whole job
      }
    }

    console.log(`[jobQueue] re-scoring complete: ${successCount} user(s) updated, ${failCount} failed`);
  });
}

module.exports = { scheduleRescore };
