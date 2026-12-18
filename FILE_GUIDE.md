# FILE_GUIDE.md — CreditRewardIQ Backend

Every source file and its single-sentence purpose.

| File | Purpose |
|------|---------|
| `src/index.js` | Express entry point: mounts all routers, applies raw-body fix for Razorpay webhook, starts HTTP server |
| `src/db/db.js` | Singleton `better-sqlite3` connection; runs all DDL files on startup; exported as `db` |
| `src/db/seed.js` | Seeds 8 Indian cards + 20 merchant patterns; safe to re-run (INSERT OR IGNORE) |
| `src/db/schema/users.sql` | DDL for `users` — credentials, role, trial period, subscription status |
| `src/db/schema/cards.sql` | DDL for `cards_master` — full reward profile per card including JSON rate/cap/exclusion fields |
| `src/db/schema/merchants.sql` | DDL for `merchants` — substring pattern → category mappings |
| `src/db/schema/user_cards.sql` | DDL for `user_cards` — which cards each user holds in their wallet |
| `src/db/schema/preferences.sql` | DDL for `preferences` — user's explicitly stated earning preference and goal (one row per user) |
| `src/db/schema/transactions.sql` | DDL for `transactions` — confirmed purchases with reward earned and savings vs. baseline card |
| `src/db/schema/subscriptions.sql` | DDL for `subscriptions` — Razorpay subscription lifecycle records |
| `src/db/schema/goals.sql` | DDL for `goals` — goal progress incremented by matching-card transactions |
| `src/services/scoringEngine.js` | **Pure `scoreCard()` function** — the weighted reward formula; no DB calls; called by both recommend and suggestions |
| `src/services/recommendService.js` | Per-transaction recommendation: scores held cards via `scoreCard()`, returns ranked list |
| `src/services/suggestionService.js` | Per-user cross-sell: scores unowned cards across 30-day history via `scoreCard()`, returns top 3 |
| `src/services/merchantService.js` | `detectMerchant()` — substring → category with 'general' fallback; `getAllMerchants()` for admin use |
| `src/middleware/requireAuth.js` | JWT Bearer token verification; attaches decoded payload to `req.user` |
| `src/middleware/requireAdmin.js` | Admin role check (role = 'admin'); must be used after `requireAuth`; separate middleware, not merged |
| `src/middleware/requireActiveAccess.js` | Trial/subscription gate; returns 402 when trial expired and no active sub; active subscribers always pass |
| `src/routes/auth.js` | POST `/api/auth/signup` and `/api/auth/login` |
| `src/routes/preferences.js` | GET/POST `/api/preferences` — earning preference and goal onboarding |
| `src/routes/cards.js` | Card catalogue browse, wallet management (add/remove/list), and new-card suggestions |
| `src/routes/recommend.js` | POST `/api/recommend` — per-transaction card ranking (gated by trial/sub) |
| `src/routes/transactions.js` | POST `/api/transactions` — confirm purchase, compute savings; GET transaction history |
| `src/routes/dashboard.js` | GET `/api/dashboard` — monthly savings summary and 4-week rolling series |
| `src/routes/subscription.js` | Razorpay order creation, client-side verify, server-to-server webhook (source of truth), status query |
| `src/routes/admin.js` | Admin card ingestion: single upsert, bulk upsert, and stale-card report (requireAdmin gated) |
| `src/utils/razorpay.js` | HMAC SHA256 helpers: `verifyRazorpaySignature()` and `verifyWebhookSignature()` |
| `src/utils/jobQueue.js` | In-process async re-scoring job; triggers `getSuggestions()` for all users after a card import |
| `src/services/qrService.js` | `parseUpiQr()` — UPI QR text → payee, name, MCC, amount; MCC → category map |
| `src/services/offerService.js` | `getApplicableOffers()` — live offers matching a card, category, merchant and amount |
| `src/services/goalService.js` | `getGoalImpact()` (projected) and `addGoalProgress()` (recorded) toward the user's goal |
| `src/db/schema/offers.sql` | DDL for `offers` — bank/merchant offers added to a card's reward |
| `src/db/schema/z_goals_unique.sql` | De-duplicates old goal rows and enforces one goal row per (user, goal type); named `z_` so it runs after `users.sql` |
| `public/index.html` | Frontend: single-file mobile web app (login, wallet + goal setup, QR scan / paste, result, confirm, savings dashboard); served by Express at `/` |
| `mcp/server.js` | MCP stdio server: `recommend_card` and `confirm_card_used`, a thin client over the REST API |
| `tests/qrAndOffers.test.js` | Unit tests for QR parsing and offer handling in `scoreCard()` |
| `tests/scoringEngine.test.js` | 11 unit tests for `scoreCard()` — pure function, no DB, no network |
| `.env.example` | Template for all required environment variables |
| `.gitignore` | Excludes `.env`, SQLite files, and `node_modules` |
| `package.json` | Dependency manifest; defines `start`, `dev`, `seed`, and `test` scripts |
| `README.md` | Setup guide, pre-build blockers, API reference table, upgrade path notes |
| `FILE_GUIDE.md` | This file — maps every source file to its purpose |
