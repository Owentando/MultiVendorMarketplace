const bcrypt = require("bcrypt");
require("dotenv").config();
const pool = require("../config/database");

const seedImages = {
  "Hand-thrown ceramic mug": "https://images.unsplash.com/photo-1514228742587-6b1558fcca3d?auto=format&fit=crop&w=640&q=85",
  "Woven cotton throw": "https://images.unsplash.com/photo-1583845112203-29329902332e?auto=format&fit=crop&w=640&q=85",
  "Brass desk lamp": "https://images.unsplash.com/photo-1773916398209-84b1a5d95763?auto=format&fit=crop&w=640&q=85",
  "Walnut cutting board": "https://images.unsplash.com/photo-1666013942797-9daa4b8b3b4f?auto=format&fit=crop&w=640&q=85",
  "Soy candle trio": "https://images.unsplash.com/photo-1603006905003-be475563bc59?auto=format&fit=crop&w=640&q=85",
  "Wireless earbuds": "https://images.unsplash.com/photo-1572569511254-d8f925fe2cbb?auto=format&fit=crop&w=640&q=85",
  "20,000 mAh power bank": "https://images.unsplash.com/photo-1566554738544-d962991c3fee?auto=format&fit=crop&w=640&q=85",
  "Mechanical keyboard": "https://images.unsplash.com/photo-1587829741301-dc798b83add3?auto=format&fit=crop&w=640&q=85",
  "USB-C hub, 7 ports": "https://images.unsplash.com/photo-1625842268584-8f3296236761?auto=format&fit=crop&w=640&q=85",
  "1080p webcam": "https://images.unsplash.com/photo-1760348213920-d2a90ed705fd?auto=format&fit=crop&w=640&q=85",
  "Aluminium laptop stand": "https://images.unsplash.com/photo-1496181133206-80ce9b88a853?auto=format&fit=crop&w=640&q=85",
  "Snake plant in terracotta": "https://images.unsplash.com/photo-1593691509543-c55fb32d8de5?auto=format&fit=crop&w=640&q=85",
  "Glazed ceramic planter": "https://images.unsplash.com/photo-1485955900006-10f4d324d411?auto=format&fit=crop&w=640&q=85",
  "Kitchen herb starter kit": "https://images.unsplash.com/photo-1466692476868-aef1dfb1e735?auto=format&fit=crop&w=640&q=85",
  "Copper watering can": "https://images.unsplash.com/photo-1416879595882-3373a0480b5b?auto=format&fit=crop&w=640&q=85",
  "Desk succulent set": "https://images.unsplash.com/photo-1459411621453-7b03977f4bfc?auto=format&fit=crop&w=640&q=85",
  "Canvas daypack": "https://images.unsplash.com/photo-1553062407-98eeb64c6a62?auto=format&fit=crop&w=640&q=85",
  "Insulated stainless steel bottle": "https://images.unsplash.com/photo-1602143407151-7111542de6e8?auto=format&fit=crop&w=640&q=85",
};

const additionalProducts = [
  {
    name: "Canvas daypack",
    description: "A lightweight everyday canvas backpack with adjustable shoulder straps and a roomy main compartment.",
    priceCents: 4299,
    stock: 18,
  },
  {
    name: "Insulated stainless steel bottle",
    description: "A reusable double-wall insulated bottle that keeps drinks cold or hot while you are on the move.",
    priceCents: 2499,
    stock: 32,
  },
];

async function ensureAdditionalProducts() {
  const { rows } = await pool.query(
    `SELECT u.id AS vendor_id, c.id AS category_id
       FROM users u
       JOIN vendor_profiles vp ON vp.user_id = u.id
       JOIN categories c ON c.slug = 'home-kitchen'
      WHERE u.email = 'vendor1@mandi.test'`
  );
  if (!rows[0]) throw new Error("Cannot add demo products: vendor1 or Home & Kitchen category is missing.");

  for (const product of additionalProducts) {
    const existing = await pool.query(
      "SELECT id FROM products WHERE vendor_id = $1 AND name = $2",
      [rows[0].vendor_id, product.name]
    );
    if (existing.rowCount) {
      await pool.query(
        "UPDATE products SET images = ARRAY[$2]::text[] WHERE id = $1",
        [existing.rows[0].id, seedImages[product.name]]
      );
      continue;
    }

    await pool.query(
      `INSERT INTO products (vendor_id, category_id, name, description, price_cents, stock, images)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [rows[0].vendor_id, rows[0].category_id, product.name, product.description, product.priceCents, product.stock, [seedImages[product.name]]]
    );
  }
}

// Demo data so the storefront is not empty. Skips itself if the admin already exists.
async function seed() {
  const existing = await pool.query("SELECT 1 FROM users WHERE email = 'admin@mandi.test'");
  if (existing.rowCount) {
    for (const [name, image] of Object.entries(seedImages)) {
      await pool.query("UPDATE products SET images = ARRAY[$2]::text[] WHERE name = $1", [name, image]);
    }
    await ensureAdditionalProducts();
    console.log("Seed skipped: demo data already present.");
    return;
  }

  const hash = (pw) => bcrypt.hash(pw, 10);
  const addUser = async (name, email, password, role) => {
    const { rows } = await pool.query(
      "INSERT INTO users (name, email, password_hash, role) VALUES ($1, $2, $3, $4) RETURNING id",
      [name, email, await hash(password), role]
    );
    return rows[0].id;
  };

  const adminPassword = process.env.SEED_ADMIN_PASSWORD || "Admin123!";
  const buyerPassword = process.env.SEED_BUYER_PASSWORD || "Buyer123!";
  const vendorPassword = process.env.SEED_VENDOR_PASSWORD || "Vendor123!";

  await addUser("Platform Admin", "admin@mandi.test", adminPassword, "admin");
  const buyerId = await addUser("Sara Buyer", "buyer@mandi.test", buyerPassword, "buyer");

  const vendors = [
    ["Karigar Crafts", "vendor1@mandi.test", "Home & Kitchen"],
    ["Northgate Electronics", "vendor2@mandi.test", "Electronics"],
    ["Green Thumb Nursery", "vendor3@mandi.test", "Garden & Plants"],
  ];
  const vendorIds = [];
  for (const [business, email] of vendors) {
    const id = await addUser(business + " (owner)", email, vendorPassword, "vendor");
    await pool.query(
      `INSERT INTO vendor_profiles (user_id, business_name, tax_id, bank_account, status)
       VALUES ($1, $2, $3, $4, 'APPROVED')`,
      [id, business, "TAX-" + (1000 + id), "PLACEHOLDER-ACCOUNT"]
    );
    vendorIds.push(id);
  }

  const cats = {};
  for (const name of ["Home & Kitchen", "Electronics", "Garden & Plants", "Office"]) {
    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    const { rows } = await pool.query("INSERT INTO categories (name, slug) VALUES ($1, $2) RETURNING id", [name, slug]);
    cats[name] = rows[0].id;
  }

  // [vendor index, category, name, description, price in cents, stock]
  const products = [
    [0, "Home & Kitchen", "Hand-thrown ceramic mug", "Stoneware mug glazed in speckled blue. Holds 350 ml and is dishwasher safe.", 2400, 40],
    [0, "Home & Kitchen", "Woven cotton throw", "A heavy cotton throw blanket woven on a hand loom. Machine washable.", 5800, 15],
    [0, "Home & Kitchen", "Brass desk lamp", "Adjustable brass lamp with a warm fabric cord. Takes a standard E27 bulb.", 7900, 12],
    [0, "Home & Kitchen", "Walnut cutting board", "Solid walnut board with a juice groove. Finished with food-safe oil.", 4600, 25],
    [0, "Home & Kitchen", "Soy candle trio", "Three hand-poured soy candles: cedar, fig and sea salt. 40 hours each.", 3200, 60],
    [1, "Electronics", "Wireless earbuds", "Bluetooth 5.3 earbuds with 24 hour case battery and a splash-proof body.", 6900, 50],
    [1, "Electronics", "20,000 mAh power bank", "USB-C power bank with 30 W fast charging. Charges two devices at once.", 4500, 35],
    [1, "Electronics", "Mechanical keyboard", "Compact 75% keyboard with hot-swappable switches and a metal plate.", 11900, 18],
    [1, "Electronics", "USB-C hub, 7 ports", "HDMI 4K, two USB-A, SD card reader and 100 W power pass-through.", 3900, 45],
    [1, "Office", "1080p webcam", "Full HD webcam with autofocus, a privacy shutter and a dual microphone.", 4800, 30],
    [1, "Office", "Aluminium laptop stand", "Folding stand that lifts your screen to eye level. Fits 11 to 17 inch laptops.", 3500, 40],
    [2, "Garden & Plants", "Snake plant in terracotta", "Hardy, low-light houseplant in a 15 cm terracotta pot. Easy to look after.", 2800, 22],
    [2, "Garden & Plants", "Glazed ceramic planter", "Drainage-hole planter, 20 cm wide, with a matching saucer.", 2200, 30],
    [2, "Garden & Plants", "Kitchen herb starter kit", "Seeds, soil discs and pots for basil, mint and coriander.", 1800, 70],
    [2, "Garden & Plants", "Copper watering can", "1.5 litre copper-finish can with a long, thin spout for indoor plants.", 2900, 20],
    [2, "Office", "Desk succulent set", "Four small succulents in mini pots, ready for a desk or windowsill.", 2600, 28],
  ];

  const productIds = [];
  for (const [v, cat, name, desc, price, stock] of products) {
    const { rows } = await pool.query(
      `INSERT INTO products (vendor_id, category_id, name, description, price_cents, stock, images)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
      [vendorIds[v], cats[cat], name, desc, price, stock, [seedImages[name]]]
    );
    productIds.push(rows[0].id);
  }
  await ensureAdditionalProducts();

  // A few reviews and sales so rating filters and "popular" sorting have something to show.
  const ratings = [5, 4, 5, 4, 5, 4, 3, 5, 4, 4, 5, 5, 4, 3, 4, 5];
  for (let i = 0; i < productIds.length; i++) {
    await pool.query("INSERT INTO reviews (product_id, buyer_id, rating, comment) VALUES ($1, $2, $3, $4)", [
      productIds[i], buyerId, ratings[i], "Arrived well packed and as described.",
    ]);
    await pool.query("UPDATE products SET sold_count = $2 WHERE id = $1", [productIds[i], (i * 7) % 23 + 3]);
  }

  if (process.env.NODE_ENV === "production") {
    console.log("Seeded demo data. Seed account passwords are configured through the deployment environment.");
  } else {
    console.log("Seeded demo data.\n  admin@mandi.test / Admin123!\n  buyer@mandi.test / Buyer123!\n  vendor1@mandi.test / Vendor123! (also vendor2, vendor3)");
  }
}

module.exports = { seed };

if (require.main === module) {
  seed()
    .then(() => pool.end())
    .catch((err) => {
      console.error("Seed failed:", err.message);
      process.exit(1);
    });
}
