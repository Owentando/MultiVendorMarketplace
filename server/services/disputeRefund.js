async function issueDisputeRefund(order, dispute, refund) {
  if (order.payment_intent_id && order.payment_intent_id.startsWith("demo_")) {
    return { demoPayment: true };
  }

  await refund(
    {
      payment_intent: order.payment_intent_id,
      amount: order.total_cents,
      metadata: { order_id: String(order.id), dispute_id: String(dispute.id) },
    },
    { idempotencyKey: `refund-order-${order.id}` }
  );
  return { demoPayment: false };
}

module.exports = { issueDisputeRefund };
