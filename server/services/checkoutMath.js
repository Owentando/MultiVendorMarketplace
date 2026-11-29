const { percentOf } = require("./money");

// Groups cart lines by vendor so each vendor gets its own order.
// line: { productId, vendorId, vendorName, name, unitPriceCents, quantity }
function groupByVendor(lines) {
  const groups = new Map();
  for (const line of lines) {
    if (!groups.has(line.vendorId)) {
      groups.set(line.vendorId, { vendorId: line.vendorId, vendorName: line.vendorName, items: [], subtotalCents: 0 });
    }
    const group = groups.get(line.vendorId);
    group.items.push(line);
    group.subtotalCents += line.unitPriceCents * line.quantity;
  }
  return [...groups.values()];
}

// Adds the platform fee per vendor order. The buyer pays subtotal + fee;
// the vendor is paid the subtotal; the platform keeps the fee.
function computeTotals(groups, feePercent) {
  const priced = groups.map((g) => {
    const feeCents = percentOf(g.subtotalCents, feePercent);
    return { ...g, feeCents, totalCents: g.subtotalCents + feeCents };
  });
  return {
    groups: priced,
    subtotalCents: priced.reduce((s, g) => s + g.subtotalCents, 0),
    feeCents: priced.reduce((s, g) => s + g.feeCents, 0),
    totalCents: priced.reduce((s, g) => s + g.totalCents, 0),
  };
}

module.exports = { groupByVendor, computeTotals };
