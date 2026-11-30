const crypto = require("crypto");
const express = require("express");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const pool = require("../config/database");
const HttpError = require("../utils/httpError");
const { isEmail, requireFields } = require("../utils/validate");
const { authenticate } = require("../middleware/auth");
const { queueMail } = require("../services/notifications");
const { PRIVACY_NOTICE_VERSION, assertPrivacyNoticeAcknowledged } = require("../services/privacyNotice");

const router = express.Router();

const signToken = (user) =>
  jwt.sign({ sub: user.id, role: user.role }, process.env.JWT_SECRET, { expiresIn: process.env.JWT_EXPIRES_IN || "7d" });

const publicUser = (u) => ({ id: u.id, name: u.name, email: u.email, role: u.role, avatarUrl: u.avatar_url });

// POST /api/auth/register  (buyers and vendors; admins are created by seeding only)
router.post("/register", async (req, res) => {
  const { name, email, password, role = "buyer" } = req.body;
  requireFields(req.body, ["name", "email", "password"]);
  if (!isEmail(email)) throw new HttpError(400, "Enter a valid email address.");
  if (String(password).length < 8) throw new HttpError(400, "Password must be at least 8 characters.");
  if (!["buyer", "vendor"].includes(role)) throw new HttpError(400, "Role must be buyer or vendor.");
  if (role === "vendor") requireFields(req.body, ["businessName", "taxId", "bankAccount"]);
  assertPrivacyNoticeAcknowledged(req.body.privacyNoticeAcknowledged);

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    // Passwords are hashed with bcrypt before they ever reach the database.
    const passwordHash = await bcrypt.hash(password, 10);
    const { rows } = await client.query(
      `INSERT INTO users (name, email, password_hash, role, privacy_notice_acknowledged_at, privacy_notice_version)
       VALUES ($1, LOWER($2), $3, $4, NOW(), $5) RETURNING *`,
      [name.trim(), email.trim(), passwordHash, role, PRIVACY_NOTICE_VERSION]
    );
    const user = rows[0];
    if (role === "vendor") {
      await client.query(
        "INSERT INTO vendor_profiles (user_id, business_name, tax_id, bank_account) VALUES ($1, $2, $3, $4)",
        [user.id, req.body.businessName.trim(), req.body.taxId.trim(), req.body.bankAccount.trim()]
      );
    }
    await client.query("COMMIT");
    res.status(201).json({ success: true, token: signToken(user), user: publicUser(user) });
  } catch (err) {
    await client.query("ROLLBACK");
    if (err.code === "23505") throw new HttpError(409, "An account with this email already exists.");
    throw err;
  } finally {
    client.release();
  }
});

// POST /api/auth/login
router.post("/login", async (req, res) => {
  requireFields(req.body, ["email", "password"]);
  const { rows } = await pool.query("SELECT * FROM users WHERE email = LOWER($1)", [req.body.email.trim()]);
  const user = rows[0];
  const ok = user && (await bcrypt.compare(req.body.password, user.password_hash));
  if (!ok || !user.is_active) throw new HttpError(401, "Email or password is incorrect.");
  res.json({ success: true, token: signToken(user), user: publicUser(user) });
});

// GET /api/auth/me
router.get("/me", authenticate, async (req, res) => {
  const out = { ...publicUser(req.user) };
  if (req.user.role === "vendor") {
    const { rows } = await pool.query("SELECT business_name, status FROM vendor_profiles WHERE user_id = $1", [req.user.id]);
    out.vendor = rows[0] ? { businessName: rows[0].business_name, status: rows[0].status } : null;
  }
  res.json({ success: true, user: out });
});

// POST /api/auth/forgot-password: always answers the same way so emails cannot be probed.
router.post("/forgot-password", async (req, res) => {
  requireFields(req.body, ["email"]);
  const { rows } = await pool.query("SELECT id, email FROM users WHERE email = LOWER($1) AND is_active", [req.body.email.trim()]);
  if (rows[0]) {
    const token = crypto.randomBytes(32).toString("hex");
    const hash = crypto.createHash("sha256").update(token).digest("hex");
    await pool.query("UPDATE users SET reset_token_hash = $2, reset_token_expires = NOW() + INTERVAL '1 hour' WHERE id = $1", [rows[0].id, hash]);
    const link = `${process.env.CLIENT_URL || "http://localhost:5173"}/reset-password?token=${token}&email=${encodeURIComponent(rows[0].email)}`;
    await queueMail(rows[0].email, "Reset your Mandi password", `Use this link within one hour to choose a new password:\n${link}\n\nIf you did not ask for this, you can ignore this email.`);
  }
  res.json({ success: true, message: "If that email has an account, a reset link is on its way." });
});

// POST /api/auth/reset-password
router.post("/reset-password", async (req, res) => {
  requireFields(req.body, ["email", "token", "password"]);
  if (String(req.body.password).length < 8) throw new HttpError(400, "Password must be at least 8 characters.");
  const hash = crypto.createHash("sha256").update(String(req.body.token)).digest("hex");
  const passwordHash = await bcrypt.hash(req.body.password, 10);
  const { rowCount } = await pool.query(
    `UPDATE users SET password_hash = $3, reset_token_hash = NULL, reset_token_expires = NULL
      WHERE email = LOWER($1) AND reset_token_hash = $2 AND reset_token_expires > NOW()`,
    [req.body.email.trim(), hash, passwordHash]
  );
  if (!rowCount) throw new HttpError(400, "This reset link is invalid or has expired.");
  res.json({ success: true, message: "Password updated. You can log in now." });
});

module.exports = router;
