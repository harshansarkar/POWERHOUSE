# Tournament Server (Express + SQLite)

Quick-start:

1. cd server
2. npm install
3. npm start

API:
- POST /api/auth/login {username,password} -> {token}
- GET /api/me (auth required) -> {id,username,plan,plan_expires}
- POST /api/billing/create-checkout-session (auth required) -> {url}
- POST /api/billing/upgrade (auth required) -> mock upgrade (keeps for dev)
- GET /api/tournaments (auth required)
- GET /api/tournaments/:id (auth required)
- POST /api/tournaments (auth required) -> create or replace tournament record (enforces free plan limits)
- POST /api/tournaments/:id/result (auth required) -> submit result for a fixture
- POST /api/tournaments/:id/regenerate (auth required) -> regenerate fixtures server-side

Notes:
- A default admin user is seeded (username: admin, password: admin) — change in production.
- Use `JWT_SECRET` env var to set a secret.
- For Stripe integration:
  - Set `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET` in your environment.
  - Set `DOMAIN` to your frontend base URL (defaults to http://localhost:5174).
  - Configure your Stripe webhook to POST events to `/webhook` and set the webhook secret in `STRIPE_WEBHOOK_SECRET`.

Running with Docker Compose (recommended for local testing with Stripe CLI/ngrok):

1) Build and start services:
   docker-compose up --build
   - server will be available at http://localhost:3000
   - frontend (static site) will be available at http://localhost:5174

2) Use Stripe CLI to forward webhooks to the server locally (recommended):
   - Install Stripe CLI: https://stripe.com/docs/stripe-cli
   - Run: stripe listen --forward-to localhost:3000/webhook
   - Trigger test events: stripe trigger checkout.session.completed

Test helpers (E2E):
- For automated tests we added test-only endpoints. Protect them with a TEST_KEY in your environment.
  - POST /test/create-user {username,password,plan} with header X-TEST-KEY: <TEST_KEY>
  - POST /test/force-upgrade {username} with header X-TEST-KEY: <TEST_KEY>

3) Recommended way to test upgrade locally with Stripe CLI:
   - Start Stripe listen as above and trigger a checkout: stripe trigger checkout.session.completed
   - Or for test automation, call /test/force-upgrade with X-TEST-KEY header to mark a user as pro.

Alternative: use ngrok to expose your server and register the webhook URL in your Stripe dashboard.

Notes:
- You can set environment vars in a .env file or export them before running docker-compose. Set TEST_KEY for test endpoints.
