const pool = require("../config/database");
const { getStripe } = require("../config/stripe");
const HttpError = require("../utils/httpError");
const { transitionOrderTx } = require("./orderStateMachine");
const { postEntry } = require("./ledger");
const { restockOrder } = require("./inventory");
const { notifyOrderEvent } = require("./notifications");
const { payoutQueue } = require("../queues");
const { issueDisputeRefund } = require("./disputeRefund");

const autoApprove = () => process.env.AUTO_APPROVE_PAYOUTS === "true";
const delayMs = () => Number(process.env.PAYOUT_DELAY_MINUTES || 0) * 60 * 1000;

// Puts a release job on the payout queue (optionally delayed).
async function schedulePayout(payoutId, delay = 0) {
  await payoutQueue.add("release", { payoutId }, { delay, jobId: `payout-${payoutId}-${Date.now()}` });
}

async function getOrderFor(client, orderId) {
  const { rows } = await client.query("SELECT * FROM orders WHERE id = $1", [orderId]);
  if (!rows.length) throw new HttpError(404, "Order not found.");
  return rows[0];
}

// Vendor marks a PAID order as shipped.
async function markShipped(orderId, vendor, trackingNumber) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const order = await getOrderFor(client, orderId);
    if (order.vendor_id !== vendor.id) throw new HttpError(404, "Order not found."); // never reveal other vendors' orders
    await transitionOrderTx(client, { orderId, to: "SHIPPED", actorRole: "vendor", actorId: vendor.id, note: trackingNumber ? `Tracking ${trackingNumber}` : null });
    await client.query("UPDATE orders SET tracking_number = $2 WHERE id = $1", [orderId, trackingNumber || null]);
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
  await notifyOrderEvent(orderId, "shipped");
}

// Buyer confirms delivery: this is what ends escrow and schedules the vendor payout.
async function confirmDelivery(orderId, buyer) {
  const client = await pool.connect();
  let payout;
  try {
    await client.query("BEGIN");
    const order = await getOrderFor(client, orderId);
    if (order.buyer_id !== buyer.id) throw new HttpError(404, "Order not found.");
    await transitionOrderTx(client, { orderId, to: "DELIVERED", actorRole: "buyer", actorId: buyer.id, note: "Buyer confirmed delivery" });

    const status = autoApprove() ? "APPROVED" : "PENDING";
    const { rows } = await client.query(
      `INSERT INTO payouts (order_id, vendor_id, amount_cents, status, release_at)
       VALUES ($1, $2, $3, $4, NOW() + ($5 || ' milliseconds')::interval)
       ON CONFLICT (order_id) DO NOTHING RETURNING id, status`,
      [orderId, order.vendor_id, order.subtotal_cents, status, String(delayMs())]
    );
    payout = rows[0];
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }

  if (payout && payout.status === "APPROVED") await schedulePayout(payout.id, delayMs());
  await notifyOrderEvent(orderId, "delivered");
}

// Buyer asks for a refund / opens a dispute. The order moves to DISPUTED and any payout is put on hold.
async function requestRefund(orderId, buyer, reason) {
  if (!reason || !String(reason).trim()) throw new HttpError(400, "Please tell us why you want a refund.");
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const order = await getOrderFor(client, orderId);
    if (order.buyer_id !== buyer.id) throw new HttpError(404, "Order not found.");

    const { rows: payouts } = await client.query("SELECT status FROM payouts WHERE order_id = $1 FOR UPDATE", [orderId]);
    if (payouts[0] && payouts[0].status === "PAID") {
      throw new HttpError(409, "The seller has already been paid for this order. Please contact support.");
    }

    const previousStatus = order.status;
    await transitionOrderTx(client, { orderId, to: "DISPUTED", actorRole: "buyer", actorId: buyer.id, note: reason });
    await client.query(
      "INSERT INTO disputes (order_id, buyer_id, reason, previous_status) VALUES ($1, $2, $3, $4)",
      [orderId, buyer.id, String(reason).trim(), previousStatus]
    );
    await client.query("UPDATE payouts SET status = 'HELD', updated_at = NOW() WHERE order_id = $1 AND status IN ('PENDING', 'APPROVED')", [orderId]);
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

// Admin approves or rejects a refund request / dispute.
async function resolveDispute(disputeId, admin, decision, note) {
  if (!["approve", "reject"].includes(decision)) throw new HttpError(400, "Decision must be approve or reject.");

  const { rows } = await pool.query("SELECT * FROM disputes WHERE id = $1", [disputeId]);
  const dispute = rows[0];
  if (!dispute) throw new HttpError(404, "Dispute not found.");
  if (dispute.status !== "OPEN") throw new HttpError(409, "This dispute has already been resolved.");
  const order = await getOrderFor(pool, dispute.order_id);
  let demoPayment = false;

  // Money moves first. The idempotency key makes a retry after a crash safe.
  if (decision === "approve") {
    const result = await issueDisputeRefund(order, dispute, (...args) => getStripe().refunds.create(...args));
    demoPayment = result.demoPayment;
  }

  const client = await pool.connect();
  let autoReleasePayout = null;
  try {
    await client.query("BEGIN");
    await client.query("SELECT id FROM disputes WHERE id = $1 FOR UPDATE", [disputeId]);

    if (decision === "approve") {
      await transitionOrderTx(client, { orderId: order.id, to: "REFUNDED", actorRole: "admin", actorId: admin.id, note: note || "Refund approved" });
      await postEntry(client, order.id, "REFUND_OUT", -order.total_cents, "Refunded to buyer");
      await restockOrder(client, order.id);
      await client.query("UPDATE payouts SET status = 'CANCELLED', updated_at = NOW() WHERE order_id = $1 AND status IN ('PENDING', 'APPROVED', 'HELD')", [order.id]);
    } else {
      await transitionOrderTx(client, { orderId: order.id, to: dispute.previous_status, actorRole: "admin", actorId: admin.id, note: note || "Refund request rejected" });
      // Release the hold: a delivered order's payout goes back to the normal approval path.
      const { rows: held } = await client.query(
        "UPDATE payouts SET status = $2, updated_at = NOW() WHERE order_id = $1 AND status = 'HELD' RETURNING id, status",
        [order.id, autoApprove() ? "APPROVED" : "PENDING"]
      );
      if (held[0] && held[0].status === "APPROVED") autoReleasePayout = held[0].id;
    }

    await client.query(
      "UPDATE disputes SET status = $2, admin_note = $3, resolved_by = $4, resolved_at = NOW() WHERE id = $1",
      [disputeId, decision === "approve" ? "APPROVED" : "REJECTED", note || null, admin.id]
    );
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }

  if (autoReleasePayout) await schedulePayout(autoReleasePayout, 0);
  if (decision === "approve" && !demoPayment) await notifyOrderEvent(order.id, "refunded");
  if (decision === "approve") return { demoPayment };
}

// Admin approves a payout. Reject cancels it and leaves the money in escrow for the admin to handle.
async function approvePayout(payoutId) {
  const { rows } = await pool.query(
    "UPDATE payouts SET status = 'APPROVED', updated_at = NOW() WHERE id = $1 AND status = 'PENDING' RETURNING id",
    [payoutId]
  );
  if (!rows.length) throw new HttpError(409, "Only pending payouts can be approved.");
  await schedulePayout(payoutId, 0);
}

async function rejectPayout(payoutId, note) {
  const { rows } = await pool.query(
    "UPDATE payouts SET status = 'REJECTED', note = $2, updated_at = NOW() WHERE id = $1 AND status IN ('PENDING', 'APPROVED') RETURNING id",
    [payoutId, note || null]
  );
  if (!rows.length) throw new HttpError(409, "This payout can no longer be rejected.");
}

module.exports = { markShipped, confirmDelivery, requestRefund, resolveDispute, approvePayout, rejectPayout, schedulePayout };
