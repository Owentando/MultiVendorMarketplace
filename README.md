# Mandi - multi-vendor marketplace with escrow payments

IT-Simplera Solutions Full Stack Internship, Batch 02, Project 02.

Buyers fill one cart with products from several sellers and pay once. The platform holds the money (escrow) and releases it to each seller only after the buyer confirms delivery. Refunds, disputes, an admin dashboard, background jobs and a transaction ledger are included.

For a feature walkthrough with screenshots, see the [Mandi System Guide](docs/system-guide.md).

| Part | Technology |
|---|---|
| Frontend | React + Vite, plain CSS |
| Backend | Node.js + Express 5 |
| Database | PostgreSQL |
| Auth | JWT + bcrypt, roles: buyer, vendor, admin |
| Payments | Stripe (test mode), PaymentIntents + webhooks |
| Background jobs | BullMQ + Redis |
| API testing | Postman collection in `docs/` |
| Deployment | Docker, Docker Compose, Render |

```
mandi/
├── client/                 React app (components, pages, context, services, utils)
├── server/
│   ├── config/             database, redis, stripe
│   ├── db/                 schema.sql, migrate.js, seed.js
│   ├── middleware/         auth (JWT + roles), error handler
│   ├── routes/             one file per API area
│   ├── services/           order state machine, payments, payouts, ledger, webhooks, money
│   ├── queues/ workers/    BullMQ queues and workers
│   ├── tests/              unit + webhook tests (node:test)
│   └── loadtest/k6.js      load test for search and checkout
├── docs/                   Postman collection, LinkedIn post template
├── docker-compose.yml      whole stack
├── docker-compose.dev.yml  only Postgres + Redis (for VS Code development)
└── render.yaml             Render blueprint
```

## 1. Run it in VS Code

You need Node.js 20 or newer and Docker Desktop (Docker is only used here for PostgreSQL and Redis).

> **Use a fresh database.** This project creates its own tables. If you point it at a database that already has `users` or `products` tables from your earlier work, the schema will not match. The steps below create a new database called `mandi`.

```bash
# 1. databases (PostgreSQL on port 5433, Redis on 6379)
docker compose -f docker-compose.dev.yml up -d

# 2. API
cd server
cp .env.example .env          # then edit .env (see "Stripe setup" below)
npm install
npm run seed                  # creates tables and demo data
npm run dev                   # http://localhost:5000

# 3. client (new terminal)
cd client
cp .env.example .env
npm install
npm run dev                   # http://localhost:5173
```

In `server/.env` set `DATABASE_URL=postgresql://postgres:postgres@localhost:5433/mandi` and a long random `JWT_SECRET`.

Check it works: open http://localhost:5000/api/health and http://localhost:5000/api/db-test.

### Demo accounts (created by the seed)

| Role | Email | Password |
|---|---|---|
| Admin | admin@mandi.test | Admin123! |
| Buyer | buyer@mandi.test | Buyer123! |
| Vendor | vendor1@mandi.test (also vendor2, vendor3) | Vendor123! |

## 2. Stripe setup (test mode)

1. Create a free Stripe account and stay in **Test mode**.
2. Developers > API keys: copy the **Publishable key** (`pk_test_...`) and **Secret key** (`sk_test_...`) into `server/.env`.
3. Webhooks, locally: install the [Stripe CLI](https://stripe.com/docs/stripe-cli), then run
   ```bash
   stripe login
   stripe listen --forward-to localhost:5000/api/payments/webhook
   ```
   It prints a signing secret (`whsec_...`). Put it in `STRIPE_WEBHOOK_SECRET` and restart the server.
4. Pay with the test card `4242 4242 4242 4242`, any future expiry, any CVC.

Even if the webhook is not running, checkout still completes: right after the card is confirmed the browser calls `POST /api/checkout/confirm`, which asks Stripe directly and runs the same idempotent handler. The webhook is the reliable backup.

### Real vendor transfers (optional)

By default payouts are recorded as **simulated** so the demo works end to end. To send real test transfers, create a test **connected account** in the Stripe dashboard (Connect > Accounts), paste its `acct_...` id into the vendor's Business tab, and pay with test card `4000 0000 0000 0077` (it adds funds straight to the available balance).

## 3. Try the whole escrow flow

1. Log in as **vendor1** (approved in the seed). Add or edit a product.
2. Log out. As **buyer**, add products from two different vendors to the cart. The cart shows one stall per seller.
3. Check out. The summary shows each seller's total and the platform fee. Pay with the test card. You get one order per vendor, all **PAID**.
4. As each vendor, open Orders and press **Mark as shipped**.
5. As the buyer, open My orders and press **Confirm delivery**. A payout is created.
6. As **admin**, open Payouts and press **Approve**. The worker releases it and the ledger records the payout and the platform fee.
7. Try a refund: as the buyer, request a refund on another order. As admin, open Disputes and approve it. Stripe refunds the card, stock returns to the shelf, and the order becomes **REFUNDED**.

Emails (order placed, shipped, delivered, refunded, payout released, password reset) are sent by the email worker. Without SMTP settings they are printed in the server console.

## 4. Run everything in Docker

```bash
cd server && cp .env.example .env   # add your Stripe test keys and a JWT_SECRET
cd ..
docker compose up --build
```

Client: http://localhost:8080 - API: http://localhost:5000/api/health. The database is created and seeded on first start. Stop with `docker compose down` (add `-v` to wipe the data).

## 5. Deploy on Render

1. Push the repo to GitHub.
2. In Render: **New > Blueprint**, select the repo. `render.yaml` creates PostgreSQL, Redis (Key Value), the API (Docker) and the static client.
3. Use Stripe **Test mode** for a demo. Set the API's `STRIPE_SECRET_KEY` (`sk_test_...`) and `STRIPE_PUBLISHABLE_KEY` (`pk_test_...`) from Stripe > Developers > API keys. Never put the secret key in a `VITE_` variable or commit it.
4. Set `CLIENT_URL` to the client's actual Render URL and the client's `VITE_API_URL` to the API URL plus `/api` (for example, `https://mandi-api.onrender.com/api`). The API URL and client URL must match the domains shown in your Render dashboard.
5. After the API is deployed, in Stripe > Developers > Webhooks, add `https://<your-api>.onrender.com/api/payments/webhook` and select `payment_intent.succeeded`, `payment_intent.payment_failed` and `payment_intent.canceled`. Copy the endpoint's `whsec_...` signing secret into the API's `STRIPE_WEBHOOK_SECRET` environment variable, then redeploy the API.
6. Render generates private seed passwords for the demo admin, buyer and vendors. Find `SEED_ADMIN_PASSWORD`, `SEED_BUYER_PASSWORD` and `SEED_VENDOR_PASSWORD` in the API service's environment settings and save them securely; do not use the documented local demo passwords on a public deployment. The seed data is created only when the database is empty.
7. `DATABASE_URL`, `REDIS_URL` and `JWT_SECRET` are supplied or generated by the Blueprint. The background workers run inside the API service (`RUN_WORKERS=true`), so no separate worker service is needed. Free instances may sleep when idle, so open the site once before a demo.

## 6. Tests

```bash
cd server
npm test
```

17 tests, no database or Redis needed:

- **Order state machine**: every allowed transition, role rules, invalid jumps, terminal states, audit event, row locking and double-transition (race) rejection.
- **Money**: decimal to cents without float errors, fee rounding, grouping by vendor, totals that add up exactly.
- **Webhook handling**: duplicate event stored once, handler runs exactly once, a failure marks the event FAILED and a retry succeeds (the "webhook arrives before the order exists" case).

Save the output as your unit test report: `npm test > test-report.txt`.

**Load test** (install [k6](https://k6.io/docs/get-started/installation/)):

```bash
k6 run -e BASE_URL=http://localhost:5000/api server/loadtest/k6.js
```

It ramps to 50 virtual users against search and checkout pricing and checks the 95th percentile response times. Put the k6 summary in your report.

**Postman**: import `docs/Mandi.postman_collection.json`, run the three Login requests first (they store the tokens), then try any request. Regenerate the file with `node docs/generate-postman.js`.

## 7. How the hard parts work

- **Money**: integer cents everywhere. The buyer pays *subtotal + platform fee*. The vendor is paid the subtotal; the platform keeps the fee. Prices are always recalculated on the server.
- **Escrow**: payment goes to the platform's Stripe balance (one PaymentIntent for the whole basket, grouped with a `transfer_group`). On delivery a payout is created; once approved, a Stripe Transfer moves the vendor's share to their connected account.
- **Order creation race**: orders are committed *before* the PaymentIntent is created, and the PaymentIntent carries a `checkout_ref`. If a webhook still arrives early, the handler fails and BullMQ retries with exponential backoff.
- **Idempotency**: `webhook_events.id` is the Stripe event id (primary key), so duplicates insert nothing; the queue job id is the event id; handlers only change orders that are still PENDING; ledger rows are unique per (order, type); Stripe calls use idempotency keys.
- **Overselling**: stock is reserved with `UPDATE ... WHERE stock >= qty` inside the checkout transaction. Unpaid orders expire after 30 minutes and return their stock.
- **State machine**: `services/orderStateMachine.js` holds the only list of legal transitions and who may make them. Every change locks the order row (`FOR UPDATE`) and writes an `order_events` row with actor and time.
- **Search**: a generated `tsvector` column with a GIN index is kept in sync by PostgreSQL itself. A scheduled worker job rebuilds the index, and admins can trigger it.
- **Authorisation**: JWT identifies the user, the user is re-loaded from the database on every request, and vendor routes always filter by the logged-in vendor's id.

Background jobs: `email`, `webhooks`, `payouts` and `maintenance` queues (expire unpaid orders every 15 minutes, reindex search every 6 hours, reconcile inventory every hour).

## 8. API reference

Base URL `http://localhost:5000/api`. Auth = `Authorization: Bearer <token>`.

| Method | Path | Access | Purpose |
|---|---|---|---|
| POST | /auth/register | public | Register buyer or vendor (vendor adds businessName, taxId, bankAccount) |
| POST | /auth/login | public | Log in, returns JWT |
| GET | /auth/me | any user | Current user |
| POST | /auth/forgot-password | public | Email a reset link |
| POST | /auth/reset-password | public | Set a new password with the emailed token |
| PUT | /users/profile | any user | Update name and avatar |
| GET | /categories | public | Categories with counts |
| GET | /products | public | Search, filters, sort, pagination, facets |
| GET | /products/:id | public | Product details and reviews |
| POST | /products/:id/reviews | buyer | Review a delivered product |
| GET/PUT | /vendors/me | vendor | Onboarding details |
| GET/POST | /vendors/products | vendor | List own products / create |
| PUT/DELETE | /vendors/products/:id | vendor | Edit / delete own product |
| PATCH | /vendors/products/:id/archive | vendor | Archive or restore |
| GET | /vendors/orders | vendor | Own orders |
| PATCH | /vendors/orders/:id/ship | vendor | PAID to SHIPPED |
| GET | /vendors/payouts, /vendors/stats | vendor | Own payouts and totals |
| POST | /checkout/preview | buyer | Server-side pricing, per-vendor totals and fee |
| POST | /checkout | buyer | Create orders and the PaymentIntent |
| POST | /checkout/confirm | buyer | Sync payment status after the card is confirmed |
| GET | /payments/config | public | Stripe publishable key |
| POST | /payments/webhook | Stripe | Signed webhook receiver (idempotent) |
| GET | /orders, /orders/:id | buyer (and vendor/admin for :id) | Orders and audit trail |
| POST | /orders/:id/confirm-delivery | buyer | SHIPPED to DELIVERED, creates the payout |
| POST | /orders/:id/cancel | buyer | Cancel an unpaid checkout |
| POST | /orders/:id/refund-request | buyer | Open a refund request (order becomes DISPUTED) |
| GET | /admin/stats | admin | Revenue, escrow, orders per day, revenue per vendor |
| GET | /admin/users, PATCH /admin/users/:id/active | admin | Users |
| GET | /admin/vendors, PATCH /admin/vendors/:id | admin | Review vendors |
| GET | /admin/products, PATCH .../:id/flag, DELETE .../:id | admin | Moderate products |
| GET | /admin/orders | admin | All orders |
| GET | /admin/disputes, POST /admin/disputes/:id/resolve | admin | Approve or reject refunds |
| GET | /admin/payouts, POST .../:id/approve, .../:id/reject | admin | Payouts |
| GET | /admin/ledger | admin | Transaction ledger |
| POST | /admin/reindex | admin | Queue a search reindex |

Order statuses and who may move them: PENDING to PAID (system) or CANCELLED (buyer, admin, system); PAID to SHIPPED (vendor), DISPUTED (buyer), REFUNDED (admin); SHIPPED to DELIVERED (buyer, system) or DISPUTED (buyer); DELIVERED to DISPUTED (buyer); DISPUTED to REFUNDED, PAID, SHIPPED or DELIVERED (admin).

## 9. Submission checklist

- [ ] PDF report: screenshots of every page and flow, API table (section 8), unit test output, k6 summary, short explanation of the escrow flow
- [ ] GitHub repo with README and Docker setup (`.env` files are git-ignored: never commit your Stripe keys)
- [ ] Live URL working
- [ ] LinkedIn post using `docs/LINKEDIN_POST.md`, with the live URL; submit the post link in the Google Form
- [ ] Be ready to explain in the interview: the state machine, webhook idempotency, why money is in cents, and how a refund works
