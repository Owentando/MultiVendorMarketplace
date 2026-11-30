const express = require("express");
const pool = require("../config/database");
const HttpError = require("../utils/httpError");
const { authenticate, authorize } = require("../middleware/auth");
const orders = require("../services/orderService");
const { maintenanceQueue } = require("../queues");

const router = express.Router();
router.use(authenticate, authorize("admin"));

router.get("/users", async (req, res) => {
  const { rows } = await pool.query("SELECT id, name, email, role, is_active, created_at FROM users ORDER BY id");
  res.json({ success: true, users: rows });
});

router.patch("/users/:id/active", async (req, res) => {
  if (Number(req.params.id) === req.user.id) throw new HttpError(400, "You cannot deactivate your own account.");
  await pool.query("UPDATE users SET is_active = $2 WHERE id = $1", [req.params.id, req.body.active !== false]);
  res.json({ success: true });
});

// ---- Vendors ----
router.get("/vendors", async (req, res) => {
  const { rows } = await pool.query(
    `SELECT vp.user_id, vp.business_name, vp.tax_id, vp.bank_account, vp.status, vp.reject_reason, vp.stripe_account_id, u.email, u.name
       FROM vendor_profiles vp JOIN users u ON u.id = vp.user_id ORDER BY vp.created_at DESC`
  );
  res.json({ success: true, vendors: rows });
});

router.patch("/vendors/:id", async (req, res) => {
  const status = req.body.status;
  if (!["APPROVED", "REJECTED", "PENDING"].includes(status)) throw new HttpError(400, "Status must be APPROVED, REJECTED or PENDING.");
  const { rowCount } = await pool.query(
    "UPDATE vendor_profiles SET status = $2, reject_reason = $3 WHERE user_id = $1",
    [req.params.id, status, status === "REJECTED" ? req.body.reason || "Details could not be verified." : null]
  );
  if (!rowCount) throw new HttpError(404, "Vendor not found.");
  res.json({ success: true });
});

// ---- Products moderation ----
router.get("/products", async (req, res) => {
  const { rows } = await pool.query(
    `SELECT p.id, p.name, p.price_cents, p.stock, p.status, p.is_flagged, p.flag_reason, p.created_at, vp.business_name AS vendor_name
       FROM products p JOIN vendor_profiles vp ON vp.user_id = p.vendor_id ORDER BY p.created_at DESC`
  );
  res.json({ success: true, products: rows });
});

router.patch("/products/:id/flag", async (req, res) => {
  const flagged = req.body.flagged !== false;
  await pool.query("UPDATE products SET is_flagged = $2, flag_reason = $3 WHERE id = $1", [req.params.id, flagged, flagged ? req.body.reason || "Flagged by admin" : null]);
  res.json({ success: true });
});

router.delete("/products/:id", async (req, res) => {
  await pool.query("UPDATE products SET status = 'REMOVED', updated_at = NOW() WHERE id = $1", [req.params.id]);
  res.json({ success: true });
});

// ---- Orders and disputes ----
router.get("/orders", async (req, res) => {
  const { rows } = await pool.query(
    `SELECT o.id, o.status, o.subtotal_cents, o.fee_cents, o.total_cents, o.currency, o.created_at,
            b.name AS buyer_name, vp.business_name AS vendor_name
       FROM orders o JOIN users b ON b.id = o.buyer_id JOIN vendor_profiles vp ON vp.user_id = o.vendor_id
      ORDER BY o.created_at DESC LIMIT 200`
  );
  res.json({ success: true, orders: rows });
});

router.get("/disputes", async (req, res) => {
  const { rows } = await pool.query(
    `SELECT d.id, d.order_id, d.reason, d.status, d.previous_status, d.admin_note, d.created_at, d.resolved_at,
            o.total_cents, o.currency, b.name AS buyer_name, vp.business_name AS vendor_name
       FROM disputes d JOIN orders o ON o.id = d.order_id
       JOIN users b ON b.id = d.buyer_id JOIN vendor_profiles vp ON vp.user_id = o.vendor_id
      ORDER BY (d.status = 'OPEN') DESC, d.created_at DESC`
  );
  res.json({ success: true, disputes: rows });
});

router.post("/disputes/:id/resolve", async (req, res) => {
  const result = await orders.resolveDispute(Number(req.params.id), req.user, req.body.decision, req.body.note);
  res.json({ success: true, ...result });
});

// ---- Payouts ----
router.get("/payouts", async (req, res) => {
  const { rows } = await pool.query(
    `SELECT p.id, p.order_id, p.amount_cents, p.status, p.note, p.created_at, o.currency, vp.business_name AS vendor_name
       FROM payouts p JOIN vendor_profiles vp ON vp.user_id = p.vendor_id JOIN orders o ON o.id = p.order_id
      ORDER BY (p.status = 'PENDING') DESC, p.created_at DESC`
  );
  res.json({ success: true, payouts: rows });
});

router.post("/payouts/:id/approve", async (req, res) => {
  await orders.approvePayout(Number(req.params.id));
  res.json({ success: true });
});

router.post("/payouts/:id/reject", async (req, res) => {
  await orders.rejectPayout(Number(req.params.id), req.body.note);
  res.json({ success: true });
});

// ---- Ledger, revenue and analytics ----
router.get("/ledger", async (req, res) => {
  const { rows } = await pool.query(
    `SELECT le.id, le.order_id, le.entry_type, le.amount_cents, le.description, le.created_at, o.currency
       FROM ledger_entries le JOIN orders o ON o.id = le.order_id
      ORDER BY le.id DESC LIMIT 300`
  );
  res.json({ success: true, entries: rows });
});

router.get("/stats", async (req, res) => {
  const [totals, perDay, perVendor] = await Promise.all([
    pool.query(
      `SELECT
         COALESCE((SELECT ROUND(SUM(le.amount_cents / o.exchange_rate)) FROM ledger_entries le JOIN orders o ON o.id = le.order_id WHERE le.entry_type = 'FEE_REVENUE'), 0)::int AS platform_revenue_cents,
         COALESCE((SELECT ROUND(SUM(o.total_cents / o.exchange_rate)) FROM orders o
                    WHERE o.status IN ('PAID','SHIPPED','DELIVERED','DISPUTED')
                      AND NOT EXISTS (SELECT 1 FROM payouts p WHERE p.order_id = o.id AND p.status = 'PAID')), 0)::int AS escrow_held_cents,
         (SELECT COUNT(*) FROM orders WHERE status <> 'PENDING')::int AS total_orders,
         (SELECT COUNT(*) FROM users)::int AS total_users,
         (SELECT COUNT(*) FROM disputes WHERE status = 'OPEN')::int AS open_disputes,
         (SELECT COUNT(*) FROM payouts WHERE status = 'PENDING')::int AS pending_payouts,
         (SELECT COUNT(*) FROM vendor_profiles WHERE status = 'PENDING')::int AS pending_vendors`
    ),
    pool.query(
      `SELECT created_at::date AS day, COUNT(*)::int AS orders,
              COALESCE(ROUND(SUM(total_cents / exchange_rate) FILTER (WHERE status NOT IN ('PENDING','CANCELLED'))), 0)::int AS revenue_cents
         FROM orders WHERE created_at > NOW() - INTERVAL '30 days' GROUP BY 1 ORDER BY 1`
    ),
    pool.query(
      `SELECT vp.business_name AS vendor_name, COALESCE(ROUND(SUM(o.subtotal_cents / o.exchange_rate)), 0)::int AS revenue_cents, COUNT(o.id)::int AS orders
         FROM vendor_profiles vp
         LEFT JOIN orders o ON o.vendor_id = vp.user_id AND o.status IN ('PAID','SHIPPED','DELIVERED')
        GROUP BY vp.user_id ORDER BY revenue_cents DESC`
    ),
  ]);
  res.json({ success: true, totals: totals.rows[0], ordersPerDay: perDay.rows, revenuePerVendor: perVendor.rows });
});

// Manually trigger the background search-index rebuild.
router.post("/reindex", async (req, res) => {
  await maintenanceQueue.add("reindex-search", {});
  res.json({ success: true, message: "Search reindex queued." });
});

module.exports = router;
