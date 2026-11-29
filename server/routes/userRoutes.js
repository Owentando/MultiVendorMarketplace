const express = require("express");
const pool = require("../config/database");
const HttpError = require("../utils/httpError");
const { authenticate } = require("../middleware/auth");

const router = express.Router();

// PUT /api/users/profile  { name, avatarUrl }
router.put("/profile", authenticate, async (req, res) => {
  const { name, avatarUrl } = req.body;
  if (name !== undefined && !String(name).trim()) throw new HttpError(400, "Name cannot be empty.");
  const { rows } = await pool.query(
    `UPDATE users SET name = COALESCE($2, name), avatar_url = COALESCE($3, avatar_url)
      WHERE id = $1 RETURNING id, name, email, role, avatar_url`,
    [req.user.id, name ? String(name).trim() : null, avatarUrl === undefined ? null : String(avatarUrl).trim()]
  );
  const u = rows[0];
  res.json({ success: true, user: { id: u.id, name: u.name, email: u.email, role: u.role, avatarUrl: u.avatar_url } });
});

module.exports = router;
