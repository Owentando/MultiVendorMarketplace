require("dotenv").config();
const express = require("express");
const cors = require("cors");

const pool = require("./config/database");
const { errorHandler, notFound } = require("./middleware/errorHandler");
const authRoutes = require("./routes/authRoutes");
const userRoutes = require("./routes/userRoutes");
const categoryRoutes = require("./routes/categoryRoutes");
const productRoutes = require("./routes/productRoutes");
const vendorRoutes = require("./routes/vendorRoutes");
const checkoutRoutes = require("./routes/checkoutRoutes");
const orderRoutes = require("./routes/orderRoutes");
const paymentRoutes = require("./routes/paymentRoutes");
const adminRoutes = require("./routes/adminRoutes");
const currencyRoutes = require("./routes/currencyRoutes");

const app = express();

const allowedOrigins = (process.env.CLIENT_URL || "http://localhost:5173").split(",").map((s) => s.trim());
app.use(cors({ origin: allowedOrigins }));

// The payments router (Stripe webhook) must come BEFORE express.json(): it needs the raw body.
app.use("/api/payments", paymentRoutes);
app.use(express.json());
// Express 5 leaves req.body undefined for body-less requests; give handlers an empty object instead.
app.use((req, res, next) => {
  req.body = req.body || {};
  next();
});

app.use("/api/auth", authRoutes);
app.use("/api/users", userRoutes);
app.use("/api/categories", categoryRoutes);
app.use("/api/products", productRoutes);
app.use("/api/currency", currencyRoutes);
app.use("/api/vendors", vendorRoutes);
app.use("/api/checkout", checkoutRoutes);
app.use("/api/orders", orderRoutes);
app.use("/api/admin", adminRoutes);

app.get("/", (req, res) => res.send("Mandi marketplace API is running."));
app.get("/api/health", (req, res) => res.json({ success: true, message: "Marketplace API is running!" }));
app.get("/api/db-test", async (req, res) => {
  const result = await pool.query("SELECT current_database() AS database, current_schema() AS schema");
  res.json({ success: true, message: "Database connection successful!", ...result.rows[0] });
});

app.use(notFound);
app.use(errorHandler);

const PORT = process.env.PORT || 5000;

async function start() {
  await require("./db/migrate").migrate(); // idempotent: creates tables on first run
  if (process.env.SEED_ON_START === "true") await require("./db/seed").seed();
  if (process.env.RUN_WORKERS !== "false") require("./workers").startWorkers();
  app.listen(PORT, () => console.log(`Server running on port ${PORT}`));
}

if (require.main === module) {
  start().catch((err) => {
    console.error("Failed to start:", err);
    process.exit(1);
  });
}

module.exports = app;
