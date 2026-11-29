// Posts one ledger entry. UNIQUE (order_id, entry_type) means a retried job or a
// duplicate webhook can never post the same money movement twice.
async function postEntry(client, orderId, entryType, amountCents, description) {
  await client.query(
    `INSERT INTO ledger_entries (order_id, entry_type, amount_cents, description)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (order_id, entry_type) DO NOTHING`,
    [orderId, entryType, amountCents, description]
  );
}

module.exports = { postEntry };
