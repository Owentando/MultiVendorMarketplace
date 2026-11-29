const express = require("express");
const pool = require("../config/database");
const HttpError = require("../utils/httpError");
const { authenticate, authorize } = require("../middleware/auth");
const { requireFields, toInt } = require("../utils/validate");
const { toCents } = require("../services/money");
const { parseColors } = require("../services/productColors");
const { markShipped } = require("../services/orderService");

const router = express.Router();

// Every vendor route requires a logged-in vendor. Queries below always filter by req.user.id,
// so a vendor can never read or change another vendor's products, orders or payouts.
router.use(authenticate, authorize("vendor"));

const requireApproved = async (req) => {
  const { rows } = await pool.query("SELECT status FROM vendor_profiles WHERE user_id = $1", [req.user.id]);
  if (!rows[0] || rows[0].status !== "APPROVED") {
    throw new HttpError(403, "Your vendor account is not approved yet. You can add products once an admin approves it.");
  }
};

// ---- Onboarding / profile ----
router.get("/me", async (req, res) => {
  const { rows } = await pool.query(
    "SELECT business_name, tax_id, bank_account, status, reject_reason, stripe_account_id FROM vendor_profiles WHERE user_id = $1",
    [req.user.id]
  );
  res.json({ success: true, profile: rows[0] || null });
});

router.put("/me", async (req, res) => {
  requireFields(req.body, ["businessName", "taxId", "bankAccount"]);
  const stripeAccount = (req.body.stripeAccountId || "").trim() || null;
  if (stripeAccount && !/^acct_\w+$/.test(stripeAccount)) throw new HttpError(400, "A Stripe account id looks like acct_123...");
  // Editing details after a rejection puts the profile back in the review queue.
  const { rows } = await pool.query(
    `UPDATE vendor_profiles
        SET business_name = $2, tax_id = $3, bank_account = $4, stripe_account_id = $5,
            status = CASE WHEN status = 'REJECTED' THEN 'PENDING' ELSE status END,
            reject_reason = CASE WHEN status = 'REJECTED' THEN NULL ELSE reject_reason END
      WHERE user_id = $1
      RETURNING business_name, tax_id, bank_account, status, reject_reason, stripe_account_id`,
    [req.user.id, req.body.businessName.trim(), req.body.taxId.trim(), req.body.bankAccount.trim(), stripeAccount]
  );
  res.json({ success: true, profile: rows[0] });
});

// ---- Products ----
function parseProduct(body) {
  requireFields(body, ["name", "price", "stock"]);
  const priceCents = toCents(body.price);
  if (priceCents === null) throw new HttpError(400, "Price must be a number such as 19.99.");
  const stock = toInt(body.stock, -1);
  if (stock < 0) throw new HttpError(400, "Stock must be 0 or more.");
  const images = (Array.isArray(body.images) ? body.images : String(body.images || "").split(/[\n,]/))
    .map((s) => String(s).trim()).filter(Boolean).slice(0, 5);
  return {
    name: String(body.name).trim(),
    description: String(body.description || "").trim(),
    priceCents,
    stock,
    images,
    colors: parseColors(body.colors),
    categoryId: body.categoryId ? toInt(body.categoryId, null) : null,
  };
}

router.get("/products", async (req, res) => {
  const { rows } = await pool.query(
    `SELECT p.*, c.name AS category FROM products p LEFT JOIN categories c ON c.id = p.category_id
      WHERE p.vendor_id = $1 AND p.status <> 'REMOVED' ORDER BY p.created_at DESC`,
    [req.user.id]
  );
  res.json({ success: true, products: rows.map(({ search_vector, ...p }) => p) });
});

router.post("/products", async (req, res) => {
  await requireApproved(req);
  const p = parseProduct(req.body);
  const { rows } = await pool.query(
    `INSERT INTO products (vendor_id, category_id, name, description, price_cents, stock, images, colors)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
    [req.user.id, p.categoryId, p.name, p.description, p.priceCents, p.stock, p.images, p.colors]
  );
  res.status(201).json({ success: true, id: rows[0].id });
});

router.put("/products/:id", async (req, res) => {
  const p = parseProduct(req.body);
  const { rowCount } = await pool.query(
    `UPDATE products SET category_id = $3, name = $4, description = $5, price_cents = $6, stock = $7, images = $8, colors = $9, updated_at = NOW()
      WHERE id = $1 AND vendor_id = $2 AND status <> 'REMOVED'`,
    [req.params.id, req.user.id, p.categoryId, p.name, p.description, p.priceCents, p.stock, p.images, p.colors]
  );
  if (!rowCount) throw new HttpError(404, "Product not found.");
  res.json({ success: true });
});

// Archive / restore. Archived products disappear from the storefront but keep their order history.
router.patch("/products/:id/archive", async (req, res) => {
  const archived = req.body.archived !== false;
  const { rowCount } = await pool.query(
    "UPDATE products SET status = $3, updated_at = NOW() WHERE id = $1 AND vendor_id = $2 AND status <> 'REMOVED'",
    [req.params.id, req.user.id, archived ? "ARCHIVED" : "ACTIVE"]
  );
  if (!rowCount) throw new HttpError(404, "Product not found.");
  res.json({ success: true });
});

// Delete: removed for good if it was never ordered, otherwise archived so past orders stay intact.
router.delete("/products/:id", async (req, res) => {
  const owned = await pool.query("SELECT 1 FROM products WHERE id = $1 AND vendor_id = $2", [req.params.id, req.user.id]);
  if (!owned.rowCount) throw new HttpError(404, "Product not found.");
  const used = await pool.query("SELECT 1 FROM order_items WHERE product_id = $1 LIMIT 1", [req.params.id]);
  if (used.rowCount) {
    await pool.query("UPDATE products SET status = 'ARCHIVED', updated_at = NOW() WHERE id = $1", [req.params.id]);
    return res.json({ success: true, archived: true, message: "This product has past orders, so it was archived instead of deleted." });
  }
  await pool.query("DELETE FROM products WHERE id = $1", [req.params.id]);
  res.json({ success: true, deleted: true });
});

// ---- Orders ----
router.get("/orders", async (req, res) => {
  const { rows } = await pool.query(
    `SELECT o.id, o.status, o.subtotal_cents, o.fee_cents, o.total_cents, o.currency, o.tracking_number, o.shipping_address, o.created_at,
            u.name AS buyer_name,
            (SELECT json_agg(json_build_object('name', oi.name, 'quantity', oi.quantity, 'unitPriceCents', oi.unit_price_cents, 'color', oi.variant_color))
               FROM order_items oi WHERE oi.order_id = o.id) AS items
       FROM orders o JOIN users u ON u.id = o.buyer_id
      WHERE o.vendor_id = $1 AND o.status <> 'PENDING' ORDER BY o.created_at DESC`,
    [req.user.id]
  );
  res.json({ success: true, orders: rows });
});

router.patch("/orders/:id/ship", async (req, res) => {
  await markShipped(Number(req.params.id), req.user, (req.body.trackingNumber || "").trim());
  res.json({ success: true });
});

// ---- Payouts and summary ----
router.get("/payouts", async (req, res) => {
  const { rows } = await pool.query(
    `SELECT p.id, p.order_id, p.amount_cents, p.status, p.note, p.created_at, p.updated_at, o.currency
       FROM payouts p JOIN orders o ON o.id = p.order_id
      WHERE p.vendor_id = $1 ORDER BY p.created_at DESC`,
    [req.user.id]
  );
  res.json({ success: true, payouts: rows });
});

router.get("/stats", async (req, res) => {
  const { rows } = await pool.query(
    `SELECT
       COALESCE((SELECT ROUND(SUM(subtotal_cents / exchange_rate)) FROM orders WHERE vendor_id = $1 AND status IN ('PAID','SHIPPED','DELIVERED')), 0)::int AS sales_cents,
       COALESCE((SELECT ROUND(SUM(p.amount_cents / o.exchange_rate)) FROM payouts p JOIN orders o ON o.id = p.order_id WHERE p.vendor_id = $1 AND p.status = 'PAID'), 0)::int AS paid_out_cents,
       COALESCE((SELECT ROUND(SUM(p.amount_cents / o.exchange_rate)) FROM payouts p JOIN orders o ON o.id = p.order_id WHERE p.vendor_id = $1 AND p.status IN ('PENDING','APPROVED','HELD')), 0)::int AS pending_payout_cents,
       COALESCE((SELECT ROUND(SUM(subtotal_cents / exchange_rate)) FROM orders WHERE vendor_id = $1 AND status IN ('PAID','SHIPPED')), 0)::int AS in_escrow_cents,
       (SELECT COUNT(*) FROM orders WHERE vendor_id = $1 AND status = 'PAID')::int AS to_ship`,
    [req.user.id]
  );
  res.json({ success: true, stats: rows[0] });
});

module.exports = router;
