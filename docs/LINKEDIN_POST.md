# LinkedIn post template (50 marks - fill in the brackets, add 3 to 4 screenshots)

I just finished Project 02 of the IT-Simplera Solutions Full Stack Internship: **Mandi, a multi-vendor marketplace with escrow payments.**

Buyers can fill one cart with products from several sellers and pay once. The money is held by the platform and is only released to a seller after the buyer confirms delivery. Refunds and disputes are supported, and an admin approves payouts.

What I built:
- Order state machine (PENDING > PAID > SHIPPED > DELIVERED, plus REFUNDED / DISPUTED / CANCELLED) that rejects invalid transitions and uses row locks to stay safe under race conditions
- Stripe PaymentIntents with split orders per vendor, and a webhook inbox with idempotency so retries and duplicate events never double-charge
- All money stored as integer cents, with a ledger for every transaction
- BullMQ + Redis jobs for emails, webhooks, payouts, search maintenance and stock reconciliation
- PostgreSQL full-text search with faceted filters, sorting and pagination
- Role-based access for buyers, vendors and admins
- Docker Compose setup, deployed on Render

Stack: React, Node.js, Express, PostgreSQL, Redis, Stripe, Docker.

Live demo: [LIVE URL]
Code: [GITHUB URL]

Thank you to Nisar Ali and the IT-Simplera team for the project.

#FullStack #NodeJS #React #PostgreSQL #Stripe #Docker #Internship #ITSimplera
