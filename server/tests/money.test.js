const test = require("node:test");
const assert = require("node:assert/strict");
const { percentOf, toCents, formatMoney } = require("../services/money");
const { groupByVendor, computeTotals } = require("../services/checkoutMath");
const { convertCents, normalizeCurrency } = require("../services/currencyService");
const { parseColors, validateColor } = require("../services/productColors");

test("toCents converts decimal strings without float errors", () => {
  assert.equal(toCents("19.99"), 1999);
  assert.equal(toCents("0.1"), 10);
  assert.equal(toCents("5"), 500);
  assert.equal(toCents(12.5), 1250);
  assert.equal(toCents("1.005"), null);
  assert.equal(toCents("-3"), null);
  assert.equal(toCents("abc"), null);
  assert.equal(toCents(""), null);
});

test("percentOf returns integers and rounds to the nearest cent", () => {
  assert.equal(percentOf(1000, 10), 100);
  assert.equal(percentOf(1999, 10), 200);
  assert.equal(percentOf(5, 10), 1);
  assert.ok(Number.isInteger(percentOf(3333, 7.5)));
  assert.throws(() => percentOf(10.5, 10), TypeError);
});

test("formatMoney formats cents", () => {
  assert.equal(formatMoney(1234), "$12.34");
  assert.equal(formatMoney(5, "usd"), "$0.05");
});

test("currency conversion rounds to integer minor units and only accepts supported currencies", () => {
  assert.equal(convertCents(1234, 1), 1234);
  assert.equal(convertCents(1234, 18.5), 22829);
  assert.equal(convertCents(1, 1.5), 2);
  assert.equal(normalizeCurrency("zar"), "zar");
  assert.equal(normalizeCurrency("USD"), "usd");
  assert.throws(() => normalizeCurrency("EUR"), { status: 400 });
});

test("product colors are normalized, deduplicated and checked against available options", () => {
  const colors = parseColors("Black, pink\n Pink, Blue");
  assert.deepEqual(colors, ["Black", "pink", "Blue"]);
  assert.equal(validateColor("PINK", colors), "pink");
  assert.equal(validateColor("", []), null);
  assert.throws(() => validateColor("Green", colors), { status: 400 });
  assert.throws(() => parseColors(Array.from({ length: 13 }, (_, index) => `Color ${index + 1}`)), { status: 400 });
});

const lines = [
  { productId: 1, vendorId: 10, vendorName: "A", name: "Mug", unitPriceCents: 2400, quantity: 2 },
  { productId: 2, vendorId: 20, vendorName: "B", name: "Hub", unitPriceCents: 3900, quantity: 1 },
  { productId: 3, vendorId: 10, vendorName: "A", name: "Board", unitPriceCents: 4600, quantity: 1 },
];

test("checkout groups items by vendor", () => {
  const groups = groupByVendor(lines);
  assert.equal(groups.length, 2);
  const a = groups.find((g) => g.vendorId === 10);
  assert.equal(a.items.length, 2);
  assert.equal(a.subtotalCents, 2400 * 2 + 4600);
});

test("per-vendor totals add the platform fee on top and the grand total adds up exactly", () => {
  const t = computeTotals(groupByVendor(lines), 10);
  const a = t.groups.find((g) => g.vendorId === 10);
  assert.equal(a.subtotalCents, 9400);
  assert.equal(a.feeCents, 940);
  assert.equal(a.totalCents, 10340);
  assert.equal(t.subtotalCents, 9400 + 3900);
  assert.equal(t.feeCents, 940 + 390);
  assert.equal(t.totalCents, t.subtotalCents + t.feeCents);
  // The vendor payout (subtotal) plus the platform fee must always equal what the buyer paid.
  for (const g of t.groups) assert.equal(g.subtotalCents + g.feeCents, g.totalCents);
});
