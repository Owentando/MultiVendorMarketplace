const HttpError = require("../utils/httpError");

function parseColors(value) {
  const entries = Array.isArray(value) ? value : String(value || "").split(/[\n,]/);
  const colors = [];
  const seen = new Set();
  for (const entry of entries) {
    const color = String(entry).trim();
    if (!color) continue;
    if (color.length > 30 || /[\u0000-\u001f\u007f]/.test(color)) {
      throw new HttpError(400, "Each color must be 30 characters or fewer.");
    }
    const key = color.toLocaleLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      colors.push(color);
    }
    if (colors.length > 12) throw new HttpError(400, "A product can have up to 12 color options.");
  }
  return colors;
}

function validateColor(value, availableColors) {
  const selectedColor = String(value || "").trim();
  if (!availableColors.length && !selectedColor) return null;
  const match = availableColors.find((color) => color.toLocaleLowerCase() === selectedColor.toLocaleLowerCase());
  if (!match) {
    throw new HttpError(400, availableColors.length
      ? "Choose an available color for this product."
      : "This product does not have color options.");
  }
  return match;
}

module.exports = { parseColors, validateColor };
