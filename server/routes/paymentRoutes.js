const express = require("express");
const pool = require("../config/database");
const { getStripe, isStripeConfigured } = require("../config/stripe");
const { webhookQueue } = require("../queues");
const { recordEvent } = require("../services/webhookService");

const router = express.Router();

// GET /api/payments/config: publishable key for the browser
router.get("/config", (req, res) => {
  res.json({
    success: true,
    publishableKey: process.env.STRIPE_PUBLISHABLE_KEY || "",
    demoPayment: !isStripeConfigured(),
  });
});

// POST /api/payments/webhook
// Needs the RAW body to verify Stripe's signature, so this route is mounted before express.json().
//  1. verify the signature   2. store the event (duplicate ids are ignored)
//  3. queue it for the worker  4. answer 200 immediately so Stripe does not retry
router.post("/webhook", express.raw({ type: "application/json" }), async (req, res) => {
  let event;
  try {
    event = getStripe().webhooks.constructEvent(req.body, req.headers["stripe-signature"], process.env.STRIPE_WEBHOOK_SECRET);
  } catch (err) {
    return res.status(400).json({ success: false, message: `Webhook signature check failed: ${err.message}` });
  }

  await recordEvent(pool, event);
  // jobId = Stripe event id, so the queue also refuses to hold the same event twice.
  await webhookQueue.add("process", { eventId: event.id }, { jobId: event.id });
  res.json({ received: true });
});

module.exports = router;
