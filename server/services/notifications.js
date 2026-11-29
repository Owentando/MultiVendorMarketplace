const pool = require("../config/database");
const { emailQueue } = require("../queues");
const { formatMoney } = require("./money");

// Adds an email to the queue. The email worker sends it (with retries).
async function queueMail(to, subject, text) {
  await emailQueue.add("send", { to, subject, text });
}

async function loadParties(orderId) {
  const { rows } = await pool.query(
    `SELECT o.id, o.subtotal_cents, o.total_cents, o.currency, o.tracking_number,
            b.email AS buyer_email, b.name AS buyer_name,
            v.email AS vendor_email, vp.business_name
       FROM orders o
       JOIN users b ON b.id = o.buyer_id
       JOIN users v ON v.id = o.vendor_id
       JOIN vendor_profiles vp ON vp.user_id = o.vendor_id
      WHERE o.id = $1`,
    [orderId]
  );
  return rows[0];
}

// Order lifecycle emails: placed, shipped, delivered, refunded, payout released.
// A failure here is logged but never breaks the order flow itself.
async function notifyOrderEvent(orderId, event) {
  try {
    const o = await loadParties(orderId);
    if (!o) return;
    const total = formatMoney(o.total_cents, o.currency);
    const payout = formatMoney(o.subtotal_cents, o.currency);

    if (event === "placed") {
      await queueMail(o.buyer_email, `Order #${o.id} confirmed`, `Hi ${o.buyer_name}, your payment of ${total} for order #${o.id} was received. The money is held safely until you confirm delivery.`);
      await queueMail(o.vendor_email, `New order #${o.id}`, `${o.business_name} has a new paid order (#${o.id}). Please ship it and add a tracking number.`);
    } else if (event === "shipped") {
      await queueMail(o.buyer_email, `Order #${o.id} has shipped`, `Your order #${o.id} is on its way.${o.tracking_number ? " Tracking number: " + o.tracking_number + "." : ""} Confirm delivery in your orders page once it arrives.`);
    } else if (event === "delivered") {
      await queueMail(o.vendor_email, `Order #${o.id} delivered`, `The buyer confirmed delivery of order #${o.id}. Your payout of ${payout} is scheduled.`);
      await queueMail(o.buyer_email, `Order #${o.id} marked delivered`, `Thanks for confirming delivery of order #${o.id}.`);
    } else if (event === "refunded") {
      await queueMail(o.buyer_email, `Order #${o.id} refunded`, `Your refund of ${total} for order #${o.id} has been issued. It can take a few days to show on your statement.`);
      await queueMail(o.vendor_email, `Order #${o.id} refunded`, `Order #${o.id} was refunded to the buyer. No payout will be made for it.`);
    } else if (event === "payout") {
      await queueMail(o.vendor_email, `Payout released for order #${o.id}`, `A payout of ${payout} for order #${o.id} has been released to you.`);
    }
  } catch (err) {
    console.error(`Could not queue "${event}" email for order ${orderId}:`, err.message);
  }
}

module.exports = { queueMail, notifyOrderEvent };
