/**
 * src/db/seed.js
 * Purpose: Seed script. Run with `npm run seed`.
 * Safe to re-run — uses INSERT OR IGNORE so existing rows are not duplicated.
 *
 * Seeds:
 *   - 8 Indian credit cards in cards_master (realistic rates as of 2024)
 *   - 20 merchant patterns in merchants
 *
 * IMPORTANT: Card rates and caps reflect publicly available T&C data as of the seed date.
 * Bank T&Cs change frequently. Use POST /api/admin/cards (or /bulk) to update rates and
 * reset last_verified_at. GET /api/admin/cards/stale will flag cards not re-verified in 90+ days.
 */

'use strict';

// Bootstrap env before importing db
require('dotenv').config({ path: require('path').resolve(__dirname, '../../.env') });

const db = require('./db');

const now = Math.floor(Date.now() / 1000);

// ---------------------------------------------------------------------------
// cards_master seed data — 8 real Indian cards
// ---------------------------------------------------------------------------
const cards = [
  {
    bank: 'HDFC',
    name: 'HDFC Millennia',
    network: 'Visa',
    reward_type: 'cashback',
    base_rate: 0.01,
    category_rates: JSON.stringify({ online_shopping: 0.05, food_delivery: 0.05 }),
    category_caps: JSON.stringify({ online_shopping: 1000, food_delivery: 1000 }),
    exclusions: JSON.stringify(['fuel', 'emi']),
    goal_tags: JSON.stringify(['cashback']),
  },
  {
    bank: 'Axis',
    name: 'Axis Ace',
    network: 'Visa',
    reward_type: 'cashback',
    base_rate: 0.01,
    category_rates: JSON.stringify({ bill_payments: 0.05, recharge: 0.05, food_delivery: 0.02 }),
    category_caps: JSON.stringify({ bill_payments: 500, recharge: 500 }),
    exclusions: JSON.stringify(['fuel', 'emi', 'wallet_load']),
    goal_tags: JSON.stringify(['cashback']),
  },
  {
    bank: 'ICICI',
    name: 'ICICI Amazon Pay',
    network: 'Visa',
    reward_type: 'cashback',
    base_rate: 0.01,
    category_rates: JSON.stringify({ amazon: 0.05, amazon_pay: 0.02 }),
    category_caps: JSON.stringify({}),
    exclusions: JSON.stringify(['fuel', 'emi']),
    goal_tags: JSON.stringify(['cashback']),
  },
  {
    bank: 'SBI',
    name: 'SBI SimplyCLICK',
    network: 'Visa',
    reward_type: 'points',
    base_rate: 0.01,         // 1 point per ₹100 offline ≈ 1%
    category_rates: JSON.stringify({ online_partners: 0.10, online_general: 0.05 }),
    category_caps: JSON.stringify({}),
    exclusions: JSON.stringify(['fuel']),
    goal_tags: JSON.stringify(['travel', 'cashback']),
  },
  {
    bank: 'HDFC',
    name: 'HDFC Regalia',
    network: 'Visa',
    reward_type: 'points',
    base_rate: 0.013,        // 4 points per ₹150 ≈ 1.3%
    category_rates: JSON.stringify({ travel: 0.04, dining: 0.03 }),
    category_caps: JSON.stringify({}),
    exclusions: JSON.stringify(['fuel', 'emi']),
    goal_tags: JSON.stringify(['travel']),
  },
  {
    bank: 'Axis',
    name: 'Axis Vistara',
    network: 'Mastercard',
    reward_type: 'miles',
    base_rate: 0.01,         // 2 CV points per ₹200 ≈ 1%
    category_rates: JSON.stringify({ travel: 0.03 }),
    category_caps: JSON.stringify({}),
    exclusions: JSON.stringify(['fuel', 'emi', 'wallet_load']),
    goal_tags: JSON.stringify(['travel']),
  },
  {
    bank: 'Kotak',
    name: 'Kotak 811',
    network: 'Visa',
    reward_type: 'cashback',
    base_rate: 0.01,
    category_rates: JSON.stringify({ online_shopping: 0.025 }),
    category_caps: JSON.stringify({ online_shopping: 500 }),
    exclusions: JSON.stringify(['fuel', 'emi']),
    goal_tags: JSON.stringify(['cashback']),
  },
  {
    bank: 'AmEx',
    name: 'AmEx Membership Rewards',
    network: 'Amex',
    reward_type: 'points',
    base_rate: 0.0067,       // 1 point per ₹50 ≈ 0.67% base, but 5x at select partners
    category_rates: JSON.stringify({ amex_partners: 0.033 }),
    category_caps: JSON.stringify({}),
    exclusions: JSON.stringify(['fuel']),
    goal_tags: JSON.stringify(['cashback', 'travel']),
  },
];

const insertCard = db.prepare(`
  INSERT OR IGNORE INTO cards_master
    (bank, name, network, reward_type, base_rate, category_rates, category_caps, exclusions, goal_tags, last_verified_at)
  VALUES
    (@bank, @name, @network, @reward_type, @base_rate, @category_rates, @category_caps, @exclusions, @goal_tags, @last_verified_at)
`);

const seedCards = db.transaction(() => {
  let count = 0;
  for (const card of cards) {
    const result = insertCard.run({ ...card, last_verified_at: now });
    count += result.changes;
  }
  return count;
});

// ---------------------------------------------------------------------------
// merchants seed data — 20 patterns
// ---------------------------------------------------------------------------
const merchantPatterns = [
  { pattern: 'swiggy',       category: 'food_delivery' },
  { pattern: 'zomato',       category: 'food_delivery' },
  { pattern: 'blinkit',      category: 'grocery' },
  { pattern: 'bigbasket',    category: 'grocery' },
  { pattern: 'zepto',        category: 'grocery' },
  { pattern: 'makemytrip',   category: 'travel' },
  { pattern: 'irctc',        category: 'travel' },
  { pattern: 'goibibo',      category: 'travel' },
  { pattern: 'uber',         category: 'transport' },
  { pattern: 'ola',          category: 'transport' },
  { pattern: 'nykaa',        category: 'beauty' },
  { pattern: 'myntra',       category: 'online_shopping' },
  { pattern: 'amazon',       category: 'amazon' },
  { pattern: 'flipkart',     category: 'online_shopping' },
  { pattern: 'hpcl',         category: 'fuel' },
  { pattern: 'bpcl',         category: 'fuel' },
  { pattern: 'indane',       category: 'fuel' },
  { pattern: 'airtel',       category: 'recharge' },
  { pattern: 'jio',          category: 'recharge' },
  { pattern: 'netflix',      category: 'entertainment' },
  // Added so categories used by card reward rules can actually be detected
  { pattern: 'dominos',      category: 'dining' },
  { pattern: 'mcdonald',     category: 'dining' },
  { pattern: 'starbucks',    category: 'dining' },
  { pattern: 'cleartrip',    category: 'online_partners' },
  { pattern: 'apollo',       category: 'online_partners' },
  { pattern: 'bescom',       category: 'bill_payments' },
  { pattern: 'electricity',  category: 'bill_payments' },
  { pattern: 'tata power',   category: 'bill_payments' },
];

const insertMerchant = db.prepare(`
  INSERT OR IGNORE INTO merchants (pattern, category) VALUES (@pattern, @category)
`);

const seedMerchants = db.transaction(() => {
  let count = 0;
  for (const m of merchantPatterns) {
    const result = insertMerchant.run(m);
    count += result.changes;
  }
  return count;
});

// ---------------------------------------------------------------------------
// Run seeds
// ---------------------------------------------------------------------------
const cardCount = seedCards();
const merchantCount = seedMerchants();

console.log(`[seed] Inserted ${cardCount} new card(s) into cards_master`);
console.log(`[seed] Inserted ${merchantCount} new merchant pattern(s) into merchants`);
console.log('[seed] Done. Run `npm run dev` to start the server.');

db.close();
