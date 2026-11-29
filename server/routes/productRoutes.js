const express = require("express");
const pool = require("../config/database");
const HttpError = require("../utils/httpError");
const { authenticate, authorize } = require("../middleware/auth");
const { toInt } = require("../utils/validate");
const { toCents } = require("../services/money");
const { normalizeCurrency, getExchangeRate } = require("../services/currencyService");

const router = express.Router();

const SORTS = {
  newest: "p.created_at DESC",
  price_asc: "p.price_cents ASC, p.id",
  price_desc: "p.price_cents DESC, p.id",
  popular: "p.sold_count DESC, p.created_at DESC",
  rating: "COALESCE(r.avg_rating, 0) DESC, r.review_count DESC NULLS LAST",
};

const BASE_FROM = `
  FROM products p
  JOIN vendor_profiles vp ON vp.user_id = p.vendor_id
  LEFT JOIN categories c ON c.id = p.category_id
  LEFT JOIN (
    SELECT product_id, AVG(rating)::float AS avg_rating, COUNT(*)::int AS review_count FROM reviews GROUP BY product_id
  ) r ON r.product_id = p.id`;

// GET /api/products
//   ?q=mug  &category=electronics  &minPrice=10  &maxPrice=80  &minRating=4  &inStock=true
//   &sort=newest|price_asc|price_desc|popular|rating|relevance  &page=1  &limit=12
// Full-text search runs in PostgreSQL (tsvector + GIN index) and is ranked by relevance.
router.get("/", async (req, res) => {
  const page = toInt(req.query.page, 1, { min: 1 });
  const limit = toInt(req.query.limit, 12, { min: 1, max: 48 });
  const params = [];
  const add = (value) => {
    params.push(value);
    return `$${params.length}`;
  };

  const where = ["p.status = 'ACTIVE'", "p.is_flagged = FALSE", "vp.status = 'APPROVED'"];
  let rankExpr = null;
  const q = (req.query.q || "").trim();
  if (q) {
    const tsParam = add(q);
    const likeParam = add(`%${q}%`);
    where.push(`(p.search_vector @@ websearch_to_tsquery('english', ${tsParam}) OR p.name ILIKE ${likeParam})`);
    rankExpr = `ts_rank(p.search_vector, websearch_to_tsquery('english', ${tsParam}))`;
  }
  const currency = normalizeCurrency(req.query.currency);
  const exchangeRate = await getExchangeRate(currency);
  const minPriceInput = toCents(req.query.minPrice);
  const maxPriceInput = toCents(req.query.maxPrice);
  const minPrice = minPriceInput === null ? null : Math.round(minPriceInput / exchangeRate);
  const maxPrice = maxPriceInput === null ? null : Math.round(maxPriceInput / exchangeRate);
  if (minPrice !== null) where.push(`p.price_cents >= ${add(minPrice)}`);
  if (maxPrice !== null) where.push(`p.price_cents <= ${add(maxPrice)}`);
  if (req.query.minRating) where.push(`COALESCE(r.avg_rating, 0) >= ${add(Number(req.query.minRating) || 0)}`);
  if (req.query.inStock === "true") where.push("p.stock > 0");

  // Facets are counted with every filter EXCEPT category, so the sidebar shows what each category would add.
  const facetWhere = where.join(" AND ");
  const facetParams = [...params];
  if (req.query.category) where.push(`c.slug = ${add(String(req.query.category))}`);

  let sort = SORTS[req.query.sort];
  if (!sort) sort = rankExpr ? `${rankExpr} DESC, p.created_at DESC` : SORTS.newest;
  if (req.query.sort === "relevance" && rankExpr) sort = `${rankExpr} DESC, p.created_at DESC`;

  const listSql = `
    SELECT p.id, p.name, p.description, p.price_cents, p.images, p.colors, p.stock, p.sold_count, p.created_at,
           c.name AS category, c.slug AS category_slug, vp.business_name AS vendor_name, p.vendor_id,
           COALESCE(r.avg_rating, 0) AS rating, COALESCE(r.review_count, 0) AS review_count,
           (COUNT(*) OVER())::int AS total
    ${BASE_FROM}
    WHERE ${where.join(" AND ")}
    ORDER BY ${sort}
    LIMIT ${add(limit)} OFFSET ${add((page - 1) * limit)}`;

  const facetSql = `
    SELECT c.name, c.slug, COUNT(*)::int AS count, MIN(p.price_cents)::int AS min_price, MAX(p.price_cents)::int AS max_price
    ${BASE_FROM}
    WHERE ${facetWhere} AND c.id IS NOT NULL
    GROUP BY c.id ORDER BY c.name`;

  const [list, facets] = await Promise.all([pool.query(listSql, params), pool.query(facetSql, facetParams)]);
  const total = list.rows[0] ? list.rows[0].total : 0;

  res.json({
    success: true,
    products: list.rows.map(({ total: _t, ...p }) => p),
    pagination: { page, limit, total, pages: Math.ceil(total / limit) },
    facets: { categories: facets.rows },
  });
});

// GET /api/products/:id
router.get("/:id", async (req, res) => {
  const { rows } = await pool.query(
    `SELECT p.id, p.name, p.description, p.price_cents, p.images, p.colors, p.stock, p.sold_count, p.created_at,
            c.name AS category, c.slug AS category_slug, p.vendor_id, vp.business_name AS vendor_name,
            COALESCE(r.avg_rating, 0) AS rating, COALESCE(r.review_count, 0) AS review_count
     ${BASE_FROM}
     WHERE p.id = $1 AND p.status = 'ACTIVE' AND p.is_flagged = FALSE AND vp.status = 'APPROVED'`,
    [req.params.id]
  );
  if (!rows[0]) throw new HttpError(404, "This product is not available.");

  const reviews = await pool.query(
    `SELECT rv.id, rv.rating, rv.comment, rv.created_at, u.name AS buyer_name
       FROM reviews rv JOIN users u ON u.id = rv.buyer_id
      WHERE rv.product_id = $1 ORDER BY rv.created_at DESC LIMIT 20`,
    [req.params.id]
  );
  res.json({ success: true, product: rows[0], reviews: reviews.rows });
});

// POST /api/products/:id/reviews  (only buyers whose order containing this product was delivered)
router.post("/:id/reviews", authenticate, authorize("buyer"), async (req, res) => {
  const rating = toInt(req.body.rating, 0);
  if (rating < 1 || rating > 5) throw new HttpError(400, "Rating must be between 1 and 5.");
  const bought = await pool.query(
    `SELECT 1 FROM orders o JOIN order_items oi ON oi.order_id = o.id
      WHERE o.buyer_id = $1 AND oi.product_id = $2 AND o.status = 'DELIVERED' LIMIT 1`,
    [req.user.id, req.params.id]
  );
  if (!bought.rowCount) throw new HttpError(403, "You can review a product after your order is delivered.");
  await pool.query(
    `INSERT INTO reviews (product_id, buyer_id, rating, comment) VALUES ($1, $2, $3, $4)
     ON CONFLICT (product_id, buyer_id) DO UPDATE SET rating = EXCLUDED.rating, comment = EXCLUDED.comment`,
    [req.params.id, req.user.id, rating, (req.body.comment || "").trim() || null]
  );
  res.status(201).json({ success: true });
});

module.exports = router;
