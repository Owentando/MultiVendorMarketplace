// Puts the stock of a cancelled/refunded order back on the shelf.
async function restockOrder(client, orderId) {
  await client.query(
    `UPDATE products p
        SET stock = p.stock + oi.quantity, updated_at = NOW()
       FROM order_items oi
      WHERE oi.order_id = $1 AND oi.product_id = p.id`,
    [orderId]
  );
}

module.exports = { restockOrder };
