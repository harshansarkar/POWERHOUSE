# Tournament Manager — Local Dev & Tests

This project is a demo tournament manager (frontend + server). This README explains how to set up your environment for development, testing, and CI.

## Prerequisites
- Node.js 16+ (v18+ recommended)
- npm
- (Windows) Build Tools for Visual Studio (if you want to build native modules like `better-sqlite3`)
  - Install "Build Tools for Visual Studio" and select **Desktop development with C++**
- Docker Desktop (recommended for running the full stack in a container)

## Environment variables
Set these in your shell or via `.env` used by `docker-compose`:
- `TEST_KEY` — secret for test-only endpoints (default `dev_test_key`)
- `JWT_SECRET` — JWT secret for tokens (default `dev_secret_change_me`)
- `STRIPE_SECRET_KEY` — Stripe secret key for Checkout (optional)
- `STRIPE_WEBHOOK_SECRET` — Stripe webhook signing secret (optional)
- `DOMAIN` — frontend domain for Stripe success/cancel (default `http://localhost:5174`)

## Local dev (without Docker)
1. Install dependencies:
   cd server
   npm install

2. Run the server:
   npm run dev

3. Open `new.html` directly in the browser for the single-file SPA or run the frontend (if migrated to Vite).

## Tests (quick local test runner without native DB builds)
To run the small built-in test runner (uses an in-memory DB and avoids native `better-sqlite3` builds):

cd server
node run_tests.js

You should see `All tests passed ✅` if everything is correct.

## Full tests with Jest & Playwright (recommended)
1. Install dev dependencies and Playwright browsers:
   npm install
   npx playwright install

2. Start the server and frontend (either locally or via Docker):
   # Docker (recommended)
   docker compose up --build -d

3. Run Playwright tests:
   npx playwright test

E2E tests expect `BACKEND_URL` and `FRONTEND_URL` env vars if needed; defaults are `http://localhost:3000` and `http://localhost:5174`.

## CI
- There is a GitHub Actions workflow that runs unit tests (using an in-memory DB) and E2E tests via Docker.
- Make sure to add `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET` as repository secrets if you intend to test payment flows in CI.

## Notes
- Test-only endpoints (`/test/create-user`, `/test/force-upgrade`) are protected by `TEST_KEY` and are intended for CI/dev only; do NOT expose them in production.
- The frontend includes demo ad slots and a pricing modal. Plans:
  - **Free**: ₹0 — 1 tournament / 30 days, up to 2 teams per tournament.
  - **Pro**: ₹199 / month — 10 tournaments / month, up to 4 teams per tournament, no ads.
  - **Club**: ₹499 / month — 20 tournaments / month, up to 16 teams per tournament, no ads.

Users can dismiss the bottom sticky ad; dismissal hides it for 10 minutes (stored in `localStorage`).

## Troubleshooting
- Blank page or JS not loading: open DevTools (F12) and check Console for syntax errors. Historically a top-level `await` in `new.js` caused the page to fail to run when the script is loaded without `type="module"`. If you see `SyntaxError: await is only valid in async functions and the top level of modules`, update the script to call the async function via `.catch()` instead of using top-level `await`.

---
If you want, I can also add a short troubleshooting section or next steps for deployment.