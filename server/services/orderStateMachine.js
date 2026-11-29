// Order state machine. TRANSITIONS lists every allowed move and WHO may make it.
// Anything not listed is rejected, so an order can never reach an invalid state.
const TRANSITIONS = {
  PENDING: { PAID: ["system"], CANCELLED: ["buyer", "admin", "system"] },
  PAID: { SHIPPED: ["vendor"], REFUNDED: ["admin"], DISPUTED: ["buyer"] },
  SHIPPED: { DELIVERED: ["buyer", "system"], DISPUTED: ["buyer"] },
  DELIVERED: { DISPUTED: ["buyer"] },
  // An admin resolves a dispute by refunding, or by returning the order to where it was.
  DISPUTED: { REFUNDED: ["admin"], PAID: ["admin"], SHIPPED: ["admin"], DELIVERED: ["admin"] },
  REFUNDED: {},
  CANCELLED: {},
};

class InvalidTransitionError extends Error {
  constructor(from, to, actorRole) {
    super(`An order cannot move from ${from} to ${to} (${actorRole}).`);
    this.name = "InvalidTransitionError";
    this.status = 409;
  }
}

function canTransition(from, to, actorRole) {
  const allowed = TRANSITIONS[from] && TRANSITIONS[from][to];
  return Boolean(allowed && allowed.includes(actorRole));
}

/**
 * Moves an order to a new status using an existing DB client, so the caller can do more work
 * in the same transaction. The row is locked with FOR UPDATE: if a webhook and a user click
 * arrive together, the second one waits, sees the new status and is rejected cleanly.
 */
async function transitionOrderTx(client, { orderId, to, actorRole, actorId = null, note = null }) {
  const { rows } = await client.query("SELECT id, status FROM orders WHERE id = $1 FOR UPDATE", [orderId]);
  if (!rows.length) throw Object.assign(new Error("Order not found."), { status: 404 });

  const from = rows[0].status;
  if (!canTransition(from, to, actorRole)) throw new InvalidTransitionError(from, to, actorRole);

  await client.query("UPDATE orders SET status = $1, updated_at = NOW() WHERE id = $2", [to, orderId]);
  // Audit log: who, what and when.
  await client.query(
    `INSERT INTO order_events (order_id, from_status, to_status, actor_role, actor_id, note)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [orderId, from, to, actorRole, actorId, note]
  );
  return { orderId, from, to };
}

// Convenience wrapper that runs a single transition in its own transaction.
async function transitionOrder(pool, args) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await transitionOrderTx(client, args);
    await client.query("COMMIT");
    return result;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

module.exports = { TRANSITIONS, canTransition, transitionOrderTx, transitionOrder, InvalidTransitionError };
