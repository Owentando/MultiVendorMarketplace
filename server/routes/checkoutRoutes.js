const express = require("express");
const { authenticate, authorize } = require("../middleware/auth");
const HttpError = require("../utils/httpError");
const payments = require("../services/paymentService");
const pool = require("../config/database");

const router = express.Router();
router.use(authenticate, authorize("buyer"));

// POST /api/checkout/preview  { items: [{ productId, quantity }] }
// Prices the cart on the server: per-vendor totals, platform fee and grand total.
router.post("/preview", async (req, res) => {
  const totals = await payments.priceCart(pool, req.body.items, req.user.id, req.body.currency);
  res.json({ success: true, summary: totals, feePercent: Number(process.env.PLATFORM_FEE_PERCENT ?? 10) });
});

// POST /api/checkout  { items, shippingAddress }  ->  creates orders + a Stripe PaymentIntent
router.post("/", async (req, res) => {
  const shippingAddress = (req.body.shippingAddress || "").trim();
  if (shippingAddress.length < 8) throw new HttpError(400, "Enter a delivery address.");
  const result = await payments.createCheckout({
    buyer: req.user,
    items: req.body.items,
    shippingAddress,
    currency: req.body.currency,
  });
  res.status(201).json({ success: true, ...result });
});

// POST /api/checkout/confirm  { checkoutRef }  (called after the card is confirmed in the browser)
router.post("/confirm", async (req, res) => {
  if (!req.body.checkoutRef) throw new HttpError(400, "checkoutRef is required.");
  const result = await payments.confirmCheckout(req.user.id, req.body.checkoutRef);
  res.json({ success: true, ...result });
});

module.exports = router;
