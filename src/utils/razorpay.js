/**
 * src/utils/razorpay.js
 * Purpose: Razorpay HMAC SHA256 signature verification helpers.
 * Both functions compute a server-side HMAC and compare it to the signature
 * received from Razorpay. Never trust a Razorpay payment without verifying here first.
 */

'use strict';

const crypto = require('crypto');

/**
 * Verifies the signature on a Razorpay payment confirmation (client-side verify flow).
 * Used by POST /api/subscription/verify.
 *
 * @param {object} params
 * @param {string} params.orderId    - razorpay_order_id or razorpay_subscription_id
 * @param {string} params.paymentId  - razorpay_payment_id
 * @param {string} params.signature  - razorpay_signature from client
 * @returns {boolean} true if signature is valid
 */
function verifyRazorpaySignature({ orderId, paymentId, signature }) {
  const secret = process.env.RAZORPAY_KEY_SECRET;
  if (!secret) throw new Error('[razorpay] RAZORPAY_KEY_SECRET is not set');

  const payload = `${orderId}|${paymentId}`;
  const computed = crypto.createHmac('sha256', secret).update(payload).digest('hex');
  return computed === signature;
}

/**
 * Verifies the signature on a Razorpay server-to-server webhook call.
 * Used by POST /api/subscription/webhook.
 * rawBody MUST be the raw Buffer/string — do not pass a parsed JSON object.
 *
 * @param {object} params
 * @param {Buffer|string} params.rawBody  - Raw request body (before JSON.parse)
 * @param {string}        params.signature - X-Razorpay-Signature header value
 * @returns {boolean} true if signature is valid
 */
function verifyWebhookSignature({ rawBody, signature }) {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (!secret) throw new Error('[razorpay] RAZORPAY_WEBHOOK_SECRET is not set');

  const computed = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
  return computed === signature;
}

module.exports = { verifyRazorpaySignature, verifyWebhookSignature };
