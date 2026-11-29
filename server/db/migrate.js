const fs = require("fs");
const path = require("path");
require("dotenv").config();
const pool = require("../config/database");

// Applies db/schema.sql. Idempotent, so it is safe to run on every start.
async function migrate() {
  const sql = fs.readFileSync(path.join(__dirname, "schema.sql"), "utf8");
  await pool.query(sql);
  console.log("Database schema is up to date.");
}

module.exports = { migrate };

if (require.main === module) {
  migrate()
    .then(() => pool.end())
    .catch((err) => {
      console.error("Migration failed:", err.message);
      process.exit(1);
    });
}
