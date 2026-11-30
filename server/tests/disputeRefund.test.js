const test = require("node:test");
const assert = require("node:assert/strict");
const { issueDisputeRefund } = require("../services/disputeRefund");

const order = { id: 8, payment_intent_id: "pi_123", total_cents: 5000 };
const dispute = { id: 2 };

test("demo-payment disputes can be approved without contacting Stripe", async () => {
  let refundCalled = false;
  const result = await issueDisputeRefund(
    { ...order, payment_intent_id: "demo_checkout" },
    dispute,
    async () => { refundCalled = true; }
  );
  assert.deepEqual(result, { demoPayment: true });
  assert.equal(refundCalled, false);
});

test("real dispute approvals issue an idempotent refund in the order currency amount", async () => {
  let refundArgs;
  const result = await issueDisputeRefund(order, dispute, async (...args) => { refundArgs = args; });
  assert.deepEqual(result, { demoPayment: false });
  assert.deepEqual(refundArgs, [
    { payment_intent: "pi_123", amount: 5000, metadata: { order_id: "8", dispute_id: "2" } },
    { idempotencyKey: "refund-order-8" },
  ]);
});
