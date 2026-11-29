const express = require("express");
const { getCurrencyRates } = require("../services/currencyService");

const router = express.Router();

router.get("/rates", async (_req, res) => {
  const { baseCurrency, rates, asOf } = await getCurrencyRates();
  res.json({ success: true, baseCurrency, rates, asOf });
});

module.exports = router;
