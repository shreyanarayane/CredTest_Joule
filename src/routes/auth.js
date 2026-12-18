/**
 * src/routes/auth.js
 * Purpose: Authentication routes — user registration and login.
 * Issues JWT tokens signed with JWT_SECRET. Never stores plain-text passwords.
 */

'use strict';

const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

const router = express.Router();

const BCRYPT_ROUNDS = 12;
const JWT_EXPIRY = '7d';

function issueToken(user) {
  return jwt.sign(
    {
      userId: user.id,
      email: user.email,
      role: user.role,
      trial_start: user.trial_start,
      trial_length_days: user.trial_length_days,
    },
    process.env.JWT_SECRET,
    { expiresIn: JWT_EXPIRY }
  );
}

// ---------------------------------------------------------------------------
// POST /api/auth/signup
// ---------------------------------------------------------------------------
router.post('/signup', async (req, res, next) => {
  try {
    const db = req.app.locals.db;
    const { email, password, name } = req.body;

    if (!email || !password || !name) {
      return res.status(400).json({ error: 'email, password, and name are required' });
    }

    // Check for duplicate email
    const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
    if (existing) {
      return res.status(409).json({ error: 'An account with this email already exists' });
    }

    const password_hash = await bcrypt.hash(password, BCRYPT_ROUNDS);
    const trial_start = Math.floor(Date.now() / 1000);

    const result = db.prepare(`
      INSERT INTO users (email, password_hash, name, role, trial_start, trial_length_days)
      VALUES (?, ?, ?, 'user', ?, 30)
    `).run(email, password_hash, name, trial_start);

    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(result.lastInsertRowid);
    const token = issueToken(user);

    return res.status(201).json({
      token,
      user: { id: user.id, email: user.email, name: user.name, role: user.role, trial_start: user.trial_start, trial_length_days: user.trial_length_days },
    });
  } catch (err) {
    next(err);
  }
});

// ---------------------------------------------------------------------------
// POST /api/auth/login
// ---------------------------------------------------------------------------
router.post('/login', async (req, res, next) => {
  try {
    const db = req.app.locals.db;
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ error: 'email and password are required' });
    }

    const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
    if (!user) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    const match = await bcrypt.compare(password, user.password_hash);
    if (!match) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    const token = issueToken(user);
    return res.json({
      token,
      user: { id: user.id, email: user.email, name: user.name, role: user.role },
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
