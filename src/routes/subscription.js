/**
 * src/routes/subscription.js
 * Purpose: Razorpay subscription lifecycle — order creation, server-side signature
 * verification, webhook handler (source of truth), and status query.
 *
 * Key design decision: subscription_status on users is ONLY flipped to 'active' by
 * the server-to-server webhook (/api/subscription/webhook), never by the client-side
 * verify call. See the verify endpoint comment for why this matters.
 */

'use strict';

const express = require('express');
const Razorpay = require('razorpay');
const requireAuth = require('../middleware/requireAuth');
const { verifyRazorpaySignature, verifyWebhookSignature } = require('../utils/razorpay');

const router = express.Router();

// Razorpay client — initialised lazily so the server can start without keys in test mode
function getRazorpayClient() {
  return new Razorpay({
    key_id:     process.env.RAZORPAY_KEY_ID,
    key_secret: process.env.RAZORPAY_KEY_SECRET,
  });
}

// ---------------------------------------------------------------------------
// POST /api/subscription/create-order
// ---------------------------------------------------------------------------
router.post('/create-order', requireAuth, async (req, res, next) => {
  try {
    const db = req.app.locals.db;
    const { plan } = req.body;

    if (!plan || !['monthly', 'annual'].includes(plan)) {
      return res.status(400).json({ error: 'plan must be "monthly" or "annual"' });
    }

    // Plan IDs must be pre-created in the Razorpay dashboard and stored in env vars.
    // See README.md — Pre-build blocker: create plans before starting the server.
    const planId = plan === 'monthly'
      ? process.env.RAZORPAY_MONTHLY_PLAN_ID
      : process.env.RAZORPAY_ANNUAL_PLAN_ID;

    if (!planId) {
      return res.status(500).json({
        error: `Razorpay plan ID for "${plan}" is not configured. Set RAZORPAY_${plan.toUpperCase()}_PLAN_ID in .env.`,
      });
    }

    const razorpay = getRazorpayClient();

    // Create a Razorpay Subscription
    const subscription = await razorpay.subscriptions.create({
      plan_id:         planId,
      total_count:     plan === 'annual' ? 1 : 12,
      quantity:        1,
      customer_notify: 1,
    });

    // Record in subscriptions table
    db.prepare(`
      INSERT INTO subscriptions (user_id, razorpay_subscription_id, plan, status)
      VALUES (?, ?, ?, 'created')
    `).run(req.user.userId, subscription.id, plan);

    return res.json({
      subscriptionId: subscription.id,
      keyId:          process.env.RAZORPAY_KEY_ID,
      plan,
    });
  } catch (err) {
    next(err);
  }
});

// ---------------------------------------------------------------------------
// POST /api/subscription/verify
// ---------------------------------------------------------------------------
router.post('/verify', requireAuth, (req, res, next) => {
  try {
    const db = req.app.locals.db;
    const { razorpay_payment_id, razorpay_subscription_id, razorpay_signature } = req.body;

    if (!razorpay_payment_id || !razorpay_subscription_id || !razorpay_signature) {
      return res.status(400).json({ error: 'razorpay_payment_id, razorpay_subscription_id, and razorpay_signature are required' });
    }

    const valid = verifyRazorpaySignature({
      orderId:   razorpay_subscription_id,
      paymentId: razorpay_payment_id,
      signature: razorpay_signature,
    });

    if (!valid) {
      return res.status(400).json({ error: 'Invalid Razorpay signature' });
    }

    // Mark the subscription row as 'verified' — but do NOT flip users.subscription_status here.
    //
    // WHY: This endpoint is called from the client (browser/app). A malicious or replayed
    // request could call this endpoint with forged data to fake a payment success. The client
    // receives the payment IDs from Razorpay Checkout and passes them here — but the client
    // cannot be fully trusted as the final authority on whether money actually moved.
    //
    // The server-to-server webhook (/api/subscription/webhook), signed with RAZORPAY_WEBHOOK_SECRET
    // (known only to Razorpay and this server), is the ONLY place that flips subscription_status
    // to 'active'. This prevents any client-side replay or forgery from bypassing the paywall.
    db.prepare(`
      UPDATE subscriptions SET status = 'verified'
      WHERE user_id = ? AND razorpay_subscription_id = ?
    `).run(req.user.userId, razorpay_subscription_id);

    return res.json({ verified: true });
  } catch (err) {
    next(err);
  }
});

// ---------------------------------------------------------------------------
// POST /api/subscription/webhook
// Raw body is required — do NOT use express.json() on this route.
// Mounted with express.raw() in src/index.js BEFORE the global express.json() middleware.
// ---------------------------------------------------------------------------
router.post('/webhook', (req, res, next) => {
  try {
    const db = req.app.locals.db;

    // rawBody is set by express.raw() — it is a Buffer
    const rawBody = req.body;
    const signature = req.headers['x-razorpay-signature'];

    if (!signature) {
      return res.status(400).json({ error: 'Missing X-Razorpay-Signature header' });
    }

    // Verify webhook authenticity via HMAC SHA256 with RAZORPAY_WEBHOOK_SECRET
    const valid = verifyWebhookSignature({ rawBody, signature });
    if (!valid) {
      console.warn('[webhook] Invalid Razorpay webhook signature — rejecting');
      return res.status(400).json({ error: 'Invalid webhook signature' });
    }

    // Parse the verified payload
    let payload;
    try {
      payload = JSON.parse(rawBody.toString());
    } catch (_) {
      return res.status(400).json({ error: 'Invalid JSON payload' });
    }

    const event = payload.event;
    const subscriptionId = payload?.payload?.subscription?.entity?.id
      || payload?.payload?.payment?.entity?.subscription_id;

    // ---------------------------------------------------------------------------
    // WHY this webhook is the source of truth for subscription activation:
    // The client-side /verify call can be replayed or spoofed (the client receives
    // payment IDs from Razorpay Checkout and could send forged ones). The webhook is
    // a direct server-to-server call from Razorpay, signed with a shared secret
    // (RAZORPAY_WEBHOOK_SECRET) that only Razorpay and this server know. It is not
    // accessible to any browser or mobile client. Activating subscriptions based on
    // the webhook — and only the webhook — eliminates the entire class of client-side
    // payment-bypass vulnerabilities.
    // ---------------------------------------------------------------------------

    if (['subscription.activated', 'payment.captured'].includes(event)) {
      const now = Math.floor(Date.now() / 1000);

      if (subscriptionId) {
        // Find the user whose subscription this belongs to
        const sub = db.prepare(
          'SELECT user_id FROM subscriptions WHERE razorpay_subscription_id = ?'
        ).get(subscriptionId);

        if (sub) {
          // Flip subscription_status to 'active' — this is the ONLY place this happens
          db.prepare(
            "UPDATE users SET subscription_status = 'active', subscription_id = ? WHERE id = ?"
          ).run(subscriptionId, sub.user_id);

          db.prepare(
            "UPDATE subscriptions SET status = 'active', verified_at = ? WHERE razorpay_subscription_id = ?"
          ).run(now, subscriptionId);

          console.log(`[webhook] Subscription activated for user_id=${sub.user_id}, event=${event}`);
        } else {
          console.warn(`[webhook] Received ${event} for unknown subscription_id=${subscriptionId}`);
        }
      }
    } else {
      console.log(`[webhook] Received unhandled event: ${event} — acknowledged`);
    }

    // Always return 200 for verified events; Razorpay retries on non-200 responses
    return res.status(200).json({ received: true });
  } catch (err) {
    next(err);
  }
});

// ---------------------------------------------------------------------------
// GET /api/subscription/status
// ---------------------------------------------------------------------------
router.get('/status', requireAuth, (req, res, next) => {
  try {
    const db = req.app.locals.db;
    const user = db.prepare(
      'SELECT subscription_status, trial_start, trial_length_days FROM users WHERE id = ?'
    ).get(req.user.userId);

    const trialEndsAt    = user.trial_start + user.trial_length_days * 86400;
    const nowSeconds     = Math.floor(Date.now() / 1000);
    const daysRemaining  = Math.max(0, Math.ceil((trialEndsAt - nowSeconds) / 86400));

    return res.json({
      subscription_status: user.subscription_status,
      trial_start:         user.trial_start,
      trial_length_days:   user.trial_length_days,
      trialEndsAt,
      daysRemaining,
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
