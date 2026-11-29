require("dotenv").config();
const { Worker } = require("bullmq");
const connection = require("../config/redis");
const pool = require("../config/database");
const { emailQueue, maintenanceQueue } = require("../queues");
const { sendMail } = require("../services/email");
const { processStoredEvent } = require("../services/webhookService");
const { releasePayout } = require("../services/payoutService");
const { cancelCheckout } = require("../services/paymentService");

// Cancels orders that were never paid, which returns their reserved stock.
async function expirePendingOrders() {
  const ttl = Number(process.env.PENDING_ORDER_TTL_MINUTES || 30);
  const { rows } = await pool.query(
    "SELECT DISTINCT checkout_ref FROM orders WHERE status = 'PENDING' AND created_at < NOW() - ($1 || ' minutes')::interval",
    [String(ttl)]
  );
  for (const row of rows) await cancelCheckout(row.checkout_ref, { role: "system" }, "Payment window expired");
  return { expired: rows.length };
}

// Search index maintenance. Product text is indexed by a generated column that Postgres keeps
// in sync on every write; this job rebuilds the GIN index to keep it compact and healthy.
async function reindexSearch() {
  await pool.query("REINDEX INDEX CONCURRENTLY idx_products_search");
  return { reindexed: true };
}

// Inventory reconciliation: repair negative stock and recompute sold counts from real orders.
async function reconcileInventory() {
  const fixed = await pool.query("UPDATE products SET stock = 0 WHERE stock < 0");
  await pool.query(
    `UPDATE products p SET sold_count = COALESCE(s.qty, 0)
       FROM (
         SELECT oi.product_id, SUM(oi.quantity)::int AS qty
           FROM order_items oi JOIN orders o ON o.id = oi.order_id
          WHERE o.status IN ('PAID', 'SHIPPED', 'DELIVERED', 'DISPUTED')
          GROUP BY oi.product_id
       ) s
      WHERE s.product_id = p.id AND p.sold_count <> s.qty`
  );
  return { negativeStockFixed: fixed.rowCount };
}

function startWorkers() {
  const opts = { connection };
  const workers = [
    new Worker("email", (job) => sendMail(job.data), { ...opts, concurrency: 5 }),
    new Worker("webhooks", (job) => processStoredEvent(pool, job.data.eventId), { ...opts, concurrency: 5 }),
    new Worker("payouts", (job) => releasePayout(job.data.payoutId), { ...opts, concurrency: 2 }),
    new Worker(
      "maintenance",
      (job) => {
        if (job.name === "expire-pending-orders") return expirePendingOrders();
        if (job.name === "reindex-search") return reindexSearch();
        if (job.name === "reconcile-inventory") return reconcileInventory();
      },
      { ...opts, concurrency: 1 }
    ),
  ];

  for (const w of workers) {
    w.on("failed", (job, err) => console.error(`[${w.name}] job ${job && job.id} failed (attempt ${job && job.attemptsMade}):`, err.message));
  }

  // Recurring jobs
  Promise.all([
    maintenanceQueue.upsertJobScheduler("expire-pending", { every: 15 * 60 * 1000 }, { name: "expire-pending-orders" }),
    maintenanceQueue.upsertJobScheduler("reindex-search", { every: 6 * 60 * 60 * 1000 }, { name: "reindex-search" }),
    maintenanceQueue.upsertJobScheduler("reconcile-inventory", { every: 60 * 60 * 1000 }, { name: "reconcile-inventory" }),
  ]).catch((err) => console.error("Could not schedule recurring jobs:", err.message));

  console.log("Background workers started: email, webhooks, payouts, maintenance");
  return workers;
}

module.exports = { startWorkers, expirePendingOrders, reindexSearch, reconcileInventory };

if (require.main === module) startWorkers();
