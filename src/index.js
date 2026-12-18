/**
 * src/index.js
 * Purpose: Express application entry point.
 * Mounts all routes, applies global middleware, and starts the HTTP server.
 *
 * IMPORTANT — webhook raw-body handling:
 * express.json() must NOT be applied to /api/subscription/webhook because
 * verifyWebhookSignature() needs the raw Buffer (not the parsed object).
 * express.raw() is mounted on that path BEFORE the global express.json() middleware.
 */

'use strict';

// dotenv must be the very first line so all subsequent imports see process.env values
require('dotenv').config();

const express = require('express');
const path    = require('path');
const db      = require('./db/db');  // triggers schema creation on first run

const authRouter         = require('./routes/auth');
const preferencesRouter  = require('./routes/preferences');
const cardsRouter        = require('./routes/cards');
const recommendRouter    = require('./routes/recommend');
const transactionsRouter = require('./routes/transactions');
const dashboardRouter    = require('./routes/dashboard');
const subscriptionRouter = require('./routes/subscription');
const adminRouter        = require('./routes/admin');

const app = express();

// Make db available to all route handlers via req.app.locals.db
app.locals.db = db;

// ---------------------------------------------------------------------------
// Raw-body parser for the Razorpay webhook — MUST be mounted before express.json()
// Using a path-specific middleware so only this route receives a Buffer body
// ---------------------------------------------------------------------------
app.use('/api/subscription/webhook', express.raw({ type: 'application/json' }));

// ---------------------------------------------------------------------------
// Global JSON parser — applied to all other routes
// ---------------------------------------------------------------------------
app.use(express.json());

// ---------------------------------------------------------------------------
// Frontend — static single-page app from /public (same origin as the API, so no CORS needed)
// ---------------------------------------------------------------------------
app.use(express.static(path.join(__dirname, '..', 'public')));

// ---------------------------------------------------------------------------
// Routes
// ---------------------------------------------------------------------------
app.use('/api/auth',          authRouter);
app.use('/api/preferences',   preferencesRouter);
app.use('/api/cards',         cardsRouter);
app.use('/api/recommend',     recommendRouter);
app.use('/api/transactions',  transactionsRouter);
app.use('/api/dashboard',     dashboardRouter);
app.use('/api/subscription',  subscriptionRouter);
app.use('/api/admin',         adminRouter);

// Health check
app.get('/health', (_req, res) => res.json({ status: 'ok' }));

// ---------------------------------------------------------------------------
// Global error handler — catches anything next(err)'d from route handlers
// ---------------------------------------------------------------------------
// eslint-disable-next-line no-unused-vars
app.use((err, _req, res, _next) => {
  console.error('[error]', err.message, err.stack);
  const status = err.status || err.statusCode || 500;
  res.status(status).json({ error: err.message || 'Internal server error' });
});

// ---------------------------------------------------------------------------
// Start server
// ---------------------------------------------------------------------------
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`[server] CreditRewardIQ API running on port ${PORT}`);
});

module.exports = app; // exported for testing
