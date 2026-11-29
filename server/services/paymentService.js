const crypto = require("crypto");
const pool = require("../config/database");
const { getStripe, isStripeConfigured } = require("../config/stripe");
const HttpError = require("../utils/httpError");
const { groupByVendor, computeTotals } = require("./checkoutMath");
const { transitionOrderTx } = require("./orderStateMachine");
const { postEntry } = require("./ledger");
const { restockOrder } = require("./inventory");
const { notifyOrderEvent } = require("./notifications");
const { normalizeCurrency, getExchangeRate, convertCents } = require("./currencyService");
const { validateColor } = require("./productColors");

const feePercent = () => Number(process.env.PLATFORM_FEE_PERCENT ?? 10);
const defaultCurrency = () => normalizeCurrency(process.env.CURRENCY || "usd");

// Validates cart items against the database and prices them on the SERVER.
// The client only sends product ids and quantities, never prices.
async function priceCart(db, items, buyerId, requestedCurrency = defaultCurrency()) {
  if (!Array.isArray(items) || items.length === 0) throw new HttpError(400, "Your cart is empty.");
  const currency = normalizeCurrency(requestedCurrency);
  const exchangeRate = await getExchangeRate(currency);

  const merged = new Map();
  for (const item of items) {
    const productId = Number.parseInt(item.productId, 10);
    const quantity = Number.parseInt(item.quantity, 10);
    if (!productId || !quantity || quantity < 1 || quantity > 99) throw new HttpError(400, "Invalid cart item.");
    const color = String(item.color || "").trim();
    if (!merged.has(productId)) merged.set(productId, new Map());
    const productLines = merged.get(productId);
    productLines.set(color, (productLines.get(color) || 0) + quantity);
  }

  const productIds = [...merged.keys()];
  const { rows } = await db.query(
    `SELECT p.id, p.name, p.price_cents, p.stock, p.colors, p.vendor_id, vp.business_name
       FROM products p
       JOIN vendor_profiles vp ON vp.user_id = p.vendor_id
      WHERE p.id = ANY($1) AND p.status = 'ACTIVE' AND p.is_flagged = FALSE AND vp.status = 'APPROVED'`,
    [productIds]
  );
  if (rows.length !== productIds.length) throw new HttpError(400, "One or more products in your cart are no longer available.");

  const lines = rows.flatMap((p) => {
    if (p.vendor_id === buyerId) throw new HttpError(400, "You cannot buy your own products.");
    const productLines = merged.get(p.id);
    const totalQuantity = [...productLines.values()].reduce((sum, quantity) => sum + quantity, 0);
    if (totalQuantity > p.stock) throw new HttpError(409, `Only ${p.stock} left of "${p.name}".`);
    return [...productLines.entries()].map(([requestedColor, quantity]) => ({
      productId: p.id,
      vendorId: p.vendor_id,
      vendorName: p.business_name,
      name: p.name,
      color: validateColor(requestedColor, p.colors || []),
      unitPriceCents: convertCents(p.price_cents, exchangeRate),
      quantity,
    }));
  });

  return { ...computeTotals(groupByVendor(lines), feePercent()), currency, exchangeRate };
}

// Creates the PENDING orders (one per vendor), reserves stock, then creates ONE PaymentIntent
// for the whole basket. Orders are committed BEFORE the PaymentIntent exists, so a webhook can
// never arrive for an order that is missing.
async function createCheckout({ buyer, items, shippingAddress, currency: requestedCurrency }) {
  const totals = await priceCart(pool, items, buyer.id, requestedCurrency || defaultCurrency());
  const checkoutRef = crypto.randomUUID();
  const client = await pool.connect();
  const orders = [];

  try {
    await client.query("BEGIN");
    for (const group of totals.groups) {
      // Reserve stock atomically: the WHERE clause stops two buyers taking the last item.
      for (const item of group.items) {
        const reserved = await client.query(
          `UPDATE products SET stock = stock - $2, updated_at = NOW()
            WHERE id = $1 AND stock >= $2 AND status = 'ACTIVE' RETURNING id`,
          [item.productId, item.quantity]
        );
        if (!reserved.rowCount) throw new HttpError(409, `"${item.name}" just sold out. Please update your cart.`);
      }
      const { rows } = await client.query(
        `INSERT INTO orders (checkout_ref, buyer_id, vendor_id, subtotal_cents, fee_cents, total_cents, currency, exchange_rate, shipping_address)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id`,
        [checkoutRef, buyer.id, group.vendorId, group.subtotalCents, group.feeCents, group.totalCents, totals.currency, totals.exchangeRate, shippingAddress || ""]
      );
      const orderId = rows[0].id;
      for (const item of group.items) {
        await client.query(
          "INSERT INTO order_items (order_id, product_id, name, unit_price_cents, variant_color, quantity) VALUES ($1, $2, $3, $4, $5, $6)",
          [orderId, item.productId, item.name, item.unitPriceCents, item.color, item.quantity]
        );
      }
      await client.query(
        "INSERT INTO order_events (order_id, from_status, to_status, actor_role, actor_id, note) VALUES ($1, NULL, 'PENDING', 'buyer', $2, 'Checkout started')",
        [orderId, buyer.id]
      );
      orders.push({ id: orderId, vendorName: group.vendorName, totalCents: group.totalCents });
    }
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }

  if (!isStripeConfigured()) {
    const mockIntentId = `demo_${checkoutRef}`;
    await pool.query("UPDATE orders SET payment_intent_id = $1 WHERE checkout_ref = $2", [mockIntentId, checkoutRef]);
    return { checkoutRef, clientSecret: null, demoPayment: true, orders, totals };
  }

  let intent;
  try {
    intent = await getStripe().paymentIntents.create(
      {
        amount: totals.totalCents,
        currency: totals.currency,
        automatic_payment_methods: { enabled: true },
        // transfer_group links the later vendor transfers to this payment.
        transfer_group: `checkout_${checkoutRef}`,
        metadata: { checkout_ref: checkoutRef, buyer_id: String(buyer.id) },
      },
      { idempotencyKey: `checkout-${checkoutRef}` }
    );
  } catch (err) {
    await cancelCheckout(checkoutRef, { role: "system" }, "Could not start payment");
    throw new HttpError(err.status || 502, `Could not start payment: ${err.message}`);
  }

  await pool.query("UPDATE orders SET payment_intent_id = $1 WHERE checkout_ref = $2", [intent.id, checkoutRef]);
  return { checkoutRef, clientSecret: intent.client_secret, orders, totals };
}

// Cancels every still-PENDING order of a checkout, returns the stock, and cancels the PaymentIntent.
async function cancelCheckout(checkoutRef, actor, note) {
  const client = await pool.connect();
  let paymentIntentId = null;
  try {
    await client.query("BEGIN");
    const { rows } = await client.query(
      "SELECT id, payment_intent_id FROM orders WHERE checkout_ref = $1 AND status = 'PENDING' FOR UPDATE",
      [checkoutRef]
    );
    for (const order of rows) {
      await transitionOrderTx(client, { orderId: order.id, to: "CANCELLED", actorRole: actor.role, actorId: actor.id || null, note });
      await restockOrder(client, order.id);
      paymentIntentId = order.payment_intent_id || paymentIntentId;
    }
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }

  if (paymentIntentId) {
    try {
      await getStripe().paymentIntents.cancel(paymentIntentId);
    } catch (err) {
      // Already succeeded/cancelled: nothing more to do.
      console.warn(`PaymentIntent ${paymentIntentId} not cancelled: ${err.message}`);
    }
  }
}

// Webhook / confirm handler: payment received -> PENDING orders become PAID and the money
// is recorded as held in escrow. Safe to run any number of times for the same payment.
async function handlePaymentSucceeded(intent, options = {}) {
  const checkoutRef = intent.metadata && intent.metadata.checkout_ref;
  if (!checkoutRef) return { ignored: true };

  const client = await pool.connect();
  const paid = [];
  const needRefund = [];
  try {
    await client.query("BEGIN");
    const { rows: orders } = await client.query("SELECT * FROM orders WHERE checkout_ref = $1 ORDER BY id FOR UPDATE", [checkoutRef]);
    // Throwing makes the queue retry later: covers an event that beats order creation.
    if (!orders.length) throw new Error(`Orders for checkout ${checkoutRef} not found yet`);

    const expected = orders.reduce((sum, o) => sum + o.total_cents, 0);
    if (intent.amount_received < expected) throw new Error(`Amount mismatch for checkout ${checkoutRef}`);
    if (intent.currency && orders.some((order) => order.currency !== intent.currency.toLowerCase())) {
      throw new Error(`Currency mismatch for checkout ${checkoutRef}`);
    }

    for (const order of orders) {
      if (order.status === "PENDING") {
        await transitionOrderTx(client, { orderId: order.id, to: "PAID", actorRole: "system", note: `Payment ${intent.id} succeeded` });
        await client.query("UPDATE orders SET payment_intent_id = $1 WHERE id = $2", [intent.id, order.id]);
        await postEntry(client, order.id, "ESCROW_IN", order.total_cents, "Buyer payment held in escrow");
        await client.query(
          `UPDATE products p SET sold_count = p.sold_count + oi.quantity
             FROM order_items oi WHERE oi.order_id = $1 AND oi.product_id = p.id`,
          [order.id]
        );
        paid.push(order);
      } else if (order.status === "CANCELLED") {
        needRefund.push(order); // customer paid for an order we already cancelled
      }
      // PAID or later: already processed, nothing to do (idempotent).
    }
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }

  for (const order of needRefund) {
    await getStripe().refunds.create(
      { payment_intent: intent.id, amount: order.total_cents, metadata: { order_id: String(order.id), reason: "order_was_cancelled" } },
      { idempotencyKey: `refund-cancelled-order-${order.id}` }
    );
  }
  if (!options.skipNotifications) {
    for (const order of paid) await notifyOrderEvent(order.id, "placed");
  }
  return { paid: paid.length, refunded: needRefund.length };
}

// Payment failed or was cancelled: release the reserved stock.
async function handlePaymentFailed(intent) {
  const checkoutRef = intent.metadata && intent.metadata.checkout_ref;
  if (!checkoutRef) return { ignored: true };
  await cancelCheckout(checkoutRef, { role: "system" }, `Payment ${intent.id} failed`);
  return { cancelled: true };
}

// Called by the browser right after Stripe confirms the card. It asks Stripe directly and runs
// the same idempotent handler as the webhook, so the page updates even if the webhook is late.
async function confirmCheckout(buyerId, checkoutRef) {
  const { rows } = await pool.query("SELECT payment_intent_id, currency FROM orders WHERE checkout_ref = $1 AND buyer_id = $2 LIMIT 1", [checkoutRef, buyerId]);
  if (!rows.length || !rows[0].payment_intent_id) throw new HttpError(404, "Checkout not found.");
  if (rows[0].payment_intent_id.startsWith("demo_")) {
    const { rows: totalsRows } = await pool.query(
      "SELECT COALESCE(SUM(total_cents), 0)::int AS amount FROM orders WHERE checkout_ref = $1",
      [checkoutRef]
    );
    await handlePaymentSucceeded({
      id: rows[0].payment_intent_id,
      amount_received: totalsRows[0].amount,
      currency: rows[0].currency,
      metadata: { checkout_ref: checkoutRef },
    }, { skipNotifications: true });
    return { status: "succeeded", demoPayment: true };
  }
  const intent = await getStripe().paymentIntents.retrieve(rows[0].payment_intent_id);
  if (intent.status === "succeeded") await handlePaymentSucceeded(intent);
  return { status: intent.status };
}

module.exports = { priceCart, createCheckout, cancelCheckout, handlePaymentSucceeded, handlePaymentFailed, confirmCheckout };
