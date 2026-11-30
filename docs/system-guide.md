# Mandi Marketplace System Guide

Mandi is a multi-vendor marketplace demo. Buyers can shop from multiple sellers in one basket; orders are separated by seller, and the platform tracks payment, delivery, refunds, and payouts.

> These screenshots were captured from the local development app using seeded demo data. Values and screens can differ from the deployed Render database.

## Main capabilities

- **Buyer:** browse and filter products, select a color where offered, choose USD or ZAR when exchange rates are available, manage a cart, check out, track orders, confirm delivery, and request a refund.
- **Vendor:** register a seller account, submit business details for review, manage product listings and stock, view orders, and mark orders as shipped.
- **Admin:** review vendors and products, monitor orders and platform activity, resolve disputes, and approve or reject payouts.
- **Privacy:** view the public Privacy Notice. Signup requires acknowledgment of the notice; the server stores its version and acknowledgment time.
- **Payments:** Stripe PaymentIntents and webhooks support test-mode checkout. The app includes a demo-payment path when Stripe is not configured.

## Typical order flow

1. A buyer creates an account and acknowledges the Privacy Notice.
2. The buyer adds products from one or more sellers to the cart and checks out.
3. Mandi creates a separate order for each seller and records the payment state.
4. Each seller marks their order as shipped.
5. The buyer confirms delivery; the platform creates the corresponding payout.
6. An admin reviews payouts and resolves any refund disputes.

## Application architecture

| Component | Implementation |
|---|---|
| Web client | React and Vite |
| API | Node.js and Express |
| Database | PostgreSQL |
| Authentication | JWT sessions and bcrypt password hashes |
| Payments | Stripe PaymentIntents and signed webhooks |
| Background work | BullMQ queues backed by Redis |
| Deployment | Docker / Docker Compose or the Render Blueprint |

The API is under `server/`; the single-page web client is under `client/`. The API recalculates checkout pricing and persists orders, payment state, and audit events in PostgreSQL.

## Screenshots

### Landing page

The homepage introduces the marketplace, payment protection, categories, and popular products.

![Mandi landing page](screenshots/home.png)

### Product browsing and detail

The catalog supports category, price, rating, stock, and sort filters. Product pages show product details, seller information, pricing, and available options.

![Product catalog](screenshots/catalog.png)

![Product detail](screenshots/product-detail.png)

### Account access

The registration form supports buyer and vendor accounts. A new account cannot be submitted until the user checks the Privacy Notice acknowledgment.

![Login page](screenshots/login.png)

![Signup form and privacy acknowledgment](screenshots/signup-consent.png)

### Cart and profile

The cart page has an empty state before products are added. Only buyer accounts can add products; signed-in users can update their profile name and avatar.

![Empty cart](screenshots/cart.png)

![User profile](screenshots/profile.png)

### Privacy Notice

The notice describes the personal information handled by the app and clearly marks operator, contact, retention, and provider details that still need to be completed before public production use.

![Privacy Notice](screenshots/privacy.png)

### Admin dashboard

The dashboard provides overview metrics and navigation to vendor, product, order, dispute, payout, ledger, and user administration.

![Admin dashboard](screenshots/admin-dashboard.png)

## Run and deploy

For prerequisites, local setup, Docker instructions, test commands, and Render deployment steps, see the project [README](../README.md). The Render Blueprint is `render.yaml`.

The deployment uses Stripe **test mode** unless configured otherwise. Never commit or share Stripe secret keys. Seeded Render accounts use generated password environment variables; local demo credentials are for local development only.

The Privacy Notice is a draft and is not a guarantee of POPIA compliance or legal advice. Complete its placeholders and obtain appropriate review before a public production launch.
