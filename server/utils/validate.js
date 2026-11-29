const HttpError = require("./httpError");

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const isEmail = (v) => typeof v === "string" && EMAIL_RE.test(v.trim());

// Throws a 400 if any listed field is missing or blank.
function requireFields(body, fields) {
  const missing = fields.filter((f) => body?.[f] === undefined || body[f] === null || String(body[f]).trim() === "");
  if (missing.length) throw new HttpError(400, `Missing required field(s): ${missing.join(", ")}`);
}

function toInt(value, fallback, { min = -Infinity, max = Infinity } = {}) {
  const n = Number.parseInt(value, 10);
  if (Number.isNaN(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

module.exports = { isEmail, requireFields, toInt };
