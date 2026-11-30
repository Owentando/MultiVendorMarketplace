-- Mandi marketplace schema. Safe to run repeatedly (IF NOT EXISTS everywhere).
-- All money is stored as INTEGER minor units (cents), never floats.

CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('buyer', 'vendor', 'admin')),
  avatar_url TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  reset_token_hash TEXT,
  reset_token_expires TIMESTAMPTZ,
  privacy_notice_acknowledged_at TIMESTAMPTZ,
  privacy_notice_version TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE users ADD COLUMN IF NOT EXISTS privacy_notice_acknowledged_at TIMESTAMPTZ;
ALTER TABLE users ADD COLUMN IF NOT EXISTS privacy_notice_version TEXT;

-- KYC-style vendor onboarding data
CREATE TABLE IF NOT EXISTS vendor_profiles (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  business_name TEXT NOT NULL,
  tax_id TEXT NOT NULL,
  bank_account TEXT NOT NULL,            -- placeholder only, never a real account number
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED')),
  reject_reason TEXT,
  stripe_account_id TEXT,                -- optional connected account (acct_...) for real transfers
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS categories (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  slug TEXT NOT NULL UNIQUE
);

CREATE TABLE IF NOT EXISTS products (
  id SERIAL PRIMARY KEY,
  vendor_id INTEGER NOT NULL REFERENCES users(id),
  category_id INTEGER REFERENCES categories(id),
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  price_cents INTEGER NOT NULL CHECK (price_cents >= 0),
  images TEXT[] NOT NULL DEFAULT '{}',
  colors TEXT[] NOT NULL DEFAULT '{}',
  stock INTEGER NOT NULL DEFAULT 0 CHECK (stock >= 0),
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'ARCHIVED', 'REMOVED')),
  is_flagged BOOLEAN NOT NULL DEFAULT FALSE,
  flag_reason TEXT,
  sold_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  -- Full-text search column: PostgreSQL keeps it in sync automatically on every write.
  search_vector TSVECTOR GENERATED ALWAYS AS (
    setweight(to_tsvector('english', coalesce(name, '')), 'A') ||
    setweight(to_tsvector('english', coalesce(description, '')), 'B')
  ) STORED
);
ALTER TABLE products ADD COLUMN IF NOT EXISTS colors TEXT[] NOT NULL DEFAULT '{}';
CREATE INDEX IF NOT EXISTS idx_products_search ON products USING GIN (search_vector);
CREATE INDEX IF NOT EXISTS idx_products_vendor ON products (vendor_id);
CREATE INDEX IF NOT EXISTS idx_products_category ON products (category_id);

CREATE TABLE IF NOT EXISTS reviews (
  id SERIAL PRIMARY KEY,
  product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  buyer_id INTEGER NOT NULL REFERENCES users(id),
  rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (product_id, buyer_id)
);

-- One order per vendor. Orders created by the same checkout share checkout_ref and one PaymentIntent.
CREATE TABLE IF NOT EXISTS orders (
  id SERIAL PRIMARY KEY,
  checkout_ref UUID NOT NULL,
  buyer_id INTEGER NOT NULL REFERENCES users(id),
  vendor_id INTEGER NOT NULL REFERENCES users(id),
  status TEXT NOT NULL DEFAULT 'PENDING'
    CHECK (status IN ('PENDING', 'PAID', 'SHIPPED', 'DELIVERED', 'REFUNDED', 'DISPUTED', 'CANCELLED')),
  subtotal_cents INTEGER NOT NULL CHECK (subtotal_cents >= 0),  -- goes to the vendor
  fee_cents INTEGER NOT NULL CHECK (fee_cents >= 0),            -- platform fee, paid by the buyer
  total_cents INTEGER NOT NULL CHECK (total_cents >= 0),        -- subtotal + fee
  currency TEXT NOT NULL DEFAULT 'usd',
  exchange_rate NUMERIC(18, 8) NOT NULL DEFAULT 1,
  payment_intent_id TEXT,
  tracking_number TEXT,
  shipping_address TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE orders ADD COLUMN IF NOT EXISTS exchange_rate NUMERIC(18, 8) NOT NULL DEFAULT 1;
CREATE INDEX IF NOT EXISTS idx_orders_checkout_ref ON orders (checkout_ref);
CREATE INDEX IF NOT EXISTS idx_orders_payment_intent ON orders (payment_intent_id);
CREATE INDEX IF NOT EXISTS idx_orders_buyer ON orders (buyer_id);
CREATE INDEX IF NOT EXISTS idx_orders_vendor ON orders (vendor_id);

CREATE TABLE IF NOT EXISTS order_items (
  id SERIAL PRIMARY KEY,
  order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id INTEGER NOT NULL REFERENCES products(id),
  name TEXT NOT NULL,                     -- snapshot, in case the product is renamed later
  unit_price_cents INTEGER NOT NULL CHECK (unit_price_cents >= 0),
  variant_color TEXT,
  quantity INTEGER NOT NULL CHECK (quantity > 0)
);
ALTER TABLE order_items ADD COLUMN IF NOT EXISTS variant_color TEXT;
CREATE INDEX IF NOT EXISTS idx_order_items_order ON order_items (order_id);

-- Audit log: every status change with actor and timestamp.
CREATE TABLE IF NOT EXISTS order_events (
  id SERIAL PRIMARY KEY,
  order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  from_status TEXT,
  to_status TEXT NOT NULL,
  actor_role TEXT NOT NULL,
  actor_id INTEGER,
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_order_events_order ON order_events (order_id);

-- Stripe webhook inbox. The primary key on the Stripe event id is the idempotency guard.
CREATE TABLE IF NOT EXISTS webhook_events (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL,
  payload JSONB NOT NULL,
  status TEXT NOT NULL DEFAULT 'RECEIVED' CHECK (status IN ('RECEIVED', 'PROCESSED', 'FAILED')),
  attempts INTEGER NOT NULL DEFAULT 0,
  error TEXT,
  received_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  processed_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS disputes (
  id SERIAL PRIMARY KEY,
  order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  buyer_id INTEGER NOT NULL REFERENCES users(id),
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'APPROVED', 'REJECTED')),
  previous_status TEXT NOT NULL,          -- where the order returns to if the request is rejected
  admin_note TEXT,
  resolved_by INTEGER REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  resolved_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_disputes_order ON disputes (order_id);

CREATE TABLE IF NOT EXISTS payouts (
  id SERIAL PRIMARY KEY,
  order_id INTEGER NOT NULL UNIQUE REFERENCES orders(id),
  vendor_id INTEGER NOT NULL REFERENCES users(id),
  amount_cents INTEGER NOT NULL CHECK (amount_cents >= 0),
  status TEXT NOT NULL DEFAULT 'PENDING'
    CHECK (status IN ('PENDING', 'APPROVED', 'HELD', 'PAID', 'REJECTED', 'CANCELLED')),
  stripe_transfer_id TEXT,
  note TEXT,
  release_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_payouts_vendor ON payouts (vendor_id);

-- Money ledger. Amounts are signed. The unique key stops any entry being posted twice.
--   ESCROW_IN   +total    buyer payment received and held
--   PAYOUT_OUT  -subtotal released to the vendor
--   FEE_REVENUE +fee      platform revenue, recognised at payout
--   REFUND_OUT  -total    returned to the buyer
CREATE TABLE IF NOT EXISTS ledger_entries (
  id SERIAL PRIMARY KEY,
  order_id INTEGER NOT NULL REFERENCES orders(id),
  entry_type TEXT NOT NULL CHECK (entry_type IN ('ESCROW_IN', 'PAYOUT_OUT', 'FEE_REVENUE', 'REFUND_OUT')),
  amount_cents INTEGER NOT NULL,
  description TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (order_id, entry_type)
);
