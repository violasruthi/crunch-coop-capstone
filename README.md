# Crunch Coop — Online Food Ordering

**Capstone title:** Crunch Coop — Full-Stack Food Ordering Website  
**Project category:** Full Stack Web-Based Project  
**AI integration:** Not applicable; this project is not AI-based.

## Project description

Crunch Coop is a responsive food-ordering website for browsing vegetarian and non-vegetarian meals, customizing menu items, and placing delivery or pickup orders. The browser frontend communicates with a Node.js API. The backend validates orders, calculates prices, manages accounts and sessions, verifies online payments, and stores application data in Supabase PostgreSQL.

## Problem statement

Small food-ordering demonstrations often stop at static menus and browser-only carts. They do not reliably validate prices, preserve customer accounts and order history, or verify payment before confirming an order. Crunch Coop provides an end-to-end ordering flow with persistent server-side records and payment verification.

## Objectives

- Provide a responsive menu and checkout experience for desktop and mobile.
- Support registration, login, session management, and account-scoped order history.
- Validate menu selections and calculate totals on the server.
- Persist menu, account, session, order, and payment-attempt data in Supabase PostgreSQL.
- Offer cash on delivery and optional Razorpay and Stripe Checkout integrations.

## Features

- 35 vegetarian and non-vegetarian menu items, real food photos, and image fallbacks.
- Search, dietary and category filters, sorting, favorites, item options, and extras.
- Delivery and pickup checkout, promo codes, server-side prices, and validation.
- Account registration/login, HTTP-only rotated sessions, and saved order history.
- COD orders and optional Razorpay/Stripe checkout; paid orders are saved only after server-side verification.
- Responsive interface, accessible navigation, health endpoint, and production security headers.

## Technology stack

| Layer | Technologies |
|---|---|
| Frontend | HTML, CSS, vanilla JavaScript |
| Backend | Node.js, built-in HTTP/crypto, REST-style JSON API |
| Database | Supabase PostgreSQL, accessed server-side with `pg` |
| Payments | Razorpay Checkout API; Stripe Checkout and signed webhooks |
| Testing | Node.js built-in test runner |
| Hosting configuration | Render Blueprint (`render.yaml`) |

## Frontend architecture

The frontend is a static, responsive single-page interface served by the backend. `frontend/app.js` handles menu filters, cart state, account UI, checkout, API requests, and payment return flows. It loads the shared menu configuration and calls same-origin `/api/...` endpoints; it does not calculate authoritative order prices or store account credentials in browser storage.

## Backend architecture

`backend/server.js` serves the allowlisted frontend files and implements session/authentication, menu, order, payment, webhook, and health routes. It validates user input, derives prices from the server menu, and associates orders with the authenticated account or guest session. Payment-provider secrets and the Supabase connection string are read only from environment variables.

`database/database.js` initializes the PostgreSQL schema and seeds the menu. A small SQLite adapter is used only by automated tests with an explicit temporary `dbPath`; the application refuses to start without `SUPABASE_DB_URL` and never uses a local database as its runtime data store.

## Supabase PostgreSQL integration

Create a Supabase project, then click **Connect** in the project dashboard and choose **Session pooler**. Copy the PostgreSQL connection string and replace its database-password placeholder with the password you set when creating the project. Set it as `SUPABASE_DB_URL` in the local `.env` file or hosting-provider secret settings. The connection string contains a database password; never commit it or share it publicly.

At startup the backend connects to Supabase, creates the tables and indexes if needed, and upserts the shared menu data. User registration, sessions, checkout attempts, and orders are written to PostgreSQL and read back through the API. The connection is made only from the backend using the server-side `pg` driver. The frontend receives neither the database password nor a Supabase service-role key.

### Database tables

| Table | Purpose |
|---|---|
| `menu` | Server-authoritative menu JSON keyed by item ID |
| `users` | Unique email, display name, scrypt salt/hash, creation time |
| `sessions` | Hashed session token, user/guest association, expiry |
| `orders` | Customer association, order details, item snapshot, total, payment method |
| `payment_attempts` | Provider/reference, checkout payload/status, provider IDs, resulting order ID |

Indexes support session expiry cleanup, customer order history, and payment-session lookups. The schema is defined in `database/database.js`.

## Authentication and authorization

Registration and login use email/password with server-side scrypt password hashes. The API issues random session tokens in HTTP-only, SameSite cookies (Secure over HTTPS) and stores only their SHA-256 hashes in PostgreSQL. Login rotates the session. Order history is filtered by the current account/guest session; unauthenticated callers cannot access another customer's orders. There are no admin-only features or roles in the current scope.

## API endpoints

All API responses use JSON. Validation and operational errors return an appropriate HTTP status and an `{ "error": "..." }` response.

| Method and path | Purpose |
|---|---|
| `GET /healthz` | Database-backed health check |
| `GET /api/config` | Report enabled payment methods (never returns secrets) |
| `GET /api/session` | Create/refresh the guest session and return current user |
| `GET /api/menu` | Read the server menu |
| `POST /api/auth/register` | Register an account |
| `POST /api/auth/login` | Authenticate and rotate session |
| `POST /api/auth/logout` | Invalidate the current session |
| `GET /api/orders` | Read orders belonging to the current session |
| `POST /api/orders` | Create a validated cash-on-delivery order |
| `POST /api/payments/razorpay/create` | Create a server-priced Razorpay order |
| `POST /api/payments/razorpay/verify` | Verify signature and captured payment before saving the order |
| `POST /api/payments/stripe/create` | Create a hosted Stripe Checkout session |
| `POST /api/payments/stripe/verify` | Verify the completed Stripe session before saving the order |
| `POST /api/webhooks/stripe` | Verify signed `checkout.session.completed` webhook events |

Payment creation endpoints accept the same checkout details as an order (mode, customer/contact fields, payment method, promo, and item IDs/options/quantities). The backend recalculates totals and ignores client-supplied prices. Configure Stripe to send `checkout.session.completed` to `https://<your-domain>/api/webhooks/stripe`.

## AI integration

Not applicable. Crunch Coop is submitted as a **Full Stack Web-Based Project**, not an AI Integration-Based Project.

## Project folder structure

```text
crunch-coop/
├── backend/
│   └── server.js
├── database/
│   └── database.js
├── frontend/
│   ├── app.js
│   ├── index.html
│   └── styles.css
├── shared/
│   └── menu-data.js
├── presentations/
│   ├── Crunch-Coop-Capstone.pptx
│   └── Crunch-Coop-Cover.png
├── test/
│   └── server.test.js
├── .env.example
├── .gitignore
├── package.json
├── package-lock.json
├── README.md
└── render.yaml
```

## Installation and setup

Requirements: Node.js 22.5 or later, npm, and a Supabase project.

1. Clone the repository and enter the project directory.
2. Install dependencies: `npm ci`.
3. Copy `.env.example` to `.env`.
4. Put the Supabase Session Pooler URI in `SUPABASE_DB_URL` in `.env`.
5. Run `npm start` and open <http://localhost:3000>.
6. Run the tests with `npm test`.

The application intentionally refuses to start without a Supabase PostgreSQL connection. Tests use an isolated temporary database and do not replace the online runtime database.

## Environment variables

| Variable | Required | Description |
|---|---:|---|
| `SUPABASE_DB_URL` | Yes | Supabase PostgreSQL Session Pooler URI; secret |
| `NODE_ENV` | No | Set `production` on hosting |
| `PORT` | No | HTTP port; defaults to `3000` |
| `PUBLIC_URL` | For hosted payments | Public base URL for Stripe return links |
| `PAYMENT_MODE` | No | `test` (default) or `live`; provider keys must match |
| `RAZORPAY_KEY_ID` | Optional | Razorpay key ID for selected mode |
| `RAZORPAY_KEY_SECRET` | Optional | Razorpay secret; keep private |
| `STRIPE_SECRET_KEY` | Optional | Stripe secret key for selected mode |
| `STRIPE_WEBHOOK_SECRET` | Optional | Stripe endpoint signing secret |

The example file contains placeholders only. Configure production secrets in the hosting dashboard, never in GitHub.

## Application screenshots

Add current desktop and mobile screenshots to `docs/screenshots/` and link them here before submission. Capture them from the running app connected to Supabase; do not include test credentials or customer data.

## Capstone presentation

[Download the project presentation](./presentations/Crunch-Coop-Capstone.pptx). The image below is its first-slide preview for the presentation-cover upload field.

![Crunch Coop capstone presentation cover](./presentations/Crunch-Coop-Cover.png)

## Deployment

`render.yaml` configures the Node web service and health check. Before deploying, create the Supabase project and set `SUPABASE_DB_URL` as a Render secret. Also set `PUBLIC_URL`, provider secrets, and `PAYMENT_MODE=test`. Test the full registration/order/payment flows, then switch to live provider keys and `PAYMENT_MODE=live` only when ready. Render's configured web plan may incur charges; review current pricing before provisioning.

Payment provider accounts, the Supabase project, domain/DNS, deployment, and live payment credentials are not provisioned by this source repository.

## Future enhancements

- Admin-authorized menu and order management.
- Email verification, password recovery, and customer notifications.
- Fulfillment status updates and delivery tracking.
- Automated database migration/versioning and more end-to-end payment tests.
- Capture and publish application screenshots after Supabase deployment.

## References and documentation

- [Supabase PostgreSQL connection strings](https://supabase.com/docs/guides/database/connecting-to-postgres)
- [node-postgres (`pg`)](https://node-postgres.com/)
- [Razorpay Standard Checkout](https://razorpay.com/docs/payments/payment-gateway/web-integration/standard/)
- [Stripe Checkout](https://docs.stripe.com/checkout/quickstart)
- [Render Blueprint specification](https://render.com/docs/blueprint-spec)
- [Node.js documentation](https://nodejs.org/docs/latest/api/)
