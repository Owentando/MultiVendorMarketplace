const express = require("express");
const pool = require("../config/database");

const router = express.Router();

// GET /api/categories  (with the number of visible products in each)
router.get("/", async (req, res) => {
  const { rows } = await pool.query(
    `SELECT c.id, c.name, c.slug,
            COUNT(p.id) FILTER (WHERE p.status = 'ACTIVE' AND p.is_flagged = FALSE)::int AS product_count
       FROM categories c LEFT JOIN products p ON p.category_id = c.id
      GROUP BY c.id ORDER BY c.name`
  );
  res.json({ success: true, categories: rows });
});

module.exports = router;
