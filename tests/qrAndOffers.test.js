'use strict';
const { parseUpiQr } = require('../src/services/qrService');
const { scoreCard } = require('../src/services/scoringEngine');

const card = {
  reward_type: 'cashback', base_rate: 0.01,
  category_rates: JSON.stringify({ amazon: 0.05 }), category_caps: '{}',
  exclusions: '[]', goal_tags: '["cashback"]',
};
const pref = { earning_preference: 'cashback', goal_type: 'none' };

describe('parseUpiQr', () => {
  test('reads payee, name, mcc and amount', () => {
    const r = parseUpiQr('upi://pay?pa=amazon@apl&pn=Amazon%20Pay&mc=5311&am=5000');
    expect(r).toMatchObject({ vpa: 'amazon@apl', merchantName: 'Amazon Pay', mcc: '5311', amount: 5000, mccCategory: 'online_shopping' });
  });
  test('static QR without amount gives amount null', () => {
    expect(parseUpiQr('upi://pay?pa=shop@okicici&pn=Shop').amount).toBeNull();
  });
  test.each(['', 'hello', 'https://example.com', 'upi://pay?pn=NoVpa'])('rejects %p with status 400', bad => {
    try { parseUpiQr(bad); throw new Error('should have thrown'); }
    catch (e) { expect(e.status).toBe(400); }
  });
});

describe('scoreCard offers', () => {
  const base = { card, category: 'amazon', amount: 5000, monthlySpentInCategory: 0, userPreference: pref };
  test('no offers → unchanged benefit', () => {
    expect(scoreCard(base).rawBenefit).toBe(250);
  });
  test('percent offer capped by max_benefit is added', () => {
    const r = scoreCard({ ...base, offers: [{ kind: 'percent', value: 0.10, max_benefit: 300, title: '10% off' }] });
    expect(r.offerBenefit).toBe(300);
    expect(r.rawBenefit).toBe(550);
    expect(r.offerTitle).toBe('10% off');
  });
  test('only the single best offer counts (no stacking)', () => {
    const r = scoreCard({ ...base, offers: [
      { kind: 'flat', value: 100, title: 'flat100' },
      { kind: 'flat', value: 150, title: 'flat150' },
    ] });
    expect(r.offerBenefit).toBe(150);
  });
  test('excluded category earns nothing even with offers', () => {
    const r = scoreCard({ ...base, card: { ...card, exclusions: '["amazon"]' }, offers: [{ kind: 'flat', value: 100, title: 'x' }] });
    expect(r.rawBenefit).toBe(0);
  });
});
