# CreditRewardIQ Backend

A Node.js + Express REST API that tells Indian consumers which credit card to use at the moment of payment — maximising cashback, points, or miles for every transaction.

The core is a **deterministic weighted scoring engine** (`scoreCard()`) that ranks a user's cards for any merchant in under 2 seconds. All reward logic lives in one isolated pure function called by both the per-transaction recommendation and the per-user cross-sell suggestion features.

---

## Prerequisites

- Node.js ≥ 18
- `node-gyp` build tools (required by `better-sqlite3`):
  - macOS: `xcode-select --install`
  - Ubuntu/Debian: `sudo apt-get install -y build-essential python3`
  - Windows: `npm install --global windows-build-tools`

---

## Setup

```bash
# 1. Install dependencies
npm install

# 2. Copy the example env file and fill in all values
cp .env.example .env

# 3. Create the SQLite DB and seed 8 Indian cards + 20 merchant patterns
npm run seed

# 4. Start the server
npm run dev      # development (nodemon, auto-restart)
npm start        # production
```

---

## ⚠️ Pre-Build Blockers

Before starting the server for the first time, two Razorpay items must be manually configured:

### 1. Razorpay Plan IDs
Create subscription plans in the **Razorpay Dashboard → Subscriptions → Plans**:
- Monthly plan: ₹79/month → copy the Plan ID into `RAZORPAY_MONTHLY_PLAN_ID` in `.env`
- Annual plan: ₹699/year → copy the Plan ID into `RAZORPAY_ANNUAL_PLAN_ID` in `.env`

The app does **not** create plans programmatically. If these env vars are missing, `POST /api/subscription/create-order` returns a 500 with a clear message.

### 2. Webhook Registration
Register `/api/subscription/webhook` in the **Razorpay Dashboard → Settings → Webhooks** as the live webhook URL (e.g. `https://your-domain.com/api/subscription/webhook`).

Razorpay sends `subscription.activated` and `payment.captured` events to this URL. This webhook — not the client-side `/verify` call — is the **source of truth** for subscription activation. Do not rely on the client-side verify call alone to unlock access.

---

## Running Tests

```bash
npm test
```

11 unit tests covering the pure `scoreCard()` function: cap enforcement, exclusions, base-rate fallback, weight application, arithmetic correctness, and pure-function invariant. No DB or network required.

---

## API Reference

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| POST | `/api/auth/signup` | None | Register; starts 30-day trial, returns JWT |
| POST | `/api/auth/login` | None | Login; returns JWT |
| GET | `/api/preferences` | Bearer | Get active reward preference |
| POST | `/api/preferences` | Bearer | Set/update earning preference and goal |
| GET | `/api/cards` | Bearer | Browse full card catalogue |
| GET | `/api/cards/wallet` | Bearer | List user's held cards |
| POST | `/api/cards/wallet` | Bearer | Add a card to wallet |
| DELETE | `/api/cards/wallet/:cardId` | Bearer | Remove a card from wallet |
| GET | `/api/cards/suggestions` | Bearer + Active | Top-3 new-card suggestions (gated) |
| POST | `/api/recommend` | Bearer + Active | Rank held cards for a transaction (gated) |
| POST | `/api/transactions` | Bearer | Confirm a purchase; records savings |
| GET | `/api/transactions` | Bearer | Paginated transaction history |
| GET | `/api/dashboard` | Bearer | Monthly savings + weekly trend series |
| POST | `/api/subscription/create-order` | Bearer | Create Razorpay subscription |
| POST | `/api/subscription/verify` | Bearer | Server-side signature verify (client flow) |
| POST | `/api/subscription/webhook` | None (Razorpay) | Webhook — source of truth for activation |
| GET | `/api/subscription/status` | Bearer | Trial / subscription state |
| POST | `/api/admin/cards` | Bearer + Admin | Upsert a single card |
| POST | `/api/admin/cards/bulk` | Bearer + Admin | Bulk upsert from JSON array |
| GET | `/api/admin/cards/stale` | Bearer + Admin | Cards not re-verified in 90+ days |
| GET | `/health` | None | Health check |

**Auth legend:**
- `Bearer` — requires `Authorization: Bearer <jwt>` header
- `Bearer + Active` — also requires trial not expired OR active subscription (else 402)
- `Bearer + Admin` — also requires `role = 'admin'` on the user (else 403)

---

## SQLite Upgrade Path

This backend uses `better-sqlite3` and is optimised for pilots up to ~1,000 DAU. For higher scale:

1. Replace `better-sqlite3` with `pg` (node-postgres)
2. Update `src/db/db.js` to open a connection pool instead of a single file handle
3. Convert `.sql` schema files from SQLite dialect to PostgreSQL (minor syntax changes)
4. Replace the in-process job queue in `src/utils/jobQueue.js` with BullMQ + Redis

The scoring engine (`scoreCard()`), all services, middleware, and routes require no changes.


---

## Scan-to-recommend flow (added)

```
QR scan (UPI link) ─► POST /api/recommend {qr, amount?}
   merchant + MCC ─► category ─► every held card scored (rates, monthly caps, live offers, user preference)
                  ─► best card, expected ₹ benefit, effect on your goal, better card you don't hold
user pays in their own UPI/bank app ─► POST /api/transactions  (confirm) ─► savings + goal progress
```

**The app only recommends.** It never initiates or executes a payment; "confirm" just records which card the user used.

| Endpoint | Purpose |
|---|---|
| `POST /api/recommend` `{ qr, amount? }` | `qr` = decoded `upi://pay?...` text. Amount is taken from the QR when present, else required (400 otherwise). `{ merchant, amount }` still works. |
| `POST /api/admin/offers` | Create an offer: `{ cardId?, category?, merchantPattern?, title, kind: 'percent'\|'flat', value, maxBenefit?, minSpend?, validFrom?, validUntil? }` (percent uses a fraction, `0.10` = 10%) |
| `GET /api/admin/offers`, `DELETE /api/admin/offers/:id` | List / switch off an offer |

Response additions on `/api/recommend`: `best { card, expectedBenefit, offerTitle }`, `goalImpact { adds, current, after, target, percentAfter, remainingAfter }` (null when the best card doesn't serve the user's goal), `betterCardNotHeld`.

Notes
- Category = merchant-name match first; if unrecognised, the QR's MCC (see `qrService.js`); else `general`.
- Only the single best offer per card counts (no stacking) so the ₹ figure stays conservative.
- Goal progress counts ₹ **reward earned**, one row per (user, goal type).
- The QR image itself is decoded on the client (camera); the backend receives the text.

### MCP server

```
CREDITREWARDIQ_API=http://localhost:3000 CREDITREWARDIQ_TOKEN=<jwt from /api/auth/login> npm run mcp
```
Tools: `recommend_card { qr | merchant, amount? }` and `confirm_card_used { merchant, amount, cardId }`.
Claude Desktop config: `{"mcpServers":{"creditrewardiq":{"command":"node","args":["/path/to/creditrewardiq-backend/mcp/server.js"],"env":{"CREDITREWARDIQ_TOKEN":"..."}}}}`

### Frontend

`npm start`, then open `http://localhost:3000/`. It is one file (`public/index.html`, no build step) served by Express, so it shares the API's origin.
Screens: log in / start trial → wallet + goal → scan or paste a QR (demo chips included) → best card → "I paid with…" → savings dashboard.
Camera scanning needs HTTPS or `localhost` (browser rule); on a phone use your deployed HTTPS URL or paste/demo QR text. The QR reader (jsQR) and fonts load from public CDNs.
"# CredTest_Joule" 
