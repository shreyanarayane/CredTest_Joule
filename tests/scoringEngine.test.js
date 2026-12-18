/**
 * tests/scoringEngine.test.js
 * Purpose: Unit tests for the pure scoreCard() function.
 * No DB, no network — scoreCard() is a pure function and these tests prove it.
 * Run with: npm test
 */

'use strict';

const { scoreCard, REWARD_TYPE_MATCH_WEIGHT, GOAL_MATCH_WEIGHT } = require('../src/services/scoringEngine');

// ---------------------------------------------------------------------------
// Standard fixtures — reused across tests
// ---------------------------------------------------------------------------

/** Cashback card, Visa, goal: travel. food_delivery category with a cap. */
const standardCard = {
  id: 1,
  bank: 'Test Bank',
  name: 'Test Card',
  network: 'Visa',
  reward_type: 'cashback',
  base_rate: 0.01,
  category_rates: JSON.stringify({ food_delivery: 0.05 }),
  category_caps:  JSON.stringify({ food_delivery: 500 }),
  exclusions:     JSON.stringify([]),
  goal_tags:      JSON.stringify(['travel']),
};

/** User prefers cashback rewards, goal is travel */
const standardPref = {
  earning_preference: 'cashback',
  goal_type: 'travel',
};

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('scoreCard() — pure scoring engine', () => {

  // 1. Category rate applied correctly
  test('1. applies category rate for a matching category', () => {
    const result = scoreCard({
      card: standardCard,
      category: 'food_delivery',
      amount: 1000,
      monthlySpentInCategory: 0,
      userPreference: standardPref,
    });
    // 5% × 1000 = 50
    expect(result.rawBenefit).toBeCloseTo(50);
  });

  // 2. Cap enforcement — partial remaining cap
  test('2. caps rawBenefit at remaining monthly cap', () => {
    const result = scoreCard({
      card: standardCard,
      category: 'food_delivery',
      amount: 2000,
      monthlySpentInCategory: 400, // 400 already spent against 500 cap
      userPreference: standardPref,
    });
    // remaining = 500 - 400 = 100; 5% × 2000 = 100 → min(100, 100) = 100
    expect(result.rawBenefit).toBeCloseTo(100);
  });

  // 3. Cap fully consumed
  test('3. returns rawBenefit = 0 when monthly cap is fully consumed', () => {
    const result = scoreCard({
      card: standardCard,
      category: 'food_delivery',
      amount: 100,
      monthlySpentInCategory: 500, // cap fully used
      userPreference: standardPref,
    });
    expect(result.rawBenefit).toBe(0);
    expect(result.finalScore).toBe(0);
  });

  // 4. Exclusion zeroes benefit
  test('4. returns rawBenefit = 0 and finalScore = 0 for an excluded category', () => {
    const cardWithExclusion = { ...standardCard, exclusions: JSON.stringify(['fuel']) };
    const result = scoreCard({
      card: cardWithExclusion,
      category: 'fuel',
      amount: 1000,
      monthlySpentInCategory: 0,
      userPreference: standardPref,
    });
    expect(result.rawBenefit).toBe(0);
    expect(result.finalScore).toBe(0);
  });

  // 5. Base rate fallback for unknown category
  test('5. falls back to base_rate for a category not in category_rates', () => {
    const result = scoreCard({
      card: standardCard,
      category: 'grocery',          // not in category_rates
      amount: 1000,
      monthlySpentInCategory: 0,
      userPreference: standardPref,
    });
    // base_rate = 0.01 → 1% × 1000 = 10
    expect(result.rawBenefit).toBeCloseTo(10);
  });

  // 6. rewardTypeMatch weight applied — matching type
  test('6. applies REWARD_TYPE_MATCH_WEIGHT (1.3) when reward_type matches earning_preference', () => {
    // standardCard.reward_type = 'cashback', standardPref.earning_preference = 'cashback' → match
    const result = scoreCard({
      card: standardCard,
      category: 'grocery',
      amount: 1000,
      monthlySpentInCategory: 0,
      userPreference: standardPref,
    });
    expect(result.rewardTypeMatch).toBe(REWARD_TYPE_MATCH_WEIGHT); // 1.3
  });

  // 7. rewardTypeMatch weight NOT applied — mismatched type
  test('7. applies weight 1.0 when reward_type does not match earning_preference', () => {
    const pointsCard = { ...standardCard, reward_type: 'points' };
    const result = scoreCard({
      card: pointsCard,
      category: 'grocery',
      amount: 1000,
      monthlySpentInCategory: 0,
      userPreference: standardPref, // earning_preference = 'cashback'
    });
    expect(result.rewardTypeMatch).toBe(1.0);
  });

  // 8. goalMatch weight applied — goal tag present
  test('8. applies GOAL_MATCH_WEIGHT (1.2) when goal_tags includes user goal_type', () => {
    // standardCard.goal_tags = ['travel'], standardPref.goal_type = 'travel' → match
    const result = scoreCard({
      card: standardCard,
      category: 'grocery',
      amount: 1000,
      monthlySpentInCategory: 0,
      userPreference: standardPref,
    });
    expect(result.goalMatch).toBe(GOAL_MATCH_WEIGHT); // 1.2
  });

  // 9. goalMatch weight NOT applied — goal type not in tags
  test('9. applies goalMatch weight 1.0 when goal_type is not in goal_tags', () => {
    const result = scoreCard({
      card: standardCard,
      category: 'grocery',
      amount: 1000,
      monthlySpentInCategory: 0,
      userPreference: { earning_preference: 'cashback', goal_type: 'none' },
    });
    expect(result.goalMatch).toBe(1.0);
  });

  // 10. finalScore arithmetic correctness
  test('10. finalScore = rawBenefit × rewardTypeMatch × goalMatch', () => {
    const result = scoreCard({
      card: standardCard,
      category: 'grocery',
      amount: 1000,
      monthlySpentInCategory: 0,
      userPreference: standardPref,
    });
    const expected = result.rawBenefit * result.rewardTypeMatch * result.goalMatch;
    expect(result.finalScore).toBeCloseTo(expected);
  });

  // 11. Pure function — same inputs, same outputs (called twice)
  test('11. is a pure function: same inputs always return identical results', () => {
    const params = {
      card: standardCard,
      category: 'food_delivery',
      amount: 500,
      monthlySpentInCategory: 100,
      userPreference: standardPref,
    };
    const first  = scoreCard(params);
    const second = scoreCard(params);
    expect(first).toEqual(second);
  });

});
