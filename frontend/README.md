# Frontend (React + Vite + Tailwind)

Quick start:

1. cd frontend
2. npm install
3. npm run dev

Notes:
- App reads/writes local tournaments from browser localStorage key `tournaments_v1`.
- To sync with the server: click Connect and set the backend URL (e.g., http://localhost:3000), then use Sync from tournament view. Login token must be stored in `localStorage.token` (use the server /api/auth/login to get one).
- For testing Stripe and billing locally, start the server via docker-compose and use Stripe CLI (`stripe listen --forward-to localhost:3000/webhook`) or run the test endpoint `POST /test/force-upgrade` with header `X-TEST-KEY: dev_test_key` to simulate a successful payment in tests.
- This is an initial migration from the minimal vanilla JS prototype. I can add auth UI, token refresh, and more features next.
