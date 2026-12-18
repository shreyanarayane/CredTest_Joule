/**
 * src/services/scoringEngine.js
 * Purpose: Pure scoring engine. No DB calls. No async. No side effects.
 *
 * This is the single source of reward truth — called by BOTH:
 *   1. /api/recommend (via recommendService.js) — per-transaction card ranking
 *   2. /api/cards/suggestions (via suggestionService.js) — per-user cross-sell ranking
 *
 * Do NOT write a second scoring function elsewhere. If the formula needs to change,
 * change it here and both callers benefit automatically.
 *
 * Weights are named constants at the top of this file so they can be tuned in one place
 * and unit-tested independently of any database or HTTP layer.
 */

'use strict';

// ---------------------------------------------------------------------------
// Scoring weight constants — tune here, reflected everywhere
// ---------------------------------------------------------------------------

/** Multiplier applied when the card's reward_type matches the user's earning_preference */
const REWARD_TYPE_MATCH_WEIGHT = 1.3;

/** Multiplier applied when the card's goal_tags includes the user's goal_type */
const GOAL_MATCH_WEIGHT = 1.2;

// ---------------------------------------------------------------------------
// scoreCard — the weighted reward formula
// ---------------------------------------------------------------------------

/**
 * Computes the weighted score for a single card against a single transaction.
 *
 * This is a PURE FUNCTION: given the same inputs it always returns the same outputs.
 * There are no DB calls, no network calls, no mutation of external state.
 *
 * @param {object} params
 * @param {object} params.card                    - Row from cards_master (JSON fields as strings)
 * @param {string} params.category                - Detected spend category (e.g. 'food_delivery')
 * @param {number} params.amount                  - Transaction amount in ₹
 * @param {number} params.monthlySpentInCategory  - ₹ already spent this month in this category on this card
 * @param {Array}  [params.offers]                - Pre-filtered applicable offers (rows from offers table)
 * @param {object} params.userPreference          - Row from preferences table
 * @param {string} params.userPreference.earning_preference - 'cashback' | 'points' | 'miles'
 * @param {string} params.userPreference.goal_type          - 'travel' | 'cashback' | 'none'
 *
 * @returns {{ rawBenefit: number, rewardTypeMatch: number, goalMatch: number, finalScore: number }}
 *   rawBenefit      — actual ₹ reward earned (capped, exclusion-zeroed). Always shown to user.
 *   rewardTypeMatch — the multiplier applied (1.3 or 1.0); exposed so callers can see the weight.
 *   goalMatch       — the multiplier applied (1.2 or 1.0); exposed so callers can see the weight.
 *   finalScore      — rawBenefit × rewardTypeMatch × goalMatch; used for ranking only.
 */
function scoreCard({ card, category, amount, monthlySpentInCategory, userPreference, offers = [] }) {
  // Parse JSON fields — card rows from SQLite have these as strings
  let categoryRates = {};
  let categoryCaps = {};
  let exclusions = [];
  let goalTags = [];

  try { categoryRates = JSON.parse(card.category_rates || '{}'); } catch (_) {}
  try { categoryCaps  = JSON.parse(card.category_caps  || '{}'); } catch (_) {}
  try { exclusions    = JSON.parse(card.exclusions      || '[]'); } catch (_) {}
  try { goalTags      = JSON.parse(card.goal_tags       || '[]'); } catch (_) {}

  // Step 1: Exclusion check — excluded categories earn zero reward
  if (exclusions.includes(category)) {
    return { rawBenefit: 0, rewardTypeMatch: 1.0, goalMatch: 1.0, finalScore: 0, offerBenefit: 0, offerTitle: null };
  }

  // Step 2: Determine effective rate — category-specific or base fallback
  const rate = (categoryRates[category] !== undefined) ? categoryRates[category] : card.base_rate;

  // Step 3: Compute raw benefit before cap
  let rawBenefit = rate * amount;

  // Step 4: Apply monthly category cap if one exists
  if (categoryCaps[category] !== undefined) {
    const remaining = categoryCaps[category] - (monthlySpentInCategory || 0);
    rawBenefit = Math.min(rawBenefit, Math.max(remaining, 0));
  }

  // Step 4b: Offers. Offers arrive pre-filtered (card/category/merchant/date/min-spend) by the
  // caller, so this function stays pure. Only the single best offer counts — no stacking —
  // which keeps the shown ₹ figure conservative and auditable.
  let offerBenefit = 0;
  let offerTitle = null;
  for (const o of offers) {
    let b = o.kind === 'flat' ? o.value : o.value * amount;
    if (o.max_benefit !== null && o.max_benefit !== undefined) b = Math.min(b, o.max_benefit);
    if (b > offerBenefit) { offerBenefit = b; offerTitle = o.title; }
  }
  rawBenefit += offerBenefit;

  // Step 5: Reward type preference weight
  const rewardTypeMatch = (card.reward_type === userPreference.earning_preference)
    ? REWARD_TYPE_MATCH_WEIGHT
    : 1.0;

  // Step 6: Goal alignment weight
  const goalMatch = goalTags.includes(userPreference.goal_type)
    ? GOAL_MATCH_WEIGHT
    : 1.0;

  // Step 7: Final weighted score (used for ranking; rawBenefit is always returned separately)
  const finalScore = rawBenefit * rewardTypeMatch * goalMatch;

  return { rawBenefit, rewardTypeMatch, goalMatch, finalScore, offerBenefit, offerTitle };
}

module.exports = { scoreCard, REWARD_TYPE_MATCH_WEIGHT, GOAL_MATCH_WEIGHT };
