const test = require("node:test");
const assert = require("node:assert/strict");
const { TRANSITIONS, canTransition, transitionOrderTx, InvalidTransitionError } = require("../services/orderStateMachine");

// A tiny in-memory stand-in for a pg client, enough to exercise the state machine.
function fakeClient(initialStatus) {
  const state = { status: initialStatus, events: [], queries: [] };
  return {
    state,
    async query(sql, params) {
      state.queries.push(sql);
      if (sql.startsWith("SELECT id, status FROM orders")) return { rows: state.status ? [{ id: params[0], status: state.status }] : [] };
      if (sql.startsWith("UPDATE orders SET status")) { state.status = params[0]; return { rowCount: 1 }; }
      if (sql.startsWith("INSERT INTO order_events")) { state.events.push(params); return { rowCount: 1 }; }
      throw new Error("unexpected query: " + sql);
    },
  };
}

test("every listed transition is allowed for its actor and for nobody else", () => {
  for (const [from, targets] of Object.entries(TRANSITIONS)) {
    for (const [to, actors] of Object.entries(targets)) {
      for (const actor of ["buyer", "vendor", "admin", "system"]) {
        assert.equal(canTransition(from, to, actor), actors.includes(actor), `${from}->${to} as ${actor}`);
      }
    }
  }
});

test("terminal states cannot move anywhere", () => {
  for (const from of ["REFUNDED", "CANCELLED"]) {
    for (const to of Object.keys(TRANSITIONS)) assert.equal(canTransition(from, to, "admin"), false);
  }
});

test("invalid jumps are rejected", () => {
  assert.equal(canTransition("PENDING", "SHIPPED", "vendor"), false);
  assert.equal(canTransition("PENDING", "DELIVERED", "buyer"), false);
  assert.equal(canTransition("PAID", "DELIVERED", "buyer"), false);
  assert.equal(canTransition("DELIVERED", "PAID", "admin"), false);
});

test("role rules: only the vendor ships, only the system marks paid", () => {
  assert.equal(canTransition("PAID", "SHIPPED", "vendor"), true);
  assert.equal(canTransition("PAID", "SHIPPED", "buyer"), false);
  assert.equal(canTransition("PENDING", "PAID", "buyer"), false);
  assert.equal(canTransition("PENDING", "PAID", "system"), true);
});

test("a valid transition updates the order, locks the row and writes the audit event", async () => {
  const client = fakeClient("SHIPPED");
  const result = await transitionOrderTx(client, { orderId: 7, to: "DELIVERED", actorRole: "buyer", actorId: 3, note: "ok" });
  assert.deepEqual(result, { orderId: 7, from: "SHIPPED", to: "DELIVERED" });
  assert.equal(client.state.status, "DELIVERED");
  assert.ok(client.state.queries[0].includes("FOR UPDATE"), "must lock the order row");
  assert.deepEqual(client.state.events[0], [7, "SHIPPED", "DELIVERED", "buyer", 3, "ok"]);
});

test("an invalid transition throws a 409 and changes nothing", async () => {
  const client = fakeClient("PENDING");
  await assert.rejects(
    transitionOrderTx(client, { orderId: 1, to: "SHIPPED", actorRole: "vendor" }),
    (err) => err instanceof InvalidTransitionError && err.status === 409
  );
  assert.equal(client.state.status, "PENDING");
  assert.equal(client.state.events.length, 0);
});

test("a second attempt at the same transition fails once the first succeeded (race safety)", async () => {
  const client = fakeClient("PENDING");
  await transitionOrderTx(client, { orderId: 1, to: "PAID", actorRole: "system" });
  await assert.rejects(transitionOrderTx(client, { orderId: 1, to: "PAID", actorRole: "system" }), InvalidTransitionError);
  assert.equal(client.state.events.length, 1);
});

test("a missing order gives a 404", async () => {
  await assert.rejects(transitionOrderTx(fakeClient(null), { orderId: 9, to: "PAID", actorRole: "system" }), (e) => e.status === 404);
});
