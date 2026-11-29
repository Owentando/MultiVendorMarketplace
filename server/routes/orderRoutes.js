const express = require("express");
const pool = require("../config/database");
const HttpError = require("../utils/httpError");
const { authenticate, authorize } = require("../middleware/auth");
const orders = require("../services/orderService");
const payments = require("../services/paymentService");

const router = express.Router();
router.use(authenticate);

const ORDER_SELECT = `
  SELECT o.id, o.checkout_ref, o.status, o.subtotal_cents, o.fee_cents, o.total_cents, o.currency,
         o.tracking_number, o.shipping_address, o.created_at, o.vendor_id, vp.business_name AS vendor_name,
         (SELECT json_agg(json_build_object('productId', oi.product_id, 'name', oi.name, 'quantity', oi.quantity, 'unitPriceCents', oi.unit_price_cents, 'color', oi.variant_color))
            FROM order_items oi WHERE oi.order_id = o.id) AS items,
         (SELECT json_build_object('id', d.id, 'status', d.status, 'reason', d.reason, 'adminNote', d.admin_note)
            FROM disputes d WHERE d.order_id = o.id ORDER BY d.id DESC LIMIT 1) AS dispute
    FROM orders o JOIN vendor_profiles vp ON vp.user_id = o.vendor_id`;

// GET /api/orders  (the buyer's own orders)
router.get("/", authorize("buyer"), async (req, res) => {
  const { rows } = await pool.query(`${ORDER_SELECT} WHERE o.buyer_id = $1 ORDER BY o.created_at DESC`, [req.user.id]);
  res.json({ success: true, orders: rows });
});

// GET /api/orders/:id  (buyer, the order's vendor, or admin) including the audit trail
router.get("/:id", async (req, res) => {
  const { rows } = await pool.query(`${ORDER_SELECT} WHERE o.id = $1`, [req.params.id]);
  const order = rows[0];
  const mine = order && (order.vendor_id === req.user.id || req.user.role === "admin" ||
    (await pool.query("SELECT 1 FROM orders WHERE id = $1 AND buyer_id = $2", [order.id, req.user.id])).rowCount > 0);
  if (!mine) throw new HttpError(404, "Order not found.");
  const events = await pool.query(
    "SELECT from_status, to_status, actor_role, actor_id, note, created_at FROM order_events WHERE order_id = $1 ORDER BY id",
    [order.id]
  );
  res.json({ success: true, order, events: events.rows });
});

router.post("/:id/confirm-delivery", authorize("buyer"), async (req, res) => {
  await orders.confirmDelivery(Number(req.params.id), req.user);
  res.json({ success: true });
});

// Cancels an unpaid checkout (all of its pending orders) and releases the reserved stock.
router.post("/:id/cancel", authorize("buyer"), async (req, res) => {
  const { rows } = await pool.query("SELECT checkout_ref FROM orders WHERE id = $1 AND buyer_id = $2", [req.params.id, req.user.id]);
  if (!rows[0]) throw new HttpError(404, "Order not found.");
  await payments.cancelCheckout(rows[0].checkout_ref, { role: "buyer", id: req.user.id }, "Cancelled by buyer");
  res.json({ success: true });
});

router.post("/:id/refund-request", authorize("buyer"), async (req, res) => {
  await orders.requestRefund(Number(req.params.id), req.user, req.body.reason);
  res.status(201).json({ success: true });
});

module.exports = router;
