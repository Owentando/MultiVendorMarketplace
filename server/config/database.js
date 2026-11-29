const { Pool } = require("pg");
require("dotenv").config();

// One shared connection pool for the whole API.
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  // Render's external database URL needs SSL; local and Docker databases do not.
  ssl: process.env.DATABASE_SSL === "true" ? { rejectUnauthorized: false } : false,
});

pool.on("error", (err) => console.error("Unexpected PostgreSQL error:", err.message));

module.exports = pool;
