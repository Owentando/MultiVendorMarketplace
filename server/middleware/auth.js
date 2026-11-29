const jwt = require("jsonwebtoken");
const pool = require("../config/database");
const HttpError = require("../utils/httpError");

// Verifies the Bearer token and loads the current user from the database,
// so deactivated accounts and role changes take effect immediately.
async function authenticate(req, res, next) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : null;
  if (!token) throw new HttpError(401, "Please log in to continue.");

  let payload;
  try {
    payload = jwt.verify(token, process.env.JWT_SECRET);
  } catch {
    throw new HttpError(401, "Your session has expired. Please log in again.");
  }

  const { rows } = await pool.query(
    "SELECT id, name, email, role, avatar_url, is_active FROM users WHERE id = $1",
    [payload.sub]
  );
  if (!rows.length || !rows[0].is_active) throw new HttpError(401, "This account is not available.");

  req.user = rows[0];
  next();
}

// Role-based access: authorize("vendor", "admin")
const authorize = (...roles) => (req, res, next) => {
  if (!roles.includes(req.user.role)) throw new HttpError(403, "You do not have access to this resource.");
  next();
};

module.exports = { authenticate, authorize };
