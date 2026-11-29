const Stripe = require("stripe");
require("dotenv").config();

let client = null;

function isStripeConfigured() {
  return Boolean(process.env.STRIPE_SECRET_KEY && !process.env.STRIPE_SECRET_KEY.includes("xxx"));
}

// Returns the Stripe client, or throws a clear error if the test key is missing.
function getStripe() {
  if (!isStripeConfigured()) {
    const err = new Error("Stripe is not configured. Add STRIPE_SECRET_KEY (test mode) to server/.env");
    err.status = 503;
    throw err;
  }
  if (!client) client = new Stripe(process.env.STRIPE_SECRET_KEY);
  return client;
}

module.exports = { getStripe, isStripeConfigured };
