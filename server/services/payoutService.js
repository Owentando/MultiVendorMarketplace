const pool = require("../config/database");
const { getStripe } = require("../config/stripe");
const { postEntry } = require("./ledger");
const { notifyOrderEvent } = require("./notifications");

// Releases an APPROVED payout to the vendor. Runs from the payout queue.
// The row lock plus the status check make double release impossible; the Stripe
// idempotency key protects against a crash between the transfer and the DB update.
async function releasePayout(payoutId) {
  const client = await pool.connect();
  let released = null;
  try {
    await client.query("BEGIN");
    const { rows } = await client.query("SELECT * FROM payouts WHERE id = $1 FOR UPDATE", [payoutId]);
    const payout = rows[0];
    if (!payout || payout.status !== "APPROVED") {
      await client.query("ROLLBACK");
      return { skipped: true, reason: payout ? `status is ${payout.status}` : "not found" };
    }

    const { rows: orderRows } = await client.query("SELECT * FROM orders WHERE id = $1", [payout.order_id]);
    const order = orderRows[0];
    if (order.status !== "DELIVERED") {
      await client.query("ROLLBACK");
      return { skipped: true, reason: `order is ${order.status}` };
    }

    const { rows: vp } = await client.query("SELECT stripe_account_id FROM vendor_profiles WHERE user_id = $1", [payout.vendor_id]);
    const accountId = vp[0] && vp[0].stripe_account_id;

    let transferId;
    let note;
    if (accountId) {
      // Real escrow release: move the vendor's share from the platform balance to their connected account.
      const transfer = await getStripe().transfers.create(
        {
          amount: payout.amount_cents,
          currency: order.currency,
          destination: accountId,
          transfer_group: `checkout_${order.checkout_ref}`,
          metadata: { order_id: String(order.id), payout_id: String(payout.id) },
        },
        { idempotencyKey: `payout-${payout.id}` }
      );
      transferId = transfer.id;
      note = "Stripe transfer";
    } else {
      // No connected account on file: record the payout as simulated so demos still work end to end.
      transferId = `simulated_${payout.id}`;
      note = "Simulated payout (vendor has no Stripe connected account)";
    }

    await client.query(
      "UPDATE payouts SET status = 'PAID', stripe_transfer_id = $2, note = $3, updated_at = NOW() WHERE id = $1",
      [payout.id, transferId, note]
    );
    await postEntry(client, order.id, "PAYOUT_OUT", -payout.amount_cents, "Released to vendor");
    await postEntry(client, order.id, "FEE_REVENUE", order.fee_cents, "Platform fee recognised");
    await client.query("COMMIT");
    released = order.id;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }

  if (released) await notifyOrderEvent(released, "payout");
  return { released };
}

module.exports = { releasePayout };
