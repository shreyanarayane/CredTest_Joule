/**
 * src/services/qrService.js
 * Purpose: Turns the text decoded from a merchant's QR code into { merchant, amount, category hint }.
 *
 * Indian merchant QRs are almost all UPI payment links:
 *   upi://pay?pa=amazon@apl&pn=Amazon%20Pay&mc=5311&am=5000&tn=Order
 *   pa = payee VPA, pn = payee name, mc = merchant category code (ISO 18245), am = amount
 * The camera/scanner decodes the image on the client; this service only parses the string.
 */

'use strict';

// MCC → app category. Only the codes that matter for the seeded card rules; everything else → null
// (caller falls back to name matching, then 'general').
const MCC_CATEGORY = {
  '5411': 'grocery',  '5422': 'grocery', '5441': 'grocery', '5451': 'grocery', '5499': 'grocery',
  '5812': 'dining',   '5813': 'dining',  '5814': 'dining',
  '5541': 'fuel',     '5542': 'fuel',    '5983': 'fuel',
  '4111': 'transport', '4121': 'transport', '4131': 'transport',
  '4511': 'travel',   '4722': 'travel',  '3000': 'travel', '4112': 'travel', '7011': 'travel',
  '4814': 'recharge', '4900': 'bill_payments',
  '5311': 'online_shopping', '5399': 'online_shopping', '5651': 'online_shopping',
  '5977': 'beauty',   '7230': 'beauty',
  '4899': 'entertainment', '7832': 'entertainment',
};

function parseUpiQr(qrText) {
  if (typeof qrText !== 'string' || !qrText.trim()) throw badInput('qr must be a non-empty string');
  let url;
  try { url = new URL(qrText.trim()); } catch (_) { throw badInput('QR is not a valid link'); }
  if (url.protocol !== 'upi:') throw badInput('QR is not a UPI payment code');

  const q = url.searchParams;
  const vpa = q.get('pa');
  if (!vpa) throw badInput('UPI QR is missing the payee address (pa)');
  const name = (q.get('pn') || '').trim();
  const am = q.get('am');
  const amount = am !== null && am !== '' && Number.isFinite(Number(am)) && Number(am) > 0 ? Number(am) : null;
  const mcc = (q.get('mc') || '').trim() || null;

  return {
    vpa,
    merchantName: name || vpa,
    // Name + VPA handle both feed pattern detection ("amazon@apl" still reads as Amazon)
    merchantText: `${name} ${vpa}`.trim(),
    mcc,
    mccCategory: mcc ? (MCC_CATEGORY[mcc] || null) : null,
    amount,
  };
}

function badInput(msg) {
  const e = new Error(msg);
  e.status = 400;
  return e;
}

module.exports = { parseUpiQr, MCC_CATEGORY };
