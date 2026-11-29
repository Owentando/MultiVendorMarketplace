const HttpError = require("../utils/httpError");

const BASE_CURRENCY = "usd";
const SUPPORTED_CURRENCIES = ["usd", "zar"];
const RATE_CACHE_MS = 60 * 60 * 1000;
const RATE_URL = "https://api.frankfurter.app/latest?from=USD&to=ZAR";

let cachedRates = null;
let rateRequest = null;

function normalizeCurrency(value) {
  const currency = String(value || BASE_CURRENCY).trim().toLowerCase();
  if (!SUPPORTED_CURRENCIES.includes(currency)) {
    throw new HttpError(400, "Currency must be USD or ZAR.");
  }
  return currency;
}

async function fetchRates() {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 7000);
  let response;
  try {
    response = await fetch(RATE_URL, { signal: controller.signal });
  } catch (err) {
    throw new HttpError(503, `Unable to load the ZAR exchange rate: ${err.message}`);
  } finally {
    clearTimeout(timeout);
  }

  if (!response.ok) throw new HttpError(503, "Unable to load the ZAR exchange rate. Try again later.");

  let data;
  try {
    data = await response.json();
  } catch {
    throw new HttpError(503, "The exchange-rate service returned an invalid response.");
  }

  const zarRate = Number(data.rates && data.rates.ZAR);
  if (!Number.isFinite(zarRate) || zarRate <= 0 || !data.date) {
    throw new HttpError(503, "The exchange-rate service returned an invalid ZAR rate.");
  }

  cachedRates = {
    baseCurrency: BASE_CURRENCY,
    rates: { usd: 1, zar: zarRate },
    asOf: data.date,
    fetchedAt: Date.now(),
  };
  return cachedRates;
}

async function getCurrencyRates() {
  if (cachedRates && Date.now() - cachedRates.fetchedAt < RATE_CACHE_MS) return cachedRates;
  if (!rateRequest) rateRequest = fetchRates();
  try {
    return await rateRequest;
  } finally {
    rateRequest = null;
  }
}

async function getExchangeRate(currency) {
  const normalized = normalizeCurrency(currency);
  if (normalized === BASE_CURRENCY) return 1;
  const { rates } = await getCurrencyRates();
  return rates[normalized];
}

function convertCents(amountCents, rate) {
  if (!Number.isSafeInteger(amountCents) || !Number.isFinite(rate) || rate <= 0) {
    throw new TypeError("A valid integer amount and positive exchange rate are required.");
  }
  const converted = Math.round(amountCents * rate);
  if (!Number.isSafeInteger(converted)) throw new RangeError("Converted amount is too large.");
  return converted;
}

module.exports = {
  BASE_CURRENCY,
  SUPPORTED_CURRENCIES,
  normalizeCurrency,
  getCurrencyRates,
  getExchangeRate,
  convertCents,
};
