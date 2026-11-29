// Stripe webhook inbox with idempotency.
//  1. recordEvent stores the event; the Stripe event id is the primary key, so a duplicate delivery inserts nothing.
//  2. processStoredEvent runs the handler once and marks the row PROCESSED. Re-processing a PROCESSED event is a no-op.

async function recordEvent(db, event) {
  const { rows } = await db.query(
    `INSERT INTO webhook_events (id, type, payload) VALUES ($1, $2, $3)
     ON CONFLICT (id) DO NOTHING RETURNING id`,
    [event.id, event.type, JSON.stringify(event)]
  );
  return { isNew: rows.length > 0 };
}

function defaultHandlers() {
  // Loaded lazily so unit tests can run without Redis/Stripe installed.
  const payments = require("./paymentService");
  return {
    "payment_intent.succeeded": (event) => payments.handlePaymentSucceeded(event.data.object),
    "payment_intent.payment_failed": (event) => payments.handlePaymentFailed(event.data.object),
    "payment_intent.canceled": (event) => payments.handlePaymentFailed(event.data.object),
  };
}

async function processStoredEvent(db, eventId, handlers) {
  const { rows } = await db.query("SELECT id, status, payload FROM webhook_events WHERE id = $1", [eventId]);
  const row = rows[0];
  if (!row) return { status: "missing" };
  if (row.status === "PROCESSED") return { status: "duplicate" };

  const event = typeof row.payload === "string" ? JSON.parse(row.payload) : row.payload;
  const handler = (handlers || defaultHandlers())[event.type];

  try {
    if (handler) await handler(event);
    await db.query("UPDATE webhook_events SET status = 'PROCESSED', processed_at = NOW(), attempts = attempts + 1, error = NULL WHERE id = $1", [eventId]);
    return { status: handler ? "processed" : "ignored" };
  } catch (err) {
    await db.query("UPDATE webhook_events SET status = 'FAILED', attempts = attempts + 1, error = $2 WHERE id = $1", [eventId, err.message]);
    throw err; // the queue retries with backoff
  }
}

module.exports = { recordEvent, processStoredEvent };
