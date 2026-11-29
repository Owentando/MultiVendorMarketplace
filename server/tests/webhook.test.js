const test = require("node:test");
const assert = require("node:assert/strict");
const { recordEvent, processStoredEvent } = require("../services/webhookService");

// In-memory fake of the webhook_events table.
function fakeDb() {
  const rows = new Map();
  return {
    rows,
    async query(sql, params) {
      if (sql.includes("INSERT INTO webhook_events")) {
        if (rows.has(params[0])) return { rows: [] }; // ON CONFLICT DO NOTHING
        rows.set(params[0], { id: params[0], type: params[1], payload: params[2], status: "RECEIVED", attempts: 0 });
        return { rows: [{ id: params[0] }] };
      }
      if (sql.startsWith("SELECT id, status, payload")) return { rows: rows.has(params[0]) ? [rows.get(params[0])] : [] };
      if (sql.includes("SET status = 'PROCESSED'")) { const r = rows.get(params[0]); r.status = "PROCESSED"; r.attempts++; return { rowCount: 1 }; }
      if (sql.includes("SET status = 'FAILED'")) { const r = rows.get(params[0]); r.status = "FAILED"; r.attempts++; r.error = params[1]; return { rowCount: 1 }; }
      throw new Error("unexpected query: " + sql);
    },
  };
}

const event = { id: "evt_1", type: "payment_intent.succeeded", data: { object: { id: "pi_1", metadata: { checkout_ref: "abc" } } } };

test("the same Stripe event delivered twice is only stored once", async () => {
  const db = fakeDb();
  assert.equal((await recordEvent(db, event)).isNew, true);
  assert.equal((await recordEvent(db, event)).isNew, false);
  assert.equal(db.rows.size, 1);
});

test("a stored event runs its handler exactly once, even if processed twice (retry / duplicate job)", async () => {
  const db = fakeDb();
  await recordEvent(db, event);
  let calls = 0;
  const handlers = { "payment_intent.succeeded": async () => { calls++; } };
  assert.equal((await processStoredEvent(db, "evt_1", handlers)).status, "processed");
  assert.equal((await processStoredEvent(db, "evt_1", handlers)).status, "duplicate");
  assert.equal(calls, 1);
});

test("a failing handler marks the event FAILED and rethrows so the queue retries; a later success clears it", async () => {
  const db = fakeDb();
  await recordEvent(db, event);
  let attempt = 0;
  // Simulates "payment webhook arrived before the order existed": fails first, then succeeds.
  const handlers = { "payment_intent.succeeded": async () => { if (++attempt === 1) throw new Error("orders not found yet"); } };
  await assert.rejects(processStoredEvent(db, "evt_1", handlers), /not found yet/);
  assert.equal(db.rows.get("evt_1").status, "FAILED");
  assert.equal((await processStoredEvent(db, "evt_1", handlers)).status, "processed");
  assert.equal(db.rows.get("evt_1").status, "PROCESSED");
  assert.equal(db.rows.get("evt_1").attempts, 2);
});

test("event types without a handler are acknowledged and ignored", async () => {
  const db = fakeDb();
  await recordEvent(db, { id: "evt_2", type: "customer.created", data: { object: {} } });
  assert.equal((await processStoredEvent(db, "evt_2", {})).status, "ignored");
});
