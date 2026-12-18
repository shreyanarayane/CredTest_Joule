/**
 * mcp/server.js
 * Purpose: MCP server (stdio) so an AI assistant / phone agent can call CreditRewardIQ directly:
 *   scan QR → recommend_card → (user pays in their own UPI/bank app) → confirm_card_used.
 *
 * It is a thin client over the REST API, so auth, trial gating and scoring rules stay in one place.
 * The app recommends only — neither tool moves money.
 *
 * Env: CREDITREWARDIQ_API   (default http://localhost:3000)
 *      CREDITREWARDIQ_TOKEN (JWT from POST /api/auth/login)
 */

'use strict';

const { McpServer } = require('@modelcontextprotocol/sdk/server/mcp.js');
const { StdioServerTransport } = require('@modelcontextprotocol/sdk/server/stdio.js');
const { z } = require('zod');

const API = (process.env.CREDITREWARDIQ_API || 'http://localhost:3000').replace(/\/$/, '');
const TOKEN = process.env.CREDITREWARDIQ_TOKEN;

async function api(path, body) {
  if (!TOKEN) throw new Error('CREDITREWARDIQ_TOKEN is not set — log in and pass the JWT to this server');
  const res = await fetch(API + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${TOKEN}` },
    body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || `API ${res.status}`);
  return json;
}

const inr = n => `₹${Number(n).toFixed(2).replace(/\.00$/, '')}`;

// Card names usually already start with the bank ("HDFC Regalia"); avoid "HDFC HDFC Regalia"
const cardLabel = c => (c.name.toLowerCase().startsWith(c.bank.toLowerCase()) ? c.name : `${c.bank} ${c.name}`);

function summarise(r) {
  if (!r.best) return `No cards in the wallet yet — add cards first. (${r.merchant || 'merchant'}, ${inr(r.amount)})`;
  if (r.best.expectedBenefit === 0) {
    return `Spending ${inr(r.amount)} at ${r.merchant} (${r.category}): none of your cards earns a reward here, so any card is equal.` +
      (r.betterCardNotHeld ? `\nFYI: ${cardLabel(r.betterCardNotHeld.card)} (not in your wallet) would earn ${inr(r.betterCardNotHeld.rawBenefit)}.` : '');
  }
  const lines = [
    `Spending ${inr(r.amount)} at ${r.merchant} (${r.category}).`,
    `Use ${cardLabel(r.best.card)} — expected benefit ${inr(r.best.expectedBenefit)}` +
      (r.best.offerTitle ? ` (includes offer: ${r.best.offerTitle})` : '') + '.',
  ];
  if (r.goalImpact) {
    const g = r.goalImpact;
    lines.push(`Helps your ${g.goalType} goal${g.label ? ` "${g.label}"` : ''}: +${inr(g.adds)}` +
      (g.target ? ` → ${g.percentAfter}% of ${inr(g.target)}` : '') + '.');
  }
  if (r.betterCardNotHeld) {
    const b = r.betterCardNotHeld;
    lines.push(`FYI: ${cardLabel(b.card)} (not in your wallet) would earn ${inr(b.extraBenefit)} more here.`);
  }
  lines.push('Pay with that card in your own app, then call confirm_card_used so savings and goal progress are recorded.');
  return lines.join('\n');
}

const server = new McpServer({ name: 'creditrewardiq', version: '1.0.0' });

server.registerTool('recommend_card', {
  description: 'Recommend the best credit card to use for a purchase. Pass the decoded text of a merchant UPI QR code ' +
    '(upi://pay?...) or a merchant name, plus the amount in rupees if the QR does not contain one.',
  inputSchema: {
    qr: z.string().optional().describe('Decoded UPI QR text, e.g. upi://pay?pa=amazon@apl&pn=Amazon&am=5000'),
    merchant: z.string().optional().describe('Merchant name if there is no QR'),
    amount: z.number().positive().optional().describe('Amount in ₹ (optional when the QR carries one)'),
  },
}, async ({ qr, merchant, amount }) => {
  try {
    const r = await api('/api/recommend', { qr, merchant, amount });
    return { content: [{ type: 'text', text: summarise(r) }], structuredContent: r };
  } catch (e) {
    return { isError: true, content: [{ type: 'text', text: e.message }] };
  }
});

server.registerTool('confirm_card_used', {
  description: 'Record that the user paid with a card (after recommend_card). Updates savings and goal progress. Does not make a payment.',
  inputSchema: {
    merchant: z.string().describe('Merchant name as shown by recommend_card'),
    amount: z.number().positive(),
    cardId: z.number().int().describe('best.card.id from recommend_card, or whichever card the user actually used'),
  },
}, async ({ merchant, amount, cardId }) => {
  try {
    const r = await api('/api/transactions', { merchantRaw: merchant, amount, cardId });
    const t = r.transaction;
    let text = `Recorded. Reward earned ${inr(t.rawBenefit)}; saved ${inr(t.savings)} vs your most-used other card.`;
    if (r.goalProgress && r.goalProgress.target_value) {
      text += ` Goal progress: ${inr(r.goalProgress.current_value)} of ${inr(r.goalProgress.target_value)}.`;
    }
    return { content: [{ type: 'text', text }], structuredContent: r };
  } catch (e) {
    return { isError: true, content: [{ type: 'text', text: e.message }] };
  }
});

if (require.main === module) {
  server.connect(new StdioServerTransport()).catch(err => { console.error(err); process.exit(1); });
}

module.exports = { server, summarise };
