/**
 * src/services/goalService.js
 * Purpose: Goal progress — "how far along is the user's goal, and what does this purchase add?"
 * Progress is measured in ₹ of reward earned (rawBenefit), not ₹ spent.
 */

'use strict';

function cardMatchesGoal(card, goalType) {
  let tags = [];
  try { tags = JSON.parse(card.goal_tags || '[]'); } catch (_) {}
  return !!goalType && goalType !== 'none' && tags.includes(goalType);
}

/**
 * Projected effect of earning `benefit` on `card` toward the user's goal.
 * Returns null when the user has no goal or the card doesn't serve it.
 */
function getGoalImpact({ db, userId, card, benefit, pref }) {
  if (!pref || !cardMatchesGoal(card, pref.goal_type)) return null;
  const row = db.prepare('SELECT current_value, target_value FROM goals WHERE user_id = ? AND goal_type = ?')
    .get(userId, pref.goal_type);
  const current = row ? row.current_value : 0;
  const target = row ? row.target_value : (pref.target_value || 0);
  return {
    goalType: pref.goal_type,
    label: pref.target_label || null,
    adds: benefit,
    current,
    after: current + benefit,
    target,
    remainingAfter: target ? Math.max(target - (current + benefit), 0) : null,
    percentAfter: target ? Math.min(Math.round(((current + benefit) / target) * 100), 100) : null,
  };
}

/** Adds `benefit` to the user's goal row (creating it once). No-op if the card doesn't serve the goal. */
function addGoalProgress({ db, userId, card, benefit, pref }) {
  if (!cardMatchesGoal(card, pref.goal_type)) return null;
  db.prepare(`
    INSERT INTO goals (user_id, goal_type, target_value, current_value)
    VALUES (?, ?, ?, 0)
    ON CONFLICT(user_id, goal_type) DO UPDATE SET target_value = excluded.target_value
  `).run(userId, pref.goal_type, pref.target_value || 0);
  db.prepare(`
    UPDATE goals SET current_value = current_value + ?, updated_at = strftime('%s','now')
    WHERE user_id = ? AND goal_type = ?
  `).run(benefit, userId, pref.goal_type);
  return db.prepare('SELECT goal_type, target_value, current_value FROM goals WHERE user_id = ? AND goal_type = ?')
    .get(userId, pref.goal_type);
}

module.exports = { getGoalImpact, addGoalProgress, cardMatchesGoal };
