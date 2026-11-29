// Money helpers. Everything is an integer number of minor units (cents/paisa).

// Percentage of an integer amount, rounded to the nearest minor unit.
function percentOf(amountCents, percent) {
  if (!Number.isInteger(amountCents)) throw new TypeError("amountCents must be an integer");
  return Math.round((amountCents * percent) / 100);
}

// Converts "12.34" / 12.34 / "12" into 1234 without float drift. Returns null if invalid.
function toCents(value) {
  const str = String(value ?? "").trim();
  if (!/^\d+(\.\d{1,2})?$/.test(str)) return null;
  const [whole, frac = ""] = str.split(".");
  return Number.parseInt(whole, 10) * 100 + Number.parseInt(frac.padEnd(2, "0") || "0", 10);
}

function formatMoney(cents, currency = "usd") {
  const symbol = currency.toLowerCase() === "usd" ? "$" : currency.toUpperCase() + " ";
  return `${symbol}${(cents / 100).toFixed(2)}`;
}

module.exports = { percentOf, toCents, formatMoney };
